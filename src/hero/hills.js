import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';

// ---------- small value-noise helpers ----------
function makeNoise(seed) {
  const perm = new Float32Array(1024);
  let s = seed;
  for (let i = 0; i < 1024; i++) { s = (s * 16807) % 2147483647; perm[i] = s / 2147483647; }
  const at = (x, y) => perm[((x & 31) + (y & 31) * 32) & 1023];
  const smooth = (t) => t * t * (3 - 2 * t);
  return function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
    const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
const fbm = (n, x, y, oct = 4) => { let v = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { v += a * n(x * f, y * f); t += a; a *= 0.5; f *= 2.1; } return v / t; };
const { smoothstep, lerp, clamp } = THREE.MathUtils;

/**
 * The hills beyond the terrain: forested ridges that carry on from its edge for another 2.6 km, so the valley never ends
 * at the border of the model. The shape is worked out from noise at load. On the slopes that can be seen from the site
 * stand the same photographed trees as in the valley (forest.js), one card each and lit in a simpler way; further out
 * the forest is only a pattern on the ground, always seen through haze.
 */
export function createHills({ scene, lights, forest, heightAt }) {
  const H = CONFIG.hills, b = heightAt.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, hw = (b.maxX - b.minX) / 2 - 2, hd = (b.maxZ - b.minZ) / 2 - 2;
  const noise = makeNoise(23), RINGS = 54, SEG = 300, W = SEG + 1, sun = lights.sunDir;
  const edge = (a) => Math.min(hw / Math.max(1e-6, Math.abs(Math.cos(a))), hd / Math.max(1e-6, Math.abs(Math.sin(a)))); // from the middle to the border of the terrain
  const out = (i) => H.reach * (i / RINGS) ** 1.7;                      // metres beyond the border, per ring
  const ringAt = (t) => Math.max(0, t / H.reach) ** (1 / 1.7) * RINGS;

  const shape = (x, z, t) => {
    const wx = x + (fbm(noise, x / 900 + 11, z / 900 + 7, 3) - 0.5) * 620, wz = z + (fbm(noise, x / 900 + 31, z / 900 + 57, 3) - 0.5) * 620;
    const ridge = (1 - Math.abs(fbm(noise, wx / 1150 + 40, wz / 1150 + 40, 4) * 2 - 1)) ** 2.4, big = fbm(noise, x / 1700 + 90, z / 1700 + 70, 2), small = fbm(noise, x / 210 + 5, z / 210 + 9, 3) - 0.5;
    return H.floor + smoothstep(t, 0, 1100) * H.rise * ridge * (0.35 + 1.3 * big) + smoothstep(t, 0, 400) * 44 * small + t * 0.028;
  };
  const pos = new Float32Array((RINGS + 1) * W * 3), high = new Float32Array((RINGS + 1) * W), idx = [];
  for (let i = 0, k = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++, k++) {
    const a = ((j % SEG) / SEG) * Math.PI * 2, e = edge(a), t = out(i), dx = Math.cos(a), dz = Math.sin(a), x = cx + dx * (e + t), z = cz + dz * (e + t);
    const y = lerp(heightAt(cx + dx * e, cz + dz * e), shape(x, z, t), smoothstep(t, 0, 340)) - (i ? 0 : 0.6);
    high[k] = y; pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    if (i < RINGS && j < SEG) idx.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
  }
  const at = (x, z) => { // height anywhere, also over the terrain
    const dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz), a = (Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2), t = r - edge(a);
    if (t <= 0) return heightAt(x, z);
    const i = Math.min(RINGS - 1.001, ringAt(t)), j = Math.min(SEG - 0.001, (a / (Math.PI * 2)) * SEG), I = i | 0, J = j | 0, u = j - J, v = i - I, k = I * W + J;
    return (high[k] * (1 - u) + high[k + 1] * u) * (1 - v) + (high[k + W] * (1 - u) + high[k + W + 1] * u) * v;
  };
  // how much sun reaches each spot: hills shade each other, and slopes turned away from the low sun stay dark
  const flat = Math.hypot(sun.x, sun.z), sx = sun.x / flat, sz = sun.z / flat, climb = sun.y / flat;
  const open = (x, y, z) => { let o = 1; for (let s = 30; s < 1700 && o > 0; s *= 1.32) o = Math.min(o, 0.5 + (y + 3 + s * climb - at(x + sx * s, z + sz * s)) / (6 + s * 0.05)); return clamp(o, 0, 1); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nor = g.attributes.normal, lit = new Float32Array(high.length);
  for (let i = 0; i <= RINGS; i++) { const p = i * W, q = p + SEG; const v = new THREE.Vector3().fromBufferAttribute(nor, p).add(new THREE.Vector3().fromBufferAttribute(nor, q)).normalize(); nor.setXYZ(p, v.x, v.y, v.z); nor.setXYZ(q, v.x, v.y, v.z); }
  for (let k = 0; k < high.length; k++) lit[k] = open(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  g.setAttribute('aSun', new THREE.BufferAttribute(lit, 1));

  // ---- the ground, and the forest too far away for single trees ----
  const f = CONFIG.forest, colour = lights.sun.color.clone().multiplyScalar(lights.sun.intensity);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'Hills', fog: true, toneMapped: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: colour }, uSky: { value: new THREE.Color().setRGB(...f.sky) }, uSunDir: { value: sun }, uTrees: { value: H.trees } },
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      attribute float aSun; varying vec3 vNormalW; varying float vSun;
      void main() { vNormalW = normal; vSun = aSun; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSun, uSky, uSunDir; uniform float uTrees; varying vec3 vNormalW; varying float vSun;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vNormalW); vec2 p = vFogWorld.xz, s = normalize(uSunDir.xz); float px = length(fwidth(p));
        // crowns: bumps of 9 to 20 m, bright on the side of the sun
        float a = noise(p / 13.0), b = noise((p + s * 5.0) / 13.0), c = noise(p / 6.1), d = noise((p + s * 2.4) / 6.1), show = 1.0 - smoothstep(5.0, 16.0, px);
        float crowns = mix(0.55, clamp(0.55 + (a - b) * 1.7 + (c - d) * 0.8, 0.0, 1.6) * (0.35 + 0.9 * a), show), patches = noise(p / 90.0) * 0.6 + noise(p / 37.0) * 0.4;
        float bare = smoothstep(uTrees * 0.75, uTrees, vFogDepth); // where the trees end
        vec3 leaf = mix(vec3(0.0052, 0.0088, 0.0024), vec3(0.0085, 0.0108, 0.0032), patches) * mix(0.30, 1.0, bare);
        float sunlit = vSun * clamp(dot(n, uSunDir) * 1.7 + 0.12, 0.0, 1.0);
        gl_FragColor = vec4(leaf * sunlit * crowns * 1.5 * uSun + leaf * mix(1.0, 0.5 + a, show) * (0.55 + 0.45 * n.y) * uSky, 1.0);
        #include <fog_fragment>
      }`,
  }));
  mesh.name = 'Hills'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 900;
  scene.add(mesh);

  // ---- trees on every slope that can be seen from above the site ----
  let seed = 77; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const eye = 170, sight = new Float32Array(high.length); // per spot: the steepest line of sight that hills in front of it cut off
  for (let j = 0; j <= SEG; j++) { let m = -9; for (let i = 0; i <= RINGS; i++) { const k = i * W + j, r = Math.hypot(pos[k * 3] - cx, pos[k * 3 + 2] - cz); sight[k] = m; m = Math.max(m, (high[k] + 4 - eye) / r); } }
  const pick = forest.mix(H.kinds), sectors = Array.from({ length: 24 * 3 }, () => []);
  for (let t = 5; t < H.trees; ) {
    const gap = (H.spacing * (1 + t / 1100)) / Math.sqrt(QUALITY.hillTrees), ring = 2 * Math.PI * (edge(0.5) + t), n = Math.round(ring / gap);
    for (let j = 0; j < n; j++) {
      const a = ((j + rnd()) / n) * Math.PI * 2, tt = t + (rnd() - 0.5) * gap * 1.3, r = edge(a) + tt, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (tt < 3 || rnd() > 0.94) continue;
      const y = at(x, z), i = Math.min(RINGS, Math.round(ringAt(tt))), k = i * W + Math.round((a / (Math.PI * 2)) * SEG), size = (0.85 + 0.5 * rnd()) * (1 + (0.55 * tt) / 1100);
      if ((y + 14 * size - eye) / r < sight[k] || (nor.getX(k) * (cx - x) + nor.getY(k) * (eye - y) + nor.getZ(k) * (cz - z)) / r < -0.12) continue;
      const slope = clamp((nor.getX(k) * sun.x + nor.getY(k) * sun.y + nor.getZ(k) * sun.z) * 1.9 + 0.35, 0, 1);
      sectors[Math.min(2, Math.floor((tt / H.trees) * 3)) * 24 + Math.floor((a / (Math.PI * 2)) * 24) % 24].push({ x, y: y - 2.6 * size, z, s: size, type: pick(rnd()), sun: lit[k] * slope, light: (rnd() - 0.5) * 3.2 + (fbm(noise, x / 60, z / 60, 2) - 0.5) * 4, hue: (rnd() - 0.5) * 5 });
    }
    t += gap * 0.93;
  }
  const trees = forest.cards(sectors.filter((s) => s.length)); trees.name = 'HillTrees';
  scene.add(trees);
  return { mesh, trees, count: sectors.reduce((s, q) => s + q.length, 0), at };
}
