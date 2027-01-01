import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadData, roadQuery, covered } from './terrain.js';
import { CROSSINGS, onWalks } from './gardens.js';
import { toY } from './layout.js';
import { ribbon, merge, box, prep, paint, mulberry32, lerp, fbm, takeOut } from './geom.js';
import { M } from './materials.js';
import { mergeScatter, workAreaDistance } from './legacy.js';

const Y_ROAD = 0.12, Y_KERB = 0.16, Y_MARK = 0.15;

function interp(samples, closed, d, step = 2) {
  const n = samples.length;
  const f = d / step, i = Math.floor(f), t = f - i;
  const a = samples[closed ? i % n : Math.min(i, n - 1)], b = samples[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
  const nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), l = Math.hypot(nx, nz) || 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, h: lerp(a.h, b.h, t), parkL: a.parkL && b.parkL, parkR: a.parkR && b.parkR, hl: lerp(a.hl, b.hl, t), hr: lerp(a.hr, b.hr, t), hw: 0 };
}

/** The sample a share t of the way from one to the next. */
const between = (a, b, t) => Object.fromEntries(['x', 'z', 'nx', 'nz', 'h', 'hl', 'hr'].map((k) => [k, lerp(a[k], b[k], t)]));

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

/** The front of a kerb: from `line`, its upper edge beside the asphalt, down to just under it. It faces the point (x, z). */
function kerbFront(line, [x, z]) {
  const pos = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]], [p, q] = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]) > 0 ? [a, b] : [b, a], low = (v) => [v[0], v[1] - 0.06, v[2]];
    pos.push(...p, ...low(p), ...q, ...q, ...low(p), ...low(q));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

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
            const off = sign * (hw + 2.8 - (def.bayInset ?? 0));
            slots.push({ x: c.x + c.nx * off, z: c.z + c.nz * off, y: toY(c.h) + Y_ROAD, yaw: Math.atan2(c.nx * sign, c.nz * sign) + (rand() < 0.5 ? Math.PI : 0) + (rand() - 0.5) * 0.08 });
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

/**
 * Zebra crossing: bars along the road between two lines across it, over its full width. In short pieces, which follow the
 * road where it climbs.
 */
function crossing({ road, at: [x, z], length }) {
  const { def, samples } = roadData.find((r) => r.def.id === road), step = 2, closed = !!def.closed, hw = def.width / 2;
  const near = samples.reduce((a, s, i) => (Math.hypot(s.x - x, s.z - z) < Math.hypot(samples[a].x - x, samples[a].z - z) ? i : a), 0), s = samples[near];
  const middle = near * step + (x - s.x) * s.tx + (z - s.z) * s.tz, marks = [];
  const strip = (d0, d1, a, b) => { // from d0 to d1 along the road, between a and b metres to the left of its centre line
    const n = Math.max(1, Math.ceil((d1 - d0) / 0.7)), rows = Array.from({ length: n + 1 }, (_, i) => interp(samples, closed, middle + lerp(d0, d1, i / n)));
    const line = (o) => rows.map((p) => [p.x + p.nx * o, toY(p.h) + Y_MARK, p.z + p.nz * o]);
    marks.push(ribbon(line(b), line(a)));
  };
  const e = length / 2;
  for (const d of [-e, e - 0.14]) strip(d, d + 0.14, -hw + 0.15, hw - 0.15);
  for (let k = -3; k <= 3; k++) strip(-e + 0.3, e - 0.3, k * 0.95 - 0.24, k * 0.95 + 0.24);
  return { marks, covers: (px, pz) => Math.hypot(px - x, pz - z) < e + 0.6 };
}

/**
 * Rounded corners where the edges of two roads meet: radius (metres), and for each road its side (1 left, -1 right) and the
 * stretch in which the corner lies, in metres along the road, from further away to the place where the two roads join.
 */
const CORNERS = [
  { r: 2, a: ['ring', -1, 16, 0], b: ['amphi-drive', 1, 14, 0] },             // the parking drive leaves the ring road: east corner
  { r: 0.9, a: ['ring', -1, 196, 212], b: ['amphi-drive', -1, 16, 0] },       // and west corner, the tip of the lawn beside the amphitheatre
];
/**
 * Such a corner: an arc that touches both edges, with asphalt up to it and a kerb round it.
 * gaps: the stretches of the roads' own kerbs which it replaces: { road, sign, from, to }.
 */
function roundCorner({ r, a, b }) {
  /** d metres along a road and o metres out from the edge of its asphalt: [x, level of the road, z] */
  const edge = ([id, sign], d, o) => {
    const { def, samples: s } = roadData.find((q) => q.def.id === id), f = d / 2, i = Math.floor(f), pick = (k) => s[def.closed ? k % s.length : Math.min(k, s.length - 1)], p = pick(i), q = pick(i + 1), mix = (key) => lerp(p[key], q[key], f - i);
    const nx = mix('nx'), nz = mix('nz'), e = (sign * (mix(sign > 0 ? 'hl' : 'hr') + o)) / Math.hypot(nx, nz);
    return [mix('x') + nx * e, toY(mix('h')), mix('z') + nz * e];
  };
  /** Where the lines o metres out from the two edges cross: metres along each road. */
  const cross = (o) => {
    const line = (road) => { const n = Math.round(Math.abs(road[3] - road[2]) / 0.05); return Array.from({ length: n + 1 }, (_, i) => { const d = lerp(road[2], road[3], i / n); return [d, edge(road, d, o)]; }); }, la = line(a), lb = line(b);
    let best = [Infinity]; for (const [da, p] of la) for (const [db, q] of lb) { const gap = (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2; if (gap < best[0]) best = [gap, da, db]; }
    return best.slice(1);
  };
  const [xa, xb] = cross(0), [da, db] = cross(r), [tx, ty, tz] = edge(a, xa, 0), [cx, , cz] = edge(a, da, r), ta = edge(a, da, 0), tb = edge(b, db, 0);
  const from = Math.atan2(ta[2] - cz, ta[0] - cx); let turn = Math.atan2(tb[2] - cz, tb[0] - cx) - from; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
  const m = Math.max(8, Math.ceil((Math.abs(turn) * r) / 0.35)), arc = (rad, lift) => Array.from({ length: m + 1 }, (_, k) => { const q = from + (turn * k) / m; return [cx + Math.cos(q) * rad, lerp(ta[1], tb[1], k / m) + lift, cz + Math.sin(q) * rad]; });
  const tris = [], face = (p, q, s) => tris.push(...((q[2] - p[2]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[2] - p[2]) > 0 ? [p, q, s] : [p, s, q]).flat()); // facing up
  const rim = arc(r, Y_ROAD); for (let k = 0; k < m; k++) face([tx, ty + Y_ROAD, tz], rim[k], rim[k + 1]);
  for (const [road, d0, d1, y1] of [[a, xa, da, ta[1]], [b, xb, db, tb[1]]]) { // a strip under each road's edge, up to the edge of this corner, so that no gap shows along it
    const at = (o, y) => Array.from({ length: 5 }, (_, k) => { const p = edge(road, lerp(d0, d1, k / 4), o); return [p[0], y(p[1], k / 4) + Y_ROAD, p[2]]; });
    const over = at(0.1, (_, t) => lerp(ty, y1, t) - 0.005), under = at(-0.4, (y) => y - 0.02);
    for (let k = 0; k < 4; k++) { face(over[k], over[k + 1], under[k + 1]); face(over[k], under[k + 1], under[k]); }
  }
  const paved = new THREE.BufferGeometry(); paved.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3)); paved.computeVertexNormals();
  return { paved, kerbs: [ribbon(arc(r, Y_KERB), arc(r - 0.7, Y_KERB)), kerbFront(arc(r, Y_KERB), [tx, tz])], gaps: [[a, da], [b, db]].map(([[road, sign, , end], d]) => ({ road, sign, from: Math.min(d, end), to: Math.max(d, end) })) };
}

/**
 * before: the site as it was before the gardens; legacy: before Plan 3 (both: legacy.js, makeWorld). The parked cars are the
 * ones they had, except where a garden took the place of the bays (garden: gardenClearance in garden-build.js).
 */
export function buildRoads(heightAt, before, legacy, garden) {
  const roads = new THREE.Group(); roads.name = 'Roads';
  const parking = new THREE.Group(); parking.name = 'Parking';
  const corners = CORNERS.map(roundCorner), paved = [], kerbs = corners.flatMap((c) => c.kerbs), marks = [], crossings = CROSSINGS.map(crossing);
  /** The parts of a road's edge from d0 to d1 (metres along it) that keep their own kerb: not the ones at a rounded corner. */
  const own = (road, sign, d0, d1) => corners.flatMap((c) => c.gaps).filter((g) => g.road === road && g.sign === sign)
    .reduce((parts, g) => parts.flatMap(([a, b]) => [[a, Math.min(b, g.from)], [Math.max(a, g.to), b]].filter(([p, q]) => q - p > 0.01)), [[d0, d1]]);
  const shoulder = { pos: [], col: [] };
  const carSlots = mergeScatter(parkedCars(legacy.roadData), parkedCars(before.roadData), { gap: 2.2, tail: false });
  for (const c of carSlots) { if (garden.bay(c.x, c.z)) c.y += toY(roadQuery(c.x, c.z).h) - toY(before.roadQuery(c.x, c.z).h); else c.gone = true; }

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
    paved.push(ribbon(L, R));
    if (def.kerb) {
      // No kerb where it would lie on another road's surface (junctions and merges); a kerb that the gardens moved may come
      // closer to one. Only inside the Plan 3 work area: the junctions outside it keep the crossing kerbs they always had.
      const onRoad = (a, b) => { const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2; return workAreaDistance(x, z) < 0 && covered(x, z, def, garden.changed(x, z) ? 0.3 : 0.7); };
      const strip = (A, B, sign) => {
        for (let i = 0; i < A.length - 1; i++) for (const [d0, d1] of own(def.id, sign, i * 2, i * 2 + 2)) {
          const [a, b] = [A, B].map((line) => [d0, d1].map((d) => (d % 2 ? line[i].map((v, k) => lerp(v, line[i + 1][k], d / 2 - i)) : line[d / 2])));
          if (onRoad(a[0], b[0]) || onRoad(a[1], b[1])) continue;
          kerbs.push(ribbon(a, b), kerbFront(sign > 0 ? a : b, [list[i].x, list[i].z]));
        }
      };
      strip(L.map((p) => [p[0], p[1] + 0.04, p[2]]), KL, 1);
      strip(KR, R.map((p) => [p[0], p[1] + 0.04, p[2]]), -1);
    }
    // worn-earth shoulder: a strip outside each edge, opaque-ish at the kerb and fading to nothing over the grass. Where the
    // land falls away behind the kerb the strip goes down with it.
    const inner = def.kerb ? 0.7 : 0, wide = def.kerb ? 1.5 : 0.6, ROWS = [0, 0.35, 0.7, 1];
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      for (const sign of [1, -1]) {
        const mid = (s) => { const e = (sign > 0 ? s.hl : s.hr) + inner + wide / 2; return covered(s.x + s.nx * sign * e, s.z + s.nz * sign * e, def, 0.4); };
        if (mid(a) || mid(b) || own(def.id, sign, i * 2 + 0.9, i * 2 + 1.1).length === 0) continue; // no bare earth across another road's surface (junctions)
        const edge = (s, off) => { const e = (sign > 0 ? s.hl : s.hr) + off; return [s.x + s.nx * sign * e, toY(s.h) + Y_ROAD - 0.05, s.z + s.nz * sign * e]; };
        /** Points across the strip, from the kerb outwards (ROWS). */
        const across = (s) => {
          const p = edge(s, inner), q = edge(s, inner + wide * (0.75 + 0.5 * (fbm(s.x / 4 + sign * 3, s.z / 4, 2) * 0.5 + 0.5)));
          const land = (v) => heightAt(v[0], v[2]) + 0.02, steep = q[1] - land(q) > 0.23;
          if (steep) q[1] = land(q);
          const rows = ROWS.map((t) => p.map((v, k) => lerp(v, q[k], t)));
          if (steep) for (const r of rows.slice(1, -1)) r[1] = Math.max(r[1], land(r));
          return { rows, steep };
        };
        const m = edge(between(a, b, 0.5), inner + wide / 2), parts = onWalks(m[0], m[2], 2) ? 5 : 1; // shorter pieces where a walk begins: none across it
        const cuts = Array.from({ length: parts + 1 }, (_, j) => across(j === 0 ? a : j === parts ? b : between(a, b, j / parts)));
        for (let j = 0; j < parts; j++) {
          const A = cuts[j], B = cuts[j + 1];
          if (parts > 1 && [...A.rows, ...B.rows].some((p) => onWalks(p[0], p[2]))) continue;
          const at = A.steep || B.steep ? [0, 1, 2, 3] : [0, 3];
          for (let r = 1; r < at.length; r++) {
            const [n, f] = [at[r - 1], at[r]], [a0, b0, a1, b1] = [A.rows[n], B.rows[n], A.rows[f], B.rows[f]], near = 1 - ROWS[n], far = 1 - ROWS[f];
            const quad = sign > 0 ? [a0, b0, b1, a0, b1, a1] : [a0, b1, b0, a0, a1, b1]; // wound to face up
            const alpha = sign > 0 ? [near, near, far, near, far, far] : [near, far, near, near, far, far];
            quad.forEach((p, k) => {
              const shade = 0.85 + 0.3 * (fbm(p[0] / 2.2, p[2] / 2.2, 2) * 0.5 + 0.5);
              shoulder.pos.push(...p);
              shoulder.col.push(0.2 * shade, 0.135 * shade, 0.08 * shade, alpha[k] * (def.kerb ? 0.7 : 0.55));
            });
          }
        }
      }
    }
    const hw = def.width / 2;
    // centre dashes: 2 m dash / 4 m gap
    if (def.dashes) {
      for (let d = 0; d + 2 < length; d += 6) {
        const a = interp(samples, closed, d), b = interp(samples, closed, d + 2);
        if (workAreaDistance(a.x, a.z) < 0 && (covered(a.x, a.z, def) || covered(b.x, b.z, def))) continue; // merged into another road here
        if (crossings.some((c) => c.covers(a.x, a.z) || c.covers((a.x + b.x) / 2, (a.z + b.z) / 2) || c.covers(b.x, b.z))) continue;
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
          const edge = (sign > 0 ? p.hl : p.hr) - 0.02; // where a row ends its bays get shorter: no lines over the kerb
          const o0 = hw + 0.3 - (def.bayInset ?? 0), o1 = Math.min(o0 + 5, edge), w = 0.06;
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
  marks.push(...crossings.flatMap((c) => c.marks));
  add([...paved, ...corners.map((c) => c.paved)], M.asphalt, 'Road_Surface');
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
  const removed = parking.userData.removed = {};
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  styles.forEach((style, st) => PAINTS.forEach(([name], k) => {
    if (!buckets[st][k].length) return;
    const { kept: list, removed: out } = takeOut(buckets[st][k], (s) => s.gone);
    removed[`Cars_${style}_${name}`] = out; if (!list.length) return;
    const im = new THREE.InstancedMesh(geos[st], paints[k], list.length);
    im.name = `Cars_${style}_${name}`;
    im.userData = { castShadow: true };
    list.forEach((s, i) => { q.setFromAxisAngle(up, s.yaw); im.setMatrixAt(i, mtx.compose(new THREE.Vector3(s.x, s.y, s.z), q, one)); });
    parking.add(im);
  }));
  return { roads, parking, carCount: carSlots.filter((s) => !s.gone).length };
}
