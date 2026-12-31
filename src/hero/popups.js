import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { HOTSPOT_CONTENT } from './content.js';
import { DESKTOP_ZOOM, isNarrowView } from './config.js';

const FAR = { 1: 520, 2: 230 }; // label visible below this camera distance, by priority (authored camera distances)
const FADE = 60;                // metres over which labels fade out
const NEAR = [10, 16];          // and nearer than this they go away: one is already there
const MENU = 84;                // pixels at the top that belong to the menu bar
// Desktop presets sit DESKTOP_ZOOM times closer than authored (config.js): scale the distances the same way, so the
// same labels show at each preset as on the authored framing.
const isNarrow = () => innerWidth <= 760;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * HTML labels pinned to the GLB's `Hotspot_<id>` anchors (CSS2DRenderer), plus a detail card
 * that opens on `hotspot:select`. Desktop: the card floats at the 3D anchor. Mobile: bottom sheet.
 */
export function createPopups({ scene, camera, stage, hero, hotspots, onResize }) {
  const css = new CSS2DRenderer();
  css.domElement.className = 'labels';
  stage.appendChild(css.domElement);
  onResize((w, h) => css.setSize(w, h));

  // ---------- labels ----------
  const labels = hotspots.spots.map((spot) => {
    const c = HOTSPOT_CONTENT[spot.id] ?? { label: spot.title, priority: 2 };
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pin';
    el.innerHTML = `<span class="pin__label">${esc(c.label)}</span><span class="pin__stem"></span><span class="pin__dot"></span>`;
    el.setAttribute('aria-label', `${c.label} — show details`);
    el.addEventListener('click', (e) => { e.stopPropagation(); hotspots.select(spot.id); });
    const obj = new CSS2DObject(el);
    obj.center.set(0.5, 1); // stem tip sits on the anchor
    obj.position.copy(spot.anchor);
    scene.add(obj);
    return { spot, el, obj, priority: c.priority ?? 2, order: Object.keys(HOTSPOT_CONTENT).indexOf(spot.id) };
  });
  labels.sort((a, b) => a.priority - b.priority || a.order - b.order); // importance order for overlap culling

  // ---------- card ----------
  const card = document.createElement('article');
  card.className = 'card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'false');
  card.tabIndex = -1;
  const cardObj = new CSS2DObject(card);
  cardObj.center.set(-0.07, 0.5); // card sits to the right of the anchor, vertically centred
  cardObj.renderOrder = 1; // on top of every label, also of those nearer to the camera
  // The card object is only in the scene while a desktop card is open; on mobile the same
  // element is a bottom sheet outside the CSS2D layer (CSS2DRenderer would otherwise restyle it).
  ['pointerdown', 'wheel'].forEach((t) => card.addEventListener(t, (e) => e.stopPropagation()));

  const cardAt = new THREE.Vector3(); // the place it belongs to
  let openId = null, returnFocus = null, cardSize = null;
  function open({ id, anchor }) {
    const c = HOTSPOT_CONTENT[id] ?? { label: id, text: '' };
    card.innerHTML = `
      ${c.image ? `<img class="card__img" src="${esc(c.image)}" alt="" loading="lazy" />` : ''}
      <div class="card__body">
        <p class="card__eyebrow">${esc(c.eyebrow ?? '')}</p>
        <h2 class="card__title" id="card-title">${esc(c.label)}</h2>
        <p class="card__text">${esc(c.text ?? '')}</p>
        ${c.tags?.length ? `<ul class="card__tags">${c.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        <div class="card__actions">
          <a class="btn btn--sand btn--sm" href="contact.html#enquire">Enquire <span aria-hidden="true">→</span></a>
        </div>
      </div>
      <button class="card__close" type="button" aria-label="Close">×</button>`;
    card.setAttribute('aria-labelledby', 'card-title');
    card.querySelector('.card__close').addEventListener('click', () => hotspots.clear());
    openId = id;
    cardSize = null;
    returnFocus = document.activeElement?.classList?.contains('pin') ? document.activeElement : null;

    card.classList.remove('is-open');
    if (isNarrow()) {
      scene.remove(cardObj);
      card.classList.add('card--sheet');
      card.style.transform = ''; card.style.display = '';
      hero.appendChild(card);
    } else {
      card.classList.remove('card--sheet');
      cardObj.position.copy(cardAt.copy(anchor));
      scene.add(cardObj);
    }
    hero.classList.add('has-selection');
    requestAnimationFrame(() => card.classList.add('is-open'));
    labels.forEach((l) => l.el.classList.toggle('is-selected', l.spot.id === id));
    if (returnFocus) card.focus({ preventScroll: true });
  }
  function close() {
    openId = null;
    hero.classList.remove('has-selection');
    card.classList.remove('is-open');
    scene.remove(cardObj);
    card.remove();
    labels.forEach((l) => l.el.classList.remove('is-selected'));
    returnFocus?.focus({ preventScroll: true });
    returnFocus = null;
  }
  hero.addEventListener('hotspot:select', (e) => open(e.detail));
  hero.addEventListener('hotspot:clear', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) hotspots.clear(); });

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
  let taken = [], measured = 0;
  function measure() { // now and then, because the page may still be arranging itself
    const o = stage.getBoundingClientRect(); measured = performance.now();
    taken = covers.map((el) => el.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => ({ x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }));
  }
  onResize(() => { measured = 0; });

  // ---------- per-frame ----------
  const tmp = new THREE.Vector3();
  const placed = [];
  function update() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (performance.now() - measured > 1000) measure();
    placed.length = 0;
    if (cardObj.parent) { // the open card takes its place first: labels it would cover are hidden
      cardSize ||= card.offsetHeight ? { w: card.offsetWidth, h: card.offsetHeight } : null;
      tmp.copy(cardAt).project(camera);
      if (cardSize) {
        // close to the place its anchor may be outside the picture: the card stays at the edge nearest to it
        const behind = tmp.z > 1, most = (x) => (x / w) * 2 - 1, x = THREE.MathUtils.clamp(behind ? 1 : tmp.x, -1, most(w - EDGE - cardSize.w * 1.07));
        if (behind || x !== tmp.x || Math.abs(tmp.y) > 1) cardObj.position.set(x, behind ? 0 : THREE.MathUtils.clamp(tmp.y, -1, 1), 0.5).unproject(camera); else cardObj.position.copy(cardAt);
        tmp.copy(cardObj.position).project(camera);
        const y = (1 - tmp.y) / 2 * h, half = cardSize.h / 2; // height of the anchor on the screen
        const shift = THREE.MathUtils.clamp(y, MENU + half, Math.max(MENU + half, h - 16 - half)) - y; // clear of the menu and the lower edge
        cardObj.center.y = (half - shift) / cardSize.h;
        card.style.setProperty('--tip', `${THREE.MathUtils.clamp(cardObj.center.y * 100, 10, 90)}%`); // the tip still points at the place
        placed.push({ x: (tmp.x + 1) / 2 * w + cardSize.w * 0.07, y: y - half + shift, ...cardSize });
      }
    }
    for (const l of labels) {
      const d = tmp.copy(l.obj.position).distanceTo(camera.position);
      const k = isNarrowView() ? 1 : 1 / DESKTOP_ZOOM;
      const far = (FAR[l.priority] ?? FAR[2]) * k;
      const o = THREE.MathUtils.clamp(Math.min((far - d) / (FADE * k), (d - NEAR[0]) / (NEAR[1] - NEAR[0])), 0, 1);
      // screen-space box of the pill; hide if it collides with a more important visible label
      tmp.project(camera);
      const lw = (l.w ||= l.el.offsetWidth || 120), lh = (l.h ||= l.el.offsetHeight || 50);
      const at = (tmp.x + 1) / 2 * w, y = (1 - tmp.y) / 2 * h - lh;
      // at the edge of the screen and beside the map buttons the pill moves in while its stem stays on the place
      let right = w - EDGE; for (const r of taken) if (r.x > w / 2 && r.h > r.w && y < r.y + r.h && y + 34 > r.y) right = Math.min(right, r.x - EDGE);
      const most = lw / 2 - 12, dx = Math.round(THREE.MathUtils.clamp(EDGE + lw / 2 - at, 0, most) || THREE.MathUtils.clamp(right - lw / 2 - at, -most, 0)), x = at - lw / 2 + dx;
      const over = (r) => x < r.x + r.w + 6 && x + lw + 6 > r.x && y < r.y + r.h && y + 34 > r.y;
      const hidden = o <= 0.01 || l.spot.id === openId || tmp.z > 1 || at < 4 || at > right + 4 || placed.some(over) || taken.some(over);
      if (!hidden) placed.push({ x, y, w: lw, h: 34 });
      if (dx !== (l.dx ?? 0)) { l.dx = dx; l.el.firstElementChild.style.setProperty('--dx', `${dx}px`); }
      l.el.style.opacity = hidden ? 0 : o.toFixed(2);
      l.el.classList.toggle('is-hidden', hidden);
      l.el.tabIndex = hidden ? -1 : 0;
    }
    css.render(scene, camera);
  }

  return { update, open, close };
}
