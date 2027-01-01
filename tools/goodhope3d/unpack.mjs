// One mesh of a published file as plain lists: node unpack.mjs <file without ending> <mesh> <out.json>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url), find = (name) => import(pathToFileURL(require.resolve(name)).href);
const { MeshoptDecoder } = await find('meshoptimizer/decoder').catch(() => find('meshoptimizer'));
await MeshoptDecoder.ready;
const [file, mesh, to] = process.argv.slice(2), b = fs.readFileSync(`${file}.bin`), m = JSON.parse(fs.readFileSync(`${file}.json`)).meshes.find((q) => q.name === mesh), out = { vertices: m.vertices };
const TYPES = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, f4: Float32Array };
const decode = ([at, n], count, stride, mode) => { const o = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(o, count, stride, new Uint8Array(b.buffer, b.byteOffset + at, n), mode); return o.buffer; };
for (const s of m.streams) out[s.name] = [...new TYPES[s.type](decode(s.at, m.vertices, s.size * TYPES[s.type].BYTES_PER_ELEMENT, 'ATTRIBUTES'))];
if (m.index) out.index = [...new Uint32Array(decode(m.index, m.indices, 4, 'TRIANGLES'))];
fs.writeFileSync(to, JSON.stringify(out));
