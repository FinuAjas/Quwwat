// The grain of the wooden parts of site.glb runs along every board, post and beam, also where several of them are one piece (door and window
// frames, the boards that run round a roof). Texture coordinates: u = metres along the grain, v = metres across it.
// export_site.mjs does this while it writes the file; on its own: node grain.mjs <in.glb> <out.glb>
import { fileURLToPath } from 'node:url';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

export function grain(doc, wood = /^Timber_/) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), buffer = doc.getRoot().listBuffers()[0]; let boards = 0;
  for (const node of doc.getRoot().listNodes()) for (const part of node.getMesh()?.listPrimitives() ?? []) {
    if (!wood.test(part.getMaterial()?.getName() ?? '')) continue;
    const place = part.getAttribute('POSITION'), index = part.getIndices().getArray(), M = node.getWorldMatrix(), P = [], same = [], seen = new Map(), e = [];
    for (let i = 0; i < place.getCount(); i++) {
      const [x, y, z] = place.getElement(i, e); P.push([0, 1, 2].map((k) => M[k] * x + M[k + 4] * y + M[k + 8] * z + M[k + 12]));
      const key = P[i].map((v) => Math.round(v * 400)).join(); if (!seen.has(key)) seen.set(key, seen.size); same.push(seen.get(key)); // points at the same place, 2.5 mm
    }
    const T = [], edges = new Map();
    for (let t = 0; t < index.length; t += 3) {
      const i = [index[t], index[t + 1], index[t + 2]], n = cross(sub(P[i[1]], P[i[0]]), sub(P[i[2]], P[i[0]])), size = Math.hypot(...n); T.push({ i, n: unit(n), size, face: -1 });
      if (size > 1e-9) for (let k = 0; k < 3; k++) { const a = same[i[k]], b = same[i[(k + 1) % 3]], key = a < b ? `${a},${b}` : `${b},${a}`; if (a !== b) (edges.get(key) ?? edges.set(key, []).get(key)).push(T.length - 1); }
    }
    const beside = T.map(() => []); for (const [key, list] of edges) for (const a of list) for (const b of list) if (a !== b) beside[a].push([b, key]);
    const points = [], uv = [], out = new index.constructor(index.length), made = new Map(); let face = 0;
    T.forEach((first, t0) => { // every flat face of a piece
      if (first.face >= 0) return; const list = [t0]; first.face = face;
      for (const a of list) for (const [b] of beside[a]) if (T[b].face < 0 && T[b].size > 1e-9 && dot(T[b].n, first.n) > 0.9995) { T[b].face = face; list.push(b); }
      const n = first.n, x0 = unit(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)), y0 = cross(n, x0), rim = [];
      for (const a of list) { const { i } = T[a]; for (let k = 0; k < 3; k++) { const p = same[i[k]], q = same[i[(k + 1) % 3]], key = p < q ? `${p},${q}` : `${q},${p}`; if (p !== q && !beside[a].some(([b, other]) => other === key && T[b].face === face)) rim.push([P[i[k]], P[i[(k + 1) % 3]]]); } }
      let c = 0, s = 0; for (const [p, q] of rim) { const d = sub(q, p), a = 4 * Math.atan2(dot(d, y0), dot(d, x0)), l = Math.hypot(...d); c += l * Math.cos(a); s += l * Math.sin(a); } // the two directions its edges run in
      const turn = Math.atan2(s, c) / 4, ax = x0.map((v, k) => v * Math.cos(turn) + y0[k] * Math.sin(turn)), ay = cross(n, ax), flat = rim.map(([p, q]) => [dot(p, ax), dot(p, ay), dot(q, ax), dot(q, ay)]);
      const reach = (u, v, d) => { let lo = Infinity, hi = Infinity; for (const r of flat) { const a = r[1 - d] - (d ? u : v), b = r[3 - d] - (d ? u : v); if (a * b > 0 || a === b) continue; const w = r[d] + (r[2 + d] - r[d]) * (a / (a - b)) - (d ? v : u); if (w >= 0) hi = Math.min(hi, w); else lo = Math.min(lo, -w); } return lo + hi; };
      const shift = [0, 1].map(() => [rnd() * 9, rnd() * 9]);
      for (const a of list) {
        const { i } = T[a], m = [0, 1, 2].map((k) => (P[i[0]][k] + P[i[1]][k] + P[i[2]][k]) / 3), u = dot(m, ax), v = dot(m, ay), along = reach(u, v, 0) >= reach(u, v, 1) ? 0 : 1, g = along ? ay : ax, h = along ? ax : ay;
        for (let k = 0; k < 3; k++) {
          const key = `${i[k]},${face},${along}`; if (!made.has(key)) { made.set(key, points.length); points.push(i[k]); uv.push(...[dot(P[i[k]], g) + shift[along][0], dot(P[i[k]], h) + shift[along][1]].map((w) => Math.round(w * 512) / 512)); }
          out[a * 3 + k] = made.get(key);
        }
      }
      face++; boards++;
    });
    if (points.length > 65535 && out instanceof Uint16Array) throw new Error(`${node.getName()}: too many points`);
    for (const name of part.listSemantics()) {
      const from = part.getAttribute(name), size = from.getElementSize(), old = from.getArray(), now = name === 'TEXCOORD_0' ? new Float32Array(uv) : new old.constructor(points.length * size);
      if (name !== 'TEXCOORD_0') points.forEach((i, j) => now.set(old.subarray(i * size, i * size + size), j * size));
      part.setAttribute(name, doc.createAccessor().setBuffer(buffer).setType(from.getType()).setNormalized(name !== 'TEXCOORD_0' && from.getNormalized()).setArray(now));
    }
    part.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(out));
  }
  console.log('wood:', boards, 'flat faces'); return doc;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [{ NodeIO }, { ALL_EXTENSIONS, EXTMeshoptCompression }, { prune, reorder }, { MeshoptEncoder, MeshoptDecoder }] = await Promise.all(['@gltf-transform/core', '@gltf-transform/extensions', '@gltf-transform/functions', 'meshoptimizer'].map((name) => import(name)));
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }), doc = await io.read(process.argv[2]);
  await grain(doc).transform(prune({ keepLeaves: true, keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(process.argv[3], doc); console.log('written', process.argv[3]);
}
