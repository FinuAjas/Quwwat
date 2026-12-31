import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { createScene } from '../hero/scene.js';
import { setSoftness, setupLighting } from '../hero/lighting.js';
import { createPost } from '../hero/post.js';
import { createPerformance } from '../hero/performance.js';
import { createForest } from '../hero/forest.js';
import { createNearTrees } from '../hero/trees.js';
import { createBirds } from '../hero/life.js';
import { onDownload } from '../hero/prefetch.js';
import { texture } from '../hero/assets.js';
import { pack } from './files.js';
import { createLight } from './light.js';
import { createShell } from './shell.js';
import { createGlass } from './glass.js';
import { createPlants } from './plants.js';
import { createGrass } from './grass.js';
import { createVehicles } from './vehicles.js';
import { createPeople } from './people.js';
import { loadMap } from './walkmap.js';
import { createRig } from './rig.js';
import { createTour } from './tour.js';
import { createUi } from './ui.js';
import { createWindows } from './windows.js';
import { OUTSIDE, outsideView } from './views.js';

/** Ground heights for the light between the trees: flat, except that the building shades what stands behind it. */
function siteHeight() {
  const at = (x, z) => (x > 0 && x < 29 && z < 0 && z > -15.9 ? 19 : 0);
  at.bounds = { minX: -170, maxX: 200, minZ: -190, maxZ: 170 };
  return at;
}

export async function startGoodHope({ hero, dock = null, onProgress = () => {}, onStatus = () => {} }) {
  const stage = hero.querySelector('#stage');
  const { renderer, scene, camera, onResize } = createScene(stage);
  onDownload((share) => onProgress(share * 0.85));
  const lights = setupLighting(scene, renderer); lights.sunLight = lights.sun.color.clone().multiplyScalar(lights.sun.intensity / Math.PI); // shared by plants, grass and people
  const post = createPost(renderer, scene, camera);
  onResize((w, h) => post.setSize(w, h));
  const perf = createPerformance(renderer, stage, { onPixelRatio: () => post.setSize(stage.clientWidth, stage.clientHeight) });
  renderer.localClippingEnabled = true;
  renderer.shadowMap.autoUpdate = false; // nothing in the big shadow map moves: it is drawn once
  renderer.info.autoReset = false;

  const [file, balconies] = await Promise.all([pack('shell'), pack('balconies')]);
  const light = createLight({ renderer, lights, ground: file.meta.ground });
  const shell = await createShell({ file, balconies, light, lights });
  const around = texture(`${CONFIG.sky.path}around.webp`, { minFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping });
  const glass = createGlass({ file, light, around, cut: shell.cut, uStorey: shell.uniforms.uStorey });
  const windows = createWindows({ cut: shell.cut }); // the rooms as seen from outside
  scene.add(shell.group, glass.group, windows.mesh);
  const heightAt = siteHeight();
  const forest = await createForest({ renderer, scene, lights, heightAt });
  const trees = await createNearTrees({ renderer, forest, sun: lights.sun });
  scene.add(forest.group, trees.group);
  const [plants, grass, vehicles, birds] = await Promise.all([createPlants({ lights, trees }), createGrass({ light, lights }), createVehicles({ renderer, lights, forest }), createBirds(scene, lights.sunDir)]);
  const map = await loadMap('walk'), people = await createPeople({ light, lights, map, traffic: vehicles.traffic });
  scene.add(plants.group, grass.group, vehicles.group, people.group);
  const rig = createRig({ camera, dom: renderer.domElement, size: () => ({ w: stage.clientWidth || innerWidth, h: stage.clientHeight || innerHeight }) });
  rig.go(outsideView('front'), { mode: 'orbit', seconds: 0 });

  let blur = CONFIG.shadows; // sunlight that falls into a room has crisper edges than shadows out in the haze
  const soften = (sh = CONFIG.shadows) => { blur = sh; setSoftness(lights.sun, blur); };
  /** The sun's shadow map covers the plot, the road and the strip in front of it. */
  function fitSun() {
    const { sun } = lights, cam = sun.shadow.camera, box = new THREE.Box3(), p = new THREE.Vector3();
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const view = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up).setPosition(sun.position).invert();
    for (const [x, y, z] of [[-19, 0, 20], [40, 0, 20], [-15, 0, -27], [42, 0, -27], [0, 19.8, 0], [29, 19.8, 0], [0, 19.8, -16], [29, 19.8, -16]]) box.expandByPoint(p.set(x, y, z).applyMatrix4(view));
    Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y - 1, top: box.max.y + 1, near: Math.max(1, -box.max.z - 55), far: -box.min.z + 6 });
    cam.updateProjectionMatrix();
    const texel = Math.max(cam.right - cam.left, cam.top - cam.bottom) / sun.shadow.mapSize.x;
    sun.shadow.normalBias = texel * 1.6; sun.shadow.bias = -0.00012; soften(blur); renderer.shadowMap.needsUpdate = true;
    return { width: cam.right - cam.left, height: cam.top - cam.bottom, depth: cam.far - cam.near, texel };
  }

  onStatus('Preparing the model…'); onProgress(0.9);
  await Promise.all([lights.ready, light.ready, shell.ready, around.ready, grass.ready, windows.ready]);
  const fit = fitSun();
  const compile = () => { const before = renderer.getRenderTarget(); renderer.setRenderTarget(post.composer.readBuffer); try { return renderer.compileAsync(scene, camera); } finally { renderer.setRenderTarget(before); } };
  await compile();

  /** Everything that stands still goes into the sun's shadow map once. Leaves have a simpler copy for that on a layer of their own, which only this camera sees; it looks away from the site. */
  function drawShadows() {
    const away = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02), tiny = new THREE.WebGLRenderTarget(1, 1), before = renderer.getRenderTarget(); away.position.set(0, 4000, 0); away.lookAt(0, 8000, 0.1); away.layers.enableAll(); away.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(tiny); renderer.render(scene, away); renderer.setRenderTarget(before); tiny.dispose();
  }
  vehicles.cars.update(camera); trees.update(0, camera); drawShadows();

  /** The furnished floor is fetched when somebody wants to look inside. */
  let rooms = null, ui = null;
  async function loadRooms() { const { createRooms } = await import('./rooms.js'); rooms = await createRooms({ renderer, scene, camera, lights, light, garden: [plants.group, grass.group, vehicles.group, people.group] }); scene.add(rooms.group); return rooms; }
  const tour = createTour({ renderer, scene, camera, lights, post, light, shell, glass, windows, plants, people, traffic: vehicles.traffic, rig, map, loadRooms, fitSun, soften, drawShadows, onStatus: (text) => ui?.status(text) });

  vehicles.traffic.guest = people.guest = () => (tour.state.mode === 'walk' ? rig.eye.at : null); // cars and people heed a visitor on foot
  const clock = new THREE.Clock(); let now = 0;
  function draw(t = now, dt = 0) {
    renderer.info.reset(); rig.update(dt); tour.update(dt); lights.update(t); trees.update(t, camera); plants.update(t, camera); grass.update(t); vehicles.traffic.update(dt); vehicles.update(camera); people.update(dt, camera); birds.update(t, camera); ui?.update(dt);
    light.drawMoving([...vehicles.moving, ...people.moving]); post.update(t); post.render();
  }
  function frame() { const dt = Math.min(clock.getDelta(), 0.1); now += dt; if (perf.tick()) draw(now, dt); }
  const app = { THREE, CONFIG, QUALITY, OUTSIDE, renderer, scene, camera, lights, light, shell, glass, windows, forest, trees, plants, grass, vehicles, people, map, birds, post, perf, rig, tour, draw, drawShadows, fit, fitSun, get rooms() { return rooms; }, get ui() { return ui; } };
  if (dock) ui = createUi({ hero, stage, app, dock });
  onProgress(1);
  people.finer();
  if (!new URLSearchParams(location.search).has('still')) renderer.setAnimationLoop(frame);
  window.__gh = app; // for tests
  return app;
}
