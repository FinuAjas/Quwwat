import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { DESKTOP_ZOOM, isNarrowView } from './config.js';

// The places by id (from the GLB: userData.hotspotId): name, and 1 = its label shows from the aerial view, 2 = only when the camera is
// closer. Where two labels would cover each other and cannot move apart, the one that stands first here stays.
const PLACES = {
  'main-building': ['Convention Centre', 1],
  'swimming-pool': ['Swimming Pool', 1],
  amphitheater: ['Amphitheatre', 1],
  'recreation-zone': ["Children's Play Area", 1],
  'prayer-hall': ['Prayer Hall', 1],
  parking: ['Visitor Parking', 2],
  'gate-south': ['Nellamkandi Gate', 2],
  'gate-west': ['West Pergola Gate', 2],
};

const FAR = { 1: 520, 2: 230 }; // label visible below this camera distance, by priority (authored camera distances)
const FADE = 60;                // metres over which labels fade out
const NEAR = [10, 16];          // and nearer than this they go away: one is already there
const PILL = 34, EDGE = 8, GAP = 6, GIVE = 30, OVER = 46; // pixels: height of a pill with some air, distance to the edge of the screen and between two pills, how far one makes room for a less important one, how far that of the chosen place goes on below its dot
// Desktop presets sit DESKTOP_ZOOM times closer than authored (config.js): scale the distances the same way, so the
// same labels show at each preset as on the authored framing.

/** Is the pointer on this element? (never true for a click by keyboard) */
const within = (el, { clientX: x, clientY: y }) => { const b = el.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * HTML labels pinned to the GLB's `Hotspot_<id>` anchors (CSS2DRenderer). A click on one flies to its place (hotspots.js).
 */
export function createLabels({ scene, camera, stage, hero, hotspots, onResize }) {
  const css = new CSS2DRenderer();
  css.domElement.className = 'labels';
  stage.appendChild(css.domElement);
  onResize((w, h) => css.setSize(w, h));

  // ---------- labels ----------
  const touch = matchMedia('(hover: none)');
  const labels = hotspots.spots.map((spot) => {
    const [name, priority] = PLACES[spot.id] ?? [spot.title, 2];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pin is-hidden';
    el.style.opacity = '0'; // until the first picture is there, see update()
    el.innerHTML = `<span class="pin__label">${esc(name)}</span><span class="pin__stem"></span><span class="pin__dot"></span>`;
    el.setAttribute('aria-label', `Go to ${name}`);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      // The button is a rectangle. Where its own pill has moved aside, another one may be seen; beside its thin stem one sees, and on a touch screen means, what is behind it.
      const pill = el.firstElementChild.getBoundingClientRect(), dot = el.lastElementChild.getBoundingClientRect(), other = !within(el.firstElementChild, e) && labels.find((l) => !l.el.classList.contains('is-hidden') && within(l.el.firstElementChild, e));
      const beside = touch.matches && e.clientY > pill.bottom + 6 && Math.abs(e.clientX - (dot.left + dot.right) / 2) > 16;
      hotspots.select((other ? other.spot : (beside && hotspots.at(e.clientX, e.clientY)) || spot).id);
    });
    css.domElement.appendChild(el); // at once, so its size is known before it shows for the first time
    const obj = new CSS2DObject(el);
    obj.center.set(0.5, 1); // stem tip sits on the anchor
    obj.position.copy(spot.anchor);
    scene.add(obj);
    return { spot, el, obj, priority, order: Object.keys(PLACES).indexOf(spot.id), w: 120, h: PILL, tall: 50, at: 0, x: 0, y: 0 }; // w, tall: the size until it is measured
  });
  let chosen = null;
  /** Order of importance, for labels that would cover each other: first the chosen place, whose label lights up with it. */
  function choose(id) {
    chosen = id;
    labels.sort((a, b) => (b.spot.id === id) - (a.spot.id === id) || a.priority - b.priority || a.order - b.order);
    for (const l of labels) l.el.classList.toggle('is-selected', l.spot.id === id);
  }
  choose(null);
  hero.addEventListener('hotspot:select', (e) => choose(e.detail.id));
  hero.addEventListener('hotspot:clear', () => choose(null));

  // ---------- label visibility toggle (map "layers" button) ----------
  let showLabels = true;
  try { showLabels = localStorage.getItem('mc-labels') !== 'off'; } catch { /* storage unavailable */ }
  const applyToggle = () => {
    css.domElement.classList.toggle('labels--off', !showLabels);
    hero.querySelector('[data-action="layers"]')?.setAttribute('aria-pressed', String(showLabels));
  };
  hero.addEventListener('labels:toggle', () => {
    showLabels = !showLabels;
    try { localStorage.setItem('mc-labels', showLabels ? 'on' : 'off'); } catch { /* ignore */ }
    applyToggle();
  });
  applyToggle();

  // ---------- what already covers the picture: the menu, the map buttons, the logo, the arrow and the small pictures ----------
  const covers = [document.querySelector('.nav'), ...hero.querySelectorAll('.map-controls, .shots, .hero__logo, .hero__down')].filter(Boolean);
  let taken = [], top = 0, measured = 0; // top: where the menu ends
  function measure() { // now and then, because the page may still be arranging itself
    const o = stage.getBoundingClientRect(); measured = performance.now();
    taken = covers.map((el) => el.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => ({ x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }));
    top = Math.max(0, ...taken.filter((r) => r.y <= 0 && r.w > o.width / 2).map((r) => r.y + r.h + 4));
    for (const l of labels) if (l.el.offsetWidth) { l.w = l.el.offsetWidth; l.tall = l.el.offsetHeight; } // 0 while a label is not on the page
  }
  onResize(() => { measured = 0; });

  // ---------- per-frame ----------
  const { clamp } = THREE.MathUtils, tmp = new THREE.Vector3(), placed = [];
  const hit = (a, b) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  /** Two labels side by side move apart, first the less important one `l`. False: there is not enough room, and nothing has moved. */
  function part(l, other) {
    const side = l.at < other.at ? -1 : 1, from = [l.x, other.x];
    const need = 0.1 + GAP + (side < 0 ? l.x + l.w - other.x : other.x + other.w - l.x);
    const own = Math.min(need, side < 0 ? l.x - l.least : l.most - l.x), rest = need - own;
    l.x += side * own; other.x -= side * rest;
    if (rest <= GIVE && other.x >= other.least && other.x <= other.most && !placed.some((r) => hit(l, r) || (r !== other && hit(other, r))) && !taken.some((r) => hit(l, r) || hit(other, r))) return true;
    [l.x, other.x] = from; return false;
  }
  function update() {
    const w = stage.clientWidth, h = stage.clientHeight, k = isNarrowView() ? 1 : 1 / DESKTOP_ZOOM;
    if (performance.now() - measured > 1000) measure();
    placed.length = 0;
    for (const l of labels) {
      const d = tmp.copy(l.obj.position).distanceTo(camera.position), far = l.spot.id === chosen ? Infinity : (FAR[l.priority] ?? FAR[2]) * k;
      l.shown = clamp(Math.min((far - d) / (FADE * k), (d - NEAR[0]) / (NEAR[1] - NEAR[0])), 0, 1);
      tmp.project(camera);
      const at = l.at = (tmp.x + 1) / 2 * w, tip = (1 - tmp.y) / 2 * h - l.tall;
      // below the menu, at the edge of the screen and beside the map buttons the pill moves in while its stem stays on the place; a place that is itself this near the edge has no label
      // (only the chosen one still has: its pill goes on over its dot, which then disappears)
      const stem = l.tall - PILL; l.y = tip + (l.dy = Math.round(clamp(top - tip, 0, l.spot.id === chosen ? stem + OVER : stem)));
      let right = w - EDGE; for (const r of taken) if (r.x > w / 2 && r.h > r.w && l.y < r.y + r.h && l.y + PILL > r.y) right = Math.min(right, r.x - EDGE);
      l.least = Math.min(Math.max(EDGE, at - l.w + 12), at - 12); l.most = Math.max(Math.min(right, at + l.w - 12), at + 12) - l.w;
      l.x = clamp(at - l.w / 2, l.least, l.most);
      const close = l.shown > 0.01 && tmp.z <= 1 && at >= EDGE + 12 && at <= right - 12 && l.y >= 0 && l.y + PILL <= h ? placed.filter((r) => hit(l, r)) : null; // never half a label
      if (close && (!close.length || (close.length === 1 && part(l, close[0]))) && !taken.some((r) => hit(l, r))) placed.push(l);
      else l.shown = 0;
    }
    for (const l of labels) {
      const dx = Math.round(l.x - l.at + l.w / 2), s = l.el.style, pill = l.el.firstElementChild.style, move = `${dx}px ${l.dy}px`;
      if (move !== l.move) { l.move = move; pill.setProperty('--dx', `${dx}px`); pill.setProperty('--dy', `${l.dy}px`); }
      s.opacity = l.shown.toFixed(2);
      l.el.classList.toggle('is-hidden', !l.shown); l.el.classList.toggle('is-over', l.dy > l.tall - PILL);
      l.el.tabIndex = l.shown ? 0 : -1;
    }
    css.render(scene, camera);
  }

  return { update };
}
