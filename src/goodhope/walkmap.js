import { DIR } from './files.js';
import { bitmap, json } from '../hero/prefetch.js';

/**
 * Where a visitor can stand (walk.png, rooms.png; one pixel per 10 or 5 cm): green = free, red = height of the floor in cm.
 * at(x, z) gives the floor height, or null where a wall, a plant, a parked car or furniture is; path(from, to) finds a way
 * round them, and round everything else that `blocked(x, z)` names. `sight`: which windows can be seen from where (outlook.js).
 */
export async function loadMap(name) {
  const [{ rect, step, sight }, image] = await Promise.all([json(`${DIR}${name}.json`), bitmap(`${DIR}${name}.png`)]), W = image.width, H = image.height, [x0, , , y1] = rect;
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0); const px = ctx.getImageData(0, 0, W, H).data, free = new Uint8Array(W * H), floor = new Float32Array(W * H); for (let i = 0; i < W * H; i++) { free[i] = px[i * 4 + 1] > 127 ? 1 : 0; floor[i] = px[i * 4] / 100; }
  const col = (x) => Math.floor((x - x0) / step), row = (z) => Math.floor((y1 + z) / step), centre = (k) => ({ x: x0 + ((k % W) + 0.5) * step, z: -(y1 - (Math.floor(k / W) + 0.5) * step) });
  const cell = (x, z) => { const i = col(x), j = row(z); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  const at = (x, z) => { const k = cell(x, z); return k < 0 || !free[k] ? null : floor[k]; };
  /** the nearest free spot within `reach` metres, or null */
  function snap(x, z, reach = 1.5) {
    const k = cell(x, z); if (k >= 0 && free[k]) return { x, z }; let best = null, d0 = (reach / step) ** 2; const i = col(x), j = row(z), r = Math.ceil(reach / step);
    for (let b = Math.max(0, j - r); b <= Math.min(H - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(W - 1, i + r); a++) { const d = (a - i) ** 2 + (b - j) ** 2; if (d < d0 && free[b * W + a]) { d0 = d; best = b * W + a; } }
    return best === null ? null : centre(best);
  }
  const clear = (a, b, blocked) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (step * 0.5)); let last = at(a.x, a.z); for (let i = 1; i <= n; i++) { const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n, h = at(x, z); if (h === null || blocked?.(x, z) || (last !== null && Math.abs(h - last) > 0.22)) return false; last = h; } return true; };
  /** shortest way as a list of points, without the start; null if there is none */
  function path(from, to, blocked = null) {
    const a = snap(from.x, from.z), b = snap(to.x, to.z); if (!a || !b) return null; const shut = blocked && ((x, z) => Math.hypot(x - a.x, z - a.z) > 0.6 && blocked(x, z)), taken = (k) => { const c = centre(k); return shut(c.x, c.z); }; if (clear(a, b, shut)) return [b];
    const s = cell(a.x, a.z), g = cell(b.x, b.z), cost = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), heap = [[0, s]], gi = g % W, gj = Math.floor(g / W), rest = (k) => { const dx = Math.abs((k % W) - gi), dy = Math.abs(Math.floor(k / W) - gj); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    cost[s] = 0; let found = false;
    while (heap.length) {
      const [f, k] = pop(); if (k === g) { found = true; break; } if (f > cost[k] + rest(k) + 1e-3) continue; const i = k % W, j = Math.floor(k / W);
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if ((!p && !q) || i + p < 0 || i + p >= W || j + q < 0 || j + q >= H) continue; const n = k + q * W + p; if (!free[n] || (p && q && (!free[k + p] || !free[k + q * W])) || Math.abs(floor[n] - floor[k]) > 0.22 || (shut && taken(n))) continue; const c = cost[k] + (p && q ? 1.414 : 1); if (c < cost[n]) { cost[n] = c; came[n] = k; push([c + rest(n), n]); } }
    }
    if (!found) return null; const cells = []; for (let k = g; k !== s && k >= 0; k = came[k]) cells.push(centre(k)); cells.reverse(); cells[cells.length - 1] = b;
    const out = []; let here = a, i = 0; while (i < cells.length) { let j = cells.length - 1; while (j > i && !clear(here, cells[j], shut)) j = i + Math.floor((j - i) / 2); here = cells[j]; out.push(here); i = j + 1; }
    return out;
  }
  return { at, path, snap, clear, sight: sight && { rect, ...sight } };
}
