import { ICON } from './icons.js';

/**
 * The bar at the bottom: Outside / Walk around / Inside, with small pictures of the places of that kind. Free of three.js,
 * because it also turns the pages of the picture book that visitors see without the 3D model.
 */
const DIR = './public/assets/images/good-hope/3d/';
export const VIEWS = [['front', 'Front'], ['gate', 'Main Gate'], ['right', 'Right Side'], ['back', 'Back'], ['left', 'Left Side'], ['above', 'From Above']];
export const ROOMS = [['living', 'Living & Dining'], ['kitchen', 'Kitchen'], ['bedroom', 'Bedroom'], ['bedroom2', 'Bedroom 2'], ['sitout', 'Sit-out'], ['lobby', 'Lift Lobby']];
const TABS = [['outside', 'Outside'], ['walk', 'Walk around'], ['inside', 'Inside']];

/** `onMode('outside' | 'walk' | 'inside')`, `onPlace(name)`; `set(state)` shows the tour's state. */
export function createDock(hero, { onMode, onPlace }) {
  const dock = hero.querySelector('.dock');
  dock.innerHTML = `<div class="views" role="group" aria-label="Ways to look at the building">${TABS.map(([k, t]) => `<button type="button" class="views__tab" data-mode="${k}" aria-pressed="false">${ICON[k]}${t}</button>`).join('')}</div><div class="shots__track" role="group"></div>`;
  const track = dock.querySelector('.shots__track'), tabs = [...dock.querySelectorAll('.views__tab')]; let listed = '';
  const press = (list, name) => list.forEach((b) => { const on = (b.dataset.mode ?? b.dataset.preset) === name; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
  dock.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) (b.dataset.mode ? onMode : onPlace)(b.dataset.mode ?? b.dataset.preset); });
  dock.dataset.ui = '';
  dock.insertAdjacentHTML('afterend', '<a class="hero__down" href="#details" aria-label="Go to the page below the model"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg></a>'); // phones: under this bar, so it comes with it

  function places(kind, list, active) {
    if (listed !== kind) { listed = kind; track.hidden = !list.length; track.setAttribute('aria-label', kind === 'outside' ? 'Views of the building' : 'Rooms'); track.innerHTML = list.map(([k, t]) => `<button type="button" class="shot" data-preset="${k}" aria-pressed="false" style="background-image:url('${DIR}thumb-${k}.webp')"><span>${t}</span></button>`).join(''); track.scrollLeft = 0; }
    const shots = [...track.children]; press(shots, active); const on = shots.find((s) => s.dataset.preset === active); if (!on) return;
    const left = on.offsetLeft - track.offsetLeft; if (left < track.scrollLeft || left + on.offsetWidth > track.scrollLeft + track.clientWidth) track.scrollTo({ left: left - (track.clientWidth - on.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function set({ mode, view, room, flat }) {
    press(tabs, mode === 'outside' ? 'outside' : mode === 'walk' ? 'walk' : 'inside');
    if (mode === 'outside') places('outside', VIEWS, view); else if (mode === 'room') places(flat === 3 ? 'rooms-d' : 'rooms', ROOMS.filter(([k]) => k !== 'sitout' || flat !== 3), room); else places(mode, [], '');
  }
  return { set, places };
}
