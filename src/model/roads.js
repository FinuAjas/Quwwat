import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadData, covered } from './terrain.js';
import { toY } from './layout.js';
import { ribbon, merge, box, prep, paint, mulberry32, lerp, fbm } from './geom.js';
import { M } from './materials.js';
import { mergeScatter, workAreaDistance } from './legacy.js';

const Y_ROAD = 0.12, Y_KERB = 0.16, Y_MARK = 0.15;

function interp(samples, closed, d, step = 2) {
  const n = samples.length;
  const f = d / step, i = Math.floor(f), t = f - i;
  const a = samples[closed ? i % n : Math.min(i, n - 1)], b = samples[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
  const nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), l = Math.hypot(nx, nz) || 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, h: lerp(a.h, b.h, t), parkL: a.parkL && b.parkL, parkR: a.parkR && b.parkR, hw: 0 };
}

/**
 * Extrude a side profile ([z along the car, y up] points, front = +z) to the given width, centred on the car, then
 * shape it: `half(z, y)` gives the half-width at each point, so noses and tails round off and cabins lean inwards.
 */
function shell(points, half, steps = 3) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 2, steps, bevelEnabled: false }).translate(0, 0, -1).rotateY(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, p.getX(i) * half(z, y), y, z); // x runs -1…1 across the car until here
  }
  g.deleteAttribute('normal');
  return toCreasedNormals(g, 0.62); // smooth panels, crisp shut edges
}
// Body styles as side profiles: painted lower body with wheel arches, dark glasshouse, painted roof and pillars, bumpers,
// lamps, plates, mirrors and wheels. Vertex colours: white = the paint, any other colour is that part's own colour
// (surfaces.js draws it so whatever the paint, and gives glass, rubber and lamps their own gloss).
const CAR_STYLES = {
  Sedan: { len: 4.4, wheel: 1.36, width: 1.78, sill: 0.24, r: 0.32,
    top: [[2.2, 0.5], [2.14, 0.66], [1.9, 0.78], [1.45, 0.86], [0.95, 0.92], [-0.4, 0.95], [-1.55, 0.96], [-2.05, 0.93], [-2.18, 0.8], [-2.2, 0.52]],
    glass: [[-1.62, 0.94], [1.02, 0.9], [0.32, 1.34], [0.02, 1.4], [-0.5, 1.42], [-0.9, 1.37]] },
  Hatch: { len: 3.9, wheel: 1.2, width: 1.72, sill: 0.24, r: 0.32,
    top: [[1.95, 0.5], [1.9, 0.68], [1.68, 0.8], [1.3, 0.88], [0.9, 0.94], [-0.4, 0.98], [-1.7, 1.0], [-1.9, 0.9], [-1.95, 0.55]],
    glass: [[-1.78, 0.98], [0.98, 0.92], [0.3, 1.38], [0, 1.45], [-0.8, 1.47], [-1.4, 1.4]] },
  SUV: { len: 4.6, wheel: 1.42, width: 1.88, sill: 0.32, r: 0.38,
    top: [[2.3, 0.6], [2.26, 0.84], [2.05, 0.98], [1.6, 1.05], [1.1, 1.1], [-0.5, 1.13], [-2.1, 1.14], [-2.26, 1.02], [-2.3, 0.64]],
    glass: [[-2.14, 1.12], [1.14, 1.08], [0.5, 1.6], [0.18, 1.69], [-1.2, 1.71], [-1.88, 1.64]] },
};
const PAINTED = 0xffffff, GLASS = 0x10161b, RUBBER = 0x0c0c0c, TRIM = 0x1b1b1c, ALLOY = 0x8d9195, HEAD = 0xcfd6da, TAIL = 0x8a1210, PLATE = 0xc9c9c0;
function carGeometry(style) {
  const c = CAR_STYLES[style], r = c.r, W = c.width / 2, L = c.len / 2, belt = c.glass[0][1], roofY = Math.max(...c.glass.map((g) => g[1]));
  // plan view: full width amidships, corners rounded at nose and tail; slightly narrower low down and above the waist
  const half = (z, y) => {
    const e = Math.max(0, Math.abs(z) - (L - 0.75)) / 0.75;
    return W * (1 - 0.17 * e * e) * (1 - 0.05 * Math.max(0, (0.5 - y) / 0.26)) * (1 - 0.07 * Math.max(0, (y - 0.62) / 0.4));
  };
  const cabin = (z, y) => { const t = (y - belt) / (roofY - belt); return (W - 0.1) * (1 - 0.2 * Math.max(0, t)) * (1 - 0.05 * (z / L) ** 2); };
  const arch = (cz) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI * (1 - i / 5); return [cz + Math.cos(a) * (r + 0.07), Math.max(c.sill, r + Math.sin(a) * (r + 0.07))]; });
  const body = [[-L + 0.04, c.sill + 0.06], ...arch(-c.wheel), ...arch(c.wheel), [L - 0.04, c.sill + 0.06], ...c.top];
  const parts = [
    paint(shell(body, half), PAINTED),
    paint(shell(c.glass, cabin, 2), GLASS),
    paint(box(W * 1.7, 0.2, c.len - 0.5, 0, c.sill + 0.13, 0), RUBBER),                                                       // dark underside behind the arches
  ];
  // roof skin: the upper outline of the glasshouse, a little proud of it
  const g = c.glass, front = g[2], back = g[g.length - 1], ridge = [...g.slice(2)].reverse();
  parts.push(paint(shell([...ridge.map(([z, y]) => [z, y - 0.015]), ...ridge.slice().reverse().map(([z, y]) => [z, y + 0.025])], (z, y) => cabin(z, y) + 0.012, 2), PAINTED));
  // pillars: windscreen, middle and rear on each side
  const bar = (a, b, w) => {
    for (const sx of [-1, 1]) {
      const p0 = new THREE.Vector3(sx * (cabin(a[0], a[1]) + 0.004), a[1], a[0]), p1 = new THREE.Vector3(sx * (cabin(b[0], b[1]) + 0.004), b[1], b[0]), d = p1.clone().sub(p0);
      const m = new THREE.BoxGeometry(0.035, d.length(), w).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      parts.push(paint(prep(m.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2)), PAINTED));
    }
  };
  bar(g[1], front, 0.07); bar([-0.32, belt], [-0.38, roofY - 0.02], 0.08); bar(g[0], back, 0.12);
  for (const s of [-1, 1]) {
    const face = s * (L - 0.02), lampY = c.top[1][1] - 0.02;
    parts.push(paint(box(W * 1.62, 0.17, 0.12, 0, c.sill + 0.16, face), TRIM));                                                  // bumper insert / grille
    parts.push(paint(box(0.44, 0.1, 0.03, 0, c.sill + (s > 0 ? 0.2 : 0.42), face + s * 0.055), PLATE));
    for (const sx of [-1, 1]) parts.push(paint(box(0.36, 0.13, 0.2, sx * W * 0.66, lampY, s * (L - 0.12), -sx * s * -0.28), s > 0 ? HEAD : TAIL));
  }
  for (const sx of [-1, 1]) parts.push(paint(box(0.18, 0.12, 0.1, sx * (W + 0.05), belt + 0.06, g[1][0] - 0.22), PAINTED));       // mirrors
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wheel = (rad, len, sides, colour) => parts.push(paint(prep(new THREE.CylinderGeometry(rad, rad, len, sides).rotateZ(Math.PI / 2).translate(sx * (W - 0.13), r, sz * c.wheel)), colour));
    wheel(r, 0.22, 14, RUBBER); wheel(r * 0.66, 0.235, 10, ALLOY); wheel(r * 0.2, 0.25, 6, TRIM);
  }
  return merge(parts);
}

const PAINTS = [['White', 0xe4e4e0, 0.34], ['Silver', 0x979ba0, 0.22], ['Black', 0x1b1d20, 0.18], ['Red', 0x7c1d18, 0.12], ['Blue', 0x243f69, 0.14]];
const STYLES = Object.keys(CAR_STYLES), STYLE_MIX = [0.45, 0.3, 0.25];

/**
 * Parked cars for one set of roads: about 72 % of the bays, each with a position, heading, paint (index into
 * PAINTS) and body style (index into STYLES). One random sequence runs through all of them, in road order.
 */
function parkedCars(roadData) {
  const rand = mulberry32(42), slots = [];
  for (const { def, samples, length } of roadData) {
    const closed = !!def.closed, hw = def.width / 2;
    if (def.parking) {
      for (let d = 1.3; d < length - 1.3; d += 2.6) {
        const p = interp(samples, closed, d);
        for (const [flag, sign] of [['parkL', 1], ['parkR', -1]]) {
          if (!p[flag]) continue;
          if (rand() < 0.72) {
            const c = interp(samples, closed, d + 1.3);
            if (!c[flag]) continue;
            slots.push({ x: c.x + c.nx * sign * (hw + 2.8), z: c.z + c.nz * sign * (hw + 2.8), y: toY(c.h) + Y_ROAD, yaw: Math.atan2(c.nx * sign, c.nz * sign) + (rand() < 0.5 ? Math.PI : 0) + (rand() - 0.5) * 0.08 });
          }
        }
      }
    }
    // one car stopped on the west road (the cars driving the hairpin road are added live: src/hero/life.js)
    if (def.id === 'west-road') {
      for (const f of [0.45]) {
        const p = interp(samples, closed, f * length), q = interp(samples, closed, f * length + 1);
        const side = rand() < 0.5 ? 1 : -1;
        slots.push({ x: p.x + p.nx * side * 1.8, z: p.z + p.nz * side * 1.8, y: toY(p.h) + Y_ROAD, yaw: Math.atan2(q.x - p.x, q.z - p.z) + (side > 0 ? Math.PI : 0) });
      }
    }
  }
  for (const slot of slots) {
    let r = rand(), k = 0; while (k < PAINTS.length - 1 && (r -= PAINTS[k][2]) > 0) k++;
    let r2 = rand(), st = 0; while (st < STYLES.length - 1 && (r2 -= STYLE_MIX[st]) > 0) st++;
    slot.paint = k; slot.style = st;
  }
  return slots;
}

/** legacy: the site before Plan 3 (legacy.js). Outside the Plan 3 work area the parked cars are the ones it had. */
export function buildRoads(legacy) {
  const roads = new THREE.Group(); roads.name = 'Roads';
  const parking = new THREE.Group(); parking.name = 'Parking';
  const paved = { asphalt: [], path: [] }, kerbs = [], marks = [];
  const shoulder = { pos: [], col: [] };
  const carSlots = mergeScatter(parkedCars(legacy.roadData), parkedCars(roadData), { gap: 2.2, tail: false });

  for (const { def, samples, length } of roadData) {
    const closed = !!def.closed;
    const list = closed ? [...samples, samples[0]] : samples;
    const L = [], R = [], KL = [], KR = [];
    for (const s of list) {
      const y = toY(s.h);
      L.push([s.x + s.nx * s.hl, y + Y_ROAD, s.z + s.nz * s.hl]);
      R.push([s.x - s.nx * s.hr, y + Y_ROAD, s.z - s.nz * s.hr]);
      KL.push([s.x + s.nx * (s.hl + 0.7), y + Y_KERB, s.z + s.nz * (s.hl + 0.7)]);
      KR.push([s.x - s.nx * (s.hr + 0.7), y + Y_KERB, s.z - s.nz * (s.hr + 0.7)]);
    }
    paved[def.surface === 'path' ? 'path' : 'asphalt'].push(ribbon(L, R));
    if (def.kerb) {
      // No kerb where it would lie on another road's surface (junctions and merges). Only inside the Plan 3 work
      // area: the junctions outside it keep the crossing kerbs they always had.
      const onRoad = (a, b) => { const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2; return workAreaDistance(x, z) < 0 && covered(x, z, def, 0.7); };
      const strip = (A, B) => {
        for (let i = 0; i < A.length - 1; i++) {
          if (onRoad(A[i], B[i]) || onRoad(A[i + 1], B[i + 1])) continue;
          kerbs.push(ribbon([A[i], A[i + 1]], [B[i], B[i + 1]]));
        }
      };
      strip(L.map((p) => [p[0], p[1] + 0.04, p[2]]), KL);
      strip(KR, R.map((p) => [p[0], p[1] + 0.04, p[2]]));
    }
    // worn-earth shoulder: a strip outside each edge, opaque-ish at the kerb and fading to nothing over the grass
    const inner = def.kerb ? 0.7 : 0, wide = def.kerb ? 1.5 : 0.6;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      for (const sign of [1, -1]) {
        const mid = (s) => { const e = (sign > 0 ? s.hl : s.hr) + inner + wide / 2; return covered(s.x + s.nx * sign * e, s.z + s.nz * sign * e, def, 0.4); };
        if (mid(a) || mid(b)) continue; // no bare earth across another road's surface (junctions)
        const edge = (s, off) => { const e = (sign > 0 ? s.hl : s.hr) + off; return [s.x + s.nx * sign * e, toY(s.h) + Y_ROAD - 0.05, s.z + s.nz * sign * e]; };
        const reach = (s) => inner + wide * (0.75 + 0.5 * (fbm(s.x / 4 + sign * 3, s.z / 4, 2) * 0.5 + 0.5));
        const a0 = edge(a, inner), a1 = edge(a, reach(a)), b0 = edge(b, inner), b1 = edge(b, reach(b));
        const quad = sign > 0 ? [a0, b0, b1, a0, b1, a1] : [a0, b1, b0, a0, a1, b1]; // wound to face up
        const alpha = sign > 0 ? [1, 1, 0, 1, 0, 0] : [1, 0, 1, 1, 0, 0];
        quad.forEach((p, k) => {
          const shade = 0.85 + 0.3 * (fbm(p[0] / 2.2, p[2] / 2.2, 2) * 0.5 + 0.5);
          shoulder.pos.push(...p);
          shoulder.col.push(0.2 * shade, 0.135 * shade, 0.08 * shade, alpha[k] * (def.kerb ? 0.7 : 0.55));
        });
      }
    }
    const hw = def.width / 2;
    // centre dashes: 2 m dash / 4 m gap
    if (def.dashes) {
      for (let d = 0; d + 2 < length; d += 6) {
        const a = interp(samples, closed, d), b = interp(samples, closed, d + 2);
        if (workAreaDistance(a.x, a.z) < 0 && (covered(a.x, a.z, def) || covered(b.x, b.z, def))) continue; // merged into another road here
        const w = 0.09;
        marks.push(ribbon(
          [[a.x + a.nx * w, toY(a.h) + Y_MARK, a.z + a.nz * w], [b.x + b.nx * w, toY(b.h) + Y_MARK, b.z + b.nz * w]],
          [[a.x - a.nx * w, toY(a.h) + Y_MARK, a.z - a.nz * w], [b.x - b.nx * w, toY(b.h) + Y_MARK, b.z - b.nz * w]],
        ));
      }
    }
    // perpendicular parking stalls
    if (def.parking) {
      for (let d = 1.3; d < length - 1.3; d += 2.6) {
        const p = interp(samples, closed, d);
        for (const [flag, sign] of [['parkL', 1], ['parkR', -1]]) {
          if (!p[flag]) continue;
          const y = toY(p.h) + Y_MARK;
          // stall divider line
          const tx = -p.nz * sign, tz = p.nx * sign; // along-road direction (any sign ok for a thin line)
          const o0 = hw + 0.3, o1 = hw + 5.3, w = 0.06;
          const ax = p.x + p.nx * sign * o0, az = p.z + p.nz * sign * o0;
          const bx = p.x + p.nx * sign * o1, bz = p.z + p.nz * sign * o1;
          marks.push(ribbon([[ax + tx * w, y, az + tz * w], [bx + tx * w, y, bz + tz * w]], [[ax - tx * w, y, az - tz * w], [bx - tx * w, y, bz - tz * w]]));
        }
      }
    }
  }

  const add = (geoms, mat, name, parent = roads) => {
    if (!geoms.length) return;
    const m = new THREE.Mesh(merge(geoms), mat); m.name = name; m.userData = { receiveShadow: true }; parent.add(m);
  };
  add(paved.asphalt, M.asphalt, 'Road_Surface');
  add(paved.path, M.path, 'Footpath');
  add(kerbs, M.kerb, 'Road_Kerbs');
  add(marks, M.marking, 'Road_Markings');
  if (shoulder.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(shoulder.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(shoulder.col, 4));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.shoulder); m.name = 'Road_Shoulders'; m.userData = { receiveShadow: true }; roads.add(m);
  }

  // instanced cars: one InstancedMesh per body style and paint colour
  const styles = STYLES;
  const geos = styles.map(carGeometry);
  const paints = PAINTS.map(([name, color]) => M.car(name, color));
  const buckets = styles.map(() => PAINTS.map(() => []));
  for (const slot of carSlots) buckets[slot.style][slot.paint].push(slot);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  styles.forEach((style, st) => PAINTS.forEach(([name], k) => {
    const list = buckets[st][k]; if (!list.length) return;
    const im = new THREE.InstancedMesh(geos[st], paints[k], list.length);
    im.name = `Cars_${style}_${name}`;
    im.userData = { castShadow: true };
    list.forEach((s, i) => { q.setFromAxisAngle(up, s.yaw); im.setMatrixAt(i, mtx.compose(new THREE.Vector3(s.x, s.y, s.z), q, one)); });
    parking.add(im);
  }));
  return { roads, parking, carCount: carSlots.length };
}
