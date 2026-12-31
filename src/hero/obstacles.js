import * as THREE from 'three';
import { CONFIG } from './config.js';

/**
 * What the camera must not fly into. For every half metre of the site: the height of the highest solid thing there (land,
 * walls, roofs, the tiers of the amphitheatre, parked cars, bushes and boulders: `bulk`, see garden.js). With it the camera can come close to everything (controls.js)
 * and glides over a roof or a wall instead of through it, and zooming knows what is under the cursor.
 *
 * `ready` resolves when everything is in; until then only the land counts. The parts are added one after the other while
 * the scene runs (`breathe`, see prepare.js), because nobody is close to anything in the first seconds.
 */
const CELL = 0.5, FINE = 2; // metres per cell, and points per cell and direction at which the height is taken: walls are only 30 cm thick
const STEEP = 4; // beside something high the camera has to climb: metres up per metre towards it
/** Too thin to be in the way: one may look past them. */
const THIN = /^(Street_Lamps|Bollards|Fountain_Spray|SouthGate_Barrier|(West|South)Gate_Leaves|Sign_|Details_\w+_(slender|swing\d)|Shade_\d_Post|Pool_Ladder)/;
const LAND = /^(Terrain|Road_|TurningHead|Garden_(Paths|Walks)|Pool_Water)/;

export function createObstacles({ root, heightAt, bulk = [], breathe = async () => {} }) {
  const [west, south, east, north] = CONFIG.ground.site, x0 = west, z0 = -north, nx = Math.round((east - west) / CELL), nz = Math.round((north - south) / CELL);
  const top = new Float32Array(nx * nz), wide = new Float32Array(nx * nz), above = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) top[j * nx + i] = heightAt(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
  wide.set(top); above.set(top);

  /** Adds the triangles of a mesh, seen from above. */
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  function add(mesh) {
    const { position } = mesh.geometry.attributes, { index } = mesh.geometry, n = position.count, x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), step = CELL / FINE;
    for (let copy = 0; copy < (mesh.isInstancedMesh ? mesh.instanceMatrix.count : 1); copy++) {
      m.copy(mesh.matrixWorld); if (mesh.isInstancedMesh) { const own = new THREE.Matrix4(); mesh.getMatrixAt(copy, own); m.multiply(own); }
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(position, i).applyMatrix4(m); x[i] = (v.x - x0) / step - 0.5; y[i] = v.y; z[i] = (v.z - z0) / step - 0.5; } // counted in points
      for (let t = 0, all = index ? index.count : n; t < all; t += 3) {
        const a = index ? index.getX(t) : t, b = index ? index.getX(t + 1) : t + 1, c = index ? index.getX(t + 2) : t + 2, area = (z[b] - z[c]) * (x[a] - x[c]) + (x[c] - x[b]) * (z[a] - z[c]);
        if (Math.abs(area) < 1e-5) continue; // upright
        const i0 = Math.max(0, Math.ceil(Math.min(x[a], x[b], x[c]))), i1 = Math.min(nx * FINE - 1, Math.floor(Math.max(x[a], x[b], x[c]))), j0 = Math.max(0, Math.ceil(Math.min(z[a], z[b], z[c]))), j1 = Math.min(nz * FINE - 1, Math.floor(Math.max(z[a], z[b], z[c])));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const p = ((z[b] - z[c]) * (i - x[c]) + (x[c] - x[b]) * (j - z[c])) / area, q = ((z[c] - z[a]) * (i - x[c]) + (x[a] - x[c]) * (j - z[c])) / area;
          if (p < -1e-4 || q < -1e-4 || p + q > 1.0001) continue;
          const k = ((j / FINE) | 0) * nx + ((i / FINE) | 0), h = p * y[a] + q * y[b] + (1 - p - q) * y[c]; if (h > top[k]) top[k] = h;
        }
      }
    }
  }
  /** The lowest (or highest) of the nine cells around each one. */
  function around(from, pick) {
    const out = new Float32Array(from.length);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let h = from[j * nx + i]; for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) h = pick(h, from[b * nx + a]);
      out[j * nx + i] = h;
    }
    return out;
  }
  /** `above` = as high as everything in the neighbourhood asks for, less STEEP metres per metre of distance. */
  function climb() {
    above.set(top); const s = STEEP * CELL, d = s * Math.SQRT2;
    const from = (k, i, j, a, b, less) => { if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz) { const h = above[k + b * nx + a] - less; if (h > above[k]) above[k] = h; } };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; from(k, i, j, -1, 0, s); from(k, i, j, 0, -1, s); from(k, i, j, -1, -1, d); from(k, i, j, 1, -1, d); }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; from(k, i, j, 1, 0, s); from(k, i, j, 0, 1, s); from(k, i, j, 1, 1, d); from(k, i, j, -1, 1, d); }
  }

  const look = (field) => (x, z) => {
    const fx = (x - x0) / CELL - 0.5, fz = (z - z0) / CELL - 0.5; if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return heightAt(x, z);
    const i = fx | 0, j = fz | 0, u = fx - i, w = fz - j, k = j * nx + i;
    return (field[k] * (1 - u) + field[k + 1] * u) * (1 - w) + (field[k + nx] * (1 - u) + field[k + nx + 1] * u) * w;
  };
  const topAt = look(top), wideAt = look(wide), aboveAt = look(above);

  /** The first place where a look from `from` in the direction `way` comes within `gap` metres above something (narrow things don't count). Returns false if there is none within `far` metres. */
  const p = new THREE.Vector3(), { minX, maxX, minZ, maxZ } = heightAt.bounds;
  function hit(from, way, far, out, gap = 1) {
    let free = 0;
    for (let d = 0.5; d < far;) {
      p.copy(from).addScaledVector(way, d); if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ) return false;
      const left = p.y - wideAt(p.x, p.z) - gap;
      if (left <= 0) { let a = free, b = d; for (let k = 0; k < 8; k++) { const c = (a + b) / 2; p.copy(from).addScaledVector(way, c); if (p.y - wideAt(p.x, p.z) - gap <= 0) b = c; else a = c; } out.copy(from).addScaledVector(way, b); return true; }
      if (way.y >= 0 && left > 60) return false;
      free = d; d += THREE.MathUtils.clamp(left * 0.4, 0.3, 4);
    }
    return false;
  }

  const ready = (async () => {
    const parts = []; root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && o.geometry.attributes.position && !THIN.test(o.name) && !LAND.test(o.name)) parts.push(o); });
    for (const o of parts) { await breathe(); add(o); }
    for (const { x, z, a, b, top: h } of bulk) {
      const i0 = Math.max(0, Math.ceil((x - a - x0) / CELL - 0.5)), i1 = Math.min(nx - 1, (x + a - x0) / CELL - 0.5), j0 = Math.max(0, Math.ceil((z - b - z0) / CELL - 0.5)), j1 = Math.min(nz - 1, (z + b - z0) / CELL - 0.5);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if ((((i + 0.5) * CELL + x0 - x) / a) ** 2 + (((j + 0.5) * CELL + z0 - z) / b) ** 2 < 1) top[j * nx + i] = Math.max(top[j * nx + i], h);
    }
    await breathe(); wide.set(around(around(top, Math.min), Math.max)); // without anything narrower than a metre and a half
    await breathe(); climb();
  })();
  return {
    ready,
    /** Height of the highest thing at a place; the same without walls, beams and other narrow things. */
    topAt, wideAt,
    /** How high the camera has to be there so that it does not run into anything. */
    aboveAt,
    hit,
  };
}
