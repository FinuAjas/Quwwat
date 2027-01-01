import * as THREE from 'three';
import { CONFIG } from './config.js';
import { frameCamera } from './scene.js';

/**
 * Renders still images of the 3D scene from the camera presets (desktop framing): the small pictures of the views
 * (see saveThumbs) and, with `large`, extra "Site Images".
 *
 * Safe to call while the scene is live: the camera is moved, rendered and put back in one synchronous
 * step (before this function first yields), so the animation loop and the orbit controls never see the
 * borrowed camera. The caller should render its own frame straight after the call, so the canvas does not
 * show the last still for a frame; only the image encoding is asynchronous.
 * Returns a promise of { [presetName]: { thumb: objectURL, large: objectURL or null } }.
 */
export async function capturePresets(renderer, scene, camera, names, { thumb = [336, 216], large = null, render = () => renderer.render(scene, camera), prepare = () => {} } = {}) {
  const canvas = renderer.domElement;
  if (!canvas.width || !canvas.height) return {}; // page loaded while hidden / zero-sized: skip, thumbnails are optional
  const saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), view: camera.view && { ...camera.view }, aspect: camera.aspect, fov: camera.fov };
  const target = new THREE.Vector3();
  const stills = [];

  const crop = (w, h) => {
    // largest centred crop of the canvas with the requested aspect, copied into a w×h canvas
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const sw = canvas.width, sh = canvas.height, a = w / h;
    let cw = sw, ch = sw / a; if (ch > sh) { ch = sh; cw = sh * a; }
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
    return c;
  };

  camera.clearViewOffset();
  camera.fov = CONFIG.camera.fov;
  camera.updateProjectionMatrix();
  for (const name of names) {
    const p = CONFIG.presets[name] ?? CONFIG.closeups?.[name]; // the gallery's close-ups are framed the same way
    if (!p) continue;
    camera.position.fromArray(p.position);
    camera.lookAt(target.fromArray(p.target));
    camera.updateMatrixWorld();
    prepare(camera); // levels of detail for this position
    render(); // the copies below must be taken in the same task, before the drawing buffer is cleared
    stills.push({ name, thumb: crop(...thumb), large: large && crop(...large) });
  }
  camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat);
  camera.aspect = saved.aspect; camera.fov = saved.fov;
  if (saved.view?.enabled) camera.setViewOffset(saved.view.fullWidth, saved.view.fullHeight, saved.view.offsetX, saved.view.offsetY, saved.view.width, saved.view.height);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // ---- from here on the scene is untouched: encode the copies ----
  const encode = (c) => new Promise((res) => c.toBlob((blob) => res(blob ? URL.createObjectURL(blob) : null), 'image/webp', 0.86));
  const out = {};
  for (const s of stills) {
    const [t, l] = await Promise.all([encode(s.thumb), s.large && encode(s.large)]);
    if (t) out[s.name] = { thumb: t, large: l };
  }
  return out;
}

/**
 * Developer tool (page opened with ?poster or ?poster=thumbs): writes the small pictures of the views, which hero.css shows,
 * into public/assets/images/mountain-courtyard/ (needs serve.py). Returns [{ file, kb, ok }].
 */
export async function saveThumbs(names, capture) {
  const stills = await capture(names), out = [];
  for (const [name, { thumb }] of Object.entries(stills)) {
    const file = `mountain-courtyard/thumb-${name}.webp`, blob = await (await fetch(thumb)).blob();
    const res = await fetch(`/api/save-image?name=${file}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/webp' } });
    out.push({ file, kb: Math.round(blob.size / 1024), ok: res.ok });
  }
  return out;
}

// Poster stills shown before the 3D loads (and instead of it without WebGL / with data saver on).
// Desktop frame = the aerial preset as the page opens; mobile = the portrait aerial preset, with as many pixels as phones have.
const POSTERS = [
  { file: 'hero-poster.webp', size: [1920, 1200], quality: 0.45, preset: (p) => p },
  { file: 'hero-poster-mobile.webp', size: [1170, 2080], quality: 0.36, preset: (p) => p.mobile ?? p },
];

/**
 * Developer tool (page opened with ?poster): renders each poster at its fixed size through the full
 * post-processing chain and posts it to serve.py, which writes it into public/assets/images/.
 * Run it before the animation loop starts. Returns [{ file, kb, ok }].
 */
export async function savePosters(renderer, camera, post, prepare = () => {}) {
  const canvas = renderer.domElement;
  const saved = { size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio(), pos: camera.position.clone(), quat: camera.quaternion.clone() };
  const setFrame = (w, h) => { renderer.setSize(w, h, false); post.setSize(); frameCamera(camera, w, h); };
  const target = new THREE.Vector3(), out = [];
  renderer.setPixelRatio(1);
  try {
    for (const { file, size: [w, h], quality, preset } of POSTERS) {
      const p = preset(CONFIG.presets.aerial);
      setFrame(w, h);
      camera.position.fromArray(p.position);
      camera.lookAt(target.fromArray(p.target));
      camera.updateMatrixWorld();
      prepare(camera);
      post.update(0);
      post.render(); // the copy below must run in the same task, before the drawing buffer is cleared
      const copy = document.createElement('canvas'); copy.width = w; copy.height = h;
      copy.getContext('2d').drawImage(canvas, 0, 0);
      const blob = await new Promise((res) => copy.toBlob(res, 'image/webp', quality));
      const res = await fetch(`/api/save-image?name=${file}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/webp' } });
      out.push({ file, kb: Math.round(blob.size / 1024), ok: res.ok });
    }
  } finally {
    renderer.setPixelRatio(saved.ratio);
    setFrame(saved.size.x, saved.size.y);
    camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat);
    camera.updateMatrixWorld();
  }
  return out;
}
