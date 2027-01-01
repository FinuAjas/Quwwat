import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { LAWN_GLSL, LIGHT_GLSL, NOISE_GLSL, groundKinds } from './ground.js';

/**
 * Blades of grass on the lawns near the camera. From further away the painted lawn (ground.js) is enough.
 *
 * The lawns are divided into fields of a few square metres. A field gets its tufts when the camera comes near. The further
 * away, the fewer and the wider the blades: every tuft has a distance of its own at which it sinks into the ground, so
 * nothing appears or vanishes at once (`createBlades`, which Good Hope Flats uses too).
 * Here they stand on the triangles of the land, take its colour and its light, and `ground-kind` (what lies on top at every
 * quarter of a metre) keeps them off paths, kerbs and bare earth.
 */
export const SIDE = 4; // metres
const LAWN = 40; // the lawn's number in ground-kind
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  attribute vec3 aBlade; // across, up, number of the blade
  attribute vec4 aSpot;  // where the tuft stands, its rank (0..1): low ones are still there far away
  attribute vec4 aTone;  // a quarter of the lawn's colour there; how deep inside the lawn it is
  uniform vec3 uLawn, uSun; uniform vec2 uWind; uniform sampler2D tDetail; // uLawn: all tufts up to, none beyond (metres), half the width of a blade per metre of distance
  varying vec3 vLight;
  ${NOISE_GLSL}${LIGHT_GLSL}${LAWN_GLSL}
  float h1(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    vec3 foot = aSpot.xyz; vec2 g = foot.xz; float d = distance(foot, cameraPosition), end = min(uLawn.y, uLawn.x / sqrt(aSpot.w));
    float id = fract(dot(g, vec2(3.17, 7.93))) * 83.0 + aBlade.z * 7.31, r = h1(id), r2 = h1(id + 3.7), r3 = h1(id + 9.1), t = aBlade.y, lean = 0.20 + 0.75 * r3, a = r2 * 6.2831853;
    float lush = texture2D(tNoise, g * 0.11).r, tall = mix(0.026, 0.062, r) * mix(0.72, 1.35, smoothstep(0.35, 0.68, lush)) * (1.0 - smoothstep(0.70 * end, end, d)) * smoothstep(0.50, 0.98, aTone.a);
    vec2 away = vec2(cos(a), sin(a)), across = vec2(-away.y, away.x); float wide = tall > 0.004 ? max(0.0021, uLawn.z * d) * (0.75 + 0.5 * r3) : 0.0;
    vec3 p = foot; p.xz += away * 0.075 * sqrt(h1(id + 5.5)) + across * aBlade.x * wide * (1.0 - t * t) + away * tall * lean * pow(t, 1.8); p.y += tall * (t - lean * 0.40 * t * t) - 0.012;
    p.xz += uWind.y * tall * t * t * 0.10 * vec2(sin(uWind.x * 2.1 + g.x * 1.3 + r * 3.0), cos(uWind.x * 1.7 + g.y * 1.1 + r * 3.0));
    // colour: that of the painted lawn, but every blade differs a little, and some are dry
    vec3 e = textureLod(tDetail, vec2(g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8) * 0.17, 2.0).rgb - 0.5, w = textureLod(tDetail, vec2(g.x * 0.28 + g.y * 0.96, g.y * 0.28 - g.x * 0.96) * 0.046, 1.0).rgb - 0.5;
    vec3 c = lawnColour(aTone.rgb * 0.25, nB(g + 17.0, 0.45), nA(g, 0.22), vec3(0.0), e, w) * mix(0.55, 1.75, h1(id + 1.3) * h1(id + 1.7)); c = mix(c, c * vec3(2.3, 1.55, 1.25), step(0.955, h1(id + 2.9)));
    // light: what falls on the ground there, its sun on either side of the blade; down between the blades it is dark
    vec3 n = normalize(vec3(-away.x, 0.15 + 1.3 * lean * t, -away.y)), l = groundLight(g), sky = min(l, vec3(0.80, 0.76, 0.72)), sun = (l - sky) / uSun.y;
    float seen = dot(n, cameraPosition - p) < 0.0 ? -1.0 : 1.0, lit = dot(n, uSun) * seen;
    vLight = c * (sky * mix(0.40, 1.15, t) + sun * mix(0.30, 1.10, t) * (lit > 0.0 ? vec3(0.60 * lit) : vec3(0.78, 0.70, 0.36) * -lit)) * ${CONFIG.unit.toFixed(6)};
    vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; if (wide == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  varying vec3 vLight;
  void main() {
    gl_FragColor = vec4(vLight, 1.0);
    #include <fog_fragment>
  }`;

/** Where lawn lies on top, 0..1, as a function of x and z: 1 inside, less within a quarter of a metre of its edge. */
async function lawnMap() {
  const { kinds, width: w, height: h } = await groundKinds(), [x0, y0, x1, y1] = CONFIG.ground.site, is = kinds.map((kind) => (kind === LAWN ? 1 : 0));
  const at = (x, z) => {
    const u = (x - x0) / (x1 - x0) * w - 0.5, v = (z + y1) / (y1 - y0) * h - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > w - 2 || j > h - 2) return 0;
    const a = u - i, b = v - j, k = j * w + i; return (is[k] * (1 - a) + is[k + 1] * a) * (1 - b) + (is[k + w] * (1 - a) + is[k + w + 1] * a) * b;
  };
  /** Is there any lawn in this rectangle? */
  const any = (ax, az, bx, bz) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / (x1 - x0) * w)), i1 = Math.min(w - 1, Math.floor((bx - x0) / (x1 - x0) * w)), j0 = Math.max(0, Math.floor((az + y1) / (y1 - y0) * h)), j1 = Math.min(h - 1, Math.floor((bz + y1) / (y1 - y0) * h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (is[j * w + i]) return true; return false;
  };
  return { at, any };
}

/** Random numbers that are the same at every visit. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** An empty field in column i and row j. */
export const createField = (i, j) => ({ box: new THREE.Box3(), mesh: null, seed: Math.imul(i, 73856093) ^ Math.imul(j, 19349663) });

/**
 * The blades on `fields` (see `createField`), for any kind of ground. `scatter(field, rnd, tufts, put)` picks the places, `tufts` of them per
 * square metre: put(x, y, z, a, b, c, d), where a to d (0..1) reach the vertex shader of `material` as aTone. `uLawn` (a uniform) is told how
 * far the blades reach. The field nearest to `from` is there from the start, so that the shader can be prepared.
 */
export function createBlades({ fields, scatter, material, uLawn, from, wind }) {
  const group = new THREE.Group(), [perMetre, full, reach, pieces] = QUALITY.lawn, blades = 14, v = new THREE.Vector3(...from); group.name = 'Lawn';
  // ---- a tuft: blades of one or two pieces ----
  const B = [], I = [];
  for (let k = 0; k < blades; k++) { const o = B.length / 3; for (let p = 0; p < pieces; p++) { B.push(-1, p / pieces, k, 1, p / pieces, k); if (p) I.push(o + p * 2 - 2, o + p * 2 - 1, o + p * 2, o + p * 2 - 1, o + p * 2 + 1, o + p * 2); } B.push(0, 1, k); I.push(o + pieces * 2 - 2, o + pieces * 2 - 1, o + pieces * 2); }
  const blade = new THREE.Float32BufferAttribute(B, 3), order = new THREE.BufferAttribute(new Uint16Array(I), 1);

  function sow(field) {
    const rnd = dice(field.seed), spots = [], tones = [];
    scatter(field, rnd, perMetre / blades, (x, y, z, ...tone) => { spots.push(x, y, z, 0); tones.push(...tone); });
    // in random order: the first ones of the list are spread over the whole field
    const n = spots.length / 4, S = new Float32Array(spots), C = new Uint8Array(tones.map((c) => Math.min(255, Math.round(c * 255))));
    for (let k = n - 1; k > 0; k--) { const o = Math.floor(rnd() * (k + 1)); for (let c = 0; c < 4; c++) { const s = S[k * 4 + c], q = C[k * 4 + c]; S[k * 4 + c] = S[o * 4 + c]; S[o * 4 + c] = s; C[k * 4 + c] = C[o * 4 + c]; C[o * 4 + c] = q; } }
    for (let k = 0; k < n; k++) S[k * 4 + 3] = (k + 0.5) / n;
    const g = new THREE.InstancedBufferGeometry(), own = (array, normalized) => new THREE.InstancedBufferAttribute(array, 4, normalized).onUpload(forget); g.setIndex(order); g.setAttribute('aBlade', blade); g.setAttribute('aSpot', own(S, false)); g.setAttribute('aTone', own(C, true));
    g.boundingSphere = field.box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 0.2; g.instanceCount = n;
    const mesh = new THREE.Mesh(g, material); mesh.name = 'Lawn_field'; mesh.matrixAutoUpdate = false; mesh.layers.set(2); mesh.visible = false; group.add(mesh); field.mesh = mesh; field.count = n;
  }
  function forget() { this.array = null; } // the graphics card has them now
  function clear(field) { group.remove(field.mesh); field.mesh.geometry.dispose(); field.mesh = null; }

  const middle = fields.reduce((best, f) => (f.box.distanceToPoint(v) < best.box.distanceToPoint(v) ? f : best), fields[0]); if (middle) sow(middle);
  const last = new THREE.Vector3(Infinity, 0, 0), missing = []; let before = 0, calm = false;
  /** `share` of the usual distances: less on slow devices. `height` = how high the picture is, in pixels. `atOnce`: for a single picture, otherwise new fields are sown one after another. */
  function update(time, camera, share = 1, height = 1080, atOnce = false) {
    if (wind) wind.x = time; const far = reach * share, eye = camera.position; uLawn.value.set(full * share, far, 1.1 / (camera.projectionMatrix.elements[5] * height));
    if (calm && share === before && eye.distanceToSquared(last) < 0.01) return; last.copy(eye); before = share; missing.length = 0;
    for (const f of fields) {
      const d = f.box.distanceToPoint(eye); if (d > far * 1.2) { if (f.mesh) { f.mesh.visible = false; if (d > far * 2 && f !== middle) clear(f); } continue; }
      if (!f.mesh) { f.away = d; missing.push(f); if (!atOnce) continue; sow(f); }
      f.mesh.visible = d < far && f.count > 0; f.mesh.geometry.instanceCount = Math.ceil(f.count * Math.min(1, (full * share / Math.max(d, 0.1)) ** 2));
    }
    calm = atOnce || missing.length < 2; if (atOnce || !missing.length) return;
    missing.sort((a, b) => a.away - b.away); sow(missing[0]); if (!calm) sow(missing[1]); last.x = Infinity; // they show in the next picture
  }
  return { group, update, fields };
}

/** The lawns of Mountain Courtyard. */
export async function createLawn({ terrain, ground }) {
  if (!QUALITY.lawn || !terrain) return { group: new THREE.Group(), update() {} };
  const lawn = await lawnMap(), fields = new Map();

  // ---- the triangles of the land that carry lawn, field by field ----
  terrain.updateWorldMatrix(true, false);
  const { position, color } = terrain.geometry.attributes, { index } = terrain.geometry, v = new THREE.Vector3(), P = new Float32Array(position.count * 3), [x0, y0, x1, y1] = CONFIG.ground.site;
  for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(terrain.matrixWorld).toArray(P, i * 3);
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t) * 3, b = index.getX(t + 1) * 3, c = index.getX(t + 2) * 3, ax = Math.min(P[a], P[b], P[c]), bx = Math.max(P[a], P[b], P[c]), az = Math.min(P[a + 2], P[b + 2], P[c + 2]), bz = Math.max(P[a + 2], P[b + 2], P[c + 2]);
    if (bx < x0 || ax > x1 || bz < -y1 || az > -y0 || !lawn.any(ax, az, bx, bz)) continue;
    const i = Math.floor((ax + bx) / 2 / SIDE), j = Math.floor((az + bz) / 2 / SIDE), key = `${i},${j}`, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3;
    if (!fields.has(key)) fields.set(key, { ...createField(i, j), triangles: [] });
    const f = fields.get(key); f.triangles.push(a / 3, b / 3, c / 3); f.box.expandByPoint(v.set(ax, y, az)); f.box.expandByPoint(v.set(bx, y, bz));
  }
  function scatter({ triangles: T }, rnd, tufts, put) {
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2, n = Math.floor(area * tufts + rnd());
      for (let k = 0; k < n; k++) {
        let p = rnd(), q = rnd(); if (p + q > 1) { p = 1 - p; q = 1 - q; } const x = P[a] + ux * p + wx * q, z = P[a + 2] + uz * p + wz * q, inside = lawn.at(x, z); if (inside < 0.5) continue;
        const tone = (get) => (color[get](T[t]) * (1 - p - q) + color[get](T[t + 1]) * p + color[get](T[t + 2]) * q), R = tone('getX'), G = tone('getY'), L = tone('getZ');
        if (G / (R + G + L) < 0.53 || R * 0.2126 + G * 0.7152 + L * 0.0722 < 0.085) continue; // the ground shows bare earth or fallen leaves here
        put(x, P[a + 1] + uy * p + wy * q, z, R * 4, G * 4, L * 4, inside);
      }
    }
  }
  const wind = new THREE.Vector2(0, reducedMotion ? 0 : 1), material = new THREE.ShaderMaterial({
    name: 'Lawn', vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...Object.fromEntries(['tDetail', 'tNoise', 'tLight', 'uRect', 'uSun', 'uLawn'].map((k) => [k, ground.uniforms[k]])), uWind: { value: wind } },
  });
  return createBlades({ fields: [...fields.values()], scatter, material, uLawn: ground.uniforms.uLawn, from: CONFIG.siteCenter, wind });
}
