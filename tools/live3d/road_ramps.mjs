// The roads of the model are separate sheets of asphalt. Where one ends a little above the other, its edge would stand in the way like a step, and close by
// one could look under it: a smooth slope leads down instead. Used by export_site.mjs. Metres, y up.
const NEAR = 0.6, STEP = 0.02, MOST = 0.6, EVERY = 0.35, ROWS = 4; // how far apart the two may lie; steps from .. to; distance of the points; rows down the slope

/** Heights of triangles (a flat list of corners x, y, z) at a place, looked up in cells of two metres. */
export function heights(list) {
  const cells = new Map(), key = (i, j) => i * 65536 + j, n = list.length / 9;
  for (let t = 0; t < n; t++) {
    const k = t * 9, xs = [list[k], list[k + 3], list[k + 6]], zs = [list[k + 2], list[k + 5], list[k + 8]];
    for (let i = Math.floor(Math.min(...xs) / 2); i <= Math.floor(Math.max(...xs) / 2); i++) for (let j = Math.floor(Math.min(...zs) / 2); j <= Math.floor(Math.max(...zs) / 2); j++) { const c = key(i, j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); }
  }
  /** The highest one there that `may` be used, or null. */
  return (x, z, may = null) => {
    let best = null;
    for (const k of cells.get(key(Math.floor(x / 2), Math.floor(z / 2))) ?? []) {
      if (may && !may(k / 9)) continue;
      const cx = list[k + 6], cz = list[k + 8], ax = list[k] - cx, az = list[k + 2] - cz, bx = list[k + 3] - cx, bz = list[k + 5] - cz, d = ax * bz - bx * az; if (Math.abs(d) < 1e-9) continue;
      const u = ((x - cx) * bz - bx * (z - cz)) / d, v = (ax * (z - cz) - (x - cx) * az) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = list[k + 7] + u * (list[k + 1] - list[k + 7]) + v * (list[k + 4] - list[k + 7]); if (best === null || y > best) best = y;
    }
    return best;
  };
}

/** `road`, `land`, `kerbs` = flat lists of corners. Returns { p, n, f }: points, directions and triangles of the slopes. */
export function roadRamps(road, land, kerbs) {
  const n = road.length / 9, at = (t, c) => [road[t * 9 + c * 3], road[t * 9 + c * 3 + 1], road[t * 9 + c * 3 + 2]], name = (p) => p.map((v) => Math.round(v * 100)).join(), root = new Map();
  const find = (a) => { while (root.get(a) !== a) { root.set(a, root.get(root.get(a))); a = root.get(a); } return a; };
  for (let t = 0; t < n; t++) { const k = [0, 1, 2].map((c) => name(at(t, c))); for (const a of k) if (!root.has(a)) root.set(a, a); root.set(find(k[1]), find(k[0])); root.set(find(k[2]), find(k[0])); }
  const sheet = Array.from({ length: n }, (_, t) => find(name(at(t, 0)))), height = heights(road), ground = heights(land), stone = heights(kerbs), out = { p: [], n: [], f: [] }, edges = new Map();
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) { const a = at(t, c), b = at(t, (c + 1) % 3), k = [name(a), name(b)].sort().join('|'); edges.set(k, edges.has(k) ? null : { a, b, in: at(t, (c + 2) % 3), of: sheet[t] }); }
  const open = [...edges.values()].filter((e) => e && Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]) > 0.02), corners = new Map();
  for (const e of open) {
    const l = Math.hypot(e.b[0] - e.a[0], e.b[2] - e.a[2]); let w = [(e.b[2] - e.a[2]) / l, -(e.b[0] - e.a[0]) / l]; if (w[0] * (e.in[0] - e.a[0]) + w[1] * (e.in[2] - e.a[2]) > 0) { w = [-w[0], -w[1]]; [e.a, e.b] = [e.b, e.a]; } // the outside is now always on the same hand
    e.out = w; e.length = l; for (const p of [e.a, e.b]) { const k = name(p); if (!corners.has(k)) corners.set(k, []); corners.get(k).push(e); }
  }
  const way = (e, p) => { let [x, z] = e.out; for (const o of corners.get(name(p))) if (o !== e && o.out[0] * e.out[0] + o.out[1] * e.out[1] > 0.5) { x += o.out[0]; z += o.out[1]; } const l = Math.hypot(x, z); return [x / l, z / l]; };
  /** What lies beside a point of an edge: how far away the lower sheet begins and how wide the slope may be. */
  function look(e, s) {
    const f = s / e.length, p = e.a.map((v, k) => v + (e.b[k] - v) * f), A = way(e, e.a), B = way(e, e.b); let w = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; const l = Math.hypot(...w); w = w.map((v) => v / l);
    const other = (t) => sheet[t] !== e.of, over = height(p[0], p[2], other); if (over !== null && over > p[1] - 0.003) return null; // another sheet covers the edge
    for (let d = 0.03; d <= NEAR; d += 0.03) {
      const y = height(p[0] + w[0] * d, p[2] + w[1] * d, other); if (y === null) continue; const step = p[1] - y; if (step < STEP || step > MOST) return null;
      return { p, w, other, gap: d, step, under: (stone(p[0] + w[0] * 0.04, p[2] + w[1] * 0.04) ?? -99) > p[1] - 0.02 }; // under = a kerb stands on this edge
    }
    return null;
  }
  let length = 0; const done = new Set();
  for (const first of open) { // lines of edges that follow each other
    if (done.has(first)) continue; const next = (e) => corners.get(name(e.b)).find((o) => o !== e && o.of === e.of && name(o.a) === name(e.b)), prev = (e) => corners.get(name(e.a)).find((o) => o !== e && o.of === e.of && name(o.b) === name(e.a));
    let e = first; for (let q = prev(e); q && q !== first && !done.has(q); q = prev(q)) e = q; const line = []; for (let q = e; q && !done.has(q); q = next(q)) { done.add(q); const k = Math.max(1, Math.ceil(q.length / EVERY)); for (let i = 0; i < k; i++) line.push(look(q, q.length * i / k)); if (!next(q)) line.push(look(q, q.length)); }
    const free = line.map((r) => r && !r.under); line.forEach((r, k) => { if (r?.under && !free[k - 1] && !free[k + 1]) line[k] = null; }); // a slope begins below the last stone of a kerb
    for (let i = 0; i < line.length; i++) {
      if (!line[i]) continue; let j = i; while (line[j + 1]) j++; const run = line.slice(i, j + 1); i = j; if (run.length < 2) continue; let from = 0; const along = run.map((r, k) => (from += k ? Math.hypot(r.p[0] - run[k - 1].p[0], r.p[2] - run[k - 1].p[2]) : 0)), all = along.at(-1); length += all;
      const rows = run.map((r, k) => {
        let wide = Math.min(Math.max(r.step * 7, 0.14), 1.6, r.gap + 0.12 + 1.3 * Math.min(along[k], all - along[k])), end = null; // towards its two ends it gets narrower
        for (; end === null && wide > r.gap; wide -= 0.05) { end = height(r.p[0] + r.w[0] * wide, r.p[2] + r.w[1] * wide, r.other); if (end !== null) break; } if (end === null) { end = r.p[1] - r.step; wide = r.gap; }
        return Array.from({ length: ROWS + 1 }, (_, c) => {
          const t = c / ROWS, x = r.p[0] + r.w[0] * (wide * t - (c ? 0 : 0.04)), z = r.p[2] + r.w[1] * (wide * t - (c ? 0 : 0.04)); if (!c) return [x, r.p[1] - 0.004, z]; // begins just under the edge
          const y = r.p[1] + (end - r.p[1]) * (t * t * (3 - 2 * t) * 0.5 + t * 0.5), low = height(x, z, r.other), land = ground(x, z); return [x, c === ROWS ? end - 0.006 : Math.max(y, (low ?? -99) + 0.003, (land ?? -99) + 0.012), z];
        });
      });
      const o = out.p.length, W = ROWS + 1, N = rows.map((row, k) => row.map((p, c) => { const a = rows[Math.max(0, k - 1)][c], b = rows[Math.min(rows.length - 1, k + 1)][c], u = row[Math.max(0, c - 1)], v = row[Math.min(ROWS, c + 1)], s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], m = [s[1] * q[2] - s[2] * q[1], s[2] * q[0] - s[0] * q[2], s[0] * q[1] - s[1] * q[0]], l = Math.hypot(...m) * Math.sign(m[1] || 1); return m.map((v) => v / l); }));
      rows.forEach((row, k) => row.forEach((p, c) => { out.p.push(p); out.n.push(N[k][c]); }));
      const face = (a, b, c) => { const [A, B, C] = [a, b, c].map((i) => out.p[i]), up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); out.f.push(up > 0 ? [a, b, c] : [a, c, b]); };
      for (let k = 0; k + 1 < rows.length; k++) for (let c = 0; c < ROWS; c++) { const a = o + k * W + c; face(a, a + 1, a + W); face(a + 1, a + W + 1, a + W); }
      for (const [k, way] of [[0, -1], [rows.length - 1, 1]]) { // closed at the sides
        const a = rows[k], b = rows[k ? k - 1 : 1], l = Math.hypot(a[0][0] - b[0][0], a[0][2] - b[0][2]), side = [(a[0][0] - b[0][0]) / l, 0, (a[0][2] - b[0][2]) / l], q = out.p.length; a.forEach((p) => { out.p.push(p, [p[0], a[ROWS][1] - 0.05, p[2]]); out.n.push(side, side); });
        for (let c = 0; c < ROWS; c++) for (const t of [[0, 1, 2], [2, 1, 3]]) { const [A, B, C] = t.map((i) => out.p[q + c * 2 + i]), u = B.map((v, i) => v - A[i]), v = C.map((w, i) => w - A[i]), m = [u[1] * v[2] - u[2] * v[1], 0, u[0] * v[1] - u[1] * v[0]]; out.f.push((m[0] * side[0] + m[2] * side[2] > 0 ? t : [t[0], t[2], t[1]]).map((i) => q + c * 2 + i)); }
      }
    }
  }
  return { ...out, length };
}

/** Cuts flat pieces into small triangles that lie a little above the land everywhere. */
export function overLand({ p, n, f }, land, most = 0.25) {
  const ground = heights(land), out = { p: [], n: [], f: [] };
  const cut = (A, B, C, N, deep) => {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), l = [d(A, B), d(B, C), d(C, A)], k = l.indexOf(Math.max(...l)); if (l[k] > most && deep < 12) { const [a, b, c] = [[A, B, C], [B, C, A], [C, A, B]][k], m = a.map((v, i) => (v + b[i]) / 2); cut(a, m, c, N, deep + 1); cut(m, b, c, N, deep + 1); return; }
    const o = out.p.length; for (const q of [A, B, C]) { out.p.push([q[0], Math.max(q[1], (ground(q[0], q[2]) ?? -99) + 0.012), q[2]]); out.n.push(N); } out.f.push([o, o + 1, o + 2]);
  };
  for (const [a, b, c] of f) cut(p[a], p[b], p[c], n[a], 0);
  return out;
}
