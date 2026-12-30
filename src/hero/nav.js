/**
 * Header navigation: the mobile menu button, the "Project" dropdown, plus prefetching the other pages.
 * Shared by the pages with the 3D model (page.js) and the content pages (src/pages/site.js).
 */
export function bindNav(root = document, { idlePrefetch = false } = {}) {
  const nav = root.querySelector('.nav'), toggle = root.querySelector('.nav__toggle');
  const drop = nav.querySelector('.nav__dropdown'), trigger = nav.querySelector('.nav__trigger');
  const setDrop = (open) => {
    drop?.classList.toggle('is-open', open);
    trigger?.setAttribute('aria-expanded', String(open));
  };
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (!open) setDrop(false);
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  document.addEventListener('click', (e) => { if (!nav.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  nav.querySelectorAll('.nav__links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

  // ---------- "Project" dropdown ----------
  // Wide screens: a panel that opens under the mouse, or by click, tap or Enter.
  // Small screens (same breakpoint as hero.css): a group inside the mobile menu that a tap opens and closes.
  if (drop) { // absent only when a browser still holds an older copy of the page
    const wide = matchMedia('(min-width: 1101px)');
    let hovering = false;
    drop.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && wide.matches) { hovering = true; setDrop(true); } });
    drop.addEventListener('pointerleave', () => { if (hovering) { hovering = false; setDrop(false); } });
    // a mouse click lands on the panel its hover has just opened, so it must not close it (keyboard clicks have detail 0)
    trigger.addEventListener('click', (e) => setDrop((hovering && e.detail > 0) || !drop.classList.contains('is-open')));
    nav.addEventListener('click', (e) => { if (!drop.contains(e.target)) setDrop(false); });
    drop.addEventListener('focusout', (e) => { if (wide.matches && e.relatedTarget && !drop.contains(e.relatedTarget)) setDrop(false); });
    drop.addEventListener('keydown', (e) => { // Escape hides the links: hand the focus back to the button that opened them
      if (e.key === 'Escape' && drop.classList.contains('is-open')) (wide.matches ? trigger : toggle).focus();
    });
  }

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
