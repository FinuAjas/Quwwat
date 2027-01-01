import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { DIR, pack } from './files.js';
import { GROUND_LIGHT_GLSL } from './light.js';
import { NOISE_GLSL } from '../hero/ground.js';
import { texture } from '../hero/assets.js';
import { COVER_GLSL } from '../hero/trees.js';
import { viewMatrix } from '../hero/view.js';

/**
 * Grass, and the dry leaves on road and paths.
 *
 * Grass has far more blades than can be drawn one by one, so it stands on small cards with a few dozen blades each; the
 * pictures on them are drawn here. Short strips of lawn lie around the camera and move along with it: every clump of them
 * keeps its place on a repeating square, and the copy nearest to the camera is the one that is drawn. A picture (grass.png:
 * red = lawn, green = wild grass) says where grass grows. Further away the ground alone looks like lawn (shell.js).
 * The tufts of wild grass stand where they are in the design pictures, with smaller ones between them; each has a soft
 * shadow on the ground.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LAWN = { side: 16, strips: 8, half: 0.16, to: 7.6 }; // side of the square, strips per clump, half the length of a strip, how far from the camera the last ones stand; metres

/** Colour of grass at a place: soft clouds without edges, drier here and greener there. Needs NOISE_GLSL. */
export const GRASS_GLSL = /* glsl */`
  vec3 grassColour(vec2 p, float wild) {
    float k = clamp(0.45 + (nB(p, 0.55) - 0.5) * 1.3 + (nA(p, 0.16) - 0.5) * 0.8, 0.0, 1.0);
    return mix(mix(vec3(0.050, 0.098, 0.019), vec3(0.046, 0.092, 0.017), wild), mix(vec3(0.088, 0.122, 0.030), vec3(0.082, 0.114, 0.025), wild), k);
  }
  float standing(vec3 p) { return 1.0 - smoothstep(${(LAWN.to * 0.7).toFixed(2)}, ${LAWN.to.toFixed(2)}, distance(p, cameraPosition)); } // how much of its height the lawn round the camera has at a place`;

/** Pictures of blades. r: how bright a blade is (0.5 on average), g: how dry, a: where there are blades. */
const STRIP = { w: 256, h: 64, long: 0.32 }, TUFT = { w: 384, h: 128, kinds: 3 }; // dots; metres from end to end (the strip repeats); tufts to choose from
function picture({ w, h }, draw) {
  const out = new Uint8Array(w * h * 4); let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); for (let i = 0; i < out.length; i += 4) out[i] = 128;
  const dot = (x, y, bright, dry) => { if (y < h) out.set([Math.min(255, bright), dry, 0, 255], (Math.floor(y) * w + (((Math.floor(x) % w) + w) % w)) * 4); };
  draw(rnd, (x0, tall, lean, half, bright, dry, foot) => { // one blade, from its foot to its tip
    for (let y = 0; y < tall; y += 0.5) { const t = y / tall, c = x0 + lean * t ** 1.7, e = Math.max(half * (1 - t * t), 0.5); for (let x = c - e; x <= c + e; x += 0.5) dot(x, y, bright * (foot + (1 - foot) * Math.min(1, t * 1.6)) * (x < c ? 0.92 : 1.08), dry); }
  }, dot);
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat); Object.assign(t, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true }); return { value: t };
}
const drawStrip = () => picture(STRIP, (rnd, blade) => { for (let n = 0; n < 150; n++) blade(rnd() * STRIP.w, STRIP.h * (0.5 + 0.48 * rnd()), (rnd() + rnd() - 1) * 24, 1.2 + rnd() * 0.9, 88 + 80 * rnd(), rnd() < 0.04 ? 220 : 0, 0.8); });
const drawTufts = () => picture(TUFT, (rnd, blade, dot) => {
  const side = TUFT.w / TUFT.kinds;
  for (let k = 0; k < TUFT.kinds; k++) for (let n = 0; n < 70; n++) { // the long ones first, short ones in front of them
    const long = 1 - n / 70, from = (rnd() + rnd() - 1) * 24, tall = TUFT.h * (0.24 + 0.70 * long ** (1.3 + k * 0.5) * (0.75 + 0.25 * rnd())), lean = (from * 0.9 + (rnd() + rnd() - 1) * 50) * (tall / TUFT.h) ** 0.6, stalk = n % 12 === 3 && n < 40, x = (k + 0.5) * side + from, bright = 84 + 92 * rnd();
    blade(x, tall, lean, stalk ? 0.6 : 1.1 + rnd() * 0.9, bright, stalk ? 190 : rnd() < 0.1 ? 150 : 24 * rnd(), 0.34);
    if (stalk) for (let y = tall * 0.84; y < tall; y += 0.5) for (let v = -1.5; v <= 1.5; v += 0.5) dot(x + lean * (y / tall) ** 1.7 + v, y, bright * 1.05, 190); // seeds
  }
});

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  attribute vec3 aCard; // left or right, foot or tip, number of the card
  attribute vec4 aSpot; // lawn: place on the square (0..1), two random numbers; tufts: place in metres, height, a random number
  uniform sampler2D tGrass; uniform vec4 uGrass; uniform vec3 uSun; uniform vec2 uWind; uniform float uCell;
  varying vec3 vWorld, vN; varying vec2 vUv; centroid varying vec3 vCol, vSky; centroid varying float vShare, vOwn;
  ${NOISE_GLSL}${GROUND_LIGHT_GLSL}${GRASS_GLSL}
  float h1(float n) { return fract(sin(n) * 43758.5453); }
  float grows(vec2 p) { vec2 uv = (p - uGrass.xy) * uGrass.zw; return any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? 0.0 : textureLod(tGrass, uv, 0.0).r; }
  void main() {
    float t = aCard.y;
    #ifdef TUFT
      vec2 foot = aSpot.xy; float id = aSpot.w * 91.7, tall = aSpot.z, a = (aCard.z / 3.0 + aSpot.w) * PI, wide = 0.05 + tall * 0.42, r = h1(id + 3.1);
      vec2 side = vec2(cos(a), sin(a)), out_ = vec2(-side.y, side.x) * (h1(id + aCard.z * 1.7) - 0.5) * 0.5; vUv = vec2((floor(h1(id + aCard.z * 2.3) * ${TUFT.kinds}.0) + 0.5 + aCard.x * 0.5) / ${TUFT.kinds}.0, t);
      vCol = mix(vec3(0.046, 0.090, 0.017), vec3(0.100, 0.132, 0.034), r); vOwn = mix(0.62, 1.15, t);
    #else
      vec2 clump = (aSpot.xy + floor(cameraPosition.xz / ${LAWN.side}.0 - aSpot.xy + 0.5)) * ${LAWN.side}.0; float id = aSpot.z * 91.7 + aCard.z * 7.31, a = h1(id + 3.7) * 2.0 * PI, wide = ${LAWN.half};
      vec2 foot = clump + (vec2(h1(id + 5.5), h1(id + 6.3)) - 0.5) * uCell, side = vec2(cos(a), sin(a)), out_ = vec2(-side.y, side.x) * mix(0.15, 0.75, h1(id + 9.1));
      float tall = mix(0.046, 0.068, h1(id)) * standing(vec3(foot.x, 0.0, foot.y)) * step(0.5, min(grows(foot + side * wide), grows(foot - side * wide))); vUv = vec2(aCard.x * wide / ${STRIP.long} + h1(id + 1.3), t);
      vCol = grassColour(vec2(foot.x, -foot.y), 0.0); vOwn = mix(0.72, 1.12, t);
    #endif
    vec3 p = vec3(foot.x, 0.0, foot.y); p.xz += side * aCard.x * wide + out_ * tall * t; p.y += tall * t - 0.006;
    float gust = 0.5 + 0.5 * sin(uWind.x * 0.9 + foot.x * 0.35 + foot.y * 0.22); p.xz += uWind.y * tall * t * (0.05 + 0.10 * gust) * vec2(sin(uWind.x * 2.1 + foot.x * 1.3 + id), cos(uWind.x * 1.7 + foot.y * 1.1 + id));
    vWorld = p; vN = normalize(vec3(out_.x, 1.0, out_.y) + vec3(side.x, 0.0, side.y) * aCard.x * 0.25); vec4 l = groundLight(foot); vSky = l.rgb; vShare = l.a;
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
  uniform vec3 uSun, uSunLight; uniform sampler2D tBlades; uniform vec2 uDots;
  varying vec3 vWorld, vN; varying vec2 vUv; centroid varying vec3 vCol, vSky; centroid varying float vShare, vOwn;
  ${COVER_GLSL}
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec4 b = texture2D(tBlades, vUv); vec2 dots = vUv * uDots; float cover = leafCover(b.a, dots, true); cover += (ign(gl_FragCoord.xy) - 0.5) * 0.5 * smoothstep(1.2, 3.0, length(fwidth(dots))); if (cover < 0.08) discard; // far away blades are finer than a pixel: some pixels get more of them, some fewer
    vec3 own = mix(vCol, vec3(0.235, 0.190, 0.080), b.g) * b.r * 2.0 * vOwn, n = normalize(vN), v = normalize(cameraPosition - vWorld); float sun = vShare;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(e.x, e.y));
      if (k > 0.0) sun = mix(sun, sunLook(c), k);
    #endif
    float through = pow(max(dot(-v, uSun), 0.0), 3.0) * 0.16; vec3 S = uSunLight * sun; // against the sun, light shines through the blades
    vec3 col = own * (S * max(dot(n, uSun), 0.0) + vSky * ${CONFIG.unit.toFixed(6)}) + own * vec3(1.9, 1.7, 0.9) * through * S;
    gl_FragColor = vec4(max(col, 0.0), cover);
    #include <fog_fragment>
  }`;

// ---- only what is in view and really stands on grass is drawn ----
const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), last = new THREE.Matrix4(), eye = new THREE.Vector3(), sides = new Float64Array(15);
/** The borders of the view, for something half a metre in size that stands on the ground. */
function look(camera) { frustum.setFromProjectionMatrix(m4); [0, 1, 2, 3, 5].forEach((k, i) => { const { normal: n, constant } = frustum.planes[k]; sides.set([n.x, n.z, n.y * 0.25 + constant + 0.5], i * 3); }); eye.setFromMatrixPosition(camera.matrixWorld); }
const inView = (x, z) => sides[0] * x + sides[1] * z + sides[2] > 0 && sides[3] * x + sides[4] * z + sides[5] > 0 && sides[6] * x + sides[7] * z + sides[8] > 0 && sides[9] * x + sides[10] * z + sides[11] > 0 && sides[12] * x + sides[13] * z + sides[14] > 0;
/** A mesh's list of places, filled anew for a picture: `start`, `add` (the four numbers at `i` of `from`), `done`. */
const start = (mesh) => ({ mesh, to: mesh.geometry.attributes.aSpot.array, n: 0 });
function add(list, from, i) { const { to } = list; let { n } = list; to[n++] = from[i]; to[n++] = from[i + 1]; to[n++] = from[i + 2]; to[n++] = from[i + 3]; list.n = n; }
function done({ mesh, n }) { const g = mesh.geometry, a = g.attributes.aSpot; g.instanceCount = n / 4; mesh.visible = n > 0; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; } }
/** The grass picture as a list: 1 where lawn grows at this pixel or next to it, 2 where wild grass grows at this pixel. */
function growing({ image }) {
  const c = document.createElement('canvas'), { width: w, height: h } = image; c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0);
  const d = x.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (d[(j * w + i) * 4 + 1] > 50) out[j * w + i] |= 2; if (d[(j * w + i) * 4] > 60) for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) out[b * w + a] |= 1; }
  return { w, h, out };
}

export async function createGrass({ light, lights }) {
  const files = await pack('litter'), [x0, y0, x1, y1] = files.meta.grass.rect, map = texture(`${DIR}grass.png`, { generateMipmaps: false, minFilter: THREE.LinearFilter }), wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) };
  let seed = 77; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), group = new THREE.Group(); group.name = 'Grass';
  const own = (tBlades, { w, h }, cell) => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, tGrass: { value: map }, uGrass: { value: new THREE.Vector4(x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0)) }, tBlades, uDots: { value: new THREE.Vector2(w, h) }, uCell: { value: cell }, uWind: wind, uSunLight: { value: lights.sunLight } });
  /** `cards` upright cards at each of up to `n` places. */
  function cards(name, count, n, uniforms, defines = {}) {
    const g = new THREE.InstancedBufferGeometry(), at = [], index = []; for (let k = 0; k < count; k++) { at.push(-1, 0, k, 1, 0, k, 1, 1, k, -1, 1, k); index.push(...[0, 1, 2, 0, 2, 3].map((i) => i + k * 4)); }
    g.setAttribute('aCard', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setIndex(index); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name, defines, vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide, alphaToCoverage: true, uniforms })); mesh.receiveShadow = true; return mesh;
  }

  // ---- the lawn round the camera ----
  const row = Math.ceil(Math.sqrt(QUALITY.grass / LAWN.strips)), clumps = new Float32Array(row * row * 4), lawn = cards('Lawn', LAWN.strips, row * row, own(drawStrip(), STRIP, LAWN.side / row));
  for (let k = 0; k < row * row; k++) clumps.set([((k % row) + 0.5) / row, (Math.floor(k / row) + 0.5) / row, rnd(), rnd()], k * 4);

  // ---- tufts of wild grass, smaller ones between them, and their shadows ----
  const all = files.arrays('tufts').at.array, big = Math.round((all.length / 4) * QUALITY.tufts), places = []; let tufts = new Float32Array(0);
  for (let k = 0; k < big; k++) { const x = all[k * 4] / 200, z = all[k * 4 + 1] / 200, tall = all[k * 4 + 2] / 20000, a = rnd() * 2 * Math.PI, d = 0.25 + 0.9 * rnd(); places.push([x, z, tall * (1.05 + 0.85 * rnd() ** 2), rnd(), 0], [x + Math.cos(a) * d, z + Math.sin(a) * d, tall * (0.45 + 0.45 * rnd()), rnd(), 1]); }
  const wild = cards('Tufts', 3, places.length, own(drawTufts(), TUFT, 0), { TUFT: '' }), corners = new THREE.InstancedBufferGeometry();
  corners.setAttribute('aCorner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)); corners.setAttribute('aSpot', wild.geometry.attributes.aSpot); corners.setIndex([0, 2, 1, 0, 3, 2]);
  const shade = new THREE.Mesh(corners, new THREE.ShaderMaterial({
    name: 'Tuft_shadows', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: light.uniforms,
    vertexShader: /* glsl */`
      attribute vec2 aCorner; attribute vec4 aSpot; uniform vec3 uSun; varying vec2 vAt; varying float vStrong; ${GROUND_LIGHT_GLSL}
      void main() {
        vec2 away = -normalize(uSun.xz), across = vec2(-away.y, away.x); float reach = aSpot.z * 0.75 * length(uSun.xz) / uSun.y; vAt = aCorner;
        vec2 p = aSpot.xy + away * (reach * 0.5 + aCorner.y * (reach * 0.5 + 0.10)) + across * aCorner.x * (0.10 + aSpot.z * 0.45);
        vStrong = mix(0.22, 0.46, groundLight(aSpot.xy).a); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.012, p.y, 1.0);
      }`,
    fragmentShader: /* glsl */`varying vec2 vAt; varying float vStrong; void main() { float d = dot(vAt, vAt); gl_FragColor = vec4(vec3(1.0 - vStrong * (1.0 - smoothstep(0.15, 1.0, d))), 1.0); }`,
  }));
  lawn.name = 'Lawn'; wild.name = 'Tufts'; shade.name = 'Tuft_shadows'; shade.renderOrder = -1;
  for (const m of [lawn, wild, shade]) { m.frustumCulled = false; m.layers.set(2); group.add(m); }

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

  let ground = null; const kx = 1 / (x1 - x0), kz = 1 / (y1 - y0), at_ = (x, z) => { const { w, h, out } = ground, i = Math.floor((x - x0) * kx * w), j = Math.floor((z + y1) * kz * h); return i >= 0 && j >= 0 && i < w && j < h ? out[j * w + i] : 0; };
  const ready = map.ready.then((t) => { ground = growing(t); tufts = Float32Array.from(places.filter(([x, z, , , more]) => !more || at_(x, z) & 2).flatMap((p) => p.slice(0, 4))); });
  function update(t, camera) {
    wind.value.x = t; if (!ground) return; viewMatrix(camera, m4); if (m4.equals(last)) return; last.copy(m4); look(camera);
    const { x: ex, y: ey, z: ez } = eye, { side, to } = LAWN, far = to * to - ey * ey, near = start(lawn), rest = start(wild);
    if (far > 0) for (let k = 0; k < clumps.length; k += 4) {
      const a = clumps[k], b = clumps[k + 1], x = (a + Math.floor(ex / side - a + 0.5)) * side, z = (b + Math.floor(ez / side - b + 0.5)) * side; // the place of a clump, as in the shader
      if ((x - ex) * (x - ex) + (z - ez) * (z - ez) < far && inView(x, z) && at_(x, z) & 1) add(near, clumps, k);
    }
    for (let k = 0; k < tufts.length; k += 4) if (inView(tufts[k], tufts[k + 1])) add(rest, tufts, k);
    done(near); done(rest); corners.instanceCount = wild.geometry.instanceCount; shade.visible = wild.visible;
  }
  return { group, ready, update };
}
