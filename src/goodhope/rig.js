import * as THREE from 'three';
import { isWeak } from '../hero/tier.js';
import { CONFIG, lens } from './config.js';

/**
 * The camera. Two ways of moving it:
 *  - `orbit`: around a point, for the views from outside and of the opened floor (drag = turn, wheel or pinch = nearer, right button or two fingers = move)
 *  - `eye`: standing somewhere and looking round, for the walk and the rooms (drag = look, W A S D or arrow keys or the joystick = walk)
 * A `view` is { pos, target, fov, shift }: positions in three.js axes, fov = vertical angle at 16 : 9, shift = picture moved up by this share of its width.
 */
const V = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(...a)), ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), TAU = Math.PI * 2;
const reducedMotion = isWeak() || matchMedia('(prefers-reduced-motion: reduce)').matches; // on the weakest devices a flight would be three or four blurred pictures

/** A view given in the numbers of the design pictures: x along the front, y into the plot, z up; lens in mm. */
export const fromPlan = ({ pos: p, target: t, mm, shift = 0, ...more }) => ({ pos: new THREE.Vector3(p[0], p[2], -p[1]), target: new THREE.Vector3(t[0], t[2], -t[1]), fov: lens(mm), shift, ...more });

export function createRig({ camera, dom, size, walkable }) {
  const state = { mode: 'orbit', pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: CONFIG.camera.fov, shift: 0, yaw: 0, pitch: 0 };
  const want = { yaw: 0, pitch: 0, dist: 0, target: new THREE.Vector3() }, now = { yaw: 0, pitch: 0, dist: 1 }; // orbit, in polar numbers
  const limits = { minPitch: 0.02, maxPitch: 1.5, minDist: 8, maxDist: 150, floor: 1.1, box: null, area: null };
  const eye = { at: new THREE.Vector3(), yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, move: new THREE.Vector2(), speed: 2.6, height: 1.6, vel: new THREE.Vector2(), ground: 0, steps: 0 };
  const aim = { shift: 0 }; // where the picture's upward move is going
  const keys = new Set(), listeners = new Set(), joy = new THREE.Vector2(); let flight = null, glide = null, idle = 0, touched = false;
  const say = (what) => listeners.forEach((fn) => fn(what));

  // ---- between places and polar numbers ----
  const polar = (pos, target) => { const d = pos.clone().sub(target), r = d.length(); return { dist: r, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y / r) }; };
  const place = ({ yaw, pitch, dist }, target, out) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
  const near = (a, b) => a + (((b - a) % TAU) + TAU * 1.5) % TAU - Math.PI; // b's angle, by the short way from a

  function apply() {
    const { w, h } = size(), aspect = w / h;
    camera.aspect = aspect;
    // wide screens keep the height of the picture; upright ones widen it so that the width does not get too small
    const base = Math.tan(THREE.MathUtils.degToRad(state.fov) / 2), across = base * (16 / 9), least = across * (state.mode === 'orbit' ? 0.62 : 0.50); camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.min(Math.max(base, least / aspect), 1.15)));
    camera.position.copy(state.pos);
    if (state.mode === 'orbit') camera.lookAt(state.target); else camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ');
    if (Math.abs(state.shift) > 1e-4) camera.setViewOffset(w, h, 0, -state.shift * w * Math.min(1, 1.78 / aspect * 0.8 + 0.2), w, h); else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  const angles = (pos, target) => { const d = target.clone().sub(pos); return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) }; };

  function settle(view) { // take a view over as the present state
    state.pos.copy(view.pos); state.target.copy(view.target); state.fov = view.fov; state.shift = aim.shift = view.shift ?? 0;
    if (state.mode === 'orbit') { Object.assign(now, polar(state.pos, state.target)); Object.assign(want, now); want.target = state.target.clone(); }
    else { const a = angles(view.pos, view.target); eye.at.copy(view.pos); state.yaw = eye.yaw = eye.wantYaw = a.yaw; state.pitch = eye.pitch = eye.wantPitch = a.pitch; }
  }

  /** Fly (or jump, with seconds = 0) to a view. `mode` = 'orbit' or 'eye'. Resolves when there. */
  function go(view, { mode = state.mode, seconds = 2.2, arc = 0 } = {}) {
    const to = { ...view, pos: V(view.pos), target: V(view.target), fov: view.fov ?? state.fov, shift: view.shift ?? 0 }; flight?.done(false); flight = glide = null; eye.vel.set(0, 0);
    if (!seconds || reducedMotion) { state.mode = mode; settle(to); apply(); say('arrive'); return Promise.resolve(true); }
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ')), from = { pos: state.pos.clone(), target: state.mode === 'orbit' ? state.target.clone() : state.pos.clone().addScaledVector(dir, 6), fov: state.fov, shift: state.shift, mode: state.mode };
    return new Promise((done) => { flight = { from, to, mode, seconds, arc, t: 0, done: (ok) => { flight = null; done(ok); } }; });
  }
  const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), rel = new THREE.Vector3();
  function fly(dt) {
    const f = flight; f.t = Math.min(1, f.t + dt / f.seconds); const k = ease(f.t);
    p2.lerpVectors(f.from.target, f.to.target, k);
    if (f.from.mode === 'orbit' && f.mode === 'orbit') { // round the building instead of through it
      const a = polar(f.from.pos, f.from.target), b = polar(f.to.pos, f.to.target); b.yaw = near(a.yaw, b.yaw); const turn = Math.abs(b.yaw - a.yaw) / Math.PI;
      place({ yaw: a.yaw + (b.yaw - a.yaw) * k, pitch: a.pitch + (b.pitch - a.pitch) * k + Math.sin(Math.PI * k) * 0.10 * turn, dist: Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * k) * (1 + Math.sin(Math.PI * k) * 0.18 * turn) }, p2, p1);
    } else { p1.lerpVectors(f.from.pos, f.to.pos, k); p1.y += Math.sin(Math.PI * k) * f.arc; }
    state.pos.copy(p1); state.target.copy(p2); state.fov = f.from.fov + (f.to.fov - f.from.fov) * k; state.shift = (f.from.shift ?? 0) + ((f.to.shift ?? 0) - (f.from.shift ?? 0)) * k;
    if (f.t < 1) { state.mode = 'orbit'; return; } // while flying the camera looks at the moving target
    state.mode = f.mode; settle(f.to); f.done(true); say('arrive');
  }

  // ---- walking ----
  const taken = (x, z) => { const there = walkable?.blocked?.(x, z); return there ? (there & ~walkable.blocked(eye.at.x, eye.at.z)) !== 0 : false; }; // a car (1) or somebody (2) is there; whoever got into the way of one can still step out
  const free = (x, z) => (!walkable || !walkable.at || walkable.at(x, z) !== null) && !taken(x, z);
  function step(dx, dz) { // slides along walls
    const a = eye.at; let moved = false;
    if (!free(a.x, a.z) && walkable.snap) { // some rooms are shown from closer to a wall than one can stand: to the nearest free spot first
      const q = walkable.snap(a.x, a.z), d = q ? Math.hypot(q.x - a.x, q.z - a.z) : 0, k = d ? Math.min(1, Math.hypot(dx, dz) / d) : 0; if (q) { a.x += (q.x - a.x) * k; a.z += (q.z - a.z) * k; return true; }
    }
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let i = 0; i < n; i++) { const x = a.x + dx / n, z = a.z + dz / n; if (free(x, z)) { a.x = x; a.z = z; moved = true; } else if (free(x, a.z)) { a.x = x; moved = true; } else if (free(a.x, z)) { a.z = z; moved = true; } }
    return moved;
  }
  function walk(dt) {
    const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + joy.y, side = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + joy.x, turn = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0);
    if (f || side || turn) { glide = null; if (!touched) { touched = true; say('move'); } }
    eye.wantYaw -= turn * dt * 1.5; const len = Math.hypot(f, side), k = len > 1 ? 1 / len : 1, v = eye.speed * (keys.has('shift') ? 1.9 : 1);
    const s = Math.sin(eye.yaw), c = Math.cos(eye.yaw), tx = (-s * f + c * side) * k * v, tz = (-c * f - s * side) * k * v, e = 1 - Math.exp(-dt * 9); eye.vel.x += (tx - eye.vel.x) * e; eye.vel.y += (tz - eye.vel.y) * e;
    if (glide) { // a ring on the ground was chosen: walk there along the way that was found
      let left = glide.speed * dt; eye.steps += left; while (left > 0 && glide.path.length) {
        const q = glide.path[0], dx = q.x - eye.at.x, dz = q.z - eye.at.z, d = Math.hypot(dx, dz), go = Math.min(left, d, 0.2), k = go < d ? go / d : 1, x = eye.at.x + dx * k, z = eye.at.z + dz * k;
        if (taken(x, z)) { glide.path.length = 0; glide.yaw = glide.pitch = undefined; break; } eye.at.x = x; eye.at.z = z; left -= go; if (k === 1) glide.path.shift();
      }
      if (glide.path.length && glide.turn) { const q = glide.path[Math.min(glide.path.length - 1, 3)], yaw = Math.atan2(-(q.x - eye.at.x), -(q.z - eye.at.z)); if (Math.hypot(q.x - eye.at.x, q.z - eye.at.z) > 0.4) eye.wantYaw += (near(eye.wantYaw, yaw) - eye.wantYaw) * (1 - Math.exp(-dt * 1.6)); }
      if (!glide.path.length) { const g = glide; glide = null; if (g.yaw !== undefined) eye.wantYaw = near(eye.wantYaw, g.yaw); if (g.pitch !== undefined) eye.wantPitch = g.pitch; g.done?.(true); say('arrive'); }
      if (glide?.fov) { let rest = 0; glide.path.reduce((a, b) => { rest += Math.hypot(b.x - a.x, b.z - a.z); return b; }, eye.at); if (rest < 1.6) { const k = 1 - Math.exp(-dt * 2.5); state.fov += (glide.fov - state.fov) * k; aim.shift = glide.shift ?? 0; } }
    } else if (eye.vel.lengthSq() > 1e-5) { if (step(eye.vel.x * dt, eye.vel.y * dt)) eye.steps += eye.vel.length() * dt; }
    const g = walkable?.at?.(eye.at.x, eye.at.z); if (g !== null && g !== undefined) eye.ground += (g - eye.ground) * (1 - Math.exp(-dt * 8));
    const e2 = 1 - Math.exp(-dt * 14); eye.yaw += (eye.wantYaw - eye.yaw) * e2; eye.pitch += (eye.wantPitch - eye.pitch) * e2;
    const bob = reducedMotion ? 0 : Math.sin(eye.steps * 3) * 0.01 * Math.min(1, eye.vel.length() / 1.2 + (glide ? 1 : 0));
    if (walkable) eye.at.y = eye.ground + eye.height + bob;
    state.pos.copy(eye.at); state.yaw = eye.yaw; state.pitch = eye.pitch; if (eye.vel.lengthSq() > 0.01 || drag) aim.shift = 0; state.shift += (aim.shift - state.shift) * (1 - Math.exp(-dt * 1.4));
  }
  /** Walk to a spot on the ground; `path` = list of points from the way finder. */
  function walkTo(path, { yaw, pitch, speed, turn = true, fov, shift } = {}) {
    let length = 0; path.reduce((a, b) => { length += Math.hypot(b.x - a.x, b.z - a.z); return b; }, eye.at);
    glide?.done?.(false); return new Promise((done) => { glide = { path: path.map((p) => ({ x: p.x, z: p.z })), yaw, pitch, turn, fov, shift, speed: speed ?? Math.min(10, Math.max(2.2, length / 2.6)), done }; });
  }

  // ---- orbit ----
  function orbit(dt) {
    const L = limits; want.pitch = THREE.MathUtils.clamp(want.pitch, L.minPitch, L.maxPitch); want.dist = THREE.MathUtils.clamp(want.dist, L.minDist, L.maxDist); if (L.area) want.target.clamp(L.area.min, L.area.max);
    const e = 1 - Math.exp(-dt * 7); now.yaw += (want.yaw - now.yaw) * e; now.pitch += (want.pitch - now.pitch) * e; now.dist *= Math.exp((Math.log(want.dist) - Math.log(now.dist)) * e); state.target.lerp(want.target, e);
    place(now, state.target, state.pos);
    if (L.box) { // stay out of the building: move back along the line of sight
      rel.copy(state.pos).sub(state.target).normalize(); let guard = 0; while (L.box.containsPoint(state.pos) && guard++ < 80) { state.pos.addScaledVector(rel, 0.4); now.dist += 0.4; want.dist = Math.max(want.dist, now.dist); }
    }
    if (state.pos.y < L.floor) state.pos.y = L.floor;
  }

  // ---- pointer, wheel, keys ----
  const points = new Map(); let drag = null, pinch = null, travel = 0;
  const turnBy = (dx, dy) => {
    const h = size().h; if (state.mode === 'orbit') { want.yaw -= (dx / h) * 2.6; want.pitch += (dy / h) * 2.2; }
    else { const k = (THREE.MathUtils.degToRad(camera.fov) / h) * 1.15; eye.wantYaw += dx * k; eye.wantPitch = THREE.MathUtils.clamp(eye.wantPitch + dy * k, -1.25, 1.25); }
  };
  const panBy = (dx, dy) => {
    if (state.mode !== 'orbit') return; const k = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * now.dist) / size().h, s = Math.sin(now.yaw), c = Math.cos(now.yaw), up = Math.sin(now.pitch);
    want.target.x += -dx * k * c - dy * k * s * up; want.target.z += dx * k * s - dy * k * c * up; want.target.y += dy * k * Math.cos(now.pitch);
  };
  const busy = () => flight || api.locked;
  function down(e) {
    if (e.target.closest?.('button, a, input, [data-ui]')) return; points.set(e.pointerId, { x: e.clientX, y: e.clientY }); dom.setPointerCapture?.(e.pointerId); travel = points.size > 1 ? 99 : 0; idle = 0;
    drag = { button: e.button, shift: e.shiftKey || e.ctrlKey }; if (points.size === 2) { const [a, b] = [...points.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  }
  function move(e) {
    const p = points.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; travel += Math.abs(dx) + Math.abs(dy); if (busy()) return;
    if (travel > 5 && !touched) { touched = true; say('move'); }
    if (points.size === 2 && pinch) { const [a, b] = [...points.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; if (state.mode === 'orbit') { want.dist *= pinch.d / Math.max(d, 1); panBy(x - pinch.x, y - pinch.y); } else zoom(pinch.d / Math.max(d, 1)); pinch = { d, x, y }; return; }
    if (state.mode === 'orbit' && (drag?.button === 2 || drag?.button === 1 || drag?.shift)) panBy(dx, dy); else turnBy(dx, dy);
  }
  function up(e) { if (!points.delete(e.pointerId)) return; pinch = null; if (!points.size) { if (travel < 6 && e.type === 'pointerup') say({ tap: [e.clientX, e.clientY] }); drag = null; } }
  function zoom(k) { if (state.mode === 'orbit') want.dist *= k; else state.fov = THREE.MathUtils.clamp(state.fov * k, 24, 74); idle = 0; }
  dom.addEventListener('pointerdown', down); dom.addEventListener('pointermove', move); dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up); dom.addEventListener('contextmenu', (e) => e.preventDefault());
  dom.addEventListener('wheel', (e) => { if (!api.wheel || busy()) return; e.preventDefault(); zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -240, 240) * 0.0011)); }, { passive: false });
  const typing = (e) => e.target.closest?.('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey;
  addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (!api.keys || typing(e) || !['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) return; if (k !== 'shift') e.preventDefault(); keys.add(k); });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); points.clear(); drag = null; });

  /** Arrow keys turn the model in the outside views. */
  function keyTurn(dt) { const x = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0), y = (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0); if (x || y) { want.yaw += x * dt * 0.9; want.pitch += y * dt * 0.6; idle = 0; } }

  const api = {
    state, limits, eye, joy, keys: true, wheel: true, locked: false, spin: 0, go, walkTo, zoom, apply, get flying() { return !!flight; }, get gliding() { return !!glide; }, get busy() { return !!(flight || glide || drag || keys.size || joy.lengthSq()); },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, stop() { glide?.done?.(false); glide = null; eye.vel.set(0, 0); }, setWalkable(w) { walkable = w; },
    view: () => ({ pos: state.pos.clone(), target: state.target.clone(), fov: state.fov, shift: state.shift, yaw: state.mode === 'orbit' ? now.yaw : state.yaw }),
    update(dt) {
      dt = Math.min(dt, 0.1); idle += dt;
      if (flight) fly(dt); else if (state.mode === 'orbit') { keyTurn(dt); if (api.spin && idle > 6 && !drag && !reducedMotion) want.yaw += api.spin * dt; orbit(dt); } else walk(dt);
      apply();
    },
  };
  return api;
}
