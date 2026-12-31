import * as THREE from 'three';
import { SPOT_LEVELS, PADS, SITE_BOUNDARY, TERRAIN, ROADS, toY } from './layout.js';
import { fbm, lerp, clamp, smoothstep, signedDistToPolygon, distToSegment, samplePath, SegmentIndex } from './geom.js';
import { shapeGardens, cutTerraces } from './gardens.js';
import { M } from './materials.js';

// ---------- 1. base elevation from spot levels (plane fit + Gaussian residuals) ----------
function solve3(A, b) {
  const m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]; }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}
const plane = (() => {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  for (const [x, z, e] of SPOT_LEVELS) {
    const v = [1, x, z];
    for (let i = 0; i < 3; i++) { b[i] += v[i] * e; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; }
  }
  return solve3(A, b);
})();
const planeAt = (x, z) => plane[0] + plane[1] * x + plane[2] * z;
const residuals = SPOT_LEVELS.map(([x, z, e]) => [x, z, e - planeAt(x, z)]);
const SIGMA2 = 2 * 34 * 34;

function baseElevation(x, z) {
  const r = Math.hypot(x - 15, z);
  const s = r > 170 ? 170 / r : 1; // stop the regional slope from running away beyond the site
  let e = planeAt(15 + (x - 15) * s, z * s);
  let sw = 0, sr = 0;
  for (const [px, pz, res] of residuals) {
    const w = Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / SIGMA2);
    sw += w; sr += w * res;
  }
  e += sr / (sw + 0.05);
  const out = Math.max(0, signedDistToPolygon(x, z, SITE_BOUNDARY));
  e += fbm(x / 45, z / 45) * 1.2;
  e += fbm(x / 120 + 7, z / 120 - 3, 5) * Math.min(30, out * 0.09);
  e += Math.max(0, r - 300) * 0.16; // distant hills frame the valley
  return e;
}

// ---------- 2. graded pads + 3. road network (smoothed longitudinal profile) ----------
/**
 * Lead a road through other points between two of its samples (layout.js, `bend`). The number of samples stays the same, so
 * everything counted along the road (centre dashes, parking bays, lamps) stays where it was beyond the two ends.
 */
function bendRoad(samples, { from, to, points }) {
  const xz = (i) => [samples[i].x, samples[i].z], ends = [samples[from], samples[to]].map((s) => ({ ...s }));
  const { samples: fine } = samplePath([xz(from - 1), xz(from), ...points, xz(to), xz(to + 1)], false, 0.05);
  const nearest = (s) => fine.reduce((a, b, i) => (Math.hypot(b.x - s.x, b.z - s.z) < Math.hypot(fine[a].x - s.x, fine[a].z - s.z) ? i : a), 0);
  const a = nearest(ends[0]), b = nearest(ends[1]);
  for (let i = from + 1; i < to; i++) {
    const p = fine[Math.round(a + ((b - a) * (i - from)) / (to - from))];
    Object.assign(samples[i], { x: p.x, z: p.z, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz });
  }
}
/**
 * The graded ground for one set of roads and pads: road samples, the nearest-road query and the final elevation.
 * The site itself uses ROADS and PADS (the exports below). Others are made of the layout as it was before the gardens
 * (buildSite.js) and before Plan 3 (legacy.js).
 */
export function makeGround(roads, pads) {
  /** How strongly a pad holds the ground at (x, z): 1 on the pad, easing to 0 over its falloff. */
  const padWeight = (p, x, z) => {
    const dx = x - p.c[0], dz = z - p.c[1];
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const q = Math.hypot(lx / p.rx, lz / p.rz);
    const dist = Math.max(0, (q - 1) * Math.min(p.rx, p.rz));
    return 1 - smoothstep(0, p.falloff, dist);
  };
  function padded(x, z) {
    let e = baseElevation(x, z);
    for (const p of pads) e = lerp(e, p.elev, padWeight(p, x, z));
    return e;
  }
  // "firm" pads are paved areas that roads run onto (the turning head). An ordinary pad only shapes the ground
  // under a road's smoothed profile; a firm pad also pulls the road profiles, and the ground beside those roads,
  // onto its own level, so the roads arrive flush with it instead of above or below it.
  const firm = pads.filter((p) => p.firm);
  const settle = (e, x, z) => { for (const p of firm) e = lerp(e, p.elev, padWeight(p, x, z)); return e; };

  const roadIndex = new SegmentIndex(8, 22);
  const roadData = roads.map((def) => {
    const { samples, length } = samplePath(def.points, !!def.closed, 2);
    const n = samples.length, wrap = !!def.closed;
    const at = (i) => samples[wrap ? (i + n) % n : clamp(i, 0, n - 1)];
    for (const s of samples) s.h = padded(s.x, s.z);
    for (let pass = 0; pass < 6; pass++) {
      const hs = samples.map((_, i) => { let a = 0; for (let k = -4; k <= 4; k++) a += at(i + k).h; return a / 9; });
      samples.forEach((s, i) => (s.h = hs[i]));
    }
    for (const s of samples) s.h = settle(s.h, s.x, s.z);
    if (def.bend) bendRoad(samples, def.bend); // keeps the levels, so that the road beyond the bend does not change
    const hw = def.width / 2;
    const park = (side) => def.parking?.[side];
    for (const s of samples) {
      const sideOk = (side, sign) => {
        const p = park(side); if (!p) return false;
        const cx = s.x + sign * s.nx * (hw + 2.75), cz = s.z + sign * s.nz * (hw + 2.75);
        return p === true ? true : p(cx, cz);
      };
      s.parkL = sideOk('left', 1); s.parkR = sideOk('right', -1);
      s.hl = hw + (s.parkL ? 5.5 : 0); s.hr = hw + (s.parkR ? 5.5 : 0);
    }
    for (const key of ['hl', 'hr']) { // taper parking widths; `squareBays(x, z)`: there the bays end square, within one sample
      const v = samples.map((s, i) => { if (def.squareBays?.(s.x, s.z)) return s[key]; let a = 0; for (let k = -2; k <= 2; k++) a += at(i + k)[key]; return a / 5; });
      samples.forEach((s, i) => (s[key] = v[i]));
    }
    const segCount = wrap ? n : n - 1;
    for (let i = 0; i < segCount; i++) {
      const a = samples[i], b = samples[(i + 1) % n];
      roadIndex.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, a, b, road: def });
    }
    return { def, samples, length };
  });

  // A road with `ramp: { to: <road id>, length }` starts on that road, which lies higher or lower: it keeps the other road's
  // level (a hair lower, as below) until its whole width has left it, and eases to its own level over this length.
  for (const { def, samples } of roadData) {
    const target = def.ramp && roadData.find((r) => r.def.id === def.ramp.to);
    if (!target) continue;
    const beyond = (x, z) => { const q = nearestOn(target, x, z); return q.d - q.extent; }, hw = def.width / 2;
    for (const s of samples) {
      const d = Math.min(...[-hw, 0, hw].map((o) => beyond(s.x + s.nx * o, s.z + s.nz * o)));
      if (d < def.ramp.length) s.h = lerp(nearestOn(target, s.x, s.z).h - 0.03, s.h, smoothstep(0, def.ramp.length, d));
    }
  }

  // A road with `joins: <road id>` merges into that road: where the two run within a few metres of each other it
  // takes the other road's level (a hair lower, so the two surfaces do not flicker), easing back to its own
  // profile further away. Without this each road keeps its own smoothed profile and one ends up above the other.
  for (const { def, samples } of roadData) {
    const target = def.joins && roadData.find((r) => r.def.id === def.joins);
    if (!target) continue;
    const ts = target.samples;
    for (const s of samples) {
      let d = Infinity, h = 0;
      for (let i = 0; i < ts.length - 1; i++) {
        const r = distToSegment(s.x, s.z, ts[i].x, ts[i].z, ts[i + 1].x, ts[i + 1].z);
        if (r.d < d) { d = r.d; h = lerp(ts[i].h, ts[i + 1].h, r.t); }
      }
      s.h = lerp(s.h, h - 0.03, 1 - smoothstep(6, 14, d));
    }
  }

  /** True if (x, z) lies on the paved surface (grown by margin) of a road other than `def`. Footpaths do not count. */
  function covered(x, z, def, margin = 0) {
    for (const seg of roadIndex.around(x, z)) {
      if (seg.road === def || seg.road.surface === 'path') continue;
      const { a, b } = seg, r = distToSegment(x, z, a.x, a.z, b.x, b.z);
      const cx = lerp(a.x, b.x, r.t), cz = lerp(a.z, b.z, r.t);
      const left = (x - cx) * lerp(a.nx, b.nx, r.t) + (z - cz) * lerp(a.nz, b.nz, r.t) > 0;
      if (r.d < (left ? lerp(a.hl, b.hl, r.t) : lerp(a.hr, b.hr, r.t)) + margin) return true;
    }
    return false;
  }

  /** Query nearest road: distance, profile height and paved half-extent on that side. */
  function roadQuery(x, z) {
    const q = roadIndex.nearest(x, z);
    if (!q) return null;
    const { a, b } = q.seg;
    const t = q.t;
    const cx = lerp(a.x, b.x, t), cz = lerp(a.z, b.z, t);
    const nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t);
    const left = (x - cx) * nx + (z - cz) * nz > 0;
    return { d: q.d, h: lerp(a.h, b.h, t), extent: left ? lerp(a.hl, b.hl, t) : lerp(a.hr, b.hr, t), road: q.seg.road };
  }

  // A road with `banksTo: <road id>` runs close beside that road at a different level (the parking drive above the
  // access road). Normally the ground takes the level of the nearest road, which leaves a cliff one grid cell wide
  // half-way between the two. Between such a pair the ground instead slopes evenly from one kerb to the other.
  const bankOf = new Map();
  for (const r of roadData) {
    const o = r.def.banksTo && roadData.find((t) => t.def.id === r.def.banksTo);
    if (o) { bankOf.set(r.def, o); bankOf.set(o.def, r); }
  }
  /** Nearest point of one road: its position, distance, level and paved half-extent on that side. */
  function nearestOn({ samples }, x, z) {
    let best = null;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i], b = samples[i + 1], r = distToSegment(x, z, a.x, a.z, b.x, b.z);
      if (!best || r.d < best.d) best = { d: r.d, t: r.t, a, b };
    }
    const { a, b, t, d } = best, px = lerp(a.x, b.x, t), pz = lerp(a.z, b.z, t);
    const left = (x - px) * lerp(a.nx, b.nx, t) + (z - pz) * lerp(a.nz, b.nz, t) > 0;
    return { d, px, pz, h: lerp(a.h, b.h, t), extent: left ? lerp(a.hl, b.hl, t) : lerp(a.hr, b.hr, t) };
  }

  /** Final graded elevation in real metres. */
  function elevationAt(x, z) {
    const e = padded(x, z);
    const q = roadQuery(x, z);
    if (!q) return e;
    const flat = q.extent + (q.road.surface === 'path' ? 0.4 : 1.2);
    let w = 1 - smoothstep(flat, flat + (q.road.surface === 'path' ? 3 : 8), q.d), h = q.h;
    const pair = bankOf.get(q.road);
    if (pair) {
      const mine = nearestOn(roadData.find((r) => r.def === q.road), x, z), other = nearestOn(pair, x, z);
      const g1 = Math.max(0, mine.d - mine.extent - 0.7), g2 = Math.max(0, other.d - other.extent - 0.7); // from each kerb
      const between = (mine.px - x) * (other.px - x) + (mine.pz - z) * (other.pz - z) < 0;
      if (between && g1 > 0 && g1 + g2 < 16) {
        const k = 1 - smoothstep(10, 16, g1 + g2); // only where the strip between them is narrow
        h = lerp(h, lerp(mine.h, other.h, g1 / (g1 + g2)), k);
        w = Math.max(w, k);
      }
    }
    return settle(lerp(e, h, w), x, z);
  }
  return { roadData, roadQuery, elevationAt, covered };
}
export const { roadData, roadQuery, elevationAt, covered } = makeGround(ROADS, PADS);
/** Is (x, z) on a road: on its asphalt, in a parking bay, or within `margin` metres beside them (the kerb is 0.7 m wide)? */
export const onRoad = (x, z, margin = 0) => { const q = roadQuery(x, z); return !!q && q.d < q.extent + margin; };

// ---------- 4. terrain mesh on a non-uniform grid ----------
function axis([a, b], step, outer, segs) {
  const arr = [];
  for (let i = 0; i < segs; i++) arr.push(a - (a + outer) * ((segs - i) / segs) ** 1.7);
  const n = Math.round((b - a) / step);
  for (let i = 0; i <= n; i++) arr.push(a + ((b - a) * i) / n);
  for (let i = 1; i <= segs; i++) arr.push(b + (outer - b) * (i / segs) ** 1.7);
  return arr;
}

/**
 * Ground heights (exported Y) on the terrain grid, and an exact lookup that matches the mesh triangulation.
 * shape(xs, zs, heights): gives a part of the ground another shape (gardens.js).
 */
export function heightField(elevation, shape = null) {
  const xs = axis(TERRAIN.innerX, TERRAIN.step, TERRAIN.outer, TERRAIN.outerSegs);
  const zs = axis(TERRAIN.innerZ, TERRAIN.step, TERRAIN.outer, TERRAIN.outerSegs);
  const nx = xs.length, nz = zs.length, heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) heights[j * nx + i] = toY(elevation(xs[i], zs[j]));
  const gardens = shape?.(xs, zs, heights);
  const find = (arr, v) => { let lo = 0, hi = arr.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const heightAt = (x, z) => {
    const shaped = gardens?.heightAt(x, z); if (shaped !== undefined && shaped !== null) return shaped;
    const i = find(xs, x), j = find(zs, z);
    const u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), v = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
    const ha = heights[j * nx + i], hb = heights[j * nx + i + 1], hc = heights[(j + 1) * nx + i], hd = heights[(j + 1) * nx + i + 1];
    return u + v <= 1 ? ha + u * (hb - ha) + v * (hc - ha) : hd + (1 - u) * (hc - hd) + (1 - v) * (hb - hd);
  };
  return { xs, zs, heights, heightAt, gardens };
}

export function buildTerrain() {
  const { xs, zs, heights, heightAt, gardens } = heightField(elevationAt, (...grid) => shapeGardens({ roadData, roadQuery }, ...grid));
  const nx = xs.length, nz = zs.length, pos = [], idx = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.push(xs[i], heights[j * nx + i], zs[j]);
  // Where the gardens are, a cell is cut into 3 x 3 smaller ones and along the walls of the terraces; its neighbours get the
  // extra corners on their common edges, so that no gap opens between them.
  const key = (x, y, z) => `${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`, corners = new Map();
  for (let k = 0; k < pos.length; k += 3) corners.set(key(pos[k], pos[k + 1], pos[k + 2]), k / 3);
  const corner = (p) => { let k = corners.get(key(...p)); if (k === undefined) { corners.set(key(...p), (k = pos.length / 3)); pos.push(...p); } return k; };
  const fan = (ring) => { for (let k = 1; k < ring.length - 1; k++) { const [a, b, c] = [ring[0], ring[k], ring[k + 1]].map(corner); if (a !== b && b !== c && c !== a) idx.push(a, b, c); } };
  const fine = (p, i, j) => { // corners of the smaller cells: at(k, l), k and l from 0 to 3
    const n = p.N, k0 = (i - p.i0) * n, l0 = (j - p.j0) * n;
    return (k, l) => [p.X[k0 + k], p.y[(l0 + l) * p.W + k0 + k], p.Z[l0 + l]];
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1, patch = gardens.patchOf(i, j);
    if (patch) {
      const at = fine(patch, i, j);
      for (let l = 0; l < patch.N; l++) for (let k = 0; k < patch.N; k++) for (const tri of [[at(k, l), at(k, l + 1), at(k + 1, l)], [at(k + 1, l), at(k, l + 1), at(k + 1, l + 1)]]) for (const part of cutTerraces(tri)) fan(part);
      continue;
    }
    const next = [[-1, 0], [0, 1], [1, 0], [0, -1]].map(([di, dj]) => gardens.patchOf(i + di, j + dj)); // west, south, east, north
    if (!next.some(Boolean)) { idx.push(a, cc, b, b, cc, d); continue; }
    const at = (k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]], ring = [];
    [a, cc, d, b].forEach((from, side) => { // counter-clockwise from above: west, south, east and north edge
      ring.push(at(from));
      const p = next[side]; if (!p) return;
      const [di, dj] = [[-1, 0], [0, 1], [1, 0], [0, -1]][side], q = fine(p, i + di, j + dj), n = p.N;
      for (let k = 1; k < n; k++) ring.push([q(n, k), q(k, 0), q(0, n - k), q(n - k, n)][side]);
    });
    const [pb, pc] = [at(b), at(cc)], mid = [0, 1, 2].map((k) => (pb[k] + pc[k]) / 2); // on the cell's diagonal: its surface stays the same
    ring.forEach((p, k) => fan([mid, p, ring[(k + 1) % ring.length]]));
  }

  const col = new Uint8Array(pos.length);
  const lawnA = new THREE.Color(0x6c8b3d), lawnB = new THREE.Color(0x4d6e2f), lawnDry = new THREE.Color(0x8a8a4c);
  const forestA = new THREE.Color(0x24381a), forestB = new THREE.Color(0x385229);
  const verge = new THREE.Color(0x7c8153), dirt = new THREE.Color(0x8b6a49);
  const c = new THREE.Color(), c2 = new THREE.Color();
  for (let k = 0; k < pos.length; k += 3) {
    const x = pos[k], z = pos[k + 2];
    const sd = signedDistToPolygon(x, z, SITE_BOUNDARY);
    const n1 = fbm(x / 9, z / 9, 3) * 0.5 + 0.5, n2 = fbm(x / 40 + 3, z / 40, 3) * 0.5 + 0.5;
    c.copy(lawnA).lerp(lawnB, clamp(n1 * 0.7 + n2 * 0.5 - 0.1, 0, 1));
    // natural mottling: broad dry patches + fine speckle
    const n3 = fbm(x / 17 - 9, z / 17 + 4, 4) * 0.5 + 0.5;
    c.lerp(lawnDry, smoothstep(0.58, 0.82, n3) * 0.45);
    c.multiplyScalar(0.92 + 0.16 * (fbm(x / 2.3, z / 2.3, 2) * 0.5 + 0.5));
    c2.copy(forestA).lerp(forestB, clamp(n1 * 0.6 + n2 * 0.4, 0, 1));
    c.lerp(c2, smoothstep(-1.5, 3, sd));
    if (sd < 0) {
      const q = roadQuery(x, z);
      if (q) {
        // road edge: trodden earth right beside the kerb, thinning grass further out, with an uneven width
        const ragged = fbm(x / 5 + 2, z / 5 - 6, 2) * 1.2;
        c.lerp(verge, 0.4 * (1 - smoothstep(q.extent, q.extent + 3.6 + ragged, q.d)));
        c.lerp(dirt, 0.55 * (1 - smoothstep(q.extent + 0.5, q.extent + 2.2 + ragged, q.d)));
      }
    }
    col.set([c.r * 255 + 0.5, c.g * 255 + 0.5, c.b * 255 + 0.5], k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, M.terrain);
  mesh.name = 'Terrain';
  mesh.userData = { receiveShadow: true, ground: true };

  return { mesh, heightAt, gardens };
}

/**
 * Bakes soft ground shading into the terrain vertex colours (works on every device, no runtime cost):
 * darker under tree canopies and in a band around building footprints.
 * occluders: [{x, z, r}] canopies; footprints: obstacles from structures.js ({x,z,r} or {x,z,hx,hz,rot}).
 */
export function bakeGroundShade(mesh, occluders, footprints = []) {
  const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
  const cell = 8, grid = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  for (const o of occluders) {
    const k = key(Math.floor(o.x / cell), Math.floor(o.z / cell));
    let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(o);
  }
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v);
    if (Math.abs(x - 15) > 290 || Math.abs(z) > 290) continue;
    let light = 1;
    const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const a = grid.get(key(i, j)); if (!a) continue;
      for (const o of a) {
        const d = Math.hypot(x - o.x, z - o.z) / o.r;
        if (d < 1.3) light *= 1 - 0.3 * (1 - smoothstep(0.45, 1.3, d));
      }
    }
    for (const f of footprints) {
      let d; // distance outside the footprint (<= 0 inside)
      if (f.r !== undefined) d = Math.hypot(x - f.x, z - f.z) - f.r;
      else {
        const dx = x - f.x, dz = z - f.z, c = Math.cos(f.rot), s = Math.sin(f.rot);
        const lx = Math.abs(dx * c - dz * s) - f.hx, lz = Math.abs(dx * s + dz * c) - f.hz;
        d = Math.max(lx, lz);
      }
      if (d < 3) light *= 1 - 0.2 * (1 - smoothstep(-1, 3, d));
    }
    light = Math.max(0.55, light);
    if (light < 0.999) col.setXYZ(v, col.getX(v) * light, col.getY(v) * light, col.getZ(v) * light);
  }
  col.needsUpdate = true;
}
