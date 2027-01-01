import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { CLEAR_GLSL, OCT_GLSL, SITE_LIGHT_GLSL, SOLID, createCopier } from './forest.js';
import { bitmap, bytes, json } from './prefetch.js';
import { viewMatrix } from './view.js';

/**
 * Trees close to the camera: real branches, and leaves in small bunches.
 *
 * The forest (forest.js) draws every tree as one photograph. Within `QUALITY.nearTrees` metres that photograph fades
 * into this model of the very same tree: its branches, plus about 1,500 bunches of twenty to thirty leaves. Each bunch
 * is two crossing cards with a picture of a real bunch: colour, outline and the direction every leaf faces, so leaves
 * catch the sun one by one, let it shine through, and move in the wind. Palms have curved fronds instead.
 * The light inside each tree (sun flecks, sky, light passed on by other leaves) was path-traced offline (tools/live3d).
 */
export const PLANT_PATH = './public/live3d/plants/';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Unpacks a picture sheet: colour on top, coverage below it, then the leaf directions at half size. */
export function createSheet(renderer, image, [W, H]) {
  const src = new THREE.Texture(image), copy = createCopier(renderer);
  Object.assign(src, { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace, needsUpdate: true });
  const make = (w, h, format, body) => {
    const target = new THREE.WebGLRenderTarget(w, h, { format, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
    const m = new THREE.ShaderMaterial({ uniforms: { src: { value: src } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D src; void main() { ivec2 p = ivec2(gl_FragCoord.xy); ${body} }` });
    copy(target, 0, m); m.dispose();
    return target.texture;
  };
  const colour = make(W, H, THREE.RGBAFormat, `gl_FragColor = vec4(texelFetch(src, p, 0).rgb, texelFetch(src, p + ivec2(0, ${H}), 0).r);`);
  const facing = make(W / 2, H / 2, THREE.RGFormat, `gl_FragColor = vec4(texelFetch(src, p + ivec2(0, ${2 * H}), 0).r, texelFetch(src, p + ivec2(${W / 2}, ${2 * H}), 0).r, 0.0, 1.0);`);
  src.dispose(); image.close?.();
  return { colour, facing };
}

const NONE = [0, 0];
/** The triangles of the largest separate parts (trunk, main branches) of a solid, `most` of them or a few more. */
function thickest(pos, index, n, most) {
  const up = Int32Array.from({ length: n }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, parts = new Map(), at = (i, k) => pos[index[i] * 3 + k];
  for (let i = 0; i < index.length; i += 3) { up[top(index[i])] = top(index[i + 1]); up[top(index[i + 1])] = top(index[i + 2]); }
  for (let i = 0; i < index.length; i += 3) {
    const r = top(index[i]), part = parts.get(r) ?? parts.set(r, { area: 0, list: [] }).get(r), a = [0, 1, 2].map((k) => at(i + 1, k) - at(i, k)), b = [0, 1, 2].map((k) => at(i + 2, k) - at(i, k));
    part.area += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); part.list.push(index[i], index[i + 1], index[i + 2]);
  }
  const out = []; for (const part of [...parts.values()].sort((a, b) => b.area - a.area)) { if (out.length >= most * 3) break; for (const i of part.list) out.push(i); } return out;
}

/** Collects cards, strips and solid parts into one geometry. `kind`: 0 plain, 1 to 4 bark, 8 palm fronds, 9 leaves with a picture. */
export function createBuilder(meta, buffer) {
  const P = [], N = [], T = [], UV = [], L = [], C = [], I = [], E = [], unit = meta.unit, [W, H] = meta.size;
  const push = (p, n, t, u, v, l, c, kind, edge = NONE) => { P.push(p[0], p[1], p[2]); E.push(edge[0], edge[1]); N.push(n[0], n[1], n[2], kind); T.push(t[0], t[1], t[2], t[3] ?? 127); UV.push(u, v); L.push(l[0], l[1], l[2], l[3]); C.push(c[0], c[1], c[2], 255); return P.length / 3 - 1; };
  const view = (Type, at, n) => new Type(buffer, at, n), PLAIN = [64, 64, 64]; // a tint of 64 leaves the picture's colour alone
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);

  /**
   * Bunches of leaves: two crossing cards each, or only one of them (`both` = false). For plants further away, `share` < 1 keeps that part of the bunches and
   * enlarges those; `turn` makes a single card that the shader turns to the camera (its size), `sun` its share of sunlight.
   */
  function cards({ cards: [at, n], kind }, share = 1, { turn = 0, sun = 1, both = !turn } = {}) {
    const cell = meta.cells[kind], d = new DataView(buffer), keep = Math.ceil(n * share), grow = (turn || (share < 1 ? 0.92 : 1)) / Math.sqrt(share), S = cell.S / 2 * grow;
    for (let i = 0; i < keep; i++) {
      const o = at + i * 20, c = [0, 1, 2].map((k) => d.getInt16(o + k * 2, true) / unit), x = [0, 1, 2].map((k) => d.getInt8(o + 6 + k) / 127), z = [0, 1, 2].map((k) => d.getInt8(o + 9 + k) / 127);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], s = [0, 1, 2].map((k) => d.getUint8(o + 12 + k) / 170), v = d.getUint8(o + 15), l = [0, 1, 2, 3].map((k) => Math.min(255, d.getUint8(o + 16 + k) * (k ? 1 : sun))), b = (a) => a.map((q) => Math.round(q * 127));
      for (let side = 0; side < (both ? 2 : 1); side++) { // face on, then edge on
        const up = side ? z : y, n3 = side ? y.map((q) => -q) : z, su = side ? s[2] : s[1], k = side * cell.k + v, u0 = ((k % cell.per) * cell.w + 1) / W, v0 = (cell.y + Math.floor(k / cell.per) * cell.h + 1) / H, du = (cell.w - 2) / W, dv = (cell.h - 2) / H;
        const at4 = (a, e) => c.map((q, j) => q + x[j] * a * S * s[0] + up[j] * e * S * su);
        const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, e]) => push(turn ? c : at4(a, e), b(n3), b(x), u0 + (a * 0.5 + 0.5) * du, v0 + (0.5 - e * 0.5) * dv, l, PLAIN, 9, turn ? [a * S * s[0], e * S * su] : NONE));
        quad(...ids);
      }
    }
  }
  /** Trunk and branches. `most`: only the thickest ones, up to about this many triangles, for plants further away. */
  function solid({ solid: s, bark = 0 }, light = true, most = 0) {
    const p = view(Int16Array, s.pos, s.n * 3), n = view(Int8Array, s.dir, s.n * 3), uv = s.uv != null ? view(Int16Array, s.uv, s.n * 2) : null, l = s.light != null ? view(Uint8Array, s.light, s.n * 4) : null, c = s.colour != null ? view(Uint8Array, s.colour, s.n * 4) : null, base = P.length / 3; let f = view(Uint16Array, s.index[0], s.index[1]);
    if (most) f = thickest(p, f, s.n, most);
    for (let i = 0; i < s.n; i++) push([p[i * 3] / unit, p[i * 3 + 1] / unit, p[i * 3 + 2] / unit], [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]], [127, 0, 0], uv ? uv[i * 2] / 2000 : 0, uv ? uv[i * 2 + 1] / 2000 : 0, l ? l.subarray(i * 4, i * 4 + 4) : [255, 60, 60, 0], c && !c[i * 4 + 3] ? c.subarray(i * 4, i * 4 + 3) : [64, 64, 64], light ? (c ? (c[i * 4 + 3] ? bark + 1 : 0) : bark + 1) : 0);
    for (const i of f) I.push(base + i);
  }
  /** Palm fronds: each half is a strip from the rib to the leaflet tips. `step` = 2: every second section only, for plants further away. */
  function strips({ strips: s, kind }, step = 1) {
    const cell = meta.cells[kind], [n, sec, w] = s.shape, p = view(Int16Array, s.pos, s.n * 3), q = view(Int8Array, s.dir, s.n * 3), uv = view(Uint8Array, s.uv, s.n * 2), t = view(Uint8Array, s.tint, s.n * 3), l = view(Uint8Array, s.light, s.n * 4), base = P.length / 3;
    for (let i = 0; i < s.n; i++) {
      const k = i % (sec * w), row = Math.floor(k / w), a = i + (row < sec - 1 ? w : 0), b = a - w, d = [0, 1, 2].map((j) => p[a * 3 + j] - p[b * 3 + j]), len = Math.hypot(...d) || 1; // along the rib
      push([p[i * 3] / unit, p[i * 3 + 1] / unit, p[i * 3 + 2] / unit], [q[i * 3], q[i * 3 + 1], q[i * 3 + 2]], d.map((v) => Math.round((v / len) * 127)), (uv[i * 2] / 255 * (cell.w - 2) + 1) / W, (cell.y + 1 + uv[i * 2 + 1] / 255 * (cell.h - 2)) / H, l.subarray(i * 4, i * 4 + 4), t.subarray(i * 3, i * 3 + 3), 8);
      const on = row % step ? 0 : Math.min(step, sec - 1 - row) * w; if (on && k % w < w - 1) quad(base + i, base + i + 1, base + i + on + 1, base + i + on);
    }
  }
  function build() {
    const g = new THREE.BufferGeometry(), big = P.length / 3 > 65535; if (E.some((v) => v)) g.setAttribute('aEdge', new THREE.Float32BufferAttribute(E, 2));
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
  attribute vec4 aKind;  // type, mirrored, brightness, hue
  attribute vec2 aEdge;  // cards that turn to the camera: from the middle to this corner (metres at scale 1); otherwise 0
  uniform vec4 uShape[TYPES]; uniform float uCrown[TYPES]; uniform vec3 uMatchSun[TYPES], uMatchSky[TYPES]; uniform vec2 uSide, uFade, uWind;
  varying vec3 vMatchSun, vMatchSky, vWorld, vN, vT, vB, vTint; varying vec4 vLight, vCrown; varying vec2 vUv2, vVary; varying float vFade, vPart;
  ${OCT_GLSL}${CLEAR_GLSL}
  void main() {
    int type = int(aKind.x + 0.5); float s = aPos.w; vec3 p = position;
    float h = p.z * s; vPart = aFace.w * 127.0;
    float gust = 0.5 + 0.5 * sin(uWind.x * 0.31 + aPos.x * 0.021 + aPos.z * 0.017), a = uWind.x + aPos.x * 0.9 + aPos.z * 0.7; // the whole crown leans, bunches of leaves flutter
    p.xy += uWind.y * h * h * (0.4 + gust) * 0.00042 * vec2(sin(a * 0.9), cos(a * 0.77));
    if (vPart > 7.5) p += uWind.y * (0.3 + gust) * 0.013 * vec3(sin(uWind.x * 2.3 + p.x * 2.1 + p.z * 1.7), cos(uWind.x * 1.9 + p.y * 2.3 + p.z), sin(uWind.x * 2.9 + p.x * 1.3 - p.y * 1.9));
    vWorld = aPos.xyz + toWorld(mirrorTree(p, uSide, aKind.y)) * s;
    vec3 n = normalize(aFace.xyz), t = normalize(aSide.xyz + vec3(1e-4)), b = cross(n, t);
    vN = toWorld(mirrorTree(n, uSide, aKind.y)); vT = toWorld(mirrorTree(t, uSide, aKind.y)); vB = toWorld(mirrorTree(b, uSide, aKind.y));
    if (aEdge.x != 0.0) { vec3 d = normalize(cameraPosition - vWorld), x = normalize(vT - d * dot(vT, d) + 1e-3); vWorld += (x * aEdge.x + cross(d, x) * aEdge.y) * s; } // turns round its long side
    vec3 mid = aPos.xyz + toWorld(mirrorTree(uShape[type].xyz, uSide, aKind.y)) * s; vCrown = vec4(mid, uCrown[type] * s);
    float away = distance(cameraPosition, mid); vFade = smoothstep(uFade.x, uFade.y, away);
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
// optional (createNearTrees({ sun })): the shade of neighbours is looked up in the sun's shadow map, as far as that reaches; otherwise the grid says how high the shade is
const GRID_OPEN = 'smoothstep(-2.2, 2.2, E.y - site.x)', SUN_OPEN = CONFIG.forest?.sunMap ? `sunOpen(E, ${GRID_OPEN})` : GRID_OPEN;
const SUN_MAP = CONFIG.forest?.sunMap ? /* glsl */`
  #include <packing>
  uniform sampler2D tSunMap; uniform mat4 uSunMap; uniform vec3 uSunSoft; // blur across and up, distance kept from the tree's own card
  float sunOpen(vec3 e, float grid) {
    vec3 c = (uSunMap * vec4(e, 1.0)).xyz; vec2 b = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(b.x, b.y)), a = ign(gl_FragCoord.xy) * 6.2831853, s = 0.0; if (k <= 0.0) return grid;
    for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + 0.5) / 6.0), t = a + float(i) * 2.39996; s += step(c.z - uSunSoft.z, unpackRGBAToDepth(textureLod(tSunMap, c.xy + r * vec2(cos(t), sin(t)) * uSunSoft.xy, 0.0))); }
    return mix(grid, s / 6.0, k);
  }` : '';
const FRONDS = CONFIG.forest?.fronds ? `    if (vKind == 8) fleck = clamp((light.x - texture2D(tFlecks, f * ${CONFIG.forest.fronds[0].toFixed(3)}).r) / ${CONFIG.forest.fronds[1].toFixed(2)} + 0.5, 0.0, 1.0);\n` : ''; // optional: larger, softer flecks on palm leaves (size, softness), for views from very close
const FRAG = /* glsl */`
  precision highp sampler2DArray;
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tLeaf, tFacing, tFlecks; uniform sampler2DArray tBark; uniform vec2 uSheet, uTune; uniform float uColour, uBounce; uniform vec3 uSunColor, uSkyColor, uBounceTint;
  varying vec3 vMatchSun, vMatchSky, vWorld, vN, vT, vB, vTint; varying vec4 vLight, vCrown; varying vec2 vUv2, vVary; varying float vFade, vPart;
  ${SITE_LIGHT_GLSL}${SOLID}
  ${COVER_GLSL}
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }${SUN_MAP}
  void main() {
    if (vFade > 0.0 && ign(gl_FragCoord.xy) <= vFade) discard; // the forest's photograph of this tree fills these pixels
    int vKind = int(vPart + 0.5); float alpha = 1.0, thin = 0.0, gloss = 0.0; vec3 colour = vec3(0.0), N = normalize(vN), n = N, toCam = normalize(cameraPosition - vWorld);
    if (vKind >= 8) {
      vec4 t = texture2D(tLeaf, vUv2); alpha = leafCover(t.a, vUv2 * uSheet, vKind == 8); if (vKind == 9) alpha *= smoothstep(0.05, 0.30, abs(dot(N, toCam))); if (alpha < 0.08) discard; // bunches seen from the edge would be thin lines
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
${FRONDS}    vec3 matchSun = vMatchSun, matchSky = vMatchSky; if (vKind < 8) { const vec3 k = vec3(0.3, 0.6, 0.1); matchSun = vec3(min(dot(matchSun, k), 1.4)); matchSky = vec3(min(dot(matchSky, k), 1.4)); } // their tint is meant for leaves: it would turn bark purple
    vec3 sun = uSunColor * mix(uTune.y, 1.0, open) * matchSun, sky = uSkyColor * above * matchSky;${SOLID && ' vec2 solid = solidShade(vWorld); sun *= solid.x; sky *= solid.y;'} float nl = dot(n, uSunDir), face = 0.5 + 0.5 * dot(n, N);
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

// the models in the sun's shadow map, see `casters`: thin leaves cover a dot of the map only in part, so only some of those dots are filled
const CAST_VERT = /* glsl */`
  attribute vec4 aFace, aPos, aKind; uniform vec2 uSide; varying vec2 vUv2; varying float vPart;
  ${OCT_GLSL}
  void main() { vUv2 = uv; vPart = aFace.w * 127.0; gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + toWorld(mirrorTree(position, uSide, aKind.y)) * aPos.w, 1.0); }`;
const CAST_FRAG = /* glsl */`
  #include <packing>
  uniform sampler2D tLeaf; uniform vec2 uSheet; varying vec2 vUv2; varying float vPart;
  ${COVER_GLSL}
  void main() {
    if (vPart > 7.5 && leafCover(texture2D(tLeaf, vUv2).a, vUv2 * uSheet, vPart < 8.5) <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
  }`;

/**
 * How a tree gets simpler with its distance: `to` = metres up to which a level is used (in the camera's normal field of view; a wider one
 * shows everything smaller), share of the bunches of leaves, `turn` = one card that
 * always faces the camera in place of two crossing ones (its size) and `sun` = light on it (both measured so that a crown stays as full and as bright), `wood` = triangles of trunk and
 * branches, `step` = every how manieth section of a palm frond.
 */
const LEVELS = [{ to: 34, share: 1 }, { to: 80, share: 0.36, sun: 1.035 }, { to: 190, share: 0.24, turn: 0.865, sun: 1.13, wood: 300, step: 2 }, { to: 1e9, share: 0.17, turn: 0.865, sun: 1.14, wood: 150, step: 3 }];
const NORMAL = Math.tan(THREE.MathUtils.degToRad(CONFIG.camera.fov / 2)); // the field of view the distances are meant for

// photograph and model of a tree change over within this share of the distance: while the view moves, and when it rests (then nobody should see half of each)
const SOFT = 0.07, SHARP = 0.002, GROWING = 0.35; // the last one while the distance itself changes
const SPEED = 0.45; // share of the full distance that is added or taken away per second then

/** What stands for the models where there are none (yet). */
export const noTrees = () => ({ group: new THREE.Group(), update() {}, rest() {} });
/** What has to be downloaded for them. */
export const TREE_FILES = ['trees.json', 'trees.bin', 'trees.webp', 'bark.webp'].map((name) => PLANT_PATH + name);

/** `breathe`: pauses while the models are put together (see prepare.js). `grow`: they are added to a running scene, and spread from the camera outwards. */
export async function createNearTrees({ renderer, forest, sun = null, breathe = () => {}, grow = false }) {
  const range = QUALITY.nearTrees; if (!range) return noTrees();
  const [meta, buffer, image, bark] = await Promise.all([json(TREE_FILES[0]), bytes(TREE_FILES[1]), bitmap(TREE_FILES[2]), bitmap(TREE_FILES[3])]);
  const { colour, facing } = createSheet(renderer, image, meta.size), F = forest.uniforms, types = forest.meta.trees;

  // four repeating bark pictures → one texture array
  const barks = new THREE.WebGLArrayRenderTarget(128, 256, 4, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  Object.assign(barks.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType });
  const barkSrc = new THREE.Texture(bark), copy = createCopier(renderer); Object.assign(barkSrc, { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace, needsUpdate: true });
  for (let k = 0; k < 4; k++) { const m = new THREE.ShaderMaterial({ uniforms: { src: { value: barkSrc } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D src; void main() { gl_FragColor = vec4(texelFetch(src, ivec2(gl_FragCoord.xy) + ivec2(${k * 128}, 0), 0).rgb, 1.0); }` }); copy(barks, k, m); m.dispose(); }
  barkSrc.dispose(); bark.close?.();

  const fade = new THREE.Vector2(...(grow ? [-2, -1] : [range * (1 - SHARP), range])), wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) };
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tSite: F.tSite, uSiteRect: F.uSiteRect, uSunDir: F.uSunDir, uShape: F.uShape, uCrown: F.uCrown, uSide: F.uSide, uSunColor: F.uSunColor, uSkyColor: F.uSkyColor, uTune: F.uTune, uAway: F.uAway, uSight: F.uSight,
    tLeaf: { value: colour }, tFacing: { value: facing }, tBark: { value: barks.texture }, tFlecks: { value: createFlecks() }, uSheet: { value: new THREE.Vector2(...meta.size) }, uColour: { value: meta.colour }, uBounce: { value: meta.bounce }, uBounceTint: { value: new THREE.Color(0.62, 1, 0.2) }, uFade: { value: fade }, uWind: wind, ...(sun && { tSunMap: { value: null }, uSunMap: { value: sun.shadow.matrix }, uSunSoft: { value: new THREE.Vector3() } }),
    // small corrections per type, measured so that the average colour equals that of the photographs in forest.js
    ...Object.fromEntries([['uMatchSun', 0], ['uMatchSky', 3]].map(([k, o]) => [k, { value: types.map((t) => new THREE.Vector3(...(meta.types[t.name]?.match ?? [1, 1, 1, 1, 1, 1]).slice(o, o + 3))) }])),
  };
  F.uFade.value.copy(fade);
  const material = new THREE.ShaderMaterial({ name: 'NearTrees', defines: { TYPES: types.length }, uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true, alphaToCoverage: true, side: THREE.DoubleSide });

  // ---- levels per type: every bunch up close, ever fewer and larger ones further out, in the end without the thin branches ----
  const group = new THREE.Group(); group.name = 'NearTrees';
  /** A mesh for up to `room` trees; none stands there yet. `stand` puts one there, `placed` follows after the last one. */
  function copies(base, room, name) {
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.instanceCount = 1; // (of size 0 so far)
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    for (const k of ['aPos', 'aKind']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Mesh(g, material); m.name = name; m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; return m;
  }
  const stand = ({ geometry: g }, t) => { const k = g.instanceCount++ * 4; g.attributes.aPos.array.set([t.x, t.y, t.z, t.s], k); g.attributes.aKind.array.set([t.type, t.mirror, t.light, t.hue], k); };
  const placed = (m) => { const n = m.geometry.instanceCount; m.visible = n > 0; if (n) for (const k of ['aPos', 'aKind']) { const a = m.geometry.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } };
  const level = (t, d, room, { share, turn, sun, wood, step }) => {
    const b = createBuilder(meta, buffer); if (d.cards) b.cards(d, share, { turn, sun }); if (d.strips) b.strips(d, step); b.solid(d, true, wood);
    const m = copies(b.build(), room, `Near_${t.name}`); m.layers.set(2); group.add(m); return m;
  };
  const sets = [];
  for (const [type, t] of types.entries()) {
    const d = meta.types[t.name], room = forest.trees.reduce((n, q) => n + (q.type === type), 0), set = d && room ? [] : null; sets.push(set);
    if (set) for (const l of LEVELS) { await breathe(); set.push(level(t, d, room, l)); }
  }

  // ---- which trees are near? ----
  const CELL = 30, grid = new Map(), key = (i, j) => i * 4096 + j;
  forest.trees.forEach((t) => { const k = key(Math.floor(t.x / CELL), Math.floor(t.z / CELL)); (grid.get(k) ?? grid.set(k, []).get(k)).push(t); });
  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(), last = new THREE.Matrix4(), c = new THREE.Vector3(), rel = new THREE.Vector3(), found = [];
  let seen = 1, band = SHARP, before = 0, reach = grow ? 0 : 1; // reach = the share of the range in use: it follows what is wanted little by little
  /** `share` of the usual distance: on slow devices more trees stay photographs. `aside`: a look from somewhere else (a mirror); the next one is the visitor's own again. */
  function update(time, camera, share = 1, aside = false) {
    if (sun?.shadow.map) { const c = sun.shadow.camera; uniforms.tSunMap.value = sun.shadow.map.texture; uniforms.uSunSoft.value.set(0.45 / (c.right - c.left), 0.45 / (c.top - c.bottom), 0.7 / (c.far - c.near)); }
    wind.value.x = time; viewMatrix(camera, m4); const rests = m4.equals(last), want = share ** 2.2; // the ranges are large: on slow devices they shrink faster than the other distances
    if (!aside) {
      const dt = Math.max(0, Math.min(time - before, 0.1)); before = time; last.copy(m4); reach += THREE.MathUtils.clamp(want - reach, -SPEED * dt, SPEED * dt);
      band += ((reach !== want ? GROWING : rests ? SHARP : SOFT) - band) * (1 - Math.exp(-6 * dt));
    }
    const far = range * reach; fade.set(Math.min(far * (1 - band), far - 0.01), far); F.uFade.value.copy(fade); if (rests && !aside && reach === seen) return; seen = aside ? -1 : reach; frustum.setFromProjectionMatrix(m4); c.setFromMatrixPosition(camera.matrixWorld);
    found.length = 0; for (const s of sets) if (s) for (const m of s) m.geometry.instanceCount = 0;
    const wide = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / NORMAL / share, r = Math.ceil((far + 9) / CELL), ci = Math.floor(c.x / CELL), cj = Math.floor(c.z / CELL);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (const t of grid.get(key(i, j)) ?? []) {
      const s = sets[t.type]; if (!s) continue; const v = types[t.type], y = t.y + v.c[2] * t.s, d = Math.hypot(t.x - c.x, y - c.y, t.z - c.z); if (d > far + 1 || forest.gone(rel.set(t.x - c.x, y - c.y, t.z - c.z), v.R * t.s, F.uCrown.value[t.type] * t.s)) continue;
      ball.center.set(t.x, y, t.z); ball.radius = v.R * t.s * 1.05; if (frustum.intersectsSphere(ball)) found.push({ t, d });
    }
    found.sort((a, b) => a.d - b.d); // nearest first: the graphics card skips what is behind
    for (const { t, d } of found) {
      let n = 0; while (d * wide > LEVELS[n].to) n++;
      stand(sets[t.type][n], t);
    }
    for (const s of sets) if (s) s.forEach(placed);
  }
  /** No tree up close: all of them are photographs until the next `update`. For pictures nobody looks at closely. */
  function rest() { F.uFade.value.set(-2, -1); seen = -1; for (const s of sets) if (s) for (const m of s) m.visible = false; }
  /**
   * For a sun whose shadow map is drawn only now and then: the models themselves throw the shadows of the trees, leaf by leaf, in place of
   * the outlines of forest.js. They are on a `layer` of their own. `cast()`, before the map is drawn, picks the trees whose shadow it can hold.
   */
  function casters(layer) {
    const shades = new THREE.Group(), depth = new THREE.ShaderMaterial({ name: 'TreeShadows', uniforms: { tLeaf: uniforms.tLeaf, uSheet: uniforms.uSheet, uSide: F.uSide }, vertexShader: CAST_VERT, fragmentShader: CAST_FRAG, side: THREE.DoubleSide }); shades.name = 'TreeShadows';
    const own = sets.map((s, type) => { if (!s) return null; const { geometry } = s[1], m = copies(geometry, geometry.attributes.aPos.count, `Shade_${types[type].name}`); m.castShadow = true; m.customDepthMaterial = depth; m.layers.set(layer); shades.add(m); return m; });
    function cast() {
      const { shadow } = sun; shadow.updateMatrices(sun); for (const m of own) if (m) m.geometry.instanceCount = 0;
      for (const t of forest.trees) { const v = types[t.type]; ball.center.set(t.x, t.y + v.c[2] * t.s, t.z); ball.radius = v.R * t.s * 1.05; if (own[t.type] && shadow.getFrustum().intersectsSphere(ball)) stand(own[t.type], t); }
      for (const m of own) if (m) placed(m);
    }
    return { group: shades, cast };
  }
  return { group, update, rest, casters, uniforms, sheet: { colour, facing }, meta };
}
