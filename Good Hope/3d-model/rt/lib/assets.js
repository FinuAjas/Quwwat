import * as P from './plants.js';
import { rgb8 } from './mesh.js';
import { M } from './mats.js';
import { suv } from './car.js';
import { woman } from './people.js';
const pick = (...c) => R => { const k = c[Math.floor(R() * c.length)], v = .8 + .2 * R(); return rgb8(k[0] * v, k[1] * v, k[2] * v); };
const flame = (R, v) => { const t = R(); return t < .75 ? rgb8(1 * v, .10 * v + .08 * R(), .015) : rgb8(1 * v, .30 * v, .03); };
export const ASSETS = {
  mango1: () => P.broadleaf({ seed: 11, h: 9.5, base: 2.2, r: 4.2, blobs: 40, blobR: .36, points: 11000, step: .20, kill: 1.35, infl: 16, trunk: .30, leafL: .19, leafW: .28, leaves: 10, twigs: 4, twigL: .36, droop: .45, young: .04 }),
  mango2: () => P.broadleaf({ seed: 29, h: 11.5, base: 3.0, r: 4.6, blobs: 44, blobR: .36, points: 12500, step: .215, kill: 1.35, infl: 16, trunk: .33, leafL: .18, leafW: .30, leaves: 10, twigs: 4, twigL: .38, droop: .40, young: .07 }),
  tree3: () => P.broadleaf({ seed: 47, h: 7.2, base: 1.9, r: 2.7, blobs: 28, blobR: .38, points: 7600, step: .165, kill: 1.35, infl: 16, trunk: .16, leafL: .125, leafW: .46, leaves: 10, twigs: 4, twigL: .28, droop: .15, warm: .08, young: .10, bark: [1.0, .98, .9] }),
  tree4: () => P.broadleaf({ seed: 83, h: 13.5, base: 4.2, r: 4.3, blobs: 40, blobR: .36, points: 12000, step: .22, kill: 1.35, infl: 16, trunk: .30, leafL: .15, leafW: .50, leaves: 10, twigs: 4, twigL: .38, droop: .2, bark: [1, 1, .95] }),
  gulmohar: () => P.feather({ seed: 5, h: 7.4, base: 2.1, r: 4.6, blobs: 32, blobR: .34, points: 5200, step: .21, kill: 1.45, infl: 16, umbrella: true, flat: .55, trunk: .26, leafL: .42, pairs: 9, pw: .032, twigs: 4, flowers: 1.1, fcol: flame, bark: [1.05, 1, .92] }),
  raintree: () => P.feather({ seed: 91, h: 10.5, base: 3.2, r: 5.4, blobs: 38, blobR: .34, points: 6500, step: .24, kill: 1.45, infl: 16, umbrella: true, flat: .6, trunk: .36, leafL: .40, pairs: 9, pw: .036, twigs: 5, flowers: 0 }),
  coco1: () => P.coconut({ seed: 3, h: 12.5, lean: .12, wind: .7, fronds: 31, droop: 1.05, bend: 1.35, lf: 1.0, up: 1.30 }),
  coco2: () => P.coconut({ seed: 8, h: 15, lean: .07, wind: .7, fronds: 33, nuts: 22, droop: 1.0, bend: 1.3, lf: 1.02, up: 1.34 }),
  coco3: () => P.coconut({ seed: 21, h: 9, lean: .20, wind: .7, fl: 4.4, dead: 1, fronds: 29, droop: 1.0, bend: 1.2, up: 1.38 }),
  coco4: () => P.coconut({ seed: 55, h: 13.5, lean: .16, wind: .7, fl: 4.8, dead: 3, fronds: 30, droop: 1.1, bend: 1.45, up: 1.28 }),
  royal: () => P.coconut({ seed: 34, h: 5.4, lean: .01, fat: 1.05, fronds: 17, fl: 2.7, lf: .62, lw: .036, pairs: 70, nuts: 0, dead: 0, droop: .45, bend: 1.3 }),
  areca1: () => P.areca({ seed: 4, h: 1.7, fl: 1.35, spread: .30, stems: 9, fronds: 8, pairs: 32 }), areca2: () => P.areca({ seed: 14, h: .55, fl: .85, spread: .12, stems: 5, fronds: 6, pairs: 24, sr: .014, lw: .022 }),
  // shrubs: leafL in metres
  ixora: () => P.shrub({ seed: 2, r: .55, h: 1.0, n: 900, leafL: .085, leafW: .42, ros: 6, flowers: .11, ball: .035, fcol: pick([1, .13, .05], [1, .20, .08]) }),
  bougain: () => P.shrub({ seed: 6, r: .95, h: 1.7, n: 2100, leafL: .055, leafW: .55, ros: 5, flowers: .75, fn: 6, fs: .040, fcol: pick([1, .06, .42], [.95, .10, .50], [1, .16, .55]) }),
  hibiscus: () => P.shrub({ seed: 12, r: .70, h: 1.5, n: 1300, leafL: .085, leafW: .62, ros: 6, flowers: .030, fn: 5, fs: .070, fcol: pick([1, .05, .05], [1, .10, .08]) }),
  croton: () => P.shrub({ seed: 18, r: .50, h: 1.05, n: 700, leafL: .16, leafW: .26, ros: 7, lcol: (R, g, t) => { const k = R(); return k < .35 ? rgb8(1, .72 * g, .30 * g) : k < .6 ? rgb8(1, .34 * g, .25 * g) : rgb8(.7 * g, g, .6 * g); } }),
  green1: () => P.shrub({ seed: 24, r: .60, h: 1.15, n: 1200, leafL: .075, leafW: .48, ros: 6, tipP: .25 }),
  green2: () => P.shrub({ seed: 31, r: .85, h: 1.5, n: 1500, leafL: .12, leafW: .40, ros: 6, tipP: .12 }),
  duranta: () => P.shrub({ seed: 37, r: .42, h: .62, n: 1100, leafL: .045, leafW: .55, ros: 6, tipP: .9 }),
  hedge: () => P.shrub({ seed: 41, box: [1.5, .62, .55], n: 3300, leafL: .042, leafW: .55, ros: 6, tipP: .30 }),
  fountain: () => P.arch({ seed: 43, n: 420, L: 1.75, w: .016, r0: .22, open: 1.05, bend: 2.1, seg: 6 }),
  lily: () => P.arch({ seed: 53, n: 90, L: .75, w: .045, r0: .16, open: 1.0, bend: 1.7, seg: 5 }),
  dracaena: () => { const m = P.arch({ seed: 61, n: 70, L: .55, w: .040, r0: .05, open: 1.5, bend: 1.3, seg: 4, y0: .75 }), b = P.arch({ seed: 62, n: 55, L: .50, w: .038, r0: .05, open: 1.5, bend: 1.3, seg: 4, y0: .45 }); m.append(b, [1, 0, 0, .12, 0, 1, 0, 0, 0, 0, 1, .06]); m.tube([[0, 0, 0], [0, .76, 0]], .016, 6, M.bark); m.tube([[.05, 0, .03], [.12, .46, .06]], .014, 6, M.bark); return m; },
  ficus: () => P.broadleaf({ seed: 67, h: 1.35, base: .35, r: .36, blobs: 10, blobR: .45, points: 700, step: .055, kill: 1.5, infl: 14, trunk: .016, tip: .0018, leafR: .0035, leafL: .10, leafW: .45, leaves: 5, twigs: 2, twigL: .09, droop: .2 }),
  lawn: () => P.grass({ seed: 71, size: 1, n: 5200, h: .050, w: .0045, bend: .8, dry: .10 }), lawn2: () => P.grass({ seed: 72, size: 1, n: 5200, h: .058, w: .0045, bend: .9, dry: .06, weeds: 6, wl: .04 }),
  wild1: () => P.grass({ seed: 73, size: 1, n: 3600, h: .20, w: .0065, bend: .75, dry: .16, clumps: 22, weeds: 16, wl: .08, wf: .25 }), wild2: () => P.grass({ seed: 74, size: 1, n: 3000, h: .30, w: .0075, bend: .7, dry: .22, clumps: 15, weeds: 12, wl: .10, wf: .1 }), wild3: () => P.grass({ seed: 75, size: 1, n: 2600, h: .12, w: .006, bend: .8, dry: .14, clumps: 18, weeds: 34, wl: .055, wf: .35 }),
  suvw: () => suv({}), suvg: () => suv({ paint: [.030, .034, .040] }), suvs: () => suv({ steer: .25 }), suvr: () => suv({ paint: [.22, .018, .016] }),
  banana1: () => P.banana({ seed: 101, h: 2.6, L: 2.3, stems: 3 }), banana2: () => P.banana({ seed: 113, h: 2.0, L: 2.0, stems: 4 }),
  womanA: () => woman({ saree: true, cloth: rgb8(.045, .13, .17), border: rgb8(.42, .28, .09), blouse: rgb8(.26, .04, .06), stride: .16, swing: .16 }), womanB: () => woman({ cloth: rgb8(.42, .055, .075), blouse: rgb8(.42, .055, .075), legs: rgb8(.62, .58, .50), border: rgb8(.60, .50, .34), braid: true, stride: .24, swing: .26, bag: rgb8(.10, .055, .03) }),
  tuft1: () => P.arch({ seed: 121, n: 230, L: .52, w: .0075, r0: .17, open: .85, bend: 1.5, seg: 4, lcol: (R, g) => R() < .16 ? rgb8(1, .82, .80) : rgb8(g * .86, g, g * .58) }), tuft2: () => P.arch({ seed: 127, n: 170, L: .36, w: .0085, r0: .22, open: 1.15, bend: 1.3, seg: 4, lcol: (R, g) => R() < .22 ? rgb8(1, .80, .78) : rgb8(g * .90, g, g * .55) }), tuft3: () => { const m = P.arch({ seed: 131, n: 120, L: .78, w: .0065, r0: .12, open: .62, bend: 1.25, seg: 5, lcol: (R, g) => R() < .45 ? rgb8(1, .80, .72) : rgb8(g * .9, g, g * .6) }); return m; },
  litter: () => P.litter({ seed: 77, size: 2, n: 60 }),
};
