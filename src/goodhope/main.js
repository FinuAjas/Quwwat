import { bindNav } from '../hero/nav.js';
import { hasWebGL2, pickTier } from '../hero/tier.js';
import { createDock } from './dock.js';

/**
 * Start of the Good Hope page (small, no three.js). A picture of the model is on screen from the first paint; this script
 * decides whether the live model takes its place, by the same rules as on the Mountain Courtyard page (src/hero/main.js):
 * no WebGL 2, data saver or no graphics acceleration → the pictures stay and can be turned over with the bar at the
 * bottom; otherwise the 3D code and the model are fetched and the picture fades out.
 */
const hero = document.getElementById('hero'), loader = document.getElementById('loader'), fill = document.getElementById('loader-fill'), text = document.getElementById('loader-text');
const params = new URLSearchParams(location.search);
let app = null;
bindNav(document);

// ---------- the picture book ----------
const DIR = './public/assets/images/good-hope/3d/', upright = matchMedia('(max-width: 760px), (orientation: portrait)');
const FIRST = { outside: 'front', inside: 'opened' }, book = { mode: 'outside', view: 'front', room: null, flat: 0 }; let wanted = 'front';
async function turnTo(name) {
  wanted = name; let page = loader.querySelector(`[data-view="${name}"]`);
  if (!page) { page = document.createElement('picture'); page.className = 'loader__poster'; page.dataset.view = name; page.innerHTML = `<img src="${DIR}${name}.webp" width="1920" height="1080" decoding="async" alt="" />`; loader.prepend(page); }
  const img = page.querySelector('img'); if (name === 'front' && !upright.matches) img.sizes = '100vw';
  try { await img.decode(); } catch { /* show it anyway: the browser may still finish it */ }
  if (wanted === name) loader.querySelectorAll('.loader__poster').forEach((p) => p.classList.toggle('is-active', p === page));
}
const dock = createDock(hero, {
  onMode(mode) { if (app) return mode === 'outside' ? app.tour.outside() : mode === 'walk' ? app.tour.walk() : app.tour.open(app.tour.state.level); Object.assign(book, mode === 'outside' ? { mode, view: 'front', room: null } : { mode: 'room', room: 'living' }); show(); },
  onPlace(name) { if (app) return app.tour.state.mode === 'outside' ? app.tour.outside(name) : app.tour.room(name === 'lobby' ? 4 : app.tour.state.flat === 4 ? 0 : app.tour.state.flat, name); if (book.mode === 'outside') book.view = name; else book.room = name; show(); },
});
function show() { hero.dataset.mode = book.mode; dock.set(book); turnTo(book.room ?? book.view ?? FIRST[book.mode]); }

/** Keep the pictures. `action` adds a button that starts the live model. */
function stayStill(message, action, run = start) {
  hero.classList.remove('is-loading'); hero.classList.add('is-static'); text.textContent = message; loader.querySelector('.loader__action')?.remove(); show(); if (!action) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn--sand loader__action', textContent: action }); b.addEventListener('click', () => { b.remove(); run(); }); text.after(b);
}

async function start() {
  hero.classList.remove('is-static'); hero.classList.add('is-loading'); text.textContent = 'Loading 3D model…'; Object.assign(book, { mode: 'outside', view: 'front', room: null }); hero.dataset.mode = 'outside'; turnTo('front');
  try {
    pickTier(); const { prefetchModel } = await import('./downloads.js'); prefetchModel(); // the model's files download alongside its code
    const { startGoodHope } = await import('./app.js');
    app = await startGoodHope({ hero, dock, onProgress: (p) => { fill.style.width = `${Math.round(p * 100)}%`; }, onStatus: (msg) => { text.textContent = msg; } });
    hero.classList.remove('is-loading'); loader.classList.add('is-done');
  } catch (err) { console.error(err); app = null; stayStill('The 3D model could not be loaded.', 'Try again', () => location.reload()); }
}

// ?3d=off shows the pictures as visitors with data saver see them; ?3d forces the model on
const saveData = navigator.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches, want3d = params.get('3d');
if (!hasWebGL2()) stayStill('Interactive 3D is not available in this browser.');
else if (want3d === 'off' || (saveData && want3d === null)) stayStill(saveData ? 'Data saver is on. You are seeing pictures of the model.' : 'You are seeing pictures of the model.', 'Load 3D model');
else {
  const tier = pickTier(); if (params.has('debug')) console.info('Quality tier', tier);
  if (tier.tooSlow && want3d === null) stayStill('This device has no 3D graphics acceleration. You are seeing pictures of the model.', 'Load 3D anyway'); else start();
}
