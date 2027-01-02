import { begun, renew } from './fresh.js';
import { bindPage } from './page.js';
import { SWITCHED_OFF, WITHOUT_CARD, account, allowedAgain, hadCard, hasWebGL2, hint, markStart, nowLive, pickTier, restartAfterLoss, smallPrint, tooOld, tryAgain, wasLost, watchLine } from './tier.js';
import { prefetchHero } from './prefetch.js';
import { load } from './modules.js';

/**
 * Bootstrap (small, no three.js). The poster image in the loader is on screen from the first paint;
 * this script then decides whether the interactive scene should replace it:
 *  - no WebGL 2                → poster stays, with a short note
 *  - data saver / reduced data → poster stays until the visitor asks for the 3D model
 *  - hardly any graphics power → the lightest model, drawn only while the view moves (see tier.js)
 *  - otherwise                 → pick a quality tier, download the 3D code and model, fade the poster out
 *                                (it stays if the device turns out to be far too slow for the model)
 * Menu, view tabs and gallery work in every case.
 */
const hero = document.getElementById('hero');
const loaderEl = document.getElementById('loader');
const fill = document.getElementById('loader-fill');
const text = document.getElementById('loader-text');
const params = new URLSearchParams(location.search);
const want3d = params.get('3d'); // ?3d=off previews the poster-only page (as data-saver visitors see it); ?3d forces the scene on

let app = null, asked = want3d !== null, without = false; // asked = the visitor wants the 3D scene in any case; without = the browser no longer uses the graphics card
const page = bindPage(hero, { onViewChange: (view) => app?.onViewChange(view) });

/** The button under the message, or none. */
function offer(action, run) {
  loaderEl.querySelector('.loader__action')?.remove();
  if (!action) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--sand loader__action';
  btn.textContent = action;
  btn.addEventListener('click', () => { asked = true; btn.remove(); run(); });
  text.after(btn);
}
/** Keep the poster as the hero image. `action` adds a button (by default it starts the 3D scene). `why`: with the small print. */
function showStatic(message, action, run = start, why = false) {
  hero.classList.remove('is-loading');
  hero.classList.add('is-static');
  text.textContent = message;
  offer(action, run);
  smallPrint(text.parentNode, why);
}

const STOPPED = ['The live 3D model was stopped by the device.', 'Show it again', tryAgain, true];
/** The browser has taken the graphics card away: the poster comes back, and the model by itself if that makes sense (see tier.js). */
function lost(reason) {
  const why = account(Boolean(app), reason); loaderEl.classList.remove('is-done');
  if (restartAfterLoss(hero, () => showStatic(...STOPPED), why)) showStatic('The live 3D model is starting again…'); else showStatic(...STOPPED);
}

async function start() {
  hero.classList.remove('is-static');
  hero.classList.add('is-loading');
  text.textContent = 'Loading 3D model…';
  const arrived = watchLine(() => offer('Try again', () => location.reload()));
  let shown = 0, running = () => {}, gone = false; // shown: the bar never goes back; gone: the graphics card was taken away while the model was on its way, the poster stays
  try {
    pickTier(); // already decided unless the visitor came through the poster-only page
    running = markStart(); // only now: pickTier looks for the mark of the last try
    prefetchHero(); // model files + three.js download alongside app.js instead of after it
    const { startHero } = await load('./src/hero/app.js');
    const live = await startHero({
      hero, page,
      onProgress: (p) => { arrived(p >= 0.85); if (p > shown) fill.style.width = `${Math.round((shown = p) * 100)}%`; },
      onStatus: (msg) => { if (!gone) text.textContent = msg; },
      onLost: (reason) => { gone = true; arrived(true); running(); lost(reason); },
    });
    if (gone) return;
    app = live;
    app.complete.then(() => setTimeout(running, 8000));
    const open = () => { hero.classList.remove('is-loading', 'is-static'); loaderEl.classList.add('is-done'); nowLive(); if (without) hint(hero, WITHOUT_CARD); };
    if (app.slow && !asked) showStatic('The live 3D model is too slow on this device — showing a still image.', 'Show 3D anyway', () => { app.begin(); open(); });
    else { if (app.slow) app.begin(); open(); }
  } catch (err) {
    console.error(err); arrived(true); if (gone) return;
    if (tooOld(err)) decide(false, true); else { showStatic('The 3D model could not be loaded.', 'Try again', () => location.reload()); renew(); }
  }
}

const saveData = navigator.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches;
/** `able`: the browser can show the live scene. `old`: it is too old for it. */
function decide(able, old = false) {
  if (!able) showStatic(!old && hadCard() ? SWITCHED_OFF : 'Interactive 3D is not available in this browser.', '', start, !old);
  else if (want3d === 'off' || (saveData && want3d === null)) showStatic(saveData ? 'Data saver is on — showing a still image.' : 'Showing a still image.', 'Load 3D model');
  else {
    const tier = pickTier();
    if (params.has('debug')) console.info('Quality tier', tier);
    without = tier.off; hero.classList.toggle('is-weak', Boolean(tier.weak)); // no blurred glass: see hero.css
    if (tier.stopped && want3d === null) showStatic(...STOPPED); else start();
  }
}
const able = hasWebGL2();
if (able || !wasLost()) decide(able);
else { showStatic('', '', start, true); allowedAgain((message) => { text.textContent = message; }).then((able) => decide(able)); }
begun();
