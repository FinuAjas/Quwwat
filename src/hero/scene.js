import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';

/** Fit the camera's projection to a w × h frame (also used to render the poster stills at fixed sizes). */
export function frameCamera(camera, w, h) {
  const c = CONFIG.camera;
  camera.aspect = w / h;
  // Portrait screens: widen the vertical FOV so the site still fits horizontally (hFOV >= 38°).
  const minH = THREE.MathUtils.degToRad(38);
  const needV = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(minH / 2) / camera.aspect));
  camera.fov = THREE.MathUtils.clamp(needV, c.fov, 62);
  // Shift the projection so the model sits right of centre, leaving room for the hero copy.
  const shift = w > 760 ? c.viewShift : 0;
  if (shift) camera.setViewOffset(w, h, -w * shift, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

/** Creates renderer, scene and camera inside `container` and keeps them sized to it. */
export function createScene(container) {
  // the scene is drawn into a picture with smooth edges first (post.js): the canvas only shows it and needs neither those nor a depth
  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the film curve is part of the last pass (post.js), which also reads the exposure from here
  renderer.toneMappingExposure = CONFIG.exposure;
  renderer.shadowMap.enabled = QUALITY.shadows;
  renderer.shadowMap.type = THREE.BasicShadowMap; // shade.js looks things up in its own way
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const c = CONFIG.camera;
  const camera = new THREE.PerspectiveCamera(c.fov, 1, c.near, c.far);
  camera.layers.enable(1); // layer 1 = overlays (mist, selection ring)
  camera.layers.enable(2); // layer 2 = leaf-card plants (drawn normally, hidden from the ambient-occlusion pass)
  camera.position.fromArray(c.position);
  camera.lookAt(new THREE.Vector3().fromArray(c.target));

  const listeners = new Set(); let share = 1; // see setShare
  function resize() {
    const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
    renderer.setPixelRatio(share * Math.min(devicePixelRatio, QUALITY.pixelRatio, Math.sqrt(QUALITY.maxPixels / (w * h)))); // devicePixelRatio changes when the window moves to another screen or is zoomed
    renderer.setSize(w, h, false);
    frameCamera(camera, w, h);
    listeners.forEach((fn) => fn(w, h));
  }
  new ResizeObserver(resize).observe(container);
  resize();

  /** On slow devices the canvas gets fewer pixels than the screen has: this share of its width and height (see performance.js). */
  function setShare(v) { if (v === share) return; share = v; resize(); }

  return { renderer, scene, camera, setShare, onResize: (fn) => { listeners.add(fn); fn(container.clientWidth, container.clientHeight); } };
}
