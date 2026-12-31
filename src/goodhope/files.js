import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bytes, json } from '../hero/prefetch.js';

/** The files of this model (written by tools/goodhope3d) and the ones it shares with Mountain Courtyard. */
export const DIR = './public/goodhope3d/';
const ARRAY = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, f4: Float32Array }, FULL = { i1: 127, u1: 255, i2: 32767, u2: 65535 };

/**
 * Reads name.json + name.bin: compressed meshes with small-integer attributes.
 * Returns { meta, list, has(name), arrays(name), geometry(name) }; `geometry` also carries the mesh's notes in userData.
 * Its small integers reach the shaders as shares of the largest one (127, 255, 32767): whole numbers would make Windows
 * translate every shader a second time when it first draws with it. The scale in `info(name)` allows for that.
 */
export async function pack(name) {
  const [meta, data] = await Promise.all([json(`${DIR}${name}.json`), bytes(`${DIR}${name}.bin`), MeshoptDecoder.ready]);
  const byName = new Map(meta.meshes.map((m) => [m.name, m]));
  for (const m of meta.meshes) { const p = m.streams.find((s) => s.name === 'position'); if (p && m.scale && FULL[p.type]) m.scale = Array.isArray(m.scale) ? m.scale.map((v) => v * FULL[p.type]) : m.scale * FULL[p.type]; }
  const decode = ([at, n], count, stride, mode) => { const out = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(out, count, stride, new Uint8Array(data, at, n), mode); return out.buffer; };
  function arrays(key) {
    const m = byName.get(key), out = {};
    for (const s of m.streams) { const T = ARRAY[s.type]; out[s.name] = { array: new T(decode(s.at, m.vertices, s.size * T.BYTES_PER_ELEMENT, 'ATTRIBUTES')), size: s.size, normalized: s.type in FULL }; }
    if (m.index) out.index = new Uint32Array(decode(m.index, m.indices, 4, 'TRIANGLES'));
    return out;
  }
  function geometry(key) {
    const m = byName.get(key), { index, ...streams } = arrays(key), g = new THREE.BufferGeometry();
    for (const [k, s] of Object.entries(streams)) g.setAttribute(k, new THREE.BufferAttribute(s.array, s.size, s.normalized));
    g.setIndex(new THREE.BufferAttribute(m.vertices < 65536 ? new Uint16Array(index) : index, 1));
    g.userData = m;
    return g;
  }
  return { meta, list: meta.meshes, has: (key) => byName.has(key), info: (key) => byName.get(key), arrays, geometry };
}
