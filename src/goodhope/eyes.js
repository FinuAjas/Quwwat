import * as THREE from 'three';
import { CONFIG } from './config.js';

/**
 * How far the eye has to open. The building's back and right side get no sun, and without this they would be almost black
 * for somebody who walks there. Some lines of sight are followed to what they meet (the building is two boxes here, the
 * wide part and the staircase): the answer is the share of the picture that lies in the building's own shade, 0 to 1.
 */
const BOXES = [[0, 0, -15.9, 29, 16.9, 0], [10.2, 0, -15.9, 18.3, 19.7, 0]], ACROSS = 9, DOWN = 6, FAR = 45;
const sun = new THREE.Vector3().fromArray(CONFIG.sun.position).normalize(), eye = new THREE.Vector3(), ray = new THREE.Vector3();

/** Distance at which a line enters a box, and through which side (0 x, 1 y, 2 z); -1 if it misses it. */
let side = 0;
function enter(b, px, py, pz, dx, dy, dz) {
  const x0 = (b[0] - px) / dx, x1 = (b[3] - px) / dx, y0 = (b[1] - py) / dy, y1 = (b[4] - py) / dy, z0 = (b[2] - pz) / dz, z1 = (b[5] - pz) / dz;
  const x = Math.min(x0, x1), y = Math.min(y0, y1), z = Math.min(z0, z1), from = Math.max(x, y, z), to = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); if (from > to || to < 0) return -1;
  side = from === x ? 0 : from === y ? 1 : 2; return Math.max(from, 0);
}

export function shadeInView(camera) {
  const { x, y, z } = eye.setFromMatrixPosition(camera.matrixWorld); let all = 0, dark = 0;
  for (let j = 0; j < DOWN; j++) for (let i = 0; i < ACROSS; i++) {
    const u = ((i + 0.5) / ACROSS) * 2 - 1, v = ((j + 0.5) / DOWN) * 2 - 1, w = 1 - 0.35 * (u * u + v * v); ray.set(u, v, 0.5).unproject(camera).sub(eye).normalize();
    const dx = ray.x || 1e-6, dy = ray.y || 1e-6, dz = ray.z || 1e-6; let t = Infinity, hit = 0; all += w;
    for (const b of BOXES) { const d = enter(b, x, y, z, dx, dy, dz); if (d >= 0 && d < t) { t = d; hit = [dx < 0, false, dz > 0][side] ? 2 : 1; } } // a wall: 2 = one that looks away from the sun
    if (dy < 0 && -y / dy < t && -y / dy < FAR) { const g = -y / dy, px = x + dx * g, pz = z + dz * g; hit = BOXES.some((b) => enter(b, px, 0.01, pz, sun.x, sun.y, sun.z) >= 0) ? 2 : 1; }
    if (hit === 2) dark += w;
  }
  return dark / all;
}
