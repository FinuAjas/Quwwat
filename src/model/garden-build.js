import * as THREE from 'three';
import { P, SITE_BOUNDARY, FEATURES } from './layout.js';
import { BED, COURTS, FOOTPATH, SHAPED, TERRACES, local, onWalk } from './gardens.js';
import { merge, box, lerp, mulberry32, pointInPolygon, signedDistToPolygon, distToSegment } from './geom.js';
import { M } from './materials.js';

/*
 * Walks, steps, walls and planting of the gardens laid out in gardens.js.
 *  - Walks: red brick or light stone, with a light stone nosing on every brick step and a low stone edging that runs down
 *    beside the steps as a string.
 *  - Walls: natural stone with a coping, following the ground on their higher side, with a pier at each end.
 *  - Planting: trees and flower beds where the plan has them, hedges along the kerbs.
 */
const EDGE = 0.12, LIP = 0.045, NOSING = 0.07; // edging: width, and how far it stands above the paving; nosing: depth
const WALL = 0.3, TOP = 0.1, COPING = [0.42, 0.08]; // walls: thickness, how far they stand above the higher ground, coping width and height

/** Triangles for one mesh. Corners of a quad run round it counter-clockwise as seen from outside. */
class Faces {
  pos = [];
  quad(a, b, c, d) { this.pos.push(...a, ...b, ...c, ...a, ...c, ...d); }
  /** A strip of ground between two lines of points, facing up. right: the line on the right when walking along it. */
  strip(left, right) { for (let i = 0; i < left.length - 1; i++) this.quad(left[i], right[i], right[i + 1], left[i + 1]); }
  /** An upright face hanging from a line of points; seen from its right-hand side when walking along it. */
  drop(line, down) { const low = line.map(([x, y, z]) => [x, y - down, z]); for (let i = 0; i < line.length - 1; i++) this.quad(line[i], low[i], low[i + 1], line[i + 1]); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.computeVertexNormals(); return g; }
}
const steps = (a, b, by) => { const n = Math.max(1, Math.ceil((b - a) / by - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); };

/** How far each corner of a walk's end must move along the walk to lie on the kerb or the footpath's edge it meets: [left, right]. */
function endCut(walk, s, target, roadQuery) {
  if (typeof target !== 'string') return [0, 0];
  const past = target === 'kerb' ? (x, z) => { const q = roadQuery(x, z); return q.d - q.extent - 0.6; } : (x, z) => roadQuery(x, z).d + FOOTPATH.offset - FOOTPATH.width / 2 + 0.03;
  const p = walk.at(s), hw = walk.def.width / 2, tx = -p.nz, tz = p.nx, out = s > 0 ? 1 : -1; // out: which way along the walk the road lies
  return [1, -1].map((side) => {
    const x = p.x + p.nx * side * hw, z = p.z + p.nz * side * hw;
    let lo = -1.5, hi = 2.5; // metres towards the road
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (past(x + tx * out * m, z + tz * out * m) > 0) lo = m; else hi = m; }
    return out * lo;
  });
}

/**
 * What has to make way for the gardens. The planting, lamps, rocks and parked cars come from the site as it was before them.
 * before, now: the roads then and now (terrain.js, makeGround). `changed(x, z)`: inside the gardens, or beside a road that has
 * moved or lost its bays there; `gone(x, z, margin)`: inside the gardens, or in the way of such a road (with a margin in metres);
 * `bay(x, z)`: a parking bay is still where it was.
 */
export function gardenClearance(before, now) {
  const outlines = [...Object.values(SHAPED), BED], inside = (x, z) => outlines.some((p) => pointInPolygon(x, z, p));
  const moved = (x, z) => { const a = before.roadQuery(x, z), b = now.roadQuery(x, z); return a && b ? Math.abs(a.d - b.d) > 0.05 || Math.abs(a.extent - b.extent) > 0.3 : a !== b; };
  return {
    changed: (x, z) => inside(x, z) || moved(x, z),
    bay: (x, z) => { const a = before.roadQuery(x, z), b = now.roadQuery(x, z); return !!a && !!b && Math.abs(a.d - b.d) < 0.3 && b.extent > b.d + 0.5; },
    gone: (x, z, margin) => { if (inside(x, z)) return true; if (!moved(x, z)) return false; const q = now.roadQuery(x, z); return !!q && q.d < q.extent + margin; },
  };
}

export function buildGardens({ walks, footpath, walls }, roadQuery) {
  const group = new THREE.Group(); group.name = 'Gardens';
  const paving = { path: new Faces(), stone: new Faces() }, edging = new Faces(), coping = new Faces(), stone = [], masonry = new Faces();
  /** true on another walk or a paved place of about this level: no edging across it */
  const across = (self, x, z, y) => COURTS.some((c) => Math.abs(c.y - y) < 0.3 && pointInPolygon(x, z, c.area)) || walks.some((w) => { if (w === self) return false; const r = onWalk(w, x, z); return r.d < w.def.width / 2 && Math.abs(w.ground(r.s) - y) < 0.5; });

  walks.forEach((w, order) => {
    const hw = w.def.width / 2, faces = paving[w.def.paving], lift = -0.003 * (order + 1); // where two walks overlap one lies a hair lower, and both lie below a paved place
    const cut = [endCut(w, 0, w.def.from, roadQuery), endCut(w, w.length, w.def.to, roadQuery)], first = w.pieces[0].s1, last = w.pieces.at(-1).s0;
    /**
     * A point on the walk's left (1) or right (-1) side, `off` metres out from its edge. Each side has an end of its own, on the
     * kerb it meets; the level stretch before it is as much longer or shorter there.
     */
    const side = (s, sign, y, off = 0) => {
      const e = sign > 0 ? 0 : 1, m = s < first ? s + cut[0][e] * (1 - s / first) : s > last ? s + cut[1][e] * (s - last) / (w.length - last) : s;
      const p = w.at(m), t = Math.min(m, 0) + Math.max(m - w.length, 0), d = sign * (hw + off);
      return [p.x + p.nx * d - p.nz * t, y, p.z + p.nz * d + p.nx * t];
    };
    const top = (f, s0, s1, y0, y1) => { const at = steps(s0, s1, 0.4), y = (s) => lerp(y0, y1, (s - s0) / (s1 - s0)) + lift; f.strip(at.map((s) => side(s, 1, y(s))), at.map((s) => side(s, -1, y(s)))); };
    const upright = (s, y, down, facing) => faces.drop([side(s, -facing, y + lift), side(s, facing, y + lift)], down); // facing: 1 ahead, -1 back
    w.pieces.forEach((p, k) => {
      const next = w.pieces[k + 1], nosing = next && w.def.paving === 'path' ? NOSING : 0;
      top(faces, p.s0, p.s1 - nosing, p.y, p.y1 ?? p.y);
      if (nosing) top(paving.stone, p.s1 - nosing, p.s1, p.y, p.y);
      if (next) upright(p.s1, p.y, p.y - next.y + 0.02, 1);
    });
    upright(0, w.pieces[0].y, 0.3, -1); upright(w.length, w.pieces.at(-1).y1 ?? w.pieces.at(-1).y, 0.3, 1);
    // edging, in runs that stop where another walk or a paved place joins
    const level = (s) => { const l = w.line, i = Math.max(1, l.findIndex((p) => p[0] >= s)); return s >= l.at(-1)[0] ? l.at(-1)[1] : lerp(l[i - 1][1], l[i][1], (s - l[i - 1][0]) / (l[i][0] - l[i - 1][0] || 1)); };
    const at = w.line.slice(1).flatMap(([s], i) => steps(w.line[i][0], s, 0.4).slice(1)); at.unshift(0);
    for (const sign of [1, -1]) {
      let run = [];
      const close = () => {
        if (run.length > 1) {
          const inner = run.map((s) => side(s, sign, level(s) + LIP)), outer = run.map((s) => side(s, sign, level(s) + LIP, EDGE)), [L, R] = sign > 0 ? [outer, inner] : [inner, outer];
          edging.strip(L, R); edging.drop(R, sign > 0 ? 0.3 : 0.7); edging.drop([...L].reverse(), sign > 0 ? 0.7 : 0.3);
          edging.drop([L[0], R[0]], 0.5); edging.drop([R.at(-1), L.at(-1)], 0.5);
        }
        run = [];
      };
      for (let i = 0; i < at.length; i++) {
        const s = i ? (at[i - 1] + at[i]) / 2 : 0, [x, y, z] = side(s, sign, level(s), EDGE / 2);
        if (i && !across(w, x, z, y)) { if (!run.length) run.push(at[i - 1]); run.push(at[i]); } else close();
      }
      close();
    }
  });

  // paved places, and the footpath along the ring road
  for (const c of COURTS) {
    const ring = c.area.map(([x, z]) => [x, c.y, z]), f = paving[c.paving];
    for (let i = 1; i < ring.length - 1; i++) f.pos.push(...ring[0], ...ring[i + 1], ...ring[i]);
    f.drop([...ring, ring[0]].reverse(), 0.35);
  }
  {
    const off = (p, d) => [p.x + p.nx * d, p.y, p.z + p.nz * d], hw = FOOTPATH.width / 2;
    const L = footpath.map((p) => off(p, hw)), R = footpath.map((p) => off(p, -hw)), out = footpath.map((p) => off(p, -hw - EDGE)).map(([x, y, z]) => [x, y + LIP, z]);
    paving.path.strip(L, R); paving.path.drop(R, 0.35); paving.path.drop([L[0], R[0]], 0.35); paving.path.drop([R.at(-1), L.at(-1)], 0.35);
    // its edging, in quarter-metre pieces: open where a walk comes in
    const fine = (line, lift) => line.slice(1).flatMap((p, i) => Array.from({ length: 8 }, (_, k) => [0, 1, 2].map((c) => lerp(line[i][c], p[c], k / 8) + (c === 1 ? lift : 0)))).concat([line.at(-1).map((v, c) => v + (c === 1 ? lift : 0))]);
    const A = fine(R, LIP), B = fine(out, 0), free = A.slice(1).map((p, i) => { const m = [0, 2].map((c) => (p[c] + B[i][c]) / 2); return !walks.some((w) => onWalk(w, ...m).d < w.def.width / 2 + 0.05); });
    free.forEach((ok, i) => { if (!ok) return; const a = [A[i], A[i + 1]], b = [B[i], B[i + 1]]; edging.strip(a, b); edging.drop([a[1], a[0]], 0.1); edging.drop(b, 0.4); if (!free[i - 1]) edging.drop([a[0], b[0]], 0.4); if (!free[i + 1]) edging.drop([b[1], a[1]], 0.4); });
  }

  // terrace walls: both faces, coping, and a pier where a run ends
  const piers = [];
  for (const run of walls) {
    const line = (d, y) => run.map((p) => [p.x + p.nx * d, y(p), p.z + p.nz * d]), crest = (p) => p.high + TOP;
    const faceOut = line(WALL / 2, crest), faceIn = line(-WALL / 2, crest), foot = (l) => l.map(([x, , z], i) => [x, run[i].low - 0.4, z]);
    const wall = (up, down) => { for (let i = 0; i < up.length - 1; i++) masonry.quad(up[i], down[i], down[i + 1], up[i + 1]); };
    wall([...faceOut].reverse(), foot(faceOut).reverse()); wall(faceIn, foot(faceIn));
    const c0 = line(COPING[0] / 2, crest), c1 = line(-COPING[0] / 2, crest), up = (l) => l.map(([x, y, z]) => [x, y + COPING[1], z]);
    coping.strip(up(c0), up(c1)); coping.drop(up(c1), COPING[1]); coping.drop(up([...c0].reverse()), COPING[1]);
    for (const p of [run[0], run.at(-1)]) {
      if (p.high - p.low < 0.45) { const d = (e) => [p.x + p.nx * e, crest(p) + COPING[1], p.z + p.nz * e]; coping.drop(p === run[0] ? [d(COPING[0] / 2), d(-COPING[0] / 2)] : [d(-COPING[0] / 2), d(COPING[0] / 2)], COPING[1] + p.high - p.low + 0.3); continue; }
      const old = piers.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.5);
      if (old) { old.low = Math.min(old.low, p.low); old.high = Math.max(old.high, p.high); } else piers.push({ ...p });
    }
  }
  for (const p of piers) {
    const yaw = Math.atan2(p.nx, p.nz), top = p.high + 0.32, low = p.low - 0.4;
    stone.push(box(0.4, top - low, 0.4, 0, 0, 0, yaw).translate(p.x, (top + low) / 2, p.z));
    coping.pos.push(...box(0.5, 0.08, 0.5, 0, 0, 0, yaw).translate(p.x, top + 0.04, p.z).attributes.position.array);
  }

  const add = (geometry, material, name) => { const m = new THREE.Mesh(geometry, material); m.name = name; m.userData = { castShadow: true, receiveShadow: true }; group.add(m); };
  add(paving.path.geometry(), M.path, 'Garden_Paths');
  add(paving.stone.geometry(), M.stoneway, 'Garden_Walks');
  add(edging.geometry(), M.tier, 'Garden_Edging');
  add(merge([masonry.geometry(), ...stone]), M.plinth, 'Garden_Walls');
  add(coping.geometry(), M.tier, 'Garden_Coping');
  return group;
}

// ---------- planting ----------
/** Trees: [x, y (pixels of the plan), species, height in metres]. */
const TREES = [
  // the prayer hall's garden
  [415, 178, 'oakC', 5.5], [470, 188, 'oakA', 6.2], [432, 222, 'rain', 5.8], [494, 193.5, 'oakC', 5.2], [387, 206, 'oakB', 6.5], [383, 243, 'oakC', 6.0], [489, 140, 'rain', 6.8], [515, 152, 'oakA', 5.8], [541, 163.5, 'oakC', 5.5],
  // the pergola garden: beside the ring road, on the bank above the parking, and the big one at the far end of the lawn
  [841, 518, 'oakC', 5.2], [757, 574, 'oakA', 5.8], [741, 591, 'oakC', 4.8], [753, 621, 'oakC', 5.2], [743, 640, 'oakA', 5.2], [789, 623, 'oakC', 5.2], [812, 613, 'oakA', 5.5], [838, 601, 'oakC', 5.0], [859, 590, 'oakA', 4.8], [895, 563, 'oakC', 4.8], [949, 455, 'rain', 8.8],
  // beside the Convention Centre
  [758, 362, 'oakA', 5.8], [773, 386, 'oakC', 5.4], [777, 410, 'oakA', 5.6], [779, 433, 'oakC', 5.0], [778, 456, 'oakC', 4.6], [766, 489, 'oakC', 4.6], [742, 500, 'oakA', 4.8], [716, 509, 'oakC', 4.2],
  // on the other side of the ring road
  [869, 392, 'oakA', 6.2], [872, 420, 'rain', 6.8], [872, 449, 'oakC', 6.0], [868, 473, 'oakA', 5.6],
  // the edge of the forest, where parking bays reached over the plot's boundary
  [860, 335, 'oakC', 6.5], [873, 350, 'oakB', 8], [894, 371, 'oakA', 9], [915, 386, 'rain', 10], [934, 404, 'oakB', 8.5], [889, 338, 'oakC', 7.5], [917, 362, 'oakA', 10], [905, 333, 'oakB', 9], [938, 383, 'oakA', 9.5],
];
/** Flowering bushes at chosen places, for the white and pink ones on the plan: [x, y, size]. */
const BUSHES = [[430.5, 207, 1.5], [447, 197, 1.9], [459, 205, 1.7], [451.5, 216, 1.5], [482, 187, 1.6], [481, 201, 1.4], [441, 221.5, 1.5], [412, 197, 1.3], [465, 146.5, 1.7], [533, 160, 1.5], [391, 185, 1.6], [385, 225, 1.5], [755, 385, 1.7], [764, 405, 1.8], [765, 430, 1.7], [779, 473, 1.5], [752, 497, 1.4], [729, 505, 1.4]];

/** The same for the bed where the parking bays end (gardens.js). */
const BED_TREES = [[775, 333, 'oakB', 6.3]], BED_BUSHES = [[765, 337.5, 1.4], [780, 343, 1.5], [770, 346, 1.3], [781, 322.5, 1.2]];

/**
 * The plants of the gardens, a list per species, each plant with its size, heading and tint as in vegetation.js.
 * lists: everything planted before. Its own random sequence, so that nothing else depends on it. The lists ending in `_bed`
 * are planted last and become meshes of their own, so that the bed changes no other plant.
 */
export function gardenPlants({ roadData, roadQuery, heightAt, gardens: { walks, footpath, walls }, garden, lists }) {
  const rand = mulberry32(4711), out = { oakA: [], oakB: [], oakC: [], rain: [], shrub: [], flowering: [], flower: [], hedge: [], oakB_bed: [], flowering_bed: [], hedge_bed: [] };
  const put = (sp, x, z, s, sy, rot = rand() * Math.PI * 2, y) => out[sp].push({ x, z, s, sy, rot, y, bright: 0.78 + rand() * 0.42, warm: isHedge(sp) ? rand() * 0.3 : rand() });
  const inPlot = (x, z, m) => signedDistToPolygon(x, z, SITE_BOUNDARY) < -m;
  /** Metres from (x, z) to the nearest walk, paved place, wall or road (its kerb). */
  const free = (x, z) => {
    const q = roadQuery(x, z); let d = q ? q.d - q.extent - 0.7 : 99;
    for (const w of walks) d = Math.min(d, onWalk(w, x, z).d - w.def.width / 2 - EDGE);
    for (let i = 0; i < footpath.length - 1; i++) d = Math.min(d, distToSegment(x, z, footpath[i].x, footpath[i].z, footpath[i + 1].x, footpath[i + 1].z).d - FOOTPATH.width / 2 - EDGE);
    for (const c of COURTS) d = Math.min(d, signedDistToPolygon(x, z, c.area));
    for (const run of walls) for (let i = 0; i < run.length - 1; i++) d = Math.min(d, distToSegment(x, z, run[i].x, run[i].z, run[i + 1].x, run[i + 1].z).d - WALL / 2);
    return d;
  };
  const near = (names, x, z, r) => Object.entries(lists).some(([sp, list]) => names(sp) && list.some((t) => Math.hypot(t.x - x, t.z - z) < r)) || Object.entries(out).some(([sp, list]) => names(sp) && list.some((t) => Math.hypot(t.x - x, t.z - z) < r));
  const isTree = (sp) => !/shrub|flower|hedge|far/.test(sp), isHedge = (sp) => sp.startsWith('hedge'), isLow = (sp) => /shrub|flower/.test(sp);

  for (const [px, py, sp, s] of TREES) { const [x, z] = P(px, py); if (!near(isTree, x, z, 2.5)) put(sp, x, z, s, 0.95 + rand() * 0.2); }
  for (const [px, py, s] of BUSHES) { const [x, z] = P(px, py); put('flowering', x, z, s, 0.9 + rand() * 0.3); }

  // clipped hedges along the kerbs that have lost their bays, as everywhere on the site (vegetation.js); closer to the kerb
  // where the ground falls away behind it, and low enough that nothing hangs in the air
  const hedges = (list) => { const bed = list === 'hedge_bed'; for (const { samples } of roadData) for (const s of samples) for (const sign of [1, -1]) {
    if (sign > 0 ? s.parkL : s.parkR) continue;
    const kerb = (sign > 0 ? s.hl : s.hr) + 0.7, at = (off, along = 0) => [s.x + s.nx * sign * (kerb + off) + s.tx * along, s.z + s.nz * sign * (kerb + off) + s.tz * along];
    const steep = heightAt(...at(0.2)) - heightAt(...at(1.3)) > 0.25, off = steep ? 0.45 : 0.75, [x, z] = at(off), ends = [at(off, -0.95), at(off, 0.95)];
    if (pointInPolygon(x, z, BED) !== bed || !garden.changed(x, z) || !(bed || inPlot(x, z, 1)) || free(x, z) < (steep ? 0.4 : 0.55) || ends.some((p) => free(...p) < 0.1) || near(isHedge, x, z, 1.2)) continue;
    const low = Math.min(...[-0.9, 0.9].flatMap((a) => [-0.35, 0.4].map((b) => heightAt(...at(off + b, a)))));
    put(list, x, z, 1.6 * (0.97 + rand() * 0.06), 0.5 + rand() * 0.06, Math.atan2(-s.tz, s.tx), Math.min(heightAt(x, z), low + 0.08));
  } };
  hedges('hedge');

  // flowers in drifts along the walks and the footpath
  const drift = (x, z) => { if (rand() < 0.62 && free(x, z) > 0.12 && inPlot(x, z, 0.6)) put(rand() < 0.8 ? 'flower' : 'shrub', x, z, 0.65 + rand() * 0.45, 0.8 + rand() * 0.4); };
  for (const w of walks) for (let s = 0.4; s < w.length; s += 0.85) for (const sign of [1, -1]) { const p = w.at(s), d = sign * (w.def.width / 2 + EDGE + 0.3 + rand() * 0.25); drift(p.x + p.nx * d, p.z + p.nz * d); }
  for (const p of footpath) for (let k = 0; k < 2; k++) { const d = -(FOOTPATH.width / 2 + EDGE + 0.3 + rand() * 0.3), a = (k - 0.5) + (rand() - 0.5) * 0.4; drift(p.x + p.nx * d - p.nz * a, p.z + p.nz * d + p.nx * a); }

  // bushes on the banks; on level ground only here and there
  for (const poly of Object.values(SHAPED)) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    for (let gx = Math.min(...xs); gx < Math.max(...xs); gx += 1.5) for (let gz = Math.min(...zs); gz < Math.max(...zs); gz += 1.5) {
      const x = gx + (rand() - 0.5) * 1.2, z = gz + (rand() - 0.5) * 1.2, r = rand(), k = rand();
      if (!pointInPolygon(x, z, poly) || !inPlot(x, z, 0.8) || TERRACES.some((t) => pointInPolygon(x, z, t.area))) continue;
      const slope = Math.hypot(heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5));
      if (r > (slope > 0.42 ? 0.5 : slope > 0.25 ? 0.2 : 0.04) || free(x, z) < 0.55 || near(isHedge, x, z, 1)) continue;
      put(k < 0.6 ? 'shrub' : 'flowering', x, z, 0.95 + rand() * 0.75, 0.75 + rand() * 0.35);
    }
  }

  // along the terraces: bushes on top of the high walls, hanging over them, and at their foot
  for (const run of walls) for (let i = 1; i < run.length - 1; i += 2) {
    const p = run[i]; if (p.high - p.low < 1) continue;
    const above = heightAt(p.x + p.nx * 0.5, p.z + p.nz * 0.5) > heightAt(p.x - p.nx * 0.5, p.z - p.nz * 0.5) ? 1 : -1;
    for (const [side, d] of [[above, 0.42], [-above, 0.55]]) {
      const x = p.x + p.nx * side * d, z = p.z + p.nz * side * d;
      if (rand() < 0.75 && free(x, z) > 0.2) put(rand() < 0.55 ? 'flowering' : 'shrub', x, z, 0.85 + rand() * 0.4, 0.85 + rand() * 0.3);
    }
  }

  // climbers over the west part of the long pergola, up its posts and across the beams, as on the plan
  const pergola = FEATURES.pergolas[2], base = heightAt(...pergola.pos);
  for (let u = -pergola.length / 2; u <= pergola.length / 2 + 0.1; u += 1.15) for (const v of [-1.35, 0, 1.35]) {
    const [x, z] = local(pergola, u + (rand() - 0.5) * 0.6, v + (rand() - 0.5) * 0.5);
    if (rand() < 0.72) put(rand() < 0.5 ? 'flowering' : 'shrub', x, z, 1.25 + rand() * 0.5, 0.5 + rand() * 0.15, undefined, base + 3.2);
  }

  for (const [px, py, sp, s] of BED_TREES) put(`${sp}_bed`, ...P(px, py), s, 0.95 + rand() * 0.2);
  for (const [px, py, s] of BED_BUSHES) put('flowering_bed', ...P(px, py), s, 0.9 + rand() * 0.3);
  hedges('hedge_bed');
  return out;
}
