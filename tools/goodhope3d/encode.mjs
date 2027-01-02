// Second half of webfile.py: orders and compresses the meshes with meshoptimizer (npm i meshoptimizer; NODE_PATH or a local node_modules).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url), find = (name) => import(pathToFileURL(require.resolve(name)).href);
const { MeshoptEncoder } = await find('meshoptimizer/encoder').catch(() => find('meshoptimizer'));
await MeshoptEncoder.ready;
const job = JSON.parse(fs.readFileSync(process.argv[2])), chunks = [];
let at = 0;
const BYTES = { i1: 1, u1: 1, i2: 2, u2: 2, f4: 4 };
const put = (data) => { const start = at; chunks.push(data); at += data.length; const pad = (4 - (at % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); at += pad; } return [start, data.length]; };
const read = (file) => { const b = fs.readFileSync(file); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const before = job.change ? { file: JSON.parse(fs.readFileSync(`${job.out}.json`)), bin: fs.readFileSync(`${job.out}.bin`) } : null; // only some meshes are new: the others stay byte for byte
const same = ([start, size]) => put(new Uint8Array(before.bin.subarray(start, start + size)));

const packed = (m) => {
  let count = m.vertices, index = m.indices ? new Uint32Array(read(m.index).buffer) : null, remap = null;
  if (index && !m.info?.fixed) { const [map, unique] = MeshoptEncoder.reorderMesh(index, true, false); remap = map; count = unique; } // `index` now points at the new order
  const streams = m.streams.map((s) => {
    const stride = s.size * BYTES[s.type]; let data = read(s.file);
    if (remap) { const out = new Uint8Array(count * stride); for (let i = 0; i < m.vertices; i++) if (remap[i] !== 0xffffffff) out.set(data.subarray(i * stride, i * stride + stride), remap[i] * stride); data = out; }
    return { name: s.name, type: s.type, size: s.size, normalized: s.normalized, at: put(MeshoptEncoder.encodeGltfBuffer(data, count, stride, 'ATTRIBUTES', 0)) };
  });
  const out = { name: m.name, vertices: count, indices: m.indices, streams, ...m.info };
  if (index) out.index = put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index.buffer), index.length, 4, 'TRIANGLES', 0));
  return out;
};
const meshes = !before ? job.meshes.map(packed) : before.file.meshes.map((m) => {
  const changed = job.meshes.find((c) => c.name === m.name);
  if (changed) return { ...m, ...packed(changed) };
  return { ...m, streams: m.streams.map((s) => ({ ...s, at: same(s.at) })), ...(m.index && { index: same(m.index) }) };
});
fs.writeFileSync(`${job.out}.bin`, Buffer.concat(chunks));
fs.writeFileSync(`${job.out}.json`, JSON.stringify({ ...(before?.file ?? job.meta), meshes }));
