import { getTier } from '../hero/tier.js';
import { prefetchFiles, prefetchLater } from '../hero/prefetch.js';

// What the first picture of the model needs, with sizes in KB for the progress bar. tools/goodhope3d/manifest.py writes
// this list. full = every tier but low, small = only the tier low.
const FILES = {
  // <files>
  all: { 'goodhope3d/balconies.bin': 69, 'goodhope3d/balconies.json': 1, 'goodhope3d/cars.json': 1, 'goodhope3d/grass.png': 74, 'goodhope3d/ground-far.webp': 105, 'goodhope3d/ground-near.webp': 137, 'goodhope3d/litter.bin': 62, 'goodhope3d/litter.json': 1, 'goodhope3d/people.bin': 399, 'goodhope3d/people.json': 14, 'goodhope3d/plants.bin': 768, 'goodhope3d/plants.json': 33, 'goodhope3d/road.webp': 33, 'goodhope3d/shell-tone.webp': 62, 'goodhope3d/shell.bin': 1320, 'goodhope3d/shell.json': 6, 'goodhope3d/trees.bin': 25, 'goodhope3d/walk.json': 1, 'goodhope3d/walk.png': 3, 'live3d/birds.bin': 44, 'live3d/cars.glb': 221, 'live3d/surface/noise.webp': 71, 'live3d/surface/ground-detail.webp': 104, 'live3d/surface/wood.webp': 13, 'live3d/plants/bark.webp': 13, 'live3d/plants/trees.bin': 533, 'live3d/plants/trees.json': 5, 'live3d/plants/trees.webp': 244, 'live3d/trees/64/arecaA.webp': 37, 'live3d/trees/64/arecaB.webp': 33, 'live3d/trees/64/ashoka.webp': 54, 'live3d/trees/64/cocoA.webp': 76, 'live3d/trees/64/cocoB.webp': 69, 'live3d/trees/64/cocoC.webp': 84, 'live3d/trees/64/jackA.webp': 97, 'live3d/trees/64/jackB.webp': 100, 'live3d/trees/64/mangoA.webp': 124, 'live3d/trees/64/mangoB.webp': 101, 'live3d/trees/64/mangoC.webp': 129, 'live3d/trees/64/rainA.webp': 95, 'live3d/trees/64/rainB.webp': 93, 'live3d/trees/64/shadow.webp': 61, 'live3d/trees/64/teakA.webp': 86, 'live3d/trees/64/trees.json': 12 },
  full: { 'goodhope3d/curtains.webp': 24, 'goodhope3d/shell-light.webp': 229, 'goodhope3d/sky/around.webp': 150, 'goodhope3d/sky/sky-dome.webp': 90, 'goodhope3d/sky/sky-horizon.webp': 203, 'goodhope3d/windows.webp': 231 },
  small: { 'goodhope3d/curtains-small.webp': 13, 'goodhope3d/shell-light-small.webp': 104, 'goodhope3d/sky/small/around.webp': 62, 'goodhope3d/sky/small/sky-dome.webp': 53, 'goodhope3d/sky/small/sky-horizon.webp': 110, 'goodhope3d/windows-small.webp': 88 },
  // </files>
};
// Stored gzipped too, as <name>.gz, because many web hosts send .bin files uncompressed.
const PACKED = [/* <packed> */'goodhope3d/people-near.bin', 'goodhope3d/people.bin', 'goodhope3d/rooms.bin', 'goodhope3d/shell.bin'/* </packed> */];

/** Fetches the files of the model at the same time as its code. */
export const prefetchModel = () => prefetchFiles(Object.fromEntries(Object.entries({ ...FILES.all, ...(getTier() === 'low' ? FILES.small : FILES.full) }).map(([name, kb]) => [`./public/${name}`, kb])), { without: /OrbitControls|CSS2DRenderer/, packed: PACKED.map((name) => `./public/${name}`) });

/** Fetches the files of the rooms for phones, where the rooms are only put together when somebody looks inside. */
export function prefetchRooms() { import('./rooms.js').catch(() => {}); prefetchLater(['rooms.json', 'rooms.bin', 'rooms-light-small.webp', 'rooms-open-small.webp', 'rooms-pictures-small.bin', 'rooms-walk.json', 'rooms-walk.png'].map((name) => `./public/goodhope3d/${name}`)); }
