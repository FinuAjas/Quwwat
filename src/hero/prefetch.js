/**
 * All downloads of the 3D scene (no three.js here). main.js calls `prefetchHero()` the moment it decides to show the
 * scene: the code and three.js are fetched at once, the files in public/live3d in the order in which the scene is put
 * together. The modules then ask for their files with `bytes()`, `json()` and `bitmap()`: they get the early download
 * when there is one, and a request of their own otherwise.
 */
import { getTier, isStrong } from './tier.js';

export const LIVE = './public/live3d/';

// What is needed for the first picture, with the KB to download for the progress bar (a wrong size only makes the bar uneven).
// tools/live3d/manifest.py rewrites these lists. full = every tier but low, small = only the tier low.
const FILES = {
  // <files>
  all: {
    'birds.bin': 44,
    'cars.glb': 204,
    'cars.json': 13,
    'details-far.bin': 104,
    'details-far.json': 2,
    'ground-kind.png': 18,
    'people.bin': 1124,
    'people.json': 36,
    'places.bin': 85,
    'places.json': 1,
    'plants/low.bin': 52,
    'plants/low.json': 3,
    'plants/low.webp': 251,
    'rocks.bin': 218,
    'rocks.json': 2,
    'site.glb': 1305,
    'sky/around.webp': 18,
    'sky/pool.webp': 26,
    'sky/sky-dome.webp': 58,
    'surface/caustics.webp': 24,
    'surface/ground-detail.webp': 104,
    'surface/noise.webp': 71,
    'surface/prints-far.webp': 25,
    'surface/rock-normal.webp': 32,
    'surface/rock.webp': 62,
    'surface/roof-height.webp': 9,
    'surface/roof.webp': 55,
    'surface/sandstone.webp': 58,
    'surface/stone.webp': 75,
    'surface/water.webp': 7,
    'surface/wood.webp': 13,
    'trees/64/arecaA.webp': 37,
    'trees/64/arecaB.webp': 33,
    'trees/64/ashoka.webp': 54,
    'trees/64/cocoA.webp': 76,
    'trees/64/cocoB.webp': 69,
    'trees/64/cocoC.webp': 84,
    'trees/64/jackA.webp': 97,
    'trees/64/jackB.webp': 100,
    'trees/64/mangoA.webp': 124,
    'trees/64/mangoB.webp': 101,
    'trees/64/mangoC.webp': 129,
    'trees/64/rainA.webp': 95,
    'trees/64/rainB.webp': 93,
    'trees/64/shadow.webp': 61,
    'trees/64/teakA.webp': 86,
    'trees/64/trees.json': 12,
    'trees/trees.bin': 186,
  },
  full: {
    'ground-light.webp': 625,
    'ground-valley.webp': 347,
    'plants/bark.webp': 13,
    'plants/trees.bin': 570,
    'plants/trees.json': 5,
    'plants/trees.webp': 244,
    'sky/sky-horizon.webp': 130,
  },
  small: {
    'ground-light-small.webp': 216,
    'ground-valley-small.webp': 95,
    'sky/sky-horizon-small.webp': 70,
  },
  // </files>
};
// Models are also stored gzipped, as <name>.gz, because many web hosts send .glb and .bin files uncompressed.
const PACKED = new Set([
  // <packed>
  'cars-near.glb',
  'cars.glb',
  'details-far.bin',
  'details-play-small.bin',
  'details-play.bin',
  'details-stage-small.bin',
  'details-stage.bin',
  'people-near.bin',
  'people.bin',
  'plants/trees.bin',
  'rocks.bin',
  'site.glb',
  // </packed>
]);

// The scene is put together in this order (beginnings of names, '' = the rest: pictures that only have to be there in the end).
const ORDER = ['site.glb', 'trees/64/trees.json', 'trees/trees.bin', 'trees/64/', 'sky/sky-', 'plants/', 'places.', 'ground-kind', 'rocks.', 'people.', 'details-far.', 'cars.', 'birds.', ''];

// The scene's own code, also written by the tool: preloaded in parallel instead of being discovered one import level at a time.
const MODULES = [/* <modules> */'app.js', 'scene.js', 'tier.js', 'lighting.js', 'hills.js', 'loader.js', 'prefetch.js', 'performance.js', 'prepare.js', 'terrainHeight.js', 'obstacles.js', 'controls.js', 'ui.js', 'hotspots.js', 'labels.js', 'capture.js', 'forest.js', 'trees.js', 'garden.js', 'lawn.js', 'cars.js', 'people.js', 'details.js', 'post.js', 'life.js', 'ground.js', 'surfaces.js', 'water.js', 'fountain.js', 'motion.js', 'config.js', 'fresh.js', 'assets.js', 'shots.js', 'view.js', 'packed.js', 'blossoms.js'/* </modules> */];
// The same from the CDN.
// Must match the import map in index.html and mountain-courtyard.html; a stale entry only costs a wasted request.
const THREE_BASE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const THREE_MODULES = [
  'build/three.module.min.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/renderers/CSS2DRenderer.js',
  'examples/jsm/libs/meshopt_decoder.module.js',
  // imported by the modules above: listed too, so they do not wait for their importer to arrive
  'examples/jsm/utils/BufferGeometryUtils.js',
];

const pending = new Map(); // absolute URL -> its download, see `later`
let started = false, total = 0, loaded = 0, report = () => {};
const absolute = (path) => new URL(path, document.baseURI).href;
const packedUrls = new Set([...PACKED].map((name) => absolute(LIVE + name)));
/** Where to download a file: its packed copy, if there is one and the browser can unpack it. */
const source = (url) => ('DecompressionStream' in globalThis && packedUrls.has(url) ? `${url}.gz` : url);

/** Undo the gzip of a packed copy. Some hosts do that on the way already: then the file does not start with 1f 8b any more. */
async function unpack(buffer) {
  const [a, b] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (a !== 0x1f || b !== 0x8b) return buffer;
  try { return await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); } catch (err) { throw final(err); }
}
/** Marks a fault that asking again does not mend. */
const final = (err) => Object.assign(err, { final: true });

/** Start the downloads of the Mountain Courtyard scene and its code. Safe to call more than once. */
export const prefetchHero = () => prefetchFiles(LIVE, { ...FILES.all, ...(getTier() === 'low' && !isStrong() ? FILES.small : FILES.full) }, { order: ORDER, modules: MODULES.map((name) => `./src/hero/${name}`) });

/**
 * The same for any list of files in `folder`: { name: size in KB }. Only the first list counts. `order` = beginnings of names: what comes
 * first there is fetched first. `modules` = the page's own code, `without` = shared modules it does not use, `packed` = more files with a packed copy.
 */
export function prefetchFiles(folder, files, { order = [''], modules = [], without = null, packed = [] } = {}) {
  for (const name of packed) packedUrls.add(absolute(folder + name));
  if (started) return;
  started = true;
  const code = (href, more = {}) => document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'modulepreload', href, ...more }));
  for (const path of THREE_MODULES) if (!without?.test(path)) code(THREE_BASE + path, { crossOrigin: 'anonymous' });
  for (const path of modules) code(path);
  const place = ([name]) => order.findIndex((start) => name.startsWith(start));
  for (const [name, kb] of Object.entries(files).sort((a, b) => place(a) - place(b))) { total += kb * 1024; later(absolute(folder + name), kb * 1024); }
  since = performance.now(); next();
}

/**
 * The files are fetched one after the other, so that the model can be put together while the rest is on its way. All at once they would
 * share the line, and the largest, which everything else waits for, would come last. To keep the line busy the next ones start early
 * enough: always as much is on its way as arrives in a third of a second.
 */
const queue = [];
let flight = 0, since = 0; // bytes on their way; when it began
const next = () => { const most = Math.max(256e3, (loaded / Math.max(300, performance.now() - since)) * 330); while (queue.length && flight < most) queue.shift().begin(); };
function later(url, size) {
  let begun = false, got = 0, settle; const job = { data: new Promise((resolve) => { settle = resolve; }) }; job.data.catch(() => {}); // `bytes` asks again
  /** `n` bytes of the file are there. */
  job.arrived = (n) => { const step = Math.min(n, size) - got; if (step <= 0) return; got += step; loaded += step; flight -= step; report(loaded / total); next(); };
  job.begin = () => { if (begun) return; begun = true; flight += size; settle(download(url, job).finally(() => { flight -= size - got; next(); })); };
  pending.set(url, job); queue.push(job); return job;
}

/** Fetches files that will probably be wanted soon: `bytes` hands them out when somebody asks. */
export function prefetchLater(paths) {
  for (const url of paths.map(absolute)) if (!pending.has(url)) later(url, 0).begin();
}

/** `fn(share)` is called with the share (0-1) of the early downloads that has arrived. */
export function onDownload(fn) { report = fn; fn(total ? loaded / total : 0); }

/** Fetches a file: its packed copy, if there is one. A phone's line may break off for a moment: then it asks again, a little later. */
async function download(url, job = null) {
  const pauses = [300, 1000, 3000]; let from = source(url);
  for (;;) {
    try { return await attempt(from, job); } catch (err) {
      if (err.final && from !== url) from = url; // no packed copy, or a damaged one: the file as it is
      else if (err.final || !pauses.length) throw err;
      else await new Promise((resolve) => setTimeout(resolve, pauses.shift()));
    }
  }
}
async function attempt(from, job) {
  const res = await fetch(from), finish = from.endsWith('.gz') ? unpack : (buffer) => buffer;
  if (!res.ok) { const err = new Error(`${res.status} ${res.statusText} for ${from}`); throw res.status < 500 ? final(err) : err; }
  if (!job || !res.body) { const all = await res.arrayBuffer(); job?.arrived(Infinity); return finish(all); }
  const reader = res.body.getReader(), chunks = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); length += value.byteLength; job.arrived(length);
  }
  job.arrived(Infinity); // the sizes in the list are rounded
  const out = new Uint8Array(length); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return finish(out.buffer);
}

/** A file's bytes. An early download is handed out once (its memory then belongs to the caller). `hurry`: if it still waits for its turn, it starts now. */
export async function bytes(path, hurry = true) {
  const url = absolute(path), early = pending.get(url);
  pending.delete(url); if (hurry) early?.begin();
  try { if (early) return await early.data; } catch { /* that may have been a while ago: once more */ }
  return download(url);
}
export const json = async (path) => JSON.parse(new TextDecoder().decode(await bytes(path)));
/** A picture, decoded off the main thread, with its stored values untouched (no colour management, no alpha multiplication). */
export const bitmap = async (path) => decode(new Blob([await bytes(path, false)])); // most pictures only have to be there in the end
/** The same for one that is here already. */
export async function decode(blob) {
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { return createImageBitmap(blob); }
}
