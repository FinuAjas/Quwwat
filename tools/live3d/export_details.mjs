// The detailed play area and wedding stage (details.py) -> what the site loads. usage: export_details.mjs
//   out/details-far            both places as seen from afar, for everybody, with the first picture
//   out/details-play, -stage   close up
//   out/details-play-small, -stage-small   close up, for phones
// Every part: pos = x, y, z in 1 / unit metres from its origin, and what it is made of; nor; col = root of the colour, share of the sun; soft = root of
// the light from the sky and the surroundings / 3; uv = place on the sheet of prints. The sheet itself and the fine pictures of the ground: details_pictures.py.
import { LIVE } from './live_paths.mjs';
import { MeshoptEncoder as E, MeshoptSimplifier as S } from 'meshoptimizer';
import fs from 'node:fs';
await Promise.all([E.ready, S.ready]);
const RAW = LIVE + 'raw/', OUT = LIVE + 'out/', LMAX = 3, PRINT = 12; // PRINT: see KINDS in shapes.py
const J = JSON.parse(fs.readFileSync(RAW + 'details.json')), B = fs.readFileSync(RAW + 'details.bin'), AB = B.buffer.slice(B.byteOffset, B.byteOffset + B.length);
const f4 = ([at, n]) => new Float32Array(AB, at, n), u4 = ([at, n]) => new Uint32Array(AB, at, n);
const root = (v, max, steps) => Math.round(Math.round(Math.sqrt(Math.min(1, Math.max(0, v / max))) * steps) * (255 / steps));

/** Leaves out points that make no difference to shape, colour or light. */
function simpler(p, idx, by) {
  const n = p.n, at = new Float32Array(n * 10), [nor, col, soft, sun, kind] = [f4(p.nor), f4(p.col), f4(p.soft), f4(p.sun), f4(p.kind)];
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { at[i * 10 + k] = nor[i * 3 + k]; at[i * 10 + 3 + k] = Math.sqrt(col[i * 3 + k]); at[i * 10 + 6 + k] = Math.sqrt(Math.min(1, soft[i * 3 + k] / LMAX)); } at[i * 10 + 9] = kind[i] & 32 ? 0 : sun[i]; }
  return S.simplifyWithAttributes(idx, f4(p.pos), 3, at, 10, [0.02, 0.02, 0.02, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.02].map((w) => w * by), null, 0, 0.0012 * by, ['ErrorAbsolute'])[0];
}

function pack(name, list, { step = 1, light = 255, turn = 127 } = {}) {
  const parts = [], out = [], raw = [0]; let at = 0;
  const put = (a, stride, index = false) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), n = b.length / stride, e = index ? E.encodeIndexBuffer(b, n, stride) : E.encodeVertexBufferLevel(b, n, stride, 3, 0), r = [at, e.length, n, stride, index ? 1 : 0]; parts.push(Buffer.from(e)); at += e.length; raw[0] += b.length; return r; };
  let far = 0; for (const p of list) for (const v of f4(p.pos)) far = Math.max(far, Math.abs(v)); const unit = Math.min(Math.floor(32000 / far), step);
  for (const p of list) {
    const kind = f4(p.kind), uv = f4(p.uv), all = u4(p.idx);
    for (const print of [false, true]) {
      const some = []; for (let t = 0; t < all.length; t += 3) if (((kind[all[t]] & 31) === PRINT) === print) some.push(all[t], all[t + 1], all[t + 2]);
      if (!some.length) continue;
      const idx = print ? new Uint32Array(some) : simpler(p, new Uint32Array(some), p.level ? 1 : 9), [map, n] = E.reorderMesh(idx, true, true), pick = new Uint32Array(n); map.forEach((to, i) => { if (to !== 0xffffffff) pick[to] = i; }); // reorderMesh numbers the points anew
      const [pos, nor, col, soft, sun] = [f4(p.pos), f4(p.nor), f4(p.col), f4(p.soft), f4(p.sun)], P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), L = new Uint8Array(n * 4), U = new Uint16Array(n * 2);
      pick.forEach((i, j) => {
        for (let k = 0; k < 3; k++) { P[j * 4 + k] = Math.round(pos[i * 3 + k] * unit); N[j * 4 + k] = Math.round(Math.round(nor[i * 3 + k] * turn) * (127 / turn)); C[j * 4 + k] = root(col[i * 3 + k], 1, light > 63 ? 255 : 127); L[j * 4 + k] = root(soft[i * 3 + k], LMAX, light); }
        P[j * 4 + 3] = kind[i]; C[j * 4 + 3] = Math.round(Math.round(Math.min(1, sun[i]) * (light >> 2)) * (255 / (light >> 2))); if (print) { U[j * 2] = Math.round(uv[i * 2] * 65535); U[j * 2 + 1] = Math.round(uv[i * 2 + 1] * 65535); }
      });
      const small = n < 65536; out.push({ name: p.name, place: p.place, origin: p.origin.map((v) => Math.round(v * 1e4) / 1e4), print, pos: put(P, 8), nor: put(N, 4), col: put(C, 4), soft: put(L, 4), ...(print && { uv: put(U, 4) }), idx: put(small ? new Uint16Array(idx) : idx, small ? 2 : 4, true) });
      console.log(name, p.place, p.name, print ? 'prints' : '', 'triangles', some.length / 3, '->', idx.length / 3, 'points', n);
    }
  }
  const info = { unit, light: LMAX, parts: out }, f = J.blossoms;
  if (f && list.some((p) => p.place === 'stage' && p.level)) { // garlands: the same form as in people.bin (people_pack.py)
    const pos = f4(f.at), size = f4(f.size), c = f4(f.light), n = size.length, o = [0, 1, 2].map((k) => Math.round(pos.filter((_, i) => i % 3 === k).reduce((a, b) => a + b, 0) / n * 10) / 10), P = new Int16Array(n * 4), L = new Uint8Array(n * 20);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) P[i * 4 + k] = Math.round((pos[i * 3 + k] - o[k]) * 2500); P[i * 4 + 3] = Math.round(size[i] * 1e4); for (let k = 0; k < 18; k++) L[i * 20 + k] = Math.round(Math.cbrt(Math.min(1, c[i * 18 + k] / 10)) * 255); L[i * 20 + 18] = f.kind[i]; }
    info.blossoms = { count: n, unit: 2500, origin: o, at: put(P, 8), light: put(L, 20) };
  }
  fs.writeFileSync(`${OUT}${name}.bin`, Buffer.concat(parts)); fs.writeFileSync(`${OUT}${name}.json`, JSON.stringify(info)); console.log(name, 'unit', unit, 'raw KB', raw[0] >> 10, 'packed KB', at >> 10, 'json KB', fs.statSync(`${OUT}${name}.json`).size >> 10);
}
const at = (place, level) => J.parts.filter((p) => (!place || p.place === place) && p.level === level);
/** Of what stands still, only the far version is kept in two parts: the camera avoids the solid one (src/hero/obstacles.js). */
pack('details-far', at(null, 0), { step: 1000, light: 63, turn: 15 });
for (const place of ['play', 'stage']) { pack(`details-${place}`, at(place, 2), { step: 4000 }); pack(`details-${place}-small`, at(place, 1), { step: 2500, light: 127 }); }
