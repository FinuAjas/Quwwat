import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { DESKTOP_ZOOM, isNarrowView } from './config.js';

// The places by id (from the GLB: userData.hotspotId): name, and 1 = its label shows from the aerial view, 2 = only when the camera is
// closer. Where two labels would cover each other, the one that stands first here stays.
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
// Desktop presets sit DESKTOP_ZOOM times closer than authored (config.js): scale the distances the same way, so the
// same labels show at each preset as on the authored framing.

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
  const labels = hotspots.spots.map((spot) => {
    const [name, priority] = PLACES[spot.id] ?? [spot.title, 2];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pin';
    el.innerHTML = `<span class="pin__label">${esc(name)}</span><span class="pin__stem"></span><span class="pin__dot"></span>`;
    el.setAttribute('aria-label', `Go to ${name}`);
    el.addEventListener('click', (e) => { e.stopPropagation(); hotspots.select(spot.id); });
    const obj = new CSS2DObject(el);
    obj.center.set(0.5, 1); // stem tip sits on the anchor
    obj.position.copy(spot.anchor);
    scene.add(obj);
    return { spot, el, obj, priority, order: Object.keys(PLACES).indexOf(spot.id), w: 120, h: 50, dx: 0, dy: 0 }; // w, h: the size until it is measured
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

  // ---------- what already covers the picture: the menu, the map buttons, the logo and the small pictures ----------
  const covers = [document.querySelector('.nav'), ...hero.querySelectorAll('.map-controls, .shots, .hero__logo')].filter(Boolean), EDGE = 8;
  let taken = [], top = 0, measured = 0; // top: where the menu ends
  function measure() { // now and then, because the page may still be arranging itself
    const o = stage.getBoundingClientRect(); measured = performance.now();
    taken = covers.map((el) => el.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => ({ x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }));
    top = Math.max(0, ...taken.filter((r) => r.y <= 0 && r.w > o.width / 2).map((r) => r.y + r.h + 4));
    for (const l of labels) if (l.el.offsetWidth) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; } // 0 while a label is not on the page
  }
  onResize(() => { measured = 0; });

  // ---------- per-frame ----------
  const tmp = new THREE.Vector3();
  const placed = [];
  function update() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (performance.now() - measured > 1000) measure();
    placed.length = 0;
    for (const l of labels) {
      const d = tmp.copy(l.obj.position).distanceTo(camera.position);
      const k = isNarrowView() ? 1 : 1 / DESKTOP_ZOOM;
      const far = l.spot.id === chosen ? Infinity : (FAR[l.priority] ?? FAR[2]) * k;
      const o = THREE.MathUtils.clamp(Math.min((far - d) / (FADE * k), (d - NEAR[0]) / (NEAR[1] - NEAR[0])), 0, 1);
      // screen-space box of the pill; hide if it collides with a more important visible label
      tmp.project(camera);
      const lw = l.w, lh = l.h;
      const at = (tmp.x + 1) / 2 * w, tip = (1 - tmp.y) / 2 * h - lh;
      // below the menu, at the edge of the screen and beside the map buttons the pill moves in while its stem stays on the place
      const dy = Math.round(THREE.MathUtils.clamp(top - tip, 0, lh - 34)), y = tip + dy;
      let right = w - EDGE; for (const r of taken) if (r.x > w / 2 && r.h > r.w && y < r.y + r.h && y + 34 > r.y) right = Math.min(right, r.x - EDGE);
      const most = lw / 2 - 12, dx = Math.round(THREE.MathUtils.clamp(EDGE + lw / 2 - at, 0, most) || THREE.MathUtils.clamp(right - lw / 2 - at, -most, 0)), x = at - lw / 2 + dx;
      const over = (r) => x < r.x + r.w + 6 && x + lw + 6 > r.x && y < r.y + r.h && y + 34 > r.y;
      const hidden = o <= 0.01 || tmp.z > 1 || at < 4 || at > right + 4 || placed.some(over) || taken.some(over);
      if (!hidden) placed.push({ x, y, w: lw, h: 34 });
      if (dx !== l.dx || dy !== l.dy) { l.dx = dx; l.dy = dy; const s = l.el.firstElementChild.style; s.setProperty('--dx', `${dx}px`); s.setProperty('--dy', `${dy}px`); }
      l.el.style.opacity = hidden ? 0 : o.toFixed(2);
      l.el.classList.toggle('is-hidden', hidden);
      l.el.tabIndex = hidden ? -1 : 0;
    }
    css.render(scene, camera);
  }

  return { update };
}
