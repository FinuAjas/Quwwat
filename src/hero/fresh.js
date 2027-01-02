/**
 * Browsers keep the files of this site for ten minutes. Right after an update one may still have some old files among the new ones, and these do not always fit together: a page would go on
 * loading for ever, or say that the model could not be loaded, until the ten minutes are over. So whatever goes wrong while a page starts leads here.
 * This file imports nothing, or it might be part of the trouble itself, and keeps to what older browsers can read too: some of them cannot read the other scripts.
 */
const root = new URL('../..', import.meta.url).href, NOTE = 'mc-fresh';
if (![].at) Object.defineProperty(Array.prototype, 'at', { value(i) { return this[i < 0 ? this.length + i : i]; }, writable: true, configurable: true }); // Safari has it since 15.4, and this is the first script of every page

let running = false, looking = false;
/** Called by the first script of a page once it runs. From then on it looks after its faults itself. */
export function begun() { running = true; }

/** Something is typed into a form: loading the page again would throw it away. */
export const typed = () => [...document.querySelectorAll('form input, form textarea')].some((f) => f.value !== f.defaultValue);

/** Was a file that this page has used out of date? Afterwards the browser has the current ones. (Without the pictures: an old one does no harm.) */
async function outdated() {
  const files = new Set(performance.getEntriesByType('resource').map((r) => r.name).filter((url) => url.startsWith(root) && !/\.(webp|png|jpg|svg|ico)$/.test(url)));
  const stop = new AbortController(); setTimeout(() => stop.abort(), 10000);
  const version = async (url, cache) => { const file = await fetch(url, { cache, signal: stop.signal }); await file.arrayBuffer(); return file.headers.get('etag') || file.headers.get('last-modified'); };
  const old = await Promise.all([...files].map(async (url) => (await version(url, 'force-cache')) !== (await version(url, 'no-cache')))); // what the browser has; what the site has now
  return old.includes(true);
}

/** Loads the page again if that helps. Resolves with false if it does not, or if something typed would be lost. At most five times in ten minutes: it must never go on for ever. */
export async function renew() {
  try {
    const times = (sessionStorage.getItem(NOTE) || '').split(' ').filter((t) => Date.now() - t < 600000); if (times.length > 4 || !(await outdated()) || typed()) return false;
    sessionStorage.setItem(NOTE, [...times, Date.now()].join(' ')); location.reload(); return true;
  } catch (err) { return false; } // no connection, or a browser that takes no notes
}

// The first script of a page does not arrive, cannot be read, or stops at once. Where two do not fit together Safari does not say which, and it may be one of the browser's own extensions: then
// the page runs all the same.
addEventListener('error', (e) => {
  const from = (e.target && e.target.src) || e.filename; if (running || looking || (from ? !from.startsWith(`${root}src/`) : !(e.error instanceof SyntaxError))) return;
  looking = true; renew().then((again) => { if (!again && !running) document.documentElement.classList.remove('js'); }); // then it is shown the way it is without scripts
}, true);
