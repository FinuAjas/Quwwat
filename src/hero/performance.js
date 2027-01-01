import { QUALITY, TIER } from './config.js';
import { stepDown } from './tier.js';

/**
 * Keeps the model fluid on every device: the picture gets only as many pixels as the graphics card manages, fewer while
 * the view moves, more when it rests and one looks closely. If that is not enough, the model itself gets simpler.
 *
 * What a picture costs is measured by waiting for the graphics card before and after it. The time from one picture to the
 * next would not tell: screens hold it at their own pace, and phones and laptops that save power at half of it. It only
 * says when to look closer. `calibrate` measures before the model is shown, `frame` now and then afterwards.
 *
 * Also: no drawing while the model is scrolled out of view or covered; ?debug shows the numbers.
 */
const MOVING = 14, RESTING = 30; // milliseconds a picture may take: while the view moves, and while only people, cars and leaves do
const BLURRED = [0.72, 0.64]; // with fewer pixels than this per pixel of the page (width and height), rather draw a simpler model: the first step, the second. Fewer pixels are only seen while the view moves, a simpler model always
const NOTE = 0.08, HOPELESS = 400, POOR = 45, USELESS = 160; // changes smaller than this are not worth the effort; a picture that takes this long (ms) needs no closer look; if it takes that long with the fewest pixels, a lower tier is better next time; or no live model at all
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** `setShare` comes from createScene. `setDetail(n, atOnce)` makes the model simpler: 0 = all of it, up to `details` steps; `atOnce`: nobody sees it yet, and the next picture is timed. */
export function createPerformance({ renderer, container, camera, post, setShare, setDetail = () => {}, details = 0 }) {
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  let still = 1, moving = 1, detail = 0, fixed = 4; // shares of the full width and height, at rest and in motion; fixed = ms of a picture that do not depend on its size
  let shown = true, paused = false, ignore = 0, last = 0, sum = 0, count = 0, longest = 0, next = 0, cost = 0, rest = 0, trial = false, gentle = false, simplified = -1e9, raised = -1e9, patience = 6000, weighed = 0;
  new IntersectionObserver(([e]) => { shown = e.isIntersecting; }, { threshold: 0.01 }).observe(container);

  const settle = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // the answer only comes when everything is drawn
  function measure(draw) { settle(); const t = performance.now(); draw(); settle(); return performance.now() - t; }

  // ---- does the view move? ----
  const seen = new Float32Array(16), resting = () => rest > 8 || gentle || moving >= still;
  const sharpen = () => post.setSharpness(resting() ? 1 : moving / still, rest <= 8 && !gentle);
  /** Call when the camera stands where the next picture is taken from. `drifts`: it only turns slowly by itself, and the visitor looks at the picture as if it stood still. */
  function look(drifts = false) {
    const e = camera.matrixWorld.elements; let turn = 0, step = 0;
    for (let i = 0; i < 15; i++) { const d = Math.abs(e[i] - seen[i]); if (i < 12) turn = Math.max(turn, d); else step = Math.max(step, d); }
    seen.set(e); rest = turn > 6e-5 || step > 8e-4 ? 0 : rest + 1; gentle = drifts; if (!trial) sharpen(); // during a trial `search` decides
  }

  // ---- how many pixels? ----
  const full = () => renderer.getPixelRatio() / still; // pixels of the picture per pixel of the page when nothing is saved
  const least = () => { const page = container.clientWidth * container.clientHeight || 1e6; return clamp(Math.max(0.62, Math.sqrt(3e5 / page)) / full(), 0.3, 1); };
  /** The share at which a picture takes `goal` ms, when it took `ms` with `share`. */
  function fitting(ms, share, goal) { const f = Math.min(fixed, ms * 0.6, goal * 0.7); return clamp(share * Math.sqrt((goal - f) / Math.max(ms - f, 0.1)), least(), 1); }
  function set(s, m) { if (s < 1 && Math.abs(s / still - 1) < NOTE) s = Math.max(still, m); still = s; moving = Math.min(m, s); setShare(still); if (!trial) sharpen(); }
  /** Would `share` make the picture so blurred that the model should rather get simpler? */
  const blurred = (share, n = detail) => n < details && (share * full() < BLURRED[n] || share <= least() * 1.02);
  function simpler() {
    setDetail(++detail, trial); simplified = performance.now();
    if (!trial) patience = simplified - raised < 15000 ? Infinity : Math.max(20000, patience * 4); // more has just been tried and was too much: leave it; otherwise wait longer every time, so that the model does not change to and fro
  }
  function adapt(ms, slow) {
    const calm = rest > 8 || gentle, idle = calm && moving < still, goal = idle ? RESTING : MOVING, now = idle ? still : moving;
    if (calm && !slow) { // the trial pictures may have been slow only because the device was still busy with the page: step by step everything comes back that it can do
      const more = ms * 1.35, m = fitting(more, now, MOVING), s = fitting(ms, now, RESTING);
      if (detail && !blurred(m * 0.88, detail - 1) && fitting(more, now, RESTING) > 0.95 && performance.now() - Math.max(simplified, raised) > patience) { setDetail(--detail); raised = performance.now(); set(1, m); ignore = 3; return true; } // only if that is also fast enough while the view moves
      if (!idle && ms < MOVING * 1.25 && s > still * (1 + NOTE)) { set(s, Math.max(moving, fitting(ms, now, MOVING))); ignore = 3; return true; } // at rest a picture may take longer
    }
    if (ms > goal * 0.7 && ms < goal * (slow ? 1.02 : 1.25)) return false;
    const want = fitting(ms, now, goal);
    if (ms > goal && blurred(want)) simpler();
    else if (Math.abs(want / now - 1) < NOTE && !(want === 1 && now < 1)) return false;
    if (idle) set(Math.max(want, moving), moving); else set(ms > goal ? Math.max(want, Math.min(still, fitting(ms, now, RESTING))) : Math.max(still, want), want);
    ignore = 3; return true;
  }

  /** Before the model is shown: finds the right number of pixels with a few pictures. Returns false if it is too slow for this device whatever one does. */
  async function calibrate(draw) {
    trial = true; try { await search(draw); } finally { trial = false; } post.setSharpness(moving / still, true); draw(); rest = 9; sharpen(); draw(); rest = 0; // both pictures have been used once: no pause when the view starts to move or comes to rest
    if (cost > POOR && detail === details && moving <= least() * 1.05) stepDown(); return cost < USELESS;
  }
  async function search(draw) {
    if (document.hidden) await new Promise((done) => { document.addEventListener('visibilitychange', done, { once: true }); }); // browsers slow down tabs in the background
    /** The shortest of a few pictures with this share of the pixels, drawn as while the view moves. */
    const time = (share, ms = 90) => { post.setSharpness(share, true); let best = Infinity, all = 0; while (all < ms) { const a = measure(draw); all += a + 1; best = Math.min(best, a); } return best; };
    const ms = cost = time(1, 200); if (ms <= MOVING) return; // the first pictures take longer: graphics cards that save power need a moment until they run at full speed
    if (ms > HOPELESS) { while (detail < details) simpler(); set(least(), least()); cost = measure(draw); return; }
    const small = clamp(0.9 / full(), least(), 0.7); let less = time(small); // the same with fewer pixels: what is left does not depend on their number
    fixed = clamp(less - ((ms - less) * small * small) / (1 - small * small), 0, less);
    while (blurred(fitting(less, small, MOVING))) { simpler(); const t = time(small); fixed = Math.max(0, fixed - Math.max(0, less - t)); less = t; }
    const m = fitting(less, small, MOVING), s = fitting(less, small, RESTING); cost = less; set(s < 1 && s < m * 1.15 ? m : s, m);
  }

  // ---- the running picture ----
  let hud = null;
  if (new URLSearchParams(location.search).has('debug')) {
    hud = document.createElement('pre');
    hud.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:6px 8px;background:rgba(0,0,0,.6);color:#9f9;font:11px/1.35 ui-monospace,monospace;border-radius:6px;pointer-events:none';
    document.body.appendChild(hud);
  }
  const pace = () => (rest > 30 && QUALITY.calm ? 1000 / QUALITY.calm - 4 : TIER === 'ultra' ? 0 : 9); // ms between two pictures at least: very fast screens get every second one, and so do phones at rest, which keeps them cool

  /** Once per refresh of the screen: is a picture due? */
  function tick() {
    const now = performance.now();
    if (!shown || paused) { last = 0; return false; }
    if (now - last < pace()) return false;
    if (ignore) ignore--; else if (last) { sum += now - last; longest = Math.max(longest, now - last); count++; }
    last = now; return true;
  }
  /** Before more detail is thought of: what does a picture take apart from its pixels? At the start the device may have been busy with the page. Nobody sees these trial pictures: the real one follows at once. */
  function weigh(draw) {
    if (!detail || weighed === detail || !(rest > 8 || gentle) || performance.now() - Math.max(simplified, raised) < patience) return; weighed = detail;
    const small = moving < still * 0.8 ? moving / still : 0.7, time = (share, moves) => { post.setSharpness(share, moves); return Math.min(measure(draw), measure(draw)); };
    trial = true; const less = time(small, true), all = time(1, false); trial = false; fixed = clamp(less - ((all - less) * small * small) / (1 - small * small), 0, less);
  }
  /** Draws a picture. If they come slowly, or could perhaps be sharper, it is timed as well. */
  function frame(draw) {
    if (ignore || !(count >= 20 || (sum > 500 && count > 1))) return draw();
    const now = performance.now(), mean = (sum - longest) / (count - 1), calm = rest > 30 && QUALITY.calm, slow = mean > (resting() && moving < still ? RESTING : MOVING) * 1.45 && !calm; // without the longest one: a hiccup says nothing
    sum = count = longest = 0;
    if (hud) { const i = renderer.info.render; hud.textContent = `${TIER} tier, detail ${detail}\n${(1000 / mean).toFixed(0)} pictures/s, ${cost.toFixed(1)} ms\n${(renderer.getPixelRatio() * post.sharpness).toFixed(2)} of ${full().toFixed(2)} pixels, ${post.picture.samples} samples\n${i.calls} calls, ${(i.triangles / 1e6).toFixed(2)} M triangles`; }
    if ((!slow && still === 1 && moving === 1 && (!detail || patience === Infinity)) || now < next) return draw(); // nothing to gain
    const was = detail; weigh(draw); cost = Math.min(measure(draw), mean * 1.3); next = adapt(cost, slow) ? (detail === was ? 0 : now + 900) : now + 2500; // while trees change from one version to the other both are drawn
  }
  /** The next picture does extra work: it says nothing about how fast the scene runs. */
  const ignoreFrame = () => { ignore = 2; sum = count = longest = 0; };
  return { tick, frame, look, calibrate, ignoreFrame, setPaused: (v) => { paused = v; }, get state() { return { still, moving, detail, cost, fixed, sharp: resting() }; } };
}
