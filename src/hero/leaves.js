import * as THREE from 'three';

/**
 * A repeating picture of leaves that lie on top of each other, drawn here. r: which leaf is on top; every value is equally common, so that
 * a share of the leaves can be picked, whole leaves and no blurred edge. g: its brightness, 0.5 on average. b and a: the same for the long,
 * hanging leaflets of palms. The distant trees (forest.js) and the ground below them (ground.js) get their single leaves from it.
 */
const SIZE = 256; // one dot is a centimetre
export const LEAVES_M = 2.56;
let drawn = null;
function draw() {
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), out = new Uint8Array(SIZE * SIZE * 4);
  [[3900, 10, 3.2, 1.7], [1600, 36, 2.1, 0.5]].forEach(([n, long, wide, swing], k) => { // number, half the length and width, how far they turn away from hanging straight down
    const top = new Uint16Array(SIZE * SIZE), bright = new Float32Array(SIZE * SIZE), share = new Float32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      const x = rnd() * SIZE, y = rnd() * SIZE, a = (rnd() + rnd() - 1) * swing + Math.PI / 2, c = Math.cos(a), s = Math.sin(a), l = long * (0.7 + 0.6 * rnd()), w = wide * (0.75 + 0.5 * rnd()), b = 0.72 + 0.56 * rnd(), side = rnd() < 0.5 ? 0.16 : -0.16;
      for (let t = -l; t <= l; t += 0.7) { const e = t / l, half = w * (1 - e * e) * (1 - 0.3 * e); for (let v = -half; v <= half; v += 0.7) { const j = ((Math.round(y + t * s + v * c) + 4 * SIZE) % SIZE) * SIZE + (Math.round(x + t * c - v * s) + 4 * SIZE) % SIZE; top[j] = i; bright[j] = b * (1 + (v > 0 ? side : -side)) * (Math.abs(v) < 0.4 ? 1.1 : 1); } }
    }
    for (const i of top) share[i] += 1 / top.length; for (let i = 0, sum = 0; i <= n; i++) { const q = share[i]; share[i] = sum + q / 2; sum += q; }
    let mean = 0; for (let j = 0; j < top.length; j++) { bright[j] *= 0.4 + share[top[j]]; mean += bright[j] / top.length; }
    for (let j = 0; j < top.length; j++) { out[j * 4 + k * 2] = share[top[j]] * 255; out[j * 4 + k * 2 + 1] = Math.min(255, (bright[j] / mean) * 127.5); }
  });
  return out;
}
export function createLeaves(anisotropy = 1) {
  const t = new THREE.DataTexture(drawn ??= draw(), SIZE, SIZE, THREE.RGBAFormat);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy, needsUpdate: true }); return t;
}
