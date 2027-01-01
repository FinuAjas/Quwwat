// Small corrections of the project's model that need no new light. Used by export_site.mjs. Metres; x east, y up, z south.
import { heights } from './road_ramps.mjs';

/** Corners of all triangles of a part, one after the other, as `heights` in road_ramps.mjs wants them. */
export const cornersOf = (pos, idx) => { const out = new Float64Array(idx.length * 3); idx.forEach((i, k) => out.set(pos.subarray(i * 3, i * 3 + 3), k * 3)); return out; };

/** Which piece of a part every triangle belongs to. Points at the same place count as one. */
function pieces(pos, idx) {
  const at = new Map(), up = [], find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  const point = Uint32Array.from({ length: pos.length / 3 }, (_, i) => { const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c] * 500)).join(); if (!at.has(k)) { at.set(k, up.length); up.push(up.length); } return at.get(k); });
  for (let t = 0; t < idx.length; t += 3) for (const k of [1, 2]) up[find(point[idx[t + k]])] = find(point[idx[t]]);
  return Uint32Array.from({ length: idx.length / 3 }, (_, t) => find(point[idx[t * 3]]));
}

/** Window sills that sank into the lower roof in front of them: no light got there, and all one saw was a black line on the tiles. They go. `top` = heights between which their upper sides lie. */
export function sunkenSills(pos, idx, light, { top: [low, high], dark = 0.05 }) {
  const of = pieces(pos, idx), all = new Map();
  for (let k = 0; k < idx.length; k++) { const t = of[Math.floor(k / 3)], i = idx[k] * 3, o = all.get(t) ?? { top: -99, light: 0, n: 0 }; o.top = Math.max(o.top, pos[i + 1]); o.light += (light[i] + light[i + 1] + light[i + 2]) / 3; o.n++; all.set(t, o); }
  const gone = new Set([...all].filter(([, o]) => o.top > low && o.top < high && o.light / o.n < dark).map(([t]) => t));
  return { idx: idx.filter((_, k) => !gone.has(of[Math.floor(k / 3)])), gone: gone.size };
}

/** Where a straight way from `a` to `b` (x, z) first meets an upright face of a part, or null. */
export function crossing(pos, idx) {
  const cells = new Map(), key = (i, j) => i * 65536 + j;
  for (let t = 0; t < idx.length; t += 3) {
    const p = [0, 1, 2].map((k) => [pos[idx[t + k] * 3], pos[idx[t + k] * 3 + 2]]); let far = 0, s = null;
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const d = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]); if (d > far) { far = d; s = [...p[i], ...p[j]]; } }
    if (far < 0.05 || Math.abs((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])) > far * 0.004) continue; // seen from above an upright face is a line
    for (let i = Math.floor(Math.min(s[0], s[2]) / 4); i <= Math.floor(Math.max(s[0], s[2]) / 4); i++) for (let j = Math.floor(Math.min(s[1], s[3]) / 4); j <= Math.floor(Math.max(s[1], s[3]) / 4); j++) { const c = key(i, j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(s); }
  }
  return (a, b) => {
    const d = [b[0] - a[0], b[1] - a[1]]; let first = 2;
    for (let i = Math.floor(Math.min(a[0], b[0]) / 4); i <= Math.floor(Math.max(a[0], b[0]) / 4); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / 4); j <= Math.floor(Math.max(a[1], b[1]) / 4); j++) for (const s of cells.get(key(i, j)) ?? []) {
      const e = [s[2] - s[0], s[3] - s[1]], n = d[0] * e[1] - d[1] * e[0]; if (Math.abs(n) < 1e-9) continue;
      const u = ((s[0] - a[0]) * e[1] - (s[1] - a[1]) * e[0]) / n, v = ((s[0] - a[0]) * d[1] - (s[1] - a[1]) * d[0]) / n; if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && u < first) first = u;
    }
    return first > 1 ? null : [a[0] + d[0] * first, a[1] + d[1] * first];
  };
}

/** Steps and plinths whose lower edge hangs above the land (one could look under the veranda): their fronts go on down into the ground. */
export function footDown(pos, nor, uv, idx, land, { below, deep = 0.06 }) {
  const lowest = new Map(), key = (i) => `${Math.round(pos[i * 3] * 200)},${Math.round(pos[i * 3 + 2] * 200)}`, side = new Set(); let moved = 0;
  for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].every((k) => Math.abs(nor[idx[t + k] * 3 + 1]) < 0.3)) for (const k of [0, 1, 2]) side.add(idx[t + k]);
  for (const i of side) { const k = key(i); lowest.set(k, Math.min(lowest.get(k) ?? 99, pos[i * 3 + 1])); }
  for (const i of side) {
    const y = pos[i * 3 + 1]; if (y > below || y > lowest.get(key(i)) + 0.004) continue;
    const g = land(pos[i * 3], pos[i * 3 + 2]); if (g === null || y < g + 0.02) continue;
    pos[i * 3 + 1] = g - deep; uv[i * 2 + 1] -= y - g + deep; moved++;
  }
  return moved;
}

/**
 * The barrier at the south gate. In the model its post stood below the level of the road, and its arm leant away from it. This one stands on the
 * far side of the kerb by the cabin: a housing with a cap, the arm with its stripes raised, and the counterweight. `light` = sky and bounced light
 * from six sides (x+, x-, y+, y-, z+, z-), as computed for the old one.
 */
export function barrier({ at: [X, Y, Z], light, tilt = 74 }) {
  const out = { pos: [], nor: [], uv: [], col: [], light: [], idx: [] }, a = tilt * Math.PI / 180, along = [-Math.cos(a), Math.sin(a), 0], across = [Math.sin(a), Math.cos(a), 0], deep = [0, 0, 1];
  const RED = [0.46, 0.028, 0.018], WHITE = [0.72, 0.70, 0.66], GREY = [0.42, 0.42, 0.39], DARK = [0.035, 0.038, 0.042], STONE = [0.27, 0.25, 0.21];
  const shine = (n) => [0, 1, 2].map((c) => n.reduce((s, v, k) => s + v * v * light[k * 2 + (v < 0 ? 1 : 0)][c], 0));
  /** A beam from `from` to `to`, half sizes across it at both ends; u, v = the two directions across. */
  function beam(from, to, u, v, [u0, v0], [u1, v1], colour) {
    const point = (p, a, b) => p.map((x, k) => x + u[k] * a + v[k] * b), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], A = C.map(([s, t]) => point(from, s * u0, t * v0)), B = C.map(([s, t]) => point(to, s * u1, t * v1));
    const faces = [[A[0], A[1], A[2], A[3]], [B[0], B[1], B[2], B[3]], ...[0, 1, 2, 3].map((k) => [A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]])], mid = [0, 1, 2].map((k) => (from[k] + to[k]) / 2);
    for (const q of faces) {
      const d = (i, j) => q[i].map((x, k) => x - q[j][k]), e = d(1, 0), f = d(3, 0); let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n); n = n.map((x) => x / l);
      const turned = n.reduce((s, x, k) => s + x * (q[0][k] + q[2][k] - 2 * mid[k]), 0) < 0; if (turned) n = n.map((x) => -x);
      const i = out.pos.length / 3; for (const [k, p] of q.entries()) { out.pos.push(...p); out.nor.push(...n); out.uv.push(...[k === 1 || k === 2 ? Math.hypot(...e) : 0, k > 1 ? Math.hypot(...f) : 0].map((d) => 0.4 + d * 0.06)); /* smooth paint: hardly any grain */ out.col.push(...colour); out.light.push(...shine(n)); }
      out.idx.push(...(turned ? [i, i + 2, i + 1, i, i + 3, i + 2] : [i, i + 1, i + 2, i, i + 2, i + 3]));
    }
  }
  const upright = (x, z, y0, y1, a, b, colour) => beam([x, y0, z], [x, y1, z], [1, 0, 0], deep, [a, b], [a, b], colour);
  upright(X, Z, Y - 0.12, Y + 0.03, 0.24, 0.27, STONE); upright(X, Z, Y + 0.03, Y + 0.80, 0.165, 0.195, GREY); upright(X, Z, Y + 0.80, Y + 0.88, 0.167, 0.197, RED); upright(X, Z, Y + 0.88, Y + 1.02, 0.165, 0.195, GREY); upright(X, Z, Y + 1.02, Y + 1.07, 0.19, 0.22, DARK);
  const z = Z - 0.195 - 0.075, pivot = [X - 0.02, Y + 0.72, z], on = (s) => pivot.map((v, k) => v + along[k] * s), LONG = 4.3, N = 10, half = (s) => [0.055 - 0.018 * Math.max(s, 0) / LONG, 0.026 - 0.006 * Math.max(s, 0) / LONG];
  beam([pivot[0], pivot[1], Z - 0.15], [pivot[0], pivot[1], z - 0.035], [1, 0, 0], [0, 1, 0], [0.085, 0.085], [0.085, 0.085], DARK); // what it turns on
  beam(on(-0.46), on(-0.16), across, deep, [0.10, 0.045], [0.10, 0.045], DARK); beam(on(-0.17), on(0), across, deep, half(0), half(0), WHITE);
  for (let k = 0; k < N; k++) beam(on(LONG * k / N), on(LONG * (k + 1) / N), across, deep, half(LONG * k / N), half(LONG * (k + 1) / N), k % 2 ? WHITE : RED);
  return { n: out.pos.length / 3, pos: new Float32Array(out.pos), nor: new Float32Array(out.nor), uv: new Float32Array(out.uv), col: new Float32Array(out.col), light: new Float32Array(out.light), rnd: new Float32Array(out.pos.length / 3).fill(0.5), idx: new Uint32Array(out.idx) };
}

/**
 * The sheets of asphalt do not quite meet everywhere: through a gap as wide as a finger, or under an edge that lies a little higher, the red earth below showed as
 * a bright line. Narrow strips just under the two edges close such gaps. `road` = corners of all its triangles. Returns { p, n, f } and `lines`, along which two sheets meet (pack_light.py).
 */
export function closeGaps(road, { widest = 0.06, step = 0.08, every = 0.1, under = 0.004 } = {}) {
  const height = heights(road), name = (p) => p.map((v) => Math.round(v * 500)).join(), edges = new Map(), out = { p: [], n: [], f: [], lines: [], length: 0 };
  for (let t = 0; t < road.length; t += 9) {
    const c = [0, 3, 6].map((k) => [road[t + k], road[t + k + 1], road[t + k + 2]]);
    for (const [i, j, o] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) { const k = [name(c[i]), name(c[j])].sort().join('|'); edges.set(k, edges.has(k) ? null : [c[i], c[j], c[o]]); }
  }
  const face = (a, b, c) => { const [A, B, C] = [a, b, c].map((i) => out.p[i]), up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); out.f.push(up > 0 ? [a, b, c] : [a, c, b]); };
  for (const e of edges.values()) {
    if (!e) continue; const [a, b, o] = e, l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.02) continue;
    let w = [(b[2] - a[2]) / l, -(b[0] - a[0]) / l]; if (w[0] * (o[0] - a[0]) + w[1] * (o[2] - a[2]) > 0) w = [-w[0], -w[1]]; // away from the sheet
    const n = Math.max(1, Math.ceil(l / every)), row = Array.from({ length: n + 1 }, (_, i) => {
      const p = a.map((v, k) => v + (b[k] - v) * i / n); let gap = 0;
      for (let d = 0.003; d <= widest; d += 0.003) { const y = height(p[0] + w[0] * d, p[2] + w[1] * d); if (y === null) gap = d; else return Math.abs(y - p[1]) < step ? { p, y, gap: gap || (p[1] - y > 0.006 ? d : 0) } : { p }; }
      return { p };
    });
    for (let i = 0; i <= n; i++) {
      if (!row[i].gap) continue; let j = i; while (j < n && row[j + 1].gap) j++; // from here to there one can see between the two
      const wide = Math.max(...row.slice(i, j + 1).map((r) => r.gap)) + 0.025, k0 = Math.max(0, i - 1), k1 = Math.min(n, j + 1), at = out.p.length; out.length += (k1 - k0) * l / n;
      for (let k = k0; k <= k1; k++) { const { p, y = p[1] } = row[k]; out.p.push([p[0] - w[0] * 0.02, p[1] - under, p[2] - w[1] * 0.02], [p[0] + w[0] * wide, y - under, p[2] + w[1] * wide]); out.n.push([0, 1, 0], [0, 1, 0]); }
      for (let k = 0; k < k1 - k0; k++) { const q = at + k * 2; face(q, q + 1, q + 2); face(q + 1, q + 3, q + 2); }
      i = j;
    }
    if (row.filter((r) => r.y !== undefined).length > 1) out.lines.push([a, b].map((p) => p.map((v) => +v.toFixed(3))));
  }
  return out;
}

/**
 * Where one long edge of a mesh meets two short ones, rounding moves the point in the middle off the long edge, and daylight shines through the slit. Such points
 * become corners of the long edge's triangle as well. `pos` = points, `idx` = corners of the triangles; returns the new corners.
 */
export function stitch(pos, idx, reach = 0.05) {
  const at = (i) => pos.subarray(i * 3, i * 3 + 3), name = (i) => Array.from(at(i), (v) => Math.round(v * 1000)).join(); let I = [...idx], joined = 0;
  for (let round = 0; round < 6; round++) {
    const edges = new Map(), spots = new Map(), cell = (x, z) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`, seen = new Set(), more = [], gone = new Set();
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3], q = [name(a), name(b)].sort().join('|'); edges.set(q, edges.has(q) ? null : { a, b, c: I[t + (k + 2) % 3], t }); }
    const free = [...edges.values()].filter(Boolean);
    for (const e of free) for (const i of [e.a, e.b]) if (!seen.has(name(i))) { seen.add(name(i)); const [x, , z] = at(i), c = cell(x, z); (spots.get(c) ?? spots.set(c, []).get(c)).push(i); }
    for (const { a, b, c, t } of free) {
      if (gone.has(t)) continue; const A = at(a), B = at(b), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, on = [];
      for (let x = Math.floor((Math.min(A[0], B[0]) - reach) / 2); x <= Math.floor((Math.max(A[0], B[0]) + reach) / 2); x++) for (let z = Math.floor((Math.min(A[2], B[2]) - reach) / 2); z <= Math.floor((Math.max(A[2], B[2]) + reach) / 2); z++)
        for (const i of spots.get(`${x},${z}`) ?? []) {
          const P = at(i), s = ((P[0] - A[0]) * d[0] + (P[1] - A[1]) * d[1] + (P[2] - A[2]) * d[2]) / l2; if (s < 0.001 || s > 0.999) continue;
          const far = Math.hypot(...d.map((v, k) => A[k] + v * s - P[k])); if (far < reach && far * far < l2 * 0.02) on.push([s, i]);
        }
      if (!on.length) continue; gone.add(t); joined += on.length; const line = [a, ...on.sort((p, q) => p[0] - q[0]).map((p) => p[1]), b];
      for (let k = 0; k + 1 < line.length; k++) more.push(line[k], line[k + 1], c);
    }
    if (!more.length) break; const keep = []; for (let t = 0; t < I.length; t += 3) if (!gone.has(t)) keep.push(I[t], I[t + 1], I[t + 2]); I = keep.concat(more);
  }
  return { idx: I, joined };
}

/** What colour the land has at a place: `pos` = points, `col` = their colours, `idx` = corners of the triangles. */
export function colourOf(pos, col, idx, size = 2) {
  const cells = new Map(), corner = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(idx[t + k])), x = [a[0], b[0], c[0]].map((v) => Math.floor(v / size)), z = [a[2], b[2], c[2]].map((v) => Math.floor(v / size)); if (Math.max(...x) - Math.min(...x) > 60) continue;
    for (let i = Math.min(...x); i <= Math.max(...x); i++) for (let j = Math.min(...z); j <= Math.max(...z); j++) { const k = `${i},${j}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(t); }
  }
  return (x, y, z) => {
    let best = null, off = 2; // metres up or down
    for (const t of cells.get(`${Math.floor(x / size)},${Math.floor(z / size)}`) ?? []) {
      const [a, b, c] = [0, 1, 2].map((k) => corner(idx[t + k])), d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue;
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v; if (Math.min(u, v, w) < -1e-5) continue;
      const far = Math.abs(a[1] * u + b[1] * v + c[1] * w - y); if (far < off) { off = far; best = [0, 1, 2].map((k) => col[idx[t] * 3 + k] * u + col[idx[t + 1] * 3 + k] * v + col[idx[t + 2] * 3 + k] * w); }
    }
    return best;
  };
}

/** Points at the same place with the same colour become one. P = points, C = their colours, F = triangles: all three are replaced. */
export function weld(P, C, F) {
  const at = new Map(), to = [], p = [], c = [];
  P.forEach((q, i) => { const k = [...q.map((v) => Math.round(v * 500)), ...C[i].map((v) => Math.round(v * 250))].join(); if (!at.has(k)) { at.set(k, p.length); p.push(q); c.push(C[i]); } to[i] = at.get(k); });
  const f = F.map((t) => t.map((i) => to[i])).filter(([a, b, d]) => a !== b && b !== d && d !== a), had = P.length;
  P.splice(0, had, ...p); C.splice(0, had, ...c); F.splice(0, F.length, ...f); return had - p.length;
}

/**
 * Bare earth lies on the land. Where the land comes through a strip of it, a ragged edge of earth and grass would end at a straight cut: there the strip
 * is lifted, with new points only where they are needed (triangles the land comes through are divided until their sides are shorter than `side`).
 * `P` = points, `C` = their colours, the fourth one = how much earth there is, `most` at the road; `F` = triangles. All three grow. `land(x, z)` = height of the land,
 * `seen(x, y, z)` = would one see it there?
 */
export function lieOn(P, C, F, { land, seen, most, side = 0.45, rounds = 6 }) {
  const key = (i) => `${Math.round(P[i][0] * 200)},${Math.round(P[i][2] * 200)}`, edge = (i, j) => [key(i), key(j)].sort().join(';'), long = (i, j) => Math.hypot(...P[i].map((v, k) => v - P[j][k]));
  const through = ([a, b, c]) => {
    const n = Math.max(2, Math.ceil(Math.max(long(a, b), long(b, c), long(c, a)) / 0.1));
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      const u = (i + 1 / 3) / n, v = (j + 1 / 3) / n, w = 1 - u - v, [x, y, z] = [0, 1, 2].map((k) => P[a][k] * u + P[b][k] * v + P[c][k] * w), g = land(x, z);
      if (g !== null && g > y + 0.002 && g < y + 1.5 && (C[a][3] * u + C[b][3] * v + C[c][3] * w) / most > 0.25 && seen(x, g, z)) return true;
    }
    return false;
  };
  const low = (i) => { const g = land(P[i][0], P[i][2]); return g === null || g > P[i][1] + 1.5 ? 0 : Math.max(0, g + 0.012 + (C[i][3] / most) * 0.03 - P[i][1]); };
  let lifted = 0, added = 0; const places = [];
  for (let r = 0; r < rounds; r++) {
    const hit = F.filter(through); if (!hit.length) break; if (!r) for (const t of hit) places.push(t.map((i) => [P[i][0], P[i][2]]));
    const up = new Map(); for (const t of hit) for (const i of t) { const h = low(i); if (h > 0) up.set(key(i), h); }
    P.forEach((p, i) => { const h = up.get(key(i)); if (h) { p[1] += h; lifted++; } });
    const cut = new Set(); for (const [a, b, c] of hit) for (const [i, j] of [[a, b], [b, c], [c, a]]) if (long(i, j) > side) cut.add(edge(i, j));
    const middle = (i, j) => { P.push(P[i].map((v, k) => (v + P[j][k]) / 2)); C.push(C[i].map((v, k) => (v + C[j][k]) / 2)); const m = P.length - 1; P[m][1] += low(m); added++; return m; };
    F.splice(0, F.length, ...F.flatMap(([a, b, c]) => { // one, two or three sides are divided, in the same way on both sides of each
      const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([i, j]) => (cut.has(edge(i, j)) ? middle(i, j) : -1)), n = [ab, bc, ca].filter((m) => m >= 0).length;
      if (!n) return [[a, b, c]]; if (n === 3) return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
      const [p, q, s, m0, m1] = n === 1 ? (ab >= 0 ? [a, b, c, ab] : bc >= 0 ? [b, c, a, bc] : [c, a, b, ca]) : ca < 0 ? [a, b, c, ab, bc] : ab < 0 ? [b, c, a, bc, ca] : [c, a, b, ca, ab];
      return n === 1 ? [[p, m0, s], [m0, q, s]] : [[m0, q, m1], [p, m0, m1], [p, m1, s]];
    }));
  }
  return { lifted, added, left: F.filter(through).length, places };
}
