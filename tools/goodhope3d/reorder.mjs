// Better order for triangles and corners: node reorder.mjs job.json; job = [{ index, vertices, out }], files of u4.
// Writes <out>.i (new index) and <out>.m (old corner -> new corner; 4294967295 = not used).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url), find = (name) => import(pathToFileURL(require.resolve(name)).href);
const { MeshoptEncoder } = await find('meshoptimizer/encoder').catch(() => find('meshoptimizer'));
await MeshoptEncoder.ready;
for (const m of JSON.parse(fs.readFileSync(process.argv[2]))) {
  const b = fs.readFileSync(m.index), index = new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), [map] = MeshoptEncoder.reorderMesh(index, true, false);
  fs.writeFileSync(`${m.out}.i`, new Uint8Array(index.buffer)); fs.writeFileSync(`${m.out}.m`, new Uint8Array(map.buffer, map.byteOffset, map.byteLength));
}
