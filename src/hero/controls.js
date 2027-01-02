import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG, isNarrowView as isNarrow } from './config.js';
import { isWeak } from './tier.js';

const deg = THREE.MathUtils.degToRad;
// Camera ease: speed peaks a third of the way in, then a long soft tail — the move "settles" instead of stopping.
const settle = (t) => 1 - (1 - t) ** 3 * (1 + 3 * t);
// Intro ease: already moving when the loader fades (like a film cut), gliding to rest.
const glide = (t) => 1 - (1 - t) ** 2.2;
const reducedMotion = isWeak() || matchMedia('(prefers-reduced-motion: reduce)').matches; // on the weakest devices a flight would be three or four blurred pictures

/**
 * Camera rig around OrbitControls:
 *  - damping, polar limits, pan clamped to the site
 *  - zoom of its own: gliding, towards whatever is under the cursor or between two fingers, right up to it
 *  - the camera stays above the ground and climbs over walls, roofs and tiers that are in its way (obstacles.js)
 *  - settling arc moves between presets / hotspots, cinematic intro path (skippable), idle auto-rotate
 *  - wheel zoom only once the visitor engages with the 3D scene, so page scrolling isn't trapped
 */
export function createCameraRig(camera, dom, heightAt, obstacles) {
  const c = CONFIG.controls, { clamp, lerp, smoothstep } = THREE.MathUtils;
  const controls = new OrbitControls(camera, dom);
  Object.assign(controls, {
    enableDamping: true, dampingFactor: c.damping,
    minPolarAngle: deg(c.minPolar), maxPolarAngle: deg(c.maxPolar),
    minDistance: c.minDistance, maxDistance: c.maxDistance,
    rotateSpeed: c.rotateSpeed, panSpeed: c.panSpeed,
    screenSpacePanning: false, // pan across the ground plane, like a map
    autoRotateSpeed: c.autoRotateSpeed,
    enableZoom: false, // see zoomBy
  });
  controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
  dom.tabIndex = 0; // arrow keys pan when the canvas has focus (not while reading the page)
  dom.setAttribute('role', 'application'); // a custom widget with its own keys; also makes the label below valid ARIA
  dom.setAttribute('aria-label', 'Interactive 3D site model. Drag to rotate, right-drag to pan, arrow keys to move.');
  controls.listenToKeyEvents(dom);
  controls.keyPanSpeed = 14;

  const listeners = { change: new Set(), userstart: new Set() };
  const emit = (type, ...a) => listeners[type].forEach((fn) => fn(...a));
  /** 0 = the usual view from a distance, 1 = right in front of something. */
  const closeness = (r) => 1 - smoothstep(r, ...c.closeUp);

  // ---------- engagement: wheel zoom only after the user interacts with the scene ----------
  let engaged = false;
  const hint = document.createElement('div');
  hint.className = 'zoom-hint';
  hint.textContent = 'Click the model, then scroll to zoom';
  dom.parentElement.appendChild(hint);
  let hintTimer = 0;
  dom.addEventListener('pointerdown', () => { engaged = true; hint.classList.remove('is-visible'); });
  dom.parentElement.addEventListener('pointerleave', () => { engaged = false; });
  let ctrl = false; // held down; without it a wheel turn "with ctrl" is two fingers on a touchpad
  for (const type of ['keydown', 'keyup', 'blur']) addEventListener(type, (e) => { if (type === 'blur' || e.key === 'Control') ctrl = type === 'keydown'; }, { passive: true, capture: true });
  dom.addEventListener('wheel', (e) => {
    if (!(engaged || e.ctrlKey || e.metaKey)) {
      hint.classList.add('is-visible');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => hint.classList.remove('is-visible'), 1600);
      return;
    }
    e.preventDefault();
    const turn = e.deltaY * [1, 16, 100][e.deltaMode] * (e.ctrlKey && !ctrl ? 8 : 1); // pixels, lines or pages
    zoomBy(Math.exp(clamp(turn, -300, 300) * c.wheelZoom), e.clientX, e.clientY);
  }, { passive: false });
  dom.addEventListener('keydown', (e) => { const f = { '+': 0.8, '=': 0.8, '-': 1.25 }[e.key]; if (f && !e.ctrlKey && !e.metaKey) zoomBy(f); });

  // ---------- two fingers on a touch screen (OrbitControls only moves the view with them) ----------
  const fingers = new Map(); let span = 0;
  dom.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { fingers.set(e.pointerId, e); span = 0; } });
  dom.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e); if (fingers.size !== 2) return;
    const [p, q] = fingers.values(), now = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY);
    if (span > 0 && now > 0) zoomBy(span / now, (p.clientX + q.clientX) / 2, (p.clientY + q.clientY) / 2, 30);
    span = now;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) dom.addEventListener(type, (e) => { fingers.delete(e.pointerId); span = 0; });

  // ---------- zoom ----------
  let left = 0, pace = 10, lastZoom = 0; // what is left of the zoom (logarithm of the factor), and how quickly it is done (share per second)
  const fixed = new THREE.Vector3(), way = new THREE.Vector3(), seen = new THREE.Vector3();
  const onSite = ({ x, z }) => x > c.panBounds.minX && x < c.panBounds.maxX && z > c.panBounds.minZ && z < c.panBounds.maxZ;
  /**
   * Brings the camera to `factor` times its distance. What is under the point (x, y) of the page stays there (default: the
   * middle of the picture). From then on the view turns around what is seen in the middle.
   */
  function zoomBy(factor, x, y, speed = 10) {
    if (intro) return;
    const now = performance.now(), p = camera.position, t = controls.target, flying = !!tween;
    cancelTween(); lift = 0; controls.autoRotate = false; // the height gained above a roof is kept
    if (flying || now - lastZoom > 200) emit('userstart'); // once for a turn of the wheel, and whenever it breaks off a flight
    lastInput = lastZoom = now; pace = speed;
    if (factor < 1 && obstacles.hit(p, way.subVectors(t, p).normalize(), c.maxDistance, seen) && onSite(seen)) t.copy(p).addScaledVector(way, Math.max(c.minDistance, seen.distanceTo(p)));
    fixed.copy(t);
    if (x !== undefined) {
      const box = dom.getBoundingClientRect(); camera.updateMatrixWorld();
      way.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2, 0.5).unproject(camera).sub(p).normalize();
      if (factor < 1) { if (obstacles.hit(p, way, c.maxDistance * 1.5, seen) && onSite(seen) && seen.distanceTo(p) > 1) fixed.copy(seen); }
      else if (way.y < -0.05) { seen.copy(p).addScaledVector(way, (t.y - p.y) / way.y); if (onSite(seen) && seen.distanceTo(p) < p.distanceTo(t) * 2.5) fixed.copy(seen); }
    }
    const r = p.distanceTo(t); left = clamp(left + Math.log(factor), Math.log(controls.minDistance / r), Math.log(controls.maxDistance / r));
    if (reducedMotion) pace = 1e4; // at once
  }
  function stepZoom(dt) {
    if (!left) return;
    const step = Math.abs(left) < 2e-4 ? left : left * (1 - Math.exp(-dt * pace)); left -= step;
    const r = camera.position.distanceTo(controls.target), f = clamp(r * Math.exp(step), controls.minDistance, controls.maxDistance) / r;
    for (const v of [camera.position, controls.target]) v.sub(fixed).multiplyScalar(f).add(fixed);
  }

  // ---------- tweens ----------
  let tween = null;
  const sph0 = new THREE.Spherical(), sph1 = new THREE.Spherical(), tmp = new THREE.Vector3();
  /**
   * Fly to a new orbit centre + camera position along a spherical arc. The look-at point arrives
   * slightly before the camera, and long moves pull back a little mid-flight (crane-style arc).
   * `seconds` defaults to a duration that grows with how far the camera has to travel.
   */
  function flyTo({ target, position }, seconds) {
    if (intro) endIntro(); // a preset / hotspot chosen during the intro takes over from wherever the camera is
    lift = left = 0;
    const t0 = controls.target.clone(), t1 = new THREE.Vector3().fromArray(target);
    sph0.setFromVector3(tmp.copy(camera.position).sub(t0));
    sph1.setFromVector3(new THREE.Vector3().fromArray(position).sub(t1));
    // take the short way round
    let dTheta = sph1.theta - sph0.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const from = { r: sph0.radius, phi: sph0.phi, theta: sph0.theta };
    const to = { r: sph1.radius, phi: sph1.phi, theta: sph0.theta + dTheta };
    const travel = t0.distanceTo(t1);
    seconds ??= THREE.MathUtils.clamp(
      c.flySeconds + travel / 110 + Math.abs(dTheta) * 0.3 + Math.abs(Math.log(to.r / Math.max(from.r, 1))) * 0.35, c.flySeconds, 3);
    const rise = Math.min(travel * c.arcLift, Math.max(from.r, to.r) * 0.3);
    controls.autoRotate = false;
    lastInput = performance.now() + seconds * 1000;
    if (reducedMotion) seconds = 0.001;
    cancelTween();
    return new Promise((resolve) => {
      tween = { start: performance.now(), dur: seconds * 1000, t0, t1, from, to, rise, resolve };
    });
  }
  function stepTween(now) {
    if (!tween) return;
    const k = clamp((now - tween.start) / tween.dur, 0, 1), e = settle(k);
    controls.target.lerpVectors(tween.t0, tween.t1, settle(Math.min(1, k * c.targetLead)));
    const s = new THREE.Spherical(
      THREE.MathUtils.lerp(tween.from.r, tween.to.r, e) + tween.rise * Math.sin(Math.PI * e),
      THREE.MathUtils.lerp(tween.from.phi, tween.to.phi, e),
      THREE.MathUtils.lerp(tween.from.theta, tween.to.theta, e),
    );
    camera.position.setFromSpherical(s).add(controls.target);
    if (k >= 1) { const r = tween.resolve; tween = null; r(); }
  }
  const cancelTween = () => { if (tween) { const r = tween.resolve; tween = null; r(); } };

  // ---------- intro: camera flown along a spline over the forest into the aerial preset ----------
  let intro = null;
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'intro-skip';
  skipBtn.textContent = 'Skip intro';
  dom.parentElement.appendChild(skipBtn);
  /** Fast-forward the rest of the path (never a cut), so skipping still lands smoothly. */
  function skipIntro() {
    if (!intro) return;
    intro.rate = Math.max(intro.rate, ((1 - intro.k) * intro.dur) / (c.introSkipSeconds * 1000));
    skipBtn.classList.remove('is-visible');
  }
  const skipOnKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skipIntro(); };
  skipBtn.addEventListener('click', skipIntro);
  function endIntro() {
    const done = intro.resolve;
    intro = null;
    controls.enabled = true;
    skipBtn.classList.remove('is-visible');
    dom.removeEventListener('pointerdown', skipIntro);
    dom.removeEventListener('wheel', skipIntro);
    removeEventListener('keydown', skipOnKey);
    lastInput = performance.now();
    done();
  }
  function stepIntro(now) {
    const dt = clamp(now - intro.last, 0, 100); // a paused tab resumes the flight instead of jumping to the end; `update` may ask for a moment before it began
    intro.last += Math.max(0, now - intro.last);
    intro.k = Math.min(1, intro.k + (dt * intro.rate) / intro.dur);
    const e = glide(intro.k);
    intro.pos.getPointAt(e, camera.position);
    intro.look.getPoint(e, controls.target);
    if (e > 0.94) skipBtn.classList.remove('is-visible'); // only the slow final glide is left: nothing worth skipping
  }

  // ---------- idle auto-rotate ----------
  let lastInput = performance.now();
  controls.addEventListener('start', () => {
    cancelTween();
    controls.autoRotate = false;
    lastInput = performance.now();
    emit('userstart');
  });
  controls.addEventListener('end', () => { lastInput = performance.now(); });

  // ---------- per-frame constraints ----------
  const b = c.panBounds, sight = { end: new THREE.Vector3(), close: 0 };
  let lift = 0, before = performance.now(); // metres the camera is above the visitor's own orbit, because something is in the way
  /** The glide after a drag gets weaker with every step: 60 of them a second, also where there are fewer pictures, or the view would never come to rest on slow devices. */
  function update(now = performance.now()) { for (let t = Math.max(before + 1000 / 60, now - 500); t < now - 8; t += 1000 / 60) move(t); move(now); }
  function move(now) {
    const dt = clamp((now - before) / 1000, 0, 0.1), p = camera.position, t = controls.target; before = now;
    if (intro) {
      // The path runs outside the orbit limits (low and far out), so OrbitControls is bypassed until it lands.
      stepIntro(now);
      const ground = heightAt(p.x, p.z);
      if (p.y < ground + c.groundClearance) p.y = ground + c.groundClearance;
      camera.lookAt(t);
      if (intro.k >= 1) endIntro();
      emit('change');
      return;
    }
    p.y -= lift;
    stepTween(now); stepZoom(dt);
    let r = p.distanceTo(t), close = closeness(r);
    controls.maxPolarAngle = deg(lerp(c.maxPolar, c.maxPolarClose, close));
    if (!tween && !reducedMotion && !controls.autoRotate && r > c.idleDistance && now - lastInput > c.idleSeconds * 1000) controls.autoRotate = true; // whoever looks at something closely wants to stay there
    controls.update(dt); // dt: it turns by itself at the same speed on slow devices

    // keep the orbit centre on the site, between the ground (close up: at eye level) and the top of whatever stands there
    const cx = clamp(t.x, b.minX, b.maxX), cz = clamp(t.z, b.minZ, b.maxZ), land = heightAt(cx, cz), step = obstacles.wideAt(cx, cz) - land;
    const low = land + (step < 4 ? Math.max(0, step) : 0) * close + c.eyeLevel * close, high = Math.max(low, obstacles.topAt(cx, cz) + 1.5);
    way.set(cx - t.x, tween ? 0 : (clamp(t.y, low, high) - t.y) * (1 - Math.exp(-5 * dt)), cz - t.z);
    if (way.lengthSq() > 1e-8) { t.add(way); p.add(way); }

    // never dip below the hills (checks under the camera and slightly towards the target) nor into a building
    r = p.distanceTo(t); close = closeness(r);
    const clear = lerp(c.groundClearance, c.closeClearance, close), ground = Math.max(heightAt(p.x, p.z), heightAt((p.x * 3 + t.x) / 4, (p.z * 3 + t.z) / 4)) + clear;
    const need = Math.max(0, ground - p.y, obstacles.aboveAt(p.x, p.z) + c.closeClearance - p.y), least = Math.max(0, ground - 0.5 * clear - p.y, obstacles.topAt(p.x, p.z) + 0.5 - p.y);
    lift = Math.max(least, lift + (need - lift) * (1 - Math.exp(-dt * (need > lift ? 14 : 3)))); if (lift < 1e-3) lift = 0;
    if (lift) { p.y += lift; camera.lookAt(t); }

    const near = clamp(r * 0.02, c.nearest, CONFIG.camera.near); // things right in front of the camera show when it is close to something
    if (Math.abs(near / camera.near - 1) > 0.02) { camera.near = near; camera.updateProjectionMatrix(); }
    sight.close = close; sight.end.copy(p).addScaledVector(way.subVectors(t, p), 0.8);
    emit('change');
  }

  // ---------- public API ----------
  const presetFor = (name) => {
    const p = CONFIG.presets[name];
    return (isNarrow() && p?.mobile) || p;
  };
  const api = {
    controls,
    update,
    /** Does the view only turn slowly by itself? */
    get drifts() { return controls.autoRotate && !tween && !intro; },
    /** On the way to a view? */
    get flying() { return !!(tween || intro); },
    flyTo,
    /** Target and position of a preset on this screen. */
    preset: presetFor,
    goTo: (name, seconds) => flyTo(presetFor(name), seconds),
    /** Cinematic opener: fly the configured path and land exactly on the aerial preset. Any input skips it. */
    intro() {
      const end = presetFor('aerial');
      const path = (isNarrow() && CONFIG.intro.mobile) || CONFIG.intro;
      if (reducedMotion || !path.path?.length) {
        controls.target.fromArray(end.target);
        camera.position.fromArray(end.position);
        return Promise.resolve();
      }
      const v = (a) => new THREE.Vector3().fromArray(a);
      controls.enabled = false;
      controls.autoRotate = false;
      dom.addEventListener('pointerdown', skipIntro);
      dom.addEventListener('wheel', skipIntro, { passive: true });
      addEventListener('keydown', skipOnKey);
      skipBtn.classList.add('is-visible');
      return new Promise((resolve) => {
        intro = {
          pos: new THREE.CatmullRomCurve3([...path.path.map(v), v(end.position)], false, 'centripetal'),
          look: new THREE.LineCurve3(v(path.look), v(end.target)),
          dur: CONFIG.intro.seconds * 1000, k: 0, rate: 1, last: performance.now(), resolve,
        };
        stepIntro(intro.last);
        camera.lookAt(controls.target);
      });
    },
    skipIntro,
    /** Closer (factor < 1) or further away, towards the middle of the picture. */
    zoom: (factor) => zoomBy(factor, undefined, undefined, 5),
    /** For the trees, which make way when the camera is close to something: { end: up to where the view has to be free, close: 0-1 }. */
    sight,
    faceNorth() {
      const off = tmp.copy(camera.position).sub(controls.target);
      const s = new THREE.Spherical().setFromVector3(off); s.theta = 0;
      return flyTo({ target: controls.target.toArray(), position: new THREE.Vector3().setFromSpherical(s).add(controls.target).toArray() }, 1);
    },
    /** Look at a point from the side one is looking from now. */
    focus(point, distance = 70) {
      const dir = camera.position.clone().sub(controls.target).normalize();
      return flyTo({ target: point.toArray(), position: point.clone().addScaledVector(dir, distance).toArray() }, 1.4);
    },
    /** Compass heading in radians (0 = looking north). */
    heading: () => controls.getAzimuthalAngle(),
    on: (type, fn) => listeners[type].add(fn),
  };
  return api;
}
