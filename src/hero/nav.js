/**
 * Header navigation: the mobile menu button, plus prefetching the other pages.
 * Shared by the 3D home page (page.js) and the content pages (src/pages/site.js).
 */
export function bindNav(root = document, { idlePrefetch = false } = {}) {
  const nav = root.querySelector('.nav'), toggle = root.querySelector('.nav__toggle');
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  document.addEventListener('click', (e) => { if (!nav.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  nav.querySelectorAll('.nav__links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

  // ---------- instant page changes: fetch a page's HTML before it is clicked ----------
  // On hover / focus / touch for every page; on content pages (light) also once the browser is idle.
  // Skipped on data saver, so it never competes with the 3D model download on the home page.
  const saver = navigator.connection?.saveData === true;
  const here = location.pathname.split('/').pop() || 'index.html';
  const done = new Set();
  const prefetch = (url) => {
    if (saver || done.has(url)) return;
    done.add(url);
    const l = document.createElement('link');
    l.rel = 'prefetch'; l.as = 'document'; l.href = url;
    document.head.appendChild(l);
  };
  const pages = [...nav.querySelectorAll('.nav__links a, .nav__cta')]
    .map((a) => ({ a, url: a.href.split('#')[0] }))
    .filter(({ url }) => /\.html$/.test(url) && url.split('/').pop() !== here);
  pages.forEach(({ a, url }) => ['pointerenter', 'focus', 'touchstart'].forEach((ev) => a.addEventListener(ev, () => prefetch(url), { passive: true, once: true })));
  if (idlePrefetch) (window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => pages.forEach(({ url }) => prefetch(url)), { timeout: 4000 });
}
