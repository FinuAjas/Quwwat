import * as THREE from 'three';
import { bitmap } from './prefetch.js';

const cache = new Map();

/**
 * A texture from one of the live scene's own pictures (row 0 at v = 0). `ready` resolves to it once the picture is in.
 * Extra options are texture properties, e.g. `wrapS`, `anisotropy`, `colorSpace`; the same request gives the same texture.
 */
export function texture(path, { repeat = false, ...options } = {}) {
  const key = `${path}|${repeat}|${JSON.stringify(Object.entries(options).sort())}`;
  if (cache.has(key)) return cache.get(key);
  const t = new THREE.Texture();
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  Object.assign(t, options);
  t.ready = bitmap(path).then((image) => { t.image = image; t.needsUpdate = true; return t; });
  cache.set(key, t);
  return t;
}
