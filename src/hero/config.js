// Central tuning for the hero scene. World units are metres; site centre ≈ (15, 0, 0).
import { getTier, isCalm, isComputer, isLean, isStrong, isWeak } from './tier.js';
import { LIVE } from './prefetch.js';

// 'ultra' | 'high' | 'mid' | 'low' — chosen by a GPU benchmark before this file loads (see tier.js).
// Force one for testing from the address bar: ?tier=ultra, ?tier=high, ?tier=mid or ?tier=low
export const TIER = getTier();

// ultra = strong desktop GPUs: smoother edges, finer shadows and ambient occlusion, a little more mist and traffic.
// high = ordinary desktops. mid = office laptops and the fastest phones: the same pictures, no glow. low = phones and weak GPUs (no bloom / blur, small pictures).
// shadowMapSize = dots of the picture that holds the sun's shadows. It covers the built part of the site, 201 × 88 m (lighting.js): one dot is 3 cm wide on ultra and high, 4 cm on mid, 6.5 cm on phones.
// pixelRatio / maxPixels = the sharpest picture (pixels per page pixel / in all; performance.js makes it less sharp where that is too slow), calm = pictures per second while nobody moves the view, fine = people, cars and plants in full detail up close.
// msaa = points per pixel for smooth edges, packed = half the memory for them (post.js), nearPeople = people nearer than this (metres) are in full detail, lawn = real blades of grass near the camera (lawn.js): [per square metre, all of them up to this many metres, none beyond, pieces of a blade], tufts = wild grass and ferns, nearTrees = trees nearer than this (metres) have real branches and leaves (treesLater: as soon as the scene is on screen), treePx = size of the photographs of the others.
export const QUALITY = {
  ultra: { pixelRatio: 2, maxPixels: 6.5e6, msaa: 4, bloom: true, fine: true, shadows: true, softShadows: [5, 3, 4], shadowMapSize: [6144, 2720], cars: 7, tufts: 5200, lawn: [2600, 7, 36, 2], nearPeople: 27, nearTrees: 330, hillTrees: 1, fullPictures: true },
  high: { pixelRatio: 2, maxPixels: 4.2e6, msaa: 4, bloom: true, fine: true, shadows: true, softShadows: [5, 3, 3.5], shadowMapSize: [6144, 2720], cars: 5, tufts: 3600, lawn: [2200, 6, 32, 2], nearPeople: 27, nearTrees: 240, hillTrees: 0.8, fullPictures: true },
  mid: { pixelRatio: 2, maxPixels: 2.6e6, calm: 30, msaa: 4, packed: true, bloom: false, fine: true, shadows: true, softShadows: [4, 2, 2.5], shadowMapSize: [4608, 2048], cars: 4, tufts: 2400, lawn: [1800, 5, 28, 1], nearPeople: 27, nearTrees: 130, hillTrees: 0.6, fullPictures: true },
  low: { pixelRatio: 2.5, maxPixels: 2.6e6, calm: 30, msaa: 4, packed: true, bloom: false, fine: false, shadows: true, shadowMapSize: [3072, 1360], cars: 3, tufts: 0, lawn: [2000, 4.5, 24, 1], nearPeople: 13, nearTrees: 330, treesLater: true, hillTrees: 0.3, treePx: 64, fullPictures: false },
}[TIER];
// The safest one, after a device has stopped the model (tier.js): blurrier, trees are photographs only. together = shader programs that may be translated at the same time (prepare.js).
// On a strong card it is nearly as good as `high`, but with plain shadows, no blades of grass and only two cars on the road (the ground works out the shadow of each): no more than the version of 31 December asked for, which ran where later ones were stopped.
if (isLean()) Object.assign(QUALITY, isStrong()
  ? { pixelRatio: 2, maxPixels: 4.2e6, calm: 0, packed: false, bloom: true, fine: true, shadowMapSize: [4608, 2048], cars: 2, tufts: 3600, nearPeople: 27, nearTrees: 80, treesLater: false, treePx: 128, hillTrees: 0.8, fullPictures: true, lawn: null, together: 2 }
  : { pixelRatio: 1.5, maxPixels: isComputer ? 2.2e6 : 1.2e6, msaa: isComputer ? 4 : 2, together: 2, nearPeople: 0, nearTrees: 0, treesLater: false, lawn: null });
if (isWeak()) Object.assign(QUALITY, { maxPixels: isComputer ? 1.1e6 : 8e5, msaa: 0, cars: 2, hillTrees: 0.2, early: true }); // the weakest devices: what costs most there are the extra points for smooth edges
else QUALITY.early = QUALITY.fine || isCalm(); // the parts for close views come with the model, not only when somebody is near

// ---------- light, sky and colour ----------
// Late afternoon, as in the design pictures: low warm sun from the south-west behind the camera, blue sky with golden clouds.
// The light on trees, ground, buildings and people was worked out offline for exactly this sun and sky (see tools/live3d/README.md),
// so another time of day needs all of it again; changing the numbers here moves only part of the light.
// Colours are linear [r, g, b] where a value may go above 1. The brightness scale is physical (sun, sky and haze share one
// unit; `exposure` brings it to the screen), taken from the design pictures.
const LIGHT = {
  // the cloud pictures in public/live3d/sky, `gain` = brightness; until they arrive a gradient horizon -> top. ground = light coming up from the sunlit land
  sky: { band: QUALITY.fullPictures ? 'sky-horizon.webp' : 'sky-horizon-small.webp', gain: 0.0959, ground: [0.026, 0.028, 0.0113], top: [0.03, 0.055, 0.10], horizon: [0.22, 0.20, 0.17] },
  // compass bearing 238 degrees, 20 degrees high
  sun: { color: [1, 0.796, 0.549], intensity: 3.6, position: [-207.2, 88.9, 129.5], shadowExtent: 160, shadowFar: 700 },
  // density per metre, height over which it thins, tint = how much more blue than red it takes away, sun / sky = the light it scatters towards the viewer
  haze: { density: 0.00025, height: 60, tint: [0.86, 1.0, 1.22], sun: [0.796, 0.632, 0.438], sky: [0.0271, 0.0463, 0.0813] },
  // sun = share of the sunlight that reaches the trees, sky = sky light on them; deepSky / deepSun = how much of it is left deep inside the forest
  // corners = metres from the middle beyond which the list of trees ends: the corners of the land are planted at load
  // leafGap = leaves nearer to the camera than this (metres: gone / fully there) dissolve
  forest: { leafGap: [0.6, 1.3], sun: 0.77, sky: [0.250, 0.227, 0.205], deepSky: 0.03, deepSun: 0.01, corners: 680 },
  exposure: 13.06,
  // punch (contrast), saturation, slope (white level per channel), shadows / highlights (tints added to dark and light parts), greens (0-1, pulls bright greens towards olive)
  grade: { punch: 1.34, saturation: 1.40, slope: [1.0, 0.985, 0.985], shadows: [-0.07, 0.01, 0.07], highlights: [0.02, -0.005, -0.015], greens: 0.8 },
};

// Desktop and other big (landscape, wider than 760 px) screens show the model this much larger than the authored
// camera positions: each desktop preset sits 1 / DESKTOP_ZOOM of its distance from its target. Phones and portrait
// screens use the presets' `mobile` positions, which are not changed.
export const DESKTOP_ZOOM = 1.1;
/** Same test the camera rig uses to pick the `mobile` presets. A phone held sideways has a small but wide picture. */
export const isNarrowView = () => innerHeight > innerWidth * 1.1 || (innerWidth <= 760 && innerHeight > 480);
function closer({ target, position, ...rest }) {
  return { target, position: position.map((v, i) => +(target[i] + (v - target[i]) / DESKTOP_ZOOM).toFixed(2)), ...rest };
}

export const CONFIG = {
  model: `${LIVE}site.glb`,
  // decoders for the model tools (tools/validate-model.html); the site's own files need only the small meshopt one
  dracoPath: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/',
  basisPath: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/',

  siteCenter: [15, 0, 0],
  camera: {
    fov: 35, near: 1, far: 3000,
    target: [-27.3, 8, -21.75], // the Convention Centre, kept at the exact centre of the screen
    position: closer({ target: [-27.3, 8, -21.75], position: [-47, 165, 145] }).position, // from the south, ~45° down — the aerial preset
    viewShift: 0,               // fraction of the width to shift the frame right (desktop only); 0 = centred
  },

  controls: {
    damping: 0.06,
    minPolar: 20, maxPolar: 80, maxPolarClose: 86, // degrees from straight down; the last one close up
    minDistance: 6, maxDistance: 480,
    closeUp: [12, 34],                  // metres: nearer than the first number the camera behaves as right in front of something, beyond the second as from afar
    groundClearance: 9, closeClearance: 1.6, eyeLevel: 1.1, // metres the camera stays above the ground, from afar and close up; height above the floor one looks at close up
    nearest: 0.2,                       // metres in front of the camera from which on things are drawn, close up
    panBounds: { minX: -110, maxX: 140, minZ: -100, maxZ: 110 },
    rotateSpeed: 0.55, panSpeed: 0.8, wheelZoom: 0.0012, // the last one: 100 pixels of the wheel = 12% closer
    autoRotateSpeed: 0.35, idleSeconds: 9, idleDistance: 32, // nearer than this many metres the view does not begin to turn by itself
    // Preset / hotspot moves: shortest duration (longer moves add time), how far ahead the look-at point runs,
    // and how much long moves pull back mid-flight (fraction of the distance the orbit centre travels).
    flySeconds: 1.3, targetLead: 1.15, arcLift: 0.3,
    introSkipSeconds: 0.7,              // a skipped intro fast-forwards to the end in this time
  },

  // Close-ups for the Site Images gallery only (Plan 4, H7): rendered from the live scene like the preset stills, each
  // shown right after the still of the preset named in `after`. [target], [position] as for the presets.
  closeups: {
    'play-closeup': { target: [-75.4, 8.3, -32.6], position: [-67.4, 11.6, -24.4], after: 'recreation', caption: "Children's Play Area — close-up", alt: 'Children playing on the slide, swings and roundabout, with parents on the benches' },
    'wedding-closeup': { target: [-33.4, 5.5, 9.4], position: [-40.4, 9.4, 3.6], after: 'amphitheater', caption: 'A wedding in the Amphitheatre — close-up', alt: 'A bride and groom under a flower arch on the amphitheatre stage, with guests on the tiers' },
  },
  // A click on a place or its label leads to the preset of the same name. This one has another name there.
  viewOf: { 'recreation-zone': 'recreation' },
  // Camera presets: [target], [position]. `mobile` overrides apply to portrait/narrow screens.
  // The desktop positions below are brought DESKTOP_ZOOM times closer to their targets (see `closer`).
  presets: {
    aerial: closer({ target: [-27.3, 8, -21.75], position: [-47, 165, 145], mobile: { target: [-27.3, 8, -21.75], position: [-33.9, 166.4, 120.8] } }),
    'main-building': closer({ target: [-28, 8, -22], position: [8, 46, 32], mobile: { target: [-28, 8, -10], position: [-5.6, 61.6, 46] } }),
    recreation: closer({ target: [-75.5, 7.5, -32], position: [-55.7, 26.75, -10.55], mobile: { target: [-75, 7.5, -31.8], position: [-60, 29.5, -7.8] } }), // the whole play area, with its entrance in front
    // One framing per hotspot (the carousel at the bottom right lists them all, in the order of index.html).
    'swimming-pool': closer({ target: [-40, 8, -38], position: [-24, 44, -88] }),
    amphitheater: closer({ target: [-34, 5, 7], position: [-61.5, 32.5, 8], mobile: { target: [-33.5, 5, 7.5], position: [-64.5, 37, 8.5] } }), // from the seats' side, over the garden
    'prayer-hall': closer({ target: [-55, 10, -65.5], position: [-35.2, 62.8, -27.2] }), // the hall and the walks of its garden
    parking: closer({ target: [-26, 7, -56], position: [-30.4, 76.3, 5.6] }), // the two rows of bays behind the hall
    'gate-south': closer({ target: [38, -16, 77], position: [17, 4.5, 104] }),
    'gate-west': closer({ target: [-38, -2, 43], position: [-18, 28, 80] }),
  },
  // Opening shot: the camera flies through `path` ([x, y, z] waypoints, low over the forest from the south-east)
  // and lands on the `aerial` preset; `look` is where it looks at the start. Click, scroll, a key or the button skips it.
  intro: {
    seconds: 6.5,
    path: [[255, 52, 345], [150, 64, 290], [62, 118, 262]], look: [70, 4, 40],
    mobile: { path: [[290, 70, 420], [170, 96, 360], [70, 170, 330]], look: [60, 4, 60] },
  },

  dust: 0.12, // on the lower parts of the cars

  // Moving cars: they drive `inbound` (road centreline, [x, z]) from the forest through the south gate, up the hairpin road, along the access
  // road, round the turning head and up the parking drive to the ring road, go once round `loop`, and leave the way
  // they came on the other side of the road. lane = offset to the left of travel (m).
  // Junction corners and the hairpin carry extra points so the driving line is a round arc, not a sharp corner. Where the way back
  // needs another line (a wider circle on the turning head) a point has two more numbers: [x, z, x on the way back, z on the way back].
  // No bend is tighter than 3.5 m, about what a real car can do.
  traffic: {
    count: QUALITY.cars, speed: 7.5, cornerSpeed: 3, lane: 1.75,
    inbound: [[-1.4, 120.7], [1.4, 115.4], [4.9, 110.4], [9.4, 106.3], [14.4, 103], [19.5, 99.8], [24.6, 96.6], [28.8, 94], [31.4, 92.4], // from under the trees
      [33.8, 90.7], [35.6, 88.4], [36.8, 85.7], [37.2, 82.2], [37.5, 78.75], [39, 58.5], [45, 42], [55.5, 22.5], [67.5, 0], [78, -19.2], [87, -36],
      [88.5, -38.9], [89.3, -42], [88.5, -45.2], [86.2, -47.5], [83, -48.3], [79.9, -47.5], [77.5, -45.2], // hairpin
      [67.5, -37.2], [52.5, -21.75], [36, -7.5], // hairpin junction
      [30, -4.95], [24, -1.8], [15, 3.9], [6.45, 7.8], [-2.25, 11.33], [-11.4, 15], [-20.7, 18.6], // access road
      [-28.1, 20.9, -28.6, 22.4], [-32.9, 24.2, -33.8, 26.6], [-36.1, 26.3, -38.4, 27.4], [-39.46, 24.8, -41.6, 23.6], [-39.46, 20.8, -40.7, 19], [-35.7, 19.3, -36.4, 16.9], [-32.2, 17.8, -31.8, 17], // round the turning head
      [-28.9, 14.1], [-24.96, 9.56, -24.78, 9.26], [-21.29, 4.25, -21.84, 4.03], [-16.48, 1.52, -16.53, 0.67], [-15.74, -2.13, -13.6, -2.11]], // up the parking drive; on the way down nearer to the middle, past the parked car
    loop: [[-17.45, -5.82], [-21.11, -6.77], [-29.38, -4.39], [-42, -3], [-56.5, -4.6], [-63.9, -14.6], [-64.5, -21.5], [-64.4, -28.6], [-62.6, -35.2],
      [-58.8, -41], [-46.6, -50.2], [-38.2, -53.3], [-29.6, -56], [-13.5, -55.2], [0, -46.8], [2.2, -44], [3.2, -41.6], [3.8, -38.6], [3.8, -30.3], [3.8, -21.8],
      [3.3, -18.8], [2.2, -16.1], [0.5, -13.8], [-2, -12.1], [-5.77, -10.46], [-8.64, -10.06], [-12.27, -6.4]],
    // start of each car in turn, as a share of a lap: the first 3, the first 5 and all 7 keep clear of each other where the lanes cross (hairpin, turning head, ring road)
    start: [0, 0.745, 0.529, 0.1, 0.646, 0.174, 0.587],
    cars: [[1, 0], [0, 1], [2, 3], [0, 2], [1, 4], [2, 0], [0, 6]], // [body, paint] of each car in turn: see KINDS and PAINTS in cars.js
  },
  // Hills beyond the terrain: how far they reach past its border, the height of the valley floor between them, how high the
  // ridges rise, trees up to this many metres from the border, their spacing at the border, and which kinds in what shares.
  hills: { reach: 2600, floor: -62, rise: 160, trees: 1500, spacing: 9.4, kinds: { mangoA: 3, mangoB: 3, mangoC: 3, jackA: 2, jackB: 2, teakA: 2, rainA: 2.5, rainB: 2.5, cocoA: 0.25, cocoB: 0.25, cocoC: 0.25 } },
  // A loose flock of egrets circling over the hill: centre and radii [x, z] of the oval in metres, flight height (world Y),
  // speed in m/s, size (1 = 1.1 m from wing tip to wing tip; a little larger than life so they still read from the aerial view).
  birds: { count: 7, centre: [-12, -14], radius: [92, 66], height: 38, speed: 9, size: 1.6 },

  // Camera effects. squeeze = smooth edges between light and shade (see post.js; about the same number as `exposure`). bloom runs on the ultra / high tiers only (threshold is in scene brightness: only sun glints bloom; cap = the brightest a glint may count).
  post: { squeeze: 13, bloom: { strength: 0.12, radius: 0.75, threshold: 0.6, cap: 2 }, vignette: 0.42, grain: 0.02, sharpen: 0.55 },
  // Path-traced light, computed offline (tools/live3d). `unit` turns its brightness scale into this scene's.
  unit: 1 / 8.861,
  // Ground: [west, south, east, north] edges in metres of the two baked pictures and the brightest value each can hold.
  // sun, spread = how the colours of the light are stored (tools/live3d/light_code.py): relative to the sun's, and this many times stronger.
  // tops = model parts whose level surfaces take their light from the ground picture too (names start with ...).
  ground: { site: [-96, -112, 128, 84], valley: [-700, -700, 700, 700], fine: { play: [-83, 23.8, -67, 39.8], stage: [-42.9, -18.5, -24.2, 0.2] }, brightest: 6, sun: [1.0417, 0.9729, 0.875], spread: 3, brightestValley: 3, tops: ['Amphi_', 'MainBuilding_Plinth', 'PrayerHall_Plinth', 'SecurityCabin_Plinth', 'Pool_Coping', 'Garden_Edging', 'Garden_Coping', 'Garden_Walls'] },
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
    Timber_Frame: { kind: 'wood', color: [1.05, 0.95, 0.85], saturation: 0.8, dirt: 0.3, roughness: 0.42 }, // saturation = how much bare wood shows where the paint is worn
    Timber_Pergola: { kind: 'wood', color: [2.0, 0.62, 0.42], saturation: 0.5, value: 1.15, dirt: 0.35, roughness: 0.45 },
    Glass: { kind: 'glass' },
    Metal: { kind: 'metal', color: [0.55, 0.56, 0.57], roughness: 0.28 },
    Gate_Iron: { kind: 'paint', color: [0.018, 0.02, 0.022], dirt: 0.05, roughness: 0.4 },
    Shade_Canvas: { kind: 'paint', color: [0.42, 0.035, 0.02], dirt: 0.1, roughness: 0.8 },
    Site_Furniture: { kind: 'furniture' },
  },
  // Sun shadows on ultra, high and mid are sharp where an object meets the ground and blur with distance from it; on low they are equally soft everywhere.
  // softness = metres of blur per metre between the object and its shadow (the real sun is ~0.01; haze makes it look wider), maxBlur = widest blur in metres,
  // steepest = surfaces that lie more along the sun's rays than this count as this steep (lighting.js). QUALITY.softShadows = [half the side of the wide grid that looks for blockers, of the fine one, radius of the filter in dots].
  shadows: { softness: 0.02, maxBlur: 1.2, steepest: 2 },
  ...LIGHT, // sky, sun, haze, forest, exposure, grade (see above)
};
