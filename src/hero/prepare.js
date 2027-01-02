import * as THREE from 'three';
import { QUALITY } from './config.js';
import { doing } from './tier.js';

/**
 * Gets the model's shader programs ready before they are needed.
 *
 * Left alone, a program is translated for the graphics card when something is first drawn with it, and everything stands
 * still until that is done: on Windows up to half a second for each of the large ones, several seconds in all. Here they
 * are ordered as soon as the parts they belong to exist. The browser works on several at a time in the background, while
 * the rest of the model is still being downloaded; `ready` waits for the last one. But never on all of them at once: every
 * program that is being translated keeps a processor core busy and takes its share of memory, and with eighty of them together
 * the graphics driver of some computers gives up, and the browser takes the model away. So the others wait in a queue.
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
  const queue = [], atOnce = QUALITY.together ?? THREE.MathUtils.clamp((navigator.hardwareConcurrency || 4) / 2, 3, 8); let next = 0;
  const underWay = () => { const list = renderer.info.programs.filter((p) => !p.isReady()); if (list.length) doing(`building ${list.slice(0, 2).map((p) => p.name || p.type).join(', ')}${list.length > 2 ? ` + ${list.length - 2}` : ''}`); return list.length; };
  /** Goes on as soon as there is room. (Pages in the background may only look once a second: they order more at a time.) */
  function work() {
    next = 0;
    while (queue.length && underWay() < atOnce * (document.hidden ? 4 : 1)) try { queue.shift()(); } catch (err) { console.warn('A shader program could not be prepared', err); } // it is tried once more when it is needed; the others must not wait for it
    if (queue.length) next = setTimeout(work, 8);
  }
  /** `clear`: without haze. */
  function compile(list, target, within, cut, clear = false) {
    const groups = new Map(); for (const o of list) { const key = materials(o).map((m) => m?.uuid).join(); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); } // those that look the same share a program, as a rule
    for (const group of groups.values()) queue.push(() => {
      const before = renderer.getRenderTarget(), local = renderer.localClippingEnabled, shadows = renderer.shadowMap.needsUpdate, { fog } = scene;
      renderer.shadowMap.needsUpdate = false; planes(cut); renderer.localClippingEnabled = cut; renderer.setRenderTarget(target); if (clear) scene.fog = null;
      try { renderer.compile({ traverse: (fn) => group.forEach(fn), traverseVisible() {} }, camera, within); } finally { renderer.setRenderTarget(before); renderer.localClippingEnabled = local; renderer.shadowMap.needsUpdate = shadows; scene.fog = fog; }
    });
    if (!next) work();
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
    renderer.shadowMap.needsUpdate = false; doing(`first drawing of ${materials(o)[0]?.name || o.name || o.type}`); // a shadow map drawn now would show this one thing only
    for (let p = o; p && p !== scene; p = p.parent) { chain.push([p, p.visible]); p.visible = true; } o.frustumCulled = false; o.layers.enable(LAYER); if (count === 0) o.count = 1;
    scene.matrixWorldAutoUpdate = false; renderer.localClippingEnabled = cut; renderer.setRenderTarget(small);
    try { renderer.render(scene, view); } finally { renderer.setRenderTarget(before); renderer.localClippingEnabled = local; renderer.shadowMap.needsUpdate = needsUpdate; scene.matrixWorldAutoUpdate = auto; if (count === 0) o.count = 0; o.layers.mask = mask; o.frustumCulled = frustumCulled; for (const [p, v] of chain) p.visible = v; }
  }

  const calm = async (breathe) => { if (breathe.hurried) return; await settled(renderer); breathe.rested(); };

  /** Hands a picture over to the graphics card, a large one in strips. */
  async function hand(t, breathe) {
    const { image, source } = t, { width, height } = image, rows = Math.ceil(7e5 / width), gl = renderer.getContext(), { state } = renderer; doing(`picture ${width} × ${height}`);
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
      const list = parts(objects).filter((o) => o.castShadow).map((o) => { const m = materials(o)[0]; if (o.customDepthMaterial) o.customDepthMaterial.side = lit(m); return as(o, o.customDepthMaterial ?? depth(m, cut)); });
      if (cut) { compile(list.filter(cutting), tiny, scene, true, true); compile(list.filter((o) => !cutting(o)), tiny, scene, false, true); } else compile(list, tiny, scene, false, true); // shadow maps know no haze
      return api;
    },
    orderPasses() { for (const [pass, target] of post.passes) compile([pass.mesh], target, pass.mesh, false); return api; },
    /** Resolves when all programs that were ordered are there. */
    ready: () => new Promise((done) => { const look = () => (!underWay() && !queue.length ? done() : setTimeout(look, 8)); look(); }),
    /** Puts pictures and parts into the graphics card's memory, a few at a time (see `createBreath`). Their programs should be ready. When somebody is waiting it stops: the first real picture does the rest. */
    async warm(objects, { cut = false, pictures = [], breathe }) {
      for (const t of pictures) { if (breathe.hurried) return; if (t?.isTexture && t.image) await hand(t, breathe); await breathe(); }
      const seen = new Set(); for (const o of parts(objects)) { if (breathe.hurried) return; const fresh = materials(o).some((m) => !seen.has(m)); once(o, cut); if (fresh) { materials(o).forEach((m) => seen.add(m)); await calm(breathe); } else await breathe(); }
    },
    as,
  };
  return api;
}

/** Resolves when the graphics card has done what it was asked so far. (Any question to it before that would hold up the page.) */
const settled = (renderer) => new Promise((done) => {
  const gl = renderer.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  const look = () => { if (gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(sync); done(); } else setTimeout(look, 8); }; setTimeout(look, 0);
});

/**
 * Did something that was just drawn aside, into a picture of its own, get lost? Once in about a hundred starts of the test browser it did, right after
 * loading and without any error: the sun shone through the walls of a room and its lamps mirrored nothing, until the next room. So one row of such a
 * picture is fetched back, as soon as the graphics card has time; true = there is nothing but `blank` in it, and whoever asks can draw it again.
 */
export async function isEmpty(renderer, target, { x = 0, y = 0, width = target.width - x, blank = 0 }) {
  const gl = renderer.getContext(), bytes = target.texture.type === THREE.UnsignedByteType, dots = new (bytes ? Uint8Array : Float32Array)(width * 4).fill(blank ? 0 : 1), buffer = gl.createBuffer(), before = renderer.getRenderTarget();
  renderer.setRenderTarget(target); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, dots, gl.STREAM_READ);
  gl.readPixels(x, y, width, 1, gl.RGBA, bytes ? gl.UNSIGNED_BYTE : gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); renderer.setRenderTarget(before);
  await settled(renderer); if (gl.isContextLost()) return false;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, dots); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(buffer);
  return dots.every((v, i) => i % 4 === 3 || v === blank);
}

/**
 * Where something is cut open, every pixel is either in or out, so the edges of the cut are stairs. In these groups the
 * graphics card's smoothing of edges is made to work there too, as long as something can be cut (otherwise it would only cost time).
 */
export function smoothCuts(renderer, groups) {
  const chunk = THREE.ShaderChunk, width = 'fwidth( distanceToPlane ) / 2.0', safe = `max( ${width}, 1e-5 )`; // three.js divides by this width, which is nothing for ceilings and floors: they are parallel to the cut
  if (!chunk.clipping_planes_fragment.includes(safe)) chunk.clipping_planes_fragment = chunk.clipping_planes_fragment.replaceAll(width, safe);
  for (const group of groups) group.traverse((o) => { for (const m of [].concat(o.material ?? [])) if (m.isMeshStandardMaterial && m.clippingPlanes?.length && !m.transparent) Object.defineProperty(m, 'alphaToCoverage', { configurable: true, get: () => renderer.localClippingEnabled, set() {} }); });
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
