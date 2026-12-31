import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { pack } from './files.js';

/**
 * Palms, hedges, flowering shrubs, pots: everything in the garden except the big trees and the grass.
 *
 * The files hold one short record per leaf (foot, middle, tip, width, how much light it gets inside its plant). From these
 * a leaf becomes 2 to 10 triangles. Lists are in random order, so plants further away use only the first part of theirs,
 * with larger leaves. Each plant knows the light from six sides where it stands, worked out offline (tools/goodhope3d);
 * sun and shadows come from the scene's shadow map.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const CASTERS = 5; // layer of things that are only drawn into the sun's shadow map
// share of the leaves, up to which distance (metres, in a picture 1080 pixels high), and which of the three trunks. The fewer leaves, the larger they are.
const LEVELS = [[1, 15, 0], [0.6, 21, 0], [0.36, 30, 1], [0.21, 44, 1], [0.12, 72, 2], [0.07, Infinity, 2]].map(([share, reach, solid]) => ({ share, reach, solid, grow: share ** -0.4 })), NOTHING = new Float32Array(0);

/** How wide a leaf is along its length, and the same for the long leaflets of palms, which are folded into a V. */
const profile = (t) => Math.sin(Math.PI * t ** 0.85) ** 0.75, strap = (t) => Math.min(1, t * 8, (1 - t) * 3 + 0.05);
const TRUNK = { greytrunk: 1, bark: 2 }; // solid parts that carry a bark picture

function build(name, meta, first, more, full) {
  const k = meta.kinds[name], lists = [first, more].filter((f) => f?.has(`leaf.${name}`)).map((f) => f.arrays(`leaf.${name}`)), S = k.scale;
  const total = Math.min(lists.reduce((n, l) => n + l.foot.array.length / l.foot.size, 0), Math.ceil((k.leaves ?? 0) * full)), At = [], Off = [], Nor = [], Col = [], Thr = [], Lig = [], leafIndex = [], leafEnd = new Uint32Array(total + 1);
  const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255), root = (v) => byte(Math.sqrt(v)), mats = meta.leafs.map((m) => meta.leaf[m]);
  const push = (c, o, n, col, thr, thin, gloss, l) => { At.push(...c.map((v) => Math.round(v / S)), 1); Off.push(...o.map((v) => Math.round(v / S)), 0); Nor.push(...n.map((v) => Math.round(v * 127)), 0); Col.push(...col, byte(thin)); Thr.push(...thr, byte(gloss)); Lig.push(l[0], l[1], l[2], 255); return At.length / 4 - 1; };
  let i = 0;
  for (const l of lists) for (let j = 0; j < l.foot.array.length / l.foot.size && i < total; j++, i++) {
    const f = l.foot.size * j, a = 4 * j, what = l.light.array[a + 3], points = what & 15, m = mats[what >> 4], r = l.bend.array[a + 3] / 127, R = k.reach / 127, W = k.wide / 127;
    const foot = [0, 1, 2].map((q) => l.foot.array[f + q] * S), mid = [0, 1, 2].map((q) => l.bend.array[a + q] * R), tip = [0, 1, 2].map((q) => l.tip.array[a + q] * R), side = [0, 1, 2].map((q) => l.side.array[a + q] * W);
    let s = 0; while (s < m.ramp.length - 2 && r > m.ramp[s + 1][0]) s++;
    const [p, q] = [m.ramp[s], m.ramp[s + 1]], t = Math.min(1, Math.max(0, (r - p[0]) / (q[0] - p[0] || 1))), c = [1, 2, 3].map((e) => p[e] + (q[e] - p[e]) * t), col = c.map(root), thr = c.map((v, e) => root(0.65 * m.through[e] + 0.35 * (0.5 * v + 0.5 * v * m.through[e]))), light = l.light.array.subarray(a, a + 3);
    // the leaf's midrib: a curve through foot (0), middle and tip
    const at = (u) => mid.map((v, e) => v * 4 * u * (1 - u) + tip[e] * u * (2 * u - 1)), way = (u) => mid.map((v, e) => v * 4 * (1 - 2 * u) + tip[e] * (4 * u - 1)), centre = foot.map((v, e) => v + mid[e]);
    const normal = (u) => { const d = way(u), n = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]], e = Math.hypot(...n) || 1; return n.map((v) => v / e); };
    if (k.fold) { // two blades that meet in the middle: their edges rise by `fold` of the leaf's length
      const d0 = way(0), up = [side[1] * d0[2] - side[2] * d0[1], side[2] * d0[0] - side[0] * d0[2], side[0] * d0[1] - side[1] * d0[0]], h = (k.fold * Math.hypot(...d0)) / (Math.hypot(...up) || 1);
      const shade = (e) => [Math.min(255, light[0] * Math.sqrt(k.rim[e])), Math.min(255, light[1] * Math.sqrt(k.rim[2 + e])), light[2]], mids = shade(0), rims = shade(1);
      const put = (u, w, s) => { // s: -1 left edge, 0 middle, 1 right edge
        const d = way(u), b = side.map((v, e) => v + up[e] * h * s), n = s ? [b[1] * d[2] - b[2] * d[1], b[2] * d[0] - b[0] * d[2], b[0] * d[1] - b[1] * d[0]] : normal(u), l = Math.hypot(...n) || 1;
        return push(centre, at(u).map((v, e) => v - mid[e] + (side[e] * s + up[e] * h * Math.abs(s)) * w), n.map((v) => v / l), col, thr, m.thin, 1 - m.rough, s ? rims : mids);
      };
      const start = put(0, 0, 0); let l = start, c0 = start, r0 = start;
      for (const u of points > 4 ? [0.17, 0.42, 0.67, 0.84] : full > 0.5 ? [0.25, 0.5, 0.75] : [0.28, 0.72]) {
        const w = strap(u), l2 = put(u, w, -1), c2 = put(u, w, 0), r2 = put(u, w, 1);
        if (c0 === start) leafIndex.push(start, r2, c2, start, c2, l2); else leafIndex.push(c0, r0, r2, c0, r2, c2, l, c0, c2, l, c2, l2);
        l = l2; c0 = c2; r0 = r2;
      }
      const end = put(1, 0, 0); leafIndex.push(c0, r0, end, l, c0, end); leafEnd[i + 1] = leafIndex.length; continue;
    }
    const put = (u, w) => push(centre, at(u).map((v, e) => v - mid[e] + side[e] * w), normal(u), col, thr, m.thin, 1 - m.rough, light);
    const wide = points === 3 ? 1.25 : 1.06, start = put(0, 0); let left = start, right = start;
    for (let n = 1; n < points - 1; n++) {
      const u = n / (points - 1), w = profile(u) * wide, a2 = put(u, -w), b2 = put(u, w);
      if (n === 1) leafIndex.push(start, b2, a2); else leafIndex.push(left, right, b2, left, b2, a2);
      left = a2; right = b2;
    }
    const end = put(1, 0); leafIndex.push(left, right, end); leafEnd[i + 1] = leafIndex.length;
  }
  // trunks, stems and pots
  const solids = [0, 1, 2].map((n) => {
    if (!first.has(`solid.${name}.${n}`)) return NOTHING;
    const { at, dir, light, index } = first.arrays(`solid.${name}.${n}`), base = At.length / 4;
    for (let v = 0; v < at.array.length / 4; v++) {
      const m = meta.solid[at.array[v * 4 + 3]], leaf = meta.leaf[m], c = leaf ? leaf.ramp[1].slice(1) : meta.colour[m], x = dir.array[v * dir.size] / 127, y = dir.array[v * dir.size + 1] / 127, d = [x, y, 1 - Math.abs(x) - Math.abs(y)];
      if (d[2] < 0) { const o = d[0]; d[0] = (1 - Math.abs(d[1])) * (o >= 0 ? 1 : -1); d[1] = (1 - Math.abs(o)) * (d[1] >= 0 ? 1 : -1); } const e = Math.hypot(...d);
      At.push(at.array[v * 4], at.array[v * 4 + 1], at.array[v * 4 + 2], leaf ? 0.4 : 0); Off.push(0, 0, 0, TRUNK[m] ?? 0); Nor.push(...d.map((q) => Math.round((q / e) * 127)), 0); Col.push(...c.map(root), leaf ? byte(leaf.thin) : 0); Thr.push(...(leaf ? leaf.through.map(root) : [0, 0, 0]), m === 'pot' || m === 'terra' ? 90 : leaf ? 150 : 20);
      Lig.push(light.array[v * light.size], light.array[v * light.size], light.array[v * light.size + 1], leaf ? 128 : 0);
    }
    return index.map((q) => q + base);
  });
  const attributes = { aAt: [new Int16Array(At), 4, true], aOff: [new Int16Array(Off), 4, true], aNor: [new Int8Array(Nor), 4, true], aCol: [new Uint8Array(Col), 4, true], aThr: [new Uint8Array(Thr), 4, true], aLig: [new Uint8Array(Lig), 4, true] };
  for (const key in attributes) { const [a, n, u] = attributes[key]; attributes[key] = new THREE.BufferAttribute(a, n, u); }
  const Index = At.length / 4 < 65536 ? Uint16Array : Uint32Array, leaves = new Index(leafIndex);
  return LEVELS.map(({ share, grow, solid }) => {
    const trunk = solids[solid], count = leafEnd[Math.min(total, Math.ceil((k.leaves ?? 0) * share))] ?? 0, I = new Index(count + trunk.length); I.set(trunk); I.set(leaves.subarray(0, count), trunk.length);
    const g = new THREE.InstancedBufferGeometry(); for (const key in attributes) g.setAttribute(key, attributes[key]); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.userData.grow = Math.max(grow, Math.min(grow * 1.6, 0.92 / Math.sqrt(Math.min(1, total / (k.leaves || 1))))); return g;
  });
}

const PLACE = /* glsl */`
  attribute vec4 aAt, aOff, aNor, aCol, aThr, aLig; attribute vec4 m0, m1, m2, aVary; // aVary: row in the light table, brightness, hue, size of the leaves
  uniform float uScale; uniform vec2 uWind;
  vec3 plantAt(out mat3 turn) {
    vec3 p = (aAt.xyz + aOff.xyz * aVary.w) * uScale; vec4 q = vec4(p, 1.0); vec3 w = vec3(dot(m0, q), dot(m1, q), dot(m2, q)); turn = transpose(mat3(m0.xyz, m1.xyz, m2.xyz));
    float h = w.y - m1.w, a = uWind.x + m0.w * 0.7 + m2.w * 0.9; w.xz += uWind.y * h * h * 0.0011 * vec2(sin(a * 1.1), cos(a * 0.83));
    if (aAt.w > 0.0) w += uWind.y * min(h, 1.5) * 0.0045 * vec3(sin(uWind.x * 2.3 + w.x * 5.0 + w.z * 3.0), sin(uWind.x * 2.9 + w.z * 6.0), cos(uWind.x * 1.9 + w.z * 5.0 - w.y * 4.0));
    return w;
  }`;
const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  ${PLACE}
  uniform sampler2D tCube; uniform vec3 uSun, uTint;
  varying vec3 vWorld, vN; centroid varying vec3 vFrontSky, vBackSky, vOwn; centroid varying vec4 vCol, vThr, vTrunk; centroid varying float vShare;
  vec3 six(vec3 n, int row) { // z towards the road, x to the right, y up
    vec3 w = n * n; return w.z * texelFetch(tCube, ivec2(n.z > 0.0 ? 0 : 1, row), 0).rgb + w.x * texelFetch(tCube, ivec2(n.x > 0.0 ? 3 : 2, row), 0).rgb + w.y * texelFetch(tCube, ivec2(n.y > 0.0 ? 4 : 5, row), 0).rgb;
  }
  void main() {
    mat3 turn; vWorld = plantAt(turn); vN = normalize(turn * aNor.xyz); int row = int(aVary.x + 0.5); vTrunk = vec4(aAt.xyz * uScale, aOff.w * 32767.0);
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
      if (vTrunk.w < 1.5) { float a = atan(p.z, p.x) / 3.14159265, b = fract(a * 0.5 + 0.25) * 2.0 - 0.5; t = texture(tBark, vec3(fwidth(a) < fwidth(b) + 0.001 ? a : b, p.y / 1.43, 2.0)).rgb; t *= t; return vec3(0.31, 0.29, 0.25) * mix(1.0, dot(t, vec3(0.25, 0.6, 0.15)) * uBarkColour / 0.150, 0.8); }
      vec2 w = n.xz * n.xz + 0.02; w /= w.x + w.y; vec3 s = texture(tBark, vec3(p.z * 1.7, p.y * 0.66, 0.0)).rgb, q = texture(tBark, vec3(p.x * 1.7 + 0.3, p.y * 0.66, 0.0)).rgb; return (s * s * w.x + q * q * w.y) * uBarkColour;
    }
  #endif
  float sunHere() {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(e.x, e.y)); if (k <= 0.0) return vShare * 0.55;
      vec2 t = 1.0 / directionalLightShadows[0].shadowMapSize; float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853; vec2 x = vec2(cos(a), sin(a)) * t * 1.6, y = vec2(-x.y, x.x);
      float s = texture2DCompare(directionalShadowMap[0], c.xy + x, c.z) + texture2DCompare(directionalShadowMap[0], c.xy - x, c.z) + texture2DCompare(directionalShadowMap[0], c.xy + y * 0.6, c.z) + texture2DCompare(directionalShadowMap[0], c.xy - y * 0.6, c.z);
      return mix(vShare * 0.55, s * 0.25, k);
    #else
      return vShare * 0.55;
    #endif
  }
  void main() {
    vec3 N = normalize(vN), v = normalize(cameraPosition - vWorld); bool front = vCol.a < 0.01 || gl_FrontFacing; vec3 n = front ? N : -N, near = front ? vFrontSky : vBackSky, far = front ? vBackSky : vFrontSky;
    float nl = dot(n, uSun), sun = sunHere(), thin = vCol.a; vec3 glow = uSunLight * vOwn.z * uScatter * vShare * uGlow, S = uSunLight * sun;
    vec3 colour = vCol.rgb;
    #ifdef BARK
      if (vTrunk.w > 0.5) colour = barkAt(vTrunk.xyz, N);
    #endif
    vec3 c = colour * (1.0 - thin) * (S * max(nl, 0.0) + near * uOwn + glow) + vThr.rgb * thin * (S * max(-nl, 0.0) + far * uOwn + glow);
    vec3 h = normalize(uSun + v); float nh = max(dot(n, h), 0.0), a2 = mix(0.30, 0.035, vThr.a), d = nh * nh * (a2 - 1.0) + 1.0, fr = 0.04 + 0.96 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    c += (S * a2 / (d * d) * 0.25 * fr * max(nl, 0.0) + (0.03 + 0.22 * pow(1.0 - max(dot(n, v), 0.0), 5.0)) * smoothstep(-0.2, 0.9, reflect(-v, n).y) * near * uOwn) * (0.35 + vThr.a);
    gl_FragColor = vec4(max(c, 0.0), 1.0);
    #include <fog_fragment>
  }`;
const DEPTH_FRAG = /* glsl */`
  #include <common>
  #include <packing>
  void main() { gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`;

export async function createPlants({ lights, trees }) {
  const full = QUALITY.plants, [first, more] = await Promise.all([pack('plants'), full > 0.37 ? pack('plants-more') : null]), meta = first.meta, names = Object.keys(meta.kinds);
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
    const material = new THREE.ShaderMaterial({ name: `Plant_${kind.name}`, defines: trees.uniforms && k.solid?.length ? { BARK: '' } : {}, uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide });
    const depth = new THREE.ShaderMaterial({ uniforms: { uScale: { value: k.scale * 32767 }, uWind: { value: new THREE.Vector2() } }, vertexShader: `#include <common>\n${PLACE}\nvoid main() { mat3 turn; gl_Position = projectionMatrix * viewMatrix * vec4(plantAt(turn), 1.0); }`, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide });
    const levels = build(kind.name, meta, first, more, full);
    const mesh = (g, extra) => { for (const a of ['m0', 'm1', 'm2', 'aVary']) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(extra ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage)); const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); return m; };
    const put = (g, item, grow) => { const i = g.instanceCount++, a = g.attributes; a.m0.array.set(item.M.subarray(0, 4), i * 4); a.m1.array.set(item.M.subarray(4, 8), i * 4); a.m2.array.set(item.M.subarray(8, 12), i * 4); a.aVary.array.set([item.row, item.light, item.hue, grow], i * 4); };
    kind.put = put; kind.meshes = levels.map((g, i) => { g.instanceCount = 0; const m = mesh(g); m.name = `${kind.name}_${i}`; m.visible = false; m.receiveShadow = true; m.layers.set(2); return m; });
    const caster = levels[0].clone(); caster.userData = levels[0].userData; for (const key of Object.keys(levels[0].attributes)) caster.setAttribute(key, levels[0].attributes[key]); caster.setIndex(levels[0].index); caster.instanceCount = 0;
    const c = mesh(caster, true); c.name = `${kind.name}_shadow`; c.castShadow = true; c.customDepthMaterial = depth; c.layers.set(CASTERS); for (const item of kind.items) if (Math.hypot(item.ball.center.x - 12, item.ball.center.z) < 70) put(caster, item, caster.userData.grow); kind.caster = c;
  }

  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), last = new THREE.Matrix4(), eye = new THREE.Vector3(); let seen = 0;
  /** `height` = how high the picture is, in pixels: the smaller a leaf appears in it, the simpler its plant can be. */
  function update(time, camera, height = 1080) {
    wind.value.x = time; camera.updateMatrixWorld(); m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (m4.equals(last) && height === seen) return; last.copy(m4); seen = height; frustum.setFromProjectionMatrix(m4); eye.setFromMatrixPosition(camera.matrixWorld);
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
  /** Leave out what stands higher than y, when the building is opened. */
  function below(y) {
    for (const kind of kinds) {
      const { geometry: g } = kind.caster; g.instanceCount = 0;
      for (const item of kind.items) { item.off = item.M[7] > y; if (!item.off && Math.hypot(item.ball.center.x - 12, item.ball.center.z) < 70) kind.put(g, item, g.userData.grow); }
      for (const k of ['m0', 'm1', 'm2', 'aVary']) g.attributes[k].needsUpdate = true; kind.caster.visible = g.instanceCount > 0;
    }
    last.identity();
  }
  return { group, update, below, kinds, wind };
}
