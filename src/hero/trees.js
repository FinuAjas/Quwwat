import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { CLEAR_GLSL, OCT_GLSL, SITE_LIGHT_GLSL, SOLID, createCopier } from './forest.js';
import { bitmap, bytes, json } from './prefetch.js';
import { SUN_GLSL } from './shade.js';
import { viewMatrix } from './view.js';

/**
 * Trees close to the camera: real branches, and leaves in small bunches.
 *
 * The forest (forest.js) draws every tree as one photograph. Within `QUALITY.nearTrees` metres that photograph turns
 * (in half a second, `CHANGE`) into this model of the very same tree: its branches, plus about 1,500 bunches of twenty to thirty leaves. Each bunch
 * is two crossing cards with a picture of a real bunch: colour, outline and the direction every leaf faces, so leaves
 * catch the sun one by one, let it shine through, and move in the wind. Palms have curved fronds instead.
 * The light inside each tree (sun flecks, sky, light passed on by other leaves) was path-traced offline (tools/live3d).
 */
export const PLANT_PATH = './public/live3d/plants/';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Unpacks a picture sheet: colour on top, coverage below it, then the leaf directions at half size. `fronds`: the cells with half a palm leaf,
 * rib at the top. There the leaflets get closer together, and close up at the rib: otherwise one sees the sky along it from afar.
 */
export function createSheet(renderer, image, [W, H], fronds = []) {
  const src = new THREE.Texture(image), copy = createCopier(renderer);
  Object.assign(src, { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace, needsUpdate: true });
  const make = (w, h, format, body) => {
    const target = new THREE.WebGLRenderTarget(w, h, { format, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
    const m = new THREE.ShaderMaterial({ uniforms: { src: { value: src } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D src; void main() { ivec2 p = ivec2(gl_FragCoord.xy); ${body} }` });
    copy(target, 0, m); m.dispose();
    return target.texture;
  };
  const close = fronds.map(({ y, w, h }) => `if (p.y >= ${y} && p.y < ${y + h} && p.x < ${w}) { float v = (float(p.y - ${y}) + 0.5) / ${h}.0, c = a; for (int i = -4; i <= 4; i += 2) c = max(c, texelFetch(src, ivec2(clamp(p.x + i, 0, ${w - 1}), p.y + ${H}), 0).r); a = max(mix(c, a, smoothstep(0.45, 0.65, v)), 1.0 - smoothstep(0.05, 0.09, v)); }`).join(' ');
  const colour = make(W, H, THREE.RGBAFormat, `float a = texelFetch(src, p + ivec2(0, ${H}), 0).r; ${close} gl_FragColor = vec4(texelFetch(src, p, 0).rgb, a);`);
  const facing = make(W / 2, H / 2, THREE.RGFormat, `gl_FragColor = vec4(texelFetch(src, p + ivec2(0, ${2 * H}), 0).r, texelFetch(src, p + ivec2(${W / 2}, ${2 * H}), 0).r, 0.0, 1.0);`);
  src.dispose(); image.close?.();
  return { colour, facing };
}

/** Collects cards, strips and solid parts into one geometry. `kind`: 0 plain, 1 to 4 bark, 8 palm fronds, 9 leaves with a picture. */
export function createBuilder(meta, buffer) {
  const P = [], N = [], T = [], UV = [], L = [], C = [], I = [], unit = meta.unit, [W, H] = meta.size;
  const push = (p, n, t, u, v, l, c, kind) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2], kind); T.push(t[0], t[1], t[2], t[3] ?? 127); UV.push(u, v); L.push(l[0], l[1], l[2], l[3]); C.push(c[0], c[1], c[2], 255); return P.length / 3 - 1; };
  const view = (Type, at, n) => new Type(buffer, at, n), PLAIN = [64, 64, 64]; // a tint of 64 leaves the picture's colour alone
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);

  /** Crossing cards. `share` < 1 keeps that part of them and enlarges those, for plants further away. */
  function cards({ cards: [at, n], kind }, share = 1, second = true) {
    const cell = meta.cells[kind], d = new DataView(buffer), keep = Math.ceil(n * share), grow = share < 1 ? 0.92 / Math.sqrt(share) : 1, S = cell.S / 2 * grow;
    for (let i = 0; i < keep; i++) {
      const o = at + i * 20, c = [0, 1, 2].map((k) => d.getInt16(o + k * 2, true) / unit), x = [0, 1, 2].map((k) => d.getInt8(o + 6 + k) / 127), z = [0, 1, 2].map((k) => d.getInt8(o + 9 + k) / 127);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], s = [0, 1, 2].map((k) => d.getUint8(o + 12 + k) / 170), v = d.getUint8(o + 15), l = [0, 1, 2, 3].map((k) => d.getUint8(o + 16 + k)), b = (a) => a.map((q) => Math.round(q * 127));
      for (let side = 0; side < (second ? 2 : 1); side++) { // face on, then edge on
        const up = side ? z : y, n3 = side ? y.map((q) => -q) : z, su = side ? s[2] : s[1], k = side * cell.k + v, u0 = ((k % cell.per) * cell.w + 1) / W, v0 = (cell.y + Math.floor(k / cell.per) * cell.h + 1) / H, du = (cell.w - 2) / W, dv = (cell.h - 2) / H;
        const at4 = (a, e) => c.map((q, j) => q + x[j] * a * S * s[0] + up[j] * e * S * su);
        const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, e]) => push(at4(a, e), b(n3), b(x), u0 + (a * 0.5 + 0.5) * du, v0 + (0.5 - e * 0.5) * dv, l, PLAIN, 9));
        quad(...ids);
      }
    }
  }
  function solid({ solid: s, bark = 0 }, light = true) {
    const p = view(Int16Array, s.pos, s.n * 3), n = view(Int8Array, s.dir, s.n * 3), uv = s.uv != null ? view(Int16Array, s.uv, s.n * 2) : null, l = s.light != null ? view(Uint8Array, s.light, s.n * 4) : null, c = s.colour != null ? view(Uint8Array, s.colour, s.n * 4) : null, f = view(Uint16Array, s.index[0], s.index[1]), base = P.length / 3;
    for (let i = 0; i < s.n; i++) push([p[i * 3] / unit, p[i * 3 + 1] / unit, p[i * 3 + 2] / unit], [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]], [127, 0, 0], uv ? uv[i * 2] / 2000 : 0, uv ? uv[i * 2 + 1] / 2000 : 0, l ? l.subarray(i * 4, i * 4 + 4) : [255, 60, 60, 0], c && !c[i * 4 + 3] ? c.subarray(i * 4, i * 4 + 3) : [64, 64, 64], light ? (c ? (c[i * 4 + 3] ? bark + 1 : 0) : bark + 1) : 0);
    for (const i of f) I.push(base + i);
  }
  /** Palm fronds: each half is a strip from the rib to the leaflet tips. */
  function strips({ strips: s, kind }) {
    const cell = meta.cells[kind], [n, sec, w] = s.shape, p = view(Int16Array, s.pos, s.n * 3), q = view(Int8Array, s.dir, s.n * 3), uv = view(Uint8Array, s.uv, s.n * 2), t = view(Uint8Array, s.tint, s.n * 3), l = view(Uint8Array, s.light, s.n * 4), base = P.length / 3;
    for (let i = 0; i < s.n; i++) {
      const k = i % (sec * w), row = Math.floor(k / w), a = i + (row < sec - 1 ? w : 0), b = a - w, d = [0, 1, 2].map((j) => p[a * 3 + j] - p[b * 3 + j]), len = Math.hypot(...d) || 1; // along the rib
      push([p[i * 3] / unit, p[i * 3 + 1] / unit, p[i * 3 + 2] / unit], [q[i * 3], q[i * 3 + 1], q[i * 3 + 2]], d.map((v) => Math.round((v / len) * 127)), (uv[i * 2] / 255 * (cell.w - 2) + 1) / W, (cell.y + 4 + uv[i * 2 + 1] / 255 * (cell.h - 5)) / H, l.subarray(i * 4, i * 4 + 4), t.subarray(i * 3, i * 3 + 3), 8);
      if (row < sec - 1 && k % w < w - 1) quad(base + i, base + i + 1, base + i + w + 1, base + i + w);
    }
  }
  function build() {
    const g = new THREE.BufferGeometry(), big = P.length / 3 > 65535;
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aFace', new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute('aSide', new THREE.BufferAttribute(new Int8Array(T), 4, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aLight', new THREE.BufferAttribute(new Uint8Array(L), 4, true)); g.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(C), 4, true)); g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(I) : new Uint16Array(I), 1));
    return g;
  }
  return { cards, solid, strips, build };
}

/** Sun flecks: a small noise in which every brightness is equally common, so a share `x` of it is darker than `x`. */
export function createFlecks(size = 64) {
  let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), a = new Float32Array(size * size), order = [...a.keys()];
  for (const [n, k] of [[8, 0.35], [16, 1], [32, 0.7]]) { const g = Float32Array.from({ length: n * n }, rnd), s = size / n; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const fx = x / s, fy = y / s, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, q = (p, r) => g[((r + n) % n) * n + ((p + n) % n)]; a[y * size + x] += k * ((q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v); } }
  order.sort((p, q) => a[p] - a[q]); const d = new Uint8Array(size * size); order.forEach((i, r) => { d[i] = (r / order.length) * 255; });
  const t = new THREE.DataTexture(d, size, size, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 aFace, aSide, aLight, aTint; // direction + kind, direction across, light, tint
  attribute vec4 aPos;   // x, y, z of the foot, scale
  attribute vec4 aKind;  // type, mirrored (+ twice the share of the photograph, 0-255), brightness, hue
  uniform vec4 uShape[TYPES]; uniform float uCrown[TYPES]; uniform vec3 uMatchSun[TYPES], uMatchSky[TYPES]; uniform vec2 uSide, uWind;
  varying vec3 vMatchSun, vMatchSky, vTint; varying vec4 vCrown; varying vec2 vVary; varying float vFade, vPart;
  centroid varying vec3 vWorld, vN, vT, vB; centroid varying vec4 vLight; centroid varying vec2 vUv2; // read inside each triangle: thin leaves get bright dots otherwise
  ${OCT_GLSL}${CLEAR_GLSL}
  void main() {
    int type = int(aKind.x + 0.5); float s = aPos.w, mirrored = mod(aKind.y, 2.0); vec3 p = position;
    float h = p.z * s; vPart = aFace.w * 127.0;
    float gust = 0.5 + 0.5 * sin(uWind.x * 0.31 + aPos.x * 0.021 + aPos.z * 0.017), a = uWind.x + aPos.x * 0.9 + aPos.z * 0.7; // the whole crown leans, bunches of leaves flutter
    p.xy += uWind.y * h * h * (0.4 + gust) * 0.00042 * vec2(sin(a * 0.9), cos(a * 0.77));
    if (vPart > 7.5) p += uWind.y * (0.3 + gust) * 0.013 * vec3(sin(uWind.x * 2.3 + p.x * 2.1 + p.z * 1.7), cos(uWind.x * 1.9 + p.y * 2.3 + p.z), sin(uWind.x * 2.9 + p.x * 1.3 - p.y * 1.9));
    vWorld = aPos.xyz + toWorld(mirrorTree(p, uSide, mirrored)) * s;
    vec3 n = normalize(aFace.xyz), t = normalize(aSide.xyz + vec3(1e-4)), b = cross(n, t);
    vN = toWorld(mirrorTree(n, uSide, mirrored)); vT = toWorld(mirrorTree(t, uSide, mirrored)); vB = toWorld(mirrorTree(b, uSide, mirrored));
    vec3 mid = aPos.xyz + toWorld(mirrorTree(uShape[type].xyz, uSide, mirrored)) * s; vCrown = vec4(mid, uCrown[type] * s);
    vFade = floor(aKind.y * 0.5) / 255.0;
    vFade += clearOfSight(mid, uShape[type].w * s, uCrown[type] * s) - 1.0; // below zero: too close, dissolves
    vMatchSun = uMatchSun[type]; vMatchSky = uMatchSky[type];
    vUv2 = uv; vLight = aLight; vVary = aKind.zw; vTint = aTint.rgb * (255.0 / 64.0);
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

/** Coverage of a leaf picture that keeps its amount of leaf in the distance, and a crisp edge up close. */
export const COVER_GLSL = /* glsl */`
  float leafCover(float a, vec2 texel, bool frond) {
    vec2 dx = dFdx(texel), dy = dFdy(texel); float level = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    if (frond) return mix(clamp((a - 0.5) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0), a, smoothstep(0.2, 1.4, level)); // leaflets stay feathery
    a *= 1.0 + level * 0.30; return clamp((a - 0.45) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0);
  }`;

const BARK = CONFIG.forest?.bark ? ` * vec3(${CONFIG.forest.bark.map((v) => v.toFixed(3))})` : ''; // optional: colour of the sky light on trunks, compared with the one on leaves
// optional (CONFIG.forest.hotspot): leaves that face the visitor are mostly in the sun when the sun stands behind the visitor
const HOTSPOT = CONFIG.forest?.hotspot ? `    if (vKind >= 8) light.x = pow(light.x, 1.0 - ${CONFIG.forest.hotspot.toFixed(2)} * pow(max(dot(toCam, uSunDir), 0.0), 4.0));\n` : '';
// optional (createNearTrees({ lights })): the shade of neighbours is looked up in the sun's shadow map, as far as that reaches; otherwise the grid says how high the shade is
const GRID_OPEN = 'smoothstep(-2.2, 2.2, E.y - site.x)', SUN_OPEN = CONFIG.forest?.sunMap ? `sunOpen(E, ${GRID_OPEN})` : GRID_OPEN;
const SUN_MAP = CONFIG.forest?.sunMap ? /* glsl */`
${SUN_GLSL}
  uniform mat4 uSunMap; uniform vec3 uSunSoft; // blur across and up, distance kept from the tree's own card
  float sunOpen(vec3 e, float grid) {
    vec3 c = (uSunMap * vec4(e, 1.0)).xyz; vec2 b = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(b.x, b.y)), s = 0.0; if (k <= 0.0) return grid; c.z -= uSunSoft.z;
${QUALITY.softShadows ? `    s = sunLookWide(c, 3);` : `    float a = ign(gl_FragCoord.xy) * 6.2831853; for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + 0.5) / 6.0), t = a + float(i) * 2.39996; s += sunLook(c + vec3(r * vec2(cos(t), sin(t)) * uSunSoft.xy, 0.0)) / 6.0; }`}
    return mix(grid, s, k);
  }` : '';
const FRONDS = CONFIG.forest?.fronds ? `    if (vKind == 8) fleck = clamp((light.x - texture2D(tFlecks, f * ${CONFIG.forest.fronds[0].toFixed(3)}).r) / ${CONFIG.forest.fronds[1].toFixed(2)} + 0.5, 0.0, 1.0);\n` : ''; // optional: larger, softer flecks on palm leaves (size, softness), for views from very close
const FRAG = /* glsl */`
  precision highp sampler2DArray;
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tLeaf, tFacing, tFlecks; uniform sampler2DArray tBark; uniform vec2 uSheet, uTune; uniform float uColour, uBounce; uniform vec3 uSunColor, uSkyColor, uBounceTint;
  varying vec3 vMatchSun, vMatchSky, vTint; varying vec4 vCrown; varying vec2 vVary; varying float vFade, vPart;
  centroid varying vec3 vWorld, vN, vT, vB; centroid varying vec4 vLight; centroid varying vec2 vUv2;
  ${SITE_LIGHT_GLSL}${SOLID}
  ${COVER_GLSL}
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }${SUN_MAP}
  void main() {
    if (vFade > 0.0 && ign(gl_FragCoord.xy) <= vFade) discard; // the forest's photograph of this tree fills these pixels
    int vKind = int(vPart + 0.5); float alpha = 1.0, thin = 0.0, gloss = 0.0; vec3 colour = vec3(0.0), N = normalize(vN), n = N, toCam = normalize(cameraPosition - vWorld);
    if (vKind >= 8) {
      vec4 t = texture2D(tLeaf, vUv2); alpha = leafCover(t.a, vUv2 * uSheet, vKind == 8); if (alpha < 0.08) discard;
      vec2 q = texture2D(tFacing, vUv2).rg * 2.0 - 1.0; float side = dot(N, toCam) < 0.0 ? -1.0 : 1.0;
      n = normalize(vT * q.x + vB * q.y + N * sqrt(max(1.0 - dot(q, q), 0.05))) * side; colour = t.rgb * t.rgb * uColour * vTint; thin = 0.36; gloss = 1.0;
    } else if (vKind > 0) { vec3 t = texture(tBark, vec3(vUv2, float(vKind - 1))).rgb; colour = t * t * uColour; }
    else { colour = vTint * vTint * uColour / 15.88; gloss = 0.5; } // plain parts: the byte holds the square root of the colour
    colour *= vec3(1.0 + 0.045 * vVary.y, 1.0, 1.0 - 0.06 * vVary.y) * exp2(vVary.x * 0.16);
    vec4 light = vLight * vLight;
${HOTSPOT}    // shade and sky around the tree, as in forest.js
    vec3 rel = vWorld - vCrown.xyz; float along = dot(rel, uSunDir), half2 = max(along * along - dot(rel, rel) + vCrown.w * vCrown.w, 0.0); vec3 E = vWorld + uSunDir * max(sqrt(half2) - along, 0.0);
    vec4 site = siteLight(E.xz); float open = ${SUN_OPEN};
    float above = mix(1.0, uTune.x, smoothstep(-3.0, 7.0, site.y - vWorld.y) * site.z);
    // the baked share of sunlight arrives as flecks, drawn out along the sun's rays
    vec3 sx = normalize(vec3(uSunDir.z, 0.0, -uSunDir.x)), sy = cross(uSunDir, sx); vec2 f = vec2(dot(vWorld, sx), dot(vWorld, sy)) * 0.62; float soft = clamp(length(fwidth(f)) * 14.0, 0.10, 1.0);
    float grain = texture2D(tFlecks, f).r, fleck = mix(clamp((light.x - grain) / soft + 0.5, 0.0, 1.0), light.x, smoothstep(0.55, 1.0, soft));
    if (vKind < 8) fleck = mix(fleck, light.x, 0.72); // on bark the flecks lie over each other and blur
${FRONDS}    vec3 sun = uSunColor * mix(uTune.y, 1.0, open) * vMatchSun, sky = uSkyColor * above * vMatchSky;${SOLID && ' vec2 solid = solidShade(vWorld); sun *= solid.x; sky *= solid.y;'} float nl = dot(n, uSunDir), face = 0.5 + 0.5 * dot(n, N);
    vec3 through = min(colour * vec3(2.25, 2.05, 1.3), 0.6);
    vec3 c;
    if (vKind >= 8) {
      float front = mix(light.z, light.y, face), back = mix(light.y, light.z, face);
      c = (colour * (1.0 - thin) * max(nl, 0.0) + through * thin * max(-nl, 0.0)) * fleck * sun + colour * (1.0 - thin) * (front * sky + light.w * uBounce * uBounceTint * sun) + through * thin * (back * sky + light.w * uBounce * uBounceTint * sun);
      vec3 h = normalize(uSunDir + toCam); float nh = max(dot(n, h), 0.0), a2 = 0.05, d = nh * nh * (a2 - 1.0) + 1.0, fr = 0.04 + 0.96 * pow(1.0 - max(dot(toCam, h), 0.0), 5.0);
      c += (a2 / (d * d) * 0.25 * fr * max(nl, 0.0) * fleck * sun + (0.03 + 0.25 * pow(1.0 - max(dot(n, toCam), 0.0), 5.0)) * smoothstep(-0.2, 0.9, reflect(-toCam, n).y) * front * sky) * gloss * (1.0 - thin); // the leaves' gloss
    } else c = colour * (fleck * sun + light.y * sky${BARK} + light.w * uBounce * uBounceTint * sun);
    gl_FragColor = vec4(c / PI, alpha * (1.0 + min(vFade, 0.0))${CONFIG.forest?.leafGap ? ` * smoothstep(${CONFIG.forest.leafGap.map((v) => v.toFixed(2))}, distance(cameraPosition, vWorld))` : ''});
    #include <fog_fragment>
  }`;

const CHANGE = 0.45; // seconds in which a tree turns from a photograph into a model, or back, once it has come near enough: none stays half of each, however slowly the view moves

export async function createNearTrees({ renderer, forest, lights = null }) {
  const sun = lights?.sun;
  const range = QUALITY.nearTrees; if (!range) return { group: new THREE.Group(), update() {}, rest() {} };
  const [meta, buffer, image, bark] = await Promise.all([json(`${PLANT_PATH}trees.json`), bytes(`${PLANT_PATH}trees.bin`), bitmap(`${PLANT_PATH}trees.webp`), bitmap(`${PLANT_PATH}bark.webp`)]);
  const { colour, facing } = createSheet(renderer, image, meta.size, Object.entries(meta.cells).filter(([name]) => name.startsWith('frond')).map(([, cell]) => cell)), F = forest.uniforms, types = forest.meta.trees;

  // four repeating bark pictures → one texture array
  const barks = new THREE.WebGLArrayRenderTarget(128, 256, 4, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  Object.assign(barks.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType });
  const barkSrc = new THREE.Texture(bark), copy = createCopier(renderer); Object.assign(barkSrc, { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace, needsUpdate: true });
  for (let k = 0; k < 4; k++) { const m = new THREE.ShaderMaterial({ uniforms: { src: { value: barkSrc } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D src; void main() { gl_FragColor = vec4(texelFetch(src, ivec2(gl_FragCoord.xy) + ivec2(${k * 128}, 0), 0).rgb, 1.0); }` }); copy(barks, k, m); m.dispose(); }
  barkSrc.dispose(); bark.close?.();

  const wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) };
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tSite: F.tSite, uSiteRect: F.uSiteRect, uSunDir: F.uSunDir, uShape: F.uShape, uCrown: F.uCrown, uSide: F.uSide, uSunColor: F.uSunColor, uSkyColor: F.uSkyColor, uTune: F.uTune, uAway: F.uAway, uSight: F.uSight,
    tLeaf: { value: colour }, tFacing: { value: facing }, tBark: { value: barks.texture }, tFlecks: { value: createFlecks() }, uSheet: { value: new THREE.Vector2(...meta.size) }, uColour: { value: meta.colour }, uBounce: { value: meta.bounce }, uBounceTint: { value: new THREE.Color(0.62, 1, 0.2) }, uWind: wind, ...(sun && { ...lights.shade?.uniforms, uSunMap: { value: sun.shadow.matrix }, uSunSoft: { value: new THREE.Vector3() } }),
    // small corrections per type, measured so that the average colour equals that of the photographs in forest.js
    ...Object.fromEntries([['uMatchSun', 0], ['uMatchSky', 3]].map(([k, o]) => [k, { value: types.map((t) => new THREE.Vector3(...(meta.types[t.name]?.match ?? [1, 1, 1, 1, 1, 1]).slice(o, o + 3))) }])),
  };
  const material = new THREE.ShaderMaterial({ name: 'NearTrees', defines: { TYPES: types.length }, uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true, alphaToCoverage: true, side: THREE.DoubleSide });

  // ---- two levels per type: every bunch up close, a third of them (larger) further out ----
  const group = new THREE.Group(); group.name = 'NearTrees';
  const MAX = 220, split = Math.min(range * 0.5, 34);
  const sets = types.map((t) => { const d = meta.types[t.name]; return d ? [1, 0.36].map((share) => {
    const b = createBuilder(meta, buffer); if (d.cards) b.cards(d, share); if (d.strips) b.strips(d); b.solid(d);
    const base = b.build(), g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    for (const k of ['aPos', 'aKind']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Mesh(g, material); m.name = `Near_${t.name}`; m.frustumCulled = false; m.visible = false; m.layers.set(2); m.matrixAutoUpdate = false; group.add(m); return m;
  }) : null; });

  // ---- which trees are near? ----
  const CELL = 30, grid = new Map(), key = (i, j) => i * 4096 + j;
  forest.trees.forEach((t) => { const k = key(Math.floor(t.x / CELL), Math.floor(t.z / CELL)); (grid.get(k) ?? grid.set(k, []).get(k)).push(t); });
  const nearer = types.map((t) => (t.name.startsWith('coco') ? QUALITY.palms ?? 1 : 1)), most = Math.min(...nearer); // palms count as nearer than they are: their thin leaves suffer most from being a photograph
  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(), last = new THREE.Matrix4(), c = new THREE.Vector3(), from = new THREE.Vector3(1e9, 0, 0), rel = new THREE.Vector3(), found = [];
  /** How far every tree has become a model (0-1), in a picture that the photographs look it up in. One for the visitor's view, one for looks from elsewhere. */
  const book = () => { const n = forest.trees.length, data = new Uint8Array(256 * Math.ceil(n / 256)), texture = new THREE.DataTexture(data, 256, data.length / 256, THREE.RedFormat); texture.needsUpdate = true; return { level: new Float32Array(n), turn: new Uint32Array(n), data, texture, on: [], changing: false }; };
  const own = book(), other = book();
  let seen = -1, before = -1, turn = 0;
  /** `share` of the usual distance: on slow devices more trees stay photographs. `aside`: a look from somewhere else (a mirror); the next one is the visitor's own again. */
  function update(time, camera, share = 1, aside = false) {
    if (sun?.shadow.map) { const c = sun.shadow.camera; uniforms.uSunSoft.value.set(0.45 / (c.right - c.left), 0.45 / (c.top - c.bottom), 0.7 / (c.far - c.near)); }
    wind.value.x = time; viewMatrix(camera, m4); c.setFromMatrixPosition(camera.matrixWorld); const at = aside ? other : own, far = range * share;
    if (!aside && m4.equals(last) && share === seen && !at.changing) { before = time; return; }
    const step = aside ? 0 : (time - before) / CHANGE, cut = aside || seen < 0 || step <= 0 || step > 0.6 || c.distanceTo(from) > 8; // a picture of its own, or one that hardly has to do with the last: everything changes at once
    if (!aside) { before = time; last.copy(m4); from.copy(c); } seen = aside ? -1 : share; frustum.setFromProjectionMatrix(m4); turn++;
    found.length = 0; for (const s of sets) if (s) for (const m of s) m.geometry.instanceCount = 0;
    const were = at.on, note = (id, v) => { at.level[id] = v; const b = Math.round(v * 255); if (at.data[id] !== b) { at.data[id] = b; at.texture.needsUpdate = true; } }; at.on = []; at.changing = false;
    const near = split * share, r = Math.ceil((far / most + 9) / CELL), ci = Math.floor(c.x / CELL), cj = Math.floor(c.z / CELL);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (const t of grid.get(key(i, j)) ?? []) {
      if (!sets[t.type]) continue; const { id } = t, v = types[t.type], y = t.y + v.c[2] * t.s, d = Math.hypot(t.x - c.x, y - c.y, t.z - c.z), old = at.level[id], want = d * nearer[t.type] < far * (old > 0 ? 1.02 : 1) ? 1 : 0; if (!want && !old) continue;
      ball.center.set(t.x, y, t.z); ball.radius = v.R * t.s * 1.05; const shows = frustum.intersectsSphere(ball), level = cut || !shows ? want : old + Math.min(Math.max(want - old, -step), step);
      at.turn[id] = turn; note(id, level); if (level !== want) at.changing = true; if (!level) continue; at.on.push(id);
      if (shows && !forest.gone(rel.set(t.x - c.x, y - c.y, t.z - c.z), v.R * t.s, F.uCrown.value[t.type] * t.s)) found.push({ t, d });
    }
    for (const id of were) if (at.turn[id] !== turn) note(id, 0); // left behind
    found.sort((a, b) => a.d - b.d); // nearest first: the graphics card skips what is behind
    for (const { t, d } of found) {
      const g = sets[t.type][d < near ? 0 : 1].geometry, k = g.instanceCount; if (k >= MAX) continue;
      g.attributes.aPos.array.set([t.x, t.y, t.z, t.s], k * 4); g.attributes.aKind.array.set([t.type, t.mirror + 2 * (255 - at.data[t.id]), t.light, t.hue], k * 4); g.instanceCount++;
    }
    for (const s of sets) if (s) for (const m of s) { const n = m.geometry.instanceCount; m.visible = n > 0; if (n) for (const k of ['aPos', 'aKind']) { const a = m.geometry.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } }
    F.tNear.value = at.texture; F.uNear.value = 1;
  }
  /** No tree up close: all of them are photographs until the next `update`. For pictures nobody looks at closely. */
  function rest() { F.uNear.value = 0; seen = -1; for (const s of sets) if (s) for (const m of s) m.visible = false; }
  return { group, update, rest, uniforms, sheet: { colour, facing }, meta };
}
