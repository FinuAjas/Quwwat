// Fewer triangles for a list of meshes: node simplify.mjs job.json. Each entry: positions (f4 x 3), normals (f4 x 3), index (u4), counts [...]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url), find = (name) => import(pathToFileURL(require.resolve(name)).href);
const { MeshoptSimplifier } = await find('meshoptimizer/simplifier').catch(() => find('meshoptimizer'));
await MeshoptSimplifier.ready;
const read = (file, T) => { const b = fs.readFileSync(file); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
for (const m of JSON.parse(fs.readFileSync(process.argv[2]))) {
  const p = read(m.position, Float32Array), n = read(m.attributes ?? m.normal, Float32Array), k = m.size ?? 3, index = read(m.index, Uint32Array); // attributes: already multiplied by their weights
  m.levels.forEach(({ triangles, error, out, sloppy }) => {
    const flags = m.prune === false ? [] : ['Prune'];
    let [i] = MeshoptSimplifier.simplifyWithAttributes(index, p, 3, n, k, Array(k).fill(m.attributes ? 1 : m.weight ?? 0.4), null, triangles * 3, error, flags);
    if (sloppy && i.length > triangles * 3 * 1.4) [i] = MeshoptSimplifier.simplifySloppy(index, p, 3, null, triangles * 3, error * 4);
    fs.writeFileSync(out, new Uint8Array(i.buffer, i.byteOffset, i.byteLength));
  });
}
