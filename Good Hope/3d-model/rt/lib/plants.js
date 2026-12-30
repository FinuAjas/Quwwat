// Procedural vegetation with real leaf geometry. Every function returns a Mesh standing on y=0.
import { Mesh, rng, rgb8, add, sub, mul, norm, cross, dot, len, mix, packN, packUV } from './mesh.js';
import { M } from './mats.js';
const TAU = Math.PI * 2, GA = 2.399963;
const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
const perp = d => norm(cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
const sph = R => { const y = 2 * R() - 1, a = TAU * R(), s = Math.sqrt(1 - y * y); return [s * Math.cos(a), y, s * Math.sin(a)]; };
const jit = (R, k) => [(R() - .5) * k, (R() - .5) * k, (R() - .5) * k];
const UV = [[.5, 0], [0, .4], [1, .4], [.5, 1], [0, .7], [1, .7]];
// leaf folded along its midrib. n=2: two triangles, n=4: four triangles
function leaf(m, p, d, u, L, w, mat, col, n = 2, fold = .22, droop = .12) {
  const s = norm(cross(d, u)), N = cross(s, d), h = w / 2, f = fold * w, q = (a, b, c) => [p[0] + d[0] * a + s[0] * b + N[0] * c, p[1] + d[1] * a + s[1] * b + N[1] * c, p[2] + d[2] * a + s[2] * b + N[2] * c];
  const T = q(L, 0, -droop * L);
  if (n === 2) { m.tri(p, q(L * .42, h, f), T, null, null, null, UV[0], UV[2], UV[3], mat, col); m.tri(p, T, q(L * .42, -h, f), null, null, null, UV[0], UV[3], UV[1], mat, col); return; }
  const a = q(L * .30, h, f), b = q(L * .30, -h, f), c = q(L * .68, h * .74, f * .7 - droop * L * .35), e = q(L * .68, -h * .74, f * .7 - droop * L * .35);
  m.tri(p, a, c, null, null, null, UV[0], UV[2], UV[5], mat, col); m.tri(p, c, T, null, null, null, UV[0], UV[5], UV[3], mat, col); m.tri(p, T, e, null, null, null, UV[0], UV[3], UV[4], mat, col); m.tri(p, e, b, null, null, null, UV[0], UV[4], UV[1], mat, col);
}
const ribbon = (m, a, b, w, mat, col) => { const d = norm(sub(b, a)), s = mul(perp(d), w / 2); m.quad(sub(a, s), add(a, s), add(b, mul(s, .5)), sub(b, mul(s, .5)), mat, col); };
// ---------------------------------------------------------------- broadleaf tree by space colonisation
export function skeleton(o, R) {
  const D = o.step || .24, H = o.h, B = o.base, rx = o.r, cy = B + (H - B) * (o.cy ?? .5), ry = (H - B) / 2, P = [];
  const blobs = []; for (let i = 0; i < o.blobs; i++) { const y = 1 - 1.55 * (i + .5) / o.blobs, a = i * GA + R() * .9, s = Math.sqrt(1 - y * y), k = .52 + .42 * R(); const lean = o.umbrella ? .25 : 0; blobs.push({ c: [Math.cos(a) * s * rx * k, cy + (y * (1 - lean) + lean) * ry * (k + .1), Math.sin(a) * s * rx * k], r: rx * (o.blobR || .34) * (.65 + .6 * R()) }); }
  for (let i = 0; i < o.points; i++) { const b = blobs[Math.floor(R() * blobs.length)]; let d = sph(R); if (d[1] < -.25) d[1] *= -.6; const out = norm(sub(b.c, [0, cy - ry * .4, 0])); d = norm(add(d, mul(out, .55))); const k = b.r * (.45 + .55 * Math.cbrt(R())), q = o.flat || .8; P.push([b.c[0] + d[0] * k, b.c[1] + d[1] * k * q, b.c[2] + d[2] * k]); }
  // nodes
  const X = [], par = []; let p = [0, 0, 0], d = norm([(R() - .5) * .12 + (o.lean || 0), 1, (R() - .5) * .12]); X.push(p); par.push(-1); while (p[1] < B * .92) { d = norm(add(d, [(R() - .5) * .16, .10, (R() - .5) * .16])); p = add(p, mul(d, D)); X.push(p); par.push(X.length - 2); }
  const n = P.length, near = new Int32Array(n).fill(-1), nd = new Float32Array(n).fill(1e9), alive = new Uint8Array(n).fill(1), CH = [], dead = new Set(), di = (o.infl || 14) * D, dk = (o.kill || 1.9) * D; let from = 0;
  for (let it = 0; it < 260; it++) {
    for (let i = 0; i < n; i++) if (alive[i]) { const q = P[i]; for (let j = from; j < X.length; j++) { const e = X[j], a = q[0] - e[0], b = q[1] - e[1], c = q[2] - e[2], r = a * a + b * b + c * c; if (r < nd[i]) { nd[i] = r; near[i] = j; } } if (nd[i] < dk * dk) alive[i] = 0; }
    from = X.length; const acc = new Map(); const lim = it < 4 ? 1e9 : di * di; for (let i = 0; i < n; i++) if (alive[i] && nd[i] < lim) { const e = X[near[i]], v = norm(sub(P[i], e)), a = acc.get(near[i]); if (a) { a[0] += v[0]; a[1] += v[1]; a[2] += v[2]; } else acc.set(near[i], v.slice()); }
    if (!acc.size) break; let grew = 0; for (const [j, v] of acc) { const g = par[j] >= 0 ? norm(sub(X[j], X[par[j]])) : [0, 1, 0]; const w = norm(add(add(norm(v), mul(g, .45)), add(jit(R, .30), [0, o.trop || .04, 0]))), ch = CH[j] || (CH[j] = []); if (ch.length > 2 || ch.some(c => dot(c, w) > .86)) { dead.add(j); continue; } ch.push(w); X.push(add(X[j], mul(w, D))); par.push(j); grew++; } if (dead.size) for (let i = 0; i < n; i++) if (alive[i] && dead.has(near[i])) alive[i] = 0; if (!grew || X.length > 26000) break;
  }
  const N = X.length, kids = Array.from({ length: N }, () => []), rad = new Float32Array(N), tip = o.tip || .0055, ex = o.exp || 2.25; for (let i = 1; i < N; i++) kids[par[i]].push(i);
  for (let i = N - 1; i >= 0; i--) rad[i] = kids[i].length ? Math.pow(kids[i].reduce((s, k) => s + Math.pow(rad[k], ex), 0), 1 / ex) : tip;
  const sc = Math.min(1.9, Math.max(.5, (o.trunk || .28) / rad[0])); for (let i = 0; i < N; i++) rad[i] = tip + (rad[i] - tip) * sc;
  for (let k = 0; k < 2; k++) { const Y = X.map(v => v.slice()); for (let i = 1; i < N; i++) if (kids[i].length) { const a = X[par[i]], b = kids[i].reduce((s, c) => rad[c] > rad[s] ? c : s, kids[i][0]); Y[i] = mix(X[i], mul(add(a, X[b]), .5), .5); } for (let i = 1; i < N; i++) X[i] = Y[i]; }
  return { X, par, kids, rad, N };
}
function limbs(m, s, mat, col, minR = 0, flare = .5) {
  const st = [0]; while (st.length) { let i = st.pop(); const pts = [], r = []; if (s.par[i] >= 0) { pts.push(s.X[s.par[i]]); r.push(Math.min(s.rad[s.par[i]] * .9, s.rad[i] * 1.25)); }
    for (; ;) { pts.push(s.X[i]); const f = 1 + flare * Math.exp(-s.X[i][1] / .35) * (s.par[i] < 0 || s.rad[i] > .1 ? 1 : 0); r.push(s.rad[i] * f); const k = s.kids[i]; if (!k.length) break; let b = k[0]; for (const c of k) if (s.rad[c] > s.rad[b]) b = c; for (const c of k) if (c !== b) st.push(c); i = b; }
    if (r[0] < minR || pts.length < 2) continue; m.tube(pts, r, r[0] > .12 ? 12 : r[0] > .04 ? 7 : r[0] > .015 ? 4 : 3, mat, false, col); }
}
export function broadleaf(o) {
  const R = rng(o.seed), m = new Mesh(), s = skeleton(o, R); limbs(m, s, M.bark, rgb8(...(o.bark || [1, 1, 1]))); const cy = o.base + (o.h - o.base) * .35;
  for (let i = 1; i < s.N; i++) {
    if (s.rad[i] > (o.leafR || .0105) || s.X[i][1] < o.base * .8) continue; const p = s.X[i], bd = norm(sub(p, s.X[s.par[i]])), out = norm(sub(p, [0, cy, 0])), nt = s.kids[i].length ? (R() < (o.side ?? .75) ? 1 : 0) : o.twigs || 3, sh = .80 + .2 * R();
    for (let t = 0; t < nt; t++) {
      let d = norm(add(add(mul(bd, .6), mul(out, .45)), add(jit(R, 1.5), [0, .12, 0]))); const L = (o.twigL || .38) * (.6 + .7 * R()), nl = Math.round((o.leaves || 7) * (.7 + .6 * R())), e = add(p, add(mul(d, L), [0, -.12 * L, 0])); ribbon(m, p, e, .007, M.stem, rgb8(.6, .6, .6)); const ax = perp(d), yb = R() < (o.young || .06);
      for (let k = 0; k < nl; k++) {
        const q = nl > 1 ? .30 + .70 * k / (nl - 1) : 1, c = mix(p, e, q), rd = rot(ax, d, k * GA + t), ld = norm(add(add(mul(d, .25 + .55 * q), mul(rd, .85)), [0, -(o.droop ?? .25) * (.5 + R()), 0])), up = norm(add([0, .9, 0], add(mul(out, .55), jit(R, .9))));
        const g = sh * (.70 + .30 * R()), hu = (R() - .5) * .16, col = yb ? rgb8(1, .92 * g, .55 * g) : rgb8(g * (.80 + hu + (o.warm || 0)), g, g * (.78 - hu)); const l = o.leafL * (.65 + .55 * R()); leaf(m, c, ld, up, l, l * (o.leafW || .34), M.leaf, col, o.lt || 2, .2, .14 + .14 * R());
      }
    }
  }
  return m;
}
// feathery compound leaves + flower clusters (gulmohar / rain-tree look)
function pinnate(m, p, d, up, L, pairs, w, col, R, droop) {
  const s0 = norm(cross(d, up)); let q = p, dir = d; const n = 3, seg = L / n; let k = 0; for (let i = 0; i < n; i++) { const nx = norm(add(dir, [0, -droop / n * (1 + i), 0])), e = add(q, mul(nx, seg)); ribbon(m, q, e, .008, M.stem, rgb8(.7, .8, .5)); const per = Math.round(pairs / n), N = norm(cross(s0, nx)); for (let j = 0; j < per; j++, k++) { const t = (k + .5) / pairs, c = mix(q, e, (j + .5) / per), pl = L * .40 * Math.sin(Math.PI * (.14 + .80 * t)); for (const sg of [-1, 1]) { const pd = norm(add(add(mul(s0, sg), mul(nx, .32)), mul(N, .10 + (R() - .5) * .35))); leaf(m, c, pd, N, pl, w, M.leaf, col, 2, .05, .16); } } q = e; dir = nx; }
}
export function feather(o) {
  const R = rng(o.seed), m = new Mesh(), s = skeleton(o, R); limbs(m, s, M.bark, rgb8(...(o.bark || [1, 1, 1]))); const cy = o.base + (o.h - o.base) * .25;
  for (let i = 1; i < s.N; i++) {
    if (s.rad[i] > (o.leafR || .0115) || s.X[i][1] < o.base * .8) continue; const p = s.X[i], bd = norm(sub(p, s.X[s.par[i]])), out = norm(sub(p, [0, cy, 0])), nt = s.kids[i].length ? (R() < (o.side ?? .7) ? 1 : 0) : o.twigs || 4, g0 = .78 + .22 * R();
    const fl = o.flowers && out[1] > .10 && !s.kids[i].length && R() < o.flowers * (.35 + .9 * out[1]);
    for (let t = 0; t < (fl ? Math.ceil(nt * .5) : nt); t++) { const d = norm(add(add(mul(bd, .5), mul(out, .55)), add(jit(R, 1.5), [0, .10, 0]))), g = g0 * (.75 + .25 * R()); pinnate(m, p, d, norm(add([0, 1, 0], jit(R, .5))), o.leafL * (.7 + .5 * R()), o.pairs || 9, o.pw || .028, rgb8(g * .92, g, g * .7), R, .5 + R() * .5); }
    if (fl) for (let f = 0; f < 7 + R() * 7; f++) { const c = add(p, add(mul(sph(R), .16 + .10 * R()), [0, .10, 0])), fd = norm(add(out, jit(R, 1.4))), ax = perp(fd), v = .75 + .25 * R(), fc = o.fcol(R, v); for (let k = 0; k < 5; k++) { const rd = rot(ax, fd, k * TAU / 5 + f); leaf(m, c, norm(add(rd, mul(fd, .45))), fd, .052 + .02 * R(), .036, M.petal, fc, 2, .1, .25); } }
  }
  return m;
}
// ---------------------------------------------------------------- palms
function frond(m, base, az, el, L, o, R, age) {
  const n = 11, dry = age > (o.dryAt ?? 1.1), mat = dry ? M.dry : M.palmleaf; let d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], p = base; const S0 = norm(cross(d, [0, 1, 0])), roll = (R() - .5) * .7, pts = [p], rad = [o.rr || .030], dirs = [d]; const bend = (o.bend || 1.15) * (.65 + .5 * R()) * (.55 + .8 * age);
  for (let i = 1; i <= n; i++) { const t = i / n, k = bend * (.35 + 1.3 * t) / n; d = norm(add(d, [o.wind ? o.wind * k * .35 : 0, -k * Math.max(.25, Math.hypot(d[0], d[2])), 0])); p = add(p, mul(d, L / n)); pts.push(p); dirs.push(d); rad.push((o.rr || .030) * (1 - .88 * t)); }
  m.tube(pts, rad, 4, dry ? M.dry : M.stem, false, dry ? rgb8(.8, .8, .8) : rgb8(.8, 1, .55)); const N = o.pairs || 78, g0 = .72 + .28 * R(), yel = age > .8 ? .12 * R() : 0;
  for (let j = 0; j < N; j++) {
    const t = (o.t0 ?? .14) + (1 - (o.t0 ?? .14)) * (j + .5) / N, f = t * n, i = Math.min(n - 1, Math.floor(f)), c = mix(pts[i], pts[i + 1], f - i), T = norm(mix(dirs[i], dirs[Math.min(n, i + 1)], f - i)); let Sd = norm(sub(S0, mul(T, dot(S0, T)))), Nn = norm(cross(Sd, T)); if (Nn[1] < 0) Nn = mul(Nn, -1); const ro = roll * t; Sd = rot(Sd, T, ro); Nn = rot(Nn, T, ro);
    const pr = t < .32 ? .52 + 1.5 * t : 1 - Math.pow((t - .32) / .68, 2.1) * .74, ll = (o.lf || .95) * pr * (.88 + .24 * R()), a = 1.18 - .72 * t;
    for (const sg of [-1, 1]) {
      if (R() < (dry ? .35 : .03)) continue; const dr = (o.droop ?? .75) * (.65 + .7 * R()) * (.7 + .6 * age); const e0 = norm(add(add(mul(T, Math.cos(a)), mul(Sd, sg * Math.sin(a))), add(mul(Nn, (o.vee ?? .28)), jit(R, .16)))), e1 = norm(add(e0, [0, -dr * .55, 0])), e2 = norm(add(e1, [0, -dr, 0]));
      const p1 = add(c, mul(e0, ll * .38)), p2 = add(p1, mul(e1, ll * .34)), p3 = add(p2, mul(e2, ll * .28)), W = norm(add(sub(T, mul(e0, dot(T, e0))), mul(Nn, sg * -.35 + (R() - .5) * .5))), w = (o.lw || .046) / 2, g = g0 * (.80 + .20 * R()), col = dry ? rgb8(.7 + .3 * R(), .7 + .25 * R(), .7) : rgb8(g * (.86 + yel + (1 - age) * .10), g, g * (.72 - yel));
      const q = (P, k) => [sub(P, mul(W, w * k)), add(P, mul(W, w * k))], A = q(c, .5), B = q(p1, 1), C = q(p2, .8); m.quad(A[0], A[1], B[1], B[0], mat, col, [[0, 0], [1, 0], [1, .38], [0, .38]]); m.quad(B[0], B[1], C[1], C[0], mat, col, [[0, .38], [1, .38], [1, .72], [0, .72]]); m.tri(C[0], C[1], p3, null, null, null, [0, .72], [1, .72], [.5, 1], mat, col);
    }
  }
}
export function coconut(o) {
  const R = rng(o.seed), m = new Mesh(), H = o.h, n = 26, pts = [], rad = [], la = R() * TAU, lean = o.lean ?? .10, cv = (R() - .3) * .5; for (let i = 0; i <= n; i++) { const t = i / n, k = H * lean * (t + cv * Math.sin(t * Math.PI) * .6 - .45 * t * t); pts.push([Math.cos(la) * k + .05 * Math.sin(t * 7 + o.seed), t * H, Math.sin(la) * k]); rad.push((.135 + .035 * (1 - t) + .16 * Math.exp(-t * H / .45)) * (o.fat || 1)); }
  m.tube(pts, rad, 14, M.palmtrunk); const top = pts[n]; m.tube([add(top, [0, -.35, 0]), add(top, [0, .15, 0]), add(top, [0, .55, 0])], [.15, .22, .06], 10, M.stem, false, rgb8(.9, 1, .6));
  const F = o.fronds || 30; for (let i = 0; i < F; i++) { const age = i / (F - 1), el = (o.up ?? 1.36) - 2.1 * Math.pow(age, .80) + (R() - .5) * .30, az = i * GA + (R() - .5) * .55; frond(m, add(top, [Math.cos(az) * .10, .42 - .5 * age, Math.sin(az) * .10]), az, el, (o.fl || 4.6) * (.72 + .28 * Math.min(1, age * 4)) * (.9 + .2 * R()), o, R, age); }
  for (let i = 0; i < (o.dead ?? 2); i++) { const az = R() * TAU; frond(m, add(top, [Math.cos(az) * .14, -.15, Math.sin(az) * .14]), az, -.75 - .4 * R(), 3.4 + R(), { ...o, bend: .8, dryAt: -1, droop: 1.4 }, R, 1); }
  const nc = o.nuts ?? 16; for (let i = 0; i < nc; i++) { const az = Math.floor(i / 5) * 2.1 + R() * .8, r = .26 + .16 * R(), c = [top[0] + Math.cos(az) * r, top[1] - .12 - .38 * R(), top[2] + Math.sin(az) * r], s = .10 + .025 * R(), k = new Mesh(), pr = []; for (let j = 0; j <= 7; j++) { const a = j / 7 * Math.PI; pr.push([Math.sin(a) * s + 1e-4, -Math.cos(a) * s * 1.22]); } const y = R(); k.lathe(pr, 10, M.nut, 0, 0, y < .6 ? rgb8(.30, .46, .10) : rgb8(.72, .52, .12)); m.append(k, [1, 0, 0, c[0], 0, 1, 0, c[1], 0, 0, 1, c[2]]); }
  return m;
}
export function areca(o) { // clump of slender ornamental palms
  const R = rng(o.seed), m = new Mesh(), k = o.stems || 7; for (let i = 0; i < k; i++) { const a = i * GA, r = o.spread * Math.sqrt((i + .3) / k), h = o.h * (.45 + .55 * R()), l = .10 + .16 * R(), b = [Math.cos(a) * r, 0, Math.sin(a) * r], pts = [], rad = []; for (let j = 0; j <= 7; j++) { const t = j / 7; pts.push([b[0] * (1 + l * t * t * 1.6), t * h, b[2] * (1 + l * t * t * 1.6)]); rad.push((o.sr || .028) * (1.15 - .3 * t)); } m.tube(pts, rad, 8, M.stem, false, rgb8(.85, 1, .45), 3); const top = pts[7]; m.tube([top, add(top, [0, o.fl * .22, 0])], [(o.sr || .028) * 1.2, (o.sr || .028) * .6], 7, M.stem, false, rgb8(.7, 1, .4)); const F = o.fronds || 8; for (let f = 0; f < F; f++) { const age = f / (F - 1), az = f * GA + i; frond(m, add(top, [0, o.fl * .20 * (1 - age * .6), 0]), az, 1.30 - 1.05 * age + (R() - .5) * .2, o.fl * (.8 + .35 * R()), { rr: .010, pairs: o.pairs || 30, lf: o.fl * .30, lw: o.lw || .028, bend: 1.35, droop: .35, vee: .55, t0: .20 }, R, age * .7); } }
  return m;
}
// ---------------------------------------------------------------- shrubs, hedges, pot plants
export function shrub(o) {
  const R = rng(o.seed), m = new Mesh(), lump = []; for (let i = 0; i < 14; i++) lump.push({ d: sph(R), a: .14 + .26 * R() }); const rad = d => { let k = 1; for (const l of lump) k += l.a * Math.pow(Math.max(0, dot(l.d, d)), 6); return k - .16; };
  const surf = () => { if (o.box) { const [w, h, dp] = o.box, a = R() * (w * h * 2 + dp * h * 2 + w * dp); let p, n; if (a < w * dp) { p = [(R() - .5) * w, h, (R() - .5) * dp]; n = [0, 1, 0]; } else if (a < w * dp + w * h * 2) { const s = R() < .5 ? 1 : -1; p = [(R() - .5) * w, R() * h, s * dp / 2]; n = [0, .15, s]; } else { const s = R() < .5 ? 1 : -1; p = [s * w / 2, R() * h, (R() - .5) * dp]; n = [s, .15, 0]; } const k = .05 * Math.sin(p[0] * 5.1 + o.seed) + .04 * Math.sin(p[2] * 7 + p[1] * 6); return [add(p, mul(n, k - .10 * R() * R())), norm(n)]; } let d = sph(R); if (d[1] < -.2 && R() < .45) d[1] = -d[1]; const k = rad(d) * (.60 + .40 * Math.cbrt(R())) * (R() < .07 ? 1.08 + .22 * R() : 1), low = d[1] < 0 ? 1 + .25 * d[1] : 1; return [[d[0] * o.r * k * low, Math.max(.03, o.h * .46 + d[1] * o.h * (d[1] < 0 ? .46 : .54) * k), d[2] * o.r * k * low], d]; };
  const ns = o.box ? 0 : 9; for (let i = 0; i < ns; i++) { const [p] = surf(); m.tube([[p[0] * .08, 0, p[2] * .08], [p[0] * .45, p[1] * .55, p[2] * .45], p], [.014, .010, .004], 4, M.bark, false, rgb8(.8, .75, .7)); }
  for (let i = 0; i < o.n; i++) {
    const [p, nn] = surf(), d = norm(add(add(nn, [0, .35, 0]), jit(R, .9))), ax = perp(d), sh = .72 + .28 * R(), k0 = R() * TAU, nl = o.ros || 6, tipc = R() < (o.tipP || 0);
    for (let k = 0; k < nl; k++) { const rd = rot(ax, d, k0 + k * GA), ld = norm(add(add(mul(rd, .85), mul(d, .65 - .5 * k / nl)), [0, -.10, 0])), L = o.leafL * (.65 + .6 * R()), g = sh * (.72 + .28 * R()); const c = o.lcol ? o.lcol(R, g, tipc) : tipc ? rgb8(1, .85 * g, .45 * g) : rgb8(g * (.82 + .16 * R()), g, g * .75); leaf(m, sub(p, mul(d, .02 * k)), ld, d, L, L * (o.leafW || .42), M.leaf, c, o.lt || 2, .2, .15); }
    if (o.flowers && R() < o.flowers && nn[1] > -.1) { const c = add(p, mul(d, .03 + .02 * R())), fc = o.fcol(R); if (o.ball) for (let k = 0; k < 16; k++) { const v = norm(add(sph(R), mul(d, .9))), a = perp(v), q = add(c, mul(v, o.ball * (.8 + .3 * R()))); for (let j = 0; j < 4; j++) leaf(m, q, norm(add(rot(a, v, j * TAU / 4 + k), mul(v, .25))), v, .016, .010, M.petal, fc, 2, .05, .1); } else for (let k = 0; k < (o.fn || 5); k++) { const v = norm(add(rot(ax, d, k * TAU / (o.fn || 5)), mul(d, .5))); leaf(m, c, v, d, o.fs || .045, (o.fs || .045) * .72, M.petal, fc, 2, .1, .2); } }
  }
  return m;
}
export function arch(o) { // arching strap leaves: fountain grass, spider lily, dracaena rosettes
  const R = rng(o.seed), m = new Mesh(); for (let i = 0; i < o.n; i++) { const a = i * GA + R(), t0 = Math.sqrt(R()), el = 1.45 - (o.open ?? 1.0) * t0, L = o.L * (.6 + .55 * R()), b = [Math.cos(a) * o.r0 * t0, o.y0 || 0, Math.sin(a) * o.r0 * t0]; let d = [Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)], p = b; const n = o.seg || 5, w = o.w * (.8 + .4 * R()), S = norm(cross(d, [0, 1, 0])), g = .65 + .35 * R(), c = o.lcol ? o.lcol(R, g) : rgb8(g * .9, g, g * .55); let A = [sub(p, mul(S, w * .3)), add(p, mul(S, w * .3))]; for (let k = 1; k <= n; k++) { const t = k / n; d = norm(add(d, [0, -(o.bend || 1.9) * (.3 + t) / n, 0])); p = add(p, mul(d, L / n)); if (p[1] < .02) p[1] = .02; const ww = w * .5 * (t < .5 ? .75 + .5 * t : 1 - (t - .5) * 1.5), B = [sub(p, mul(S, ww)), add(p, mul(S, ww))]; if (k === n) m.tri(A[0], A[1], p, null, null, null, [0, .8], [1, .8], [.5, 1], o.mat ?? M.grass, c); else m.quad(A[0], A[1], B[1], B[0], o.mat ?? M.grass, c); A = B; } }
  return m;
}
// ---------------------------------------------------------------- grass patch (size x size metres, tileable by random rotation)
export function grass(o) {
  const R = rng(o.seed), m = new Mesh(), S = o.size, cl = []; for (let i = 0; i < (o.clumps || 0); i++) cl.push([(R() - .5) * S, (R() - .5) * S, .05 + .09 * R(), .6 + .9 * R()]);
  for (let i = 0; i < o.n; i++) {
    let x, z, hk = 1; if (cl.length && R() < .72) { const c = cl[Math.floor(R() * cl.length)], a = R() * TAU, r = c[2] * Math.sqrt(-Math.log(1 - R() * .98)); x = c[0] + Math.cos(a) * r; z = c[1] + Math.sin(a) * r; hk = c[3]; if (Math.abs(x) > S / 2) x -= Math.sign(x) * S; if (Math.abs(z) > S / 2) z -= Math.sign(z) * S; } else { x = (R() - .5) * S; z = (R() - .5) * S; }
    const h = o.h * hk * (.45 + .75 * R()), a = R() * TAU, b = (o.bend || .55) * (.3 + R()), w = o.w * (.7 + .6 * R()), sx = -Math.sin(a) * w / 2, sz = Math.cos(a) * w / 2, dx = Math.cos(a) * h * b, dz = Math.sin(a) * h * b, g = .55 + .45 * R(), dry = R() < (o.dry || .08), c = dry ? rgb8(1, .82, .85) : rgb8(g * (.72 + .22 * R()), g, g * .62), p0 = [x, -.01, z], mat = M.grass, tw = (R() - .5) * .5;
    const nn = norm([-dx * .4 + (R() - .5) * .3, 1, -dz * .4 + (R() - .5) * .3]); // soft up-facing normals keep the lawn from sparkling
    const A = [x - sx, -.01, z - sz], B = [x + sx, -.01, z + sz], y1 = h * .55, C = [x + dx * .3 + sx * .85, y1, z + dz * .3 + sz * .85], D = [x + dx * .3 - sx * .85, y1, z + dz * .3 - sz * .85], T = [x + dx, h * (1 - b * .25), z + dz];
    m.quadN(A, B, C, D, nn, nn, nn, nn, null, mat, c); m.tri(D, C, T, nn, nn, nn, [0, .5], [1, .5], [.5, 1], mat, c);
  }
  for (let i = 0; i < (o.weeds || 0); i++) { const x = (R() - .5) * S, z = (R() - .5) * S, k = 5 + Math.floor(R() * 5), g = .6 + .4 * R(); for (let j = 0; j < k; j++) { const a = j * GA + R(), d = norm([Math.cos(a), .35 + .5 * R(), Math.sin(a)]); leaf(m, [x, .02 + .05 * R(), z], d, [0, 1, 0], (o.wl || .07) * (.7 + .6 * R()), (o.wl || .07) * .45, M.leaf, rgb8(g * .9, g, g * .7), 2, .15, .2); } if (R() < (o.wf || 0)) for (let j = 0; j < 5; j++) { const a = j * TAU / 5; leaf(m, [x, .13, z], norm([Math.cos(a), .4, Math.sin(a)]), [0, 1, 0], .012, .010, M.petal, o.wfc ? o.wfc(R) : rgb8(1, .95, .3), 2, 0, 0); } }
  return m;
}
export function litter(o) { const R = rng(o.seed), m = new Mesh(); for (let i = 0; i < o.n; i++) { const x = (R() - .5) * o.size, z = (R() - .5) * o.size, a = R() * TAU, L = .05 + .07 * R(), c = R() < .3 ? rgb8(1, .75, .4) : R() < .6 ? rgb8(.75, .55, .42) : rgb8(.5, .45, .4); leaf(m, [x, .006 + .012 * R(), z], norm([Math.cos(a), .10 * R(), Math.sin(a)]), norm([(R() - .5) * .5, 1, (R() - .5) * .5]), L, L * .45, M.dry, c, 2, .25, -.05); } return m; }

export function banana(o) { // clump with large torn leaves
  const R = rng(o.seed), m = new Mesh(); for (let s = 0; s < (o.stems || 3); s++) {
    const a0 = s * 2.2 + R(), r0 = s ? .35 + .25 * R() : 0, h = o.h * (s ? .5 + .4 * R() : 1), b = [Math.cos(a0) * r0, 0, Math.sin(a0) * r0], lx = (R() - .5) * .2; m.tube([b, [b[0] + lx * .4, h * .5, b[2]], [b[0] + lx, h, b[2]]], [.13, .10, .065], 9, M.stem, false, rgb8(1, 1, .55)); const F = 8 + Math.floor(R() * 3), top = [b[0] + lx, h, b[2]];
    for (let f = 0; f < F; f++) { const age = f / (F - 1), az = f * GA + s, el = 1.38 - 1.15 * age + (R() - .5) * .2, L = o.L * (.75 + .4 * R()), n = 22; let d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], p = add(top, [0, -.25 * age, 0]); const S = norm(cross(d, [0, 1, 0])), pts = [p], dir = [d], dry = false; for (let i = 1; i <= n; i++) { d = norm(add(d, [0, -(1.0 + .8 * age) * (.25 + 1.2 * i / n) / n, 0])); p = add(p, mul(d, L / n)); pts.push(p); dir.push(d); } m.tube(pts, pts.map((_, i) => .020 * (1 - .85 * i / n)), 5, M.stem, false, rgb8(1, 1, .5));
      const g = .75 + .25 * R(), mt = dry ? M.dry : M.leaf; for (const sg of [-1, 1]) { let i = 3; while (i < n) { const run = Math.min(n - i, 1 + Math.floor(R() * R() * 6)), phi = .10 + .45 * R() + .5 * age * R(), c = dry ? rgb8(.9, .8, .7) : rgb8(g * (.95 + .05 * R()), g, g * .55); for (let k = 0; k < run; k++, i++) { const w = t => .30 * (o.wd || 1) * Math.pow(Math.max(0, Math.sin(Math.PI * (.05 + .93 * t))), .55), t0 = (i - 3) / (n - 3), t1 = (i - 2) / (n - 3), N0 = norm(cross(S, dir[i])), sd = add(mul(S, sg * Math.cos(phi)), mul(N0[1] > 0 ? N0 : mul(N0, -1), -Math.sin(phi) * .9)), e0 = add(add(pts[i], mul(sd, w(t0))), mul(dir[i], .05 + (k === 0 ? .02 : 0))), e1 = add(add(pts[i + 1], mul(sd, w(t1))), mul(dir[i], .05 - (k === run - 1 ? .025 : 0))); m.quad(pts[i], pts[i + 1], e1, e0, mt, c, [[.5, t0], [.5, t1], [1, t1], [1, t0]]); } } } }
  } return m;
}
