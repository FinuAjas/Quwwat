import { QUALITY, TIER } from './config.js';
import { drew, isWeak, stepDown } from './tier.js';

/**
 * Keeps the model fluid on every device, and as sharp as that allows.
 *
 * What counts is whether the pictures come in time, in step with the screen. As long as they do, the picture gets more pixels
 * step by step, until it has all the screen can show. When they come late twice in a row, what a picture costs is measured by
 * waiting for the graphics card before and after it, and it gets as many pixels as fit: fewer while the view moves, more when
 * it rests and one looks closely. Before it would get blurred, the model itself gets simpler.
 *
 * Neither number tells the truth on its own. The cost: phones and laptops let the graphics card doze while it has little to
 * do, and the same picture then takes two or three times as long as it has to; so what was given up is tried again later.
 * The time between pictures: to save power, phones show only 30 of them a second, however quick they are ready; so the
 * screen's own beat is learned while nothing is drawn.
 *
 * `calibrate` finds a first setting before the model is shown, `frame` watches over it afterwards.
 * Also: no drawing while the model is scrolled out of view or covered; ?debug shows the numbers.
 *
 * Devices with hardly any graphics power (`isWeak`) go by other rules, because a picture takes a tenth of a second and more there: see `sparingly`.
 */
const MOVING = 14, RESTING = 30; // milliseconds a picture may take: while the view moves, and while only people, cars and leaves do
const LATE = 1.18, STEP = 1.2, PATIENCE = [700, 2000, 4000]; // late = this much slower than the screen could take them; sharper = this much more width and height at a time, after so many ms in time (the second once it has been too much, the third before more of the model is tried)
const BLURRED = [[0.95, 0.6], [0.8, 0.48]]; // with fewer pixels than this per pixel of the page, or than this share of what the screen can show, rather draw a simpler model: the first step, the second
const NOTE = 0.08, HOPELESS = 400, POOR = 45, USELESS = 160; // changes smaller than this are not worth the effort; a picture that takes this long (ms) needs no closer look; if it takes that long with the fewest pixels, a lower tier is better next time; or the rules for the weakest devices at once
// The weakest devices: ms a picture may take in motion and at rest, pixels it has at least, and how long it may take with these before the model is of no use; a view that has not moved for `pause` ms rests
const WEAK = { moving: 60, resting: 800, least: 9e4, useless: 1500, pause: 250 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A picture that fails must not be the last one: the browser would not be asked for another. */
export function steadily(frame) { let faults = 0; return () => { try { frame(); } catch (err) { if (faults++ < 9) console.error(err); } }; }

/** `setShare` comes from createScene. `setDetail(n)` makes the model simpler: 0 = all of it, up to `details` steps, and one more on the weakest devices. */
export function createPerformance({ renderer, container, camera, post, setShare, setDetail = () => {}, details = 0 }) {
  const gl = renderer.getContext(), pixel = new Uint8Array(4); let weak = isWeak();
  let still = 1, moving = 1, fine = 1, detail = 0, fixed = 4; // shares of the full width and height, at rest and in motion (fine: see `ready`); fixed = ms of a picture that do not depend on its size
  let shown = true, paused = false, probing = false, ignore = 0, last = 0, sum = 0, count = 0, longest = 0, cost = 0, rest = 0, script = 0; // probing = `search` chooses the number of pixels, whether the view moves or not
  new IntersectionObserver(([e]) => { shown = e.isIntersecting; wake(); }, { threshold: 0.01 }).observe(container);

  const settle = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // the answer only comes when everything is drawn
  /** What a picture costs, in ms. The script and the graphics card work at the same time: what counts is the slower of the two. Several in a row show that best, and they wake the card up. */
  function measure(draw, several = 1) {
    settle(); const t = performance.now(); for (let i = 0; i < several; i++) draw(); const a = performance.now() - t; settle(); const b = performance.now() - t;
    script = a / several; return several > 1 ? b / several : Math.max(script, b - a * 0.7);
  }

  // ---- the beat of the screen: ms from one picture to the next when nothing holds it up ----
  let beat = 1000 / 60, before = 0, watching = true; const gaps = [];
  function learn(gap) { if (gap > 2 && gap < 60) gaps.push(gap); if (gaps.length < 8) return; if (gaps.length > 24) gaps.shift(); let near = []; for (const a of gaps) { const same = gaps.filter((g) => Math.abs(g - a) < a * 0.08); if (same.length > near.length) near = same; } beat = clamp(near.reduce((a, g) => a + g, 0) / near.length, 4, 34); } // the most common one: work on the page makes some longer and the next ones shorter
  (function watch() { if (!watching) return; const now = performance.now(); if (before) learn(now - before); before = now; requestAnimationFrame(watch); }()); // while the model is on its way
  const calmly = () => rest > 30, calm = () => calmly() && Boolean(QUALITY.calm);
  const pace = () => (calm() ? 1000 / QUALITY.calm - 4 : TIER === 'ultra' && !calmly() ? 0 : 9); // ms between two pictures at least: very fast screens get every second one (the strongest cards only once the view rests), and so do phones at rest, which keeps them cool
  const gap = () => beat * Math.max(1, Math.ceil(pace() / beat - 0.05));

  // ---- does the view move? ----
  const seen = new Float32Array(18), resting = () => moving >= still || (weak ? performance.now() - moved > WEAK.pause : rest > 8); let moved = -1e4; // when it did last
  const moves = () => { const e = camera.matrixWorld.elements, l = camera.projectionMatrix.elements; let turn = Math.max(Math.abs(l[5] - seen[16]), Math.abs(l[9] - seen[17])) / 10, step = 0; /* the lens: on foot one zooms with it */ for (let i = 0; i < 15; i++) { const d = Math.abs(e[i] - seen[i]); if (i < 12) turn = Math.max(turn, d); else step = Math.max(step, d); } return turn > 6e-5 || step > 8e-4; };
  /** Call when the camera stands where the next picture is taken from. */
  function look() {
    drew(); if (moves() && !jumped) { rest = 0; moved = performance.now(); } else rest++; jumped = false;
    seen.set(camera.matrixWorld.elements); seen[16] = camera.projectionMatrix.elements[5]; seen[17] = camera.projectionMatrix.elements[9]; sharp = resting(); if (!probing) post.setSharpness(sharp ? fine / still : moving / still);
  }

  // ---- how many pixels? ----
  const full = () => renderer.getPixelRatio() / still; // pixels of the picture per pixel of the page when nothing is saved
  const least = () => { const page = container.clientWidth * container.clientHeight || 1e6; return weak ? clamp(Math.max(0.34, Math.sqrt(WEAK.least / page)) / full(), 0.15, 1) : clamp(Math.max(0.62, Math.sqrt(3e5 / page)) / full(), 0.3, 1); };
  /** The share at which a picture takes `goal` ms, when it took `ms` with `share`. */
  function fitting(ms, share, goal) { const f = Math.min(fixed, ms * 0.6, goal * 0.7); return clamp(share * Math.sqrt((goal - f) / Math.max(ms - f, 0.1)), least(), 1); }
  /** Returns whether the canvas is empty now (scene.js): then something has to be drawn. */
  function set(s, m) { still = fine = s; moving = Math.min(m, s); const empty = setShare(still); post.setSharpness(resting() ? 1 : moving / still); ignore = 3; return empty; }
  /** Would `share` make the picture so blurred that the model should rather get simpler? */
  const blurred = (share) => detail < details && (share * full() < enough(detail) || share <= least() * 1.02), enough = (n) => Math.max(BLURRED[n][0], BLURRED[n][1] * full());
  function simpler() { setDetail(++detail); ignore = 3; }

  // ---- before the model is shown ----
  /** Finds the right number of pixels with a few pictures. Returns false if it is too slow for this device whatever one does. (Slower than USELESS: this page already goes on with the rules for the weakest devices, the next one has the model for them.) */
  async function calibrate(draw) {
    watching = false; if (document.hidden) await new Promise((done) => { document.addEventListener('visibilitychange', done, { once: true }); }); // browsers slow down tabs in the background
    probing = true; (weak ? estimate : search)(draw); probing = false; ignore = 5; if (!weak && cost > POOR && detail === details && moving <= least() * 1.05) { stepDown(); if (cost > USELESS) { weak = probing = true; estimate(draw); probing = false; } } return !weak || cost < WEAK.useless;
  }
  function search(draw) {
    /** The best of several goes: the first ones wake the graphics card up. */
    function time(most) {
      const from = performance.now(); let best = measure(draw); if (best > 60) best = Math.min(best, measure(draw)); if (best > 120) return best;
      for (let same = 0; same < 2 && performance.now() - from < most;) { const t = measure(draw, clamp(Math.round(50 / best), 3, 8)); same = t < best * 0.93 ? 0 : same + 1; best = Math.min(best, t); } return best;
    }
    const goal = Math.max(MOVING, beat * 0.84); rest = 99; post.setSharpness(1); measure(draw); const ms = cost = time(500); // the very first picture does not count: everything is handed to the graphics card with it
    if (ms <= goal) return;
    if (ms > HOPELESS) { while (detail < details) simpler(); set(least(), least()); cost = measure(draw); return; }
    const small = clamp(0.9 / full(), least(), 0.7); post.setSharpness(small); let less = time(150); // the same with fewer pixels: what is left does not depend on their number
    fixed = clamp(less - ((ms - less) * small * small) / (1 - small * small), 0, less);
    while (blurred(fitting(less, small, goal))) { simpler(); const t = time(150); fixed = Math.max(0, fixed - Math.max(0, less - t)); less = t; }
    const m = fitting(less, small, goal), s = fitting(less, small, Math.max(goal, RESTING)); cost = fixed + Math.max(0, less - fixed) * (m / small) ** 2; if (m < 1 - NOTE) set(s < m * 1.15 ? m : s, m); // cost = with the pixels it gets in motion
    post.setSharpness(moving / still); draw(); rest = 0; // both pictures have been used once: no pause when the view starts to move
  }

  /** The same for the weakest devices: a few pictures with few pixels have to do. */
  function estimate(draw) {
    while (detail <= details) simpler(); const small = least(), more = Math.min(1, small * 1.5), time = (share) => { post.setSharpness(share); const t = performance.now(); draw(); settle(); return performance.now() - t; };
    time(small); cost = time(small); if (cost < WEAK.useless) fixed = clamp(cost - Math.max(0, time(more) - cost) / (more * more - small * small) * small * small, 0, cost); // the first one does not count
    set(Math.max(fitting(cost, small, WEAK.resting), small), fitting(cost, small, WEAK.moving));
  }

  // ---- the weakest devices: one picture at a time, and none while nothing changes ----
  let under = null, from = 0, sharp = false, holds = false, jumped = false, failed = false, sign = '', again = Infinity; // under = what the graphics card is busy with, since `from` (0: not a picture); sharp = the last picture was one of a resting view; holds = the view stands still, and with it people, cars and leaves; failed = there was an error in the last one; sign = what was to be seen in it besides (null: whatever is to be seen now); again = when a resting view is drawn once more
  /** Parts have arrived, or the model is on screen again. */
  function wake() { again = performance.now() + 300; }
  function hand() { under = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
  /** The graphics card is asked whether it is done, never waited for: so the rest of the page answers at once. What the last picture took decides how many pixels the next one may have in motion. */
  function ready() {
    if (!under) return true; if (gl.clientWaitSync(under, gl.SYNC_FLUSH_COMMANDS_BIT, 0) === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(under); under = null; if (!from) return true; cost = performance.now() - from; from = 0; if (hud) numbers(1000 / cost);
    if (sharp) { const was = fine; fine = cost > WEAK.resting * 1.6 ? Math.max(moving, fine * 0.85) : cost < WEAK.resting * 0.6 ? Math.min(still, fine * 1.15) : fine; if (fine > was) again = Math.min(again, performance.now()); return true; } // one that took long is seen for long, too; one that was ready soon is drawn once more, sharper
    const want = fitting(cost, moving, WEAK.moving); if (Math.abs(want / moving - 1) > 0.1) moving = clamp(want, moving * 0.7, Math.min(still, moving * 1.2)); return true;
  }
  /** `aim` moves the camera on and returns in a word what is to be seen besides; `extra` does a piece of other work for the graphics card, if there is some left: it waits until the view rests. */
  function sparingly(draw, aim, extra) {
    const word = aim(); sign ??= word; camera.updateMatrixWorld(); const now = performance.now(), turns = moves();
    if (!turns && now - moved < WEAK.pause) return; if (!turns && sharp && !failed && word === sign && now < again) { if (extra?.()) hand(); return; }
    if (now >= again) again = Infinity; sign = word; holds = !turns; from = now; post.setSharpness(turns && moving < still ? moving / still : fine / still); failed = true; draw(); failed = false; hand(); // the sharpness first: how detailed the plants are depends on it, and there may be no other picture
  }
  /** The view has jumped to another place behind a curtain. Resolves once it may be lifted: on the weakest devices when the picture is there, a sharp one. */
  async function arrive(draw) {
    if (!weak) return draw(); camera.updateMatrixWorld(); jumped = holds = true; moved = -1e4; sign = null; from = performance.now(); post.setSharpness(fine / still); draw(); hand();
    while (!ready()) await new Promise((done) => setTimeout(done, 30));
  }

  // ---- the running picture ----
  let hud = null;
  if (new URLSearchParams(location.search).has('debug')) {
    hud = document.createElement('pre');
    hud.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:6px 8px;background:rgba(0,0,0,.6);color:#9f9;font:11px/1.35 ui-monospace,monospace;border-radius:6px;pointer-events:none';
    document.body.appendChild(hud);
  }
  function numbers(speed) { const i = renderer.info.render; hud.textContent = `${TIER} tier, detail ${detail}\n${speed.toFixed(0)} pictures/s (screen ${(1000 / beat).toFixed(0)}), ${cost.toFixed(1)} ms\n${(renderer.getPixelRatio() * post.sharpness).toFixed(2)} of ${full().toFixed(2)} pixels\n${i.calls} calls, ${(i.triangles / 1e6).toFixed(2)} M triangles`; }
  // At rest (a second, sharper picture, or phones that draw fewer of them) and in motion are judged apart: how long in time, how often late, late although ready in time, and what was too much until when.
  const states = [0, 1].map(() => ({ good: 0, late: 0, odd: 0, limit: 9, until: 0, wait: 15000, from: 0 })), more = { until: 0, wait: 30000 }; // more = when to try more of the model again
  const idle = () => rest > 8 && (moving < still || calm());
  let current = null, skipped = false;

  /** Once per refresh of the screen: is a picture due? */
  function tick() {
    const now = performance.now(); if (weak) return shown && !paused && ready();
    if (skipped && !paused && shown) learn(now - before); before = now; skipped = true;
    if (!shown || paused) { last = 0; return false; }
    if (now - last < pace()) return false;
    skipped = false; const at = states[idle() ? 0 : 1]; if (at !== current) { current = at; sum = count = longest = 0; ignore = Math.max(ignore, 1); }
    if (ignore) ignore--; else if (last) { sum += now - last; longest = Math.max(longest, now - last); count++; }
    last = now; return true;
  }
  /** Draws a picture, and looks every twenty of them (or half a second) whether they came in time. `aim` and `extra`: see `sparingly`. */
  function frame(draw, aim, extra) {
    if (weak) return sparingly(draw, aim, extra);
    if (ignore || !(count >= 20 || (sum > 500 && count > 1))) return draw();
    const mean = (sum - longest) / (count - 1), took = sum, at = current, quiet = at === states[0]; sum = count = longest = 0; // without the longest one: a hiccup says nothing
    if (mean < beat * 0.75) beat = Math.max(4, mean); // they can never come faster than the screen takes them
    const wanted = Math.max(gap(), quiet ? 1000 / 30 : 1000 / 60), goal = Math.max(quiet ? RESTING : MOVING, gap() * 0.84);
    if (hud) numbers(1000 / mean);
    if (mean <= wanted * LATE) { at.late = at.odd = 0; at.good += took; return sharper(draw, at, quiet); }
    at.good = 0; if (++at.late < 2 && mean < wanted * 2) return draw();
    cost = measure(draw); ignore = 2;
    if (cost > goal * 0.9 && script < cost * 0.95) return slower(draw, at, quiet, goal);
    if (++at.odd >= 3) { beat = clamp(mean / Math.max(1, Math.round(gap() / beat)), 4, 34); gaps.length = 0; for (const s of states) Object.assign(s, { late: 0, odd: 0, limit: 9, until: 0, wait: 15000, from: 0 }); Object.assign(more, { until: 0, wait: 30000 }); } // the graphics card is ready in time, and yet they come late: power saving has changed the beat of the screen, or the page is busy. Fewer pixels would not help
  }
  /** They come late because they take too long. */
  function slower(draw, at, quiet, goal) {
    const share = quiet ? still : moving, now = performance.now(), back = at.from && now - at.from.at < 5000 ? at.from.share : 0; at.from = 0; at.late = at.odd = 0;
    at.limit = share; at.until = now + at.wait; at.wait = Math.min(at.wait * 2, 240000);
    const want = Math.max(back, Math.min(fitting(cost, share, goal * 0.95), share * (1 - NOTE)));
    if (share <= least() * 1.02 || (!back && blurred(want))) { if (detail < details) { simpler(); more.until = now + more.wait; more.wait = Math.min(more.wait * 2, 300000); } else if (cost > POOR) stepDown(); return; }
    if (quiet ? set(Math.max(want, least()), Math.min(moving, want)) : set(Math.max(want, Math.min(still, fitting(cost, share, Math.max(goal, RESTING)))), want)) draw();
  }
  /** They come in time. For long enough? Then with more pixels; and when there are some to spare, with more of the model. */
  function sharper(draw, at, quiet) {
    const share = quiet ? still : moving, now = performance.now(); let next = Math.min(1, share * STEP); if (next > 0.9) next = 1;
    if (detail && !quiet && share * full() > Math.min(enough(detail - 1) * 1.3, full() * 0.97) && at.good > PATIENCE[2] && now > more.until) { setDetail(--detail); at.good = 0; ignore = 3; }
    else if (share < 1 && at.good >= PATIENCE[at.limit < 9 ? 1 : 0] && (next < at.limit * 0.97 || now > at.until)) { at.good = 0; at.from = { share, at: now }; if (quiet) set(next, moving); else set(Math.max(still, next), next); }
    draw();
  }
  /** The next picture does extra work: it says nothing about how fast the scene runs. */
  const ignoreFrame = () => { ignore = Math.max(ignore, 2); sum = count = longest = 0; wake(); };
  return { tick, frame, look, arrive, calibrate, ignoreFrame, setPaused: (v) => { paused = v; wake(); }, get on() { return shown && !paused; }, get holds() { return weak ? holds : null; }, get state() { return { still, moving, detail, cost, fixed, beat, sharp: resting() }; } };
}
