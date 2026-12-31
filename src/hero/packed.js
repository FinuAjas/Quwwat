import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LIVE, bytes, json } from './prefetch.js';

/**
 * The compressed files of the people and of the detailed play area and wedding stage: `<name>.json` says what is where in
 * `<name>.bin` (written by tools/live3d/encode.mjs and export_details.mjs).
 */
export async function container(name) {
  const [info, data] = await Promise.all([json(`${LIVE}${name}.json`), bytes(`${LIVE}${name}.bin`), MeshoptDecoder.ready]);
  return { info, data: new Uint8Array(data) };
}

/** One packed array of a file: [offset, bytes, count, bytes per item, 0 = vertices | 1 = indices]. */
export function unpack(data, [at, length, count, stride, index]) {
  const out = new Uint8Array(count * stride), source = data.subarray(at, at + length);
  if (index) MeshoptDecoder.decodeIndexBuffer(out, count, stride, source); else MeshoptDecoder.decodeVertexBuffer(out, count, stride, source);
  return out.buffer;
}
