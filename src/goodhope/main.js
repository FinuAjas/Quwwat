import { begun, renew } from '../hero/fresh.js';
import { bindNav } from '../hero/nav.js';
import { SWITCHED_OFF, allowedAgain, hadCard, hasWebGL2, markStart, nowLive, pickTier, restartAfterLoss, smallPrint, tooOld, tryAgain, wasLost, watchLine } from '../hero/tier.js';
import { VIEWS, createDock } from './dock.js';

/**
 * Start of the Good Hope page (small, no three.js). A picture of the model is on screen from the first paint; this script
 * decides whether the live model takes its place, by the same rules as on the Mountain Courtyard page (src/hero/main.js):
 * no WebGL 2, data saver, no graphics acceleration or a device that is far too slow → the pictures stay and can be turned over with the bar at the
 * bottom; otherwise the 3D code and the model are fetched and the picture fades out.
 */
const hero = document.getElementById('hero'), loader = document.getElementById('loader'), fill = document.getElementById('loader-fill'), text = document.getElementById('loader-text');
const params = new URLSearchParams(location.search), want3d = params.get('3d'); // ?3d=off shows the pictures as visitors with data saver see them; ?3d forces the model on
let app = null, asked = want3d !== null; // asked = the visitor wants the live model in any case
bindNav(document);

// ---------- the picture book ----------
const DIR = './public/assets/images/good-hope/3d/'; // made by tools/goodhope3d/stills.py
const book = { mode: 'outside', view: 'front', room: null, flat: 0 }; let wanted = 'front';
async function turnTo(name) {
  wanted = name; let page = loader.querySelector(`[data-view="${name}"]`);
  if (!page) { page = document.createElement('picture'); page.className = 'loader__poster'; page.dataset.view = name; page.innerHTML = `<source media="(orientation: portrait)" srcset="${DIR}${name}-mobile.webp" /><img src="${DIR}${name}.webp" width="1920" height="1080" decoding="async" alt="" />`; loader.prepend(page); }
  try { await page.querySelector('img').decode(); } catch { /* show it anyway: the browser may still finish it */ }
  if (wanted === name) loader.querySelectorAll('.loader__poster').forEach((p) => p.classList.toggle('is-active', p === page));
}
const dock = createDock(hero, {
  onMode(mode) { if (app) return mode === 'outside' ? app.tour.outside() : mode === 'walk' ? app.tour.walk() : app.tour.open(app.tour.state.level); Object.assign(book, mode === 'outside' ? { mode, view: 'front', room: null } : { mode: 'room', room: 'opened' }); show(); },
  onPlace(name) { // what is shown on the small pictures counts: while one place fades into the next, the tour may be somewhere else already
    const view = VIEWS.some(([key]) => key === name); if (app) return view ? app.tour.outside(name) : app.tour.room(name === 'lobby' ? 4 : app.tour.state.flat === 4 ? 0 : app.tour.state.flat, name); if (view) book.view = name; else book.room = name; show();
  },
});
function show() { hero.dataset.mode = book.mode; dock.set(book); turnTo(book.room ?? book.view); }

/** The button under the message, or none. */
function offer(action, run) {
  loader.querySelector('.loader__action')?.remove(); if (!action) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn--sand loader__action', textContent: action }); b.addEventListener('click', () => { asked = true; b.remove(); run(); }); text.after(b);
}
/** Keep the pictures. `action` adds a button that starts the live model. `why`: with the small print. */
function stayStill(message, action, run = start, why = false) { hero.classList.remove('is-loading'); hero.classList.add('is-static'); text.textContent = message; show(); offer(action, run); smallPrint(text.parentNode, why); }

const STOPPED = ['The live 3D model was stopped by the device. You are seeing pictures of it.', 'Show it again', tryAgain, true];
/** The browser has taken the graphics card away: the pictures come back, and the model by itself if that makes sense (see tier.js). */
function lost(reason) {
  const why = `${app ? 'on screen' : 'starting'}, ${Math.round(performance.now() / 1000)} s${reason ? `: ${reason}` : ''}`; app = null; loader.classList.remove('is-done'); Object.assign(book, { mode: 'outside', view: 'front', room: null });
  if (restartAfterLoss(hero, () => stayStill(...STOPPED), why)) stayStill('The live 3D model is starting again…'); else stayStill(...STOPPED);
}

async function start() {
  hero.classList.remove('is-static'); hero.classList.add('is-loading'); text.textContent = 'Loading 3D model…'; Object.assign(book, { mode: 'outside', view: 'front', room: null }); hero.dataset.mode = 'outside'; turnTo('front'); const arrived = watchLine(() => offer('Try again', () => location.reload())); let shown = 0, running = () => {}, gone = false; // gone = the graphics card was taken away while the model was on its way: the pictures stay
  try {
    pickTier(); running = markStart(); const { prefetchModel } = await import('./downloads.js'); prefetchModel(); // the model's files download alongside its code
    const { startGoodHope } = await import('./app.js');
    const live = await startGoodHope({ hero, dock, onProgress: (p) => { arrived(p >= 0.85); if (p > shown) fill.style.width = `${Math.round((shown = p) * 100)}%`; }, onStatus: (msg) => { if (!gone) text.textContent = msg; }, onLost: (reason) => { gone = true; arrived(true); running(); lost(reason); } }); if (gone) return;
    app = live; app.complete.then(() => setTimeout(running, 8000));
    const open = () => { app = live; live.perf.setPaused(false); hero.dataset.mode = 'outside'; dock.set({ mode: 'outside', view: 'front', room: null, flat: 0 }); hero.classList.remove('is-loading', 'is-static'); loader.classList.add('is-done'); nowLive(); };
    if (live.slow && !asked) { app = null; live.perf.setPaused(true); stayStill('The live 3D model is too slow on this device. You are seeing pictures of it.', 'Show 3D anyway', open); } else open();
  } catch (err) { console.error(err); arrived(true); if (gone) return; app = null; if (tooOld(err)) decide(false, true); else { stayStill('The 3D model could not be loaded.', 'Try again', () => location.reload()); renew(); } }
}

const saveData = navigator.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches;
/** `able`: the browser can show the live model. `old`: it is too old for it. */
function decide(able, old = false) {
  if (!able) stayStill(!old && hadCard() ? SWITCHED_OFF : 'Interactive 3D is not available in this browser.', '', start, !old);
  else if (want3d === 'off' || (saveData && want3d === null)) stayStill(saveData ? 'Data saver is on. You are seeing pictures of the model.' : 'You are seeing pictures of the model.', 'Load 3D model');
  else {
    const tier = pickTier(); if (params.has('debug')) console.info('Quality tier', tier);
    if (tier.stopped && want3d === null) stayStill(...STOPPED); else if (tier.off && want3d === null) stayStill(SWITCHED_OFF, 'Load 3D anyway', start, true);
    else if (tier.tooSlow && want3d === null) stayStill(`${tier.weak ? 'The live 3D model is too much for this device' : 'This device has no 3D graphics acceleration'}. You are seeing pictures of the model.`, 'Load 3D anyway'); else start();
  }
}
const able = hasWebGL2(); if (able || !wasLost()) decide(able); else { stayStill('Your browser has paused 3D for a few minutes. Reload the page to see the model sooner.', '', start, true); allowedAgain().then((able) => decide(able)); }
begun();
