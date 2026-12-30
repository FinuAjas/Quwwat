// The four pictures. M places the complete building so the face being shown looks at the road (z = 0 plane); flip = the finished picture is mirrored
// (the left end is rendered as its mirror image so both ends can share one site plan, then turned the right way round).
import { MID, X } from './building.js';
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], Z = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 2 * MID], P = Math.PI;
export const VIEWS = {
  front: { site: {}, cam: { pos: [-24.5, 6.6, 55.5], yaw: 33.4, hfov: 50.5, horizon: .655 }, sky: { seed: [.33, .64, .21, .86], cover: .36 }, az: 31, bg: true },
  right: { M: [0, 0, -1, 6.5, 0, 1, 0, 0, 1, 0, 0, -X.e], cam: { pos: [-5.6, 5.6, 53], yaw: 18, hfov: 42, horizon: .69 }, az: 40, fog: .0006, sky: { seed: [.355, .605, .21, .86], cover: .33 },
    site: { kind: 'side', seed: 21, near: 30, fan: [-8, 46], pots: [I, Z], people: [['womanB', 26.4, 9.3, -P / 2]], cars: [['suvr', 12.0, 3.7, P / 2], ['suvw', 15.3, 3.8, P / 2], ['suvg', 27.0, -4.0, P / 2]] } },
  left: { flip: true, M: [0, 0, -1, 6.5, 0, 1, 0, 0, -1, 0, 0, 0], cam: { pos: [-6.4, 5.6, 53], yaw: 18.8, hfov: 42, horizon: .69 }, az: 36, fog: .0006, sky: { seed: [.36, .60, .21, .86], cover: .33 },
    site: { kind: 'side', seed: 34, near: 30, fan: [-8, 46], pots: [I, Z], people: [['womanA', -4.2, 9.3, P / 2]], cars: [['suvg', 13.2, 3.7, P / 2], ['suvw', 27.4, -4.0, P / 2]] } },
  back: { M: [-1, 0, 0, X.e, 0, 1, 0, 0, 0, 0, -1, 2 * MID], cam: { pos: [-24.5, 6.6, 55.5], yaw: 33.4, hfov: 50.5, horizon: .655 }, az: 28, fog: .0005, sky: { seed: [.30, .66, .21, .86], cover: .36 },
    site: { kind: 'back', seed: 52, pots: [I, Z], people: [['womanA', 22.6, 9.3, P / 2]], cars: [['suvr', 25.6, 3.1, P + .02], ['suvg', -3.4, 3.3, .03]] } },
};
