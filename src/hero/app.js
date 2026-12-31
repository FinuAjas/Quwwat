import * as THREE from 'three';
import { createScene } from './scene.js';
import { setupLighting } from './lighting.js';
import { createHills } from './hills.js';
import { loadSite } from './loader.js';
import { json, onDownload, LIVE } from './prefetch.js';
import { createPerformance } from './performance.js';
import { createBreath, createPreparation } from './prepare.js';
import { createHeightSampler } from './terrainHeight.js';
import { createCameraRig } from './controls.js';
import { bindUI } from './ui.js';
import { createHotspots } from './hotspots.js';
import { createPopups } from './popups.js';
import { applyThumbnails } from './page.js';
import { capturePresets, savePosters } from './capture.js';
import { ORDER, createForest } from './forest.js';
import { createNearTrees } from './trees.js';
import { createGarden } from './garden.js';
import { createCars } from './cars.js';
import { createPeople } from './people.js';
import { createPost } from './post.js';
import { createTraffic, createBirds } from './life.js';
import { createGround } from './ground.js';
import { createSurfaces } from './surfaces.js';
import { createWater } from './water.js';
import { createFountain } from './fountain.js';
import { createMotion } from './motion.js';
import { CONFIG } from './config.js';

/**
 * The interactive 3D hero. Loaded on demand by main.js (after the WebGL / data-saver checks and the
 * tier benchmark), so visitors who only get the poster never download three.js or the model.
 * Resolves once the scene is on screen; rejects if the model cannot be loaded.
 * Returns { onViewChange(view), slow, begin() }: the first is for the page's view tabs; `slow` = this device is far too
 * slow for the model, which then only moves after `begin()`.
 *
 * How the picture is made: everything that stands still carries light that was path-traced offline (tools/live3d), as a
 * picture (ground), per corner (buildings), per person or from six sides (cars, plants, rocks). Only the sun on
 * buildings, cars and low plants, its shadows and all reflections are worked out live.
 */
export async function startHero({ hero, page, onProgress = () => {}, onStatus = () => {} }) {
  const stage = hero.querySelector('#stage');
  const { renderer, scene, camera, setShare, onResize } = createScene(stage);
  onDownload((share) => onProgress(share * 0.85));
  const lights = setupLighting(scene, renderer);
  const ground = createGround(lights.sunDir);
  const surfaces = createSurfaces(lights.sunDir, ground);
  const post = createPost(renderer, scene, camera);
  onResize(() => post.setSize());
  let share = 1; // of the distances at which things get simpler; less on devices that are too slow (see performance.js)
  const perf = createPerformance({ renderer, container: stage, camera, post, setShare, details: 2, setDetail(n) { share = [1, 0.62, 0.36][n]; post.setGlow(!n); } }), prepare = createPreparation({ renderer, scene, camera, post }), still = new URLSearchParams(location.search).has('still');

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
  const [trees, garden, people, carModel, carPlaces] = await Promise.all([
    createNearTrees({ renderer, forest }),
    createGarden({ renderer, forest, heightAt, sunDir: lights.sunDir }),
    createPeople({ site }),
    site.file(`${LIVE}cars.glb`), json(`${LIVE}cars.json`),
  ]);
  site.dispose();
  const cars = createCars({ model: carModel, places: carPlaces });
  scene.add(forest.group, trees.group, garden.group, people.group, cars.group);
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
  const rig = createCameraRig(camera, renderer.domElement, heightAt);
  bindUI(rig, { hero });
  const hotspots = createHotspots({ camera, dom: renderer.domElement, hero, site, rig, heightAt, treeTopAt: forest.site.topAt });
  hotspots.addParts(people.group); // clicking somebody opens the hotspot they belong to
  const popups = createPopups({ scene, camera, stage, hero, hotspots, onResize });

  onStatus('Preparing scene…');
  onProgress(0.88);
  // Every shader (also those for the shadows and the effects) is ready before the loader goes away.
  await Promise.all([lights.ready, surfaces.ready(), ground.ready, water.ready]);
  prepare.order([scene]).orderShadows([scene]); await prepare.ready();
  // Spend the whole shadow map on the plot (buildings + roads), not the surrounding forest.
  lights.fitShadows([site.root.getObjectByName('Structures'), site.root.getObjectByName('Roads'), ...site.clickable]);
  renderer.shadowMap.needsUpdate = true;

  const clock = new THREE.Clock();
  /** Pick the level of detail of everything for a camera position. */
  function detail(cam) { const t = clock.elapsedTime; cars.update(cam, share); trees.update(t, cam, share); forest.update(cam); garden.update(t, cam, share); people.update(t, cam, share); }

  // Large pictures of the trees and people in full detail follow once the scene is on screen (not on small phones): nobody waits for them.
  const partsReady = forest.finer(createBreath(5, perf.ignoreFrame)).then(people.loadNear).catch((err) => console.warn('A part for close views could not be loaded', err));

  // Developer step: open the page with ?poster to re-render the poster images shown before the 3D loads (needs serve.py).
  if (new URLSearchParams(location.search).has('poster')) {
    await partsReady; // the poster must show the whole model
    window.__posters = await savePosters(renderer, camera, post, detail).catch((err) => ({ error: String(err) }));
    console.info('Poster images', window.__posters);
  }
  // Once everything is in, the live scene draws the pictures of the carousel itself, from the camera presets in index.html
  // (data-preset): one every quarter of a second, so that the opening flight never stalls. Large versions and the close-ups
  // (CONFIG.closeups) are only for the Site Images gallery, so only made if the page has its tabs (see page.js).
  const shots = [...hero.querySelectorAll('.shot')], gallery = Boolean(hero.querySelector('.views__tab'));
  const closeups = gallery ? Object.entries(CONFIG.closeups ?? {}) : [];
  const toDraw = [], drawn = [];
  partsReady.then(() => toDraw.push(...shots.map((s) => s.dataset.preset), ...closeups.map(([name]) => name)));
  function sharp() { const s = post.sharpness; post.setSharpness(1); post.render(); post.setSharpness(s); } // with every pixel, even while the view moves
  function drawNext() { // borrows the camera and puts it back at once; the picture is encoded later
    drawn.push(capturePresets(renderer, scene, camera, [toDraw.shift()], { large: gallery ? [1280, 800] : null, render: sharp, prepare: detail })
      .then((captures) => { applyThumbnails(hero, captures); return captures; })
      .catch((err) => { console.warn('Preset picture could not be rendered', err); return {}; }));
    if (gallery && !toDraw.length) Promise.all(drawn).then((all) => {
      const captures = Object.assign({}, ...all);
      page.addImages(shots.map((s) => [s.dataset.preset, `${s.textContent.trim()} — 3D view`]).filter(([k]) => captures[k]).flatMap(([k, caption]) => [
        { src: captures[k].large, caption },
        ...closeups.filter(([c, v]) => v.after === k && captures[c]).map(([c, v]) => ({ src: captures[c].large, caption: v.caption, alt: v.alt })),
      ]));
    });
  }

  let lastDrawn = 0;
  function draw() {
    const t = clock.getElapsedTime();
    renderer.info.reset(); // count draw calls across all post-processing passes of this frame
    detail(camera);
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
    popups.update();
  }
  function frame() {
    if (!perf.tick()) return;
    if (toDraw.length && clock.getElapsedTime() - lastDrawn > 0.25) { lastDrawn = clock.elapsedTime; drawNext(); perf.ignoreFrame(); }
    perf.frame(draw);
  }

  const onViewChange = (view) => {
    perf.setPaused(view !== '3d'); // no GPU work while a 2D panel covers the scene
    if (view !== '3d') hotspots.clear();
  };
  onViewChange(hero.classList.contains('view-2d') ? '2d' : '3d'); // a panel may already be open

  const slow = !still && !(await perf.calibrate(draw)); // the first pictures are drawn behind the loading screen
  onProgress(1);
  const begin = () => { rig.intro(); if (!still) renderer.setAnimationLoop(frame); };
  if (!slow) begin();
  window.__hero = { cars, people, forest, hills, trees, garden, ground, renderer, scene, camera, rig, lights, site, perf, heightAt, hotspots, popups, page, post, traffic, birds, fountain, water, motion, detail, partsReady };
  return { onViewChange, slow, begin };
}
