/**
 * Quality-tier choice (ultra / high / mid / low). Deliberately free of three.js: it runs in the small
 * bootstrap script, before any of the 3D code is downloaded.
 *
 *  - `?tier=ultra|high|mid|low` in the address bar always wins.
 *  - Otherwise a short GPU benchmark (well under a second, first visit only — the result is remembered for this
 *    graphics card, except a slow one, which is re-measured on the next visit)
 *    decides: desktops get any of them, phones and tablets get mid / low. How sharp the picture is does not depend
 *    on the tier: that is measured with the model itself (see performance.js), which also calls `stepDown` when it is
 *    too slow all the same.
 *  - If the benchmark cannot run, the old rule applies: touch or small screens → low, everything else → mid.
 *  - Devices with no graphics acceleration (software rendering) are flagged `tooSlow`: main.js keeps the poster
 *    for them and offers the 3D scene behind a button, because it would crawl or crash the tab.
 */
import { typed } from './fresh.js';

const TIERS = ['ultra', 'high', 'mid', 'low'];
const STORE_KEY = 'mc-hero-tier-v3';
// Median milliseconds for one benchmark batch (see `benchmark`) that ultra, high and mid may take; slower than that = low.
// Only one machine has been measured so far (RTX 5050 laptop: 0.8 ms); by their computing power, graphics cards for games stay below
// 1.4, graphics parts of newer processors below 4.5, those of older office laptops below 30, the fastest phones below 4.5 (?debug logs the result).
// `slow` = only remembered for this visit. Slower than `tooSlow`, or software rendering (no GPU at all): the 3D scene is not started automatically.
export const BENCH = { desktop: [1.4, 4.5, 30], handheld: [0, 0, 4.5], slow: 16, tooSlow: 150, maxMs: 350, samples: 12, draws: 8, size: 512 };

const forced = new URLSearchParams(location.search).get('tier');
const handheld = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 820;
const fallback = handheld ? 'low' : 'mid';
let chosen = TIERS.includes(forced) ? forced : null, lean = new URLSearchParams(location.search).has('lean');

/** The tier in use. Before `pickTier()` has run this is the forced tier or the screen-size rule. */
export const getTier = () => chosen ?? fallback;
/** The model has to do without what needs the most memory: this phone could not hold it (see `markStart`). Try it with ?tier=low&lean. */
export const isLean = () => lean;

/** Older browsers (Safari before 16.4) do not know import maps: for them nothing goes by the name `three`, and trying again is of no use. `err` = what importing the scene failed with. */
export const tooOld = (err) => /specifier|not resolve/i.test(err?.message);

/** What the browser calls the graphics card behind `gl`. */
const nameOf = (gl) => { const dbg = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); };
let card = null; // the one in use now. It changes: laptops have two, and after a driver's crash the browser may go on without any

export function hasWebGL2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) return false;
    card = nameOf(gl); gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

/**
 * Times a fixed fragment-shader workload on a hidden canvas: `draws` full-canvas passes of a 48-step
 * loop per sample, each sample ended by a 1-pixel read-back so the GPU must actually finish.
 * Returns { ms (median per sample), renderer, software } or null when WebGL 2 is unavailable.
 */
export function benchmark() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = BENCH.size;
  let gl = null;
  try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch { /* blocked */ }
  if (!gl) return null;
  try {
    const renderer = nameOf(gl);
    const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
    // No GPU at all: the answer is already known, and the workload below would block the page for about a second
    // on a software renderer (Lighthouse measured a 930 ms long task here).
    if (software) return { ms: Infinity, renderer, software };
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, `#version 300 es
      void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; uniform float uSeed; out vec4 o;
      void main() {
        vec2 p = gl_FragCoord.xy * 0.013 + uSeed; float a = 0.0;
        for (int i = 0; i < 48; i++) { p = vec2(sin(p.y * 1.7 + float(i)), cos(p.x * 1.3 - a)) * 1.1 + p * 0.31; a += fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        o = vec4(vec3(a / 48.0), 1.0);
      }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    const seed = gl.getUniformLocation(prog, 'uSeed'), px = new Uint8Array(4);
    const batch = (k, draws = BENCH.draws) => {
      const t0 = performance.now();
      for (let j = 0; j < draws; j++) { gl.uniform1f(seed, k + j * 0.37); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now() - t0;
    };
    // Warm-up (shader compile, first-use costs) with a single pass first. If one pass alone is already past the
    // "too slow" mark, stop: a full measurement would hold the page up for seconds. (One pass also carries the
    // fixed cost of the read-back, so it is only compared as it is, never scaled up to a full batch.)
    batch(0, 1);
    const probe = batch(1, 1);
    if (probe > BENCH.tooSlow) return { ms: probe * BENCH.draws, renderer, software };
    batch(2);
    const times = [], start = performance.now();
    while (times.length < BENCH.samples && performance.now() - start < BENCH.maxMs) times.push(batch(times.length + 3));
    times.sort((a, b) => a - b);
    return { ms: times[times.length >> 1], renderer, software };
  } catch {
    return null;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Decide the tier once (forced → remembered → benchmark → screen-size rule). Call before loading the 3D code. */
export function pickTier() {
  if (chosen) return { tier: chosen, source: 'forced' };
  try {
    const read = () => JSON.parse(sessionStorage.getItem(STORE_KEY) ?? localStorage.getItem(STORE_KEY) ?? 'null');
    let saved = read();
    if (sessionStorage.getItem(BUSY_KEY)) { sessionStorage.removeItem(BUSY_KEY); if (TIERS.includes(saved?.tier)) { chosen = saved.tier; lean = Boolean(saved.lean); } stepDown(true); saved = read(); }
    if (TIERS.includes(saved?.tier) && (!card || !saved.renderer || saved.renderer === card)) { chosen = saved.tier; lean = Boolean(saved.lean); return { ...saved, source: 'remembered' }; } // measured on another graphics card: measure again
  } catch { /* storage blocked or corrupt: measure again */ }
  const b = benchmark();
  if (!b) { chosen = fallback; return { tier: chosen, source: 'screen-size rule' }; }
  chosen = TIERS[(handheld ? BENCH.handheld : BENCH.desktop).findIndex((ms) => b.ms < ms)] ?? 'low';
  const result = { tier: chosen, ms: Number.isFinite(b.ms) ? Math.round(b.ms * 100) / 100 : null, renderer: b.renderer, tooSlow: b.software || b.ms > BENCH.tooSlow };
  // A tab opened in the background can measure many times slower than the GPU really is, so a slow result
  // is only kept for this visit and measured again next time; the others are remembered.
  try { (b.ms > BENCH.slow ? sessionStorage : localStorage).setItem(STORE_KEY, JSON.stringify(result)); } catch { /* private mode */ }
  return { ...result, source: 'benchmark' };
}

/** The model runs badly even with the fewest pixels, or it `crashed`: the next pages of this visit use a simpler one, or the pictures if there is none. */
export function stepDown(crashed = false) {
  if (forced) return;
  const next = TIERS[TIERS.indexOf(getTier()) + 1];
  try { sessionStorage.setItem(STORE_KEY, JSON.stringify(next ? { tier: next } : crashed && !lean ? { tier: 'low', lean: true } : { tier: 'low', lean: true, tooSlow: true, weak: true })); } catch { /* private mode */ }
}

/** The line may fall silent without any error, in a tunnel for instance. `offer` is called once nothing has arrived for a while. Call what this returns whenever something has, and with true when there is nothing more to come. */
export function watchLine(offer) { let timer, over = false; const arrived = (all = false) => { clearTimeout(timer); over ||= all; if (!over) timer = setTimeout(offer, 45000); }; arrived(); return arrived; }

const BUSY_KEY = 'mc-hero-busy'; let busy = 0;
const mark = (on) => { try { if (on) sessionStorage.setItem(BUSY_KEY, '1'); else sessionStorage.removeItem(BUSY_KEY); } catch { /* private mode */ } }, look = () => mark(busy > 0 && !document.hidden); // pages in the background are closed for other reasons
/**
 * A phone that runs out of memory closes the page and loads it again. So a mark is left while the model starts, and while other large parts of it are loaded: if the next page
 * still finds it, the last try ended that way, and `pickTier` takes something simpler. Call what this returns once all of it has been running for a while.
 */
export function markStart() {
  if (!busy) { document.addEventListener('visibilitychange', look); addEventListener('pagehide', () => mark(false)); }
  busy++; look(); let done = false; return () => { if (!done) { done = true; busy--; look(); } };
}

let left = false;
/**
 * Browsers keep a page that was left, to show it at once when the visitor comes back, and with it its model: hundreds of megabytes on the graphics card, where the next page
 * needs room for a model of its own. Three or four pages later there is none left. So the model lets go of everything when its page is left. The page is told that the graphics
 * card is gone, as if the browser had taken it away, and `restartAfterLoss` starts the model again for those who come back.
 */
export function freeWhenLeft(renderer) { addEventListener('pagehide', (e) => { if (e.persisted) { left = true; renderer.forceContextLoss(); } }); }

const LOST_KEY = 'mc-hero-lost', AGAIN = 10 * 60e3; let awake = -Infinity; // awake = when the page was last brought to the front
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake = performance.now(); });
const lostAt = () => { try { return Number(sessionStorage.getItem(LOST_KEY)) || 0; } catch { return 0; } };
/** The graphics card was taken away from the model a short while ago. (Browsers may then refuse WebGL for some time, although they know it.) */
export const wasLost = () => Date.now() - lostAt() < AGAIN;
/**
 * When the graphics card had trouble twice, browsers refuse 3D to the whole site for a while (Chrome: two minutes). A page cannot end that: if it loads itself again, it is
 * refused again. Only the visitor can, with the reload button of the browser. Resolves with true as soon as 3D is allowed again, or with false if the trouble is long over.
 */
export async function allowedAgain() { while (wasLost()) { await new Promise((done) => setTimeout(done, 5000)); if (hasWebGL2()) return true; } return false; }
/**
 * The browser has taken the graphics card away. Often that has nothing to do with the model: the driver starts anew, the computer wakes up or changes to its other
 * graphics card, another page asks too much; phones do it to pages in the background. So the page is loaded again by itself, as soon as the model (`hero`) is in view.
 * Returns false if that is no use, because it has happened in the last ten minutes already, there is no simpler model left, or the visitor sees pictures anyway: then they decide.
 * They also do (`ask` is called) once something is typed into the enquiry form further down: loading the page again would throw it away.
 */
export function restartAfterLoss(hero, ask) {
  const again = () => { if (typed()) ask(); else location.reload(); };
  const inView = () => new IntersectionObserver((seen, watch) => { if (seen.some((e) => e.isIntersecting)) { watch.disconnect(); again(); } }, { threshold: 0.2 }).observe(hero); // somebody who reads further down is not disturbed
  if (hero.classList.contains('is-static')) return false; // the model was ready, but too slow to be shown
  if (left) { inView(); return true; } // pages that were left draw nothing, so this waits until the visitor is back
  if (document.hidden) { document.addEventListener('visibilitychange', again, { once: true }); return true; }
  const repeated = wasLost(), last = lean; if (repeated || performance.now() - awake > 5000) stepDown(true); // lost while the page was away, but only told now: not the model's fault
  try { sessionStorage.setItem(LOST_KEY, String(Date.now())); } catch { return false; } // without this note it might go on for ever
  if (repeated || last) return false;
  setTimeout(inView, 1500); // the driver needs a moment
  return true;
}
