import * as THREE from 'three';
import { CONFIG } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';
import { LIGHT_GLSL } from './ground.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The swimming pool. The model only has a flat, eye-shaped sheet of water; everything below and above it is worked out
 * per pixel:
 *  - ripples from two drifting layers of a small repeating picture, plus rings running out from the fountain
 *  - the ray that enters the water bends and lands on the floor or on a wall: 5 cm glass mosaic in five blue-greens
 *  - the net of light that ripples throw on the floor, and the shade of buildings and people on it (ground-light picture)
 *  - water takes red out of the light first, so the deep middle is blue-green
 *  - the surface mirrors a panorama path-traced from the middle of the pool, with the building at its true distance
 *  - glitter where the ripples catch the low sun
 */
const K = CONFIG.unit, W = CONFIG.water;

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  uniform mat4 uToPool; varying vec2 vPool;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0); vPool = (uToPool * world).xz;
    vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tWater, tNet, tAround, tNoise; uniform float uTime, uHighlight; uniform vec3 uShape, uSun, uGlow; uniform vec4 uTurn, uWall; uniform vec2 uFountain, uEye; uniform vec2 uSunIn;
  varying vec2 vPool;
  ${LIGHT_GLSL}
  const vec3 TAKES = vec3(0.72, 0.115, 0.060);            // light lost per metre of water
  const vec3 SUNLIGHT = vec3(3.47, 2.76, 1.905);          // full sun on level ground
  float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

  vec2 slope(vec2 p, float t) {
    vec2 a = texture2D(tWater, (p + vec2(0.23, 0.14) * t) * 0.25).rg, b = texture2D(tWater, (vec2(p.y, -p.x) + vec2(-0.17, 0.19) * t) * 0.41).rg, c = texture2D(tWater, (p + vec2(-0.09, 0.21) * t) * 0.083).rg;
    vec2 s = (a - 0.5) + vec2(0.5 - b.y, b.x - 0.5) * 0.7 + (c - 0.5) * 0.7, d = p - uFountain; float r = length(d) + 1e-3;
    return s + d / r * exp(-r / 4.2) * smoothstep(1.0, 1.7, r) * (0.075 * cos(r * 15.0 - t * 9.5) + 0.055 * cos(r * 9.2 - t * 7.4 + 1.7));
  }
  vec3 mosaic(vec2 u, float px) {
    vec2 c = u * 20.0, f = abs(fract(c) - 0.5); float r = hash(floor(c)), show = 1.0 - smoothstep(0.02, 0.06, px);
    vec3 k = r < 0.35 ? mix(vec3(0.05, 0.30, 0.42), vec3(0.10, 0.44, 0.55), r / 0.35) : r < 0.70 ? mix(vec3(0.10, 0.44, 0.55), vec3(0.20, 0.58, 0.66), (r - 0.35) / 0.35) : r < 0.93 ? mix(vec3(0.20, 0.58, 0.66), vec3(0.36, 0.70, 0.74), (r - 0.70) / 0.23) : mix(vec3(0.36, 0.70, 0.74), vec3(0.55, 0.80, 0.80), (r - 0.93) / 0.07);
    float grout = smoothstep(0.455 - px * 6.0, 0.475, max(f.x, f.y));
    return mix(vec3(0.165, 0.505, 0.590), mix(k, vec3(0.50, 0.58, 0.56), grout * 0.8), show);
  }
  /** First point where a ray leaves the pool's outline: how many metres down it is by then. s = start, d = metres sideways per metre down. */
  float wallAt(vec2 s, vec2 d, float half_, float side) {
    float h2 = uShape.x * uShape.x * 0.25, a = -half_ * d.x * d.x / h2, b = side * d.y - 2.0 * half_ * s.x * d.x / h2, c = max(half_ * (1.0 - s.x * s.x / h2) + side * s.y, 0.0);
    if (abs(a) < 1e-5) return b < 0.0 ? -c / b : 1e3;
    float q = sqrt(max(b * b - 4.0 * a * c, 0.0)); return (-b - q) / (2.0 * a); // a < 0: this is the positive root
  }
  vec3 mirrored(vec3 p, vec3 r, float level) {
    float den = dot(r.xz, uWall.xy), t = (uWall.z - dot(p.xz, uWall.xy)) / den; vec3 d = r;
    if (den < -1e-3 && t > 0.0) { vec3 q = p + r * t; d = mix(normalize(vec3(q.x - uEye.x, q.y - p.y, q.z - uEye.y)), r, smoothstep(uWall.w, uWall.w + 6.0, q.y)); }
    vec3 c = textureLod(tAround, vec2(atan(d.x, -d.z) / 6.2831853, clamp(0.5 - asin(clamp(d.y, -1.0, 1.0)) / PI, 0.002, 0.998)), level).rgb; return c * c * c * 36.0;
  }
  void main() {
    vec3 P = vFogWorld, V = normalize(P - cameraPosition); float t = uTime, px = length(fwidth(P.xz));
    vec2 s = slope(P.xz, t) * ${W.ripple.toFixed(3)}; vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), r = reflect(V, n); r.y = abs(r.y) + 0.01; r = normalize(r);
    float nv = clamp(dot(-V, n), 0.02, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);

    // down through the water
    vec3 T = refract(V, n, 0.7502); vec2 way = T.xz / min(T.y, -0.1) * -1.0, d2 = vec2(dot(way, uTurn.xy), dot(way, uTurn.zw));
    float sA = wallAt(vPool, d2, uShape.y, 1.0), sB = wallAt(vPool, d2, uShape.z, -1.0), down = min(min(sA, sB), DEPTH); bool wall = down < DEPTH;
    vec2 q = P.xz + way * down, qp = vPool + d2 * down; float fade = px / nv;
    vec3 tile = wall ? mosaic(vec2(qp.x * 1.02, down), fade) : mosaic(q, fade);
    vec2 enters = q + uSunIn * down; vec3 l = groundLight(enters); float sun = sunShare(l);
    vec2 np = q * 0.25; float net = min(texture2D(tNet, np + vec2(0.021, 0.013) * t).r, texture2D(tNet, vec2(np.y, -np.x) * 0.83 + vec2(-0.017, 0.020) * t).r); net = net * net * 6.4;
    float spread = 1.0 - smoothstep(0.05, 0.35, px); vec3 direct = SUNLIGHT * sun * 0.86 * mix(1.0, net, 0.75 * spread) * (wall ? 0.45 : 1.0), soft = max(l - SUNLIGHT * sun, vec3(0.0)) * (wall ? 0.6 : 0.95);
    vec3 under = tile * (direct * exp(-TAKES * down * 1.41) + soft * exp(-TAKES * down * 1.2)); float path = down * length(vec3(way.x, 1.0, way.y));
    under = under * exp(-TAKES * path) + vec3(0.006, 0.060, 0.070) * dot(l, vec3(0.33)) * (1.0 - exp(-0.35 * path));
    under *= vec3(0.62, 0.74, 0.70) * (1.0 - 0.55 * exp(-down * 22.0)); // light lost at the surface, and the tide line

    vec3 above = mirrored(P, r, 1.0 + 2.6 * max(smoothstep(0.25, 0.75, nv), smoothstep(0.02, 0.25, px))); // seen from above, the ripples tilt the mirror image of a cloud so far that no outline is left of it
    // foam where the fountain's water comes down
    vec2 fd = P.xz - uFountain; float fr = length(fd), foam = smoothstep(0.9, 1.5, fr) * (1.0 - smoothstep(1.7, 3.0, fr));
    foam *= 0.10 + 0.75 * smoothstep(0.10, 0.75, texture2D(tNet, P.xz * 0.95 + vec2(0.05, 0.08) * t).r * 1.3 * texture2D(tNoise, P.zx * 0.35 - vec2(0.04, 0.03) * t).g); // a lace of bubbles
    vec3 lit = groundLight(P.xz); float open = sunShare(lit);
    vec3 c = mix(mix(under, above, F), lit * 0.62, foam);

    // the sun on the ripples: narrow and very bright, but kept below what would drown the picture
    vec3 h = normalize(uSun - V); float nh = max(dot(n, h), 0.0), a = 0.022 + 0.10 * smoothstep(0.02, 0.25, px), a2 = a * a, k = nh * nh * (a2 - 1.0) + 1.0, fh = 0.02 + 0.98 * pow(1.0 - max(dot(-V, h), 0.0), 5.0);
    c += min(vec3(10.0, 7.9, 5.4) * a2 / (PI * k * k) * fh / (4.0 * nv), vec3(26.0, 21.5, 15.5)) * open * ${W.glitter.toFixed(3)};

    gl_FragColor = vec4(c * ${K.toFixed(6)} * (1.0 + uGlow * uHighlight * 0.35), 1.0);
    #include <fog_fragment>
  }`.replaceAll('DEPTH', W.depth.toFixed(2));

/** `site` = the loaded model: its mesh with a material named "Water ..." becomes the pool (`poolShape` = [length, half width, half width]). */
export function createWater({ site, ground, sunDir }) {
  let mesh = null; site.root.traverse((o) => { if (o.isMesh && o.material?.name?.startsWith('Water')) mesh ??= o; });
  if (!mesh) return { update() {}, ready: Promise.resolve() };
  site.root.updateMatrixWorld(true);
  const shape = mesh.userData.poolShape ?? [32, 6.6, 4.4];
  // the pool's own frame, in metres (poolShape is measured from the middle of the zone the water belongs to)
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(); mesh.parent.matrixWorld.decompose(at, turn, size);
  const toPool = new THREE.Matrix4().compose(at, turn, new THREE.Vector3(1, 1, 1)).invert(), e = toPool.elements;
  const fountain = site.root.getObjectByName('Fountain_Base')?.getWorldPosition(new THREE.Vector3()) ?? at;
  const flat = Math.hypot(sunDir.x, sunDir.z), under = Math.tan(Math.asin(flat / 1.333)); // the sun's way through the water
  const repeat = { repeat: true, anisotropy: 4 }, pictures = {
    tWater: texture(`${LIVE}surface/water.webp`, repeat), tNet: texture(`${LIVE}surface/caustics.webp`, repeat), tNoise: texture(`${LIVE}surface/noise.webp`, { repeat: true, anisotropy: 8 }),
    tAround: texture(`${LIVE}sky/pool.webp`, { wrapS: THREE.RepeatWrapping }),
  };
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tLight: ground.uniforms.tLight, uRect: ground.uniforms.uRect,
    ...Object.fromEntries(Object.entries(pictures).map(([k, value]) => [k, { value }])),
    uTime: { value: 3 }, uHighlight: { value: 0 }, uGlow: ground.uniforms.uGlow, uSun: { value: sunDir }, uShape: { value: new THREE.Vector3(...shape) }, uToPool: { value: toPool },
    uTurn: { value: new THREE.Vector4(e[0], e[8], e[2], e[10]) }, uFountain: { value: new THREE.Vector2(fountain.x, fountain.z) }, uEye: { value: new THREE.Vector2(W.eye[0], W.eye[1]) }, uWall: { value: new THREE.Vector4(...W.wall) },
    uSunIn: { value: new THREE.Vector2(sunDir.x / flat, sunDir.z / flat).multiplyScalar(under) },
  };
  const material = new THREE.ShaderMaterial({ name: 'Water_Pool', fog: true, uniforms, vertexShader: VERT, fragmentShader: FRAG });
  material.zone = true; material.setHighlight = (v) => { uniforms.uHighlight.value = v; };
  mesh.material = material; mesh.castShadow = mesh.receiveShadow = false;
  return { mesh, material, update: (t) => { if (!reducedMotion) uniforms.uTime.value = t; }, ready: Promise.all(Object.values(pictures).map((p) => p.ready)) };
}
