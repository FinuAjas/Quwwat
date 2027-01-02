import * as THREE from 'three';
import { createScene } from './scene.js';
import { freeWhenLeft, isCalm, isWeak } from './tier.js';
import { setupLighting } from './lighting.js';
import { createHills } from './hills.js';
import { loadSite } from './loader.js';
import { json, onDownload, prefetchLater, LIVE } from './prefetch.js';
import { createPerformance, steadily } from './performance.js';
import { createBreath, createPreparation } from './prepare.js';
import { createHeightSampler } from './terrainHeight.js';
import { createObstacles } from './obstacles.js';
import { createCameraRig } from './controls.js';
import { bindUI } from './ui.js';
import { createHotspots } from './hotspots.js';
import { createLabels } from './labels.js';
import { capturePresets, savePosters, saveThumbs } from './capture.js';
import { ORDER, createForest } from './forest.js';
import { TREE_FILES, createNearTrees, noTrees } from './trees.js';
import { createGarden } from './garden.js';
import { createLawn } from './lawn.js';
import { createCars } from './cars.js';
import { createPeople } from './people.js';
import { createDetails } from './details.js';
import { createPost } from './post.js';
import { createTraffic, createBirds } from './life.js';
import { createGround } from './ground.js';
import { createSurfaces } from './surfaces.js';
import { createWater } from './water.js';
import { createFountain } from './fountain.js';
import { createMotion } from './motion.js';
import { CONFIG, QUALITY } from './config.js';

/**
 * The interactive 3D hero. Loaded on demand by main.js (after the WebGL / data-saver checks and the
 * tier benchmark), so visitors who only get the poster never download three.js or the model.
 * Resolves once the scene is on screen; rejects if the model cannot be loaded.
 * Returns { onViewChange(view), slow, begin(), complete }: the first is for the page's view tabs; `slow` = this device is far too
 * slow for the model, which then only moves after `begin()`; `complete` resolves when the parts that follow later are there, too.
 * `onLost` is called when the browser takes the graphics card away: nothing more is drawn then.
 *
 * How the picture is made: everything that stands still carries light that was path-traced offline (tools/live3d), as a
 * picture (ground), per corner (buildings), per person or from six sides (cars, plants, rocks). Only the sun on
 * buildings, cars and low plants, its shadows and all reflections are worked out live.
 */
export async function startHero({ hero, page, onProgress = () => {}, onStatus = () => {}, onLost = () => {} }) {
  const stage = hero.querySelector('#stage');
  const { renderer, scene, camera, setShare, onResize, onEmpty } = createScene(stage);
  let lost = false; renderer.domElement.addEventListener('webglcontextlost', (e) => { lost = true; renderer.setAnimationLoop(null); onLost(e.statusMessage); }); freeWhenLeft(renderer);
  onDownload((share) => onProgress(share * 0.85));
  const lights = setupLighting(scene, renderer);
  const ground = createGround(lights.sunDir);
  const surfaces = createSurfaces(lights.sunDir, ground);
  const post = createPost(renderer, scene, camera);
  onResize(() => post.setSize());
  let share = 1; // of the distances at which things get simpler; less on devices that are too slow (see performance.js)
  const perf = createPerformance({ renderer, container: stage, camera, post, setShare, details: 2, setDetail(n) { share = [1, 0.62, 0.36, 0.22][n]; post.setGlow(!n); } }), prepare = createPreparation({ renderer, scene, camera, post }), still = new URLSearchParams(location.search).has('still');

  // The scenery is static and the sun never moves: render the shadow map once, on demand.
  // (Moving cars do not cast into it: the ground works their shadows out by itself, see ground.js.)
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  const site = await loadSite(renderer);
  ground.apply(site.root);
  surfaces.apply(site.root);
  const water = createWater({ site, ground, sunDir: lights.sunDir });
  scene.add(site.root); prepare.order([site.root]).orderShadows([site.root]).orderPasses(); // the shaders get ready while the rest is on its way
  const heightAt = createHeightSampler(site.terrain);
  const forest = await createForest({ renderer, scene, lights, heightAt });
  const hills = createHills({ scene, lights, forest, heightAt });
  let [trees, garden, lawn, people, details, carModel, carPlaces] = await Promise.all([
    QUALITY.treesLater ? noTrees() : createNearTrees({ renderer, forest }),
    createGarden({ renderer, forest, heightAt, sunDir: lights.sunDir }),
    createLawn({ terrain: site.terrain, ground }),
    createPeople({ site }),
    createDetails({ site, ground }), // the play equipment and the wedding stage; before `hotspots`, which take them in
    site.file(`${LIVE}cars.glb`), json(`${LIVE}cars.json`),
  ]);
  site.dispose(); details.garlands = people.garlands;
  const cars = createCars({ model: carModel, places: carPlaces });
  scene.add(forest.group, trees.group, garden.group, lawn.group, people.group, cars.group);
  if (site.terrain) site.terrain.renderOrder = ORDER.ground;
  site.root.getObjectByName('Parking')?.add(cars.pick);
  const motion = createMotion(); // the swings and the roundabout, and the children on them
  motion.add(site.root);
  motion.add(people.group);
  const roads = [];
  site.root.traverse((o) => { if (o.isMesh && o.material.name === 'Paving_Road') roads.push(o); });
  const traffic = createTraffic({ scene, cars, roads, heightAt, frames: ground.cars });
  const birds = await createBirds(scene, lights.sunDir);
  const fountain = createFountain(scene, site, lights.sunDir);
  const obstacles = createObstacles({ root: site.root, heightAt, bulk: garden.bulk, breathe: createBreath(5, perf.ignoreFrame) });
  const rig = createCameraRig(camera, renderer.domElement, heightAt, obstacles);
  bindUI(rig, { hero });
  const hotspots = createHotspots({ camera, dom: renderer.domElement, hero, site, rig, heightAt });
  hotspots.addParts(people.group); // clicking somebody opens the hotspot they belong to
  const labels = createLabels({ scene, camera, stage, hero, hotspots, onResize });

  onStatus('Preparing scene…');
  onProgress(0.88);
  if (QUALITY.treesLater) prefetchLater(TREE_FILES); // the line is free now
  // Every shader (also those for the shadows and the effects) is ready before the loader goes away.
  await Promise.all([lights.ready, surfaces.ready(), ground.ready, water.ready, details.ready]);
  prepare.order([scene]).orderShadows([scene]); await prepare.ready();
  // Spend the whole shadow map on the plot (buildings + roads), not the surrounding forest.
  lights.fitShadows([site.root.getObjectByName('Structures'), site.root.getObjectByName('Roads'), ...site.clickable]);
  renderer.shadowMap.needsUpdate = true;

  const clock = new THREE.Clock(); let time = 0, before = 0; // time = seconds that people, cars and leaves have moved: it stands still while the weakest devices show a resting view
  /** Pick the level of detail of everything for a camera position. `sight`: which trees make way when it is close to something (controls.js). */
  function detail(cam, sight) { const t = time; forest.clear(cam, sight); cars.update(cam, share); trees.update(t, cam, share); forest.update(cam); garden.update(t, cam, share); lawn.update(t, cam, share, post.picture.height, !sight); details.update(cam, share, !!sight); people.update(t, cam, share, !!sight); }

  // Large pictures of the trees and people in full detail follow once the scene is on screen, on phones the trees with real leaves: nobody waits for them. (Where the graphics card has to be spared they come before, see `isCalm`.)
  const poster = new URLSearchParams(location.search).get('poster');
  let started; const running = new Promise((done) => { started = done; }); if (still || poster !== null) started();
  const partsReady = forest.finer(createBreath(5, perf.ignoreFrame)).then(people.loadNear).then(details.loadNear).then(() => cars.finer(createBreath(5, perf.ignoreFrame), { renderer, prepare })).then(growTrees).catch((err) => console.warn('A part for close views could not be loaded', err));
  async function growTrees() {
    if (!QUALITY.treesLater) return; await running;
    const breathe = createBreath(5, perf.ignoreFrame), models = await createNearTrees({ renderer, forest, breathe, grow: !still && poster === null });
    scene.add(models.group); prepare.order([models.group]); await prepare.ready(); await prepare.warm([models.group], { breathe }); trees = models; // drawn from the next picture on
  }

  const shots = [...hero.querySelectorAll('.shot')], gallery = Boolean(hero.querySelector('.views__tab')) && !isWeak();
  function sharp() { const s = post.sharpness; post.setSharpness(1); post.render(); post.setSharpness(s); } // with every pixel, even while the view moves
  // Developer step: open the page with ?poster to draw the images again that are shown before the 3D loads, and the small pictures of
  // the views (these alone: ?poster=thumbs). Needs serve.py. Visitors get them as files: drawing nine views cost them a slow start.
  if (poster !== null) {
    await partsReady; // the pictures must show the whole model
    window.__posters = await Promise.resolve(poster === 'thumbs' ? [] : savePosters(renderer, camera, post, detail))
      .then(async (list) => [...list, ...await saveThumbs(shots.map((s) => s.dataset.preset), (names) => capturePresets(renderer, scene, camera, names, { render: sharp, prepare: (c) => { detail(c); fountain.update(5, c, post.picture.height); post.update(5); } }))])
      .catch((err) => ({ error: String(err) }));
    console.info('Poster images', window.__posters);
  }
  // For the Site Images gallery, if the page has its tabs (see page.js), the live scene draws large pictures of the presets and the
  // close-ups (CONFIG.closeups) itself: one every quarter of a second, so that the opening flight never stalls.
  const closeups = gallery ? Object.entries(CONFIG.closeups ?? {}) : [];
  const toDraw = [], drawn = [];
  if (gallery) partsReady.then(() => toDraw.push(...shots.map((s) => s.dataset.preset), ...closeups.map(([name]) => name)));
  function drawNext() { // borrows the camera and puts it back at once; the picture is encoded later
    drawn.push(capturePresets(renderer, scene, camera, [toDraw.shift()], { large: [1280, 800], render: sharp, prepare: (cam) => detail(cam) })
      .catch((err) => { console.warn('Preset picture could not be rendered', err); return {}; }));
    if (!toDraw.length) Promise.all(drawn).then((all) => {
      const captures = Object.assign({}, ...all);
      page.addImages(shots.map((s) => [s.dataset.preset, `${s.textContent.trim()} — 3D view`]).filter(([k]) => captures[k]).flatMap(([k, caption]) => [
        { src: captures[k].large, caption },
        ...closeups.filter(([c, v]) => v.after === k && captures[c]).map(([c, v]) => ({ src: captures[c].large, caption: v.caption, alt: v.alt })),
      ]));
    });
  }

  let lastDrawn = 0;
  function draw() {
    const at = clock.getElapsedTime(); if (!perf.holds) time += Math.min(at - before, 1); before = at; const t = time;
    renderer.info.reset(); // count draw calls across all post-processing passes of this frame
    detail(camera, rig.sight);
    traffic.update(t);
    motion.update(t);
    birds.update(t, camera);
    fountain.update(t, camera, post.picture.height);
    water.update(t);
    rig.update();
    hotspots.update(t);
    post.update(t);
    perf.look();
    post.render();
    labels.update();
  }
  function frame() {
    if (!perf.tick()) return;
    if (toDraw.length && clock.getElapsedTime() - lastDrawn > 0.25) { lastDrawn = clock.elapsedTime; drawNext(); perf.ignoreFrame(); }
    perf.frame(draw, () => { rig.update(); hotspots.update(time); return hotspots.sign; });
  }

  const onViewChange = (view) => {
    perf.setPaused(view !== '3d'); // no GPU work while a 2D panel covers the scene
    if (view !== '3d') hotspots.clear();
  };
  onViewChange(hero.classList.contains('view-2d') ? '2d' : '3d'); // a panel may already be open

  if (isCalm()) await partsReady;
  const slow = !still && !(await perf.calibrate(draw)); // the first pictures are drawn behind the loading screen
  onProgress(1);
  const begin = () => { started(); rig.intro(); if (still) return; onEmpty(() => { if (!lost && perf.on) { perf.ignoreFrame(); draw(); } }); renderer.setAnimationLoop(steadily(frame)); };
  if (!slow && !lost) begin();
  window.__hero = { obstacles, cars, people, details, forest, hills, get trees() { return trees; }, garden, lawn, ground, renderer, scene, camera, rig, lights, site, perf, heightAt, hotspots, labels, page, post, traffic, birds, fountain, water, motion, detail, partsReady };
  return { onViewChange, slow, begin, complete: partsReady };
}
