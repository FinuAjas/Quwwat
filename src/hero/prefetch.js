/**
 * All downloads of the 3D scene (no three.js here). main.js calls `prefetchHero()` the moment it decides to show the
 * scene, so every file in public/live3d and the three.js library download at the same time as the scene's own code
 * instead of one after the other. The modules then ask for their files with `bytes()`, `json()` and `bitmap()`: they
 * get the early download when there is one, and a request of their own otherwise.
 */
import { getTier } from './tier.js';

export const LIVE = './public/live3d/';

// What is needed for the first picture, with sizes in KB for the progress bar (a wrong size only makes the bar uneven).
// tools/live3d/manifest.py rewrites this list. full = desktops only (tiers ultra and high), small = phones only (tier low).
const FILES = {
  // <files>
  all: {
    'birds.bin': 44,
    'cars.glb': 287,
    'cars.json': 25,
    'ground-kind.png': 16,
    'ground-valley.webp': 348,
    'people.bin': 1323,
    'people.json': 38,
    'places.bin': 65,
    'places.json': 1,
    'plants/low.bin': 46,
    'plants/low.json': 3,
    'plants/low.webp': 251,
    'rocks.bin': 255,
    'rocks.json': 2,
    'site.glb': 1596,
    'sky/around.webp': 18,
    'sky/pool.webp': 26,
    'sky/sky-dome.webp': 21,
    'sky/sky-horizon.webp': 50,
    'stage.webp': 12,
    'surface/caustics.webp': 24,
    'surface/ground-detail.webp': 104,
    'surface/noise.webp': 71,
    'surface/rock-normal.webp': 32,
    'surface/rock.webp': 62,
    'surface/roof-height.webp': 9,
    'surface/roof.webp': 55,
    'surface/sandstone.webp': 58,
    'surface/stone.webp': 75,
    'surface/water.webp': 7,
    'surface/wood.webp': 13,
    'trees/trees.bin': 186,
  },
  full: {
    'ground-light.webp': 561,
    'plants/bark.webp': 13,
    'plants/trees.bin': 678,
    'plants/trees.json': 5,
    'plants/trees.webp': 244,
    'trees/128/arecaA.webp': 95,
    'trees/128/arecaB.webp': 84,
    'trees/128/ashoka.webp': 172,
    'trees/128/cocoA.webp': 197,
    'trees/128/cocoB.webp': 181,
    'trees/128/cocoC.webp': 225,
    'trees/128/jackA.webp': 338,
    'trees/128/jackB.webp': 345,
    'trees/128/mangoA.webp': 428,
    'trees/128/mangoB.webp': 343,
    'trees/128/mangoC.webp': 460,
    'trees/128/rainA.webp': 355,
    'trees/128/rainB.webp': 339,
    'trees/128/shadow.webp': 61,
    'trees/128/teakA.webp': 289,
    'trees/128/trees.json': 2,
  },
  small: {
    'ground-light-small.webp': 203,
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
    'trees/64/trees.json': 2,
  },
  // </files>
};

// Modules app.js needs from the CDN. Preloaded in parallel instead of being discovered one import level at a time.
// Must match the import map in index.html and mountain-courtyard.html; a stale entry only costs a wasted request.
const THREE_BASE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/';
const THREE_MODULES = [
  'build/three.module.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/postprocessing/EffectComposer.js',
  'examples/jsm/postprocessing/UnrealBloomPass.js',
  'examples/jsm/renderers/CSS2DRenderer.js',
  'examples/jsm/libs/meshopt_decoder.module.js',
  // imported by the modules above: listed too, so they do not wait for their importer to arrive
  'examples/jsm/utils/BufferGeometryUtils.js',
  'examples/jsm/postprocessing/Pass.js',
  'examples/jsm/postprocessing/RenderPass.js',
  'examples/jsm/postprocessing/ShaderPass.js',
  'examples/jsm/postprocessing/MaskPass.js',
  'examples/jsm/shaders/CopyShader.js',
  'examples/jsm/shaders/LuminosityHighPassShader.js',
];

const pending = new Map(); // absolute URL -> Promise<ArrayBuffer>
let started = false, total = 0, loaded = 0, report = () => {};
const absolute = (path) => new URL(path, document.baseURI).href;

/** Start the downloads of the Mountain Courtyard scene and preload three.js. Safe to call more than once. */
export const prefetchHero = () => prefetchFiles(Object.fromEntries(Object.entries({ ...FILES.all, ...(getTier() === 'low' ? FILES.small : FILES.full) }).map(([name, kb]) => [LIVE + name, kb])));

/** The same for any list of files: { path: size in KB }. Only the first list counts. `without` = modules this page does not use. */
export function prefetchFiles(files, { without = null } = {}) {
  if (started) return;
  started = true;
  for (const path of THREE_MODULES) {
    if (without?.test(path)) continue;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.crossOrigin = 'anonymous';
    link.href = THREE_BASE + path;
    document.head.appendChild(link);
  }
  for (const [path, kb] of Object.entries(files)) {
    const url = absolute(path), buffer = download(url, kb * 1024);
    total += kb * 1024;
    buffer.catch(() => {}); // `bytes` retries with a request of its own
    pending.set(url, buffer);
  }
}

/** `fn(share)` is called with the share (0-1) of the early downloads that has arrived. */
export function onDownload(fn) { report = fn; fn(total ? loaded / total : 0); }

async function download(url, size) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  let counted = 0;
  const count = (n) => { const step = Math.min(size, counted + n) - counted; counted += step; loaded += step; report(loaded / total); };
  if (!res.body) { const all = await res.arrayBuffer(); count(size); return all; }
  const reader = res.body.getReader(), chunks = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); length += value.byteLength; count(value.byteLength);
  }
  count(size);
  const out = new Uint8Array(length); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out.buffer;
}

/** A file's bytes. An early download is handed out once (its memory then belongs to the caller). */
export async function bytes(path) {
  const url = absolute(path), early = pending.get(url);
  if (early) { pending.delete(url); try { return await early; } catch { /* ask again below */ } }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.arrayBuffer();
}
export const json = async (path) => JSON.parse(new TextDecoder().decode(await bytes(path)));
/** A picture, decoded off the main thread, with its stored values untouched (no colour management, no alpha multiplication). */
export async function bitmap(path) {
  const blob = new Blob([await bytes(path)]);
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { return createImageBitmap(blob); }
}
