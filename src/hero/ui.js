import { bindShots } from './shots.js';

/** Wires the overlay controls (map buttons, compass, camera-preset thumbnails) to the camera rig. */
export function bindUI(rig, { hero }) {
  const $ = (s) => hero.querySelector(s);
  const $$ = (s) => [...hero.querySelectorAll(s)];

  // ----- map controls -----
  const actions = {
    // A refused request (browser policy) must not surface as an uncaught error.
    fullscreen: () => (document.fullscreenElement ? document.exitFullscreen() : hero.requestFullscreen())?.catch?.((err) => console.info('Fullscreen not available here:', err.message)),
    reset: () => { setActiveShot('aerial'); return rig.goTo('aerial'); },
    'zoom-in': () => rig.zoom(0.62),
    'zoom-out': () => rig.zoom(1.6),
    layers: () => hero.dispatchEvent(new CustomEvent('labels:toggle')), // handled by labels.js
  };
  $$('.map-controls [data-action]').forEach((btn) => btn.addEventListener('click', () => actions[btn.dataset.action]?.()));
  if (!document.fullscreenEnabled) $('[data-action="fullscreen"]').hidden = true; // browsers on iPhones cannot do it

  // ----- compass follows the camera heading; click to face north -----
  const compass = $('#compass');
  const needle = compass.querySelector('i');
  compass.setAttribute('role', 'button');
  compass.tabIndex = 0;
  const north = () => { setActiveShot(null); rig.faceNorth(); };
  compass.addEventListener('click', north);
  compass.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); north(); } });
  let lastDeg = NaN;
  rig.on('change', () => {
    const d = Math.round((rig.heading() * 180) / Math.PI * 10) / 10;
    if (d !== lastDeg) { needle.style.transform = `translate(-50%, -78%) rotate(${d}deg)`; lastDeg = d; }
  });

  // ----- preset thumbnails -----
  const setActiveShot = bindShots(hero, (name) => rig.goTo(name));
  // free navigation clears the "current preset" highlight
  rig.on('userstart', () => setActiveShot(null));
  hero.addEventListener('hotspot:select', (e) => { if (e.detail.view !== undefined) setActiveShot(e.detail.view); });
}
