import { getTier, isStrong } from '../hero/tier.js';
import { prefetchFiles, prefetchLater } from '../hero/prefetch.js';
import { load } from '../hero/modules.js';

// What the first picture of the model needs, with sizes in KB for the progress bar. tools/goodhope3d/manifest.py writes
// this list. full = every tier but low, small = only the tier low.
const FILES = {
  // <files>
  all: { 'goodhope3d/balconies.bin': 69, 'goodhope3d/balconies.json': 1, 'goodhope3d/cars.json': 1, 'goodhope3d/grass.png': 74, 'goodhope3d/ground-far.webp': 105, 'goodhope3d/ground-near.webp': 143, 'goodhope3d/litter.bin': 62, 'goodhope3d/litter.json': 1, 'goodhope3d/people.bin': 430, 'goodhope3d/people.json': 14, 'goodhope3d/plants.bin': 817, 'goodhope3d/plants.json': 33, 'goodhope3d/road.webp': 33, 'goodhope3d/shell-tone.webp': 62, 'goodhope3d/shell.bin': 1280, 'goodhope3d/shell.json': 6, 'goodhope3d/trees.bin': 25, 'goodhope3d/walk.json': 1, 'goodhope3d/walk.png': 3, 'live3d/birds.bin': 44, 'live3d/cars.glb': 204, 'live3d/surface/noise.webp': 71, 'live3d/surface/ground-detail.webp': 104, 'live3d/surface/wood.webp': 13, 'live3d/plants/bark.webp': 13, 'live3d/plants/trees.bin': 570, 'live3d/plants/trees.json': 5, 'live3d/plants/trees.webp': 244, 'live3d/trees/64/arecaA.webp': 37, 'live3d/trees/64/arecaB.webp': 33, 'live3d/trees/64/ashoka.webp': 54, 'live3d/trees/64/cocoA.webp': 76, 'live3d/trees/64/cocoB.webp': 69, 'live3d/trees/64/cocoC.webp': 84, 'live3d/trees/64/jackA.webp': 97, 'live3d/trees/64/jackB.webp': 100, 'live3d/trees/64/mangoA.webp': 124, 'live3d/trees/64/mangoB.webp': 101, 'live3d/trees/64/mangoC.webp': 129, 'live3d/trees/64/rainA.webp': 95, 'live3d/trees/64/rainB.webp': 93, 'live3d/trees/64/shadow.webp': 61, 'live3d/trees/64/teakA.webp': 86, 'live3d/trees/64/trees.json': 12 },
  full: { 'goodhope3d/curtains.webp': 24, 'goodhope3d/shell-light.webp': 229, 'goodhope3d/sky/around.webp': 150, 'goodhope3d/sky/sky-dome.webp': 97, 'goodhope3d/sky/sky-horizon.webp': 223, 'goodhope3d/windows.webp': 231 },
  small: { 'goodhope3d/curtains-small.webp': 13, 'goodhope3d/shell-light-small.webp': 104, 'goodhope3d/sky/small/around.webp': 62, 'goodhope3d/sky/small/sky-dome.webp': 53, 'goodhope3d/sky/small/sky-horizon.webp': 116, 'goodhope3d/windows-small.webp': 88 },
  // </files>
};
// Stored gzipped too, as <name>.gz, because many web hosts send .bin files uncompressed.
const PACKED = [/* <packed> */'goodhope3d/people-near.bin', 'goodhope3d/people.bin', 'goodhope3d/rooms.bin', 'goodhope3d/shell.bin'/* </packed> */];

// The code of this page (written by the tool as well), and the order in which the model is put together: beginnings of names, '' = the
// rest, pictures that only have to be there in the end.
const MODULES = [/* <modules> */'goodhope/app.js', 'goodhope/config.js', 'hero/scene.js', 'hero/tier.js', 'hero/lighting.js', 'hero/post.js', 'hero/performance.js', 'hero/prepare.js', 'hero/forest.js', 'hero/trees.js', 'hero/life.js', 'hero/prefetch.js', 'goodhope/downloads.js', 'hero/assets.js', 'goodhope/files.js', 'goodhope/light.js', 'goodhope/shell.js', 'goodhope/glass.js', 'goodhope/plants.js', 'goodhope/grass.js', 'goodhope/lawn.js', 'goodhope/vehicles.js', 'goodhope/people.js', 'goodhope/walkmap.js', 'goodhope/rig.js', 'goodhope/outlook.js', 'goodhope/tour.js', 'goodhope/ui.js', 'goodhope/windows.js', 'goodhope/views.js', 'hero/fresh.js', 'hero/view.js', 'hero/terrainHeight.js', 'hero/ground.js', 'goodhope/plan.js', 'hero/lawn.js', 'hero/loader.js', 'hero/cars.js', 'goodhope/traffic.js', 'goodhope/eyes.js', 'goodhope/rings.js', 'goodhope/smallplans.js', 'goodhope/icons.js'/* </modules> */];
const INSIDE = [/* <inside> */'goodhope/rooms.js', 'goodhope/mirrors.js', 'goodhope/reflections.js', 'goodhope/sight.js'/* </inside> */]; // what the rooms need on top of that
const ORDER = ['goodhope3d/shell.', 'goodhope3d/balconies', 'live3d/trees/64/trees.json', 'goodhope3d/trees.bin', 'live3d/trees/64/', 'goodhope3d/sky/', 'live3d/plants/', 'goodhope3d/plants', 'live3d/cars', 'goodhope3d/cars', 'goodhope3d/grass', 'goodhope3d/litter', 'live3d/birds', 'goodhope3d/walk', 'goodhope3d/people', ''];

/** Fetches the files of the model at the same time as its code. */
export const prefetchModel = () => prefetchFiles('./public/', { ...FILES.all, ...(getTier() === 'low' && !isStrong() ? FILES.small : FILES.full) }, { order: ORDER, modules: MODULES.map((name) => `./src/${name}`), without: /OrbitControls|CSS2DRenderer/, packed: PACKED });

/** The code of the rooms. Safari never forgets that it could not fetch a module, and then trying again is of no use: so its files are fetched first, and only asked for as modules once they are there. */
export async function roomsCode() {
  await Promise.all(INSIDE.map(async (name) => { const file = await fetch(`./src/${name}`); if (!file.ok) throw new Error(`${name}: ${file.status}`); await file.arrayBuffer(); }));
  return load('./src/goodhope/rooms.js');
}

/** Fetches the files of the rooms for phones, where the rooms are only put together when somebody looks inside. */
export function prefetchRooms() { const small = isStrong() ? '' : '-small'; roomsCode().catch(() => {}); prefetchLater(['rooms.json', 'rooms.bin', `rooms-light${small}.webp`, `rooms-open${small}.webp`, `rooms-pictures${small}.bin`, 'rooms-walk.json', 'rooms-walk.png'].map((name) => `./public/goodhope3d/${name}`)); }
