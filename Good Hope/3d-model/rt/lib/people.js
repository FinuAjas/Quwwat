// Small background figures: signed-distance body parts blended smoothly, meshed with surface nets. Facing +x, feet at y=0.
import { Mesh, rgb8, norm } from './mesh.js';
import { M } from './mats.js';
const cap = (p, a, b, ra, rb) => { const x = p[0] - a[0], y = p[1] - a[1], z = p[2] - a[2], u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2], h = Math.max(0, Math.min(1, (x * u + y * v + z * w) / (u * u + v * v + w * w))); return Math.hypot(x - u * h, y - v * h, z - w * h) - (ra + (rb - ra) * h); };
const ell = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = Math.hypot(x, y, z), g = Math.hypot(x / r[0], y / r[1], z / r[2]); return g < 1e-9 ? -Math.min(...r) : k * (k - 1) / g; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
// elliptical column through rings [y, cx, cz, rx, rz]
const column = (p, R) => { const y = p[1]; let i = 0; const n = R.length; if (y <= R[0][0]) i = 0; else if (y >= R[n - 1][0]) i = n - 2; else while (y > R[i + 1][0]) i++; let t = (y - R[i][0]) / (R[i + 1][0] - R[i][0]); const c = Math.max(0, Math.min(1, t)), s = c * c * (3 - 2 * c), L = k => R[i][k] + (R[i + 1][k] - R[i][k]) * s, dx = p[0] - L(1), dz = p[2] - L(2), rx = L(3), rz = L(4), q = Math.hypot(dx / rx, dz / rz), d = (q - 1) * Math.min(rx, rz), e = Math.max(R[0][0] - y, y - R[n - 1][0]); return Math.max(d, e); };
function mesh(parts, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h), ny = Math.ceil((hi[1] - lo[1]) / h), nz = Math.ceil((hi[2] - lo[2]) / h), D = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)), id = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i, P = (i, j, k) => [lo[0] + i * h, lo[1] + j * h, lo[2] + k * h];
  const f = p => { let d = 9; for (const g of parts) d = Math.min(d, g.d(p)); return d; }, near = p => { let d = 9, b = parts[0]; for (const g of parts) { const e = g.d(p); if (e < d) { d = e; b = g; } } return b; };
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) D[id(i, j, k)] = f(P(i, j, k)); const V = new Map(), m = new Mesh();
  const vert = (i, j, k) => { const key = id(i, j, k); if (V.has(key)) return V.get(key); let s = [0, 0, 0], n = 0; for (let a = 0; a < 8; a++) for (const ax of [1, 2, 4]) { if (a & ax) continue; const b = a | ax, A = [i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2)], B = [i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2)], da = D[id(...A)], db = D[id(...B)]; if ((da < 0) === (db < 0)) continue; const t = da / (da - db), pa = P(...A), pb = P(...B); s = [s[0] + pa[0] + (pb[0] - pa[0]) * t, s[1] + pa[1] + (pb[1] - pa[1]) * t, s[2] + pa[2] + (pb[2] - pa[2]) * t]; n++; } const p = s.map(v => v / n), e = .006, N = norm([f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])]), r = { p, N }; V.set(key, r); return r; };
  const Q = (a, b, c, d, fl) => { const q = [(a.p[0] + c.p[0]) / 2, (a.p[1] + c.p[1]) / 2, (a.p[2] + c.p[2]) / 2], g = near(q), col = typeof g.c === 'function' ? g.c(q) : g.c; if (fl) m.quadN(a.p, d.p, c.p, b.p, a.N, d.N, c.N, b.N, null, g.m, col); else m.quadN(a.p, b.p, c.p, d.p, a.N, b.N, c.N, d.N, null, g.m, col); };
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) { const d0 = D[id(i, j, k)] < 0; if (d0 !== D[id(i + 1, j, k)] < 0) Q(vert(i, j - 1, k - 1), vert(i, j, k - 1), vert(i, j, k), vert(i, j - 1, k), !d0); if (d0 !== D[id(i, j + 1, k)] < 0) Q(vert(i - 1, j, k - 1), vert(i - 1, j, k), vert(i, j, k), vert(i, j, k - 1), !d0); if (d0 !== D[id(i, j, k + 1)] < 0) Q(vert(i - 1, j - 1, k), vert(i, j - 1, k), vert(i, j, k), vert(i - 1, j, k), !d0); }
  return m;
}
export function woman(o) {
  const st = o.stride ?? .17, C = o.cloth, C2 = o.blouse, sk = rgb8(.85, .85, .85), parts = [], add = (m, c, d) => parts.push({ m, c, d }), sw = o.swing ?? .22, saree = o.saree; const border = o.border;
  // head, hair, neck
  add(M.skin, sk, p => smin(ell(p, [.045, 1.500, 0], [.082, .108, .070]), cap(p, [.012, 1.34, 0], [.028, 1.44, 0], .046, .043), .03)); add(M.hair, rgb8(1, 1, 1), p => smin(ell(p, [.012, 1.522, 0], [.092, .102, .082]) + (p[0] > .055 && p[1] < 1.565 ? (p[0] - .055) * 1.4 : 0), o.braid ? cap(p, [-.075, 1.46, 0], [-.105, 1.02, .01], .030, .015) : ell(p, [-.098, 1.475, 0], [.050, .050, .055]), .03));
  // torso
  add(M.cloth, C2, p => smin(ell(p, [-.005, 1.235, 0], [.108, .185, .150]), ell(p, [.035, 1.22, 0], [.090, .085, .128]), .06));
  // arms: right swings forward, left back or holding a bag
  const arm = (s, sg) => { const a = [.0, 1.335, s * .150], e = [.05 * sg * sw * 4 - .02, 1.085, s * .205], w = [e[0] + .10 * sg * sw * 4 + .05, .875, s * .195]; add(M.cloth, C2, p => cap(p, a, [a[0] + (e[0] - a[0]) * (saree ? .55 : .95), a[1] + (e[1] - a[1]) * (saree ? .55 : .95), a[2] + (e[2] - a[2]) * (saree ? .55 : .95)], .050, .044)); add(M.skin, sk, p => smin(cap(p, a, e, .040, .034), smin(cap(p, e, w, .034, .025), ell(p, [w[0] + .02, w[1] - .055, w[2]], [.030, .055, .020]), .02), .02)); return w; };
  const wr = arm(1, 1), wl = arm(-1, -1);
  if (saree) {
    const ple = (p, a) => .007 * Math.sin(Math.atan2(p[2], p[0]) * 17 + p[1] * 3) * Math.max(0, 1 - p[1]) * a;
    add(M.cloth, p => (p[1] < .115 && border) ? border : C, p => column(p, [[.035, .015, 0, .235, .150], [.20, .012, 0, .205, .142], [.50, .010, 0, .165, .145], [.82, -.012, 0, .138, .168], [.96, .0, 0, .118, .148], [1.06, .0, 0, .108, .135]]) + ple(p, 1.6));
    add(M.cloth, p => (border && Math.abs(p[2] + .10) > .062) ? border : C, p => { const k = cap(p, [.10, 1.02, .10], [.085, 1.30, -.08], .040, .040), b = cap(p, [.0, 1.385, -.12], [-.125, 1.20, -.13], .036, .036), q = column(p, [[.62, -.165, -.12, .020, .080], [.95, -.155, -.12, .020, .085], [1.24, -.120, -.12, .022, .085]]) + .006 * Math.sin(p[2] * 95); return smin(smin(k, b, .05), q, .05); });
  } else {
    add(M.cloth, p => (border && p[1] < .60) ? border : C, p => column(p, [[.545, .0, 0, .185, .175], [.75, -.005, 0, .150, .172], [.92, -.005, 0, .124, .155], [1.05, .0, 0, .110, .138], [1.20, .0, 0, .108, .140]]) + .005 * Math.sin(Math.atan2(p[2], p[0]) * 13));
    for (const [s, k] of [[1, 1], [-1, -1]]) add(M.cloth, o.legs || C2, p => smin(cap(p, [0, .80, s * .07], [k * st * .55 + .02, .47, s * .07], .075, .058), cap(p, [k * st * .55 + .02, .47, s * .07], [k * st * 1.05 - (k < 0 ? .10 : 0), .10, s * .065], .055, .040), .03));
    add(M.cloth, border || C2, p => { const b = cap(p, [.075, 1.30, .02], [-.01, 1.375, -.12], .026, .026), q = column(p, [[.70, -.140, -.10, .014, .075], [1.10, -.125, -.11, .015, .075], [1.34, -.045, -.12, .035, .045]]) + .006 * Math.sin(p[2] * 80); return smin(b, q, .05); });
  }
  for (const [s, k] of [[1, 1], [-1, -1]]) { const x = k * st * 1.05 - (k < 0 ? .10 : 0) + .045; add(M.skin, sk, p => ell(p, [x - .01, .048, s * .065], [.088, .032, .034])); add(M.plastic, rgb8(1, 1, 1), p => ell(p, [x - .01, .014, s * .065], [.098, .014, .038])); }
  if (o.bag) { add(M.cloth, o.bag, p => { const q = [Math.abs(p[0] - wr[0] - .02) - .135, Math.abs(p[1] - .56) - .125, Math.abs(p[2] - wr[2] - .02) - .035]; return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(...q), 0) - .02; }); add(M.plastic, rgb8(1, 1, 1), p => Math.min(cap(p, [wr[0] - .07, .69, wr[2] + .02], [wr[0] + .02, .82, wr[2]], .007, .007), cap(p, [wr[0] + .11, .69, wr[2] + .02], [wr[0] + .02, .82, wr[2]], .007, .007))); }
  return mesh(parts, [-.42, -.012, -.32], [.46, 1.65, .32], .011);
}
