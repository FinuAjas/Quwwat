// Settings of the Good Hope Flats 3D model. The shared modules in src/hero read them too: the import map in
// good-hope-flats.html sends their './config.js' here. Metres; x runs along the front of the building from its left
// corner, y is up, z points from the building to the road (the front wall is z = 0).
import { getTier, isCalm, isComputer, isLean, isStrong, isWeak } from '../hero/tier.js';

// 'ultra' | 'high' | 'mid' | 'low', chosen by a short test of the graphics card (see src/hero/tier.js); ?tier=low forces one.
export const TIER = getTier();

// pixelRatio / maxPixels = the sharpest picture (pixels per page pixel / in all; performance.js makes it less sharp where that is too slow), calm = pictures per second while nobody moves the view, msaa = points per pixel for smooth edges, nearTrees = trees up to this many metres are real branches and leaves, beyond they are photographs, fine = people and cars in full detail up close,
// plants = share of the leaves that are drawn, grass = blades of long grass near the camera, lawn = blades of short grass near the camera: [per square metre, all of them up to this many metres, none beyond, pieces of a blade], tufts = share of the tufts of wild grass, moving = size of the shadow map for cars and people, ahead = the rooms are loaded while the visitor looks at the outside.
export const QUALITY = {
  ultra: { pixelRatio: 2, maxPixels: 6.5e6, msaa: 4, bloom: true, fine: true, shadows: true, softShadows: [5, 3, 4], shadowMapSize: 6144, nearTrees: 260, fullPictures: true, ahead: true, plants: 1, grass: 90000, lawn: [2400, 6, 34, 2], tufts: 1, moving: 2048, reach: 330 },
  high: { pixelRatio: 2, maxPixels: 4.2e6, msaa: 4, bloom: true, fine: true, shadows: true, softShadows: [5, 3, 3.5], shadowMapSize: 4096, nearTrees: 240, fullPictures: true, ahead: true, plants: 0.7, grass: 50000, lawn: [2100, 5.5, 30, 2], tufts: 1, moving: 1536, reach: 330 },
  mid: { pixelRatio: 2, maxPixels: 2.6e6, calm: 30, msaa: 4, bloom: false, fine: true, shadows: true, softShadows: [4, 2, 2.5], shadowMapSize: 3072, nearTrees: 200, fullPictures: true, ahead: true, plants: 0.5, grass: 24000, lawn: [1800, 5, 27, 1], tufts: 1, moving: 1024, reach: 300 },
  low: { pixelRatio: 2.25, maxPixels: 2.2e6, calm: 30, msaa: 4, bloom: false, fine: false, shadows: true, shadowMapSize: 2048, nearTrees: 220, treePx: 64, fullPictures: false, plants: 0.36, grass: 12000, lawn: [1900, 4.5, 23, 1], tufts: 1, moving: 768, reach: 240 },
}[TIER];
// The safest one, after a device has stopped the model (src/hero/tier.js), phones with little memory for instance: blurrier, and only the nearest trees are real. together = shader programs that may be translated at the same time (src/hero/prepare.js).
// On a strong card it is nearly as good as `high`, but with plain shadows, no blades of grass, and rooms only when somebody wants to see them: no more than the version of 31 December asked for, which ran where later ones were stopped.
if (isLean()) Object.assign(QUALITY, isStrong()
  ? { pixelRatio: 2, maxPixels: 4.2e6, calm: 0, bloom: true, fine: true, shadowMapSize: 4096, nearTrees: 118, treePx: 128, fullPictures: true, plants: 0.7, grass: 50000, moving: 1536, reach: 330, lawn: null, together: 2 }
  : { pixelRatio: 1.5, maxPixels: isComputer ? 2.2e6 : 1.2e6, msaa: isComputer ? 4 : 2, together: 2, nearTrees: 36, plants: 0.25, grass: 6000, lawn: null, tufts: 0.6 });
if (isWeak()) Object.assign(QUALITY, { maxPixels: isComputer ? 1.1e6 : 8e5, msaa: 0, nearTrees: 0, plants: 0.15, grass: 3000, early: true }); // the weakest devices: what costs most there are the extra points for smooth edges
else QUALITY.early = QUALITY.fine || isCalm(); // the parts for close views come with the model, not only when somebody is near

export const LOOKS = {}, LOOK_NAME = 'day', DESKTOP_ZOOM = 1;
export const isNarrowView = () => innerHeight >= innerWidth; // = (orientation: portrait), like the first picture

/** Height of a floor above the ground; 0 = ground floor, 5 = roof. */
export const floorHeight = (n) => 0.6 + 3.05 * n;
/** Vertical angle of view (degrees) of a lens in mm on a 36 mm wide picture of 16 : 9. */
export const lens = (mm) => (2 * Math.atan((18 * 9) / 16 / mm) * 180) / Math.PI;

/** What the building leaves of sun and sky to the trees behind it: two boxes, the wide part and the staircase. */
const SOLID = /* glsl */`
  float throughBox(vec3 p, vec3 lo, vec3 hi) { vec3 a = (lo - p) / uSunDir, b = (hi - p) / uSunDir, s = min(a, b), e = max(a, b); return min(min(e.x, e.y), e.z) - max(max(max(s.x, s.y), s.z), 0.0); }
  vec2 solidShade(vec3 p) {
    float inside = max(throughBox(p, vec3(0.0, 0.0, -15.9), vec3(29.0, 16.9, 0.0)), throughBox(p, vec3(10.2, 0.0, -15.9), vec3(18.3, 19.7, 0.0)));
    vec2 q = clamp(p.xz, vec2(0.0, -15.9), vec2(29.0, 0.0)) - p.xz; float d = max(length(q), 0.5), h = max(17.0 - p.y, 0.0);
    return vec2(1.0 - smoothstep(0.0, 1.2, inside), 1.0 - 0.62 * h * h / (h * h + d * d) * smoothstep(0.0, 0.6, dot(q / d, normalize(uSunDir.xz))));
  }`;

const UNIT = 1 / 8.861; // the offline renderer's brightness -> this scene's

export const CONFIG = {
  unit: UNIT,
  siteCenter: [11, 0, -5],
  camera: { fov: lens(28.5), near: 1, far: 9000, position: [-17, 9.5, 43], target: [10.8, 7.7, 4], viewShift: 0 },

  // sun, sky and haze are the ones of the design pictures (tools/mockups/good-hope/shots_gh.py)
  sun: { color: [1, 0.824, 0.604], intensity: 2.918, position: [-127.7, 101.7, 189.3], shadowExtent: 60, shadowFar: 500 },
  sky: { halo: true, path: `./public/goodhope3d/sky/${QUALITY.fullPictures ? '' : 'small/'}`, strip: [-1, 48], gain: UNIT, ground: [0.05, 0.05, 0.03], top: [0.03, 0.055, 0.1], horizon: [0.22, 0.2, 0.17] },
  haze: { density: 0.00022, height: 60, tint: [0.86, 1, 1.22], sun: [0.817, 0.673, 0.494], sky: [0.0282, 0.0507, 0.0926] },
  // the sun for the opened building stands higher, so that it shines into the rooms
  highSun: { color: [1, 0.897, 0.755], intensity: 2.7, position: [-90.4, 182.8, 144.6] },
  exposure: 2 ** -0.85 / UNIT,
  grade: { punch: 1.24, saturation: 1.3, slope: [1, 0.985, 0.985], shadows: [-0.07, 0.01, 0.07], highlights: [0.02, -0.005, -0.015], greens: 0.6 },
  post: { bloom: { strength: 0.1, radius: 0.7, threshold: 0.55, cap: 2 }, vignette: 0.26, grain: 0.012, sharpen: 0.55 },
  // moods of the places, as in the design pictures: ev = exposure, dim = how much darker the outside looks from a room (the way a photographer balances a bright window)
  looks: {
    outside: { ev: -0.85, dim: 1, punch: 1.24, saturation: 1.3, greens: 0.6, vignette: 0.26, grain: 0.012, bloom: 0.1, threshold: 2.7 },
    walk: { ev: -0.8 }, opened: { ev: -1.0 }, sitout: { ev: -0.05 }, shadySitout: { ev: 1.45 }, // the back gets no sun
    room: { ev: 2.3, dim: 0.17, punch: 1.1, saturation: 1.14, greens: 0.35, vignette: 0.16, grain: 0.006, bloom: 0.14, threshold: 1.8 },
    shade: { outside: [1.2, 0.08, 0.45], walk: [1.5, 0.15, 0.75], lobby: 1.6, flats: 1 }, // on the side without sun: how much is added to ev, and from which share of shade in the picture to which (eyes.js); from inside, how much brighter the garden behind the building looks (in steps of 2x)
    kitchen: { ev: 2.65 }, bedroom: { ev: 2.22, dim: 0.17 }, bath: { ev: 2.6 }, lobby: { ev: 1.75 },
  },
  dust: 0.07, // on the lower parts of the cars
  shadows: { softness: 0.014, maxBlur: 0.8, gap: 0.00022 }, roomShadows: { softness: 0.01, maxBlur: 0.35 },

  // light on the trees; turn = angle in degrees by which the tree pictures (lit from 238 degrees) are turned towards this sun (214)
  // tooClose: visitors on foot stand right next to trees, so these never dissolve
  forest: { list: './public/goodhope3d/trees.bin', sun: 0.80, sky: [0.80, 0.83, 0.49], deepSky: 0.35, deepSun: 0.2, bark: [0.57, 0.50, 0.54], fronds: [0.24, 0.55], hotspot: 0.85, sunMap: true, turn: 24, tooClose: [0, 0.01], solid: SOLID },
  birds: { count: 11, flocks: [7, 4], centre: [20, -18], radius: [44, 30], wander: 12, height: 28, speed: 8.5, size: 1.45, spread: 0.55, gap: 1.7 }, // two flocks of egrets on opposite sides of a circle around the building
};
