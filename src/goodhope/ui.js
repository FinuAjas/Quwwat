import * as THREE from 'three';
import { floorHeight } from './config.js';
import { FLATS, FLOORS, LOBBY, place, roomAt } from './plan.js';
import { WALK, roomView, roomViews } from './views.js';
import { fromPlan } from './rig.js';
import { createRings } from './rings.js';
import { exits, flatPlan, plotPlan } from './smallplans.js';
import { ICON } from './icons.js';

const { clamp } = THREE.MathUtils;

/**
 * Everything a visitor can press or read on top of the 3D model: labels in the scene, rings on the ground, the small
 * plans, floor and flat buttons, the joystick on phones, the buttons at the right edge. It only talks to `tour` (where
 * the visitor is) and `rig` (the camera); the tabs and thumbnails at the bottom are in dock.js.
 */
const make = (tag, cls, html = '') => { const el = document.createElement(tag); el.className = cls; el.innerHTML = html; return el; };
const touch = matchMedia('(pointer: coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Is the pointer on this element? (never true for a click by keyboard) */
const within = (el, { clientX: x, clientY: y }) => { const b = el.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom; };
const DOOR = { pos: [15.2, -6.0, 1.62], target: [15.0, 3, 1.62], mm: 20, shift: 0.05 }, SIDE = { pos: [32.3, -7.4, 1.62], target: [24, 6, 2.6], mm: 18, shift: 0.05 };
// stops on the way round the building: x along the front, y into the plot
const STOPS = [[7.84, -3.51], [11.85, -2.6], [18.2, -3.35], [24.5, -3.9], [30.8, -4.6], [32.6, 0.5], [32.6, 6], [32.4, 11.5], [32.0, 17], [27, 19], [21, 19], [14.5, 19], [8, 19], [2, 18.8], [-4.6, 17.4], [-6.0, 12], [-6.1, 6.5], [-5.8, 1.2], [-3.6, -3.6], [2.4, -4.4], [8.6, -7.2]];

export function createUi({ hero, stage, app, dock }) {
  const { tour, rig, camera, renderer, scene, map } = app, layer = make('div', 'labels'), rings = createRings({ scene, renderer }); stage.append(layer);
  const size = () => [stage.clientWidth || innerWidth, stage.clientHeight || innerHeight], v = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // ---- fade between places that cannot be walked ----
  const veil = make('div', 'veil'), note = make('p', 'hero__note'); veil.setAttribute('aria-hidden', 'true'); note.setAttribute('role', 'status'); note.hidden = true; stage.append(veil); hero.append(note);
  let covered = 0;
  tour.veil = async (change) => {
    covered++; veil.classList.add('is-on'); if (!still) await wait(260); try { await change(); await app.perf.arrive(() => app.draw()); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); } finally { if (!--covered) veil.classList.remove('is-on'); }
  };
  let noteTimer = 0; const status = (text, seconds = 0) => { clearTimeout(noteTimer); note.textContent = text; note.hidden = !text; if (seconds) noteTimer = setTimeout(status, seconds * 1000, ''); }; // `seconds`: then it goes away by itself

  // ---- labels in the scene ----
  let pins = [];
  function addPin({ at, text, sub, icon, go, onPick, when = () => true, flat }) {
    const el = make('button', flat ? 'flat' : `pin ${go ? 'pin--go' : ''}`, flat ? `<b>${text}</b><span>${sub}</span>` : `<span class="pin__label">${icon ? ICON[icon] : ''}${text}</span><span class="pin__stem"></span><span class="pin__dot"></span>`);
    el.type = 'button'; layer.append(el); const pin = { el, onPick, at: new THREE.Vector3(...at), when, flat, shown: null, crowd: false, was: 0, x: NaN, y: NaN }; pins.push(pin);
    const hit = (p, e) => p.shown && !p.under && !p.crowd && !p.flat && within(p.el.firstElementChild, e); // the button is a rectangle: where its label has moved aside, one may see another one
    el.addEventListener('click', (e) => ((!hit(pin, e) && pins.find((p) => hit(p, e))) || pin).onPick()); return pin;
  }
  const bar = hero.querySelector('.dock'), down = hero.querySelector('.hero__down'), words = document.createRange(), title = [...hero.querySelectorAll('.hero__logo, .hero__lead')], box = (el) => { if (!el.matches('.hero__lead')) return el.getBoundingClientRect(); words.selectNodeContents(el); return words.getBoundingClientRect(); };
  // no labels half under a panel, the buttons or the header, or across the name of the building; the bar at the bottom may cover the foot of a label (stem and dot)
  const header = [...document.querySelectorAll('.nav__brand, .nav__links, .nav__cta, .nav__toggle')];
  let taken = []; const measure = () => {
    const o = stage.getBoundingClientRect(), pin = pins.find((p) => !p.flat)?.el, foot = pin ? pin.offsetHeight - pin.firstElementChild.offsetHeight : 36;
    taken = [where, look, here, controls, bar, down, ...(hero.dataset.mode === 'outside' ? title : []), ...(document.fullscreenElement ? [] : header)].filter((el) => el.offsetParent !== null && el.offsetWidth && getComputedStyle(el).visibility !== 'hidden').map((el) => {
      const b = box(el), up = header.includes(el) ? 0 : o.top; /* the header does not move with the page, and the model is at the top of it */ return { left: b.left - o.left, right: b.right - o.left, top: b.top - up, bottom: b.bottom - up, foot: el === bar ? foot : 0 };
    });
  };
  // Two labels in the same place move aside, each as far as its stem reaches; where that is not enough, only the nearer one stays.
  const shown = [], apart = (a, b) => Math.abs(a.y - b.y) > a.tall + 3, side = (a, b) => (b.x >= a.x ? 1 : -1), room = (p, s) => (s > 0 ? p.hi - p.dx : p.dx - p.lo), need = (a, b) => a.half + b.half + 6;
  const push = (p, by) => { const to = clamp(p.dx + by, p.lo, p.hi), rest = by - (to - p.dx); p.dx = to; return rest; };
  function spread() {
    shown.sort((a, b) => a.far - b.far); for (let i = 0; i < shown.length; i++) {
      const p = shown[i], crowd = shown.slice(0, i).some((q) => { if (q.crowd || apart(q, p)) return false; const s = side(q, p); return s * (p.x - q.x) + room(q, -s) + room(p, s) < need(q, p) + (p.crowd ? 6 : 0); });
      if (crowd !== p.crowd) { p.crowd = crowd; p.el.classList.toggle('is-crowded', crowd); }
    }
    for (let round = 0; round < 3; round++) for (let i = 1; i < shown.length; i++) for (let j = 0; j < i; j++) {
      const a = shown[j], b = shown[i]; if (a.crowd || b.crowd || apart(a, b)) continue; const s = side(a, b), lack = need(a, b) - s * (b.x + b.dx - a.x - a.dx); if (lack <= 0) continue;
      const left = push(a, -s * lack / 2), right = push(b, s * lack / 2); if (left) push(b, -left); if (right) push(a, -right);
    }
  }
  const beside = (p, y, b) => y - p.high + p.tall > b.top && y - p.high < b.bottom + 3; // are the words of `p` at the height of this box?
  /** Would the label of `p` lie over this box of `taken`? Its words must not, and neither its stem and dot. */
  const meets = (p, x, y) => (b) => (beside(p, y, b) && x + p.dx + p.half + 6 > b.left && x + p.dx - p.half - 6 < b.right) || (!b.foot && x > b.left - 9 && x < b.right + 9 && y > b.top && y - p.high < b.bottom);
  function placePins() {
    const [w, h] = size(); shown.length = 0; for (const p of pins) {
      v.copy(p.at).project(camera); const on = v.z < 1 && Math.abs(v.x) < 1.02 && v.y < 1.0 && v.y > -1.02 && p.when(camera.position); if (on !== p.shown) { p.shown = on; p.el.classList.toggle('is-hidden', !on); p.el.tabIndex = on ? 0 : -1; }
      if (!on) continue; const x = Math.round((v.x * 0.5 + 0.5) * w * 2) / 2, y = Math.round((0.5 - v.y * 0.5) * h * 2) / 2;
      if (!p.flat) {
        const label = p.el.firstElementChild, half = p.half ||= label.offsetWidth / 2, most = Math.max(0, half - 3); p.tall ||= label.offsetHeight; p.high ||= p.el.offsetHeight; p.far = v.z;
        p.lo = clamp(half + 8 - x, -most, most); p.hi = Math.max(p.lo, clamp(w - half - 8 - x, -most, most)); p.dx = clamp(0, p.lo, p.hi); // at the edge of the screen the label moves in, its stem stays
      }
      const under = p.flat ? taken.some((b) => x > b.left - 14 && x < b.right + 14 && y > b.top + b.foot && y < b.bottom) : x < 9 || x > w - 9 || taken.some(meets(p, x, y)); if (under !== p.under) { p.under = under; p.el.classList.toggle('is-under', under); } if (x !== p.x || y !== p.y) { p.x = x; p.y = y; p.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, ${p.flat ? '-50%' : '-100%'})`; }
      if (p.flat || under) continue;
      for (const b of taken) if (beside(p, y, b)) { if (b.left > x) p.hi = Math.min(p.hi, b.left - p.half - 2 - x); else p.lo = Math.max(p.lo, b.right + p.half + 2 - x); } // when it makes room for another one, it stops there as well
      shown.push(p);
    }
    spread(); for (const p of shown) { const dx = Math.round(p.dx); if (dx !== p.was) { p.was = dx; p.el.firstElementChild.style.transform = dx ? `translateX(${dx}px)` : ''; } }
  }
  const BUILDING = new THREE.Box3(new THREE.Vector3(0.2, 0, -15.7), new THREE.Vector3(28.8, 19, -0.2)), hit = new THREE.Vector3();
  const clearView = (to) => (from) => { ray.ray.origin.copy(from); ray.ray.direction.copy(to).sub(from); const d = ray.ray.direction.length(); ray.ray.direction.divideScalar(d); return !(ray.ray.intersectBox(BUILDING, hit) && hit.distanceTo(from) < d); };
  /** From inside: is there no wall between the visitor and a door? All the way has to be in the same room; behind the lift only the passage is open. */
  const noWall = (flat, name, to) => (from) => { const dx = to[0] - from.x, dz = to[2] - from.z, d = Math.hypot(dx, dz); let wall = 0; for (let t = 0.3; t < d - 0.5; t += 0.25) { const x = from.x + (dx * t) / d, z = from.z + (dz * t) / d, at = roomAt(x, z); if ((flat === LOBBY ? x < 14.95 && z < -10.2 : !at || at[0] !== flat || at[1] !== name) && ++wall > 2) return false; } return true; }; // a corner that only cuts off part of the door does not count
  const throughPorch = (from) => { if (from.z < 0) return from.x > 11.5 && from.x < 17 && from.z > -2; const k = from.z / (from.z + 1.5), x = from.x + (15.2 - from.x) * k; return x > 11.7 && x < 16.8; }; // the door lies back between the two front rooms

  // ---- panels ----
  const seg = (list, label) => `<div><span>${label}</span><div class="seg" role="group" aria-label="${label}">${list.map(([k, short, long]) => `<button type="button" data-k="${k}" aria-label="${long}">${short}</button>`).join('')}</div></div>`;
  const floors = seg(FLOORS.map((n, i) => [i, i || 'G', i ? `${i}, ${n}` : n]), 'Floor'), flats = seg(FLATS.map((f, i) => [i, f.name.slice(-1), f.name]), 'Flat');
  const here = make('div', 'panel-glass minimap', '<h2>You are here</h2>'), plot = plotPlan(); here.append(plot.el);
  const keys = make('div', 'panel-glass keys', '<div class="keys__pad" aria-hidden="true"><i>W</i><i>A</i><i>S</i><i>D</i></div><p><b>Walk</b> with the arrow keys or W A S D<br><b>Look round</b> by dragging<br><b>Jump</b> by choosing a circle on the ground</p>');
  const look = make('div', 'panel-glass look', `<h2>Look inside</h2><p>The building opens at the floor you choose. Choose a flat to step in.</p><div class="stack">${floors}${flats}</div>`);
  const where = make('div', 'panel-glass where', `<h2></h2><div class="stack">${floors}${flats}</div><button type="button" class="where__all">${ICON.floor}See the whole floor</button>`), plan = flatPlan(); where.querySelector('h2').after(plan.el);
  const stick = make('div', 'stick', '<i></i>'); stick.setAttribute('aria-hidden', 'true');
  const live = make('p', 'sr-only'); live.setAttribute('aria-live', 'polite'); hero.append(here, keys, look, where, stick, live);
  for (const p of [here, keys, look, where]) p.dataset.ui = '';
  const mark = (panel, i, on) => panel.querySelectorAll('.seg')[i].querySelectorAll('button').forEach((b) => { const is = Number(b.dataset.k) === on; b.classList.toggle('is-active', is); b.setAttribute('aria-pressed', String(is)); });
  const press = (panel, i, fn) => panel.querySelectorAll('.seg')[i].addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) fn(Number(b.dataset.k)); });
  press(look, 0, (level) => tour.open(level)); press(look, 1, (flat) => tour.room(flat, 'living'));
  press(where, 0, (level) => tour.room(tour.state.flat, tour.state.room, { level })); press(where, 1, (flat) => tour.room(flat, tour.state.flat === LOBBY ? 'living' : tour.state.room)); where.querySelector('.where__all').addEventListener('click', () => tour.open(tour.state.level));

  // ---- joystick ----
  if (touch) {
    let id = null; const knob = stick.firstChild, move = (e) => { const b = stick.getBoundingClientRect(), r = b.width / 2; let x = (e.clientX - b.left - r) / r, y = (e.clientY - b.top - r) / r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } rig.joy.set(Math.abs(x) < 0.12 ? 0 : x, Math.abs(y) < 0.12 ? 0 : -y); knob.style.transform = `translate(calc(-50% + ${x * r * 0.62}px), calc(-50% + ${y * r * 0.62}px))`; };
    const end = (e) => { if (e.pointerId !== id) return; id = null; rig.joy.set(0, 0); knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e); e.preventDefault(); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); }); stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
  }

  // ---- buttons at the right edge ----
  const controls = hero.querySelector('.map-controls'), act = (name) => controls.querySelector(`[data-action="${name}"]`);
  const back = () => { const s = tour.state; if (s.mode === 'outside') tour.outside(s.view); else if (s.mode === 'walk') { rig.stop(); tour.walk({ at: walkStart(), seconds: 0 }); } else if (s.mode === 'opened') tour.open(s.level); else tour.room(s.flat, s.room, { force: true }); };
  const walkStart = () => (innerHeight > innerWidth ? WALK.phone : WALK.start);
  act('reset').addEventListener('click', back); act('zoom-in').addEventListener('click', () => rig.zoom(0.8)); act('zoom-out').addEventListener('click', () => rig.zoom(1.25));
  if (document.fullscreenEnabled) act('fullscreen').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : hero.requestFullscreen())?.catch?.((err) => console.info('Full screen is not available here:', err.message))); else act('fullscreen').hidden = true;
  act('layers').addEventListener('click', () => { const off = layer.classList.toggle('labels--off'); rings.show(!off); app.perf.ignoreFrame(); act('layers').setAttribute('aria-pressed', String(!off)); });

  // ---- wheel: turns into zoom once the visitor has touched the model, so that the page still scrolls ----
  const hint = make('div', 'zoom-hint', 'Click the model, then scroll to zoom'); stage.append(hint); let hintTimer = 0; rig.wheel = false; const dom = renderer.domElement;
  dom.addEventListener('pointerdown', () => { rig.wheel = true; hint.classList.remove('is-visible'); }); hero.addEventListener('pointerleave', () => { rig.wheel = false; });
  dom.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); else if (!rig.wheel) { hint.classList.add('is-visible'); clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.remove('is-visible'), 1600); } }, { capture: true, passive: false });
  dom.tabIndex = 0; dom.setAttribute('role', 'application'); dom.setAttribute('aria-label', 'Interactive 3D model of Good Hope Flats. Drag to look round, arrow keys or W A S D to turn or walk.');
  // keys only steer while the model is in use, never while somebody reads the page below or sees pictures in its place
  const inUse = () => !hero.matches('.is-static, .is-loading') && (document.activeElement === dom || hero.contains(document.activeElement) || (hero.matches(':hover') && scrollY < innerHeight * 0.4)); Object.defineProperty(rig, 'keys', { get: inUse, set() {} });

  // ---- choosing a spot on the ground ----
  const pointer = new THREE.Vector2(), at2 = (x, y) => { const b = dom.getBoundingClientRect(); return pointer.set(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2); };
  function ground(p) {
    const s = tour.state, inside = s.mode === 'room', walk = inside ? tour.roomMap : map; ray.setFromCamera(p, camera); plane.constant = -rig.eye.ground; if (!walk || !ray.ray.intersectPlane(plane, hit)) return null; let q = hit.clone(), y = walk.at(q.x, q.z);
    if (!inside && y !== null && Math.abs(y - rig.eye.ground) > 0.02) { plane.constant = -y; if (!ray.ray.intersectPlane(plane, hit)) return null; q = hit.clone(); y = walk.at(q.x, q.z); }
    const far = Math.hypot(q.x - rig.eye.at.x, q.z - rig.eye.at.z); if (y === null || far < 0.5 || far > (inside ? 9 : 24)) return null; if (inside) y = rig.eye.ground; else if (tour.blocked(q.x, q.z) || !clearView(v.set(q.x, y + 0.05, q.z))(camera.position)) return null; return { x: q.x, y, z: q.z, far };
  }
  function goTo(spot) {
    const inside = tour.state.mode === 'room', at = rig.eye.at, way = inside ? tour.roomMap.path(at, spot) : map.path(at, spot, tour.blocked) ?? map.path(at, spot); if (!way) return false; let length = 0; way.reduce((a, b) => { length += Math.hypot(b.x - a.x, b.z - a.z); return b; }, rig.eye.at);
    if (inside && !spot.sure && length > 1.4 * Math.hypot(spot.x - rig.eye.at.x, spot.z - rig.eye.at.z) + 0.6) return false; rig.walkTo(way, { turn: length > 2.2 }); return true; // behind a wall: that floor cannot really be seen
  }
  const standing = () => tour.state.mode === 'walk' || tour.state.mode === 'room';
  rig.on((e) => {
    if (!e.tap) return; const p = at2(...e.tap), s = tour.state; if (standing()) { const ring = rings.pick(p.x, p.y, camera, camera.aspect); if (ring) goTo({ ...ring, sure: true }); else { const g = ground(p); if (g) goTo(g); } } else if (s.mode === 'opened') { const r = under(p); if (r) tour.room(r[0], r[1] === 'stairs' ? 'lobby' : r[1]); }
  });
  function under(p) { ray.setFromCamera(p, camera); plane.constant = -(floorHeight(tour.state.level) + 0.4); return ray.ray.intersectPlane(plane, hit) ? roomAt(hit.x, hit.z) : null; }
  if (!touch) dom.addEventListener('pointermove', (e) => {
    if (e.buttons || rig.gliding) { rings.follow(null); return; } const p = at2(e.clientX, e.clientY); let hand = false; if (standing()) { const ring = rings.pick(p.x, p.y, camera, camera.aspect); const g = ring ? null : ground(p); if (app.perf.holds === null) { rings.highlight(ring); rings.follow(g, tour.state.mode === 'room' ? 0.2 : 0.3); } /* not worth a picture on the weakest devices */ hand = !!(ring || g); } else if (tour.state.mode === 'opened') { const r = under(p); hand = !!r; light(r ? r[0] : -1); } dom.style.cursor = hand ? 'pointer' : '';
  });
  dom.addEventListener('pointerleave', () => { rings.follow(null); light(-1); });
  const light = (flat) => pins.forEach((p) => { if (p.flat) p.el.classList.toggle('is-active', p.flat.n === flat); });

  // ---- what is shown where ----
  const enter = (level = 0) => tour.room(LOBBY, 'lobby', { level }), porch = [15.2, 2.35, -1.5], gate = new THREE.Vector3(32.1, 2.75, 8.4);
  let ringed = false;
  function dress(s) {
    const before = ringed; pins.forEach((p) => p.el.remove()); pins = []; rings.follow(null); let spots = [];
    if (s.mode === 'outside' || s.mode === 'walk') addPin({ at: porch, text: 'Go inside', icon: 'door', go: true, onPick: () => enter(0), when: throughPorch });
    if (s.mode === 'outside') addPin({ at: gate, text: 'Side gate', onPick: () => tour.walk({ at: fromPlan(SIDE) }), when: clearView(gate) });
    if (s.mode === 'walk') spots = STOPS.map(([x, y]) => ({ x, y: map.at(x, -y) ?? 0, z: -y, size: 0.52 }));
    if (s.mode === 'opened') {
      const y = floorHeight(s.level) + 1.85; [[6.9, 4.2], [22.4, 4.4], [6.9, 12.2], [21.9, 12.4]].forEach(([px, py], n) => addPin({ at: [px, y, -py], text: FLATS[n].name, sub: '2 bedrooms', flat: { n }, onPick: () => tour.room(n, 'living') }));
      addPin({ at: [14.0, floorHeight(s.level) + 1, -6.3], text: 'Lift lobby', onPick: () => enter(s.level) });
    }
    if (s.mode === 'room') {
      const y = floorHeight(s.level); for (const e of exits(s.flat, s.room)) { const at = place(e.flat === LOBBY || s.flat === LOBBY ? s.flat : e.flat, ...e.at, s.level); addPin({ at, text: e.text, icon: e.icon, go: true, onPick: () => tour.room(e.flat, e.room), when: noWall(s.flat, s.room, at) }); }
      if (s.flat === LOBBY && s.level === 0) addPin({ at: [15.62, y + 1.6, -1.7], text: 'Go outside', icon: 'door', go: true, onPick: () => tour.walk({ at: fromPlan({ ...DOOR, pos: [15.2, -2.6, 1.62], target: [11, -14, 1.5] }) }) });
      const stops = Object.entries(roomViews(s.flat)).filter(([k]) => k !== s.room).map(([, r]) => r.eye); if (s.flat !== LOBBY) stops.push(FLATS[s.flat].side === 'L' ? [5.61, 3.95] : [5.95, 3.95]); else stops.push([14.2, 7.4]);
      spots = stops.map(([a, b]) => { const [x, , z] = place(s.flat, a, b); return { x, y, z, size: 0.3 }; });
    }
    rings.set(spots); ringed = spots.length > 0; if (ringed || before) app.perf.ignoreFrame(); // the weakest devices do not draw a resting view again by themselves
  }
  let drawn = '';
  function change(s) {
    hero.dataset.mode = s.mode; hero.classList.toggle('in-lobby', s.mode === 'room' && s.flat === LOBBY); const key = [s.mode, s.level, s.flat, s.room].join(); if (key !== drawn) { drawn = key; dress(s); }
    mark(look, 0, s.level); mark(look, 1, -1); mark(where, 0, s.level); mark(where, 1, s.flat); if (s.mode === 'room') { plan.show(s.flat); where.querySelector('h2').textContent = `${s.flat === LOBBY ? 'Lift lobby' : FLATS[s.flat].name}, ${FLOORS[s.level].toLowerCase()}`; }
    dock.set(s); measure(); placePins(); live.textContent = s.mode === 'outside' ? '' : s.mode === 'walk' ? 'Walking around the building' : s.mode === 'opened' ? `${FLOORS[s.level]}, seen from above` : `${roomViews(s.flat)[s.room]?.name ?? 'Bathroom'}, ${where.querySelector('h2').textContent}`;
  }
  tour.on(change); change({ ...tour.state }); addEventListener('resize', measure);

  // ---- the key help goes away once it has been used ----
  let used = 0, before = null;
  function learn(dt) { if (used < 0 || tour.state.mode !== 'walk') return; const here_ = rig.eye.at.x + rig.eye.at.z * 7 + rig.eye.yaw; if (before !== null && Math.abs(here_ - before) > 1e-4) used += dt; before = here_; if (used > 6) { used = -1; keys.classList.add('is-learnt'); } }

  function update(dt) {
    const s = tour.state; placePins(); rings.update(rig.eye.at, s.mode === 'room' ? 8 : 26); if (!standing()) return; learn(dt); (s.mode === 'walk' ? plot : plan).set(rig.eye.at, rig.eye.yaw);
  }
  return { update, status, rings, get pins() { return pins; }, goTo, ground };
}
