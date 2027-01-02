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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const c = CONFIG.camera;
  const camera = new THREE.PerspectiveCamera(c.fov, 1, c.near, c.far);
  camera.layers.enable(1); // layer 1 = overlays (mist, selection ring)
  camera.layers.enable(2); // layer 2 = leaf-card plants (drawn normally, hidden from the ambient-occlusion pass)
  camera.position.fromArray(c.position);
  camera.lookAt(new THREE.Vector3().fromArray(c.target));

  const listeners = new Set(), old = new THREE.Vector2(), size = () => [container.clientWidth || innerWidth, container.clientHeight || innerHeight], tell = (w, h) => listeners.forEach((fn) => fn(w, h));
  let share = 1, waiting = 0, redraw = () => {}; // share: see setShare
  /** Gives the canvas as many pixels as it may have. Returns whether it has other dimensions now: then it is empty, and something has to be drawn at once, or the page flashes. */
  function fit() {
    const [w, h] = size(), ratio = share * Math.min(devicePixelRatio, QUALITY.pixelRatio, Math.sqrt(QUALITY.maxPixels / (w * h)));
    clearTimeout(waiting); waiting = 0; renderer.getSize(old); if (old.x === w && old.y === h && renderer.getPixelRatio() === ratio) return false;
    renderer.setDrawingBufferSize(w, h, ratio); tell(w, h); return true;
  }
  /**
   * While somebody drags the edge of the window, the stage has another size in every picture, and each time the graphics card would have to find room for
   * hundreds of megabytes anew, until there is none left and it gives the model up. So the canvas gets other dimensions once the size rests, or at once
   * when it is quite another one (full screen, a phone that is turned). Until then the browser stretches it, and the camera makes up for that: nothing looks squashed.
   */
  function resize() {
    const [w, h] = size(), change = () => { if (fit()) redraw(); }; frameCamera(camera, w, h); tell(w, h); clearTimeout(waiting); renderer.getSize(old);
    if (Math.max(w / old.x, old.x / w, h / old.y, old.y / h) > 1.25) change(); else waiting = setTimeout(change, 200);
  }
  const watch = new ResizeObserver(resize); try { watch.observe(container, { box: 'device-pixel-content-box' }); } catch { watch.observe(container); } // counted in dots of the screen, as far as the browser can: so it also tells when the window moves to a sharper or coarser screen
  frameCamera(camera, ...size()); fit();

  /** On slow devices the canvas gets fewer pixels than the screen has: this share of its width and height (see performance.js). Returns what `fit` does. */
  function setShare(v) { if (v === share) return false; share = v; return fit(); }

  return { renderer, scene, camera, setShare, onResize: (fn) => { listeners.add(fn); fn(container.clientWidth, container.clientHeight); }, onEmpty: (fn) => { redraw = fn; } };
}
