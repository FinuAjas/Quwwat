// Everything around the building. Same axes as building.js. The road runs along x at z 10.3 .. 17.3.
import { Mesh, rng, rgb8, T, xf } from './mesh.js';
import { M } from './mats.js';
import { F, TB, X, letters, wall } from './building.js';
// plain neighbouring apartment block, only ever seen from far away
function flats(m, x, z, w, d, n, wallMat, R) {
  const h = 3.1, H = n * h + .9, holesF = [], holesS = []; const bays = Math.round(w / 3.6), bw = w / bays, sb = Math.round(d / 4), sw = d / sb; for (let f = 0; f < n; f++) { for (let i = 0; i < bays; i++) { const wd = i % 3 === 1 ? 2.2 : 1.4, c = x + (i + .5) * bw; holesF.push({ a0: c - wd / 2, a1: c + wd / 2, y0: f * h + (i % 3 === 1 ? .5 : 1.3), y1: f * h + 2.6, rev: .18 }); } for (let i = 0; i < sb; i++) { const c = z - d + (i + .5) * sw; holesS.push({ a0: c - .6, a1: c + .6, y0: f * h + 1.3, y1: f * h + 2.5, rev: .18 }); } }
  wall(m, { p: z, a0: x, a1: x + w, y0: 0, y1: H, holes: holesF, mat: wallMat }); wall(m, { ax: 'x', p: x, dir: -1, a0: z - d, a1: z, y0: 0, y1: H, holes: holesS, mat: wallMat }); m.box(x - .3, H, z - d - .3, x + w + .3, H + .18, z + .3, M.white, 0); m.quad([x, H, z], [x + w, H, z], [x + w, H, z - d], [x, H, z - d], M.concrete);
  for (const q of holesF) { m.quad([q.a0, q.y0, z - .17], [q.a1, q.y0, z - .17], [q.a1, q.y1, z - .17], [q.a0, q.y1, z - .17], M.darkglass); for (const k of [.33, .67]) m.box(q.a0 + (q.a1 - q.a0) * k - .03, q.y0, z - .17, q.a0 + (q.a1 - q.a0) * k + .03, q.y1, z - .12, M.frame); m.box(q.a0 - .15, q.y1 + .08, z, q.a1 + .15, q.y1 + .16, z + .45, M.white); }
  for (const q of holesS) { m.quad([x + .17, q.y0, q.a0], [x + .17, q.y0, q.a1], [x + .17, q.y1, q.a1], [x + .17, q.y1, q.a0], M.darkglass); m.box(x + .12, q.y0, (q.a0 + q.a1) / 2 - .03, x + .17, q.y1, (q.a0 + q.a1) / 2 + .03, M.frame); m.box(x - .4, q.y1 + .08, q.a0 - .15, x, q.y1 + .16, q.a1 + .15, M.white); }
  for (let f = 1; f < n; f++) for (let i = 1; i < bays; i += 3) { const a = x + i * bw + .2, b = a + bw - .4; m.box(a, f * h - .15, z, b, f * h, z + 1.3, M.white, .01); m.box(a, f * h, z + 1.24, b, f * h + .95, z + 1.3, f % 2 ? M.white : M.wood, .01); m.box(a, f * h, z, a + .06, f * h + .95, z + 1.3, M.white); m.box(b - .06, f * h, z, b, f * h + .95, z + 1.3, M.white); }
  m.box(x + w * .3, H, z - d * .6, x + w * .3 + 3, H + 2.4, z - d * .6 + 3, wallMat); for (let k = 0; k < 2; k++) m.lathe([[.9, H], [.95, H + .1], [.95, H + 1.3], [.5, H + 1.55], [.01, H + 1.6]], 18, M.plastic, x + w * .6 + k * 2.4, z - d * .5);
}
export const RZ0 = 10.3, RZ1 = 17.3, PL = -13, PR = 36, WZ = 8.4, G0 = 5.6, G1 = 11.8, H0 = 29.6, H1 = 34.6;
const plane = (m, x0, z0, x1, z1, y, mat) => m.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], mat);
function pot(m, r, h, mat, col) { m.lathe([[.001, .0], [r * .72, .0], [r * .80, h * .1], [r, h * .92], [r * 1.06, h * .93], [r * 1.06, h], [r * .93, h], [r * .90, h * .88], [.001, h * .88]], 20, mat, 0, 0, col); }
export async function site(S, o = {}) {
  const R = rng(o.seed || 9), g = new Mesh(), rr = (a, b) => a + (b - a) * R(), A = n => S.asset(n);
  // ---- ground sheets (slightly different heights so nothing z-fights)
  plane(g, -400, 17.5, 500, 400, -.02, M.verge); plane(g, -400, -900, 500, 8.35, -.03, M.soil); plane(g, -400, 8.35, 500, 10.12, -.01, M.verge);
  g.box(-200, -.2, RZ0 - .01, 300, 0, RZ1 + .01, M.asphalt, 0, '-x+x-y');
  // footpath and kerbs
  const seg = (x0, x1, z0, z1, y1, mat, ch, st) => { for (let x = x0; x < x1 - .01; x += st) { const d = (R() - .5) * .006; g.box(x + .003, -.1, z0, Math.min(x1, x + st) - .003, y1 + d, z1, mat, ch); } };
  const cut = (a, b) => { for (const [p, q] of [[G0 - .5, G1 + .5], [H0 - .5, H1 + .5]]) if (a < q && b > p) return true; return false; };
  for (let x = -70; x < 120; x++) { const c = cut(x + .2, x + .8), d = (R() - .5) * .008; g.box(x + .004, -.1, 10.12, x + .996, c ? .035 : .15 + d, 10.30, M.kerb, c ? .006 : .018); g.box(x + .004, -.1, 17.30, x + .996, .14 + (R() - .5) * .012, 17.46, M.kerb, .018); }
  g.box(-70, -.1, 8.52, G0 - .5, .13, 10.118, M.path, 0); g.box(G1 + .5, -.1, 8.52, H0 - .5, .13, 10.118, M.path, 0); g.box(H1 + .5, -.1, 8.52, 120, .13, 10.118, M.path, 0);
  // driveway: pavers with edging, crossing the footpath at both gates
  plane(g, PL + .2, 1.75, PR - .2, 6.25, .03, M.drive); for (const [a, b] of [[G0 - .5, G1 + .5], [H0 - .5, H1 + .5]]) { plane(g, a, 6.25, b, 10.12, .032, M.drive); } plane(g, 29.3, -20, PR - .2, 1.75, .03, M.drive);
  for (const [a, b, z] of [[PL + .2, PR - .2, 1.66], [PL + .2, G0 - .5, 6.25], [G1 + .5, H0 - .5, 6.25], [H1 + .5, PR - .2, 6.25]]) if (z < 2) { g.box(a, 0, z, 11.6, .11, z + .10, M.kerb, .01); g.box(16.7, 0, z, 29.3, .11, z + .10, M.kerb, .01); } else g.box(a, 0, z, b, .11, z + .10, M.kerb, .01);
  // ---- compound wall: textured blue-grey panels, dark rails, capped pillars
  const pil = (x, z, w = .36, h = 1.66, mat = M.bwall) => { g.box(x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, mat, .012); g.box(x - w / 2 - .035, h, z - w / 2 - .035, x + w / 2 + .035, h + .07, z + w / 2 + .035, M.coping, .012); };
  const run = (x0, x1, z) => { const n = Math.max(1, Math.round((x1 - x0) / 3.6)), st = (x1 - x0) / n; for (let i = 0; i <= n; i++) pil(x0 + i * st, z); for (let i = 0; i < n; i++) { const a = x0 + i * st + .18, b = x0 + (i + 1) * st - .18; g.box(a, 0, z - .10, b, .98, z + .10, M.bwall, 0, '-x+x'); g.box(a, .98, z - .125, b, 1.03, z + .125, M.coping, .008, '-x+x'); for (let k = 0; k < 4; k++) g.box(a, 1.12 + k * .125, z - .018, b, 1.165 + k * .125, z + .018, M.black, .004, '-x+x'); } };
  const runZ = (x, z0, z1) => { const n = Math.round((z1 - z0) / 3.6), st = (z1 - z0) / n; for (let i = 0; i <= n; i++) pil(x, z0 + i * st); for (let i = 0; i < n; i++) { g.box(x - .1, 0, z0 + i * st + .18, x + .1, 1.42, z0 + (i + 1) * st - .18, M.bwall, 0, '-z+z'); g.box(x - .125, 1.42, z0 + i * st + .18, x + .125, 1.47, z0 + (i + 1) * st - .18, M.coping, .008, '-z+z'); } };
  run(PL, G0 - 2.6, WZ); run(G1, H0, WZ); run(H1, PR, WZ); runZ(PL, -24, WZ); runZ(PR, -24, WZ);
  // gate piers, name wall, lamps, sliding gates
  const pier = x => { g.box(x - .27, 0, WZ - .27, x + .27, 2.25, WZ + .27, M.ochre, .012); g.box(x - .33, 2.25, WZ - .33, x + .33, 2.34, WZ + .33, M.white, .012); g.box(x - .09, 2.34, WZ - .09, x + .09, 2.38, WZ + .09, M.black, .004); g.box(x - .075, 2.38, WZ - .075, x + .075, 2.60, WZ + .075, M.lamp, .01); g.box(x - .10, 2.60, WZ - .10, x + .10, 2.63, WZ + .10, M.black, .004); };
  for (const x of [G0, G1, H0, H1]) pier(x);
  { const a = G0 - 2.6, b = G0 - .27; g.box(a, 0, WZ - .14, b, 1.92, WZ + .14, M.white, .012); g.box(a - .04, 1.92, WZ - .18, b, 1.99, WZ + .18, M.coping, .01); g.box(a + .16, .62, WZ + .14, b - .14, 1.72, WZ + .165, M.nameplate, .004); letters(g, 'GOOD HOPE', (a + b) / 2 + .01, 1.22, .195, WZ + .165, .022, M.gold); letters(g, 'LUXURY FLATS', (a + b) / 2 + .01, .90, .115, WZ + .165, .018, M.gold); }
  const gate = (x0, x1, z) => { g.box(x0, .08, z - .03, x0 + .06, 1.72, z + .03, M.black, .005); g.box(x1 - .06, .08, z - .03, x1, 1.72, z + .03, M.black, .005); g.box(x0, 1.66, z - .03, x1, 1.72, z + .03, M.black, .005); g.box(x0, .08, z - .03, x1, .16, z + .03, M.black, .005); g.uvf = q => [q[0], q[1] + q[2]]; for (let y = .20; y < 1.60; y += .148) { g.col = rgb8(.88 + .24 * R(), .88 + .24 * R(), .9, R()); g.box(x0 + .06, y, z - .014, x1 - .06, y + .124, z + .014, M.wood, .004); } g.uvf = null; g.col = 0xffffffff; };
  gate(G1 + .1, G1 + 6.0, WZ - .26); gate(H0 + .2, H1 - .2, WZ - .26); g.box(G0, .03, WZ - .28, G1 + 6.1, .045, WZ - .24, M.steel, 0);
  // ---- street lamps
  const lampPost = (x, z, dir) => { g.tube([[x, .1, z], [x, 3.4, z], [x, 7.2, z]], [.075, .062, .045], 12, M.alloy); g.box(x - .13, .1, z - .13, x + .13, .16, z + .13, M.alloy, .01); g.tube([[x, 7.15, z], [x, 7.42, z + dir * .35], [x, 7.52, z + dir * 1.25]], [.035, .032, .028], 8, M.alloy); g.box(x - .13, 7.47, z + dir * 1.10, x + .13, 7.55, z + dir * 1.75, M.alloy, .02); g.box(x - .10, 7.462, z + dir * 1.16, x + .10, 7.472, z + dir * 1.70, M.fabricwhite, 0); };
  lampPost(-12.6, 9.85, 1); lampPost(27.4, 9.85, 1);
  flats(g, 74, -42, 27, 13, 5, M.housewall, R); flats(g, 118, -30, 22, 12, 4, M.housewall, R); flats(g, -46, -92, 20, 12, 4, M.white, R);
  S.add(S.mesh(g), T(0, 0, 0), [1, 1, 1], .5);
  // ---- helpers for planting
  const put = async (n, x, z, s = 1, y = 0, ry = R() * 6.283, tint = 0) => { const v = tint || .88 + .24 * R(), h = (R() - .5) * .10; S.add(await A(n), xf(x, y, z, ry, s), [v * (1 + h), v, v * (1 - h)], R()); };
  const cover = async (names, x0, z0, x1, z1, y, hs = [.85, 1.2], keep = () => true, lit = 1.25, patch = null) => { for (let x = x0 + .5; x < x1; x++) for (let z = z0 + .5; z < z1; z++) { if (!keep(x, z)) continue; const n = names[Math.floor(R() * names.length)], v = .85 + .3 * R(), k = rr(hs[0], hs[1]), pt = patch ? patch(x, z) : [1, 1, 1]; S.add(await A(n), xf(x + rr(-.1, .1), y, z + rr(-.1, .1), Math.floor(R() * 4) * Math.PI / 2 + rr(-.12, .12), [1.06, k, 1.06]), [v * rr(.95, 1.18) * lit * pt[0], v * lit * pt[1], v * rr(.75, 1.0) * lit * pt[2]], R()); } };
  // lawns inside the plot
  await cover(['lawn', 'lawn2'], PL + .2, -22, -1, 1.6, -.005); await cover(['lawn', 'lawn2'], PL + .2, 6.35, G0 - .5, 8.3, -.005); await cover(['lawn', 'lawn2'], G1 + .5, 6.35, H0 - .5, 8.3, -.005);
  // planting bed along the facade
  for (let x = .5; x < 11.4; x += .78) await put(['ixora', 'croton', 'green1', 'duranta', 'ixora', 'lily'][Math.floor(R() * 6)], x, rr(.55, 1.15), rr(.75, 1.0)); for (let x = 17.2; x < 28.8; x += .78) await put(['green1', 'croton', 'ixora', 'duranta', 'lily'][Math.floor(R() * 5)], x, rr(.55, 1.15), rr(.75, 1.0));
  // hedge and accents behind the compound wall
  for (let x = PL + 1; x < G0 - 2.8; x += 1.45) await put('hedge', x, 7.75, 1, 0, rr(-.03, .03)); for (let x = G1 + 6.8; x < H0 - .6; x += 1.45) await put('hedge', x, 7.75, 1, 0, rr(-.03, .03));
  await put('areca1', 1.6, 6.9, .95); await put('areca1', 20.2, 7.0, .92); await put('areca1', 27.6, 7.0, 1.0); await put('fountain', -2.3, .2, 1.15); await put('fountain', -4.2, 1.0, .8);
  await put('bougain', -9.6, 6.35, 1.1); await put('bougain', -11.6, 6.35, .95); await put('bougain', -6.9, 6.85, .75); await put('hibiscus', -4.9, 7.0, .95); await put('hibiscus', 24.2, 7.1, .9);
  await put('royal', -11.2, 3.6, 1.0); await put('royal', -5.6, 4.2, .92); await put('royal', 32.2, -1.5, 1.0); await put('royal', 35.0, 4.6, .95);
  await put('gulmohar', -7.4, -5.2, 1.02, 0, 1.1); await put('tree3', -10.8, -11.5, 1.0); await put('green2', -11.9, 1.2, 1); await put('green2', -9.8, -.6, .9); await put('croton', -3.0, -2.4, .95); await put('ixora', -1.9, -3.8, 1); await put('green1', -2.0, -5.6, 1); await put('ixora', -1.9, -7.4, 1); await put('lily', -3.2, .6, 1);
  // ---- pot plants on balconies, as in the brochure
  const pots = [new Mesh(), new Mesh(), new Mesh()]; pot(pots[0], .19, .36, M.pot); pot(pots[1], .20, .34, M.terra); pot(pots[2], .26, .42, M.pot, rgb8(.35, .36, .38)); const PI = pots.map(p => S.mesh(p));
  const pp = async (n, x, y, z, s, k) => { S.add(PI[k], xf(x, y, z), [1, 1, 1], R()); await put(n, x, z, s, y + [.31, .29, .36][k]); };
  const kind = ['ficus', 'areca2', 'ficus', 'dracaena']; for (let n = 1; n <= 4; n++) { await pp(kind[n % 4], .55, F(n), -.42, n % 4 === 1 ? .95 : 1.05, 0); if (n < 3) await pp(['areca2', 'ficus'][n % 2], 11.35, F(n), -1.28, 1.0, 1); if (n % 2) await pp('dracaena', 7.0, F(n), -1.2, .9, 2); await pp(['lily', 'ficus', 'areca2', 'dracaena'][n % 4], X.r0 + .75, F(n), -1.3, .95, n % 3); if (n > 2) await pp('lily', 28.3, F(n), -.5, .8, 1); if (n === 2) await pp('ficus', 21.4, F(n), -1.25, 1, 0); }
  await pp('fountain', X.r0 + .55, F(5), -1.35, .72, 2); await pp('areca2', 12.35, 0, 1.75, 1.35, 2); await pp('areca2', 16.55, 0, 1.75, 1.35, 2); await pp('lily', 1.2, F(5) - .1, -.8, .8, 0); await pp('areca2', 2.3, F(5) - .1, -.9, 1.1, 2);
  // ---- near-side verge
  const depth = (x, z) => (x + 24.5) * .5505 - (z - 55.5) * .8348, seen = (x, z) => depth(x, z) > 33.5 && Math.abs((x + 24.5) * .8348 + (z - 55.5) * .5505) < depth(x, z) * .50;
  await cover(['wild1', 'wild2', 'wild3', 'wild1', 'wild3', 'lawn2'], -24, 17.55, 62, 36, -.02, [.5, 1.15], (x, z) => seen(x, z) && R() < .965, 1.72, (x, z) => { const q = Math.sin(x * .31 + 1.3 * Math.sin(z * .23)) * Math.sin(z * .47 + 1.1 * Math.sin(x * .19) + 2); return [1 + .30 * q, 1 + .16 * q, 1 - .15 * q]; });
  for (let i = 0; i < 900; i++) { const x = rr(-20, 58), z = 17.75 + 17 * Math.pow(R(), 1.25); if (!seen(x, z)) continue; const k = R(); await put(k < .45 ? 'tuft2' : k < .85 ? 'tuft1' : 'tuft3', x, z, rr(.55, 1.15), -.02, R() * 6.28, rr(1.1, 1.6)); }
  for (const [n, x, z, s] of [['green1', 6.8, 30.6, .8], ['hibiscus', 9.2, 31.2, .95], ['green2', 11.6, 31.6, .85], ['croton', 13.2, 29.6, .8], ['lily', 4.6, 29.8, 1.1], ['fountain', 15.4, 28.6, .55], ['green1', 33, 19.6, .7], ['lily', 28.4, 20.6, 1.0], ['green1', 42, 20.4, .9], ['hibiscus', 45.5, 21.2, .9]]) await put(n, x, z, s);
  // weeds in the joints: foot of the wall, kerbs, gate piers
  for (let i = 0; i < 260; i++) { const x = rr(PL, 60), k = R(); if (k < .55 && ((x > G0 - .5 && x < G1 + .5) || (x > H0 - .5 && x < H1 + .5))) continue; await put(R() < .7 ? 'tuft2' : 'tuft1', x, k < .55 ? 8.56 : k < .75 ? 10.33 : 17.27, rr(.18, .48), k < .55 ? .125 : -.005, R() * 6.28, rr(1.0, 1.5)); }
  // two passers-by on the footpath, seen from behind
  if (o.people !== false) { S.add(await A('womanB'), xf(19.6, .132, 9.15, .05), [1, 1, 1], .2); S.add(await A('womanA'), xf(20.25, .132, 9.62, -.04, .985), [1, 1, 1], .4); }
  // ---- undergrowth on the neighbouring plots
  await cover(['wild2', 'wild1', 'wild3'], 36.4, -14, 66, 8.2, -.03, [.8, 1.9]); await cover(['wild2', 'wild1', 'wild3'], -24, -18, PL - .2, 8.2, -.03, [.8, 1.8]);
  for (let i = 0; i < 46; i++) { const x = rr(37.5, 66), z = rr(-12, 7.4); await put(['green1', 'green2', 'hibiscus', 'croton', 'green2'][Math.floor(R() * 5)], x, z, rr(.7, 1.35)); } for (let i = 0; i < 24; i++) await put(['green1', 'green2', 'green2', 'hibiscus'][Math.floor(R() * 4)], rr(-23, PL - 1), rr(-16, 7), rr(.8, 1.4));
  for (const [x, z, s] of [[39.6, 6.2, 1], [42.4, 4.4, 1.15], [48.6, 6.6, 1.0], [55, 6.4, 1.1], [58.5, 4.2, 1.0], [-14.6, 5.6, 1.0], [-16.8, -1.5, 1.15], [38.4, -6, 1.1]]) await put(R() < .5 ? 'banana1' : 'banana2', x, z, s, 0, R() * 6.28, 1.15);
  for (let i = 0; i < 190; i++) { const L_ = R() < .55, x = L_ ? rr(-34, 2) : rr(37, 84), z = L_ ? rr(-58, -24) : rr(-46, -13); const k = R(); await put(k < .4 ? 'green2' : k < .65 ? 'green1' : k < .8 ? 'hibiscus' : k < .9 ? 'banana1' : 'banana2', x, z, k < .8 ? rr(1.1, 2.3) : rr(.9, 1.3), 0, R() * 6.28, rr(.95, 1.3)); }
  await cover(['wild2', 'wild1'], -34, -60, 6, -23, -.03, [1, 2.4], (x, z) => R() < .8); await cover(['wild2', 'wild1'], 36.4, -46, 80, -14, -.03, [1, 2.4], () => R() < .6);
  // ---- cars
  if (o.cars !== false) { S.add(await A('suvw'), xf(-1.5, .002, 12.15, Math.PI), [1, 1, 1], .3); S.add(await A('suvg'), xf(26.2, .031, 3.1, .02), [1, 1, 1], .6); S.add(await A('suvw'), xf(-3.6, .031, 3.4, .03), [.40, .42, .46], .7); }
  // ---- trees: beside, behind, and (out of frame) on the camera's side for shade and reflections
  const tr = [['coco1', -17.5, -7, 1], ['mango2', -20.5, -14, 1.0], ['coco4', -14.8, -20, 1], ['mango1', -15.5, 2.2, .92], ['coco2', -8.5, -30, 1], ['tree4', -3, -34, 1.05], ['coco3', -19, 3.5, 1.05], ['raintree', -25, -26, 1.1], ['coco1', -2, -45, 1.1],
    ['mango2', 41, -3, .92], ['tree3', 38.6, 4.6, 1.0], ['coco2', 40, -12, .95], ['coco4', 46.5, -6, 1], ['tree4', 47, 2.5, .9], ['mango1', 53, -1, 1.0], ['coco3', 51.5, 5.2, 1.0], ['raintree', 60, -10, 1.0], ['coco1', 57, -20, 1.05], ['tree3', 44, 6.2, .8], ['gulmohar', 62, 3.5, 1.0], ['coco2', 66, -4, 1]];
  for (const [n, x, z, s] of tr) await put(n, x, z, s); const all = ['mango1', 'mango2', 'tree3', 'tree4', 'raintree', 'coco1', 'coco2', 'coco3', 'coco4', 'coco1', 'coco4'];
  for (let i = 0; i < 520; i++) { const a = rr(4, 62) * Math.PI / 180, d = 78 + 260 * Math.pow(R(), 1.5), x = -24 + Math.sin(a) * d, z = 54 - Math.cos(a) * d; if (z > -26 && x > -14 && x < 37) continue; if (z > 5 || (z > -26 && x < 70 && x > 36)) continue; await put(all[Math.floor(R() * all.length)], x, z, rr(.85, 1.2)); }
  for (const [n, x, z, s] of [['raintree', 32.5, 57.5, 1.3], ['mango2', 56, 58, 1.2], ['tree4', 66, 62, 1.2], ['coco2', 60, 66, 1.0], ['mango1', 78, 60, 1.3], ['raintree', 92, 72, 1.3], ['coco4', 72, 74, 1.1], ['tree4', 108, 84, 1.3], ['mango2', 84, 90, 1.3], ['coco1', 100, 65, 1.1], ['raintree', 64, 92, 1.3], ['mango1', -62, 44, 1.2], ['tree4', -64, 18, 1.2], ['raintree', -52, 6, 1.2]]) await put(n, x, z, s);
  for (let i = 0; i < 150; i++) { const x = rr(PL - 5, 48), k = R(); await put('litter', x, k < .5 ? rr(8.7, 10) : k < .8 ? rr(10.5, 11.3) : rr(16.3, 17.2), rr(.6, 1.1), k < .5 ? .132 : .002); }
}
