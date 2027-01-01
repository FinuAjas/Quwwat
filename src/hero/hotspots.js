import * as THREE from 'three';
import { CONFIG, isNarrowView } from './config.js';

const HOVER = new THREE.Color(0xffd9a8);
const GLOW = { selected: 0.034, hovered: 0.020 }; // in the scene's brightness units (full sunlight = 3.6)
const DRAG_PX = 6, CLICK_MS = 500;
const LIT = 5000, FADE = 800; // milliseconds a chosen place stays lit up, the flight there included, and how long its light takes to go out

/**
 * Clickable zones (Main Building, Swimming Pool, Amphitheatre, Recreation Zone, …).
 * Any loaded node with `userData.hotspotId` becomes a hotspot. Hover highlights it,
 * a click flies there, lights it up for a few seconds and dispatches `hotspot:select` on `hero`
 * (detail: { id }); when the light goes out, or at a click on empty ground, `hotspot:clear` follows.
 * Meshes in a file that arrives later can belong to a hotspot too: `userData.hotspotZone = <its id>` (the people at
 * the play area and the amphitheatre). `addParts(root)` registers them; hovering or clicking one acts on that hotspot.
 */
export function createHotspots({ camera, dom, hero, site, rig, heightAt, treeTopAt }) {
  const raycaster = new THREE.Raycaster(), sight = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const anchors = new Map(site.anchors.map((a) => [a.userData.hotspotId, a]));

  // ---------- registry ----------
  const spots = site.clickable.map((object) => {
    const id = object.userData.hotspotId;
    const meshes = [];
    const own = new Map(); // shared material -> private clone, so highlighting one zone doesn't light up others
    const extra = []; // materials that light up although they belong to meshes elsewhere (the parked cars)
    object.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.highlight) { extra.push(...o.userData.highlight); o.userData.hotspotRoot = object; meshes.push(o); return; }
      if (!own.has(o.material)) {
        let m = o.material;
        if (m.emissive) {
          m = o.material.clone();
          // clone() drops shader patches (weathering, foliage wind): carry them over
          m.onBeforeCompile = o.material.onBeforeCompile;
          m.customProgramCacheKey = o.material.customProgramCacheKey;
        }
        own.set(o.material, m);
      }
      o.material = own.get(o.material);
      o.userData.hotspotRoot = object;
      meshes.push(o);
    });
    const box = new THREE.Box3().setFromObject(object);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const anchor = anchors.get(id);
    return {
      id, title: object.userData.title ?? id, object, meshes, box, sphere,
      materials: [...new Set([...own.values(), ...extra])].filter((m) => m.emissive || m.zone),
      anchor: anchor ? anchor.getWorldPosition(new THREE.Vector3()) : sphere.center.clone(),
    };
  });
  const byRoot = new Map(spots.map((s) => [s.object, s]));
  const byId = new Map(spots.map((s) => [s.id, s]));
  const pickables = spots.map((s) => s.object);
  const occluders = [site.terrain].filter(Boolean);
  const parts = []; // { mesh, spot, box }: see addParts()

  // ---------- ground ring marker ----------
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2b8).multiplyScalar(0.16), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 96).rotateX(-Math.PI / 2), ringMat);
  ring.name = 'HotspotRing';
  ring.renderOrder = 5;
  ring.layers.set(1); // overlay layer: skipped by the ambient-occlusion pass
  ring.visible = false;
  site.root.parent.add(ring);
  function placeRing(spot) {
    if (!spot) { ring.visible = false; return; }
    const c = spot.box.getCenter(new THREE.Vector3());
    const r = Math.max(7, Math.hypot(spot.box.max.x - spot.box.min.x, spot.box.max.z - spot.box.min.z) * 0.38);
    ring.position.set(c.x, heightAt(c.x, c.z) + 0.6, c.z);
    ring.userData.radius = r;
    ring.visible = true;
  }

  // ---------- state ----------
  let hovered = null, selected = null, until = 0, pointerDirty = false, pointerInside = false;
  let apart = 1, fade = 1; // 1 = from afar, 0 = right in front of something, where the light and the ring would only be in the way; 1 = the chosen place is lit up, 0 = its time is over
  function setHighlight(spot, amount) {
    if (!spot) return;
    for (const m of spot.materials) { if (m.setHighlight) m.setHighlight(amount / GLOW.selected); else { m.emissive.copy(HOVER); m.emissiveIntensity = amount; } }
  }
  /** Light of a place, or strength of its ring: `chosen` or `under` the mouse. */
  const level = (spot, chosen, under) => { const base = spot === hovered ? under : 0; return (spot === selected ? base + (chosen - base) * fade : base) * apart; };
  function refreshHighlights() {
    for (const s of spots) setHighlight(s, level(s, GLOW.selected, GLOW.hovered));
    placeRing(selected ?? hovered);
  }

  function pick(withOcclusion) {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(withOcclusion ? [...pickables, ...occluders] : pickables, true);
    let found = null, distance = Infinity;
    for (const h of hits) {
      const root = h.object.userData.hotspotRoot;
      if (!root && !occluders.includes(h.object)) continue;
      found = root ? byRoot.get(root) : null; // terrain in front of anything clickable: nothing
      distance = h.distance;
      break;
    }
    // Parts from later files (the people) are dense meshes, about 1 ms a ray: test them only where they could change
    // the answer, i.e. not when the ray already lands on their own zone.
    for (const p of parts) {
      if (p.spot === found || !raycaster.ray.intersectsBox(p.box)) continue;
      const hit = raycaster.intersectObject(p.mesh, false)[0];
      if (hit && hit.distance < distance) { found = p.spot; distance = hit.distance; }
    }
    return found;
  }
  function setPointer(e) {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  // ---------- input ----------
  let down = null;
  dom.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    setPointer(e); pointerDirty = true; pointerInside = true;
  });
  dom.addEventListener('pointerleave', () => { pointerInside = false; pointerDirty = true; });
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  dom.addEventListener('pointerup', (e) => {
    if (!down || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > DRAG_PX || dt > CLICK_MS) return; // that was an orbit/pan drag, not a click
    setPointer(e);
    const spot = pick(true);
    spot ? select(spot.id) : clear();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') clear(); });

  /** Direction to look at a place from: the one from now, or as much higher up as buildings, the hill and trees require. Places with a front (CONFIG.fronts) are seen from there. */
  function clearView(spot, focus, distance) {
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(rig.controls.target)), now = s.phi, front = CONFIG.fronts?.[spot.id];
    if (front) { const [faces, side] = [front.faces, front.side].map(THREE.MathUtils.degToRad), off = Math.atan2(Math.sin(s.theta - faces), Math.cos(s.theta - faces)); if (Math.abs(off) > side) s.theta = faces + Math.sign(off) * side; }
    const inTheWay = [...pickables.filter((o) => o !== spot.object), ...occluders], step = THREE.MathUtils.degToRad(6), highest = THREE.MathUtils.degToRad(30);
    const from = (phi) => new THREE.Vector3().setFromSphericalCoords(1, phi, s.theta);
    // the middle of the place and eight points around it
    const middle = spot.box.getCenter(new THREE.Vector3()), half = spot.box.getSize(new THREE.Vector3()).multiplyScalar(0.3), p = new THREE.Vector3(), q = new THREE.Vector3();
    const points = Array.from({ length: 9 }, (_, i) => {
      const a = (i * Math.PI) / 4, k = i < 8 ? 1 : 0, x = middle.x + Math.cos(a) * half.x * k, z = middle.z + Math.sin(a) * half.z * k;
      return new THREE.Vector3(x, Math.max(middle.y, heightAt(x, z) + 1), z);
    });
    const amongTrees = (phi) => { // how many of these points trees hide (one right at the camera dissolves, see forest.js)
      q.copy(focus).addScaledVector(from(phi), distance);
      return points.filter((a) => {
        const far = a.distanceTo(q) - 14;
        for (let d = 3; d < far; d += 2) if (p.copy(q).sub(a).setLength(d).add(a).y < treeTopAt(p.x, p.z)) return true;
        return false;
      }).length;
    };
    const behindWalls = (phi) => { // looks from the place towards the camera, so that a camera inside a building counts as well
      const dir = from(phi);
      sight.set(focus.clone().addScaledVector(dir, 4), dir);
      sight.far = distance - 4;
      return sight.intersectObjects(inTheWay, true).length > 0;
    };
    let best = now, fewest = Infinity;
    for (let phi = now; phi > highest - step; phi -= step) {
      const at = phi === now ? now : Math.max(highest, phi), n = amongTrees(at);
      if (n >= fewest || behindWalls(at)) continue;
      best = at; fewest = n;
      if (n < 4) break; // most of it is in sight
    }
    return from(best === now ? now : Math.max(highest, best - step)); // a little more, so that it does not just peep over a roof
  }

  // ---------- API ----------
  function select(id, { fly = true } = {}) {
    const spot = byId.get(id);
    if (!spot) return;
    selected = spot; until = performance.now() + LIT; fade = 1;
    refreshHighlights();
    if (fly) {
      const focus = spot.sphere.center.clone();
      focus.y = heightAt(focus.x, focus.z) + Math.min(6, spot.box.max.y - spot.box.min.y) * 0.4;
      const room = innerHeight <= 480 ? 1.4 : 1; // on a phone held sideways the header and the small pictures leave half the height for the place and its label
      const distance = room * ((!isNarrowView() && CONFIG.fronts?.[spot.id]?.distance) || THREE.MathUtils.clamp(spot.sphere.radius * 2.9, 30, 150));
      // whoever is already there, and closer, stays where they are
      if (camera.position.distanceTo(focus) > distance || rig.controls.target.distanceTo(focus) > spot.sphere.radius * 1.2) rig.focus(focus, distance, clearView(spot, focus, distance));
    }
    hero.dispatchEvent(new CustomEvent('hotspot:select', { detail: { id: spot.id } }));
  }
  function clear() {
    if (!selected) return;
    selected = null;
    refreshHighlights();
    hero.dispatchEvent(new CustomEvent('hotspot:clear'));
  }

  /** Meshes under `root` with userData.hotspotZone count as part of that hotspot (its highlight and framing stay as they are). */
  function addParts(root) {
    root.traverse((o) => {
      const spot = o.isMesh ? byId.get(o.userData.hotspotZone) : null;
      if (!spot) return;
      const box = new THREE.Box3().setFromObject(o);
      if (o.userData.motion) box.expandByScalar(1.2); // children on a swing or the roundabout: wherever they are in it
      parts.push({ mesh: o, spot, box });
    });
  }

  function update(t) {
    if (pointerDirty) {
      pointerDirty = false;
      const next = pointerInside && !down ? pick(false) : null;
      if (next !== hovered) {
        hovered = next;
        dom.style.cursor = hovered ? 'pointer' : '';
        refreshHighlights();
      }
    }
    if (selected) {
      const left = Math.min(1, (until - performance.now()) / FADE);
      if (left <= 0) clear(); else if (left !== fade) { fade = left; refreshHighlights(); }
    }
    const far = 1 - rig.sight.close;
    if (far !== apart && (Math.abs(far - apart) > 0.04 || far === 0 || far === 1)) { apart = far; refreshHighlights(); }
    if (ring.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      const r = ring.userData.radius * (1 + pulse * 0.06);
      ring.scale.set(r, 1, r);
      ringMat.opacity = level(selected ?? hovered, 0.75, 0.45) * (0.65 + 0.35 * pulse);
    }
  }

  return { spots, select, clear, update, addParts, get selected() { return selected?.id ?? null; } };
}
