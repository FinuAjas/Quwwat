import * as THREE from 'three';
import { QUALITY } from './config.js';

/**
 * Cars on the road in front of the building, driving on the left, and one that turns in through the main gate now and then,
 * stops near the entrance, backs up and drives out again (the side gate is closed).
 *
 * A car follows a line (a list of points, rounded at the corners) at a speed that drops in bends and keeps its distance
 * from the car in front, also from one that turns in or has just come out. Wheels turn with the metres driven.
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
  enter: track([[-END, NEAR_LANE], [8.0, NEAR_LANE], [8.6, 5.0], [14, 4.5], [20.6, 4.5]], 5.4), back: track([[20.6, 4.5], [2.4, 4.5]]), leave: track([[2.4, 4.5], [7.6, 4.6], [10.0, NEAR_LANE], [END, NEAR_LANE]], 5.2),
};
const NEXT = { enter: 'back', back: 'leave', leave: 'enter' }, PAUSE = { enter: 22, back: 0.9, leave: 14 };

/** `make(kind, paint)` gives a car whose body faces +z (cars.js). */
export function createTraffic({ make }) {
  const group = new THREE.Group(), way = new THREE.Vector3(), list = []; group.name = 'Traffic';
  const add = (line, kind, paint, start, speed) => { const car = make(kind, paint); group.add(car); list.push({ car, line, at: start, base: speed, speed, metres: 0, wait: 0, visits: line === 'enter' }); };
  // first positions as in the design picture: a white SUV and a red saloon near the gate, a blue car coming up on the right, a light one turning in
  add('left', 1, 0, END + 1.2, 9.6); add('right', 0, 3, END + 21.5, 9.2); add('left', 2, 4, END - 47, 10.2);
  if (QUALITY.bloom) { add('right', 0, 1, 24, 9.8); add('left', 1, 7, END - 98, 9.9); add('right', 2, 6, END - 58, 9.0); }
  add('enter', 2, 1, END + 14.5, 8.6);
  /** Metres along the lane a car is in, or null while it is on the plot. The lane next to the footpath is shared by the cars that pass, turn in and come out. */
  const along = (c, lane) => { if (!c.car.visible) return null; if (lane === 'left' || !c.visits) return (c.line === 'left') === (lane === 'left') ? c.at : null; const p = c.car.position; return NEAR_LANE - p.z < (c.line === 'enter' ? 3.4 : 1.6) ? END + p.x : null; };
  const laneOf = (c) => (c.line === 'left' ? 'left' : 'right'), free = (c, from, to) => !list.some((o) => { if (o === c) return false; const m = along(o, laneOf(c)); return m !== null && m > from && m < to; });
  /** The next metres of a car that turns in or comes out; people keep off them while it moves, and it stops for whoever is on them. */
  const spot = new THREE.Vector3(), ahead = (c) => { const out = []; if (c.visits && c.car.visible && !(c.wait > 0)) for (let d = 0; d < 8; d += 0.8) { LINES[c.line].at(c.at + d, spot, way); out.push({ d, x: spot.x, z: spot.z }); } return out; };
  function place(c) { LINES[c.line].at(c.at, c.car.position, way); c.car.rotation.y = Math.atan2(way.x, way.z) + (c.line === 'back' ? Math.PI : 0); c.car.userData.drive(c.metres); }
  function update(dt) {
    if (reducedMotion) return; dt = Math.min(dt, 0.1);
    for (const c of list) {
      if (c.wait > 0) {
        c.wait -= dt; if (c.wait <= 0 && !c.parked && !free(c, -1, 16)) c.wait = 0.5; // another car has just started here
        c.car.visible = c.wait <= 0 || !!c.parked; if (c.wait > 0) continue; if (c.visits) { c.line = NEXT[c.line]; c.at = 0; } c.parked = false;
      }
      const line = LINES[c.line], mine = along(c, laneOf(c));
      let want = c.base * (1 - Math.min(0.72, line.bendAt(c.at) * 5.5)); if (c.visits && c.line === 'enter' && c.at > END + 6) want = Math.min(want, 3.4); if (c.line === 'back') want = 1.7; if (c.line === 'leave' && c.at < 14) want = Math.min(want, 3);
      if (c.visits && c.line !== 'leave') want = Math.min(want, 0.35 + (line.length - c.at) * 0.7);
      if (mine !== null) for (const o of list) { const m = o === c ? null : along(o, laneOf(c)); if (m !== null && m > mine && m - mine < 26) want = Math.min(want, Math.max(0, (m - mine - 6.6) * 0.75)); }
      if (c.line === 'leave' && c.at < 7 && !free(c, END - 34, END + 24)) want = Math.min(want, Math.max(0, (6.4 - c.at) * 0.9)); // gives way at the gate
      const next = ahead(c); c.moves = c.speed > 0.25 ? next : [];
      for (const w of api.walkers()) for (const q of next) if (q.d > 2.3 && Math.hypot(w.x - q.x, w.z - q.z) < 1.35) want = Math.min(want, Math.max(0, (q.d - 3.4) * 1.2));
      c.speed += Math.max(-6 * dt, Math.min(2.2 * dt, want - c.speed)); c.at += c.speed * dt; c.metres += c.speed * dt * (c.line === 'back' ? -1 : 1);
      if (c.at >= line.length - 0.05) { c.at = c.visits ? line.length : 0; c.wait = c.visits ? PAUSE[c.line] : 1 + Math.abs(Math.sin(c.metres)) * 7; c.parked = c.visits && c.line !== 'leave'; c.car.visible = c.parked; c.speed = 0; }
      place(c);
    }
  }
  list.forEach(place);
  const api = { group, update, list, lines: LINES, walkers: () => [] };
  return api;
}
