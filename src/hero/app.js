import * as THREE from 'three';
import { createScene } from './scene.js';
import { setupLighting } from './lighting.js';
import { createHills } from './hills.js';
import { loadSite } from './loader.js';
import { json, onDownload, LIVE } from './prefetch.js';
import { createPerformance } from './performance.js';
import { createHeightSampler } from './terrainHeight.js';
import { createCameraRig } from './controls.js';
import { bindUI } from './ui.js';
import { createHotspots } from './hotspots.js';
import { createPopups } from './popups.js';
import { applyThumbnails } from './page.js';
import { capturePresets, savePosters } from './capture.js';
import { createForest } from './forest.js';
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
 * Returns { onViewChange(view) } for the page's view tabs.
 *
 * How the picture is made: everything that stands still carries light that was path-traced offline (tools/live3d), as a
 * picture (ground), per corner (buildings), per person or from six sides (cars, plants, rocks). Only the sun on
 * buildings, cars and low plants, its shadows and all reflections are worked out live.
 */
export async function startHero({ hero, page, onProgress = () => {}, onStatus = () => {} }) {
  const stage = hero.querySelector('#stage');
  const { renderer, scene, camera, onResize } = createScene(stage);
  onDownload((share) => onProgress(share * 0.85));
  const lights = setupLighting(scene, renderer);
  const ground = createGround(lights.sunDir);
  const surfaces = createSurfaces(lights.sunDir, ground);
  const post = createPost(renderer, scene, camera);
  onResize((w, h) => post.setSize(w, h));
  const perf = createPerformance(renderer, stage, { onPixelRatio: () => post.setSize(stage.clientWidth, stage.clientHeight) });

  // The scenery is static and the sun never moves: render the shadow map once, on demand.
  // (Moving cars do not cast into it: the ground works their shadows out by itself, see ground.js.)
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  const site = await loadSite(renderer);
  ground.apply(site.root);
  surfaces.apply(site.root);
  const water = createWater({ site, ground, sunDir: lights.sunDir });
  scene.add(site.root);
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
  const hotspots = createHotspots({ camera, dom: renderer.domElement, hero, site, rig, heightAt });
  hotspots.addParts(people.group); // clicking somebody opens the hotspot they belong to
  const popups = createPopups({ scene, camera, stage, hero, hotspots, onResize });

  // Compile shaders for the post-processing target the scene is really drawn into (linear colour, no tone mapping).
  // Compiling with no target set built the screen variant (sRGB + tone mapping) of every material instead, which
  // was never used and then compiled a second time on the first frame. compileAsync picks its programs
  // synchronously, so the previous target can be restored straight away.
  const compileFor = (...args) => {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(post.composer.readBuffer);
    try { return renderer.compileAsync(...args); } finally { renderer.setRenderTarget(prev); }
  };

  onStatus('Preparing scene…');
  onProgress(0.88);
  // Compile every shader (incl. shadow depth variants) while the loader is still visible,
  // so the first interactive frame doesn't hitch.
  await Promise.all([lights.ready, surfaces.ready(), ground.ready, water.ready]);
  await compileFor(scene, camera);
  // Spend the whole shadow map on the plot (buildings + roads), not the surrounding forest.
  lights.fitShadows([site.root.getObjectByName('Structures'), site.root.getObjectByName('Roads'), ...site.clickable]);
  renderer.shadowMap.needsUpdate = true;

  const clock = new THREE.Clock();
  /** Pick the level of detail of everything for a camera position. */
  function detail(cam) { const t = clock.elapsedTime; cars.update(cam); trees.update(t, cam); garden.update(t, cam); people.update(t, cam); }

  // The full-detail people follow once the scene is on screen (desktops only): nobody waits for them.
  let revealed = false;
  const partsReady = Promise.resolve().then(people.loadNear).catch((err) => console.warn('Close-up people could not be loaded', err));

  // Developer step: open the page with ?poster to re-render the poster images shown before the 3D loads (needs serve.py).
  if (new URLSearchParams(location.search).has('poster')) {
    await partsReady; // the poster must show the whole model
    window.__posters = await savePosters(renderer, camera, post, detail).catch((err) => ({ error: String(err) }));
    console.info('Poster images', window.__posters);
  }
  // Once everything is in: render stills from the camera presets for the thumbnails and the Site Images
  // gallery (optional: never block the scene). If the scene is live by then, re-draw the current view at once.
  const still = (names) => { // renders now (camera borrowed and put back), encodes later; the live view is re-drawn at once
    const pending = capturePresets(renderer, scene, camera, names, { large: [1280, 800], render: post.render, prepare: detail });
    detail(camera);
    if (revealed) post.render();
    return pending;
  };
  partsReady.then(() => still([...hero.querySelectorAll('.shot')].map((s) => s.dataset.preset))) // every carousel shot in index.html (data-preset)
    .then(async (captures) => {
      applyThumbnails(hero, captures);
      // the gallery's close-ups (CONFIG.closeups) in a later task, so the page never stalls for all the stills at once
      await new Promise((r) => setTimeout(r, 0));
      Object.assign(captures, await still(Object.keys(CONFIG.closeups ?? {})));
      const shots = [...hero.querySelectorAll('.shot')].map((s) => [s.dataset.preset, `${s.textContent.trim()} — 3D view`]);
      const closeups = Object.entries(CONFIG.closeups ?? {});
      page.addImages(shots.filter(([k]) => captures[k]).flatMap(([k, caption]) => [
        { src: captures[k].large, caption },
        ...closeups.filter(([c, v]) => v.after === k && captures[c]).map(([c, v]) => ({ src: captures[c].large, caption: v.caption, alt: v.alt })),
      ]));
    }).catch((err) => console.warn('Preset thumbnails could not be rendered', err));

  function frame() {
    if (!perf.tick()) return;
    renderer.info.reset(); // count draw calls across all post-processing passes of this frame
    const t = clock.getElapsedTime();
    detail(camera);
    traffic.update(t);
    motion.update(t);
    birds.update(t, camera);
    fountain.update(t, camera, renderer.domElement.height);
    water.update(t);
    rig.update();
    hotspots.update(t);
    post.update(t);
    post.render();
    popups.update();
  }

  const onViewChange = (view) => {
    perf.setPaused(view !== '3d'); // no GPU work while a 2D panel covers the scene
    if (view !== '3d') hotspots.clear();
  };
  onViewChange(hero.classList.contains('view-2d') ? '2d' : '3d'); // a panel may already be open

  onProgress(1);
  rig.intro();
  renderer.setAnimationLoop(frame);
  revealed = true;
  window.__hero = { cars, people, forest, hills, trees, garden, ground, renderer, scene, camera, rig, lights, site, perf, heightAt, hotspots, popups, page, post, traffic, birds, fountain, water, motion, detail, partsReady };
  return { onViewChange };
}
