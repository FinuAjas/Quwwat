// Good Hope Luxury Flats, G+4, modelled from the brochure perspective and floor plan.
// X along the front (left corner = 0), Y up from the road-side ground, Z towards the viewer (front plane = 0). Metres.
import { Mesh, rng, xf, rgb8 } from './mesh.js';
import { M } from './mats.js';
export const FG = .6, ST = 3.05, F = n => FG + ST * n, TB = n => F(n) + .25;
const R = rng(77);
// rectangular wall with holes in plane 'z' (faces +z/-z) or 'x'; a = horizontal axis
export function wall(m, o) {
  const { ax = 'z', p, dir = 1, a0, a1, y0, y1, holes = [], mat, rev = .22, revMat = mat } = o, V = (a, y, d = 0) => ax === 'z' ? [a, y, p - dir * d] : [p - dir * d, y, a], flip = ax === 'z' ? dir > 0 : dir < 0;
  const q = (A, B, C, D, mt) => flip ? m.quad(A, B, C, D, mt) : m.quad(B, A, D, C, mt);
  const xs = [...new Set([a0, a1, ...holes.flatMap(h => [h.a0, h.a1])])].filter(x => x >= a0 && x <= a1).sort((a, b) => a - b), ys = [...new Set([y0, y1, ...holes.flatMap(h => [h.y0, h.y1])])].filter(y => y >= y0 && y <= y1).sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) { const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2; if (holes.some(h => cx > h.a0 && cx < h.a1 && cy > h.y0 && cy < h.y1)) continue; q(V(xs[i], ys[j]), V(xs[i + 1], ys[j]), V(xs[i + 1], ys[j + 1]), V(xs[i], ys[j + 1]), mat); }
  for (const h of holes) { const r = h.rev ?? rev; q(V(h.a0, h.y0), V(h.a0, h.y1), V(h.a0, h.y1, r), V(h.a0, h.y0, r), revMat); q(V(h.a1, h.y1), V(h.a1, h.y0), V(h.a1, h.y0, r), V(h.a1, h.y1, r), revMat); q(V(h.a0, h.y1), V(h.a1, h.y1), V(h.a1, h.y1, r), V(h.a0, h.y1, r), revMat); q(V(h.a1, h.y0), V(h.a0, h.y0), V(h.a0, h.y0, r), V(h.a1, h.y0, r), revMat); }
}
// local window unit: opening w x h, origin at lower-left of the opening on the outer wall face, facing +z; includes the room behind
export function windowUnit(w, h, o = {}) {
  const m = new Mesh(), n = o.panes ?? 3, d = o.set ?? .10, fr = .055, f = M.frame, room = o.room !== false, door = !!o.door, z1 = -d, z0 = -d - .06;
  // outer frame
  m.box(0, 0, z0, fr, h, z1, f, .006); m.box(w - fr, 0, z0, w, h, z1, f, .006); m.box(fr, h - fr, z0, w - fr, h, z1, f, .006); m.box(fr, 0, z0, w - fr, door ? .03 : fr, z1, f, .006);
  const iw = (w - 2 * fr) / n, sl = .042;
  for (let i = 0; i < n; i++) {
    const a = fr + i * iw, b = a + iw, y0 = door ? .03 : fr, y1 = h - fr, s1 = z1 + (i % 2 && o.slide ? -.03 : .008), s0 = s1 - .045;
    m.box(a + .002, y0, s0, a + sl, y1, s1, f, .005); m.box(b - sl, y0, s0, b - .002, y1, s1, f, .005); m.box(a + sl, y1 - sl, s0, b - sl, y1, s1, f, .005); m.box(a + sl, y0, s0, b - sl, y0 + (door ? .09 : sl), s1, f, .005);
    const tr = o.transom ?? .72; if (tr) m.box(a + sl, y0 + (y1 - y0) * tr - .014, s0 + .008, b - sl, y0 + (y1 - y0) * tr + .014, s1 - .006, f, .003);
    const gz = (s0 + s1) / 2; m.col = rgb8(1, 1, 1, R()); m.quad([a + sl, y0, gz], [b - sl, y0, gz], [b - sl, y1, gz], [a + sl, y1, gz], M.glass); m.col = 0xffffffff;
  }
  if (!door && o.grill !== false) for (let y = .16; y < h - .1; y += .135) m.box(fr, y, z0 - .035, w - fr, y + .012, z0 - .023, M.black);
  if (!door) m.box(-.05, -.05, -d, w + .05, 0, .045, M.coping, .008);
  if (room) {
    const on = o.on ?? (R() < .80);
    // drapes with folds: two sides, sometimes a sheer across
    const cz = z0 - .10, top = h - .02, bot = door ? .03 : -.12, lit = on ? 1 : .10, cc = [[1, .93, .80], [1, .86, .62], [.96, .95, .92], [.93, .80, .55]][Math.floor(R() * 4)];
    const drape = (a, b, k) => { const N = Math.max(6, Math.round((b - a) * 34)), pt = i => { const t = i / N; return [a + (b - a) * t, cz - .035 * Math.sin(t * (b - a) * 58 + k) - .012 * Math.sin(t * 23 + k)]; }; const C = v => rgb8(cc[0] * lit * v, cc[1] * lit * v, cc[2] * lit * v); for (let i = 0; i < N; i++) { const p = pt(i), q = pt(i + 1); m.quad([p[0], bot, p[1]], [q[0], bot, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], M.curtain, C(.72 + .28 * (.5 + .5 * Math.sin(i / N * (b - a) * 58 + k))), [[0, .25], [0, .25], [0, 1], [0, 1]]); } };
    const op = o.drape ?? (.18 + R() * .34); if (op > 0) { drape(-.02, w * op, R() * 6); drape(w * (1 - op * (.8 + .4 * R())), w + .02, R() * 6); } if (R() < (o.sheer ?? .14)) drape(-.02, w + .02, R() * 6);
  }
  return m;
}
// lit interior: open towards the facade, everything else closed
export function roomBox(m, x0, x1, y0, y1, zf, zb, o = {}) {
  const on = o.on ?? (R() < .82), br = on ? .50 + R() * .5 : .03 + R() * .04, wm = on ? [1, .84 + R() * .12, .66 + R() * .2] : [.55, .7, .95], c = rgb8(Math.min(1, br * wm[0]), Math.min(1, br * wm[1]), Math.min(1, br * wm[2]));
  const Q = (a, b, e, g, uv) => m.quad(a, b, e, g, M.room, c, uv);
  Q([x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb], [[1, .2], [1, .2], [1, 1], [1, 1]]); Q([x0, y0, zf], [x0, y0, zb], [x0, y1, zb], [x0, y1, zf], [[.2, .1], [1, .2], [1, 1], [.4, 1]]); Q([x1, y0, zb], [x1, y0, zf], [x1, y1, zf], [x1, y1, zb], [[1, .2], [.2, .1], [.4, 1], [1, 1]]);
  Q([x0, y1, zf], [x0, y1, zb], [x1, y1, zb], [x1, y1, zf], [[.5, 1], [1, 1], [1, 1], [.5, 1]]); m.quad([x0, y0, zf], [x1, y0, zf], [x1, y0, zb], [x0, y0, zb], M.floor);
  if (on) { const lx = x0 + (x1 - x0) * (.35 + .3 * R()), lz = zf + (zb - zf) * .5; m.lathe([[.02, y1 - .02], [.02, y1 - .30], [.15, y1 - .36], [.18, y1 - .48], [.15, y1 - .58], [.01, y1 - .60]], 16, M.lamp, lx, lz); }
  const w = x1 - x0; if (R() < .8) m.box(x0 + .1, y0, zb + .02, x0 + .1 + w * .32, y0 + 2.05, zb + .55, M.batten, .01); if (R() < .8) m.box(x0 + w * .55, y0 + 1.25, zb + .01, x0 + w * .55 + .85, y0 + 1.85, zb + .04, M.darkglass, .005);
  if (R() < .8) { const sx = x0 + w * .45, sz = zb + .15; m.box(sx, y0 + .12, sz, sx + 1.7, y0 + .42, sz + .8, M.fabricwhite, .04); m.box(sx, y0 + .42, sz, sx + 1.7, y0 + .85, sz + .2, M.fabricwhite, .05); }
}
const place = (m, w, x, y, z, side) => m.append(w, side === 'left' ? xf(x, y, z, -Math.PI / 2) : side === 'right' ? xf(x, y, z, Math.PI / 2) : xf(x, y, z));
// balustrade in black steel with smoked glass, along x (or z when ax='z'); y = top of the band
function railing(m, a0, a1, y, p, ax = 'x', posts = 1.28) {
  const B = (u0, y0, w0, u1, y1, w1, mt, c) => ax === 'x' ? m.box(u0, y0, p + w0, u1, y1, p + w1, mt, c) : m.box(p + w0, y0, u0, p + w1, y1, u1, mt, c);
  B(a0, y + .735, -.028, a1, y + .775, .028, M.black, .006); for (const h of [.565, .468]) B(a0, y + h - .011, -.012, a1, y + h + .011, .012, M.black, .003); B(a0, y + .10, -.012, a1, y + .125, .012, M.black, .003);
  const n = Math.max(1, Math.round((a1 - a0) / posts)), st = (a1 - a0) / n; for (let i = 0; i <= n; i++) { const c = a0 + i * st; for (const s of i === 0 ? [.022] : i === n ? [-.022] : [-.045, .045]) B(c + s - .012, y, -.012, c + s + .012, y + .74, .012, M.black, .003); }
  m.col = rgb8(1, 1, 1, R()); const g = (u0, u1) => ax === 'x' ? m.quad([u0, y + .125, p], [u1, y + .125, p], [u1, y + .468, p], [u0, y + .468, p], M.smoke) : m.quad([p, y + .125, u0], [p, y + .125, u1], [p, y + .468, u1], [p, y + .468, u0], M.smoke); for (let i = 0; i < n; i++) g(a0 + i * st + .06, a0 + (i + 1) * st - .06); m.col = 0xffffffff;
}
// timber-look slat panel hanging under a slab
function slats(m, a0, a1, yTop, p, ax, n = 4, h = .148, gap = .018, mat = M.wood, t = .035) {
  m.uvf = ax === 'x' ? q => [q[0], q[1] + q[2]] : q => [q[2], q[1] + q[0]];
  for (let i = 0; i < n; i++) { const y1 = yTop - i * (h + gap), y0 = y1 - h; m.col = rgb8(.88 + .24 * R(), .88 + .24 * R(), .9, R()); if (ax === 'x') m.box(a0, y0, p - t, a1, y1, p, mat, .006); else m.box(p, y0, a0, p + t, y1, a1, mat, .006); } m.uvf = null; m.col = 0xffffffff;
}
export function letters(m, text, xc, yBase, hgt, z, dep = .06, mat = M.letters, font = '700 160px "Times New Roman", Georgia, serif') { // raster the word, then extrude it
  const S = 160, c = new OffscreenCanvas(1400, 260), g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = font; g.textBaseline = 'alphabetic'; const w = Math.ceil(g.measureText(text).width); g.fillText(text, 4, 200);
  const d = g.getImageData(0, 0, 1400, 260).data, cap = S * .662, s = hgt / cap, on = (x, y) => x >= 0 && y >= 0 && x < 1400 && y < 260 && d[(y * 1400 + x) * 4 + 3] > 127, X = x => xc + (x - 4 - w / 2) * s, Y = y => yBase + (200 - y) * s;
  for (let y = 40; y < 240; y += 1) { let st = -1; for (let x = 0; x <= w + 10; x++) { const v = on(x, y); if (v && st < 0) st = x; if (!v && st >= 0) { m.quad([X(st), Y(y + 1), z + dep], [X(x), Y(y + 1), z + dep], [X(x), Y(y), z + dep], [X(st), Y(y), z + dep], mat); m.quad([X(st), Y(y + 1), z], [X(st), Y(y + 1), z + dep], [X(st), Y(y), z + dep], [X(st), Y(y), z], mat); m.quad([X(x), Y(y + 1), z + dep], [X(x), Y(y + 1), z], [X(x), Y(y), z], [X(x), Y(y), z + dep], mat); st = -1; } } }
  for (let x = 0; x <= w + 10; x++) for (let y = 40; y < 240; y++) { const v = on(x, y); if (v && !on(x, y - 1)) m.quad([X(x), Y(y), z + dep], [X(x + 1), Y(y), z + dep], [X(x + 1), Y(y), z], [X(x), Y(y), z], mat); if (v && !on(x, y + 1)) m.quad([X(x), Y(y + 1), z], [X(x + 1), Y(y + 1), z], [X(x + 1), Y(y + 1), z + dep], [X(x), Y(y + 1), z + dep], mat); }
}
export const DEP = 15, X = { b1: 3.24, f0: 3.754, f1: 5.744, s0: 6.55, s1: 12.34, c0: 12.02, c1: 16.39, g0: 12.62, g1: 15.83, r0: 16.27, r1: 22.135, k1: 25.58, k0: 23.16, k2: 25.08, e: 29.0 };
export const MID = -7.95; // the complete building is two mirrored halves that meet here (floor plan: 15.9 m deep)
export function building(o = {}) { // full: half of the complete building (see complete()); sign: false leaves the name off the tower
  const m = new Mesh(), W = M.white, CH = .014, full = !!o.full, zk = full ? MID : -8.4;
  // ---- corner balcony bays: left (mirror=false) and right
  const corner = (mir) => {
    const x0 = mir ? X.k1 : 0, x1 = mir ? X.e : X.b1, D = 1.54, ox = mir ? X.e : 0, ix = mir ? X.k1 : X.b1, sg = mir ? -1 : 1, PR = .035;
    const bx = (a, y0, z0, b, y1, z1, mt, c = CH, sk) => m.box(ox + sg * a, y0, z0, ox + sg * b, y1, z1, mt, c, sk); const wd = x1 - x0;
    for (let n = 1; n <= 5; n++) {
      const t = TB(n), b = t - .40; bx(-PR, b, -.12, wd + .10, t, PR, W); bx(-PR, b, -D - .02, .12, t, -.12, W); // fascia front + side
      bx(.05, F(n) - .17, -D - .1, wd, F(n) - .02, -.05, M.soffit, 0); if (n < 5) bx(.1, F(n) - .02, -D - .1, wd, F(n), -.1, M.floor, 0);
      slats(m, mir ? x0 : x0 + .02, mir ? x1 - .02 : x1, b, -.012, 'x'); slats(m, -D, -.05, b, mir ? X.e - .047 : .012, 'z');
    }
    bx(.0, F(0) - .6, -D, wd, F(0), -.02, W); // plinth of the ground-floor patio
    for (let n = 0; n < 5; n++) {
      const y = F(n), t = n ? TB(n) : F(0) + .02; if (n) { railing(m, x0 + (mir ? .02 : .05), x1 - (mir ? .05 : .02), t, -.045); railing(m, -D, -.05, t, mir ? X.e - .045 : .045, 'z', 1.4); }
      const wa = mir ? X.e - 2.74 : 1.45, da = mir ? X.e - 1.18 : .24;
      wall(m, { p: -D - .06, a0: x0 + (mir ? 0 : .05), a1: x1 - (mir ? .05 : 0), y0: y - .1, y1: y + 2.95, mat: M.greywall, holes: [{ a0: wa, a1: wa + 1.29, y0: y + 1.12, y1: y + 2.27 }, { a0: da, a1: da + .94, y0: y, y1: y + 2.18 }] });
      place(m, windowUnit(1.29, 1.15, { on: true }), wa, y + 1.12, -D - .06); place(m, windowUnit(.94, 2.18, { panes: 1, door: true }), da, y, -D - .06);
      roomBox(m, mir ? X.k1 + .08 : .32, mir ? X.e - .32 : X.b1 - .08, y, y + 2.78, -D - .22, full ? -2.7 : mir ? -5.8 : -3.48, { on: R() < .9 });
      // inner side wall with a glazed door leaf
      wall(m, { ax: 'x', p: ix, dir: mir ? 1 : -1, a0: -D - .1, a1: 0, y0: y - .1, y1: y + 2.95, mat: M.greywall, holes: [{ a0: -1.18, a1: -.42, y0: y, y1: y + 2.15, rev: .12 }] }); const u = windowUnit(.76, 2.15, { panes: 1, door: true, set: .05, on: true, drape: .5 }); place(m, u, ix, y, mir ? -.42 : -1.18, mir ? 'right' : 'left');
    }
    // roof louvres round the corner
    for (let i = 0; i < 5; i++) { const y = TB(5) + .045 + i * .138; bx(-.02, y, -.06, wd + .36, y + .085, .0, M.black, .006); bx(-.02, y, -2.6, .04, y + .085, -.06, M.black, .006); } for (let a = .5; a < wd; a += 1.05) bx(a, TB(5), -.10, a + .04, TB(5) + .70, -.06, M.black); for (let z = -.6; z > -2.5; z -= .9) bx(.04, TB(5), z, .08, TB(5) + .70, z + .04, M.black);
  };
  corner(false); corner(true);
  // side piers beside the balconies, full height
  if (!full) m.box(-.0, 0, -2.55, .3, TB(5), -1.54, W, CH); if (!full) m.box(X.e - .3, 0, -2.55, X.e, TB(5), -1.54, W, CH);
  // ---- bedroom bays with the projecting box frame
  const bay = (x0, x1, f0, f1, mat, p, top, mir) => {
    const holes = [], J = .165; const wx = mir ? f1 - J - 1.42 : f0 + .326; for (let n = 0; n < 5; n++) holes.push({ a0: wx, a1: wx + 1.24, y0: F(n) + 1.0, y1: F(n) + 2.13, rev: .14 });
    const inW = (a0, a1, y0, y1, mt, hs = []) => wall(m, { p: 0, a0, a1, y0, y1, mat: mt, holes: hs, revMat: W });
    inW(x0, f0 + J, 0, top, mat); inW(f1 - J, x1, 0, top, mat); inW(f0 + J, f1 - J, 15.2, top, mat); inW(f0 + J, f1 - J, 0, 15.2, W, holes);
    // frame
    m.box(f0, 0, -.02, f0 + J, 15.2, p, M.slate, .01); m.box(f1 - J, 0, -.02, f1, 15.2, p, M.slate, .01); m.box(f0 + J, 15.2 - J, -.02, f1 - J, 15.2, p, M.slate, .01, '-x+x');
    for (let n = 0; n < 5; n++) {
      place(m, windowUnit(1.24, 1.13, { on: true, transom: .7 }), wx, F(n) + 1.0, 0); roomBox(m, x0 + .08, x1 - .08, F(n), F(n) + 2.78, -.24, -4.4, { on: R() < .92 });
      const yt = F(n) + .86, yb = n ? F(n) - .44 : .12; const nb = Math.round((yt - yb) / .205), q = (yt - yb) / nb; m.box(f0 + J, yb - .05, .0, f1 - J, yt, .06, M.black, 0, '-x+x'); for (let i = 0; i < nb; i++) { const y = yb + i * q; m.box(f0 + J, y + .03, .08, f1 - J, y + .135, p - .09, M.black, .006, '-x+x'); m.box(f0 + J, y + .135, .06, f1 - J, y + .142, p - .10, M.slate, 0, '-x+x'); }
      m.box(f0 + J, yb - .13, .0, f1 - J, yb - .03, p - .03, W, .01, '-x+x'); // thin white ledge
    }
  };
  bay(X.b1, X.s0, X.f0, X.f1, W, .555, 17.10, false); bay(X.r1, X.k1, X.k0, X.k2, M.brick, .50, 17.63, true);
  // raised white panel over the left bay (gives the parapet its thickness)
  m.box(3.60, TB(5), -.30, X.s0, 17.10, -.001, W, CH, '+z'); m.quad([X.b1, 0, 0], [X.b1, 0, 0], [X.b1, 0, 0], [X.b1, 0, 0], W);
  // brick tower returns + its flat grey roof
  wall(m, { ax: 'x', p: X.r1, dir: -1, a0: -4.2, a1: 0, y0: 0, y1: 17.63, mat: M.brick }); wall(m, { ax: 'x', p: X.k1, dir: 1, a0: -4.2, a1: 0, y0: TB(5) - .3, y1: 17.63, mat: M.brick }); wall(m, { p: -4.2, dir: -1, a0: X.r1, a1: X.k1, y0: 15, y1: 17.63, mat: M.brick });
  m.box(X.r1 - .42, 17.63, -4.6, X.k1 + .42, 17.83, .42, M.concrete, .012);
  // ---- sit-out bays
  const ZB = -.75, ZR = -2.65;
  const sit = (x0, x1, left) => {
    const lipL = left ? 0 : .36, lipR = left ? .38 : 0, a = left ? x0 : x0, b = x1;
    for (let n = 1; n <= 5; n++) {
      const t = TB(n), h = n === 5 && left ? .74 : .80; m.box(a, t - h, ZB - .13, b, t, ZB, W, CH); if (!left) m.box(a, t - h, ZR, a + .13, t, ZB - .13, W, CH, '-z'); else m.box(b - .13, t - h, -1.22, b, t, ZB - .13, W, CH, '-z');
      m.box(a - lipL, t - h - .115, ZR, b + lipR, t - h, ZB + .30, W, .012); m.box(a, F(n) - .17, ZR, b, F(n) - .02, ZB - .1, M.soffit, 0); if (n < 5 || !left) m.box(a, F(n) - .02, ZR, b, F(n), ZB - .1, M.floor, 0);
      if (n < 5 || !left) { railing(m, a + .05, b - .05, t, ZB - .06, 'x', 1.36); if (!left) railing(m, ZR + (n === 5 ? .2 : .1), ZB - .1, t, a + .06, 'z', 1.6); }
    }
    m.box(a, 0, ZR, b, F(0), ZB, W, CH);
    for (let n = 0; n < 5; n++) {
      const y = F(n), dx = left ? 7.02 : 17.0, kx = left ? 9.98 : 19.84; const hs = [{ a0: dx, a1: dx + 1.78, y0: y, y1: y + 2.25 }, { a0: kx, a1: kx + 1.29, y0: y + 1.10, y1: y + 2.25 }];
      wall(m, { p: ZR, a0: left ? X.s0 : X.c1 - .02, a1: left ? X.c0 : X.r1, y0: y - .1, y1: y + 2.95, mat: M.greywall, holes: hs }); place(m, windowUnit(1.78, 2.25, { panes: 3, door: true, slide: true, on: true, transom: 0 }), dx, y, ZR); const mid = left ? 9.25 : 19.3, on1 = R() < .92, on2 = R() < .8; place(m, windowUnit(1.29, 1.15, { on: on2 }), kx, y + 1.10, ZR); roomBox(m, left ? X.s0 + .1 : X.c1 + .1, mid - .06, y, y + 2.78, ZR - .24, -5.85, { on: on1 }); roomBox(m, mid + .06, left ? X.c0 - .1 : X.r1 - .1, y, y + 2.78, ZR - .24, -5.85, { on: on2 });
      for (const lx of [x0 + 1.5, x1 - 1.5]) m.lathe([[.001, y + 2.862], [.06, y + 2.862], [.075, y + 2.88]], 14, M.lamp, lx, -1.65);
      // cane chairs and a small table on some sit-outs
      if (R() < .75) chair(m, x0 + 1.0 + R() * 1.2, y, -1.75, .5 + R() * .5); if (R() < .6) chair(m, x0 + 2.9 + R() * .7, y, -1.8, -.4 - R() * .5);
    }
  };
  sit(X.s0, X.s1, true); sit(X.r0, X.r1, false);
  wall(m, { ax: 'x', p: X.s0, dir: 1, a0: ZR, a1: 0, y0: 0, y1: 17.1, mat: W }); // side of the bedroom bay
  m.box(X.s0, TB(5) - .05, ZB - .16, 11.63, 16.83, ZB - .004, W, CH); // tall parapet, left half
  // ---- core tower
  const zc = -1.2, top = 19.77; const oc = M.ochre;
  wall(m, { p: zc, a0: X.c0, a1: X.c1, y0: 3.4, y1: top, mat: oc, holes: [{ a0: X.g0, a1: X.g1, y0: 3.92, y1: 15.60, rev: .05 }] }); wall(m, { ax: 'x', p: X.c0, dir: -1, a0: zk, a1: zc, y0: 0, y1: top, mat: oc }); wall(m, { ax: 'x', p: X.c1, dir: 1, a0: zk, a1: zc, y0: 0, y1: top, mat: oc }); if (!full) wall(m, { p: -8.4, dir: -1, a0: X.c0, a1: X.c1, y0: 15, y1: top, mat: oc }); m.box(X.c0, top - .1, zk, X.c1, top, zc, oc, 0);
  { // glass curtain wall: 4 x 8 panes with fine joints, set just proud of the tower
    const nx = 4, ny = 8, w = (X.g1 - X.g0) / nx, y0 = 3.92, h = (15.60 - y0) / ny, z = zc + .02, g = .010; m.uvf = p => [(p[0] - X.g0) / w, (p[1] - y0) / h];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = X.g0 + i * w + g, b = X.g0 + (i + 1) * w - g, c = y0 + j * h + g, d = y0 + (j + 1) * h - g; m.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z], M.blueglass); } m.uvf = null;
    m.quad([X.g0, y0, z - .02], [X.g1, y0, z - .02], [X.g1, 15.6, z - .02], [X.g0, 15.6, z - .02], M.black); for (const [a, b, c, d] of [[X.g0 - .03, y0 - .03, X.g1 + .03, y0], [X.g0 - .03, 15.6, X.g1 + .03, 15.63], [X.g0 - .03, y0, X.g0, 15.6], [X.g1, y0, X.g1 + .03, 15.6]]) m.box(a, b, z - .05, c, d, z + .025, M.black, .004);
  }
  if (o.sign !== false) letters(m, 'GOOD', 14.18, 17.88, .56, zc); if (o.sign !== false) letters(m, 'HOPE', 14.18, 17.17, .56, zc);
  { // roof pergola round the tower top
    const x0 = 11.14, x1 = 17.14, z1 = -.42, z0 = full ? MID : -9.0, y0 = 19.52, y1 = 19.77; m.box(x0, y0, z1 - .22, x1, y1, z1, W, CH); m.box(x0, y0, z0, x0 + .22, y1, z1 - .22, W, CH); m.box(x1 - .22, y0, z0, x1, y1, z1 - .22, W, CH); if (!full) m.box(x0, y0, z0 - .22, x1, y1, z0, W, CH);
    for (const x of [12.45, 13.72, 14.99, 16.2]) m.box(x, y0 + .03, zc, x + .16, y1 - .03, z1 - .22, W, .01); for (let z = -1.5; z > z0 + .5; z -= 1.25) { m.box(x0 + .22, y0 + .03, z - .16, X.c0, y1 - .03, z, W, .01); m.box(X.c1, y0 + .03, z - .16, x1 - .22, y1 - .03, z, W, .01); }
  }
  { // entrance: slab canopy on tie rods, diagonal batten wall, glazed lobby
    const a = 12.62, b = 16.0, y = 3.42, z1 = .75; m.box(a, y, zc, b, y + .16, z1, W, .012); for (let i = 0; i < 9; i++) m.box(a + .22 + i * .345, y - .004, z1 - .42, a + .42 + i * .345, y + .002, z1 - .22, M.lamp, 0);
    for (const x of [13.0, 15.62]) { m.tube([[x, 5.05, zc], [x, y + .15, z1 - .25]], .018, 8, M.black); m.tube([[x, 5.05, zc], [x, 5.05, zc + .03]], .06, 12, M.steel, true); m.tube([[x, y + .15, z1 - .25], [x, y + .18, z1 - .25]], .06, 12, M.steel, true); }
    wall(m, { p: zc - .35, a0: X.c0, a1: X.c1, y0: 0, y1: 3.45, mat: oc, holes: [{ a0: 14.35, a1: 16.1, y0: F(0), y1: 3.12, rev: .1 }] }); m.quad([X.c0, 3.42, zc], [X.c1, 3.42, zc], [X.c1, 3.42, zc - .4], [X.c0, 3.42, zc - .4], M.soffit);
    // diagonal battens clipped to the panel
    const px0 = 12.12, px1 = 14.15, py0 = F(0) + .04, py1 = 3.36, zf = zc - .30; m.box(px0, py0, zf - .04, px1, py1, zf, M.batten, .004); m.uvf = p => [(p[0] + p[1]) * .707, (p[0] - p[1]) * .707];
    for (let c = px0 - py1 - .2; c < px1 - py0 + .2; c += .118) { const w = .066, P = []; const add = (x, y) => { if (x >= px0 - 1e-6 && x <= px1 + 1e-6 && y >= py0 - 1e-6 && y <= py1 + 1e-6) P.push([x, y]); }; const L = k => { const o = c + k; const r = []; for (const x of [px0, px1]) { const y = x - o; if (y >= py0 && y <= py1) r.push([x, y]); } for (const y of [py0, py1]) { const x = y + o; if (x > px0 && x < px1) r.push([x, y]); } r.sort((q, s) => q[0] - s[0]); return r; }; const l = L(0), r = L(w); if (l.length > 1 && r.length > 1) { m.col = rgb8(.85 + R() * .3, .85 + R() * .3, .85, R()); const z = zf + .035, A = l[0], B = l[l.length - 1], C = r[r.length - 1], D = r[0]; m.quad([A[0], A[1], z], [D[0], D[1], z], [C[0], C[1], z], [B[0], B[1], z], M.batten); m.quad([A[0], A[1], zf], [A[0], A[1], z], [B[0], B[1], z], [B[0], B[1], zf], M.batten); m.quad([D[0], D[1], z], [D[0], D[1], zf], [C[0], C[1], zf], [C[0], C[1], z], M.batten); } } m.uvf = null; m.col = 0xffffffff;
    place(m, windowUnit(1.75, 2.52, { panes: 2, door: true, on: true, transom: 0, drape: 0, sheer: 0 }), 14.35, F(0), zc - .35); roomBox(m, X.c0 + .1, X.c1 - .1, F(0), 3.30, zc - .56, -5.8, { on: true });
    for (let i = 0; i < 4; i++) m.box(12.2, 0, zc - .36, 16.3, F(0) - i * .15, .35 + i * .32, M.path, .012); // steps
  }
  if (full) { // closed inside so no light leaks through
    m.box(3.1, 0, MID, X.e - 3.1, 15.6, -5.92, W, 0, '-z'); m.box(0, 15.6, MID, X.e, F(5) - .02, -6.0, M.concrete, 0, '-z'); m.box(.3, 15.72, -6.0, X.e - .3, F(5) - .02, -2.5, M.concrete, 0);
  } else {
  { const xo = -.34, z0 = -6.81, z1 = -2.55, H = 17.10, hs = []; for (let n = 0; n < 5; n++) hs.push({ a0: -5.365, a1: -3.80, y0: F(n) + .73, y1: F(n) + 2.19, rev: .29 }); wall(m, { ax: 'x', p: xo, dir: -1, a0: z0, a1: z1, y0: 0, y1: H, mat: oc, holes: hs }); wall(m, { p: z1, a0: xo, a1: .3, y0: 0, y1: H, mat: oc }); wall(m, { p: z0, dir: -1, a0: xo, a1: .3, y0: 14, y1: H, mat: oc }); wall(m, { ax: 'x', p: 2.6, dir: 1, a0: z0, a1: z1, y0: 15, y1: H, mat: oc }); wall(m, { p: z1, a0: .3, a1: 2.6, y0: 15, y1: H, mat: oc }); m.box(xo - .10, H, z0 - .1, 2.7, H + .11, z1 + .10, W, .012);
    for (let n = 0; n < 5; n++) { place(m, windowUnit(1.565, 1.46, { set: .22, panes: 3, on: true, drape: .4 }), xo, F(n) + .73, -5.365, 'left'); const rm = new Mesh(); roomBox(rm, -1.3, 1.565 + .2, -.73, 2.05, -.34, -3.4, { on: R() < .9 }); place(m, rm, xo, F(n) + .73, -5.365, 'left'); } }
  { const xw = -.82, z0 = -12.47, z1 = -6.81, H = 16.2; wall(m, { ax: 'x', p: xw, dir: -1, a0: z0, a1: z1, y0: 0, y1: H, mat: W }); wall(m, { p: z1, a0: xw, a1: 0, y0: 0, y1: H, mat: W }); m.box(xw - .05, H - .10, -14.0, .4, H, z1 + .05, W, .012);
    for (let n = 1; n <= 5; n++) m.box(xw - .045, F(n) - .06, z0, xw + .1, F(n) + .07, z1 + .045, W, .01);
    for (let n = 0; n < 5; n++) { m.box(-.74, F(n) + 1.5, z1, -.42, F(n) + 2.05, z1 + .03, M.black, .004); } // small ventilators
    // rear corner balconies, seen edge-on
    for (let n = 1; n <= 5; n++) { m.box(xw - .035, TB(n) - .4, -14.0, 2.4, TB(n), z0 + .02, W, CH); slats(m, -13.95, z0, TB(n) - .4, xw + .012, 'z'); if (n < 5) railing(m, -13.95, z0, TB(n), xw + .045, 'z', 1.4); } }
  // ---- everything else: closed shell so no light leaks through
  m.box(.3, 0, -DEP, X.e - .3, 15.75, -5.9, W, 0); wall(m, { ax: 'x', p: X.e - .02, dir: 1, a0: -DEP, a1: -2.5, y0: 0, y1: 16.2, mat: W }); m.box(.3, 15.72, -DEP, X.e - .3, F(5) - .02, -2.5, M.concrete, 0); m.box(.3, 15.7, -DEP, X.e - .3, 16.55, -DEP + .2, W, CH);
  }
  m.box(X.r0, F(5) - .02, -4.2, X.r1, F(5), ZR, M.floor, 0); wall(m, { p: -4.2, a0: X.c1, a1: X.r1, y0: F(5), y1: F(5) + .95, mat: W });
  // shell roofs over the room boxes behind the front walls
  m.box(.3, 15.60, -6.2, X.s0, 15.72, -1.7, M.concrete, 0); m.box(X.s0, 15.60, -6.2, X.r1, 15.72, -2.7, M.concrete, 0); m.box(X.r1, 15.60, -6.2, X.e - .3, 15.72, -.2, M.concrete, 0);
  return m;
}
// One half of an end wall (x = 0, facing -x), from the site photos: a window panel with sunshade and ledge, a blank panel, and half of the pipe recess.
function sideHalf(mat) {
  const m = new Mesh(), W = M.white, e = -1.54, r = -7.2, xi = 3.1, w0 = -4.62, w1 = -3.20, p0 = -5.02, p1 = -2.42, q1 = -5.32, t = -.026, hs = [];
  for (let n = 0; n < 5; n++) hs.push({ a0: w0, a1: w1, y0: F(n) + (n ? 1.0 : .82), y1: F(n) + 2.24, rev: .13 });
  wall(m, { ax: 'x', p: 0, dir: -1, a0: r, a1: e, y0: 0, y1: 15.6, mat, holes: hs });
  for (let n = 0; n < 5; n++) {
    const y = F(n), h = hs[n], b = y + (n ? .46 : .10), c = y + 2.84;
    // plaster panels standing slightly proud of the wall
    const P = (z0, z1, y0, y1) => m.box(t, y0, z0, 0, y1, z1, mat, 0, '+x'); P(p0, w0, b, c); P(w1, p1, b, c); P(w0, w1, b, h.y0); P(w0, w1, h.y1, c); P(r, q1, b, c);
    if (n) { m.box(-.12, b - .11, p0 - .05, 0, b, p1 + .05, mat, .008); m.box(-.12, b - .11, r - .10, 0, b, q1 + .05, mat, .008); m.box(0, b - .11, r - .10, xi, b, r, W, .008); }
    m.box(-.47, y + 2.44, w0 - .30, 0, y + 2.52, w1 + .30, mat, .008); // sunshade
    place(m, windowUnit(w1 - w0, h.y1 - h.y0, { set: .06, panes: 2, slide: true, transom: 0, on: R() < .7, drape: .3 }), 0, h.y0, w0, 'left');
    const rm = new Mesh(); roomBox(rm, -.42, 1.86, y - h.y0, y - h.y0 + 2.78, -.28, -2.95, { on: R() < .62 }); place(m, rm, 0, h.y0, w0, 'left');
    // bathroom ventilator facing the recess
    const vx = 1.05, vy = y + 1.72; m.box(vx, vy, r - .03, vx + .62, vy + .62, r + .05, M.frame, .006); m.box(vx + .05, vy + .05, r - .034, vx + .57, vy + .57, r - .02, M.black, 0); for (let i = 0; i < 5; i++) m.box(vx + .05, vy + .07 + i * .10, r - .055, vx + .57, vy + .10 + i * .10, r - .03, M.darkglass, .004);
  }
  wall(m, { p: r, dir: -1, a0: 0, a1: xi, y0: 0, y1: 15.6, mat: W });
  for (const [px, pr] of [[.30, .055], [.62, .042]]) { m.tube([[px, .1, r - .12], [px, 15.45, r - .12]], pr, 12, M.slate); for (let y = 1.6; y < 15; y += 3.05) m.box(px - pr - .012, y, r - .12 - pr - .008, px + pr + .012, y + .05, r, M.slate, .004); }
  m.box(-.05, 0, r, 0, .36, e, W, .01); // painted plinth
  m.box(-.03, 15.6, MID, .18, 17.10, -2.62, W, .012, '-z'); m.box(-.15, 15.5, MID, .02, 15.61, e - .05, W, .008, '-z'); m.box(0, 15.45, MID, xi, 15.6, r, W, 0, '-z');
  return m;
}
export function complete() { // front, both ends and back
  const m = new Mesh(), mz = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 2 * MID], mx = [-1, 0, 0, X.e, 0, 1, 0, 0, 0, 0, 1, 0], mb = [-1, 0, 0, X.e, 0, 1, 0, 0, 0, 0, -1, 2 * MID];
  m.append(building({ full: true })); m.append(building({ full: true, sign: false }), mz);
  m.append(sideHalf(M.tan)); m.append(sideHalf(M.white), mz); m.append(sideHalf(M.tan), mx); m.append(sideHalf(M.white), mb); return m;
}
function chair(m, x, y, z, ry) { const c = new Mesh(), k = M.batten, f = M.fabricwhite; for (const [a, b] of [[-.26, -.24], [.26, -.24], [-.26, .24], [.26, .24]]) c.box(a - .018, 0, b - .018, a + .018, b < 0 ? .78 : .60, b + .018, k, .004); c.box(-.28, .34, -.26, .28, .38, .26, k, .006); c.box(-.25, .38, -.22, .25, .47, .24, f, .03); c.box(-.25, .47, -.25, .25, .82, -.16, f, .035); for (const s of [-.28, .24]) c.box(s, .58, -.24, s + .04, .61, .27, k, .006); m.append(c, xf(x, y, z, ry)); }
