import * as THREE from 'three';
import { floorHeight, isNarrowView, lens } from './config.js';
import { FLATS, LOBBY, place } from './plan.js';
import { fromPlan } from './rig.js';

/**
 * Cameras, in the numbers of the design pictures (tools/mockups/good-hope/shots_gh.py): x along the front from the left
 * corner, y into the plot, z up; lens in mm; `yaw` views are for the walk and the rooms.
 */
export const OUTSIDE = {
  front: { name: 'Front', ...fromPlan({ pos: [-17, -43, 9.5], target: [10.8, -4, 7.7], mm: 28.5 }), phone: fromPlan({ pos: [-15, -44, 8.5], target: [12.6, -2, 8.5], mm: 31, shift: -0.10 }) },
  gate: { name: 'Main Gate', ...fromPlan({ pos: [6.5, -20.5, 1.7], target: [13.6, 0, 1.7], mm: 21, shift: 0.15 }) },
  right: { name: 'Right Side', ...fromPlan({ pos: [50, -33, 8.5], target: [20.5, -1, 7.6], mm: 31 }) },
  back: { name: 'Back', ...fromPlan({ pos: [41, 32, 9.5], target: [16.6, 13.4, 8.2], mm: 21 }), ev: 1.35 },
  left: { name: 'Left Side', ...fromPlan({ pos: [-26, -21, 9], target: [3, 4.4, 7.6], mm: 31 }) },
  above: { name: 'From Above', ...fromPlan({ pos: [-13, -38, 47], target: [13.5, 2.5, 3], mm: 34 }) },
};
/** A view from outside, for the present shape of the screen. */
export const outsideView = (name) => (isNarrowView() && OUTSIDE[name].phone) || OUTSIDE[name];
export const WALK = { start: fromPlan({ pos: [3.6, -7.75, 1.62], target: [14.2, -0.9, 1.62], mm: 17.5, shift: 0.10 }), phone: fromPlan({ pos: [16.4, -7.4, 1.62], target: [14.0, -0.6, 1.62], mm: 17, shift: 0.16 }) };

/** Rooms, in flat coordinates (see plan.js): eye [u, v], looks at [u, v], height of the eye, lens, picture moved up; `phone` = lens and shift for upright screens, where panels cover the lower part; `upright` = another place there. */
const ROOM_VIEWS = {
  L: {
    living: { name: 'Living & Dining', eye: [8.90, 7.55], at: [6.35, 3.9], h: 1.38, mm: 18.5, shift: -0.045, phone: [15, -0.22] }, kitchen: { name: 'Kitchen', eye: [9.32, 5.98], at: [11.35, 3.35], h: 1.45, mm: 17.5, shift: -0.05, phone: [14, -0.20] },
    bedroom: { name: 'Bedroom', eye: [2.44, 5.27], at: [1.02, 2.42], h: 1.45, mm: 17, shift: -0.07, phone: [14, -0.24] }, bedroom2: { name: 'Bedroom 2', eye: [3.60, 2.42], at: [5.56, 1.03], h: 1.45, mm: 16, shift: -0.07, phone: [14, -0.24], upright: { eye: [3.72, 3.0], at: [5.6, 0.9] } },
    sitout: { name: 'Sit-out', eye: [6.98, 2.22], at: [10.9, 0.35], h: 1.42, mm: 20, shift: -0.03, phone: [17, -0.16] },
  },
  R: {
    living: { name: 'Living & Dining', eye: [9.46, 7.5], at: [6.85, 3.9], h: 1.38, mm: 18.5, shift: -0.045, phone: [15, -0.22] }, kitchen: { name: 'Kitchen', eye: [9.95, 5.95], at: [12.0, 3.3], h: 1.45, mm: 17.5, shift: -0.05, phone: [14, -0.20] },
    bedroom: { name: 'Bedroom', eye: [2.60, 5.27], at: [1.12, 2.42], h: 1.45, mm: 17, shift: -0.07, phone: [14, -0.24] }, bedroom2: { name: 'Bedroom 2', eye: [3.79, 2.42], at: [5.80, 1.03], h: 1.45, mm: 16, shift: -0.07, phone: [14, -0.24], upright: { eye: [3.92, 3.0], at: [5.85, 0.9] } },
    sitout: { name: 'Sit-out', eye: [7.4, 2.2], at: [11.4, 0.35], h: 1.42, mm: 20, shift: -0.03, phone: [17, -0.16] },
  },
};
export const LOBBY_VIEW = { name: 'Lift Lobby', eye: [16, 5.78], at: [13.33, 10.18], h: 1.45, mm: 19, shift: -0.03, phone: [16, -0.18], upright: { eye: [16.02, 5.35], at: [13.35, 9.75] } }; // in a wide picture the end of the handrail would stand in the corner
/** Rooms one can choose in a flat; the second staircase takes the place of flat D's sit-out. */
export const roomViews = (flat) => (flat === LOBBY ? { lobby: LOBBY_VIEW } : flat === 3 ? Object.fromEntries(Object.entries(ROOM_VIEWS.R).filter(([k]) => k !== 'sitout')) : ROOM_VIEWS[FLATS[flat].side]);
export function roomView(flat, name, level) {
  const v = roomViews(flat)[name], upright = isNarrowView(), { eye, at } = (upright && v.upright) || v, [px, py, pz] = place(flat, ...eye, v.h, level), [tx, ty, tz] = place(flat, ...at, v.h, level);
  return { name: v.name, pos: new THREE.Vector3(px, py, pz), target: new THREE.Vector3(tx, ty, tz), fov: lens(upright ? v.phone[0] : v.mm), shift: upright ? v.phone[1] : v.shift };
}

/** The opened building: floor `n` seen from above; on upright screens from further away, and above the panels. In squarer windows a little further away; there and on phones held sideways also to the side, clear of the panel at the left. */
export function opened(n) {
  const y = floorHeight(n); if (isNarrowView()) return fromPlan({ pos: [6.1, -15.2, y + 44.5], target: [14.6, 7.3, y + 0.5], mm: 33, shift: -0.24 });
  const sideways = innerHeight <= 480, far = THREE.MathUtils.clamp((sideways ? 750 : 1.6 * innerHeight) / innerWidth, 1, 1.25), aside = (sideways ? 4 : 0) + (far - 1) * 12, target = [14.6 - 0.935 * aside, 7.3 + 0.354 * aside, y + 0.5];
  return fromPlan({ pos: [target[0] - 7 * far, target[1] - 18.5 * far, target[2] + 36.3 * far], target, mm: 33 });
}
