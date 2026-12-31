import { floorHeight } from './config.js';

/**
 * The typical floor, in numbers (metres). One flat is described once and mirrored for the other three:
 * u = distance from the end wall, v = distance from the front (or back) face. The same numbers as in
 * tools/mockups/good-hope/interior.py; b, s, c = walls behind the first bedroom, beside the second one, and to the lobby.
 */
export const WIDTH = 29, DEPTH = 15.9, WALL = 0.15, CEILING = 2.8;
export const SIDES = { L: { b: 3.24, s: 6.55, c: 12.02, door: [7.02, 8.8], window: [9.98, 11.27], bay: [4.08, 5.32] }, R: { b: 3.42, s: 6.865, c: 12.61, door: [10.22, 12.0], window: [7.87, 9.16], bay: [4.265, 5.505] } };
export const ROOMS = ['living', 'kitchen', 'bedroom', 'bedroom2', 'bath', 'bath2', 'lobby', 'stairs'];
/** Flats A and B look to the road, C and D to the garden behind; A and C are on the left. */
export const FLATS = [{ name: 'Flat A', side: 'L', back: false }, { name: 'Flat B', side: 'R', back: false }, { name: 'Flat C', side: 'L', back: true }, { name: 'Flat D', side: 'R', back: true }];
export const FLOORS = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor'];
export const LOBBY = 4; // number of the lobby where a flat is asked for

/** Flat coordinates -> three.js axes. */
export function place(flat, u, v, height = 0, level = 0) {
  if (flat === LOBBY) return [u, floorHeight(level) + height, -v];
  const { side, back } = FLATS[flat]; return [side === 'R' ? WIDTH - u : u, floorHeight(level) + height, back ? v - DEPTH : -v];
}

/** Every room of a flat as a box [u0, v0, u1, v1]; the living room's reaches over the passage. */
export function roomBoxes(flat) {
  if (flat === LOBBY) return { lobby: [12.17, 5.75, 16.24, 10.15], stairs: [12.5, 1.62, 16.24, 5.75] };
  const { b, s, c } = SIDES[FLATS[flat].side], i = b + WALL, t = b + 1.62, k = c - 2.97;
  return { living: [t, 2.87, k, 7.88], kitchen: [k + WALL, 2.87, c, 6.16], bedroom: [WALL, 1.82, b, 5.49], bedroom2: [i, 0.22, s - WALL, 3.34], bath: [WALL, 5.64, b, 7.15], bath2: [i, 5.64, t - WALL, 7.88] };
}

/** The room at a point (three.js axes): [flat or LOBBY, name], or [flat, 'sitout'] on the balconies, or null outside. */
export function roomAt(x, z) {
  const y = -z; if (x < 0 || x > WIDTH || y < 0 || y > DEPTH) return null;
  if (x > 12.095 && x < 16.315) return [LOBBY, y > 5.75 ? 'lobby' : 'stairs'];
  if (x > 16.3 && x < 17.4 && y > 13.25) return [LOBBY, 'backstairs']; // open to the air, where flat D has no sit-out
  const right = x > 14.2, back = y > DEPTH / 2, flat = (right ? 1 : 0) + (back ? 2 : 0), { b, s, c } = SIDES[right ? 'R' : 'L'], u = right ? WIDTH - x : x, v = back ? DEPTH - y : y, k = c - 2.97, h = WALL / 2;
  if (v < (u < b + h ? 1.7 : u < s - h ? 0.1 : 2.76) || u < h) return [flat, 'sitout'];
  return [flat, u > k + h && v < 6.235 ? 'kitchen' : u < b + h ? (v < 5.565 ? 'bedroom' : 'bath') : u < s - h && v < 3.415 ? 'bedroom2' : u < b + 1.62 - h && v > 5.565 ? 'bath2' : 'living'];
}

/** The same for shaders: `roomAt(p)` = number in ROOMS or 8 on the balconies; `flatAt(p)` = 0-3 or 4. */
const v3 = ({ b, s, c }) => `vec3(${b.toFixed(3)}, ${s.toFixed(3)}, ${c.toFixed(3)})`;
export const PLAN_GLSL = /* glsl */`
  vec4 inFlat(vec3 p) { // u, v, flat (4 = lobby and stairs), right side
    float y = -p.z, r = step(14.2, p.x); if (p.x > 12.095 && p.x < 16.315) return vec4(p.x, y, 4.0, r);
    return vec4(mix(p.x, ${WIDTH.toFixed(1)} - p.x, r), min(y, ${DEPTH.toFixed(2)} - y), r + 2.0 * step(${(DEPTH / 2).toFixed(3)}, y), r);
  }
  int roomAt(vec4 q) {
    if (q.z > 3.5) return q.y > 5.75 ? 6 : 7; vec3 s = mix(${v3(SIDES.L)}, ${v3(SIDES.R)}, q.w); float k = s.z - 2.97, b = s.x + 0.075, w = s.y - 0.075;
    if (q.x < 0.075 || q.y < (q.x < b ? 1.70 : q.x < w ? 0.10 : 2.76)) return 8;
    if (q.x > k + 0.075 && q.y < 6.235) return 1; if (q.x < b) return q.y < 5.565 ? 2 : 4; if (q.x < w && q.y < 3.415) return 3; if (q.x < s.x + 1.545 && q.y > 5.565) return 5; return 0;
  }`;
