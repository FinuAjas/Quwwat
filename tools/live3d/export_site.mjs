// Builds public/live3d/site.glb: the project's model with the baked structures in place of the plain ones.
// usage: node export_site.mjs <out.glb>
import { LIVE, WEB, MODELS } from './live_paths.mjs';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, quantize, reorder, mergeDocuments, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { heights, overLand, roadRamps } from './road_ramps.mjs';
import { barrier, closeGaps, colourOf, cornersOf, crossing, footDown, lieOn, stitch, sunkenSills, weld } from './repairs.mjs';
import fs from 'node:fs';
const D = LIVE, LMAX = 3;
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(MODELS + 'mountain-courtyard.glb');
mergeDocuments(doc, await io.read(MODELS + 'mountain-courtyard-details.glb'));
const root = doc.getRoot(), scenes = root.listScenes();
for (const s of scenes.slice(1)) { for (const c of s.listChildren()) scenes[0].addChild(c); s.dispose(); }
root.setDefaultScene(scenes[0]);
const buffer = root.listBuffers()[0], J = JSON.parse(fs.readFileSync(D + 'raw/structures.json')), B = fs.readFileSync(D + 'raw/structures.bin'), AB = B.buffer.slice(B.byteOffset, B.byteOffset + B.length);
const nodes = new Map(root.listNodes().map((n) => [n.getName(), n])), mats = new Map(root.listMaterials().map((m) => [m.getName(), m]));
{ // the walls along the banks of earth (road_banks.py) are not in the project's model
  const walls = doc.createNode('Bank_Walls').setExtras({ castShadow: true, receiveShadow: true }); nodes.get('Road_Kerbs').getParentNode().addChild(walls); nodes.set('Bank_Walls', walls);
}
const material = (name) => { if (!mats.has(name)) mats.set(name, doc.createMaterial(name)); return mats.get(name); };
const inv = (m) => { // inverse of an affine column-major matrix
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, A = e * i - f * h, Bq = f * g - d * i, C = d * h - e * g, t = 1 / (a * A + b * Bq + c * C);
  const r = [A * t, (c * h - b * i) * t, (b * f - c * e) * t, Bq * t, (a * i - c * g) * t, (c * d - a * f) * t, C * t, (b * g - a * h) * t, (a * e - b * d) * t];
  return { r, t: [-(r[0] * x + r[3] * y + r[6] * z), -(r[1] * x + r[4] * y + r[7] * z), -(r[2] * x + r[5] * y + r[8] * z)] };
};
/** Take the grain of the light computation out: average each vertex with neighbours of similar brightness. */
function smooth(at, idx, n) {
  for (let pass = 0; pass < 4; pass++) {
    const sum = new Float32Array(n * 3), w = new Float32Array(n).fill(1); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) sum[i * 3 + k] = at[i * 8 + k];
    for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0], [1, 0], [2, 1], [0, 2]]) {
      const i = idx[t + a], j = idx[t + b]; let d = 0; for (let k = 0; k < 3; k++) d += (at[i * 8 + k] - at[j * 8 + k]) ** 2;
      const q = Math.exp(-d / 0.0035) * 0.5; w[i] += q; for (let k = 0; k < 3; k++) sum[i * 3 + k] += at[j * 8 + k] * q;
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) at[i * 8 + k] = sum[i * 3 + k] / w[i];
  }
}
const GATE = JSON.parse(fs.readFileSync(D + 'raw/gate_road.json')), GB = fs.readFileSync(D + 'raw/gate_road.bin'), GA = GB.buffer.slice(GB.byteOffset, GB.byteOffset + GB.length); // the land and the roads as gate_road.py and road_banks.py left them
const land = heights(cornersOf(new Float32Array(GA, ...GATE.t.pos), new Uint32Array(GA, ...GATE.t.idx))); // height of the land at x, z
let before = 0, after = 0;
for (const [name, m] of Object.entries(J)) {
  const node = nodes.get(name); if (!node) { console.warn('no node', name); continue; }
  const F = (k, w, T = Float32Array) => new T(AB, m[k][0], m[k][1]);
  let pos = F('pos'), nor = F('nor'), uv = F('uv'), rnd = F('rnd'), col = F('col'), light = F('light'), idx = F('idx', 1, Uint32Array), n = m.n;
  if (name === 'MainBuilding_Trim') { const r = sunkenSills(pos, idx, light, { top: [11.6, 11.7] }); idx = r.idx; console.log('sills that lay in the veranda roof:', r.gone); }
  if (name === 'MainBuilding_Plinth') console.log('veranda steps let down to the land, points:', footDown(pos, nor, uv, idx, land, { below: 7.2 }));
  if (name === 'SouthGate_Barrier') { // light from six sides, as it was computed for the one in the model
    ({ n, pos, nor, uv, rnd, col, light, idx } = barrier({ at: [42.28, land(42.28, 73.85) + 0.08, 73.85], light: [[0.43, 0.30, 0.19], [0.43, 0.37, 0.33], [0.74, 0.67, 0.69], [0.16, 0.11, 0.07], [0.53, 0.38, 0.24], [0.28, 0.25, 0.25]] })); m.mat = 'Site_Furniture';
  }
  const at = new Float32Array(n * 8); // light, normal, uv: how far a simplified surface may drift from them
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { at[i * 8 + k] = Math.sqrt(Math.min(1, light[i * 3 + k] / LMAX)); at[i * 8 + 3 + k] = nor[i * 3 + k]; } at[i * 8 + 6] = uv[i * 2]; at[i * 8 + 7] = uv[i * 2 + 1]; }
  smooth(at, idx, n);
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 8, [0.10, 0.10, 0.10, 0.03, 0.03, 0.03, 1, 1], null, 0, 0.008, ['ErrorAbsolute']);
  before += idx.length / 3; after += out.length / 3;
  const [ix, count] = MeshoptSimplifier.compactMesh(out), pick = new Uint32Array(count); out.forEach((o, k) => { /* old index */ });
  const map = ix; // old vertex -> new vertex
  for (let i = 0; i < n; i++) if (map[i] !== 0xffffffff) pick[map[i]] = i;
  const parent = node.getParentNode(), M = parent ? inv(parent.getWorldMatrix()) : { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), U = new Float32Array(count * 2), L = new Uint8Array(count * 4), C = new Uint8Array(count * 4);
  for (let j = 0; j < count; j++) {
    const i = pick[j]; const [x, y, z] = pos.subarray(i * 3), [a, b, c] = nor.subarray(i * 3), { r, t } = M;
    P.set([r[0] * x + r[3] * y + r[6] * z + t[0], r[1] * x + r[4] * y + r[7] * z + t[1], r[2] * x + r[5] * y + r[8] * z + t[2]], j * 3);
    N.set([r[0] * a + r[3] * b + r[6] * c, r[1] * a + r[4] * b + r[7] * c, r[2] * a + r[5] * b + r[8] * c], j * 3);
    U.set([Math.round(uv[i * 2] * 512) / 512, Math.round(uv[i * 2 + 1] * 512) / 512], j * 2);
    for (let k = 0; k < 3; k++) { L[j * 4 + k] = Math.round(at[i * 8 + k] * 255); C[j * 4 + k] = Math.round(col[i * 3 + k] * 255); } L[j * 4 + 3] = Math.round(rnd[i] * 255); C[j * 4 + 3] = 255;
  }
  const acc = (arr, type, norm = false) => doc.createAccessor().setBuffer(buffer).setArray(arr).setType(type).setNormalized(norm);
  const prim = doc.createPrimitive().setMaterial(material(name.endsWith('_Ridge') ? 'Roof_Ridge' : m.mat))
    .setIndices(acc(count > 65535 ? new Uint32Array(out) : new Uint16Array(out), 'SCALAR')).setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setAttribute('TEXCOORD_0', acc(U, 'VEC2')).setAttribute('_LIGHT', acc(L, 'VEC4', true));
  if (m.mat === 'Site_Furniture') prim.setAttribute('COLOR_0', acc(C, 'VEC4', true));
  node.setMesh(doc.createMesh(name).addPrimitive(prim)).setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  node.setExtension('EXT_mesh_gpu_instancing', null); const ex = { ...node.getExtras() }; delete ex.recomputeNormals; node.setExtras(ex);
}
console.log('structures: triangles', before, '->', after);
{ // the road outside the south gate and the land shaped to it
  const J2 = GATE, A2 = GA;
  const F2 = (k, f, T = Float32Array) => new T(A2, J2[k][f][0], J2[k][f][1]), acc = (arr, type, norm = false) => doc.createAccessor().setBuffer(buffer).setArray(arr).setType(type).setNormalized(norm);
  const index = (k) => { const i = F2(k, 'idx', Uint32Array); return acc(J2[k].pos[1] / 3 > 65535 ? new Uint32Array(i) : new Uint16Array(i), 'SCALAR'); };
  const t = nodes.get('Terrain'), W = t.getWorldMatrix(), P = new Float32Array(F2('t', 'pos')), { r, t: o } = inv(W), land = stitch(P, F2('t', 'idx', Uint32Array)); console.log('land: open joints closed', land.joined);
  for (let i = 0; i < P.length; i += 3) { const [x, y, z] = P.subarray(i, i + 3); P.set([r[0] * x + r[3] * y + r[6] * z + o[0], r[1] * x + r[4] * y + r[7] * z + o[1], r[2] * x + r[5] * y + r[8] * z + o[2]], i); }
  const prim = t.getMesh().listPrimitives()[0]; prim.setIndices(acc(P.length / 3 > 65535 ? new Uint32Array(land.idx) : new Uint16Array(land.idx), 'SCALAR')).setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('COLOR_0', acc(new Uint8Array(F2('t', 'col')), 'VEC3', true)); if (prim.getAttribute('NORMAL')) prim.setAttribute('NORMAL', acc(new Float32Array(F2('t', 'nor')), 'VEC3'));
  const group = doc.createNode('Roads_Outside'); t.getParentNode().addChild(group);
  for (const [k, name, mat] of [['r', 'Road_Outside', 'Paving_Road'], ['s', 'Road_Outside_Shoulders', 'Ground_Shoulder'], ['m', 'Road_Outside_Markings', 'Road_Marking'], ['w', 'Road_Wedge', 'Paving_Road']]) {
    const p2 = doc.createPrimitive().setMaterial(material(mat)).setIndices(index(k)).setAttribute('POSITION', acc(new Float32Array(F2(k, 'pos')), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(F2(k, 'nor')), 'VEC3'));
    if (k === 's') p2.setAttribute('COLOR_0', acc(new Uint8Array(F2(k, 'col')), 'VEC3', true));
    nodes.set(name, doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p2)).setExtras({ receiveShadow: true })); group.addChild(nodes.get(name));
  }
  for (const [name, [at, n]] of Object.entries(J2.heights)) { // the roads inside, level with each other where they meet
    const h = new Float32Array(A2, at, n), node = nodes.get(name), M = node.getWorldMatrix(), { r: q, t: c } = inv(M), part = node.getMesh().listPrimitives()[0], from = part.getAttribute('POSITION'), V = new Float32Array(n * 3), e = [];
    if (from.getCount() !== n) throw new Error(`${name}: ${from.getCount()} points, expected ${n}`);
    for (let i = 0; i < n; i++) {
      from.getElement(i, e); const x = M[0] * e[0] + M[4] * e[1] + M[8] * e[2] + M[12], z = M[2] * e[0] + M[6] * e[1] + M[10] * e[2] + M[14], y = h[i] - (name === 'Road_Markings' ? 0.02 : 0); // the paint of the model floats 3 cm above the asphalt: 1 cm is enough to keep the two apart
      V.set([q[0] * x + q[3] * y + q[6] * z + c[0], q[1] * x + q[4] * y + q[7] * z + c[1], q[2] * x + q[5] * y + q[8] * z + c[2]], i * 3);
    }
    part.setAttribute('POSITION', acc(V, 'VEC3'));
  }
}
{ // the strips of bare earth along the roads stop at gates, walks, junctions and walls (road_banks.py): there they fade out as well (the fourth colour says how much earth there is, see Ground_Shoulder in ground.js)
  const part = nodes.get('Road_Shoulders').getMesh().listPrimitives()[0], pos = part.getAttribute('POSITION'), col = part.getAttribute('COLOR_0'), idx = part.getIndices(), n = pos.getCount(), P = [], C = [];
  for (let i = 0; i < n; i++) { P.push(pos.getElement(i, [])); C.push(col.getElement(i, [])); }
  const most = Math.max(...C.map((c) => c[3])), key = (p) => `${Math.round(p[0] * 50)},${Math.round(p[2] * 50)}`, along = new Map(), count = idx ? idx.getCount() : n;
  for (let t = 0; t < count; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { // the edges along the road: both ends with the most earth
    const i = idx ? idx.getScalar(t + a) : t + a, j = idx ? idx.getScalar(t + b) : t + b; if (Math.min(C[i][3], C[j][3]) < most * 0.75) continue;
    for (const [p, q] of [[i, j], [j, i]]) (along.get(key(P[p])) ?? along.set(key(P[p]), { at: P[p], to: new Map() }).get(key(P[p]))).to.set(key(P[q]), P[q]);
  }
  const M = nodes.get('Road_Shoulders').getWorldMatrix(), stands = ['PlotBoundary', 'Amphi_Stage', 'Amphi_Seats', 'Amphi_Wall'].map((name) => crossing(new Float32Array(AB, ...J[name].pos), new Uint32Array(AB, ...J[name].idx))), ground = (x, z) => [M[0] * x + M[8] * z + M[12], M[2] * x + M[10] * z + M[14]];
  const stop = (a, b) => stands.map((first) => first(a, b)).filter(Boolean).sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1]))[0] ?? null; // the first wall on the way
  const at3 = P.map((p) => [0, 1, 2].map((k) => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k])); // where the points are in the world
  let ends = 0, through = 0;
  for (const { at, to } of along.values()) {
    if (to.size !== 1) continue; ends++; const [q] = to.values(), A = ground(at[0], at[2]), B = ground(q[0], q[2]), l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l]; let back = 0;
    for (let side = -2; side <= 2; side += 0.25) { const a = [A[0] - u[1] * side, A[1] + u[0] * side], from = [a[0] + u[0] * l, a[1] + u[1] * l], hit = stop(from, a); if (hit) back = Math.max(back, Math.hypot(hit[0] - a[0], hit[1] - a[1]) + 0.08); } // a strip whose last piece comes through a wall ends inside the wall
    if (back) through++;
    for (let i = 0; i < n; i++) { const d = [at3[i][0] - A[0], at3[i][2] - A[1]]; if (Math.abs(d[0] * u[0] + d[1] * u[1]) < 0.28 && Math.hypot(...d) < 2.3 && Math.abs(P[i][1] - at[1]) < 2) { C[i][3] = 0; if (back) { at3[i][0] += u[0] * back; at3[i][2] += u[1] * back; } } }
  }
  const walls = JSON.parse(fs.readFileSync(D + 'raw/road_banks.json')).flat(); let gone = 0;
  for (let i = 0; i < n; i++) { const [x, y, z] = at3[i]; if (walls.some((w) => Math.hypot(w[0] - x, w[2] - z) < 2.2 && Math.abs(w[1] - y) < 0.6)) { C[i][3] = 0; gone++; } }
  // in the model they hang up to 20 cm above the land, and their ragged edge showed in front of walls: away from the kerb they lie on it
  const full = at3.filter((_, i) => col.getElement(i, [])[3] > most * 0.9); let down = 0, behind = 0;
  for (let i = 0; i < n; i++) {
    let [x, y, z] = at3[i]; const share = col.getElement(i, [])[3] / most;
    if (share < 0.9) { // no earth comes out at the far side of a wall: the strip ends at its foot
      let near = null, best = 3.5; for (const f of full) { const d = Math.hypot(f[0] - x, f[2] - z); if (d < best && Math.abs(f[1] - y) < 2) { best = d; near = f; } }
      const hit = near && stop([near[0], near[2]], [x, z]); if (hit) { [x, z] = hit; C[i][3] = 0; behind++; }
    }
    const g = land(x, z); let h = y; if (share < 0.9 && g !== null && y > g + 0.012 + share * 0.05) { h = g + 0.012 + share * 0.05; down++; }
    at3[i] = [x, h, z];
  }
  const under = (() => { // it knows the colour of the land below and shows it at its edge (Ground_Shoulder in src/hero/ground.js)
    const T = nodes.get('Terrain'), W = T.getWorldMatrix(), tp = T.getMesh().listPrimitives()[0], tv = tp.getAttribute('POSITION'), tc = tp.getAttribute('COLOR_0'), N = tv.getCount(), tP = new Float32Array(N * 3), tC = new Float32Array(N * 3), e = [], f = [];
    for (let i = 0; i < N; i++) { tv.getElement(i, e); tc.getElement(i, f); tP.set([0, 1, 2].map((k) => W[k] * e[0] + W[4 + k] * e[1] + W[8 + k] * e[2] + W[12 + k]), i * 3); tC.set(f.slice(0, 3), i * 3); }
    return colourOf(tP, tC, tp.getIndices().getArray());
  })();
  const F = Array.from({ length: count / 3 }, (_, q) => [0, 1, 2].map((k) => (idx ? idx.getScalar(q * 3 + k) : q * 3 + k)));
  const green = (x, y, z) => { const c = under(x, y, z); return !!c && c[1] > 0.5 * (c[0] + c[1] + c[2]); }; // bare earth ends at lawn
  const lying = lieOn(at3, C, F, { land, seen: green, most }); console.log('strips of earth lifted onto the lawn that came through: points', lying.lifted, 'new', lying.added, 'triangles', F.length, 'left', lying.left);
  for (let i = 0; i < at3.length; i++) { const c = under(...at3[i]); if (c) for (let k = 0; k < 3; k++) C[i][k] = c[k]; }
  console.log('strips of earth: points that became one', weld(at3, C, F), 'left', at3.length);
  fs.writeFileSync(D + 'raw/strips.json', JSON.stringify({ at: at3.map((p) => p.map((v) => +v.toFixed(3))), earth: C.map((c) => +(c[3] / most).toFixed(3)), tri: F })); // for pack_kind.py: no grass grows where there is earth
  const { r, t } = inv(M), m = at3.length, V = new Float32Array(m * 3), N = new Float32Array(m * 3); // as steep as the land they lie on
  at3.forEach(([x, y, z], i) => V.set([r[0] * x + r[3] * y + r[6] * z + t[0], r[1] * x + r[4] * y + r[7] * z + t[1], r[2] * x + r[5] * y + r[8] * z + t[2]], i * 3));
  for (const [a, b, c] of F) { const [u, v] = [b, c].map((q) => [0, 1, 2].map((k) => V[q * 3 + k] - V[a * 3 + k])), w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q * 3 + k] += w[k]; }
  for (let i = 0; i < m; i++) { const l = Math.hypot(...N.subarray(i * 3, i * 3 + 3)) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] = l > 1e-12 && l !== 1 ? N[i * 3 + k] / l : k === 1 ? 1 : 0; }
  part.setIndices(doc.createAccessor().setBuffer(buffer).setArray(m > 65535 ? new Uint32Array(F.flat()) : new Uint16Array(F.flat())).setType('SCALAR')); if (part.getAttribute('NORMAL')) part.setAttribute('NORMAL', doc.createAccessor().setBuffer(buffer).setArray(N).setType('VEC3'));
  part.setAttribute('POSITION', doc.createAccessor().setBuffer(buffer).setArray(V).setType('VEC3')); console.log('strips of earth laid on the land, points', down, 'pulled back to a wall', behind);
  const out = new Uint16Array(m * 4); C.forEach((c, i) => out.set(c.map((v) => Math.round(v * 65535)), i * 4));
  part.setAttribute('COLOR_0', doc.createAccessor().setBuffer(buffer).setArray(out).setType('VEC4').setNormalized(true)); console.log('strips of earth: ends', ends, 'of them through a wall', through, 'points at walls', gone, 'of', n);
}
{ // kerbs that stop short at junctions go on until they meet (kerb_ends.py); slopes where one road ends above another (road_ramps.mjs)
  const E = JSON.parse(fs.readFileSync(D + 'raw/kerb_ends.json')), acc = (arr, type) => doc.createAccessor().setBuffer(buffer).setArray(arr).setType(type);
  const moved = (list, m, t = [0, 0, 0]) => list.map(([x, y, z]) => [m[0] * x + m[3] * y + m[6] * z + t[0], m[1] * x + m[4] * y + m[7] * z + t[1], m[2] * x + m[5] * y + m[8] * z + t[2]]);
  const corners = (name) => { // the triangles of a part, where they are in the world
    const node = nodes.get(name), M = node.getWorldMatrix(), part = node.getMesh().listPrimitives()[0], pos = part.getAttribute('POSITION'), idx = part.getIndices(), n = idx ? idx.getCount() : pos.getCount(), out = new Float64Array(n * 3), e = [];
    for (let i = 0; i < n; i++) { pos.getElement(idx ? idx.getScalar(i) : i, e); for (let k = 0; k < 3; k++) out[i * 3 + k] = M[k] * e[0] + M[4 + k] * e[1] + M[8 + k] * e[2] + M[12 + k]; } return out;
  };
  const land = corners('Terrain'), ramps = roadRamps([...corners('Road_Surface'), ...corners('TurningHead_Surface')], land, [...corners('Road_Kerbs'), ...E.kerb.f.flat().flatMap((i) => E.kerb.p[i])]), caps = overLand(E.road, land), n0 = caps.p.length; console.log('roads: slopes between them', Math.round(ramps.length), 'm', ramps.f.length, 'triangles; asphalt added', caps.f.length, 'kerbs', E.kerb.f.length);
  E.road = { p: [...caps.p, ...ramps.p], n: [...caps.n, ...ramps.n], f: [...caps.f, ...ramps.f.map((t) => t.map((i) => i + n0))] };
  const add = (name, more) => { // to what is there
    const node = nodes.get(name), { r, t } = inv(node.getWorldMatrix()), part = node.getMesh().listPrimitives()[0], P = [], N = [], from = part.getAttribute('POSITION'), dir = part.getAttribute('NORMAL'), idx = part.getIndices(), n = from.getCount();
    for (let i = 0; i < n; i++) { P.push(...from.getElement(i, [])); N.push(...dir.getElement(i, [])); }
    const I = idx ? [...idx.getArray()] : Array.from({ length: n }, (_, i) => i); I.push(...more.f.flat().map((i) => i + n)); P.push(...moved(more.p, r, t).flat()); N.push(...moved(more.n, r).flat());
    part.setIndices(acc(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 'SCALAR')).setAttribute('POSITION', acc(new Float32Array(P), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(N), 'VEC3'));
  };
  add('Road_Kerbs', E.kerb); add('Road_Surface', E.road);
  const gaps = closeGaps(['Road_Surface', 'TurningHead_Surface', 'Road_Outside', 'Road_Wedge'].flatMap((name) => [...corners(name)])); add('Road_Surface', gaps); console.log('roads: gaps between them closed', gaps.length.toFixed(1), 'm');
  fs.writeFileSync(D + 'raw/road_seams.json', JSON.stringify(gaps.lines)); // for pack_light.py
}
for (const n of root.listNodes()) if (/^(Rocks_|People_|Cars_)/.test(n.getName()) && n.getMesh()) n.dispose(); // delivered separately
for (const n of root.listNodes()) { // the play equipment too (export_details.mjs); what moves stays as an empty node that turns, for the detailed parts to hang on
  if (/^Play_(Red|Blue|Green|Yellow|Steel)$/.test(n.getName())) n.dispose();
  else if (/^Play_(Swing_\d|Roundabout)$/.test(n.getName())) { for (const c of n.listChildren()) c.dispose(); n.setMesh(null); }
}
for (const n of root.listNodes()) if (n.getExtras().removed) { const ex = { ...n.getExtras() }; delete ex.removed; n.setExtras(ex); } // what the gardens replaced (geom.js, takeOut): only the steps before this one need it
await doc.transform(prune({ keepLeaves: true, keepAttributes: true }), dedup(), unpartition(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 16, pattern: /^(POSITION|NORMAL)$/ }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(process.argv[2], doc); console.log('written', process.argv[2], (fs.statSync(process.argv[2]).size / 1024).toFixed(0), 'KB', 'nodes', root.listNodes().length);
