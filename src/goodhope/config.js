// Settings of the Good Hope Flats 3D model. The shared modules in src/hero read them too: the import map in
// good-hope-flats.html sends their './config.js' here. Metres; x runs along the front of the building from its left
// corner, y is up, z points from the building to the road (the front wall is z = 0).
import { getTier } from '../hero/tier.js';

// 'ultra' | 'high' | 'low', chosen by a short test of the graphics card (see src/hero/tier.js); ?tier=low forces one.
export const TIER = getTier();

// plants = share of the leaves that are drawn, grass = blades of grass near the camera, moving = size of the shadow map for cars and people.
export const QUALITY = {
  ultra: { pixelRatio: 2, antialias: true, msaa: 4, bloom: true, shadows: true, softShadows: [14, 22], shadowMapSize: 6144, nearTrees: 118, fullPictures: true, plants: 1, grass: 90000, moving: 2048, reach: 330 },
  high: { pixelRatio: 2, antialias: true, msaa: 4, bloom: true, shadows: true, softShadows: [10, 14], shadowMapSize: 4096, nearTrees: 96, fullPictures: true, plants: 0.7, grass: 50000, moving: 1536, reach: 330 },
  low: { pixelRatio: 1.5, antialias: true, msaa: 2, bloom: false, shadows: true, shadowMapSize: 2048, nearTrees: 0, treePx: 64, fullPictures: false, plants: 0.36, grass: 12000, moving: 768, reach: 240 },
}[TIER];

export const LOOKS = {}, LOOK_NAME = 'day', DESKTOP_ZOOM = 1;
export const isNarrowView = () => innerWidth <= 760 || innerHeight > innerWidth * 1.1;

/** Height of a floor above the ground; 0 = ground floor, 5 = roof. */
export const floorHeight = (n) => 0.6 + 3.05 * n;
/** Vertical angle of view (degrees) of a lens in mm on a 36 mm wide picture of 16 : 9. */
export const lens = (mm) => (2 * Math.atan((18 * 9) / 16 / mm) * 180) / Math.PI;

const UNIT = 1 / 8.861; // the offline renderer's brightness -> this scene's

export const CONFIG = {
  unit: UNIT,
  siteCenter: [11, 0, -5],
  perf: { minPixelRatio: 1, step: 0.25, slowMs: 24, fastMs: 13, sampleFrames: 90 },
  camera: { fov: lens(28.5), near: 1, far: 9000, position: [-17, 9.5, 43], target: [10.8, 7.7, 4], viewShift: 0 },

  // sun, sky and haze are the ones of the design pictures (tools/mockups/good-hope/shots_gh.py)
  sun: { color: [1, 0.824, 0.604], intensity: 2.918, position: [-127.7, 101.7, 189.3], shadowExtent: 60, shadowFar: 500 },
  sky: { image: true, around: true, path: `./public/goodhope3d/sky/${QUALITY.fullPictures ? '' : 'small/'}`, strip: [-1, 48], gain: UNIT, ground: [0.05, 0.05, 0.03], top: [0.03, 0.055, 0.1], horizon: [0.22, 0.2, 0.17] },
  haze: { density: 0.00022, height: 60, tint: [0.86, 1, 1.22], sun: [0.817, 0.673, 0.494], sky: [0.0282, 0.0507, 0.0926] },
  ground: { brightest: 5 }, // only read by the shared ground module when it loads
  clouds: { size: 210, wind: [5.5, 2.2], cover: 0.4, soft: 0.2 }, cloudShadow: 0,
  exposure: 2 ** -0.85 / UNIT,
  grade: { punch: 1.24, saturation: 1.3, slope: [1, 0.985, 0.985], shadows: [-0.07, 0.01, 0.07], highlights: [0.02, -0.005, -0.015], greens: 0.6 },
  post: { bloom: { strength: 0.1, radius: 0.7, threshold: 0.55, cap: 2 }, vignette: 0.26, grain: 0.012, sharpen: 0.55 },
  dust: 0.07, // on the lower parts of the cars
  shadows: { softness: 0.03, maxBlur: 1.1, gap: 0.00022 },

  // light on the trees; turn = angle in degrees by which the tree pictures (lit from 238 degrees) are turned towards this sun (214)
  forest: { list: './public/goodhope3d/trees.bin', sun: 0.80, sky: [0.80, 0.83, 0.49], deepSky: 0.35, deepSun: 0.2, turn: 24 },
  birds: { count: 7, centre: [12, -12], radius: [84, 60], height: 31, speed: 9, size: 1.35 },
};
