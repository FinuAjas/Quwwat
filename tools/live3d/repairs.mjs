// Small corrections of the project's model that need no new light. Used by export_site.mjs. Metres; x east, y up, z south.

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
