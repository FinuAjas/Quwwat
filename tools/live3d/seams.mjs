// Faces that meet at an edge share all the points on it. Where the light had needed more points on one side than on the other, tiny gaps
// were left, and what lies behind sparkled through them in a dotted line (the ridges of the roofs).
// export_site.mjs does this while it writes the file; on its own: node seams.mjs <in.glb> <out.glb>
import { fileURLToPath } from 'node:url';

const CELL = 0.5, AWAY = 0.0015, ENDS = 0.004; // metres: how near to an edge a point counts as lying on it, and how far from its ends
export function seams(doc, parts = /^(Roof_|Timber_Frame|Wall_Trim|Wall_Plaster)/) {
  const buffer = doc.getRoot().listBuffers()[0]; let split = 0, all = 0;
  for (const node of doc.getRoot().listNodes()) for (const part of node.getMesh()?.listPrimitives() ?? []) {
    if (!parts.test(part.getMaterial()?.getName() ?? '') || node.getMesh().listPrimitives().length > 1) continue;
    const place = part.getAttribute('POSITION'), index = part.getIndices().getArray(), M = node.getWorldMatrix(), P = [], e = [], cells = new Map(), seen = new Set(), names = part.listSemantics();
    for (let i = 0; i < place.getCount(); i++) { const [x, y, z] = place.getElement(i, e); P.push([0, 1, 2].map((k) => M[k] * x + M[k + 4] * y + M[k + 8] * z + M[k + 12])); const key = P[i].map((v) => v.toFixed(4)).join(); if (!seen.has(key)) { seen.add(key); const c = P[i].map((v) => Math.floor(v / CELL)).join(); (cells.get(c) ?? cells.set(c, []).get(c)).push(i); } }
    const old = names.map((n) => part.getAttribute(n)), more = names.map(() => []), made = new Map(), out = []; let count = P.length;
    const value = (a, i, k) => (i < P.length ? old[a].getArray()[i * old[a].getElementSize() + k] : more[a][(i - P.length) * old[a].getElementSize() + k]);
    const at = (i) => (i < P.length ? P[i] : P[from[i - P.length]]), from = [];
    const onEdge = (a, b) => { // the points of the part that lie on an edge, in order
      const p = P[a], d = P[b].map((v, k) => v - p[k]), L = Math.hypot(...d), found = [], looked = new Set(); if (L < ENDS * 2) return found;
      for (let s = 0, n = Math.ceil(L / CELL * 2); s <= n; s++) { const c = p.map((v, k) => Math.floor((v + d[k] * s / n) / CELL)); for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const key = `${c[0] + x},${c[1] + y},${c[2] + z}`; if (looked.has(key)) continue; looked.add(key);
        for (const i of cells.get(key) ?? []) { const w = P[i], t = ((w[0] - p[0]) * d[0] + (w[1] - p[1]) * d[1] + (w[2] - p[2]) * d[2]) / L / L; if (t * L > ENDS && (1 - t) * L > ENDS && Math.hypot(...p.map((v, k) => v + d[k] * t - w[k])) < AWAY) found.push([t, i]); } } }
      return found.sort((q, r) => q[0] - r[0]).map((q) => q[1]);
    };
    const between = (a, b, i) => { // a new point at the place of point i, everything else from the two ends of the edge
      const key = a < b ? `${a},${b},${i}` : `${b},${a},${i}`; if (made.has(key)) return made.get(key);
      const p = at(a), q = at(b), w = P[i], t = Math.min(1, Math.hypot(w[0] - p[0], w[1] - p[1], w[2] - p[2]) / Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
      names.forEach((n, k) => { const whole = !(old[k].getArray() instanceof Float32Array); for (let c = 0; c < old[k].getElementSize(); c++) { const v = n === 'POSITION' ? value(k, i, c) : value(k, a, c) * (1 - t) + value(k, b, c) * t; more[k].push(whole ? Math.round(v) : v); } });
      made.set(key, count); from.push(i); return count++;
    };
    const cut = (t, on) => { // t = three points, on = the points on its three edges
      const k = on.reduce((best, l, j) => (l.length > on[best].length ? j : best), 0); if (!on[k].length) { out.push(...t); return; }
      const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], m = on[k].length >> 1, p = between(a, b, on[k][m]); split++;
      cut([a, p, c], [on[k].slice(0, m), [], on[(k + 2) % 3]]); cut([p, b, c], [on[k].slice(m + 1), on[(k + 1) % 3], []]);
    };
    for (let t = 0; t < index.length; t += 3) { const i = [index[t], index[t + 1], index[t + 2]]; cut(i, [0, 1, 2].map((k) => onEdge(i[k], i[(k + 1) % 3]))); all++; }
    if (count === P.length) continue;
    names.forEach((n, k) => { const a = old[k].getArray(), now = new a.constructor(a.length + more[k].length); now.set(a); now.set(more[k], a.length); part.setAttribute(n, doc.createAccessor().setBuffer(buffer).setType(old[k].getType()).setNormalized(old[k].getNormalized()).setArray(now)); });
    part.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(count > 65535 ? new Uint32Array(out) : new Uint16Array(out)));
  }
  console.log('seams:', split, 'cuts in', all, 'triangles'); return doc;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [{ NodeIO }, { ALL_EXTENSIONS, EXTMeshoptCompression }, { prune, reorder }, { MeshoptEncoder, MeshoptDecoder }] = await Promise.all(['@gltf-transform/core', '@gltf-transform/extensions', '@gltf-transform/functions', 'meshoptimizer'].map((name) => import(name)));
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }), doc = await io.read(process.argv[2]);
  await seams(doc).transform(prune({ keepLeaves: true, keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(process.argv[3], doc); console.log('written', process.argv[3]);
}
