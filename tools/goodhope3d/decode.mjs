// Reads back what encode.mjs has written: every mesh of NAME.json + NAME.bin as plain arrays, one file each (NODE_PATH or a local node_modules with meshoptimizer).
// node decode.mjs path/to/NAME folder [names of meshes …]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url), find = (name) => import(pathToFileURL(require.resolve(name)).href);
const { MeshoptDecoder } = await find('meshoptimizer/decoder').catch(() => find('meshoptimizer'));
await MeshoptDecoder.ready;
const [base, folder, ...names] = process.argv.slice(2), file = JSON.parse(fs.readFileSync(`${base}.json`)), bin = fs.readFileSync(`${base}.bin`), BYTES = { i1: 1, u1: 1, i2: 2, u2: 2, f4: 4 };
const read = ([at, size], count, stride, mode) => { const out = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(out, count, stride, new Uint8Array(bin.buffer, bin.byteOffset + at, size), mode); return out; };
for (const m of file.meshes) {
  if (names.length && !names.includes(m.name)) continue;
  for (const s of m.streams) fs.writeFileSync(`${folder}/${m.name}.${s.name}`, read(s.at, m.vertices, s.size * BYTES[s.type], 'ATTRIBUTES'));
  if (m.index) fs.writeFileSync(`${folder}/${m.name}.index`, read(m.index, m.indices, 4, 'TRIANGLES'));
}
