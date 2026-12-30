import { bindShots } from '../hero/shots.js';

/** Good Hope hero: the thumbnails cross-fade between the pictures of the building. */
const hero = document.querySelector('.hero--still');
const views = [...hero.querySelectorAll('.hero__still')];
let wanted = 'front';

bindShots(hero, async (name) => {
  wanted = name;
  const next = views.find((v) => v.dataset.view === name);
  next.hidden = false; // starts the download if it has not been fetched yet
  try { await next.querySelector('img').decode(); } catch { /* show it anyway: the browser may still finish it */ }
  if (wanted === name) views.forEach((v) => v.classList.toggle('is-active', v === next));
});

// Fetch the other views once the page itself is in, so switching is instant.
const loadRest = () => views.forEach((v) => { v.hidden = false; });
if (document.readyState === 'complete') loadRest();
else addEventListener('load', loadRest, { once: true });
