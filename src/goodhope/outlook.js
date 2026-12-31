import * as THREE from 'three';
import { DEPTH, FLATS, LOBBY, roomAt } from './plan.js';
import { floorHeight } from './config.js';

/**
 * From inside a room the outside only shows in the windows and doors. Which of them can be seen from which spot stands in a
 * table (`sight` in rooms-walk.json, made by tools/goodhope3d/walkmap.py). What does not show in one of them is left out: from
 * the picture, from what mirrors show and from the photographs of the rooms (reflections.js).
 *
 * `aim(camera)` comes before trees, plants and grass are chosen: it narrows their view to the windows in the picture (see
 * hero/view.js) and returns false if there are none. `draw(fn)` leaves out everything else while `fn` draws.
 */
const CLOSE = 0.3; // metres: nearer to an opening than this, one looks out past its edges
const hole = (x0, y0, z0, x1, y1, z1, out) => ({ min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1), out });
/** The lobby: the glass front of the stairs, over all storeys, and the way out behind the lift. */
const LOBBY_HOLES = [hole(12.1, -16, -1.62, 16.32, 16, -1.62, new THREE.Vector3(0, 0, 1)), hole(15.3, -0.1, -10.05, 16.32, 2.95, -10.05, new THREE.Vector3(0, 0, -1))];

/**
 * `walls`: groups that belong to the building (the lobby is made of them), `rest`: groups with everything else outside, `still`:
 * those of all these groups in which nothing moves, `cut`: meshes so large that only the parts in view are drawn, `moving`: list
 * of { position, visible } for the cars that drive.
 */
export function createOutlook({ walls, rest, still, cut = [], moving = [] }) {
  let sight = null, seen = null, holes = [], place = null, free = true, blind = false; const cones = [], hidden = [], pieces = new Map(), things = [];
  const eye = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3(), whole = new THREE.Matrix4(), part = new THREE.Matrix4(), corners = [0, 1, 2, 3].map(() => new THREE.Vector3());

  /** Notes the space that everything standing still takes up. `breathe`: see hero/prepare.js. */
  async function survey(breathe) {
    for (const root of still) { const mine = walls.includes(root); root.traverse((o) => {
      if (!o.isMesh || !o.frustumCulled) return; o.updateWorldMatrix(true, false); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      things.push({ o, own: mine && !o.name.startsWith('ground'), box: (o.boundingSphere ? o.boundingSphere.getBoundingBox(new THREE.Box3()) : o.geometry.boundingBox.clone()).applyMatrix4(o.matrixWorld) });
    }); await breathe(); }
    for (const mesh of cut) { pieces.set(mesh, divide(mesh)); await breathe(); }
  }
  /** `table` = what walkmap.js found in rooms-walk.json. */
  function learn(table) {
    sight = table; seen = Uint8Array.from(atob(sight.seen), (c) => c.charCodeAt(0));
    holes = sight.openings.map(([x0, y0, z0, x1, y1, z1], i) => { const { side, back } = FLATS[Math.floor(i / 7)]; return hole(x0, y0, z0, x1, y1, z1, x0 === x1 ? new THREE.Vector3(side === 'R' ? 1 : -1, 0, 0) : new THREE.Vector3(0, 0, back ? -1 : 1)); });
  }

  /** Which openings can be seen from `eye`; null: it stands in the open. `all`: whatever hides them (for mirrors). */
  function openings(all) {
    const { flat, level } = place; if (flat === LOBBY) return eye.z < -10 ? null : LOBBY_HOLES;
    if (all) return holes.slice(flat * 7, flat * 7 + 7); const at = roomAt(eye.x, eye.z); if (!at || at[0] !== flat || at[1] === 'sitout') return null;
    const { rect: [x0, , , y1], step, size: [w, h] } = sight, i = Math.floor((eye.x - x0) / step), j = Math.floor((y1 + eye.z) / step), bits = i < 0 || j < 0 || i >= w || j >= h ? 0 : seen[j * w + i];
    return bits ? holes.slice(flat * 7, flat * 7 + 7).filter((_, k) => bits & (1 << k)) : null; // a spot the table does not know: better too much than too little
  }

  function aim(camera, { all = false, round = false } = {}) {
    cones.length = 0; blind = false; free = true; camera.userData.part = null; if (!place) return true;
    camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld); const list = openings(all); if (!list) return true;
    const y = floorHeight(place.level); let x0 = 1, y0 = 1, x1 = -1, y1 = -1; if (!round) whole.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const { min, max, out } of list) {
      const flatX = min.x === max.x, inside = flatX ? (min.x - eye.x) * out.x : (min.z - eye.z) * out.z, along = flatX ? [eye.z, min.z, max.z] : [eye.x, min.x, max.x];
      if (inside < CLOSE && inside > -CLOSE && along[0] > along[1] - CLOSE && along[0] < along[2] + CLOSE) return true; if (inside < 0.01) continue; // in the doorway: everything; from behind: nothing
      corners.forEach((c, k) => { const s = k === 1 || k === 2; c.set(flatX ? min.x : s ? max.x : min.x, (k > 1 ? max.y : min.y) + y, flatX ? (s ? max.z : min.z) : min.z); }); mid.copy(corners[0]).add(corners[2]).multiplyScalar(0.5);
      const planes = corners.map((c, k) => { n.crossVectors(a.copy(c).sub(eye), b.copy(corners[(k + 1) % 4]).sub(eye)).normalize(); const p = new THREE.Plane().setFromNormalAndCoplanarPoint(n, eye); return p.distanceToPoint(mid) < 0 ? p.negate() : p; }), wall = new THREE.Plane().setFromNormalAndCoplanarPoint(out, a.copy(mid).addScaledVector(out, -0.4));
      if (!round) { const r = onPicture(); if (!r) continue; x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]); } cones.push(new THREE.Frustum(...planes, wall, wall));
    }
    free = false; blind = !cones.length; if (blind || round) return !blind;
    const m = 0.02; x0 = Math.max(-1, x0 - m); y0 = Math.max(-1, y0 - m); x1 = Math.min(1, x1 + m); y1 = Math.min(1, y1 + m); const sx = 2 / (x1 - x0), sy = 2 / (y1 - y0);
    camera.userData.part = part.set(sx, 0, 0, -(x0 + x1) * 0.5 * sx, 0, sy, 0, -(y0 + y1) * 0.5 * sy, 0, 0, 1, 0, 0, 0, 0, 1).multiply(whole); return true;
  }
  /** The part of the picture (-1 to 1) that the opening `corners` takes up, or null. */
  function onPicture() {
    let shape = corners.map((c) => new THREE.Vector4(c.x, c.y, c.z, 1).applyMatrix4(whole));
    for (const side of [(p) => p.w - 1e-3, (p) => p.w + p.x, (p) => p.w - p.x, (p) => p.w + p.y, (p) => p.w - p.y]) {
      const kept = []; shape.forEach((p, i) => { const q = shape[(i + 1) % shape.length], d = side(p), e = side(q); if (d >= 0) kept.push(p); if (d * e < 0) kept.push(p.clone().lerp(q, d / (d - e))); }); shape = kept; if (!shape.length) return null;
    }
    const xs = shape.map((p) => p.x / p.w), ys = shape.map((p) => p.y / p.w); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  const shows = (space) => cones.some((c) => c.intersectsBox(space)), hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } };
  /** Can one see something that takes up `r` metres round `at` through one of the openings? */
  const near = (at, r) => free || (!blind && cones.some((c) => c.planes.every((p) => p.distanceToPoint(at) > -r)));

  function draw(fn) {
    if (free) { fn(); return; } const lobby = place.flat === LOBBY, whittled = [];
    for (const t of things) if (!(t.own && lobby) && !shows(t.box)) hide(t.o); for (const o of moving) if (!near(o.position, 4)) hide(o);
    if (blind) { if (!lobby) walls.forEach(hide); rest.forEach(hide); }
    for (const [mesh, list] of pieces) {
      if (!mesh.visible || (blind && !lobby)) continue; const { geometry, material } = mesh, { groups } = geometry; geometry.clearGroups();
      for (const c of list) if ((lobby && c.tower) || shows(c.box)) { const last = geometry.groups[geometry.groups.length - 1]; if (last && last.start + last.count === c.start) last.count += c.count; else geometry.addGroup(c.start, c.count, 0); }
      mesh.material = [material]; whittled.push([mesh, material, groups]);
    }
    try { fn(); } finally { for (const o of hidden) o.visible = true; hidden.length = 0; for (const [mesh, material, groups] of whittled) { mesh.material = material; mesh.geometry.groups = groups; } }
  }

  /** The visitor comes into a room, { flat, level }, or leaves (null). */
  const at = (where) => { place = sight && things.length ? where : null; };
  return { survey, learn, at, aim, draw, near, get state() { return { free, blind, openings: cones.length }; } };

  /** Sorts the triangles of a large mesh by place, so that those of one place can be drawn alone: [{ box, start, count, tower }]; tower = the staircase, which the lobby looks into. */
  function divide(mesh) {
    mesh.updateWorldMatrix(true, false); const { index, attributes: { position } } = mesh.geometry, ix = index.array, count = ix.length / 3, cells = new Map(), p = position.array, k = position.normalized ? 1 / 32767 : 1, e = mesh.matrixWorld.elements, s = position.itemSize;
    const at = (i, c) => p[i * s + c] * k * e[c * 5] + e[12 + c], building = mesh.name.startsWith('building'), storey = floorHeight(1) - floorHeight(0);
    for (let t = 0; t < count; t++) {
      const [i, j, l] = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]], x = (at(i, 0) + at(j, 0) + at(l, 0)) / 3, y = at(i, 1), z = (at(i, 2) + at(j, 2) + at(l, 2)) / 3, tower = building && Math.max(at(i, 0), at(j, 0), at(l, 0)) > 11.9 && Math.min(at(i, 0), at(j, 0), at(l, 0)) < 16.5;
      const column = building ? (tower ? 1 : x < 14.2 ? 0 : 2) + (z < -DEPTH / 2 ? 3 : 0) : 6 + Math.floor((x + 200) / 9) * 64 + Math.floor((z + 200) / 9), key = column * 8 + (building ? THREE.MathUtils.clamp(Math.floor((y - floorHeight(0) + 0.3) / storey) + 1, 0, 6) : 0); let c = cells.get(key); if (!c) cells.set(key, c = { list: [], tower }); c.list.push(t);
    }
    const sorted = new ix.constructor(ix.length), out = []; let done = 0;
    for (const key of [...cells.keys()].sort((x, y) => x - y)) { const { list, tower } = cells.get(key), box = new THREE.Box3(), start = done; for (const t of list) for (let j = 0; j < 3; j++) { const i = ix[t * 3 + j]; sorted[done++] = i; box.expandByPoint(a.set(at(i, 0), at(i, 1), at(i, 2))); } out.push({ box, start, count: done - start, tower }); }
    ix.set(sorted); index.needsUpdate = true; return out;
  }
}
