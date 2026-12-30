// Central tuning for the hero scene. World units are metres; site centre ≈ (15, 0, 0).
import { getTier } from './tier.js';
import { LIVE } from './prefetch.js';

// 'ultra' | 'high' | 'low' — chosen by a GPU benchmark before this file loads (see tier.js).
// Force one for testing from the address bar: ?tier=ultra, ?tier=high or ?tier=low
export const TIER = getTier();

// ultra = strong desktop GPUs: smoother edges, finer shadows and ambient occlusion, a little more mist and traffic.
// high = ordinary desktops and the fastest phones. low = phones and weak GPUs (no AO / bloom / blur).
// Ultra used 8× MSAA and a 6144² shadow map (~150 MB of GPU memory); 4× and 4096² look the same from the aerial view.
export const QUALITY = {
  ultra: { pixelRatio: 2, antialias: true, msaa: 4, bloom: true, shadows: true, softShadows: [16, 24], shadowMapSize: 4096, cars: 7, tufts: 5200, nearTrees: 80, hillTrees: 1, fullPictures: true },
  high: { pixelRatio: 2, antialias: true, msaa: 4, bloom: true, shadows: true, softShadows: [12, 16], shadowMapSize: 4096, cars: 5, tufts: 3600, nearTrees: 62, hillTrees: 0.8, fullPictures: true },
  low: { pixelRatio: 1.5, antialias: true, msaa: 2, bloom: false, shadows: true, shadowMapSize: 2048, cars: 3, tufts: 0, nearTrees: 0, hillTrees: 0.3, treePx: 64, fullPictures: false },
}[TIER];

// ---------- time-of-day looks ----------
// Pick with DEFAULT_LOOK, or try one from the address bar: ?look=midday
// Colours are 0xrrggbb, or linear [r, g, b] where a value may go above 1. The brightness scale is physical (sun, sky and
// haze share one unit; `exposure` brings it to the screen), taken from the design pictures.
//   sky:    image = use the cloud pictures in public/live3d/sky (`gain` = brightness, `tint` = colour); otherwise a gradient
//           horizon → top. ground = light coming up from the sunlit land.
//   haze:   density per metre, height over which it thins, tint = how much more blue than red it takes away,
//           sun / sky = the light it scatters towards the viewer.
//   forest: sun = share of the sunlight that reaches the trees, sky = sky light on them; deepSky / deepSun = how much of it is left deep inside the forest.
//   grade:  punch (contrast), saturation, slope (white level per channel), shadows / highlights (tints added to dark and
//           light parts), greens (0–1, pulls bright greens towards olive).
export const LOOKS = {
  golden: { // late afternoon as in the design pictures: low warm sun from the south-west behind the camera, blue sky with golden clouds
    sky: { image: true, around: true, gain: 0.0959, ground: [0.026, 0.028, 0.0113], top: [0.03, 0.055, 0.10], horizon: [0.22, 0.20, 0.17] },
    // compass bearing 238 degrees, 20 degrees high: the light in the tree photographs (public/live3d/trees) is baked for exactly this sun
    sun: { color: [1, 0.796, 0.549], intensity: 3.6, position: [-207.2, 88.9, 129.5], shadowExtent: 160, shadowFar: 700 },
    haze: { density: 0.00025, height: 60, tint: [0.86, 1.0, 1.22], sun: [0.796, 0.632, 0.438], sky: [0.0271, 0.0463, 0.0813] },
    forest: { sun: 0.77, sky: [0.250, 0.227, 0.205], deepSky: 0.03, deepSun: 0.01 },
    cloudShadow: 0, exposure: 13.06,
    grade: { punch: 1.34, saturation: 1.40, slope: [1.0, 0.985, 0.985], shadows: [-0.07, 0.01, 0.07], highlights: [0.02, -0.005, -0.015], greens: 0.8 },
  },
  midday: { // high, nearly white sun, crisp and clear
    sky: { image: true, gain: 0.12, tint: [0.86, 0.97, 1.12], ground: [0.045, 0.05, 0.024], top: [0.035, 0.07, 0.14], horizon: [0.24, 0.26, 0.28] },
    sun: { color: [1, 0.94, 0.84], intensity: 4.2, position: [-120, 230, 75], shadowExtent: 150, shadowFar: 700 },
    haze: { density: 0.0004, height: 55, tint: [0.86, 1.0, 1.22], sun: [0.9, 0.85, 0.76], sky: [0.045, 0.07, 0.11] },
    forest: { sun: 0.77, sky: [0.250, 0.227, 0.205], deepSky: 0.03, deepSun: 0.01 },
    cloudShadow: 0.36, exposure: 9,
    grade: { punch: 1.34, saturation: 1.34, slope: [1.0, 1.0, 1.0], shadows: [-0.05, 0.0, 0.05], highlights: [0, 0, 0], greens: 0.6 },
  },
  overcast: { // soft, almost shadowless monsoon light
    sky: { gain: 1, ground: [0.03, 0.034, 0.022], top: [0.22, 0.24, 0.26], horizon: [0.17, 0.185, 0.2] },
    sun: { color: [1, 0.98, 0.94], intensity: 0.5, position: [-207.2, 160, 129.5], shadowExtent: 150, shadowFar: 700 },
    haze: { density: 0.0013, height: 70, tint: [0.95, 1.0, 1.06], sun: [0.1, 0.1, 0.1], sky: [0.16, 0.175, 0.19] },
    forest: { sun: 0.77, sky: [0.250, 0.227, 0.205], deepSky: 0.03, deepSun: 0.01 },
    cloudShadow: 0, exposure: 9,
    grade: { punch: 1.3, saturation: 1.15, slope: [1.0, 1.0, 1.0], shadows: [-0.02, 0.0, 0.03], highlights: [0, 0, 0], greens: 0.5 },
  },
};
const DEFAULT_LOOK = 'golden';
const requested = new URLSearchParams(location.search).get('look');
export const LOOK_NAME = LOOKS[requested] ? requested : DEFAULT_LOOK;
const LOOK = LOOKS[LOOK_NAME];

// Desktop and other big (landscape, wider than 760 px) screens show the model this much larger than the authored
// camera positions: each desktop preset sits 1 / DESKTOP_ZOOM of its distance from its target. Phones and portrait
// screens use the presets' `mobile` positions, which are not changed.
export const DESKTOP_ZOOM = 1.1;
/** Same test the camera rig uses to pick the `mobile` presets. */
export const isNarrowView = () => innerWidth <= 760 || innerHeight > innerWidth * 1.1;
function closer({ target, position, ...rest }) {
  return { target, position: position.map((v, i) => +(target[i] + (v - target[i]) / DESKTOP_ZOOM).toFixed(2)), ...rest };
}

export const CONFIG = {
  model: `${LIVE}site.glb`,
  // decoders for the model tools (tools/validate-model.html); the site's own files need only the small meshopt one
  dracoPath: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/',
  basisPath: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/',

  siteCenter: [15, 0, 0],
  perf: { minPixelRatio: 1, step: 0.25, slowMs: 24, fastMs: 13, sampleFrames: 90 },
  camera: {
    fov: 35, near: 1, far: 3000,
    target: [-27.3, 8, -21.75], // the Convention Centre, kept at the exact centre of the screen
    position: closer({ target: [-27.3, 8, -21.75], position: [-47, 165, 145] }).position, // from the south, ~45° down — the aerial preset
    viewShift: 0,               // fraction of the width to shift the frame right (desktop only); 0 = centred
  },

  controls: {
    damping: 0.06,
    minPolar: 20, maxPolar: 80,         // degrees from straight down
    minDistance: 35, maxDistance: 480,
    groundClearance: 9,                 // metres the camera stays above the terrain
    panBounds: { minX: -110, maxX: 140, minZ: -100, maxZ: 110 },
    rotateSpeed: 0.55, zoomSpeed: 0.9, panSpeed: 0.8,
    autoRotateSpeed: 0.35, idleSeconds: 9,
    // Preset / hotspot moves: shortest duration (longer moves add time), how far ahead the look-at point runs,
    // and how much long moves pull back mid-flight (fraction of the distance the orbit centre travels).
    flySeconds: 1.3, targetLead: 1.15, arcLift: 0.3,
    introSkipSeconds: 0.7,              // a skipped intro fast-forwards to the end in this time
  },

  // Close-ups for the Site Images gallery only (Plan 4, H7): rendered from the live scene like the preset stills, each
  // shown right after the still of the preset named in `after`. [target], [position] as for the presets.
  closeups: {
    'play-closeup': { target: [-75, 8.3, -31.6], position: [-65.5, 13.8, -18], after: 'recreation', caption: "Children's Play Area — close-up", alt: 'Children playing on the slide, swings and roundabout, with parents on the benches' },
    'wedding-closeup': { target: [-33.4, 5.4, 8.6], position: [-45.8, 17.6, -4.8], after: 'amphitheater', caption: 'A wedding in the Amphitheatre — close-up', alt: 'A bride and groom under a flower arch on the amphitheatre stage, with guests on the tiers' },
  },
  // Camera presets: [target], [position]. `mobile` overrides apply to portrait/narrow screens.
  // The desktop positions below are brought DESKTOP_ZOOM times closer to their targets (see `closer`).
  presets: {
    aerial: closer({ target: [-27.3, 8, -21.75], position: [-47, 165, 145], mobile: { target: [-27.3, 8, -21.75], position: [-33.9, 166.4, 120.8] } }),
    'main-building': closer({ target: [-28, 8, -22], position: [8, 46, 32], mobile: { target: [-28, 8, -10], position: [-5.6, 61.6, 46] } }),
    recreation: closer({ target: [-52, 7, -34], position: [-62, 38, 22], mobile: { target: [-52, 7, -20], position: [-56.8, 57.4, 40] } }),
    // One framing per hotspot (the carousel at the bottom right lists them all, in the order of index.html).
    'swimming-pool': closer({ target: [-40, 8, -38], position: [-24, 44, -88] }),
    amphitheater: closer({ target: [-36, 5, 7], position: [-22, 40, 52] }),
    'prayer-hall': closer({ target: [-58, 14, -74], position: [-44, 46, -30] }),
    parking: closer({ target: [-20, 4, -10], position: [22, 70, 62] }),
    'gate-south': closer({ target: [40, -14, 76], position: [54, 12, 98] }),
    'gate-west': closer({ target: [-38, -2, 43], position: [-18, 28, 80] }),
  },
  // Opening shot: the camera flies through `path` ([x, y, z] waypoints, low over the forest from the south-east)
  // and lands on the `aerial` preset; `look` is where it looks at the start. Click, scroll, a key or the button skips it.
  intro: {
    seconds: 6.5,
    path: [[255, 52, 345], [150, 64, 290], [62, 118, 262]], look: [70, 4, 40],
    mobile: { path: [[290, 70, 420], [170, 96, 360], [70, 170, 330]], look: [60, 4, 60] },
  },

  // Drifting cloud shadows (strength per look: `cloudShadow`). size = metres per cloud patch, wind = drift in m/s [x, z],
  // cover = 0–1 share of the ground in shade, soft = edge softness.
  clouds: { size: 210, wind: [5.5, 2.2], cover: 0.4, soft: 0.2 },

  // Moving cars: they drive `inbound` (road centreline, [x, z]) from the south gate up the hairpin road, along the access
  // road, round the turning head and up the parking drive to the ring road, go once round `loop`, and leave the way
  // they came on the other side of the road. lane = offset to the left of travel (m).
  // Junction corners and the hairpin carry extra points so the driving line is a round arc, not a sharp corner.
  traffic: {
    count: QUALITY.cars, speed: 7.5, cornerSpeed: 3, lane: 1.75,
    inbound: [[37.5, 78.75], [39, 58.5], [45, 42], [55.5, 22.5], [67.5, 0], [78, -19.2], [87, -36],
      [88.5, -38.9], [89.3, -42], [88.5, -45.2], [86.2, -47.5], [83, -48.3], [79.9, -47.5], [77.5, -45.2], // hairpin
      [67.5, -37.2], [52.5, -21.75], [36, -7.5],                                                             // hairpin junction
      [30, -4.95], [24, -1.8], [15, 3.9], [6.45, 7.8], [-2.25, 11.33], [-11.4, 15], [-20.7, 18.6], [-27.75, 21.45], // access road
      [-32.54, 24.8], [-36, 26.8], [-39.46, 24.8], [-39.46, 20.8], [-36, 18.8],                               // round the turning head
      [-32.63, 17.39], [-29.16, 13.85], [-24.96, 9.56], [-20.76, 5.28], [-16.56, 0.99], [-13.95, -2.4]],      // up the parking drive
    loop: [[-16.5, -5.9], [-20.9, -6.9], [-28.5, -5.25], [-42, -3], [-57, -4.2], [-65.7, -15], [-67.5, -28.5], [-61.2, -42.3], [-48, -52.8],
      [-30, -57.9], [-13.5, -55.2], [0, -46.8], [7.8, -36], [9, -21.3], [0, -11.7], [-9.2, -9.6], [-12.6, -6.8]],
    cars: [[1, 0], [0, 1], [2, 3], [0, 2], [1, 4], [2, 0], [0, 6]], // [body, paint] of each car in turn: see KINDS and PAINTS in cars.js
  },
  // Hills beyond the terrain: how far they reach past its border, the height of the valley floor between them, how high the
  // ridges rise, trees up to this many metres from the border, their spacing at the border, and which kinds in what shares.
  hills: { reach: 2600, floor: -62, rise: 160, trees: 1500, spacing: 9.4, kinds: { mangoA: 3, mangoB: 3, mangoC: 3, jackA: 2, jackB: 2, teakA: 2, rainA: 2.5, rainB: 2.5, cocoA: 0.25, cocoB: 0.25, cocoC: 0.25 } },
  // A loose flock of egrets circling over the hill: centre and radii [x, z] of the oval in metres, flight height (world Y),
  // speed in m/s, size (1 = 1.1 m from wing tip to wing tip; a little larger than life so they still read from the aerial view).
  birds: { count: 7, centre: [-12, -14], radius: [92, 66], height: 38, speed: 9, size: 1.6 },

  // Camera effects. bloom runs on the ultra / high tiers only (threshold is in scene brightness: only sun glints bloom; cap = the brightest a glint may count).
  post: { bloom: { strength: 0.12, radius: 0.75, threshold: 0.6, cap: 2 }, vignette: 0.42, grain: 0.02, sharpen: 0.55 },
  // Path-traced light, computed offline (tools/live3d). `unit` turns its brightness scale into this scene's.
  unit: 1 / 8.861,
  // Ground: [west, south, east, north] edges in metres of the two baked pictures and the brightest value each can hold.
  // tops = model parts whose level surfaces take their light from the ground picture too (names start with ...).
  ground: { site: [-96, -84, 128, 84], valley: [-700, -700, 700, 700], brightest: 6, brightestValley: 3, tops: ['Amphi_', 'MainBuilding_Plinth', 'PrayerHall_Plinth', 'SecurityCabin_Plinth', 'Pool_Coping'] },
  // Pool: depth of the water in metres; wall = the building's front beside it, for the mirror image ([normal x, normal z,
  // distance from the origin, height of its roof]); eye = where the mirrored panorama was taken [x, z].
  water: { depth: 1.55, ripple: 0.85, glitter: 0.5, wall: [-0.469, -0.883, 44.8, 15], eye: [-39.75, -36.75] },
  // What the buildings and everything else that stands still are made of: a recipe (see surfaces.js) per material name.
  // Colours are linear 0-1. dirt = weathering; block = [length, height, joint] in metres; photo = stone picture.
  // Materials not listed here keep the look they have in the model file.
  surfaces: {
    Wall_Plaster: { kind: 'plaster', color: [0.70, 0.60, 0.44], dirt: 1 },
    Wall_Trim: { kind: 'plaster', color: [0.76, 0.69, 0.56], dirt: 0.6, foot: false },
    Boundary_Wall: { kind: 'plaster', color: [0.60, 0.56, 0.46], dirt: 1.2, algae: 0.75, foot: false },
    Roof_Tile: { kind: 'roof' },
    Roof_Ridge: { kind: 'ridge' },
    Wall_Stone: { kind: 'stone', color: [1.0, 0.94, 0.86], block: [0.46, 0.22, 0.014], joint: [0.20, 0.18, 0.15], saturation: 0.55, value: 1.05, roughness: 0.8 },
    Pool_Coping: { kind: 'stone', color: [0.50, 0.56, 0.54], block: [0.6, 0.45, 0.006], joint: [0.10, 0.11, 0.10], saturation: 0.12, value: 1.2, roughness: 0.35 },
    Amphi_Seat: { kind: 'stone', photo: 'sandstone', color: [1.75, 1.70, 1.56], block: [1.2, 0.5, 0.008], joint: [0.22, 0.20, 0.16], saturation: 0.28, value: 0.78, roughness: 0.75 },
    Amphi_Stage: { kind: 'stone', photo: 'sandstone', color: [1.0, 0.95, 0.86], block: [0.9, 0.6, 0.008], joint: [0.16, 0.14, 0.11], saturation: 0.32, value: 0.80, roughness: 0.7 },
    Timber_Frame: { kind: 'wood', color: [1.05, 0.95, 0.85], dirt: 0.3, roughness: 0.42 },
    Timber_Pergola: { kind: 'wood', color: [2.0, 0.62, 0.42], value: 1.15, dirt: 0.35, roughness: 0.45 },
    Glass: { kind: 'glass' },
    Metal: { kind: 'metal', color: [0.55, 0.56, 0.57], roughness: 0.28 },
    Gate_Iron: { kind: 'paint', color: [0.018, 0.02, 0.022], dirt: 0.2, roughness: 0.4 },
    Shade_Canvas: { kind: 'paint', color: [0.42, 0.035, 0.02], dirt: 0.1, roughness: 0.8 },
    Play_Green: { kind: 'paint', color: [0.05, 0.23, 0.08], dirt: 0.35, roughness: 0.35 },
    Play_Red: { kind: 'paint', color: [0.45, 0.03, 0.02], dirt: 0.35, roughness: 0.35 },
    Play_Blue: { kind: 'paint', color: [0.02, 0.10, 0.36], dirt: 0.35, roughness: 0.35 },
    Play_Yellow: { kind: 'paint', color: [0.70, 0.38, 0.01], dirt: 0.35, roughness: 0.35 },
    Site_Furniture: { kind: 'furniture' },
  },
  // Sun shadows on the ultra / high tiers are sharp where an object meets the ground and blur with distance from it.
  // softness = metres of blur per metre between the object and its shadow (the real sun is ~0.01; haze makes it look wider),
  // maxBlur = widest blur in metres. Samples per tier: QUALITY.softShadows [blocker search, filter]. Phones keep plain soft shadows.
  shadows: { softness: 0.045, maxBlur: 2.4 },
  // sky / sun / haze / forest / exposure / grade come from the active look (see LOOKS above)
  ...LOOK,

};
