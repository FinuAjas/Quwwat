import * as THREE from 'three';
import { SITE_BOUNDARY } from './layout.js';
import { mergeScatter } from './legacy.js';
import { mergeVertices, mulberry32, fbm, signedDistToPolygon, smoothstep, takeOut } from './geom.js';
import { M } from './materials.js';
import { onRoad } from './terrain.js';

/**
 * How rocky the ground is at (x, z), 0–1: steep slopes, plus scattered stony patches.
 * Shared with the vegetation, which thins out where this is high.
 */
export function rockiness(x, z, heightAt) {
  const slope = Math.hypot(heightAt(x + 3, z) - heightAt(x - 3, z), heightAt(x, z + 3) - heightAt(x, z - 3)) / 6;
  const stony = fbm(x / 38 + 5, z / 38 - 8, 3) * 0.5 + 0.5;
  return Math.max(smoothstep(0.42, 0.75, slope), smoothstep(0.74, 0.86, stony));
}

/**
 * One boulder ≈ 1 unit across, sitting a third into the ground: a lumpy block broken along a few random planes, so it has
 * flat faces with worn edges instead of even facets. Colours only set the broad tone (dark and damp at the foot,
 * lighter on top); src/hero/surfaces.js draws the stone itself.
 */
function boulder(seed) {
  let g = new THREE.IcosahedronGeometry(0.5, 2);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, rnd = mulberry32(seed), v = new THREE.Vector3();
  const cuts = Array.from({ length: 11 }, () => {
    const y = rnd() * 1.5 - 0.5, a = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
    return { n: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize(), d: 0.27 + rnd() * 0.15 };
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1.05 + fbm(v.x * 3 + seed, v.z * 3 + v.y * 2.5 - seed, 2) * 0.4);
    for (const c of cuts) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.94); } // 0.94: faces keep a slight belly
    const L = v.length(); if (L > 0.45) v.multiplyScalar((0.45 + (L - 0.45) * 0.3) / L); // wear down the corners the cuts leave
    v.multiplyScalar(1.25 + fbm(v.x * 9 + seed, v.z * 9 + v.y * 8, 2) * 0.07);
    p.setXYZ(i, v.x * 1.05, v.y * 0.72 + 0.1, v.z * 0.86);
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const top = smoothstep(-0.1, 0.4, p.getY(i));
    c.setRGB(0.215, 0.2, 0.178).multiplyScalar(0.6 + 0.6 * top + (rnd() - 0.5) * 0.1);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Boulders and outcrops where the ground is steep or stony — mostly in the forest round the plot, a few
 * on the plot's own banks. Three boulder shapes, instanced; each placement is a small cluster.
 */
const KINDS = 3; // boulder shapes

/** Where the rocks go in one world (legacy.js): one list per boulder shape, each rock with its size, pose and tint. */
function placeRocks(world) {
  const { roadQuery, isBlocked, heightAt } = world;
  const rand = mulberry32(31), spots = [];
  for (let gx = -244; gx <= 274; gx += 6) for (let gz = -244; gz <= 244; gz += 6) {
    const x = gx + (rand() - 0.5) * 5.6, z = gz + (rand() - 0.5) * 5.6;
    if (Math.hypot(x - 15, z) > 240) continue;
    // on steep or stony ground, plus loose scatters of fieldstone where a second noise field runs high
    const rock = Math.max(rockiness(x, z, heightAt), 0.45 * smoothstep(0.56, 0.72, fbm(x / 24 - 11, z / 24 + 6, 3) * 0.5 + 0.5));
    if (rock < 0.12 || rand() > rock * 0.7) continue;
    const sd = signedDistToPolygon(x, z, SITE_BOUNDARY), q = roadQuery(x, z);
    if (sd < 0 && (isBlocked(x, z, 2) || (q && q.d < q.extent + 3))) continue; // keep the built areas clear
    const n = 1 + Math.floor(rand() * 3), big = (0.9 + rand() * 2.6) * (0.6 + 0.6 * rock);
    for (let i = 0; i < n; i++) {
      const a = rand() * 6.28, d = i ? big * (0.5 + rand() * 0.6) : 0, s = i ? big * (0.3 + rand() * 0.35) : big;
      spots.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, s, sy: 0.7 + rand() * 0.6, rot: rand() * 6.28, tilt: (rand() - 0.5) * 0.5 });
    }
  }
  const lists = Array.from({ length: KINDS }, () => []);
  const cap = 190 * KINDS, stride = Math.max(1, spots.length / cap); // even thinning if there are too many
  for (let i = 0; i < spots.length && Math.floor(i / stride) < cap; i += stride) lists[Math.floor(rand() * KINDS)].push(spots[Math.floor(i)]);
  for (const list of lists) for (const t of list) {
    const b = 0.8 + rand() * 0.45;
    t.rgb = [b * (1 + rand() * 0.1), b, b * (1 - rand() * 0.12)];
  }
  return lists;
}

/**
 * world: the site before the gardens; legacy: before Plan 3 (legacy.js). Outside the Plan 3 work area the rocks are the old
 * ones; those in the way of the gardens (garden: gardenClearance in garden-build.js) or lying on a road are taken out.
 */
export function buildRocks(heightAt, world, legacy, garden) {
  const old = placeRocks(legacy), now = placeRocks(world);
  const lists = old.map((list, k) => mergeScatter(list, now[k], { gap: 1.5 }));
  const group = new THREE.Group(); group.name = 'Rocks';
  const kinds = [boulder(3), boulder(17), boulder(41)];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), tint = new THREE.Color();
  let total = 0;
  // Bedded into the ground: on a slope a rock goes by the lowest ground under it, so its downhill side never hangs in the air.
  const seat = ({ x, z, s }) => {
    const r = s * 0.36, y = heightAt(x, z), low = Math.min(...[0, 1, 2, 3, 4, 5].map((k) => heightAt(x + Math.cos(k * 1.047) * r, z + Math.sin(k * 1.047) * r)));
    return Math.max(low, y - 0.4 * s) - 0.12 * s;
  };
  const removed = group.userData.removed = {};
  kinds.forEach((geo, k) => {
    const { kept: list, removed: out } = takeOut(lists[k], (t) => garden.gone(t.x, t.z, 0.4 + t.s * 0.5) || onRoad(t.x, t.z, t.s * 0.4));
    removed[`Rocks_${'ABC'[k]}`] = out; if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, M.rock, list.length);
    im.name = `Rocks_${'ABC'[k]}`;
    im.userData = { castShadow: true, receiveShadow: true };
    list.forEach((t, i) => {
      q.setFromEuler(e.set(t.tilt, t.rot, t.tilt * 0.6, 'YXZ'));
      im.setMatrixAt(i, m4.compose(v.set(t.x, seat(t), t.z), q, sc.set(t.s, t.s * t.sy, t.s)));
      im.setColorAt(i, tint.setRGB(...t.rgb));
    });
    im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    total += list.length;
  });
  return { group, total };
}
