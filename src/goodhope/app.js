import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { createScene } from '../hero/scene.js';
import { doing, freeWhenLeft, isCalm, markStart } from '../hero/tier.js';
import { setSoftness, setupLighting } from '../hero/lighting.js';
import { createPost } from '../hero/post.js';
import { createPerformance, steadily } from '../hero/performance.js';
import { createBreath, createPreparation, isEmpty, smoothCuts } from '../hero/prepare.js';
import { createForest } from '../hero/forest.js';
import { createNearTrees } from '../hero/trees.js';
import { createBirds } from '../hero/life.js';
import { onDownload } from '../hero/prefetch.js';
import { prefetchRooms, roomsCode } from './downloads.js';
import { texture } from '../hero/assets.js';
import { pack } from './files.js';
import { createLight } from './light.js';
import { createShell } from './shell.js';
import { createGlass } from './glass.js';
import { CASTERS, createPlants } from './plants.js';
import { createGrass } from './grass.js';
import { createLawn } from './lawn.js';
import { createVehicles } from './vehicles.js';
import { createPeople } from './people.js';
import { loadMap } from './walkmap.js';
import { createRig } from './rig.js';
import { createOutlook } from './outlook.js';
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

export async function startGoodHope({ hero, dock = null, onProgress = () => {}, onStatus = () => {}, onLost = () => {} }) {
  const stage = hero.querySelector('#stage');
  const { renderer, scene, camera, setShare, onResize, onEmpty } = createScene(stage);
  let lost = false, leave = () => {}; renderer.domElement.addEventListener('webglcontextlost', (e) => { lost = true; renderer.setAnimationLoop(null); leave(); onLost(e.statusMessage); }); freeWhenLeft(renderer);
  onDownload((share) => onProgress(share * 0.85));
  const lights = setupLighting(scene, renderer); lights.sunLight = lights.sun.color.clone().multiplyScalar(lights.sun.intensity / Math.PI); // shared by plants, grass and people
  const post = createPost(renderer, scene, camera);
  onResize(() => post.setSize());
  let share = 1; // of the distances at which things get simpler; less on devices that are too slow (see performance.js)
  const perf = createPerformance({ renderer, container: stage, camera, post, setShare, details: 2, setDetail(n) { share = [1, 0.62, 0.36, 0.22][n]; post.setGlow(!n); } }), prepare = createPreparation({ renderer, scene, camera, post }), still = new URLSearchParams(location.search).has('still');
  renderer.shadowMap.autoUpdate = false; // nothing in the big shadow map moves: it is drawn once
  renderer.info.autoReset = false;

  const [file, balconies] = await Promise.all([pack('shell'), pack('balconies')]);
  const light = createLight({ renderer, lights, ground: file.meta.ground });
  const shell = await createShell({ file, balconies, light, lights });
  const around = texture(`${CONFIG.sky.path}around.webp`, { minFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping });
  const glass = createGlass({ file, light, around, cut: shell.cut, uStorey: shell.uniforms.uStorey });
  const windows = createWindows({ cut: shell.cut }); // the rooms as seen from outside
  scene.add(shell.group, glass.group, windows.mesh); prepare.order([shell.group, glass.group, windows.mesh]).orderShadows([shell.group]).orderPasses(); // the largest programs first: they get ready while the rest is on its way
  const heightAt = siteHeight();
  const forest = await createForest({ renderer, scene, lights, heightAt });
  const trees = await createNearTrees({ renderer, forest, sun: lights.sun });
  const shades = trees.casters?.(CASTERS); if (shades) for (const tile of forest.group.children) tile.castShadow = false; // real leaves throw their shadows, or else only the outlines of the trees
  scene.add(forest.group, trees.group, ...(shades ? [shades.group] : [])); prepare.order([forest.group, trees.group]).orderShadows([shades?.group ?? forest.group]);
  const [plants, grass, vehicles, birds] = await Promise.all([createPlants({ lights, trees }), createGrass({ light, lights }), createVehicles({ renderer }), createBirds(scene, lights.sunDir)]);
  const map = await loadMap('walk'), people = await createPeople({ light, lights, map, traffic: vehicles.traffic }), lawn = createLawn({ shell, light, lights });
  scene.add(plants.group, grass.group, lawn.group, vehicles.group, people.group);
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
  prepare.order([scene]).orderShadows([scene]); light.orderMoving(prepare, [...vehicles.moving, ...people.moving]); await prepare.ready();

  /** Everything that stands still goes into the sun's shadow map once. Leaves have a simpler copy for that on a layer of their own, which only this camera sees; it looks away from the site. Should the map turn out to be empty (see `isEmpty`), it is drawn again and `onRepeat` is called. */
  let drawn = 0, tries = 3;
  function drawShadows(onRepeat = () => {}) {
    const away = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02), tiny = new THREE.WebGLRenderTarget(1, 1), before = renderer.getRenderTarget(); away.position.set(0, 4000, 0); away.lookAt(0, 8000, 0.1); away.layers.enableAll(); away.updateMatrixWorld();
    shades?.cast(); doing('shadows'); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(tiny); renderer.render(scene, away); renderer.setRenderTarget(before); tiny.dispose();
    const { map } = lights.sun.shadow, mine = ++drawn; if (map) isEmpty(renderer, map, { y: map.height / 2, blank: 255 }).then((lost) => { if (!lost || mine !== drawn || tries < 1) return; tries--; drawShadows(onRepeat); onRepeat(); });
  }
  vehicles.cars.update(camera); trees.update(0, camera); drawShadows();

  /** The furnished floor: fetched, built and got ready a little at a time while the visitor looks at the outside, or at once when somebody wants to look inside. Where the graphics card has to be spared (`calm`), only then, still a little at a time, and the view stands still meanwhile. */
  let rooms = null, loading = null, ui = null, resting = false; const calm = isCalm(), breathe = createBreath(5, perf.ignoreFrame);
  const outlook = createOutlook({ walls: [shell.group, glass.group, windows.mesh], rest: [forest.group, trees.group, plants.group, grass.group, lawn.group, vehicles.group, people.group, birds.mesh].filter(Boolean), still: [shell.group, glass.group, forest.group, grass.group, vehicles.cars.group], cut: ['building.corner', 'ground.corner', 'ground.far.corner'].map((name) => shell.parts[name]), moving: vehicles.traffic.group.children });
  /** Draws what a mirror shows, or (`round`) what one sees in all directions from the middle of a room; there trees may be photographs. */
  function outside(eye, draw, round = false) {
    if (round) trees.rest(); if (outlook.aim(eye, { all: true, round }) && !round) { trees.update(now, eye, share, true); forest.update(eye); } outlook.draw(draw);
  }
  async function makeRooms() {
    const { createRooms } = await roomsCode(), r = await createRooms({ renderer, scene, camera, post, lights, light, garden: [plants.group, grass.group, lawn.group, vehicles.group, people.group], outside, onEnter: outlook.at, breathe });
    scene.add(r.group); r.group.updateMatrixWorld(true); await breathe(); await outlook.survey(breathe);
    const cutting = [shell.group, glass.group, windows.mesh, r.group]; smoothCuts(renderer, [shell.group, r.group]); r.reflections.order(prepare); for (const part of cutting) { prepare.order([part], { cut: true }).orderShadows([part], { cut: true }); await breathe(); }
    await prepare.ready(); await prepare.warm([r.group], { cut: true, pictures: r.pictures, breathe }); await prepare.warm(cutting.slice(0, 3), { cut: true, breathe }); return (rooms = r);
  }
  function loadRooms(now = true) {
    if (now && !calm) breathe.hurry(); if (loading) return loading; if (calm) { resting = true; perf.setPaused(true); } const running = still || QUALITY.ahead ? () => {} : markStart(); // on phones the rooms may be too much for the memory
    return (loading = makeRooms().catch((err) => { loading = null; throw err; }).finally(() => { setTimeout(running, 6000); if (resting) { resting = false; perf.setPaused(false); perf.ignoreFrame(); } }));
  }
  const tour = createTour({ renderer, scene, camera, lights, post, light, shell, glass, windows, plants, people, traffic: vehicles.traffic, rig, map, loadRooms, fitSun, soften, drawShadows, onMap: (m) => outlook.learn(m.sight), onStatus: (...note) => { if (!lost) ui?.status(...note); } });

  vehicles.traffic.guest = people.guest = () => (tour.state.mode === 'walk' ? rig.eye.at : null); // cars and people heed a visitor on foot
  const clock = new THREE.Clock(); let now = 0;
  /** Moves the view on, in steps that do not go through walls. */
  function aim(dt) {
    do { const step = Math.min(dt, 0.1); rig.update(step); tour.update(step); dt -= step; } while (dt > 1e-4);
    const s = tour.state; return [s.mode, s.level, s.flat, Math.round(Math.log2(renderer.toneMappingExposure) * 20), rooms?.waiting].join(); // what is to be seen, besides the place of the camera
  }
  function draw(t = now, dt = 0, aimed = false) {
    renderer.info.reset(); if (!aimed) aim(dt); if (tour.state.mode === 'room') rooms.update(perf.holds === null);
    const seen = outlook.aim(camera), low = tour.state.mode === 'room' && tour.state.level === 0; // from a room: does a window show anything of what follows? On the ground floor people and cars may also throw shadows into it.
    if (seen) { trees.update(t, camera, share); forest.update(camera); plants.update(t, camera, post.picture.height * share); grass.update(t, camera, post.picture.height * share); lawn.update(t, camera, share, post.picture.height, still); }
    vehicles.traffic.update(dt); vehicles.update(camera, share); people.update(dt, camera, share, low); birds.update(t, camera); ui?.update(dt);
    if (seen || low) light.drawMoving([...vehicles.moving.filter((car) => low || outlook.near(car.parent.position, 6)), ...people.moving]); post.update(t); perf.look(); outlook.draw(() => post.render());
  }
  let due = 0, since = 0; // seconds since the last time it was our turn, and since the last picture: not every refresh of the screen gets one, and everything has to move at the same speed all the same
  function frame() {
    due = Math.min(due + clock.getDelta(), perf.holds === null ? 0.1 : 0.5); if (!perf.tick()) return; const dt = due; let aimed = false; due = 0; since = Math.min(since + dt, 0.5);
    perf.frame(() => { const step = perf.holds ? 0 : since; since = 0; now += step; draw(now, step, aimed); aimed = false; }, () => { aimed = true; return aim(dt); }, () => tour.state.mode === 'room' && rooms.photograph()); // step = 0: now and then the same moment is drawn more than once, to time it; and while the weakest devices show a resting view, people and leaves stand still
  }
  const app = { THREE, CONFIG, QUALITY, OUTSIDE, renderer, scene, camera, lights, light, shell, glass, windows, forest, trees, plants, grass, lawn, vehicles, people, map, birds, post, perf, rig, tour, outlook, draw, drawShadows, fit, fitSun, get rooms() { return rooms; }, get ui() { return ui; } };
  if (dock && !lost) { ui = createUi({ hero, stage, app, dock }); prepare.order([ui.rings.mesh]); leave = () => { tour.end(); ui.status(''); }; } // without the graphics card the page shows pictures: what is still under way here must not change it
  /** What nobody needs for the first look follows while the model is on screen: large pictures of the trees, all leaves of plants close by, people in full detail. (Where the graphics card has to be spared it comes before.) */
  async function finer() { for (const part of [forest, plants, people, vehicles.cars]) if (!lost) await part.finer(breathe, { renderer, prepare }).catch((err) => console.warn('A part for close views could not be loaded', err)); }
  if (still || calm) await finer();
  if (!still) app.slow = !(await perf.calibrate(() => draw(0, 0))); // the first pictures are drawn behind the loading screen
  onProgress(1); app.complete = Promise.resolve();
  if (!still && !lost) {
    onEmpty(() => { if (!lost && (perf.on || resting)) { perf.ignoreFrame(); draw(now, 0); } }); renderer.setAnimationLoop(steadily(frame)); const saving = navigator.connection?.saveData; let touched = false; stage.addEventListener('pointerdown', () => { touched = true; }, { once: true });
    if (!calm) app.complete = finer(); app.complete.then(() => {
      if (saving || lost) return; if (QUALITY.ahead) { setTimeout(() => { if (!lost) loadRooms(false).catch(() => {}); }, 1500); return; }
      const fetchAhead = () => setTimeout(() => { if (!loading) prefetchRooms(); }, 800); if (touched || calm) fetchAhead(); else stage.addEventListener('pointerdown', fetchAhead, { once: true }); // phones: only the files, and only for those who look around
    });
  }
  window.__gh = app; // for tests
  return app;
}
