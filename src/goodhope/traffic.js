import * as THREE from 'three';
import { QUALITY } from './config.js';

/**
 * Cars on the road in front of the building, driving on the left, and now and then one that turns in through the main gate.
 *
 * A car follows a line (a list of points, rounded at the corners) at a speed that drops in bends and keeps its distance
 * from the car in front. Wheels turn with the metres driven.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NEAR_LANE = 12.05, FAR_LANE = 15.55, END = 150;

/** A line through points with rounded corners: at(metres) gives place and direction. */
export function track(points, radius = 5) {
  const path = new THREE.CurvePath(), P = points.map(([x, z]) => new THREE.Vector3(x, 0, z)); let from = P[0];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1]; if (!c) { path.add(new THREE.LineCurve3(from, b)); break; }
    const r = Math.min(radius, a.distanceTo(b) * 0.48, b.distanceTo(c) * 0.48), p = b.clone().lerp(a, r / a.distanceTo(b)), q = b.clone().lerp(c, r / b.distanceTo(c));
    if (p.distanceTo(b) < 0.02) { path.add(new THREE.LineCurve3(from, b)); from = b; continue; }
    path.add(new THREE.LineCurve3(from, p)); path.add(new THREE.QuadraticBezierCurve3(p, b, q)); from = q;
  }
  const length = path.getLength(), n = Math.ceil(length / 0.5), table = path.getSpacedPoints(n);
  const bend = table.map((_, i) => { const a = table[Math.max(0, i - 2)], b = table[i], c = table[Math.min(n, i + 2)], u = b.clone().sub(a).normalize(), v = c.clone().sub(b).normalize(); return u.angleTo(v) || 0; });
  return { length, at(s, out, way) { const k = Math.min(n - 1e-3, Math.max(0, (s / length) * n)), i = Math.floor(k); out.lerpVectors(table[i], table[i + 1], k - i); way.subVectors(table[i + 1], table[i]).normalize(); return out; }, bendAt: (s) => Math.max(...[0, 3, 7].map((d) => bend[Math.min(n, Math.max(0, Math.round(((s + d) / length) * n)))])) };
}

const LINES = {
  right: track([[-END, NEAR_LANE], [END, NEAR_LANE]]), left: track([[END, FAR_LANE], [-END, FAR_LANE]]),
  // in through the main gate, along the drive to the right side of the plot; and out again
  enter: track([[-END, NEAR_LANE], [8.0, NEAR_LANE], [8.6, 5.0], [14, 4.2], [32.5, 3.9], [32.6, -9]], 5.4), leave: track([[32.6, -9], [32.4, 4.1], [32.1, NEAR_LANE], [END, NEAR_LANE]], 5.2),
};

/** `make(kind, paint)` gives a car whose body faces +z (cars.js). */
export function createTraffic({ make }) {
  const group = new THREE.Group(), way = new THREE.Vector3(), list = []; group.name = 'Traffic';
  const add = (line, kind, paint, start, speed) => { const car = make(kind, paint); group.add(car); list.push({ car, line, at: start, base: speed, speed, metres: 0, wait: 0, visits: line === 'enter' }); };
  // first positions as in the design picture: a white SUV and a red saloon near the gate, a blue car coming up on the right, a light one turning in
  add('left', 1, 0, END + 1.2, 9.6); add('right', 0, 3, END + 21.5, 9.2); add('left', 2, 4, END - 47, 10.2);
  if (QUALITY.bloom) { add('right', 0, 1, 24, 9.8); add('left', 1, 7, END - 98, 9.9); add('right', 2, 6, END - 58, 9.0); }
  add('enter', 2, 1, END + 14.5, 8.6);
  const order = (line) => list.filter((c) => (c.line === line) || (line === 'right' && c.line === 'enter' && c.at < END + 2) || (line === 'enter' && c.line === 'right' && c.at < END + 14));
  function place(c) { LINES[c.line].at(c.at, c.car.position, way); c.car.rotation.y = Math.atan2(way.x, way.z); c.car.userData.drive(c.metres); }
  function update(dt) {
    if (reducedMotion) return; dt = Math.min(dt, 0.1);
    for (const c of list) {
      const line = LINES[c.line]; if (c.wait > 0) { c.wait -= dt; c.car.visible = c.wait <= 0 || c.parked; if (c.wait > 0) continue; c.parked = false; if (c.visits) { c.line = c.line === 'enter' ? 'leave' : 'enter'; c.at = 0; } }
      let want = c.base * (1 - Math.min(0.72, line.bendAt(c.at) * 5.5)); if (c.visits && c.line === 'enter' && c.at > END + 6) want = Math.min(want, 3.4); if (c.line === 'leave' && c.at < 14) want = Math.min(want, 3);
      if (c.line === 'enter') want = Math.min(want, 0.6 + (line.length - c.at) * 0.7);
      for (const o of order(c.line)) if (o !== c && o.at > c.at && o.at - c.at < 16) want = Math.min(want, Math.max(0, (o.at - c.at - 6.4) * 0.9));
      if (c.line === 'leave' && c.at > 10 && c.at < 17 && list.some((o) => (o.line === 'right') && o.at > END + 4 && o.at < END + 36)) want = 0; // gives way at the gate
      c.speed += Math.max(-6 * dt, Math.min(2.2 * dt, want - c.speed)); c.at += c.speed * dt; c.metres += c.speed * dt;
      if (c.at >= line.length - 0.4) { c.at = c.visits ? line.length - 0.4 : 0; c.wait = c.visits ? (c.line === 'enter' ? 24 : 14) : 1 + Math.abs(Math.sin(c.metres)) * 7; c.parked = c.line === 'enter'; }
      place(c);
    }
  }
  list.forEach(place);
  return { group, update, list, lines: LINES };
}
