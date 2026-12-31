import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { DIR, pack } from './files.js';
import { GROUND_LIGHT_GLSL } from './light.js';
import { NOISE_GLSL } from '../hero/ground.js';
import { texture } from '../hero/assets.js';

/**
 * Grass, and the dry leaves on road and paths.
 *
 * Three rings of clumps lie around the camera and move along with it: every clump keeps its place on a repeating square,
 * and the copy nearest to the camera is the one that is drawn. A picture (grass.png: red = lawn, green = wild grass) says
 * how high grass is where a clump stands; where it is black the clump shrinks to nothing.
 * The tufts of wild grass, which one also sees from far, stand where they are; each has a soft shadow on the ground.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// side of the square, share of the blades, blades per clump, width of a blade, where the ring starts and ends
const RINGS = [{ side: 17, share: 0.42, blades: 7, wide: 0.0042, from: 0, to: 7.6, spread: 0.10 }, { side: 46, share: 0.32, blades: 6, wide: 0.0105, from: 6.4, to: 22, spread: 0.17 }, { side: 124, share: 0.26, blades: 6, wide: 0.026, from: 19, to: 60, spread: 0.26 }];

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  attribute vec4 aBlade; // across, up, blade number, random
  attribute vec4 aSpot;  // place on the square (0..1), two random numbers
  uniform sampler2D tGrass; uniform vec4 uGrass, uRing; uniform vec3 uSun; uniform vec2 uWind, uBlade; uniform sampler2D tNoise;
  varying vec3 vWorld, vN; centroid varying vec3 vCol, vSky; centroid varying float vUp, vShare, vOwn;
  ${GROUND_LIGHT_GLSL}
  float h1(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    #ifdef TUFT
    vec2 foot = aSpot.xy; float d = distance(vec3(foot.x, 0.0, foot.y), cameraPosition), wild = 1.0, id = aSpot.w * 91.7 + aBlade.z * 7.31, r = h1(id), r2 = h1(id + 3.7), r3 = h1(id + 9.1), patchy = 0.5, tall = aSpot.z * mix(0.45, 1.45, r * r);
    #else
    vec2 foot = (aSpot.xy + floor(cameraPosition.xz / uRing.x - aSpot.xy + 0.5)) * uRing.x; float d = distance(vec3(foot.x, 0.0, foot.y), cameraPosition);
    vec2 uv = (foot - uGrass.xy) * uGrass.zw; vec2 g = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? vec2(0.0) : textureLod(tGrass, uv, 0.0).rg * 1.275;
    float in_ = smoothstep(uRing.y * 0.8, uRing.y, d + 1e-3) * (1.0 - smoothstep(uRing.z * 0.82, uRing.z, d)), wild = step(0.12, g.g), id = aSpot.z * 91.7 + aBlade.z * 7.31, r = h1(id), r2 = h1(id + 3.7), r3 = h1(id + 9.1);
    float patchy = textureLod(tNoise, foot * 0.045, 0.0).r, tall = mix(mix(0.035, 0.075, r) * step(0.2, g.r), g.g * mix(0.10, 0.46, r * r) * mix(0.45, 1.5, smoothstep(0.38, 0.66, patchy)), wild) * mix(0.8, 1.25, aSpot.w) * in_;
    #endif
    float a = r2 * 6.2831853, lean = (0.25 + 0.75 * r3) * mix(0.6, 0.85, wild); vec2 out_ = vec2(cos(a), sin(a)), side = vec2(-out_.y, out_.x); float t = aBlade.y;
    vec2 root = foot + out_ * uBlade.y * sqrt(h1(id + 5.5)) * mix(0.8, 1.0, wild); float wide = max(uBlade.x, uRing.w * d) * mix(1.0, 1.35, wild) * (tall > 0.004 ? 1.0 : 0.0);
    vec3 p = vec3(root.x, 0.0, root.y); p.xz += side * aBlade.x * wide * (1.0 - t * t) + out_ * tall * lean * pow(t, 1.8); p.y += tall * (t - lean * 0.40 * t * t) - 0.012;
    float gust = 0.5 + 0.5 * sin(uWind.x * 0.9 + foot.x * 0.35 + foot.y * 0.22); p.xz += uWind.y * tall * t * t * (0.06 + 0.12 * gust) * vec2(sin(uWind.x * 2.1 + foot.x * 1.3 + r * 3.0), cos(uWind.x * 1.7 + foot.y * 1.1 + r * 3.0));
    vWorld = p; vN = normalize(vec3(out_.x, 0.0, out_.y) * -0.55 + vec3(0.0, 1.0, 0.0) * (1.0 - 0.3 * t) + vec3(side.x, 0.0, side.y) * (r - 0.5) * 0.9);
    vec4 l = groundLight(foot); vSky = l.rgb; vShare = l.a; vUp = t; vOwn = mix(0.42, 1.0, t);
    vec3 green = wild > 0.5 ? mix(vec3(0.085, 0.135, 0.024), vec3(0.135, 0.185, 0.032), r) : mix(vec3(0.062, 0.122, 0.018), vec3(0.105, 0.170, 0.022), r); float dry = wild > 0.5 ? step(0.80, r3 * 0.8 + patchy * 0.4) : step(0.95, r3);
    #ifdef TUFT
    green = mix(vec3(0.068, 0.108, 0.023), vec3(0.128, 0.156, 0.040), r); dry = 0.5 * step(0.84, r3); vOwn = mix(0.42, 1.0, t);
    #endif
    vCol = mix(green, vec3(0.27, 0.215, 0.09), dry * 0.85) * mix(0.75, 1.15, t);
    vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; if (tall < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(p + uSun * 0.06, 1.0);
    #endif
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <packing>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #ifdef TUFT
  #define GLOW 0.25
  #else
  #define GLOW 0.36
  #endif
  uniform vec3 uSun, uSunLight; varying vec3 vWorld, vN; centroid varying vec3 vCol, vSky; centroid varying float vUp, vShare, vOwn;
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld); float sun = vShare;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(e.x, e.y));
      if (k > 0.0) { vec2 t = 1.4 / directionalLightShadows[0].shadowMapSize; sun = mix(sun, 0.5 * (texture2DCompare(directionalShadowMap[0], c.xy + t * vec2(0.7, 0.4), c.z) + texture2DCompare(directionalShadowMap[0], c.xy - t * vec2(0.6, 0.8), c.z)), k); }
    #endif
    float through = 0.55 * pow(max(dot(-v, uSun), 0.0), 3.0) + 0.30, nl = max(dot(n, uSun), 0.0) * 0.65 + 0.35 * max(uSun.y, 0.0); vec3 S = uSunLight * sun * vOwn;
    vec3 col = vCol * (S * nl + vSky * ${CONFIG.unit.toFixed(6)} * vOwn) + vCol * vec3(1.9, 1.7, 0.9) * through * S * GLOW;
    vec3 h = normalize(uSun + v); col += S * 0.05 * pow(max(dot(n, h), 0.0), 18.0);
    gl_FragColor = vec4(max(col, 0.0), 1.0);
    #include <fog_fragment>
  }`;

export async function createGrass({ light, lights }) {
  const files = await pack('litter'), [x0, y0, x1, y1] = files.meta.grass.rect, map = texture(`${DIR}grass.png`, { generateMipmaps: false, minFilter: THREE.LinearFilter }), wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) };
  let seed = 77; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), group = new THREE.Group(); group.name = 'Grass';
  const { sunLight } = lights;
  RINGS.forEach((ring, i) => {
    const steps = i === 0 ? 3 : i === 1 ? 2 : 1, B = [], I = []; // points along a blade
    for (let b = 0; b < ring.blades; b++) { const at = B.length / 4; for (let s = 0; s < steps; s++) B.push(-1, s / steps, b, rnd(), 1, s / steps, b, rnd()); B.push(0, 1, b, rnd()); for (let s = 0; s < steps - 1; s++) I.push(at + s * 2, at + s * 2 + 1, at + s * 2 + 3, at + s * 2, at + s * 2 + 3, at + s * 2 + 2); I.push(at + steps * 2 - 2, at + steps * 2 - 1, at + steps * 2); }
    const g = new THREE.InstancedBufferGeometry(), n = Math.round((QUALITY.grass * ring.share) / ring.blades), spots = new Float32Array(n * 4), side = Math.ceil(Math.sqrt(n));
    for (let k = 0; k < n; k++) spots.set([((k % side) + rnd()) / side, (Math.floor(k / side) + rnd()) / side, rnd(), rnd()], k * 4);
    g.setAttribute('aBlade', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spots, 4)); g.setIndex(I); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: `Grass_${i}`, vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, tGrass: { value: map }, uGrass: { value: new THREE.Vector4(x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0)) }, uRing: { value: new THREE.Vector4(ring.side, ring.from, ring.to, 0) }, uBlade: { value: new THREE.Vector2(ring.wide, ring.spread) }, uWind: wind, uSunLight: { value: sunLight } },
    }));
    m.name = `Grass_${i}`; m.frustumCulled = false; m.receiveShadow = true; m.layers.set(2); group.add(m);
  });

  // ---- tufts of wild grass and their shadows ----
  {
    const all = files.arrays('tufts').at.array, n = Math.round((all.length / 4) * QUALITY.tufts), spots = new Float32Array(n * 4), blades = 17, B = [], I = [];
    for (let k = 0; k < n; k++) spots.set([all[k * 4] / 200, all[k * 4 + 1] / 200, all[k * 4 + 2] / 20000, all[k * 4 + 3] / 20000], k * 4);
    for (let b = 0; b < blades; b++) { B.push(-1, 0, b, rnd(), 1, 0, b, rnd(), 0, 1, b, rnd()); I.push(b * 3, b * 3 + 1, b * 3 + 2); }
    const spot = new THREE.InstancedBufferAttribute(spots, 4), own = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, tGrass: { value: map }, uGrass: { value: new THREE.Vector4() }, uRing: { value: new THREE.Vector4(1, 0, 1, 0.00034) }, uBlade: { value: new THREE.Vector2(0.006, 0.10) }, uWind: wind, uSunLight: { value: sunLight } };
    const geometry = (corners, attribute, index) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute(attribute, new THREE.Float32BufferAttribute(corners, attribute === 'aBlade' ? 4 : 2)); g.setAttribute('aSpot', spot); g.setIndex(index); g.instanceCount = n; return g; };
    const tufts = new THREE.Mesh(geometry(B, 'aBlade', I), new THREE.ShaderMaterial({ name: 'Tufts', defines: { TUFT: '' }, vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide, uniforms: own }));
    const shade = new THREE.Mesh(geometry([-1, -1, 1, -1, 1, 1, -1, 1], 'aCorner', [0, 2, 1, 0, 3, 2]), new THREE.ShaderMaterial({
      name: 'Tuft_shadows', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: own,
      vertexShader: /* glsl */`
        attribute vec2 aCorner; attribute vec4 aSpot; uniform vec3 uSun; varying vec2 vAt; varying float vStrong; ${GROUND_LIGHT_GLSL}
        void main() {
          vec2 away = -normalize(uSun.xz), across = vec2(-away.y, away.x); float reach = aSpot.z * 0.75 * length(uSun.xz) / uSun.y; vAt = aCorner;
          vec2 p = aSpot.xy + away * (reach * 0.5 + aCorner.y * (reach * 0.5 + 0.10)) + across * aCorner.x * (0.10 + aSpot.z * 0.45);
          vStrong = mix(0.22, 0.46, groundLight(aSpot.xy).a); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.012, p.y, 1.0);
        }`,
      fragmentShader: /* glsl */`varying vec2 vAt; varying float vStrong; void main() { float d = dot(vAt, vAt); gl_FragColor = vec4(vec3(1.0 - vStrong * smoothstep(1.0, 0.15, d)), 1.0); }`,
    }));
    tufts.name = 'Tufts'; shade.name = 'Tuft_shadows'; tufts.receiveShadow = true; shade.renderOrder = -1;
    for (const m of [tufts, shade]) { m.frustumCulled = false; m.layers.set(2); group.add(m); }
  }

  // ---- dry leaves: little folded diamonds ----
  const { at } = files.arrays('litter'), n = at.array.length / 4, P = [], N = [], C = [], I = [], colours = [[0.30, 0.16, 0.045], [0.20, 0.085, 0.030], [0.34, 0.22, 0.05], [0.13, 0.065, 0.03], [0.24, 0.20, 0.05]];
  for (let k = 0; k < n; k++) {
    const x = at.array[k * 4] / 200, y = at.array[k * 4 + 1] / 200, z = at.array[k * 4 + 2] / 200, s = at.array[k * 4 + 3] / 200, L = s * 0.055, W = s * 0.019, a = rnd() * 6.283, ca = Math.cos(a), sa = Math.sin(a), c = colours[Math.floor(rnd() * 5)], b = P.length / 3, up = rnd() * 0.02;
    for (const [u, v, h] of [[-L, 0, 0], [0, -W, 0.010 + up], [0, W, 0.007], [L, 0, up * 0.6]]) { P.push(x + u * ca - v * sa, y + h, z + u * sa + v * ca); N.push((rnd() - 0.5) * 0.7, 1, (rnd() - 0.5) * 0.7); C.push(...c); }
    I.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  const dry = new THREE.MeshLambertMaterial({ name: 'Litter', vertexColors: true, side: THREE.DoubleSide });
  dry.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAmb;' + GROUND_LIGHT_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\nvAmb = groundLight(position.xz).rgb;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAmb;').replace('#include <lights_fragment_maps>', `irradiance += vAmb * ${(Math.PI * CONFIG.unit).toFixed(6)};`);
  };
  const leaves = new THREE.Mesh(g, dry); leaves.name = 'Litter'; leaves.receiveShadow = true; group.add(leaves);
  return { group, ready: map.ready, update(t) { wind.value.x = t; } };
}
export { NOISE_GLSL };
