import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { pack } from './files.js';
import { ROUND_SHADOW_GLSL } from './light.js';
import { viewMatrix } from '../hero/view.js';

/**
 * Palms, hedges, flowering shrubs, pots: everything in the garden except the big trees and the grass.
 *
 * The files hold one short record per leaf (foot, middle, tip, width, how much light it gets inside its plant). From these
 * a leaf becomes 2 to 10 triangles; the smallest ones are rounded up close and plain diamonds further away. Lists are in
 * random order, so plants further away use only the first part of theirs, with larger leaves. Each plant knows the light from six sides where it stands, worked out offline (tools/goodhope3d);
 * sun and shadows come from the scene's shadow map.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const CASTERS = 5; // layer of things that are only drawn into the sun's shadow map
// share of the leaves, up to which distance (metres, in a picture 1080 pixels high), and which of the three trunks. The fewer leaves, the larger they are.
const LEVELS = [[1, 15, 0], [0.6, 21, 0], [0.36, 30, 1], [0.21, 44, 1], [0.12, 72, 2], [0.07, Infinity, 2]].map(([share, reach, solid]) => ({ share, reach, solid, grow: share ** -0.4 })), ROUND = 2, NOTHING = new Float32Array(0); // ROUND: this many levels have rounded small leaves

/** How wide a leaf is along its length, and the same for the long leaflets of palms, which are folded into a V. */
const profile = (t) => Math.sin(Math.PI * t ** 0.85) ** 0.75, strap = (t) => Math.min(1, t * 8, (1 - t) * 3 + 0.05);
const TRUNK = { greytrunk: 1, bark: 2 }, ALONG = 5; // solid parts that carry a bark picture; the flame tree's bark follows its branches
const CUT = { gulleaf: 3, flame: 4 }; // leaves and flowers of the flame tree: cards with a feathery leaf or a flower of five petals cut out of them
const FOLD = [[0.28, 0.72], [0.25, 0.5, 0.75], [0.17, 0.42, 0.67, 0.84]]; // where along a leaflet the V has corners: few, usual, long ones

/** How much larger leaves are drawn when only `part` of them is in use. */
const growth = (grow, part) => Math.max(grow, Math.min(grow * 1.6, 0.92 / Math.sqrt(part)));
const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255), root = (v) => byte(Math.sqrt(v));
/** Lists of corners that are filled one after the other: place, offset from the leaf's middle, direction, colours, light. */
function corners(most) {
  const At = new Int16Array(most * 4), Off = new Int16Array(most * 4), Nor = new Int8Array(most * 4), Col = new Uint8Array(most * 4), Thr = new Uint8Array(most * 4), Lig = new Uint8Array(most * 4);
  return { At, Off, Nor, Col, Thr, Lig, n: 0 };
}

function build(name, meta, first, more, full) {
  const k = meta.kinds[name], lists = [first, more].filter((f) => f?.has(`leaf.${name}`)).map((f) => f.arrays(`leaf.${name}`)), S = k.scale, mats = meta.leafs.map((m) => meta.leaf[m]);
  const total = Math.min(lists.reduce((n, l) => n + l.foot.array.length / l.foot.size, 0), Math.ceil((k.leaves ?? 0) * full)), leafEnd = new Uint32Array(total + 1), plainEnd = new Uint32Array(total + 1), plainAt = new Uint32Array(total), steps = (points) => (points > 4 ? FOLD[2] : full > 0.5 ? FOLD[1] : FOLD[0]);
  const stems = [0, 1, 2].map((n) => (first.has(`solid.${name}.${n}`) ? first.arrays(`solid.${name}.${n}`) : null));
  let i = 0, most = stems.reduce((n, f) => n + (f ? f.at.array.length / 4 : 0), 0), ends = 0;
  for (const l of lists) for (let j = 0; j < l.foot.array.length / l.foot.size && i < total; j++, i++) { const points = l.light.array[4 * j + 3] & 15, n = k.fold ? steps(points).length : 0; most += k.fold ? 2 + 3 * n : points === 3 ? 8 : 2 * points - 2; ends += k.fold ? 12 * n : Math.max(2, points - 2) * 6; }
  const list = corners(most), { At, Off, Nor, Col, Thr, Lig } = list, leafIndex = new Uint32Array(ends); let e = 0;
  const three = (a, b, c) => { leafIndex[e++] = a; leafIndex[e++] = b; leafIndex[e++] = c; };

  // one leaf: middle (m), tip (t) and half its width (s), seen from its foot (f); colour and light
  let fx, fy, fz, mx, my, mz, tx, ty, tz, sx, sy, sz, cr, cg, cb, tr, tg, tb, thin, gloss, l0, l1, l2;
  /** A corner at `u` of the way along the midrib, moved by (x, y, z), facing (a, b, c) of any length. */
  function corner(u, x, y, z, a, b, c, p, q) {
    const o = list.n * 4, v = 4 * u * (1 - u) - 1, w = u * (2 * u - 1), len = Math.hypot(a, b, c) || 1;
    At[o] = Math.round((fx + mx) / S); At[o + 1] = Math.round((fy + my) / S); At[o + 2] = Math.round((fz + mz) / S); At[o + 3] = 1;
    Off[o] = Math.round((mx * v + tx * w + x) / S); Off[o + 1] = Math.round((my * v + ty * w + y) / S); Off[o + 2] = Math.round((mz * v + tz * w + z) / S);
    Nor[o] = Math.round((a / len) * 127); Nor[o + 1] = Math.round((b / len) * 127); Nor[o + 2] = Math.round((c / len) * 127);
    Col[o] = cr; Col[o + 1] = cg; Col[o + 2] = cb; Col[o + 3] = thin; Thr[o] = tr; Thr[o + 1] = tg; Thr[o + 2] = tb; Thr[o + 3] = gloss; Lig[o] = p; Lig[o + 1] = q; Lig[o + 2] = l2; Lig[o + 3] = 255;
    return list.n++;
  }
  /** A square card around (x, y, z): half its length (a) and half its width (b) as vectors, and what is cut out of it. */
  function card(x, y, z, ax, ay, az, bx, by, bz, cut) {
    const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, len = Math.hypot(nx, ny, nz) || 1, n = list.n;
    for (const [p, q] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      const o = list.n++ * 4; At[o] = Math.round(x / S); At[o + 1] = Math.round(y / S); At[o + 2] = Math.round(z / S); At[o + 3] = 1;
      Off[o] = Math.round((ax * p + bx * q) / S); Off[o + 1] = Math.round((ay * p + by * q) / S); Off[o + 2] = Math.round((az * p + bz * q) / S); Off[o + 3] = cut * q;
      Nor[o] = Math.round((nx / len) * 127); Nor[o + 1] = Math.round((ny / len) * 127); Nor[o + 2] = Math.round((nz / len) * 127); Nor[o + 3] = 127 * p;
      Col[o] = cr; Col[o + 1] = cg; Col[o + 2] = cb; Col[o + 3] = thin; Thr[o] = tr; Thr[o + 1] = tg; Thr[o + 2] = tb; Thr[o + 3] = gloss; Lig[o] = l0; Lig[o + 1] = l1; Lig[o + 2] = l2; Lig[o + 3] = 255;
    }
    three(n, n + 1, n + 2); three(n, n + 2, n + 3);
  }
  const part = Math.min(1, total / (k.leaves || 1)), bloom = Math.min(1, 0.5 / part); // of all petals in the file, half as many flowers
  const petal = (0.62 * Math.sqrt(0.5 / Math.min(0.5, part))) / growth(1, part);
  i = 0;
  for (const l of lists) for (let j = 0; j < l.foot.array.length / l.foot.size && i < total; j++, i++) {
    const f = l.foot.size * j, a = 4 * j, F = l.foot.array, B = l.bend.array, T = l.tip.array, D = l.side.array, G = l.light.array, what = G[a + 3], points = what & 15, m = mats[what >> 4], r = B[a + 3] / 127, R = k.reach / 127, W = k.wide / 127;
    fx = F[f] * S; fy = F[f + 1] * S; fz = F[f + 2] * S; mx = B[a] * R; my = B[a + 1] * R; mz = B[a + 2] * R; tx = T[a] * R; ty = T[a + 1] * R; tz = T[a + 2] * R; sx = D[a] * W; sy = D[a + 1] * W; sz = D[a + 2] * W; l0 = G[a]; l1 = G[a + 1]; l2 = G[a + 2];
    let s = 0; while (s < m.ramp.length - 2 && r > m.ramp[s + 1][0]) s++;
    const p = m.ramp[s], q = m.ramp[s + 1], t = Math.min(1, Math.max(0, (r - p[0]) / (q[0] - p[0] || 1))), c0 = p[1] + (q[1] - p[1]) * t, c1 = p[2] + (q[2] - p[2]) * t, c2 = p[3] + (q[3] - p[3]) * t, [h0, h1, h2] = m.through;
    cr = root(c0); cg = root(c1); cb = root(c2); tr = root(0.65 * h0 + 0.175 * c0 * (1 + h0)); tg = root(0.65 * h1 + 0.175 * c1 * (1 + h1)); tb = root(0.65 * h2 + 0.175 * c2 * (1 + h2)); thin = byte(m.thin); gloss = byte(1 - m.rough);
    const cut = CUT[meta.leafs[what >> 4]];
    if (cut) {
      const len = Math.hypot(tx, ty, tz) || 1, wide = Math.hypot(sx, sy, sz) || 1, a = len * petal;
      if (cut === CUT.gulleaf) card(fx + tx / 2, fy + ty / 2, fz + tz / 2, tx / 2, ty / 2, tz / 2, sx * 1.2, sy * 1.2, sz * 1.2, cut);
      else if ((i * 0.618034) % 1 < bloom) card(fx, fy, fz, (tx / len) * a, (ty / len) * a, (tz / len) * a, (sx / wide) * a, (sy / wide) * a, (sz / wide) * a, cut);
      leafEnd[i + 1] = e; continue;
    }
    if (k.fold) { // two blades that meet in the middle: their edges rise by `fold` of the leaf's length
      const dx = mx * 4 - tx, dy = my * 4 - ty, dz = mz * 4 - tz, ux = sy * dz - sz * dy, uy = sz * dx - sx * dz, uz = sx * dy - sy * dx, h = (k.fold * Math.hypot(dx, dy, dz)) / (Math.hypot(ux, uy, uz) || 1);
      const in0 = Math.min(255, l0 * Math.sqrt(k.rim[0])), in1 = Math.min(255, l1 * Math.sqrt(k.rim[2])), out0 = Math.min(255, l0 * Math.sqrt(k.rim[1])), out1 = Math.min(255, l1 * Math.sqrt(k.rim[3]));
      const put = (u, w, side) => { // side: -1 left edge, 0 middle, 1 right edge
        const v = 4 * (1 - 2 * u), g = 4 * u - 1, x = mx * v + tx * g, y = my * v + ty * g, z = mz * v + tz * g, bx = sx + ux * h * side, by = sy + uy * h * side, bz = sz + uz * h * side, up = side ? h : 0;
        return corner(u, (sx * side + ux * up) * w, (sy * side + uy * up) * w, (sz * side + uz * up) * w, by * z - bz * y, bz * x - bx * z, bx * y - by * x, side ? out0 : in0, side ? out1 : in1);
      };
      const start = put(0, 0, 0); let l = start, c = start, right = start;
      for (const u of steps(points)) {
        const w = strap(u), l3 = put(u, w, -1), c3 = put(u, w, 0), r3 = put(u, w, 1);
        if (c === start) { three(start, r3, c3); three(start, c3, l3); } else { three(c, right, r3); three(c, r3, c3); three(l, c, c3); three(l, c3, l3); }
        l = l3; c = c3; right = r3;
      }
      const end = put(1, 0, 0); three(c, right, end); three(l, c, end); leafEnd[i + 1] = e; continue;
    }
    const put = (u, w) => { const v = 4 * (1 - 2 * u), g = 4 * u - 1, x = mx * v + tx * g, y = my * v + ty * g, z = mz * v + tz * g; return corner(u, sx * w, sy * w, sz * w, sy * z - sz * y, sz * x - sx * z, sx * y - sy * x, l0, l1); };
    const start = put(0, 0), last = Math.max(3, points - 1); let left = start, right = start;
    for (let n = 1; n < last; n++) {
      const u = n / last, w = profile(u) * 1.06, a2 = put(u, -w), b2 = put(u, w);
      if (n === 1) three(start, b2, a2); else { three(left, right, b2); three(left, b2, a2); }
      left = a2; right = b2;
    }
    const end = put(1, 0); three(left, right, end); leafEnd[i + 1] = e;
    if (points === 3) { const w = profile(0.5) * 1.25; plainAt[i] = put(0.5, -w); put(0.5, w); } // the two corners of the plain diamond
  }
  const plain = new Uint32Array(e); let c = 0;
  for (i = 0; i < total; i++) { const a = plainAt[i]; if (a) { plain.set([a - 6, a + 1, a, a, a + 1, a - 1], c); c += 6; } else { plain.set(leafIndex.subarray(leafEnd[i], leafEnd[i + 1]), c); c += leafEnd[i + 1] - leafEnd[i]; } plainEnd[i + 1] = c; }
  // trunks, stems and pots
  const solids = stems.map((file) => {
    if (!file) return NOTHING;
    const { at, dir, light, index } = file, base = list.n, looks = meta.solid.map((m) => { const leaf = meta.leaf[m]; return { colour: [...(leaf ? leaf.ramp[1].slice(1) : meta.colour[m]).map(root), leaf ? byte(leaf.thin) : 0], through: [...(leaf ? leaf.through.map(root) : [0, 0, 0]), m === 'pot' || m === 'terra' ? 90 : leaf ? 150 : 20], bark: TRUNK[m] ?? 0, leaf: leaf ? 128 : 0 }; });
    for (let v = 0; v < at.array.length / 4; v++) {
      const look = looks[at.array[v * 4 + 3]], o = list.n++ * 4, u = v * light.size; let x = dir.array[v * dir.size] / 127, y = dir.array[v * dir.size + 1] / 127; const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) { const x0 = x; x = (1 - Math.abs(y)) * (x0 >= 0 ? 1 : -1); y = (1 - Math.abs(x0)) * (y >= 0 ? 1 : -1); } const len = Math.hypot(x, y, z);
      At[o] = at.array[v * 4]; At[o + 1] = at.array[v * 4 + 1]; At[o + 2] = at.array[v * 4 + 2]; Off[o + 3] = look.bark; const along = light.array[u + 2] * 256 + light.array[u + 3]; if (along) { At[o + 3] = -along; Nor[o + 3] = dir.array[v * dir.size + 2]; Off[o + 3] = ALONG; } Nor[o] = Math.round((x / len) * 127); Nor[o + 1] = Math.round((y / len) * 127); Nor[o + 2] = Math.round((z / len) * 127);
      Col.set(look.colour, o); Thr.set(look.through, o); Lig[o] = Lig[o + 1] = light.array[u]; Lig[o + 2] = light.array[u + 1]; Lig[o + 3] = look.leaf;
    }
    return index.map((q) => q + base);
  });
  const attributes = Object.fromEntries(Object.entries({ aAt: At, aOff: Off, aNor: Nor, aCol: Col, aThr: Thr, aLig: Lig }).map(([key, a]) => [key, new THREE.BufferAttribute(a, 4, true)]));
  const Index = most < 65536 ? Uint16Array : Uint32Array;
  return LEVELS.map(({ share, grow, solid }, n) => {
    const trunk = solids[solid], count = (n < ROUND ? leafEnd : plainEnd)[Math.min(total, Math.ceil((k.leaves ?? 0) * share))] ?? 0, I = new Index(count + trunk.length); I.set(trunk); I.set((n < ROUND ? leafIndex : plain).subarray(0, count), trunk.length);
    const g = new THREE.InstancedBufferGeometry(); for (const key in attributes) g.setAttribute(key, attributes[key]); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.userData.grow = growth(grow, part); return g;
  });
}

const PLACE = /* glsl */`
  attribute vec4 aAt, aOff, aNor, aCol, aThr, aLig; attribute vec4 m0, m1, m2, aVary; // aVary: row in the light table, brightness, hue, size of the leaves
  uniform float uScale; uniform vec2 uWind;
  vec3 plantAt(out mat3 turn) {
    float size = aVary.w;
    #ifdef SEEN // leaves right in front of a visitor's face make way
      if (aAt.w > 0.0) { vec4 c = vec4(aAt.xyz * uScale, 1.0); size *= smoothstep(0.35, 1.15, distance(vec3(dot(m0, c), dot(m1, c), dot(m2, c)), cameraPosition)); }
    #endif
    vec3 p = (aAt.xyz + aOff.xyz * size) * uScale; vec4 q = vec4(p, 1.0); vec3 w = vec3(dot(m0, q), dot(m1, q), dot(m2, q)); turn = transpose(mat3(m0.xyz, m1.xyz, m2.xyz));
    float h = w.y - m1.w, a = uWind.x + m0.w * 0.7 + m2.w * 0.9; w.xz += uWind.y * h * h * 0.0011 * vec2(sin(a * 1.1), cos(a * 0.83));
    if (aAt.w > 0.0) w += uWind.y * min(h, 1.5) * 0.0045 * vec3(sin(uWind.x * 2.3 + w.x * 5.0 + w.z * 3.0), sin(uWind.x * 2.9 + w.z * 6.0), cos(uWind.x * 1.9 + w.z * 5.0 - w.y * 4.0));
    return w;
  }`;
/** What is cut out of a card: how far inside the edge a point lies, in the card's measure (-1 to 1 along and across). */
const CUT_GLSL = /* glsl */`
  varying vec4 vCard; // along, across, a random number, what: 3 a leaf, 4 a flower
  float leafEdge(vec2 p, float fine) { // a midrib with narrow leaflets on both sides, slanting forwards; fine = 0: one plain leaf that covers as much
    float u = p.x * 0.5 + 0.5, s = abs(p.y), reach = 0.97 * pow(max(sin(3.14159 * pow(u, 0.72)), 0.001), 0.5), f = abs(fract((u - s * 0.17) * 9.0) - 0.5) * 2.0;
    float gap = (0.80 * sqrt(max(1.0 - pow(min(s / reach, 1.0), 2.4), 0.0)) - f) / 9.0;
    return mix((reach * 0.74 - s) * 0.5, max(gap, 0.04 - s), fine);
  }
  vec2 petalAt(vec2 p) { float a = atan(p.y, p.x) * 0.7957747 + vCard.z; return vec2(a, abs(fract(a) - 0.5) * 2.0); } // which petal, and how far from its middle
  float flowerEdge(vec2 p) {
    float r = length(p), k = petalAt(p).y;
    return (mix(0.24, 0.96, smoothstep(0.14, 0.60, r)) * sqrt(clamp((0.99 - r + 0.05 * k * k) / 0.34, 0.0, 1.0)) - k) * r * 0.62;
  }`;
const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  ${PLACE}
  uniform sampler2D tCube; uniform vec3 uSun, uTint;
  varying vec3 vWorld, vN; centroid varying vec3 vFrontSky, vBackSky, vOwn; centroid varying vec4 vCol, vThr, vTrunk; centroid varying float vShare;
  #ifdef CUT
    varying vec4 vCard;
  #endif
  vec3 six(vec3 n, int row) { // z towards the road, x to the right, y up
    vec3 w = n * n; return w.z * texelFetch(tCube, ivec2(n.z > 0.0 ? 0 : 1, row), 0).rgb + w.x * texelFetch(tCube, ivec2(n.x > 0.0 ? 3 : 2, row), 0).rgb + w.y * texelFetch(tCube, ivec2(n.y > 0.0 ? 4 : 5, row), 0).rgb;
  }
  void main() {
    mat3 turn; vWorld = plantAt(turn); vN = normalize(turn * aNor.xyz); int row = int(aVary.x + 0.5); vTrunk = vec4(aAt.xyz * uScale, aOff.w * 32767.0);
    #ifdef CUT
      if (aAt.w < 0.0) vTrunk.xyz = vec3(aNor.w * 0.5 + 0.5, (-aAt.w * 32767.0 - 1.0) * 0.001, 0.0);
      vCard = aAt.w > 0.0 ? vec4(sign(aNor.w), sign(aOff.w), fract(dot(aAt.xyz, vec3(913.7, 377.1, 651.3))) * 5.0, abs(aOff.w) * 32767.0) : vec4(0.0);
    #endif
    vec3 l = aLig.xyz * aLig.xyz; vOwn = l; vFrontSky = six(vN, row) * l.x * uTint; vBackSky = six(-vN, row) * l.y * uTint; vShare = texelFetch(tCube, ivec2(6, row), 0).r;
    vec3 vary = vec3(1.0 + 0.10 * aVary.z, 1.0, 1.0 - 0.10 * aVary.z) * aVary.y; vCol = vec4(aCol.rgb * aCol.rgb * mix(vec3(1.0), vary, step(0.01, aLig.w)), aCol.a); vThr = vec4(aThr.rgb * aThr.rgb * vary, aThr.a);
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0); gl_Position = projectionMatrix * mvPosition;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(vWorld + uSun * 0.03 + (aAt.w > 0.0 ? vec3(0.0) : vN * 0.03), 1.0);
    #endif
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <packing>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  uniform vec3 uSun, uSunLight, uGlow; uniform float uOwn, uScatter;
  varying vec3 vWorld, vN; centroid varying vec3 vFrontSky, vBackSky, vOwn; centroid varying vec4 vCol, vThr, vTrunk; centroid varying float vShare;
  #ifdef BARK
    uniform sampler2DArray tBark; uniform float uBarkColour;
    vec3 barkAt(vec3 p, vec3 n) { // the pictures of the big trees' bark: rings around the garden palms, cracks along the gulmohar
      vec3 t;
      #ifdef CUT // grey and brown, lengthwise
        t = texture(tBark, vec3(p.x * 2.0, p.y * 0.72, 1.0)).rgb; vec3 m = texture(tBark, vec3(p.x + 0.31, p.y * 0.17, 0.0)).rgb; return mix(vec3(dot(t, vec3(0.3, 0.6, 0.1))), t, 0.55) * t * (0.55 + 1.25 * dot(m, vec3(0.3, 0.6, 0.1))) * vec3(1.06, 1.0, 0.90) * uBarkColour * 2.1;
      #endif
      if (vTrunk.w < 1.5) { float a = atan(p.z, p.x) / 3.14159265, b = fract(a * 0.5 + 0.25) * 2.0 - 0.5; t = texture(tBark, vec3(fwidth(a) < fwidth(b) + 0.001 ? a : b, p.y / 1.43, 2.0)).rgb; t *= t; return vec3(0.31, 0.29, 0.25) * mix(1.0, dot(t, vec3(0.25, 0.6, 0.15)) * uBarkColour / 0.150, 0.8); }
      vec2 w = n.xz * n.xz + 0.02; w /= w.x + w.y; vec3 s = texture(tBark, vec3(p.z * 1.7, p.y * 0.66, 0.0)).rgb, q = texture(tBark, vec3(p.x * 1.7 + 0.3, p.y * 0.66, 0.0)).rgb; return (s * s * w.x + q * q * w.y) * uBarkColour;
    }
  #endif
  #ifdef CUT
    ${CUT_GLSL}
  #endif
  ${ROUND_SHADOW_GLSL}
  float sunHere() {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(e.x, e.y)); if (k <= 0.0) return vShare * 0.55;
      if (vCol.a < 0.01) return mix(vShare * 0.55, roundShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, c), k); // trunks and pots
      vec2 m = directionalLightShadows[0].shadowMapSize, q = c.xy * m - 0.5, f = fract(q), a = (floor(q) + 0.5) / m, b = a + 1.0 / m; // the four nearest dots of the map, blended: no grain, however close one looks
      float s = mix(mix(texture2DCompare(directionalShadowMap[0], a, c.z), texture2DCompare(directionalShadowMap[0], vec2(b.x, a.y), c.z), f.x), mix(texture2DCompare(directionalShadowMap[0], vec2(a.x, b.y), c.z), texture2DCompare(directionalShadowMap[0], b, c.z), f.x), f.y);
      return mix(vShare * 0.55, s, k);
    #else
      return vShare * 0.55;
    #endif
  }
  void main() {
    vec3 N = normalize(vN), v = normalize(cameraPosition - vWorld); bool front = vCol.a < 0.01 || gl_FrontFacing; vec3 n = front ? N : -N, near = front ? vFrontSky : vBackSky, far = front ? vBackSky : vFrontSky;
    float nl = dot(n, uSun), sun = sunHere(), thin = vCol.a; vec3 glow = uSunLight * vOwn.z * uScatter * vShare * uGlow, S = uSunLight * sun;
    vec3 colour = vCol.rgb, through = vThr.rgb; float alpha = 1.0;
    #ifdef CUT
      if (vCard.w > 2.5) {
        vec2 p = vCard.xy; float px = max(length(dFdx(p)), length(dFdy(p)));
        if (vCard.w < 3.5) { alpha = leafEdge(p, 1.0 - smoothstep(0.08, 0.14, px)) / px + 0.5; float vein = 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.10, abs(p.y))); colour *= vein; through *= vein; }
        else {
          alpha = flowerEdge(p) / px + 0.5; vec2 a = petalAt(p); float r = length(p), deep = (0.62 + 0.46 * smoothstep(0.10, 0.75, r)) * (1.0 - 0.16 * smoothstep(0.35, 0.0, abs(fract(a.y * 2.5) - 0.5)) * smoothstep(0.2, 0.5, r)); // petals darker in the middle, with fine veins
          vec3 pale = vec3(0.86, 0.60, 0.26); float one = step(mod(floor(a.x), 5.0), 0.5) * smoothstep(0.12, 0.34, r) * (0.72 - 0.30 * a.y); colour = mix(colour, pale, one) * deep; through = mix(through, pale * 0.8, one) * deep; // one of the five is almost white
        }
        if (alpha < 0.08) discard; alpha = min(alpha, 1.0);
      }
    #endif
    #ifdef BARK
      if (vTrunk.w > 0.5 && vCol.a < 0.01) colour = barkAt(vTrunk.xyz, N);
    #endif
    vec3 c = colour * (1.0 - thin) * (S * max(nl, 0.0) + near * uOwn + glow) + through * thin * (S * max(-nl, 0.0) + far * uOwn + glow);
    vec3 h = normalize(uSun + v); float nh = max(dot(n, h), 0.0), a2 = mix(0.30, 0.035, vThr.a), d = nh * nh * (a2 - 1.0) + 1.0, fr = 0.04 + 0.96 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    c += (S * a2 / (d * d) * 0.25 * fr * max(nl, 0.0) + (0.03 + 0.22 * pow(1.0 - max(dot(n, v), 0.0), 5.0)) * smoothstep(-0.2, 0.9, reflect(-v, n).y) * near * uOwn) * (0.35 + vThr.a);
    gl_FragColor = vec4(max(c, 0.0), alpha);
    #include <fog_fragment>
  }`;
const DEPTH_FRAG = /* glsl */`
  #include <common>
  #include <packing>
  #ifdef CUT
    ${CUT_GLSL}
  #endif
  void main() {
    #ifdef CUT
      if (vCard.w > 3.5 ? flowerEdge(vCard.xy) < 0.0 : vCard.w > 2.5 && leafEdge(vCard.xy, 0.0) < 0.0) discard;
    #endif
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
  }`;

export async function createPlants({ lights, trees }) {
  const full = QUALITY.plants, first = await pack('plants'), meta = first.meta, names = Object.keys(meta.kinds);
  const wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) }, group = new THREE.Group(), kinds = [], rows = []; group.name = 'Plants';
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const name of names) {
    const { m, cube } = first.arrays(`place.${name}`), n = m.array.length / 12, items = [], [bx, by, bz, br] = meta.kinds[name].ball;
    for (let i = 0; i < n; i++) {
      const M = m.array.subarray(i * 12, i * 12 + 12), size = Math.hypot(M[0], M[4], M[8]);
      items.push({ M, row: rows.length, light: 0.86 + rnd() * 0.3, hue: rnd() * 2 - 1, ball: new THREE.Sphere(new THREE.Vector3(M[0] * bx + M[1] * by + M[2] * bz + M[3], M[4] * bx + M[5] * by + M[6] * bz + M[7], M[8] * bx + M[9] * by + M[10] * bz + M[11]), br * size) });
      rows.push(cube.array.subarray(i * cube.size, i * cube.size + 19));
    }
    kinds.push({ name, items });
  }
  // light from six sides, one row per plant; the seventh value is the share of the sun
  const data = new Uint16Array(rows.length * 8 * 4), H = THREE.DataUtils.toHalfFloat, one = H(1);
  rows.forEach((r, j) => { for (let i = 0; i < 6; i++) { for (let c = 0; c < 3; c++) data[(j * 8 + i) * 4 + c] = H((r[i * 3 + c] / 255) ** 2 * meta.light * CONFIG.unit); data[(j * 8 + i) * 4 + 3] = one; } data[(j * 8 + 6) * 4] = H(r[18] / 255); });
  const table = new THREE.DataTexture(data, 8, rows.length, THREE.RGBAFormat, THREE.HalfFloatType); table.needsUpdate = true;
  const shared = { tCube: { value: table }, uWind: wind, uSun: { value: lights.sunDir }, uSunLight: { value: lights.sunLight } };

  for (const kind of kinds) {
    const k = meta.kinds[kind.name], n = kind.items.length, uniforms = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, uScale: { value: k.scale * 32767 }, uTint: { value: new THREE.Vector3(...(k.tint ?? [1, 1, 1])) }, uGlow: { value: new THREE.Vector3(...(k.glow ?? [1, 1, 1])) }, uOwn: { value: k.light ?? 1.2 }, uScatter: { value: k.scatter ?? 1 }, ...(trees.uniforms && { tBark: trees.uniforms.tBark, uBarkColour: trees.uniforms.uColour }) });
    const cut = kind.name === 'gulmohar' ? { CUT: '' } : {};
    const material = new THREE.ShaderMaterial({ name: `Plant_${kind.name}`, defines: { SEEN: '', ...(trees.uniforms && k.solid?.length && { BARK: '' }), ...cut }, uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide, alphaToCoverage: 'CUT' in cut });
    const depth = new THREE.ShaderMaterial({ defines: cut, uniforms: { uScale: { value: k.scale * 32767 }, uWind: { value: new THREE.Vector2() } }, vertexShader: `#include <common>\n${PLACE}\n#ifdef CUT\nvarying vec4 vCard;\n#endif\nvoid main() { mat3 turn;\n#ifdef CUT\nvCard = aAt.w > 0.0 ? vec4(sign(aNor.w), sign(aOff.w), fract(dot(aAt.xyz, vec3(913.7, 377.1, 651.3))) * 5.0, abs(aOff.w) * 32767.0) : vec4(0.0);\n#endif\ngl_Position = projectionMatrix * viewMatrix * vec4(plantAt(turn), 1.0); }`, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide });
    const levels = build(kind.name, meta, first, null, full);
    const mesh = (g, extra) => { for (const a of ['m0', 'm1', 'm2', 'aVary']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(extra ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); return m; };
    const put = (g, item, grow) => { const i = g.instanceCount++, a = g.attributes; a.m0.array.set(item.M.subarray(0, 4), i * 4); a.m1.array.set(item.M.subarray(4, 8), i * 4); a.m2.array.set(item.M.subarray(8, 12), i * 4); a.aVary.array.set([item.row, item.light, item.hue, grow], i * 4); };
    kind.put = put; kind.meshes = levels.map((g, i) => { g.instanceCount = 0; const m = mesh(g); m.name = `${kind.name}_${i}`; m.visible = false; m.receiveShadow = true; m.layers.set(2); return m; });
    const caster = levels[0].clone(); caster.userData = levels[0].userData; for (const key of Object.keys(levels[0].attributes)) caster.setAttribute(key, levels[0].attributes[key]); caster.setIndex(levels[0].index); caster.instanceCount = 0;
    const c = mesh(caster, true); c.name = `${kind.name}_shadow`; c.castShadow = true; c.customDepthMaterial = depth; c.layers.set(CASTERS); for (const item of kind.items) if (Math.hypot(item.ball.center.x - 12, item.ball.center.z) < 70) put(caster, item, caster.userData.grow); kind.caster = c;
  }

  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), last = new THREE.Matrix4(), eye = new THREE.Vector3(); let seen = 0;
  /** `height` = how high the picture is, in pixels: the smaller a leaf appears in it, the simpler its plant can be. */
  function update(time, camera, height = 1080) {
    wind.value.x = time; viewMatrix(camera, m4); if (m4.equals(last) && height === seen) return; last.copy(m4); seen = height; frustum.setFromProjectionMatrix(m4); eye.setFromMatrixPosition(camera.matrixWorld);
    const zoom = 1 / camera.projectionMatrix.elements[5] / 0.36, fine = 1080 / height; // a long lens sees further
    for (const kind of kinds) {
      for (const m of kind.meshes) m.geometry.instanceCount = 0;
      for (const item of kind.items) {
        if (!item.off && frustum.intersectsSphere(item.ball)) {
          const d = Math.max(0, item.ball.center.distanceTo(eye) - item.ball.radius * 0.6) * zoom / Math.max(1, item.ball.radius / 1.6); if (d > QUALITY.reach) continue; let i = 0; while (d * fine >= LEVELS[i].reach) i++;
          kind.put(kind.meshes[i].geometry, item, kind.meshes[i].geometry.userData.grow);
        }
      }
      for (const m of kind.meshes) { const n = m.geometry.instanceCount; m.visible = n > 0 && m.geometry.index.count > 0; if (n) for (const k of ['m0', 'm1', 'm2', 'aVary']) { const a = m.geometry.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } }
    }
  }
  /** The rest of the leaves, for plants right next to the visitor: fetched after the start and built one kind at a time. (Their shadows need no more than the first ones.) */
  async function finer(breathe) {
    if (full <= 0.37) return; const more = await pack('plants-more');
    for (const kind of kinds) {
      await breathe();
      build(kind.name, meta, first, more, full).forEach((g, i) => {
        const m = kind.meshes[i], old = m.geometry; for (const a of ['m0', 'm1', 'm2', 'aVary']) g.setAttribute(a, old.attributes[a]); g.instanceCount = 0; m.geometry = g;
        for (const a of Object.keys(old.attributes)) old.deleteAttribute(a); if (!i) old.setIndex(null); old.dispose(); // the shadow goes on using the lists of the old one
      });
      last.identity();
    }
  }
  /** Leave out what stands higher than y, when the building is opened. */
  function below(y) {
    for (const kind of kinds) {
      const { geometry: g } = kind.caster; g.instanceCount = 0;
      for (const item of kind.items) { item.off = item.M[7] > y; if (!item.off && Math.hypot(item.ball.center.x - 12, item.ball.center.z) < 70) kind.put(g, item, g.userData.grow); }
      for (const k of ['m0', 'm1', 'm2', 'aVary']) g.attributes[k].needsUpdate = true; kind.caster.visible = g.instanceCount > 0;
    }
    last.identity();
  }
  return { group, update, finer, below, kinds, wind };
}
