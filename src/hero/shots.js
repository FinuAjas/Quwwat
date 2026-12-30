/**
 * The thumbnail strip (.shots) used on the 3D hero and the Good Hope picture hero: highlights the chosen thumbnail,
 * keeps it in view and wires the arrows. `onPick(name)` receives the thumbnail's data-preset.
 */
export function bindShots(root, onPick) {
  const shots = [...root.querySelectorAll('.shot')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setActive(name) {
    shots.forEach((s) => {
      s.classList.toggle('is-active', s.dataset.preset === name);
      s.setAttribute('aria-pressed', String(s.dataset.preset === name));
    });
    // keep the chosen thumbnail inside the strip (scrolls the strip only, never the page)
    const on = shots.find((s) => s.dataset.preset === name), track = on?.parentElement;
    if (!track) return;
    const left = on.offsetLeft - track.offsetLeft;
    if (left < track.scrollLeft || left + on.offsetWidth > track.scrollLeft + track.clientWidth)
      track.scrollTo({ left: left - (track.clientWidth - on.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
  }
  shots.forEach((s) => s.addEventListener('click', () => { setActive(s.dataset.preset); onPick(s.dataset.preset); }));
  root.querySelectorAll('.shots__arrow').forEach((a) => a.addEventListener('click', () => {
    const i = shots.findIndex((s) => s.classList.contains('is-active'));
    shots[(i + Number(a.dataset.dir) + shots.length) % shots.length].click();
  }));
  return setActive;
}
