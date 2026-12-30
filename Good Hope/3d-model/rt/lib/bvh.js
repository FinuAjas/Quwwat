// Binned-SAH BVH2. Node = 64 bytes: both children's boxes + refs. Ref: bit31 leaf | (count-1)<<28 | first primitive.
const NB = 16;
export function buildBVH(bmin, bmax, n, maxLeaf = 4) {
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
  const cap = Math.max(1, n), buf = new ArrayBuffer(cap * 64), F = new Float32Array(buf), U = new Uint32Array(buf);
  let nn = 0; const INF = Infinity, FAR = [1e30, 1e30, 1e30, 1e30, 1e30, 1e30]; // FAR: a box no ray can reach
  const cnt = new Int32Array(NB), bb = new Float64Array(NB * 6), rA = new Float64Array(NB), rC = new Int32Array(NB);
  const st = []; // start,end,parent,side
  const setBox = (node, side, b) => { const o = node * 16 + side * 8; F[o] = b[0]; F[o + 1] = b[1]; F[o + 2] = b[2]; F[o + 4] = b[3]; F[o + 5] = b[4]; F[o + 6] = b[5]; };
  const setRef = (node, side, r) => { U[node * 16 + side * 8 + 3] = r >>> 0; };
  const leafRef = (s, c) => (0x80000000 | ((c - 1) << 28) | s) >>> 0;
  const rootB = [INF, INF, INF, -INF, -INF, -INF];
  const bounds = (s, e, b, c) => {
    let x0 = INF, y0 = INF, z0 = INF, x1 = -INF, y1 = -INF, z1 = -INF, cx0 = INF, cy0 = INF, cz0 = INF, cx1 = -INF, cy1 = -INF, cz1 = -INF;
    for (let i = s; i < e; i++) {
      const k = order[i] * 3, a = bmin[k], d = bmin[k + 1], g = bmin[k + 2], a1 = bmax[k], d1 = bmax[k + 1], g1 = bmax[k + 2];
      if (a < x0) x0 = a; if (d < y0) y0 = d; if (g < z0) z0 = g; if (a1 > x1) x1 = a1; if (d1 > y1) y1 = d1; if (g1 > z1) z1 = g1;
      const p = a + a1, q = d + d1, r = g + g1;
      if (p < cx0) cx0 = p; if (p > cx1) cx1 = p; if (q < cy0) cy0 = q; if (q > cy1) cy1 = q; if (r < cz0) cz0 = r; if (r > cz1) cz1 = r;
    }
    b[0] = x0; b[1] = y0; b[2] = z0; b[3] = x1; b[4] = y1; b[5] = z1; c[0] = cx0; c[1] = cy0; c[2] = cz0; c[3] = cx1; c[4] = cy1; c[5] = cz1;
  };
  const b = new Float64Array(6), c = new Float64Array(6);
  if (n <= maxLeaf) {
    if (n) { bounds(0, n, b, c); setBox(0, 0, b); setRef(0, 0, leafRef(0, n)); for (let i = 0; i < 6; i++) rootB[i] = b[i]; } else { setBox(0, 0, FAR); setRef(0, 0, leafRef(0, 1)); }
    setBox(0, 1, FAR); setRef(0, 1, leafRef(0, 1)); nn = 1;
    return { nodes: buf.slice(0, 64), order, root: rootB };
  }
  st.push(0, n, -1, 0);
  while (st.length) {
    const side = st.pop(), par = st.pop(), e = st.pop(), s = st.pop(), m = e - s;
    bounds(s, e, b, c);
    if (par >= 0) setBox(par, side, b); else for (let i = 0; i < 6; i++) rootB[i] = b[i];
    let best = INF, bAx = -1, bSp = 0;
    if (m > 1) for (let ax = 0; ax < 3; ax++) {
      const lo = c[ax], ex = c[ax + 3] - lo; if (!(ex > 1e-12)) continue;
      const k1 = NB * 0.99999 / ex; cnt.fill(0);
      for (let i = 0; i < NB; i++) { const o = i * 6; bb[o] = bb[o + 1] = bb[o + 2] = INF; bb[o + 3] = bb[o + 4] = bb[o + 5] = -INF; }
      for (let i = s; i < e; i++) {
        const k = order[i] * 3, bi = ((bmin[k + ax] + bmax[k + ax] - lo) * k1) | 0, o = bi * 6; cnt[bi]++;
        if (bmin[k] < bb[o]) bb[o] = bmin[k]; if (bmin[k + 1] < bb[o + 1]) bb[o + 1] = bmin[k + 1]; if (bmin[k + 2] < bb[o + 2]) bb[o + 2] = bmin[k + 2];
        if (bmax[k] > bb[o + 3]) bb[o + 3] = bmax[k]; if (bmax[k + 1] > bb[o + 4]) bb[o + 4] = bmax[k + 1]; if (bmax[k + 2] > bb[o + 5]) bb[o + 5] = bmax[k + 2];
      }
      let x0 = INF, y0 = INF, z0 = INF, x1 = -INF, y1 = -INF, z1 = -INF, q = 0;
      for (let i = NB - 1; i > 0; i--) {
        const o = i * 6; if (bb[o] < x0) x0 = bb[o]; if (bb[o + 1] < y0) y0 = bb[o + 1]; if (bb[o + 2] < z0) z0 = bb[o + 2]; if (bb[o + 3] > x1) x1 = bb[o + 3]; if (bb[o + 4] > y1) y1 = bb[o + 4]; if (bb[o + 5] > z1) z1 = bb[o + 5];
        q += cnt[i]; const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; rA[i] = q ? dx * dy + dy * dz + dz * dx : 0; rC[i] = q;
      }
      x0 = y0 = z0 = INF; x1 = y1 = z1 = -INF; q = 0;
      for (let i = 0; i < NB - 1; i++) {
        const o = i * 6; if (bb[o] < x0) x0 = bb[o]; if (bb[o + 1] < y0) y0 = bb[o + 1]; if (bb[o + 2] < z0) z0 = bb[o + 2]; if (bb[o + 3] > x1) x1 = bb[o + 3]; if (bb[o + 4] > y1) y1 = bb[o + 4]; if (bb[o + 5] > z1) z1 = bb[o + 5];
        q += cnt[i]; if (!q || !rC[i + 1]) continue;
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, cost = (dx * dy + dy * dz + dz * dx) * q + rA[i + 1] * rC[i + 1];
        if (cost < best) { best = cost; bAx = ax; bSp = i; }
      }
    }
    const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2], A = dx * dy + dy * dz + dz * dx;
    if (m <= maxLeaf && (bAx < 0 || m <= 1 + best / Math.max(A, 1e-30))) { if (par >= 0) { setRef(par, side, leafRef(s, m)); continue; } }
    let mid;
    if (bAx < 0) mid = (s + e) >> 1; else {
      const lo = c[bAx], k1 = NB * 0.99999 / (c[bAx + 3] - lo); let i = s, j = e - 1;
      while (i <= j) { const k = order[i] * 3; if ((((bmin[k + bAx] + bmax[k + bAx] - lo) * k1) | 0) <= bSp) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; } }
      mid = i; if (mid === s || mid === e) mid = (s + e) >> 1;
    }
    const id = nn++; if (par >= 0) setRef(par, side, id);
    st.push(mid, e, id, 1, s, mid, id, 0);
  }
  return { nodes: buf.slice(0, nn * 64), order, root: rootB };
}
