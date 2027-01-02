import { begun } from '../hero/fresh.js';
import { bindNav } from '../hero/nav.js';

/** Behaviour for the content below the hero, the project pages and the About / Contact pages:
 *  header menu, solid header on scroll, back-to-top, reveal-on-scroll, enquiry form. */
document.documentElement.classList.add('has-site'); // from here on this script shows the hidden parts, see .reveal in pages.css
const hasHero = !!document.getElementById('hero');
if (!hasHero) bindNav(document, { idlePrefetch: true }); // the pages with the 3D model bind their own header in page.js

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- header turns solid once the page scrolls; banner parallax; back-to-top ----------
const nav = document.querySelector('.nav--page');
const top = Object.assign(document.createElement('button'), { className: 'to-top', type: 'button', ariaLabel: 'Back to top', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>' });
top.addEventListener('click', () => scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }));
document.body.append(top);
const bannerImg = document.querySelector('.banner__img');
let ticking = false;
function frame() {
  ticking = false;
  const y = scrollY;
  nav?.classList.toggle('is-scrolled', y > 24);
  top.classList.toggle('is-shown', y > 900);
  if (bannerImg && !calm && y < innerHeight) bannerImg.style.transform = `translate3d(0, ${(y * 0.2).toFixed(1)}px, 0) scale(1.06)`;
}
addEventListener('scroll', () => {
  reveal(); // not in the frame: it must also run when animation frames are paused (background tab)
  if (!ticking) { ticking = true; requestAnimationFrame(frame); }
}, { passive: true });

// ---------- reveal on scroll ----------
// By position, checked on load, scroll and resize: anything above the bottom of the screen is shown, including
// sections skipped by a jump (#location link, Home / End, dragging the scrollbar), which an observer can miss.
let pendingReveal = [...document.querySelectorAll('.reveal')];
pendingReveal.forEach((el, i) => el.style.setProperty('--d', `${(i % 3) * 0.08}s`));
function reveal() {
  if (!pendingReveal.length) return;
  const edge = innerHeight * 0.94;
  pendingReveal = pendingReveal.filter((el) => {
    if (!calm && el.getBoundingClientRect().top > edge) return true;
    el.classList.add('is-in');
    return false;
  });
}
addEventListener('resize', reveal, { passive: true });
frame(); // header state and back-to-top
reveal();

// ---------- the year in the footer ----------
for (const e of document.querySelectorAll('.footer__year')) e.textContent = String(Math.max(+e.textContent, new Date().getFullYear()));

// ---------- WhatsApp ----------
// The pages with the 3D model have a second button in the row at the model's right edge: the one in the corner of the screen
// would lie on the small pictures there. It comes when the other has gone under the header.
const WHATSAPP = 'https://wa.me/918593990207'; // also in the links of the five pages
const corner = document.querySelector('.wa'), inRow = document.querySelector('.ctl--wa');
if (corner && inRow) new IntersectionObserver((seen) => corner.classList.toggle('is-away', seen.at(-1).isIntersecting), { rootMargin: '-72px 0px 0px' }).observe(inRow);

// ---------- enquiry form ----------
// There is no server behind this site yet: the form opens the visitor's mail app with the enquiry filled in. Not everybody
// has one: then the same text can go by WhatsApp. (The address also stands in contact.html and good-hope-flats.html.)
const ENQUIRY_EMAIL = 'finudeveloper@gmail.com';

// Contact page: a wedding enquiry (occasion, date, guests). Good Hope Flats: name, phone, email and message only,
// with its own subject line in data-subject.
const form = document.getElementById('enquiry');
if (form) {
  const status = document.getElementById('form-status');
  const now = new Date(), pad = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; // local date, not UTC
  const last = `${now.getFullYear() + 10}-12-31`; // also keeps the year at four digits
  if (form.elements.date) Object.assign(form.elements.date, { min: today, max: last });
  form.noValidate = true; // the messages below take the place of the browser's own
  const rules = {
    name: (v) => (v.trim().length >= 2 ? '' : 'Please enter your name.'),
    phone: (v) => (/^[+()\d\s./-]+$/.test(v) && /^(\D*\d){7,15}\D*$/.test(v) ? '' : 'Please enter a phone number (digits, spaces, + or -).'),
    email: (v) => (!v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'Please enter a valid email address.'),
    event: (v) => (v ? '' : 'Please choose an occasion.'),
    date: (v) => (!v || (v >= today && v <= last) ? '' : 'Please choose a date from today on.'),
    guests: (v) => (!v || (Number.isInteger(+v) && +v >= 1 && +v <= 10000) ? '' : 'Please enter a number of guests.'),
  };
  const check = (el) => {
    const msg = rules[el.name]?.(el.value) ?? '';
    const field = el.closest('.field');
    field.classList.toggle('is-invalid', !!msg);
    field.querySelector('.field__error').textContent = msg;
    el.setAttribute('aria-invalid', String(!!msg));
    return !msg;
  };
  const inputs = [...form.querySelectorAll('input, select, textarea')];
  let pressed = -1e4; form.querySelector('[type="submit"]').addEventListener('pointerdown', (e) => { pressed = e.timeStamp; });
  inputs.forEach((el) => {
    // not while the button is being pressed: a message that comes up then moves it away under the finger, and the press is lost
    el.addEventListener('blur', (e) => { if (e.timeStamp - pressed > 1000) check(el); });
    el.addEventListener('input', () => { if (el.closest('.field').classList.contains('is-invalid')) check(el); });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault(); pressed = -1e4;
    const bad = inputs.filter((el) => !check(el));
    if (bad.length) { bad[0].focus(); status.hidden = true; return; }
    const d = Object.fromEntries(new FormData(form));
    const when = d.date ? new Date(`${d.date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Not decided';
    const body = [
      `Name: ${d.name}`, `Phone: ${d.phone}`, `Email: ${d.email || '—'}`,
      ...('event' in d ? [`Occasion: ${d.event}`, `Preferred date: ${when}`, `Guests: ${d.guests || 'Not sure yet'}`] : []),
      '', d.message || '',
    ].join('\n');
    const subject = form.dataset.subject ?? `${d.event} enquiry — Mountain Courtyard`;
    location.href = `mailto:${ENQUIRY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`; // mail wants both characters at the end of a line
    const instead = Object.assign(document.createElement('a'), { href: `${WHATSAPP}?text=${encodeURIComponent(`${subject}\n\n${body.trim()}`)}`, target: '_blank', rel: 'noopener', textContent: 'send it on WhatsApp' });
    status.replaceChildren('Opening your email app with your enquiry. If nothing opens, ', instead, ' instead.');
    status.hidden = false; status.scrollIntoView({ block: 'nearest' }); // the button may have been at the very bottom of the screen
  });
}
if (!hasHero) begun(); // beside a model only its script counts
