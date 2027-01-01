import * as THREE from 'three';
import { QUALITY } from './config.js';

/**
 * Gets the model's shader programs ready before they are needed.
 *
 * Left alone, a program is translated for the graphics card when something is first drawn with it, and everything stands
 * still until that is done: on Windows up to half a second for each of the large ones, several seconds in all. Here they
 * are ordered as soon as the parts they belong to exist. The browser works on several at a time in the background, while
 * the rest of the model is still being downloaded; `ready` waits for the last one.
 *
 * three.js builds a different program for the same material depending on where it draws to, on the lights, and on whether
 * something is cut open. So all of that has to be as it will be later: `order` for what is drawn into the picture
 * (`cut`: the ones that are used while the building is cut open), `orderShadows` for the sun's shadow map, `orderPasses`
 * for the steps after the scene (post.js).
 */
export function createPreparation({ renderer, scene, camera, post }) {
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6), tiny = new THREE.WebGLRenderTarget(1, 1), stage = new THREE.Scene(), eye = new THREE.Camera(), kept = new Map();
  if (!new URLSearchParams(location.search).has('debug')) renderer.debug.checkShaderErrors = false; // asking for errors means waiting
  const probe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)), new THREE.ShaderMaterial({
    name: 'Probe', clipping: true, clippingPlanes: [plane], depthTest: false, depthWrite: false,
    vertexShader: '#include <clipping_planes_pars_vertex>\nvoid main() { vec4 mvPosition = vec4(0.0);\n#include <clipping_planes_vertex>\ngl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    fragmentShader: '#include <clipping_planes_pars_fragment>\nvoid main() {\n#include <clipping_planes_fragment>\ngl_FragColor = vec4(1.0); }',
  })); probe.frustumCulled = false;

  const materials = (o) => (Array.isArray(o.material) ? o.material : [o.material]), cutting = (o) => materials(o).some((m) => m?.clippingPlanes?.length > 0);
  /** All parts of a group, shown or not, that are drawn. */
  const parts = (...roots) => { const list = []; for (const root of roots.flat()) root?.traverse((o) => { if (o.isMesh || o.isPoints || o.isSprite || o.isLine) list.push(o); }); return list; };

  /** three.js uses the number of cutting planes of whatever it drew last: draw something with as many as there will be. */
  function planes(cut) {
    const local = renderer.localClippingEnabled; renderer.localClippingEnabled = cut; if (cut) stage.add(probe); else stage.remove(probe);
    renderer.setRenderTarget(tiny); renderer.render(stage, eye); renderer.localClippingEnabled = local;
  }
  function compile(list, target, within, cut) {
    if (!list.length) return; const before = renderer.getRenderTarget(), local = renderer.localClippingEnabled, shadows = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false; planes(cut); renderer.localClippingEnabled = cut; renderer.setRenderTarget(target);
    try { renderer.compile({ traverse: (fn) => list.forEach(fn), traverseVisible() {} }, camera, within); } finally { renderer.setRenderTarget(before); renderer.localClippingEnabled = local; renderer.shadowMap.needsUpdate = shadows; }
  }
  /** What stands for `o` when it is drawn with another material. */
  const as = (o, material) => Object.create(o, { material: { value: material } });

  /** The material with which three.js draws something into a shadow map (WebGLShadowMap), one for each kind that exists; `lit` = the sides it draws. */
  const lit = (m) => m.shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side];
  function depth(m, cut) {
    const planes_ = cut && m.clipShadows && m.clippingPlanes?.length ? m.clippingPlanes : null, side = lit(m), key = [side, !!planes_, m.map?.channel ?? '-'].join();
    if (!kept.has(key)) kept.set(key, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side, map: m.map ?? null, clippingPlanes: planes_, clipShadows: !!planes_ })); return kept.get(key);
  }

  // ---- drawing things once, where nobody sees it ----
  const LAYER = 30, view = new THREE.PerspectiveCamera(), small = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: QUALITY.msaa, resolveDepthBuffer: false }); view.layers.set(LAYER); scene.traverse((o) => { if (o.isLight) o.layers.enable(LAYER); });
  function once(o, cut) {
    const chain = [], { frustumCulled, count } = o, { mask } = o.layers, auto = scene.matrixWorldAutoUpdate, before = renderer.getRenderTarget(), local = renderer.localClippingEnabled, { needsUpdate } = renderer.shadowMap;
    renderer.shadowMap.needsUpdate = false; // a shadow map drawn now would show this one thing only
    for (let p = o; p && p !== scene; p = p.parent) { chain.push([p, p.visible]); p.visible = true; } o.frustumCulled = false; o.layers.enable(LAYER); if (count === 0) o.count = 1;
    scene.matrixWorldAutoUpdate = false; renderer.localClippingEnabled = cut; renderer.setRenderTarget(small);
    try { renderer.render(scene, view); } finally { renderer.setRenderTarget(before); renderer.localClippingEnabled = local; renderer.shadowMap.needsUpdate = needsUpdate; scene.matrixWorldAutoUpdate = auto; if (count === 0) o.count = 0; o.layers.mask = mask; o.frustumCulled = frustumCulled; for (const [p, v] of chain) p.visible = v; }
  }

  /** Resolves when the graphics card has done what it was asked so far. (Any question to it before that would hold up the page.) */
  const settled = () => new Promise((done) => {
    const gl = renderer.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    const look = () => { if (gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(sync); done(); } else setTimeout(look, 8); }; setTimeout(look, 0);
  });

  const calm = async (breathe) => { if (breathe.hurried) return; await settled(); breathe.rested(); };

  /** Hands a picture over to the graphics card, a large one in strips. */
  async function hand(t, breathe) {
    const { image, source } = t, { width, height } = image, rows = Math.ceil(7e5 / width), gl = renderer.getContext(), { state } = renderer;
    if (!('ImageBitmap' in globalThis && image instanceof ImageBitmap) || rows >= height) { renderer.initTexture(t); return; }
    source.dataReady = false; renderer.initTexture(t); source.dataReady = true; // room for it, still empty
    for (let y = 0; y < height; y += rows) {
      const n = Math.min(rows, height - y); state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(t).__webglTexture); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, t.format === THREE.RedFormat ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, image); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      if (y + n === height && t.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D); state.unbindTexture(); await calm(breathe);
    }
  }

  const api = {
    /** `objects`: groups or meshes. `within`: the scene they are drawn in, if it is not the main one. */
    order(objects, { cut = false, target = post.picture, within = scene } = {}) { const list = parts(objects); if (cut) { compile(list.filter(cutting), target, within, true); compile(list.filter((o) => !cutting(o)), target, within, false); } else compile(list, target, within, false); return api; },
    orderShadows(objects, { cut = false } = {}) {
      const { fog } = scene; scene.fog = null; // shadow maps know no haze
      try {
        const list = parts(objects).filter((o) => o.castShadow).map((o) => { const m = materials(o)[0]; if (o.customDepthMaterial) o.customDepthMaterial.side = lit(m); return as(o, o.customDepthMaterial ?? depth(m, cut)); });
        if (cut) { compile(list.filter(cutting), tiny, scene, true); compile(list.filter((o) => !cutting(o)), tiny, scene, false); } else compile(list, tiny, scene, false);
      } finally { scene.fog = fog; }
      return api;
    },
    orderPasses() { for (const [pass, target] of post.passes) compile([pass.mesh], target, pass.mesh, false); return api; },
    /** Resolves when all programs that were ordered are there. */
    ready: () => new Promise((done) => { const look = () => (renderer.info.programs.every((p) => p.isReady()) ? done() : setTimeout(look, 8)); look(); }),
    /** Puts pictures and parts into the graphics card's memory, a few at a time (see `createBreath`). Their programs should be ready. When somebody is waiting it stops: the first real picture does the rest. */
    async warm(objects, { cut = false, pictures = [], breathe }) {
      for (const t of pictures) { if (breathe.hurried) return; if (t?.isTexture && t.image) await hand(t, breathe); await breathe(); }
      const seen = new Set(); for (const o of parts(objects)) { if (breathe.hurried) return; const fresh = materials(o).some((m) => !seen.has(m)); once(o, cut); if (fresh) { materials(o).forEach((m) => seen.add(m)); await calm(breathe); } else await breathe(); }
    },
    as,
  };
  return api;
}

/**
 * Long work in small portions, so that the view keeps moving: `await breathe()` goes on at once while this portion has
 * time left, otherwise after the next picture (`onPause` is called then). After `breathe.hurry()` somebody is waiting for
 * the result: no more pauses.
 */
export function createBreath(ms = 5, onPause = () => {}) {
  let from = performance.now(), waiting = null;
  const go = () => { from = performance.now(); const w = waiting; waiting = null; w?.(); };
  const breathe = () => (breathe.hurried || performance.now() - from < ms ? undefined : new Promise((done) => { waiting = done; onPause(); requestAnimationFrame(() => setTimeout(() => { if (waiting === done) go(); })); }));
  breathe.hurried = false; breathe.hurry = () => { breathe.hurried = true; go(); }; breathe.rested = () => { from = performance.now(); onPause(); }; // rested: there was a pause already
  return breathe;
}
