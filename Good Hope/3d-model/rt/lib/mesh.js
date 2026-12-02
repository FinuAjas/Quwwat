// Triangle-soup builder with growable typed arrays, plus packing into GPU-ready BLAS blobs.
import { buildBVH } from './bvh.js';
class G { constructor(T, n = 1024) { this.T = T; this.a = new T(n); this.n = 0; } need(k) { if (this.n + k > this.a.length) { const b = new this.T(Math.max(this.a.length * 2, this.n + k)); b.set(this.a.subarray(0, this.n)); this.a = b; } } }
const f16 = new Float32Array(1), i32 = new Int32Array(f16.buffer);
export const half = v => { f16[0] = v; const x = i32[0]; let b = (x >> 16) & 0x8000, m = (x >> 12) & 0x07ff; const e = (x >> 23) & 0xff; if (e < 103) return b; if (e > 142) { b |= 0x7c00; b |= ((e == 255) ? 0 : 1) && (x & 0x007fffff); return b & 0xffff; } if (e < 113) { m |= 0x0800; b |= (m >> (114 - e)) + ((m >> (113 - e)) & 1); return b; } b |= ((e - 112) << 10) | (m >> 1); b += m & 1; return b; };
export const packN = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = z / s; if (y < 0) { const t = a; a = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1); b = (1 - Math.abs(t)) * (b >= 0 ? 1 : -1); } const q = v => Math.max(0, Math.min(65535, Math.round((v * .5 + .5) * 65535))); return (q(a) | (q(b) << 16)) >>> 0; };
export const packUV = (u, v) => (half(u) | (half(v) << 16)) >>> 0;
export const rgb8 = (r, g, b, a = 1) => { const q = v => Math.max(0, Math.min(255, Math.round(v * 255))); return (q(r) | (q(g) << 8) | (q(b) << 16) | (q(a) << 24)) >>> 0; };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rng = s => () => { let t = (s += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const WHITE = 0xffffffff;
export class Mesh {
  constructor() { this.p = new G(Float32Array); this.a = new G(Uint32Array); this.nt = 0; this.mat = 0; this.col = WHITE; }
  // one triangle: positions, normals (or null = flat), uvs (or null)
  tri(a, b, c, na, nb, nc, ua, ub, uc, mat = this.mat, col = this.col) {
    const P = this.p, A = this.a; P.need(9); A.need(8); const p = P.a, i = P.n;
    p[i] = a[0]; p[i + 1] = a[1]; p[i + 2] = a[2]; p[i + 3] = b[0]; p[i + 4] = b[1]; p[i + 5] = b[2]; p[i + 6] = c[0]; p[i + 7] = c[1]; p[i + 8] = c[2]; P.n += 9;
    if (!na) { na = nb = nc = norm(cross(sub(b, a), sub(c, a))); }
    const q = A.a, j = A.n; q[j] = packN(na[0], na[1], na[2]); q[j + 1] = packN(nb[0], nb[1], nb[2]); q[j + 2] = packN(nc[0], nc[1], nc[2]);
    q[j + 3] = ua ? packUV(ua[0], ua[1]) : 0; q[j + 4] = ub ? packUV(ub[0], ub[1]) : 0; q[j + 5] = uc ? packUV(uc[0], uc[1]) : 0; q[j + 6] = col; q[j + 7] = mat; A.n += 8; this.nt++;
  }
  quad(a, b, c, d, mat, col, uv) { const F = this.uvf, u = uv || (F ? [F(a), F(b), F(c), F(d)] : [[0, 0], [1, 0], [1, 1], [0, 1]]); this.tri(a, b, c, null, null, null, u[0], u[1], u[2], mat, col); this.tri(a, c, d, null, null, null, u[0], u[2], u[3], mat, col); }
  quadN(a, b, c, d, na, nb, nc, nd, uv, mat, col) { const u = uv || [[0, 0], [1, 0], [1, 1], [0, 1]]; this.tri(a, b, c, na, nb, nc, u[0], u[1], u[2], mat, col); this.tri(a, c, d, na, nc, nd, u[0], u[2], u[3], mat, col); }
  // axis-aligned box with optional chamfer; skip: string of faces to leave out ('-x','+x','-y'...)
  box(x0, y0, z0, x1, y1, z1, mat, ch = 0, skip = '', col) {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    const c = Math.min(ch, (x1 - x0) * .45, (y1 - y0) * .45, (z1 - z0) * .45), S = f => skip.includes(f);
    const X0 = x0 + c, X1 = x1 - c, Y0 = y0 + c, Y1 = y1 - c, Z0 = z0 + c, Z1 = z1 - c, Q = (a, b, d, e) => this.quad(a, b, d, e, mat, col);
    if (!S('+z')) Q([X0, Y0, z1], [X1, Y0, z1], [X1, Y1, z1], [X0, Y1, z1]); if (!S('-z')) Q([X1, Y0, z0], [X0, Y0, z0], [X0, Y1, z0], [X1, Y1, z0]);
    if (!S('+x')) Q([x1, Y0, Z1], [x1, Y0, Z0], [x1, Y1, Z0], [x1, Y1, Z1]); if (!S('-x')) Q([x0, Y0, Z0], [x0, Y0, Z1], [x0, Y1, Z1], [x0, Y1, Z0]);
    if (!S('+y')) Q([X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0]); if (!S('-y')) Q([X0, y0, Z0], [X1, y0, Z0], [X1, y0, Z1], [X0, y0, Z1]);
    if (c > 0) {
      for (const [sy, Y, y] of [[-1, Y0, y0], [1, Y1, y1]]) { // horizontal edges
        const o = (a, b, d, e) => sy > 0 ? Q(a, b, d, e) : Q(b, a, e, d);
        o([X0, Y, z1], [X1, Y, z1], [X1, y, Z1], [X0, y, Z1]); o([X1, Y, z0], [X0, Y, z0], [X0, y, Z0], [X1, y, Z0]);
        o([x1, Y, Z1], [x1, Y, Z0], [X1, y, Z0], [X1, y, Z1]); o([x0, Y, Z0], [x0, Y, Z1], [X0, y, Z1], [X0, y, Z0]);
        const T = (a, b, d) => sy > 0 ? this.tri(a, b, d, null, null, null, null, null, null, mat, col) : this.tri(b, a, d, null, null, null, null, null, null, mat, col);
        T([X1, Y, z1], [x1, Y, Z1], [X1, y, Z1]); T([x1, Y, Z0], [X1, Y, z0], [X1, y, Z0]); T([X0, Y, z0], [x0, Y, Z0], [X0, y, Z0]); T([x0, Y, Z1], [X0, Y, z1], [X0, y, Z1]);
      }
      Q([X1, Y0, z1], [x1, Y0, Z1], [x1, Y1, Z1], [X1, Y1, z1]); Q([x1, Y0, Z0], [X1, Y0, z0], [X1, Y1, z0], [x1, Y1, Z0]);
      Q([X0, Y0, z0], [x0, Y0, Z0], [x0, Y1, Z0], [X0, Y1, z0]); Q([x0, Y0, Z1], [X0, Y0, z1], [X0, Y1, z1], [x0, Y1, Z1]);
    }
  }
  // tube along points with radii; smooth normals; caps optional
  tube(pts, rad, sides, mat, cap = false, col, vScale = 1) {
    const n = pts.length; if (n < 2) return; let T0 = norm(sub(pts[1], pts[0])), U = Math.abs(T0[1]) < .9 ? norm(cross(T0, [0, 1, 0])) : norm(cross(T0, [1, 0, 0])); const rings = []; let L = 0;
    for (let i = 0; i < n; i++) {
      const T = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); U = norm(sub(U, mul(T, dot(U, T)))); const V = cross(T, U), r = typeof rad === 'number' ? rad : rad[i], ring = []; if (i) L += len(sub(pts[i], pts[i - 1]));
      for (let k = 0; k <= sides; k++) { const a = (k % sides) / sides * Math.PI * 2, d = add(mul(U, Math.cos(a)), mul(V, Math.sin(a))); ring.push([add(pts[i], mul(d, r)), d, [k / sides, L * vScale]]); }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k]; this.quadN(a[0], b[0], c[0], d[0], a[1], b[1], c[1], d[1], [a[2], b[2], c[2], d[2]], mat, col); }
    if (cap) for (const [R, P, s] of [[rings[0], pts[0], -1], [rings[n - 1], pts[n - 1], 1]]) for (let k = 0; k < sides; k++) s > 0 ? this.tri(P, R[k][0], R[k + 1][0], null, null, null, null, null, null, mat, col) : this.tri(P, R[k + 1][0], R[k][0], null, null, null, null, null, null, mat, col);
  }
  // surface of revolution about +Y at (cx,cz): profile = [[r,y],...]
  lathe(profile, seg, mat, cx = 0, cz = 0, col, smooth = true) {
    const nr = profile.map((q, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)], d = [b[1] - a[1], -(b[0] - a[0])], l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l]; });
    for (let i = 0; i < profile.length - 1; i++) for (let k = 0; k < seg; k++) {
      const P = (j, m) => { const a = m / seg * Math.PI * 2, r = profile[j][0]; return [cx + Math.cos(a) * r, profile[j][1], cz + Math.sin(a) * r]; }, N = (j, m) => { const a = m / seg * Math.PI * 2; return norm([Math.cos(a) * nr[j][0], nr[j][1], Math.sin(a) * nr[j][0]]); };
      const a = P(i, k + 1), b = P(i, k), c = P(i + 1, k), d = P(i + 1, k + 1);
      if (smooth) this.quadN(a, b, c, d, N(i, k + 1), N(i, k), N(i + 1, k), N(i + 1, k + 1), null, mat, col); else this.quad(a, b, c, d, mat, col);
    }
  }
  // append another mesh through a 3x4 matrix (row-major) with optional material remap / colour
  append(m, M = null, remap = null, col = null) {
    const P = this.p, A = this.a, n = m.nt; P.need(n * 9); A.need(n * 8); const s = m.p.a, q = m.a.a;
    if (!M) P.a.set(s.subarray(0, n * 9), P.n); else for (let i = 0, o = P.n; i < n * 9; i += 3, o += 3) { const x = s[i], y = s[i + 1], z = s[i + 2]; P.a[o] = M[0] * x + M[1] * y + M[2] * z + M[3]; P.a[o + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; P.a[o + 2] = M[8] * x + M[9] * y + M[10] * z + M[11]; }
    A.a.set(q.subarray(0, n * 8), A.n);
    for (let i = 0, o = A.n; i < n; i++, o += 8) { if (M) for (let k = 0; k < 3; k++) { const v = unpackN(q[i * 8 + k]), r = norm([M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[4] * v[0] + M[5] * v[1] + M[6] * v[2], M[8] * v[0] + M[9] * v[1] + M[10] * v[2]]); A.a[o + k] = packN(r[0], r[1], r[2]); } if (remap) A.a[o + 7] = typeof remap === 'function' ? remap(A.a[o + 7]) : remap; if (col !== null) A.a[o + 6] = col; }
    P.n += n * 9; A.n += n * 8; this.nt += n;
  }
  // -> { nt, nodes, geo, att, root } ready to be concatenated by Scene
  pack(maxLeaf = 4) {
    const n = this.nt, p = this.p.a, mn = new Float32Array(n * 3), mx = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = p[i * 9 + k], b = p[i * 9 + 3 + k], c = p[i * 9 + 6 + k]; mn[i * 3 + k] = Math.min(a, b, c); mx[i * 3 + k] = Math.max(a, b, c); }
    const { nodes, order, root } = buildBVH(mn, mx, n, maxLeaf), geo = new Float32Array(n * 12), gu = new Uint32Array(geo.buffer), att = new Uint32Array(n * 8), q = this.a.a;
    for (let i = 0; i < n; i++) {
      const s = order[i], o = s * 9, g = i * 12; geo[g] = p[o]; geo[g + 1] = p[o + 1]; geo[g + 2] = p[o + 2]; gu[g + 3] = q[s * 8 + 7];
      geo[g + 4] = p[o + 3] - p[o]; geo[g + 5] = p[o + 4] - p[o + 1]; geo[g + 6] = p[o + 5] - p[o + 2]; geo[g + 8] = p[o + 6] - p[o]; geo[g + 9] = p[o + 7] - p[o + 1]; geo[g + 10] = p[o + 8] - p[o + 2];
      att.set(q.subarray(s * 8, s * 8 + 8), i * 8);
    }
    return { nt: n, nodes: new Uint32Array(nodes), geo, att, root };
  }
}
export const unpackN = u => { let a = (u & 0xffff) / 65535 * 2 - 1, b = (u >>> 16) / 65535 * 2 - 1; const y = 1 - Math.abs(a) - Math.abs(b); if (y < 0) { const t = a; a = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1); b = (1 - Math.abs(t)) * (b >= 0 ? 1 : -1); } return norm([a, y, b]); };
// matrix helpers: row-major 3x4
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const xf = (x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => { const sx = Array.isArray(s) ? s[0] : s, sy = Array.isArray(s) ? s[1] : s, sz = Array.isArray(s) ? s[2] : s; const c = Math.cos(ry), q = Math.sin(ry), a = Math.cos(rx), b = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz); const R = [c * e + q * b * f, -c * f + q * b * e, q * a, a * f, a * e, -b, -q * e + c * b * f, q * f + c * b * e, c * a]; return [R[0] * sx, R[1] * sy, R[2] * sz, x, R[3] * sx, R[4] * sy, R[5] * sz, y, R[6] * sx, R[7] * sy, R[8] * sz, z]; };
export const mulM = (A, B) => { const r = new Array(12); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j] + (j === 3 ? A[i * 4 + 3] : 0); return r; };
export const inv = M => { const [a, b, c, x, d, e, f, y, g, h, i, z] = M, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C), R = [A * D, (c * h - b * i) * D, (b * f - c * e) * D, 0, B * D, (a * i - c * g) * D, (c * d - a * f) * D, 0, C * D, (b * g - a * h) * D, (a * e - b * d) * D, 0]; for (let k = 0; k < 3; k++) R[k * 4 + 3] = -(R[k * 4] * x + R[k * 4 + 1] * y + R[k * 4 + 2] * z); return R; };
export class Scene {
  constructor() { this.meshes = []; this.inst = []; this.nT = 0; this.nN = 0; }
  addMesh(pk) { pk.nodeBase = this.nN; pk.triBase = this.nT; this.nN += pk.nodes.length / 16; this.nT += pk.nt; this.meshes.push(pk); return this.meshes.length - 1; }
  add(id, M, tint = [1, 1, 1], seed = Math.random()) { this.inst.push({ id, M, tint, seed }); }
  finalize() {
    const I = this.inst, n = I.length, mn = new Float32Array(n * 3), mx = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const r = this.meshes[I[i].id].root, M = I[i].M; for (let k = 0; k < 3; k++) { let lo = M[k * 4 + 3], hi = lo; for (let j = 0; j < 3; j++) { const a = M[k * 4 + j] * r[j], b = M[k * 4 + j] * r[j + 3]; lo += Math.min(a, b); hi += Math.max(a, b); } mn[i * 3 + k] = lo; mx[i * 3 + k] = hi; } }
    const t = buildBVH(mn, mx, n, 1), tn = new Uint32Array(t.nodes), total = this.nN + tn.length / 16, nodes = new Uint32Array(total * 16), geo = new Float32Array(this.nT * 12), att = new Uint32Array(this.nT * 8);
    for (const m of this.meshes) { nodes.set(m.nodes, m.nodeBase * 16); for (let i = 0; i < m.nodes.length; i += 8) { const o = m.nodeBase * 16 + i + 3, r = nodes[o]; nodes[o] = (r & 0x80000000) ? (r + m.triBase) >>> 0 : r + m.nodeBase; } geo.set(m.geo, m.triBase * 12); att.set(m.att, m.triBase * 8); }
    const tb = this.nN; nodes.set(tn, tb * 16); for (let i = 0; i < tn.length; i += 8) { const o = tb * 16 + i + 3, r = nodes[o]; if (!(r & 0x80000000)) nodes[o] = r + tb; }
    const ib = new Float32Array(n * 20), iu = new Uint32Array(ib.buffer);
    for (let i = 0; i < n; i++) { const s = I[t.order[i]], R = inv(s.M); ib.set(R, i * 20); ib[i * 20 + 12] = s.tint[0]; ib[i * 20 + 13] = s.tint[1]; ib[i * 20 + 14] = s.tint[2]; ib[i * 20 + 15] = s.seed; iu[i * 20 + 16] = this.meshes[s.id].nodeBase; }
    return { nodes, geo, att, inst: ib, tlas: tb, nT: this.nT, nI: n, bounds: t.root };
  }
}
