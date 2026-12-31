// The gardens of the master plan: the paths in front of the prayer hall, the terraces under the long red pergola, and the
// lawns on both sides of the ring road beside the Convention Centre. This file holds where everything lies and shapes the
// ground for it; garden-build.js makes walks, steps, walls and plants of it.
// Positions are pixels of the plan (layout.js) or metres in the frame of a building; levels are the model's Y.
import { P, FEATURES, PADS, toY } from './layout.js';
import { samplePath, distToSegment, pointInPolygon, signedDistToPolygon, lerp, clamp } from './geom.js';

const pts = (list) => list.map(([x, y]) => P(x, y));
/** A point in the frame of a feature (building, pergola): x along it, z across, metres. */
export const local = (f, x, z) => { const c = Math.cos(f.rot), s = Math.sin(f.rot); return [f.pos[0] + x * c + z * s, f.pos[1] - x * s + z * c]; };
const rect = (f, x0, x1, z0, z1) => [local(f, x0, z0), local(f, x1, z0), local(f, x1, z1), local(f, x0, z1)];
const disc = ([x, z], r, n = 20) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });

const PAVED = 0.15;                // paving lies this much above the level of the road it joins (the kerb's top: 0.16)
const hall = FEATURES.prayerHall, HALL = toY(PADS.find((p) => p.id === 'prayer').elev), COURT = HALL + 0.06, NODE = HALL - 0.6;
const long = FEATURES.pergolas[2];                                   // u, v: metres along and across the long pergola, from the middle of its west part
const uv = (u, v) => local(long, u, v), field = (u0, u1, v0, v1) => rect(long, u0, u1, v0, v1);

/**
 * The ground may be shaped inside these outlines only. There the terrain is three times finer than elsewhere, so that it
 * can follow walks and terraces.
 */
export const SHAPED = {
  prayer: pts([[381, 128], [368, 150], [366, 232], [384, 292], [470, 236], [520, 212], [596, 196], [566, 160], [500, 116], [472, 100]]),
  pergola: pts([[737, 574], [763, 560], [800, 546], [826, 527], [842, 503], [851, 466], [870, 444], [930, 438], [966, 452], [974, 500], [912, 560], [908, 606], [880, 624], [758, 668], [732, 650], [722, 612]]),
};

/** The planted bed on the inside of the ring road's bend, where the parking bays end. What stood there before makes way. */
export const BED = pts([[800, 356], [800, 300], [778, 296], [752, 330], [770, 352]]);

/**
 * Three level lawns, cut into the slope between the ring road and the access road, one under each part of the pergola. Low
 * stone walls hold them wherever the ground beside them is higher or lower.
 */
export const TERRACES = [
  { id: 'west', y: 4.3, area: field(-6.9, 5.95, -2.2, 2.2) },
  { id: 'cross', y: 3.4, area: field(5.95, 10.2, -2.4, 0.6) },
  { id: 'east', y: 2.1, area: field(10.2, 22.3, -3.7, 0.8) },
];
const [WEST, CROSS, EAST] = TERRACES.map((t) => t.y + 0.08);

/** Paved places, level: in front of the prayer hall's doors, where its walks meet, and at the ends of the pergola's steps. */
export const COURTS = [
  { y: COURT, paving: 'stone', area: rect(hall, -7.1, -0.95, 5.1, 7.0) },
  { y: COURT, paving: 'stone', area: rect(hall, 0.95, 7.1, 5.1, 7.0) },
  { y: NODE, paving: 'path', area: disc(P(438, 176), 2.3) },
  { y: CROSS, paving: 'path', area: field(6.1, 10.05, -2.25, 0.45) },
  { y: WEST, paving: 'path', area: field(-9.3, -6.9, -1.1, 1.1) },
];

/**
 * The walks: centre line, width, paving, and the level of their surface at both ends. 'kerb' and 'footpath' instead of a
 * level: the walk ends there, cut along it. Where the way is steeper than a ramp may be it becomes steps. `level`: metres
 * without steps at the start, between two flights (one number per landing) and at the end; what is left over is shared out
 * between them.
 */
export const WALKS = [
  // --- in front of the prayer hall: from the court between its two halves to a loop round a flower garden, as on the plan
  { id: 'court', width: 1.9, paving: 'path', points: [local(hall, 0, 2.2), local(hall, 0, 4.0), local(hall, 0, 5.6), local(hall, 0, 7.0), ...pts([[414, 162], [424, 171], [438, 176]])], from: COURT, to: NODE, level: [6.0, 2.5] },
  { id: 'loop-west', width: 1.4, paving: 'path', points: pts([[438, 176], [429.5, 187], [422, 200], [418, 214], [418.5, 230], [422.5, 246]]), from: NODE, to: 'footpath', level: [2.5, 1.2, 0.8] },
  { id: 'loop-east', width: 1.4, paving: 'path', points: pts([[438, 176], [452, 173.5], [467, 173], [481, 175], [494, 179], [506, 184.5], [516, 190.5], [523.5, 196.5]]), from: NODE, to: 'footpath', level: [3.4, 1.2, 0.8] },
  // light stone walks from the two doors to the footpath along the ring road
  { id: 'door-east', width: 1.4, paving: 'stone', points: [local(hall, 7.1, 6.05), local(hall, 8.6, 6.05), ...pts([[484, 158.5], [498, 161.5], [512, 166], [526, 171], [540, 176.2], [553, 181.5], [563, 186]])], from: COURT, to: 'footpath', level: [1.2, 1.0, 1.0, 1.0] },
  { id: 'door-west', width: 1.4, paving: 'stone', points: [local(hall, -2.7, 7.0), local(hall, -2.6, 8.2), ...pts([[400.5, 178], [402.5, 193], [402.5, 207], [401, 221], [398, 235], [394.5, 249], [393, 263]])], from: COURT, to: 'footpath', level: [1.0, 1.0, 1.0, 0.8] },
  // --- the pergola garden: from the ring road through the pergola down to the parking
  { id: 'pergola-upper', width: 2.0, paving: 'path', riser: 0.17, points: [...pts([[844.5, 487], [852, 490], [857.5, 496.5], [858.5, 506], [856.5, 515.5]]), uv(8.1, -4.0), uv(8.1, -2.25)], from: 'kerb', to: CROSS, level: [0.6, 0.9, 0.3] },
  { id: 'pergola-lower', width: 2.0, paving: 'path', riser: 0.17, points: [uv(8.1, 0.45), uv(8.1, 3), uv(8.1, 6), uv(8.1, 8.9)], from: CROSS, to: 'kerb', level: [0.35, 0.9, 0.5] },
  // steps between the three lawns
  { id: 'terrace-west', width: 1.8, paving: 'path', points: [uv(4.3, -0.6), uv(5.8, -0.6), uv(7.45, -0.6)], from: WEST, to: CROSS, level: [1.72, 0.05] },
  { id: 'terrace-east', width: 1.8, paving: 'path', points: [uv(10.0, -1.3), uv(11.8, -1.3), uv(13.6, -1.3)], from: CROSS, to: EAST, level: [0.3, 1.2] },
  // from the pergola's west end down to the parking, and up to the crossing on the parking drive
  { id: 'pergola-west', width: 1.4, paving: 'path', riser: 0.17, points: [uv(-8.2, 1.0), ...pts([[777, 612], [775, 624], [768.5, 638], [765, 654]])], from: WEST, to: 'kerb', level: [0.4, 0.9, 0.4] },
  { id: 'pergola-link', width: 1.4, paving: 'path', riser: 0.17, points: [...pts([[732, 609], [741.5, 609.5], [752, 605.5]]), uv(-9.2, 0)], from: 'kerb', to: WEST, level: [0.35, 0.3] },
];
/** True on one of the walks, `margin` metres beside it included. */
export const onWalks = (x, z, margin = 0) => WALKS.some(({ points, width }) => points.some((p, i) => i && distToSegment(x, z, ...points[i - 1], ...p).d < width / 2 + margin));
/**
 * Crossings, as on the plan: across the ring road in front of the hall, across the parking drive just below its corners with the
 * ring road, and beside the stage, just above the place where the drive drops to the turning head.
 */
export const CROSSINGS = [['ring', P(605, 565)], ['amphi-drive', P(708, 599)], ['amphi-drive', P(617, 681)]].map(([road, at]) => ({ road, at, length: 2.6 }));
/**
 * Benches: [place, a point it faces]. The two in front of the prayer hall stood there before; now they are on the paved place
 * where the walks meet. Two more under the long pergola.
 */
export const BENCHES = { prayer: [[P(440, 164.5), P(438, 200)], [P(448, 184.5), P(415, 150)]], pergola: [[uv(-1.8, -1.15), uv(-1.8, 9)], [uv(17.4, -2.55), uv(17.4, 9)]] };
/** Footpath along the ring road's kerb, in front of the prayer hall's garden: samples of the ring, metres from its centre line. */
export const FOOTPATH = { road: 'ring', from: 47, to: 61, offset: -4.85, width: 1.4 };

// ---------- walks: from a line and two levels to level pieces and steps ----------
/**
 * A walk cut into pieces { s0, s1, y } along its length s: the treads of its steps and the level stretches between flights
 * (or one ramp, { s0, s1, y, y1 }). Returns also `at(s)`, a point of the centre line with its left normal, `ground(s)`, the
 * level of the land that suits it, and `line`, a line [s, y] over the front edges of all steps (for its edging).
 */
function layWalk(def, y0, y1) {
  const { samples } = samplePath(def.points, false, 0.05), S = [0];
  for (let i = 1; i < samples.length; i++) S.push(S[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z));
  const length = S.at(-1), drop = y0 - y1, pieces = [], line = [];
  const at = (s) => {
    let lo = 0, hi = S.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= s) lo = m; else hi = m - 1; }
    const a = samples[lo], b = samples[lo + 1], t = clamp((s - S[lo]) / (S[lo + 1] - S[lo]), 0, 1), nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), l = Math.hypot(nx, nz);
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l };
  };
  let steps = 0, run = 0;
  if (Math.abs(drop) / length < 0.06) { pieces.push({ s0: 0, s1: length, y: y0, y1 }); line.push([0, y0], [length, y1]); }
  else {
    steps = Math.ceil(drop / (def.riser ?? 0.165) - 1e-6);
    const rise = drop / steps, flights = def.level.length - 1, treads = steps - flights; // the lowest tread of a flight is the level stretch after it
    const free = length - def.level.reduce((a, b) => a + b, 0), extra = (free - (run = Math.min(def.run ?? 0.36, free / treads)) * treads) / def.level.length;
    let s = 0, y = y0, left = treads;
    const add = (len) => { pieces.push({ s0: s, s1: (s += len), y }); };
    line.push([0, y0]);
    def.level.forEach((len, k) => {
      if (k) line.push([s + run, y]); // the edging comes down to the level stretch over its first tread
      add(len + extra); line.push([s, y]);
      if (k === flights) return;
      const m = Math.round(left / (flights - k)); left -= m;
      for (let i = 0; i < m; i++) { y -= rise; add(run); line.push([s, y]); }
      y -= rise;
    });
  }
  const on = (list) => (s) => { if (s <= list[0][0]) return list[0][1]; for (let i = 1; i < list.length; i++) if (s <= list[i][0]) return lerp(list[i - 1][1], list[i][1], (s - list[i - 1][0]) / (list[i][0] - list[i - 1][0])); return list.at(-1)[1]; };
  // the land goes through the middle of every tread and lies level under the long pieces
  const ground = on(pieces.flatMap((p) => (p.s1 - p.s0 < 0.6 && !p.y1 ? [[(p.s0 + p.s1) / 2, p.y]] : [[p.s0 + 0.15, p.y], [p.s1 - 0.15, p.y1 ?? p.y]])));
  return { def, length, pieces, steps, run, at, ground, line, S, samples };
}
/** Nearest point of a laid walk: distance and place along it. */
export function onWalk({ samples, S }, x, z) {
  let d = Infinity, s = 0;
  for (let i = 0; i < samples.length - 1; i += 4) {
    const j = Math.min(i + 4, samples.length - 1), r = distToSegment(x, z, samples[i].x, samples[i].z, samples[j].x, samples[j].z);
    if (r.d < d) { d = r.d; s = lerp(S[i], S[j], r.t); }
  }
  return { d, s };
}

// ---------- the ground ----------
/**
 * Shape the ground of the gardens. ground: the graded site (terrain.js); xs, zs: the terrain grid; heights: its levels (Y),
 * which this changes inside the outlines. Returns the laid walks and footpath, and
 *  patches: rectangles of grid cells; in those marked `on` every cell has 3 x 3 finer ones, whose corners hold the level `y`;
 *  patchOf(i, j): the patch that refines a cell, or null;
 *  heightAt(x, z): the level of the shaped ground, or null outside.
 * Kerbs, walks and the edges of the outline are given; the land between them settles like a cloth held at those places
 * (every free corner is the mean of its neighbours). The terraces are cut into it afterwards: see `cutTerraces`.
 */
export function shapeGardens({ roadData, roadQuery }, xs, zs, heights) {
  const nx = xs.length, N = 3;
  const levelAt = (end, [x, z]) => (typeof end === 'number' ? end : toY(roadQuery(x, z).h) + PAVED);
  const walks = WALKS.map((w) => layWalk(w, levelAt(w.from, w.points[0]), levelAt(w.to, w.points.at(-1))));
  const footpath = roadData.find((r) => r.def.id === FOOTPATH.road).samples.slice(FOOTPATH.from, FOOTPATH.to + 1)
    .map((s) => ({ x: s.x + s.nx * FOOTPATH.offset, z: s.z + s.nz * FOOTPATH.offset, nx: s.nx, nz: s.nz, y: toY(s.h) + PAVED }));

  /** What the ground must be at a point (null: free). */
  function given(id, x, z) {
    const q = roadQuery(x, z);
    if (q && q.d < q.extent + 1.0) return toY(q.h);
    if (TERRACES.some((t) => pointInPolygon(x, z, t.area))) return null; // cut out below: the slope passes through undisturbed
    let best = null;
    const paved = (over, y) => { if (over < 0.45 && (!best || over < best.over)) best = { over, y: y - 0.08 }; }; // over: metres outside its edge
    for (const w of walks) { const r = onWalk(w, x, z); if (r.d < 2) paved(r.d - w.def.width / 2, w.ground(r.s)); }
    for (let i = 0; i < footpath.length - 1; i++) { const a = footpath[i], b = footpath[i + 1], r = distToSegment(x, z, a.x, a.z, b.x, b.z); paved(r.d - FOOTPATH.width / 2, lerp(a.y, b.y, r.t)); }
    for (const c of COURTS) paved(signedDistToPolygon(x, z, c.area) - 0.4, c.y); // level a little further round a paved place
    if (best) return best.y;
    if (id === 'prayer') { // the hall stands level
      const dx = x - hall.pos[0], dz = z - hall.pos[1], c = Math.cos(hall.rot), s = Math.sin(hall.rot), a = dx * c - dz * s, b = dx * s + dz * c;
      if (Math.abs(a) < 8.4 && b < 7.6 && b > -7) return HALL - 0.02;
    }
    return null;
  }

  /** Lower the ground where a corner of its mesh would come through a walk or a paved place. */
  function clearWalks({ X, Z, W, y }) {
    const points = []; // [x, z, highest level the ground may have there]
    for (const w of walks) for (const p of w.pieces) {
      const n = Math.max(2, Math.ceil((p.s1 - p.s0) / 0.15));
      for (let i = 0; i <= n; i++) { const c = w.at(lerp(p.s0, p.s1, i / n)); for (let k = -4; k <= 4; k++) { const o = (k / 4) * (w.def.width / 2 + 0.04); points.push([c.x + c.nx * o, c.z + c.nz * o, lerp(p.y, p.y1 ?? p.y, i / n) - 0.03]); } }
    }
    for (const c of COURTS) {
      const xs = c.area.map((p) => p[0]), zs = c.area.map((p) => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.2) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.2) if (pointInPolygon(x, z, c.area)) points.push([x, z, c.y - 0.03]);
      c.area.forEach(([ax, az], i) => { const [bx, bz] = c.area[(i + 1) % c.area.length], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15); for (let k = 0; k < n; k++) points.push([lerp(ax, bx, k / n), lerp(az, bz, k / n), c.y - 0.03]); });
    }
    const near = points.filter(([x, z]) => x > X[0] && x < X.at(-1) && z > Z[0] && z < Z.at(-1)).map(([x, z, top]) => {
      const k = X.findIndex((v) => v > x) - 1, l = Z.findIndex((v) => v > z) - 1, u = (x - X[k]) / (X[k + 1] - X[k]), v = (z - Z[l]) / (Z[l + 1] - Z[l]), n = l * W + k;
      return { top, at: u + v <= 1 ? [[n, 1 - u - v], [n + 1, u], [n + W, v]] : [[n + W + 1, u + v - 1], [n + W, 1 - u], [n + 1, 1 - v]] };
    });
    for (let pass = 0; pass < 12; pass++) for (const { top, at } of near) {
      const over = at.reduce((a, [n, w]) => a + y[n] * w, 0) - top; if (over <= 0) continue;
      const sum = at.reduce((a, [, w]) => a + w * w, 0); for (const [n, w] of at) y[n] -= (over * w) / sum;
    }
  }

  const patches = Object.entries(SHAPED).map(([id, poly]) => {
    const span = (arr, k) => { const v = poly.map((p) => p[k]), a = Math.min(...v), b = Math.max(...v); return [arr.findIndex((q) => q > a) - 1, arr.findIndex((q) => q > b)]; };
    const [i0, i1] = span(xs, 0), [j0, j1] = span(zs, 1), cols = i1 - i0, rows = j1 - j0, on = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) on[j * cols + i] = pointInPolygon((xs[i0 + i] + xs[i0 + i + 1]) / 2, (zs[j0 + j] + zs[j0 + j + 1]) / 2, poly) ? 1 : 0;
    const isOn = (i, j) => i >= 0 && j >= 0 && i < cols && j < rows && on[j * cols + i] === 1;
    const fine = (arr, first, cells) => Array.from({ length: cells * N + 1 }, (_, k) => { const i = Math.min(Math.floor(k / N), cells - 1); return lerp(arr[first + i], arr[first + i + 1], k / N - i); });
    const X = fine(xs, i0, cols), Z = fine(zs, j0, rows), W = X.length, H = Z.length, y = new Float32Array(W * H), fixed = new Uint8Array(W * H);
    for (let l = 0; l < H; l++) for (let k = 0; k < W; k++) {
      const n = l * W + k, i = Math.min(Math.floor(k / N), cols - 1), j = Math.min(Math.floor(l / N), rows - 1);
      // start from the coarse terrain, exactly on its triangles, so that no gap opens along the edge of the outline
      const u = k / N - i, v = l / N - j, h = (a, b) => heights[(j0 + j + b) * nx + i0 + i + a];
      y[n] = u + v <= 1 ? h(0, 0) + u * (h(1, 0) - h(0, 0)) + v * (h(0, 1) - h(0, 0)) : h(1, 1) + (1 - u) * (h(0, 1) - h(1, 1)) + (1 - v) * (h(1, 0) - h(1, 1));
      const a = Math.ceil(k / N) - 1, b = Math.ceil(l / N) - 1; // the cells that meet here: a, a + 1 (the same one unless k is a multiple of N)
      const inside = [a, k % N ? a : a + 1].every((p) => [b, l % N ? b : b + 1].every((q) => isOn(p, q)));
      const g = inside ? given(id, X[k], Z[l]) : y[n];
      if (g !== null) { y[n] = g; fixed[n] = 1; }
    }
    for (let pass = 0; pass < 900; pass++) for (let l = 1; l < H - 1; l++) for (let k = 1 + ((l + pass) & 1); k < W - 1; k += 2) { const n = l * W + k; if (!fixed[n]) y[n] += 1.82 * ((y[n - 1] + y[n + 1] + y[n - W] + y[n + W]) / 4 - y[n]); }
    clearWalks({ X, Z, W, y });
    for (let j = 1; j < rows; j++) for (let i = 1; i < cols; i++) if (isOn(i, j) || isOn(i - 1, j) || isOn(i, j - 1) || isOn(i - 1, j - 1)) heights[(j0 + j) * nx + i0 + i] = y[j * N * W + i * N];
    return { id, i0, j0, cols, rows, N, W, H, X, Z, y, isOn };
  });
  const patchOf = (i, j) => patches.find((p) => p.isOn(i - p.i0, j - p.j0)) ?? null;
  const slope = (x, z) => { // the ground without its terraces
    for (const p of patches) {
      if (x < p.X[0] || x >= p.X.at(-1) || z < p.Z[0] || z >= p.Z.at(-1)) continue;
      const k = p.X.findIndex((v) => v > x) - 1, l = p.Z.findIndex((v) => v > z) - 1;
      if (!p.isOn(Math.floor(k / N), Math.floor(l / N))) continue;
      const u = (x - p.X[k]) / (p.X[k + 1] - p.X[k]), v = (z - p.Z[l]) / (p.Z[l + 1] - p.Z[l]), h = (a, b) => p.y[(l + b) * p.W + k + a];
      return u + v <= 1 ? h(0, 0) + u * (h(1, 0) - h(0, 0)) + v * (h(0, 1) - h(0, 0)) : h(1, 1) + (1 - u) * (h(0, 1) - h(1, 1)) + (1 - v) * (h(1, 0) - h(1, 1));
    }
    return null;
  };
  const heightAt = (x, z) => [...COURTS, ...TERRACES].find((t) => pointInPolygon(x, z, t.area))?.y ?? slope(x, z); // on a paved place: its surface
  return { walks, footpath, patches, patchOf, heightAt, walls: terraceWalls(slope, walks) };
}

/** Cut a piece of ground ([[x, y, z], …], convex) along the outlines of the terraces: the parts outside keep their level, those inside get the terrace's. */
export function cutTerraces(piece) {
  let parts = [piece]; const done = [];
  for (const t of TERRACES) {
    const next = [];
    for (const part of parts) {
      let rest = part;
      for (let i = 0; i < 4 && rest.length; i++) {
        const [ax, az] = t.area[i], [bx, bz] = t.area[(i + 1) % 4], side = (p) => (bx - ax) * (p[2] - az) - (bz - az) * (p[0] - ax); // > 0 inside
        const inner = [], outer = [];
        rest.forEach((p, k) => {
          const q = rest[(k + 1) % rest.length], sp = side(p), sq = side(q);
          (sp >= 0 ? inner : outer).push(p);
          if (sp * sq < 0) { const f = sp / (sp - sq), m = [0, 1, 2].map((c) => lerp(p[c], q[c], f)); inner.push(m); outer.push(m); }
        });
        if (outer.length > 2) next.push(outer);
        rest = inner.length > 2 ? inner : [];
      }
      if (rest.length) done.push(rest.map(([x, , z]) => [x, t.y, z]));
    }
    parts = next;
  }
  return [...done, ...parts];
}

/**
 * The low walls round the terraces, in runs that stop where a walk goes through: { x, z, nx, nz, low, high } about every half
 * metre. n points away from the terrace; low and high: the ground on the wall's two sides, lower and higher. Where two
 * terraces meet, the higher one has the wall.
 */
function terraceWalls(slope, walks) {
  const runs = [];
  for (const t of TERRACES) for (let e = 0; e < 4; e++) {
    const [ax, az] = t.area[e], [bx, bz] = t.area[(e + 1) % 4], len = Math.hypot(bx - ax, bz - az), nx = (bz - az) / len, nz = -(bx - ax) / len;
    const at = (d) => {
      const x = lerp(ax, bx, d / len), z = lerp(az, bz, d / len), next = TERRACES.find((o) => o !== t && pointInPolygon(x + nx * 0.05, z + nz * 0.05, o.area)), y = next?.y ?? slope(x, z);
      const open = (next && next.y > t.y) || walks.some((w) => onWalk(w, x, z).d < w.def.width / 2) || COURTS.some((c) => Math.abs(c.y - t.y) < 0.2 && pointInPolygon(x + nx * 0.02, z + nz * 0.02, c.area));
      return { x, z, nx, nz, low: Math.min(t.y, y), high: Math.max(t.y, y), open };
    };
    const n = Math.round(len / 0.05); let from = null;
    const end = (to) => {
      if (from !== null && to - from > 0.3) {
        const m = Math.max(1, Math.round((to - from) / 0.5)), run = Array.from({ length: m + 1 }, (_, i) => at(lerp(from, to, i / m)));
        if (to - from < 2.5) { // a short piece gets a straight top
          const straight = (i) => lerp(run[0].high, run[m].high, i / m), more = Math.max(...run.map((p, i) => p.high - straight(i)));
          run.map((p, i) => straight(i) + more).forEach((y, i) => (run[i].high = y));
        }
        runs.push(run);
      }
      from = null;
    };
    for (let i = 0; i <= n; i++) { const d = (len * i) / n, o = at(d).open; if (o) end(d); else from ??= d; }
    end(len);
  }
  return runs;
}
