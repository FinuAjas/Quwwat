import { floorHeight } from './config.js';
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
export const WALK = { start: fromPlan({ pos: [3.6, -7.75, 1.62], target: [14.2, -0.9, 1.62], mm: 17.5, shift: 0.10 }), phone: fromPlan({ pos: [6.6, -8.1, 1.62], target: [14.6, -0.6, 1.62], mm: 22, shift: 0.16 }) };

/** The opened building: floor `n` seen from above. */
export const opened = (n) => fromPlan({ pos: [7.6, -11.2, 43.5 - 6.7 + floorHeight(n)], target: [14.6, 7.3, floorHeight(n) + 0.5], mm: 33, shift: 0 });
