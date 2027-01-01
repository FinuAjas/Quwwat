import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { LEAVES_M, createLeaves } from './leaves.js';
import { LIVE, bitmap, bytes, json } from './prefetch.js';
import { viewMatrix } from './view.js';

/**
 * The forest: about 19,000 photoreal trees.
 *
 * Every tree type was modelled leaf by leaf and photographed offline (tools/live3d) from 64 directions, once lit by
 * the sun and once by the sky. Here each tree is one flat card that always faces the camera and blends the three
 * photographs taken nearest to the current viewing direction, shifted by their stored depth, so a tree turns and
 * keeps its volume as the camera moves. That costs eight triangles per tree, and its leaves carry path-traced light.
 * (Trees close to the camera are replaced by real branch-and-leaf models: see trees.js.)
 * Where a tree is drawn larger than its photographs are, single leaves are laid over them (leaves.js): each leaf then comes from
 * one of the three photographs, so that nothing looks smeared. This is what phones show of trees nearby.
 *
 * What the photographs cannot know is the light around each tree. `createSiteLight` works that out once at load, for
 * the whole valley: how high the shade of the surrounding trees and hills reaches, and how closed the canopy is.
 */
const PATH = `${LIVE}trees/`, FIRST = 64; // pixels of the photographs the scene starts with, see `finer`
/** Drawing order (renderOrder) of the solid things: whatever hides others first, so that hidden parts need not be computed. */
export const ORDER = { forest: 1, ground: 2 };
/** A tree so close that it would fill the whole view dissolves: gone / fully there at these distances from the camera, in tree radii (or CONFIG.forest.tooClose). */
const TOO_CLOSE = CONFIG.forest?.tooClose ?? [1.8, 2.5];
/** When the camera is close to something the trees around stay, and only those whose crown is in the line of sight make way: distances from that line, in crown radii. Photographs need more room than real leaves. */
const IN_SIGHT = QUALITY.nearTrees ? [0.95, 1.12] : [1.2, 1.45], CROWN = 0.9; // the crown's middle is this many crown radii below the top
export const CLEAR_GLSL = /* glsl */`
  uniform vec3 uAway, uSight; // the two distances and how close the camera is to something (0-1); how far the line of sight reaches from the camera
  float clearOfSight(vec3 mid, float R, float crown) {
    vec3 a = mid - cameraPosition; a.y += uAway.z * max(R - ${CROWN} * crown, 0.0);
    float k = clamp(dot(a, uSight) / max(dot(uSight, uSight), 1e-6), 0.0, 1.0); return smoothstep(uAway.x, uAway.y, length(a - uSight * k) / mix(R, crown, uAway.z));
  }`;

/** The photographs are lit from one direction; where the sun stands elsewhere, all trees are turned by CONFIG.forest.turn degrees. */
const TURN = THREE.MathUtils.degToRad(-(CONFIG.forest.turn ?? 0)), [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)].map((v) => v.toFixed(7));

/** Vector helpers shared by the shaders: the photographs were taken in a frame with x east, y north, z up. */
export const OCT_GLSL = /* glsl */`
  ${TURN ? `vec3 toTree(vec3 v) { return vec3(v.x * ${COS} + v.z * ${SIN}, v.x * ${SIN} - v.z * ${COS}, v.y); }
  vec3 toWorld(vec3 v) { return vec3(v.x * ${COS} + v.y * ${SIN}, v.z, v.x * ${SIN} - v.y * ${COS}); }` : `vec3 toTree(vec3 v) { return vec3(v.x, -v.z, v.y); }
  vec3 toWorld(vec3 v) { return vec3(v.x, v.z, -v.y); }`}
  // half of the trees are mirror images; mirrored in the upright plane through the sun, so the baked light stays right
  vec3 mirrorTree(vec3 v, vec2 side, float on) { v.xy -= side * (2.0 * dot(v.xy, side) * on); return v; }
  vec3 octDir(vec2 e) { e = e * 2.0 - 1.0; vec2 p = vec2(e.x + e.y, e.x - e.y) * 0.5; return normalize(vec3(p, max(1.0 - abs(p.x) - abs(p.y), 0.0))); }
  vec2 octUv(vec3 d) { d.z = max(d.z, 0.0); vec2 p = d.xy / (abs(d.x) + abs(d.y) + d.z); return vec2(p.x + p.y, p.x - p.y) * 0.5 + 0.5; }
  void octBasis(vec3 d, out vec3 r, out vec3 u) { r = vec3(-d.y, d.x, 0.0); float n = length(r); r = n > 1e-4 ? r / n : vec3(1.0, 0.0, 0.0); u = cross(d, r); }`;

/** Shade and sky light at a point under or between the trees (uniforms from createSiteLight). */
export const SITE_LIGHT_GLSL = /* glsl */`
  uniform sampler2D tSite; uniform vec4 uSiteRect; uniform vec3 uSunDir;
  vec4 siteLight(vec2 xz) { return textureLod(tSite, (xz - uSiteRect.xy) * uSiteRect.zw, 0.0); } // x: height the shade reaches, y: canopy height, z: canopy cover`;

/** Optional (CONFIG.forest.solid): GLSL for `vec2 solidShade(vec3 p)`, the shares of sun and sky that a building leaves to the trees behind it. */
export const SOLID = CONFIG.forest?.solid ?? '';

/** A renderer-side copy machine: draws `fragment` over one layer of a texture array. */
export function createCopier(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  return (target, layer, material) => {
    const prev = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, need = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    quad.material = material; renderer.setRenderTarget(target, layer); renderer.render(scene, camera); renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = auto; renderer.shadowMap.needsUpdate = need;
  };
}

/** Reads trees.bin: [count] then x, y, z (1/40, 1/100, 1/40 m), scale (1/80), type + mirror bit, brightness and hue variation. */
function readTrees(buffer) {
  const n = new DataView(buffer).getUint32(0, true), q = new Int16Array(buffer, 4, n * 3), b = new Uint8Array(buffer, 4 + n * 6);
  const list = new Array(n);
  for (let i = 0; i < n; i++) list[i] = { x: q[i * 3] / 40, y: q[i * 3 + 1] / 100, z: q[i * 3 + 2] / 40, s: b[i] / 80, type: b[n + i] & 127, mirror: b[n + i] >> 7, light: (b[2 * n + i] - 128) / 32, hue: (b[3 * n + i] - 128) / 32 };
  return list;
}

/** The trees of the list stand in a circle, the land is a square: its corners get trees like those at the rim of the circle. */
function plantCorners(trees, heightAt, reach, gap = 10.5) {
  const { minX, maxX, minZ, maxZ } = heightAt.bounds, rim = trees.filter((t) => Math.hypot(t.x, t.z) > reach - 150), key = (x, z) => Math.round(x / gap) * 4096 + Math.round(z / gap), taken = new Set();
  for (const t of rim) for (const dx of [-0.8, 0, 0.8]) for (const dz of [-0.8, 0, 0.8]) taken.add(key(t.x + dx * gap, t.z + dz * gap));
  let seed = 41; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let gx = minX + 3; gx < maxX - 3; gx += gap) for (let gz = minZ + 3; gz < maxZ - 3; gz += gap) {
    const x = gx + rnd() * gap * 0.7, z = gz + rnd() * gap * 0.7; if (Math.hypot(x, z) < reach || taken.has(key(x, z)) || rnd() > 0.95) continue;
    trees.push({ ...rim[(rnd() * rim.length) | 0], x, y: heightAt(x, z), z });
  }
}

/**
 * Light around the trees, worked out on a grid over the whole terrain: for every cell the height below which the
 * surrounding trees and hills hide the sun, the height of the canopy, and how closed it is.
 */
export function createSiteLight({ trees, info, heightAt, sunDir, size = 512 }) {
  const b = heightAt.bounds, x0 = b.minX, z0 = b.minZ, w = b.maxX - b.minX, d = b.maxZ - b.minZ, cx = w / (size - 1), cz = d / (size - 1);
  const top = new Float32Array(size * size), ground = new Float32Array(size * size), cover = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) top[j * size + i] = ground[j * size + i] = heightAt(x0 + i * cx, z0 + j * cz);
  for (const t of trees) {
    const v = info[t.type], R = v.crown * t.s, H = v.height * t.s, px = (t.x - x0) / cx, pz = (t.z - z0) / cz, ri = R / cx, rj = R / cz;
    for (let j = Math.max(0, Math.ceil(pz - rj)); j <= Math.min(size - 1, pz + rj); j++) for (let i = Math.max(0, Math.ceil(px - ri)); i <= Math.min(size - 1, px + ri); i++) {
      const r2 = ((i - px) / ri) ** 2 + ((j - pz) / rj) ** 2; if (r2 > 1) continue;
      const k = j * size + i, y = t.y + H * (1 - 0.4 * r2); if (y > top[k]) top[k] = y;
      cover[k] = Math.max(cover[k], v.dense * (1 - r2 * r2 * 0.6));
    }
  }
  // walk away from the sun, one grid row or column at a time, carrying the shade along
  const hx = sunDir.x / Math.hypot(sunDir.x, sunDir.z), hz = sunDir.z / Math.hypot(sunDir.x, sunDir.z), slope = sunDir.y / Math.hypot(sunDir.x, sunDir.z);
  const alongX = Math.abs(hx) / cx > Math.abs(hz) / cz, step = alongX ? cx / Math.abs(hx) : cz / Math.abs(hz), drop = step * slope; // metres per grid step, and how far the shade edge sinks
  const di = (step * hx) / cx, dj = (step * hz) / cz, shade = new Float32Array(size * size).fill(-1e3);
  const at = (a, i, j) => { i = Math.min(size - 1.001, Math.max(0, i)); j = Math.min(size - 1.001, Math.max(0, j)); const I = i | 0, J = j | 0, u = i - I, v = j - J, k = J * size + I; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + size] * (1 - u) + a[k + size + 1] * u) * v; };
  const up = (alongX ? di : dj) > 0;
  for (let n = 1; n < size; n++) {
    const a = up ? size - 1 - n : n;
    for (let c = 0; c < size; c++) { const i = alongX ? a : c, j = alongX ? c : a; shade[j * size + i] = Math.max(at(top, i + di, j + dj), at(shade, i + di, j + dj)) - drop; }
  }
  const blur = (src, r) => { // box blur, twice, in both directions
    let a = src; for (let p = 0; p < 2; p++) for (const [s, t] of [[1, size], [size, 1]]) { const o = new Float32Array(a.length); for (let l = 0; l < size; l++) { let sum = 0; const f = (n) => a[l * t + Math.min(size - 1, Math.max(0, n)) * s]; for (let n = -r; n <= r; n++) sum += f(n); for (let n = 0; n < size; n++) { o[l * t + n * s] = sum / (2 * r + 1); sum += f(n + r + 1) - f(n - r); } } a = o; } return a;
  };
  const high = blur(top, 2), closed = blur(cover, 2), H = THREE.DataUtils.toHalfFloat, data = new Uint16Array(size * size * 4);
  for (let k = 0; k < size * size; k++) { data[k * 4] = H(shade[k]); data[k * 4 + 1] = H(high[k]); data[k * 4 + 2] = H(closed[k]); data[k * 4 + 3] = H(ground[k]); }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const uniforms = { tSite: { value: tex }, uSiteRect: { value: new THREE.Vector4(x0 - cx / 2, z0 - cz / 2, 1 / (w + cx), 1 / (d + cz)) }, uSunDir: { value: sunDir.clone() } };
  const look = (a) => (x, z) => at(a, (x - x0) / cx, (z - z0) / cz);
  return { uniforms, shadeAt: look(shade), coverAt: look(closed), topAt: look(top) }; // topAt: height of the canopy, or of the ground where there is none
}

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 aPos;   // x, y, z of the foot, scale
  attribute vec4 aKind;  // type, mirrored (+ twice the number of the tree), brightness, hue
  uniform vec4 uShape[TYPES]; // middle of the tree (x east, y north, z up) and radius, in metres at scale 1
  uniform float uCrown[TYPES]; // width of the crown (radius, metres at scale 1)
  uniform vec2 uSide; uniform float uGrow, uNear; uniform vec3 uSunTree; uniform sampler2D tOutline, tNear;
  varying vec4 vA, vB, vC; varying vec3 vWeight, vWorld; varying vec2 vTint; varying float vFade, vSize;
  varying vec4 vCell0, vCrown; varying vec3 vCell1, vToCam; varying vec2 vHill;
  ${OCT_GLSL}
  // how far a tree reaches towards this corner of its card (position.z), in one of the photographs: tools/live3d/tree_outlines.py
  float outline(vec2 cell) { return texelFetch(tOutline, ivec2(position.z + 0.5, (floor(aKind.x + 0.5) * FRAMES + cell.y) * FRAMES + cell.x + 0.5), 0).r * 1.25; }
  void view(vec2 cell, vec3 q, vec3 ray, float R, out vec4 o) {
    vec3 d = octDir(cell / (FRAMES - 1.0)), r, u; octBasis(d, r, u);
    float k = dot(ray, d); vec3 hit = q - ray * (dot(q, d) / k);
    o = vec4(0.5 + 0.5 * dot(hit, r) / R, 0.5 - 0.5 * dot(hit, u) / R, 0.5 * dot(ray, r) / k, -0.5 * dot(ray, u) / k);
  }
  void main() {
    #ifdef HILLS
      float mirrored = 0.0; vHill = vec2(aPos.y, aKind.y); // foot of the tree, and its share of the sun
    #else
      float mirrored = mod(aKind.y, 2.0);
    #endif
    vec4 shape = uShape[int(aKind.x + 0.5)]; float s = aPos.w * uGrow, R = shape.w * s;
    vec3 mid = aPos.xyz + toWorld(mirrorTree(shape.xyz, uSide, mirrored)) * s;
    #ifdef SUN_VIEW // the tree as the sun sees it, for the shadow map
      vec2 at = position.xy * 1.083; vec3 r, u; octBasis(uSunTree, r, u); vec3 q = (r * at.x + u * at.y) * R;
      vWorld = mid + toWorld(mirrorTree(q, uSide, mirrored)); vA = vec4(at * vec2(0.5, -0.5) + 0.5, aKind.x, 0.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    #else
      vec3 cam = mirrorTree(toTree(cameraPosition - mid), uSide, mirrored); float dist = length(cam); vec3 d = cam / dist, r, u; octBasis(d, r, u);
      #ifdef HILLS
        vFade = 1.0;
      #else
        int id = int(aKind.y * 0.5); vFade = 1.0 - uNear * texelFetch(tNear, ivec2(id & 255, id >> 8), 0).r; // what the model of this tree leaves to its photograph: see trees.js
      #endif
      vec2 g = clamp(octUv(d), 0.0, 1.0) * (FRAMES - 1.0);
      #ifdef HILLS // so far away that the nearest photograph alone will do
        vec2 b = floor(g + 0.5), at = position.xy * outline(b); vec3 q = (r * at.x + u * at.y) * R, ray = normalize(q - cam); view(b, q, ray, R, vA); vCell0 = vec4(b, b); vCell1 = vec3(b, aKind.x);
      #else
        vec2 b = min(floor(g), FRAMES - 2.0), f = g - b, b1 = b + (f.x > f.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)), at = position.xy * max(outline(b), max(outline(b1), outline(b + 1.0)));
        vec3 q = (r * at.x + u * at.y) * R, ray = normalize(q - cam); view(b, q, ray, R, vA); view(b1, q, ray, R, vB); view(b + 1.0, q, ray, R, vC);
        vWeight = pow(vec3(1.0 - max(f.x, f.y), abs(f.x - f.y), min(f.x, f.y)), vec3(mix(3.0, 7.0, smoothstep(70.0, 200.0, dist)))); vWeight /= vWeight.x + vWeight.y + vWeight.z; // mostly the nearest photograph: crisp leaves
        vWeight = max(vWeight - 0.05, 0.0); vWeight /= vWeight.x + vWeight.y + vWeight.z; // the ones that would hardly show are left out
        vCell0 = vec4(b, b1); vCell1 = vec3(b + 1.0, aKind.x);
      #endif
      vTint = aKind.zw; vSize = R;
      vCrown = vec4(mid, uCrown[int(aKind.x + 0.5)] * s);
      vWorld = mid + toWorld(mirrorTree(q, uSide, mirrored)); vToCam = toWorld(mirrorTree(d, uSide, mirrored));
      vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0); gl_Position = projectionMatrix * mvPosition;
      vec4 near = projectionMatrix * viewMatrix * vec4(vWorld + vToCam * R * 0.45, 1.0); gl_Position.z = near.z / near.w * gl_Position.w; // the leaves stand in front of the card's plane
      if (vFade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      #include <fog_vertex>
    #endif
  }`;

const FRAG = /* glsl */`
  precision highp sampler2DArray;
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2DArray tLeaf, tShade; uniform float uFramePx; uniform vec4 uLight[TYPES]; // rgb: colour of sky light on the leaves, w: scale of the sunlit photograph
  uniform vec3 uSunColor, uSkyColor; uniform vec2 uTune; uniform sampler2D tLeaves; uniform float uPalm[TYPES];
  varying vec4 vA, vB, vC; varying vec3 vWeight, vWorld; varying vec2 vTint; varying float vFade, vSize;
  varying vec4 vCell0, vCrown; varying vec3 vCell1, vToCam; varying vec2 vHill;
  ${SITE_LIGHT_GLSL}${SOLID}${CLEAR_GLSL}
  // where a photograph shows what is seen here: moved by the depth of the crown's surface (not of every single leaf: that would smear them)
  vec2 moved(vec4 v, vec2 cell) { return v.xy + v.zw * (textureLod(tShade, vec3((cell + clamp(v.xy, 0.035, 0.965)) / FRAMES, vCell1.z), log2(uFramePx / 32.0)).g * 2.0 - 1.0); }
  float soft = 0.7; // half a mip level sharper than the default
  void photo(vec2 uv, vec4 d, vec2 cell, float w, inout vec4 sun, inout vec2 rest) {
    if (w < 0.002) return;
    vec2 dx = d.xy * (soft / FRAMES), dy = d.zw * (soft / FRAMES), inside = step(0.004, uv) * step(uv, vec2(0.996));
    vec3 p = vec3((cell + uv) / FRAMES, vCell1.z); vec4 a = textureGrad(tLeaf, p, dx, dy); vec2 b = textureGrad(tShade, p, dx, dy).rg;
    float k = a.a * w * inside.x * inside.y; sun += vec4(a.rgb * a.rgb, 1.0) * k; rest += vec2(b.r * b.r, b.g * 2.0 - 1.0) * k;
  }
  // the single leaves that belong to a photograph: laid over it where it is drawn larger than it is, which would look smeared
  vec2 leaves(vec2 uv, vec4 d, vec2 cell) { float k = 2.0 * vSize / ${LEAVES_M}; vec4 t = textureGrad(tLeaves, uv * k + cell * 0.377 + vTint.x, d.xy * k * 0.7, d.zw * k * 0.7); return uPalm[int(vCell1.z + 0.5)] > 0.5 ? t.ba : t.rg; }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec4 sun = vec4(0.0), dA = vec4(dFdx(vA.xy), dFdy(vA.xy)); vec2 rest = vec2(0.0), leaf = vec2(0.5);
    #ifndef HILLS
    vec4 dB = vec4(dFdx(vB.xy), dFdy(vB.xy)), dC = vec4(dFdx(vC.xy), dFdy(vC.xy));
    #endif
    float noise = ign(gl_FragCoord.xy); if (vFade < 1.0 && noise > vFade) discard; // the near tree fills these pixels
    float texel = length(abs(dA.xy) + abs(dA.zw)) * uFramePx * 0.7, larger = 0.0, huge = 0.0; // photograph pixels per screen pixel; how much the single leaves count; how much only they do
    #ifdef HILLS
      photo(moved(vA, vCell0.xy), dA, vCell0.xy, 1.0, sun, rest);
    #else
      vec2 uA = vec2(0.0), uB = uA, uC = uA; if (vWeight.x > 0.0) uA = moved(vA, vCell0.xy); if (vWeight.y > 0.0) uB = moved(vB, vCell0.zw); if (vWeight.z > 0.0) uC = moved(vC, vCell1.xy); larger = 1.0 - smoothstep(0.7, 1.3, texel);
      if (larger <= noise) { photo(uA, dA, vCell0.xy, vWeight.x, sun, rest); photo(uB, dB, vCell0.zw, vWeight.y, sun, rest); photo(uC, dC, vCell1.xy, vWeight.z, sun, rest); }
      else { // up close every leaf comes from one of the three photographs: mixing them would blur it. The leaf on top wins, and the heavier a photograph weighs, the more of its leaves are on top
        huge = 1.0 - smoothstep(0.15, 0.5, texel); soft *= 1.0 + huge * 1.4 / max(texel, 0.05); // drawn so large that one sees its pixels: then it only says how bright the foliage is, the leaves come from the picture of leaves
        vec2 lA = vec2(0.0), lB = lA, lC = lA; if (vWeight.x > 0.0) lA = leaves(uA, dA, vCell0.xy); if (vWeight.y > 0.0) lB = leaves(uB, dB, vCell0.zw); if (vWeight.z > 0.0) lC = leaves(uC, dC, vCell1.xy);
        vec3 top = pow(vec3(lA.x, lB.x, lC.x) * 0.98 + 0.01, 1.0 / max(vWeight, 1e-3)); int it = top.x >= max(top.y, top.z) ? 0 : top.y >= top.z ? 1 : 2, most = vWeight.x >= max(vWeight.y, vWeight.z) ? 0 : vWeight.y >= vWeight.z ? 1 : 2;
        leaf = it == 0 ? lA : it == 1 ? lB : lC; if (it == 0) photo(uA, dA, vCell0.xy, 1.0, sun, rest); else if (it == 1) photo(uB, dB, vCell0.zw, 1.0, sun, rest); else photo(uC, dC, vCell1.xy, 1.0, sun, rest);
        if (it != most && (sun.a < 0.3 || sun.r > 0.93 * sun.g)) { // trunks and branches: from the main photograph only
          vec4 a = vec4(0.0); vec2 b = vec2(0.0); if (most == 0) photo(uA, dA, vCell0.xy, 1.0, a, b); else if (most == 1) photo(uB, dB, vCell0.zw, 1.0, a, b); else photo(uC, dC, vCell1.xy, 1.0, a, b);
          if (sun.a >= 0.3 || a.r > 0.93 * a.g) { sun = a; rest = b; leaf = most == 0 ? lA : most == 1 ? lB : lC; }
        }
      }
    #endif
    float n = 1.0 / max(sun.a, 1e-3); vec3 lit = sun.rgb * n; rest *= n; vec3 P = vWorld + vToCam * (rest.y * vSize); float bark = smoothstep(0.86, 1.0, lit.r / max(lit.g, 1e-4)), grain = 1.0; // trunks are brown, leaves are green
    #ifndef HILLS
    sun.a *= 1.0 + (leaf.x - 0.5) * 1.5 * larger * (1.0 - bark); grain = mix(1.0, 2.0 * leaf.y, larger * (0.5 + 0.4 * huge) * (1.0 - bark));
    #endif
    // up close the outline is cut sharp; further away coverage is kept as it is, a little fuller to make up for the blending
    float alpha = clamp((sun.a - mix(0.36, 0.30, smoothstep(0.5, 1.6, texel))) * mix(3.4, 2.0, smoothstep(0.5, 1.6, texel)) + 0.5, 0.0, 1.0) * smoothstep(0.02, 0.12, sun.a) + (noise - 0.5) * 0.2;
    #ifndef HILLS
    alpha *= clearOfSight(vCrown.xyz, vSize, vCrown.w); // too close: dissolves
    #endif
    if (alpha < 0.1) discard;
    vec4 L = uLight[int(vCell1.z + 0.5)]; L.rgb = mix(L.rgb, vec3(1.10, 1.0, 0.75) * dot(L.rgb, vec3(0.2126, 0.7152, 0.0722)), bark); // the photographs by sky light have no colour of their own
    #ifdef HILLS // only the upper part of a crown stands above its neighbours
      float up = (P.y - vHill.x) / (2.0 * vSize), open = vHill.y * smoothstep(0.32, 0.66, up), sky = mix(uTune.x, 0.95, smoothstep(0.12, 0.85, up));
    #else
    // light from around the tree: the shade of its neighbours climbs up from below, and the sky opens towards the top of the canopy
    // (looked up where the sun's ray enters this tree's own crown: the photographs already hold the shade inside it)
    vec3 rel = P - vCrown.xyz; float along = dot(rel, uSunDir), half2 = max(along * along - dot(rel, rel) + vCrown.w * vCrown.w, 0.0); vec3 E = P + uSunDir * max(sqrt(half2) - along, 0.0);
    vec4 site = siteLight(E.xz); float open = smoothstep(-2.2, 2.2, E.y - site.x);
    float sky = mix(1.0, uTune.x, smoothstep(-3.0, 7.0, site.y - P.y) * site.z);
    #endif
    vec3 tint = vec3(1.0 + 0.045 * vTint.y, 1.0, 1.0 - 0.06 * vTint.y) * exp2(vTint.x * 0.16);
    vec3 c = tint * grain * (lit * L.w * uSunColor * mix(uTune.y, 1.0, open)${SOLID && ' * solidShade(P).x'} + rest.x * L.rgb * uSkyColor * sky${SOLID && ' * solidShade(P).y'});
    gl_FragColor = vec4(c, alpha);
    #include <fog_fragment>
  }`;

const SHADOW_FRAG = /* glsl */`
  #include <packing>
  uniform sampler2D tShadow; uniform vec2 uShadowTiles; varying vec4 vA;
  void main() {
    float k = floor(vA.z + 0.5); vec2 cell = vec2(mod(k, uShadowTiles.x), floor(k / uShadowTiles.x));
    if (textureLod(tShadow, (cell + clamp(vA.xy, 0.004, 0.996)) / uShadowTiles, 0.0).r < 0.5) discard;
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
  }`;

export async function createForest({ renderer, scene, lights, heightAt }) {
  const meta = await json(`${PATH}${FIRST}/trees.json`), T = meta.trees, N = T[0].N;
  const [buffer, shadowBitmap] = await Promise.all([bytes(CONFIG.forest.list ?? `${PATH}trees.bin`), bitmap(`${PATH}${FIRST}/shadow.webp`)]);
  const trees = readTrees(buffer), { sunDir } = lights;
  if (CONFIG.forest.corners) plantCorners(trees, heightAt, CONFIG.forest.corners);
  trees.forEach((t, i) => { t.id = i; });
  const info = T.map((t) => ({ crown: t.crown, height: t.H, dense: t.dense ?? 0.9 }));
  const site = createSiteLight({ trees, info, heightAt, sunDir });

  // ---- photographs → two texture arrays (one layer per tree type) ----
  const array = (size, format) => { const rt = new THREE.WebGLArrayRenderTarget(size, size, T.length, { format, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); rt.texture.format = format; rt.texture.type = THREE.UnsignedByteType; rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter; rt.texture.magFilter = THREE.LinearFilter; rt.texture.anisotropy = 2; return rt; };
  const large = QUALITY.treePx ?? 128, copy = createCopier(renderer);
  const reader = (body) => new THREE.ShaderMaterial({ uniforms: { src: { value: null }, W: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D src; uniform int W; void main() { ivec2 p = ivec2(gl_FragCoord.xy); ${body} }` });
  const toLeaf = reader('gl_FragColor = vec4(texelFetch(src, p, 0).rgb, texelFetch(src, p + ivec2(0, W), 0).r);'), toShade = reader('gl_FragColor = vec4(texelFetch(src, p + ivec2(0, 2 * W), 0).r, texelFetch(src, p + ivec2(W / 2, 2 * W), 0).r, 0.0, 1.0);');
  /** The photographs of all types, `px` pixels each. With `breathe` (see prepare.js) one after the other while the scene runs. */
  async function photographs(px, breathe = null) {
    const W = N * px, leaf = array(W, THREE.RGBAFormat), shade = array(W / 2, THREE.RGFormat); let left = T.length;
    const develop = async (t, layer) => {
      const image = await bitmap(`${PATH}${px}/${t.name}.webp`), src = new THREE.Texture(image); await breathe?.();
      Object.assign(src, { flipY: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace, needsUpdate: true });
      leaf.texture.generateMipmaps = shade.texture.generateMipmaps = !--left; // the smaller copies are made once, when all are in
      toLeaf.uniforms.W.value = toShade.uniforms.W.value = W; toLeaf.uniforms.src.value = toShade.uniforms.src.value = src; copy(leaf, layer, toLeaf); copy(shade, layer, toShade); src.dispose(); image.close?.();
    };
    if (breathe) for (const [i, t] of T.entries()) await develop(t, i); else await Promise.all(T.map(develop));
    if (px === large) { toLeaf.dispose(); toShade.dispose(); }
    return { leaf, shade };
  }
  let pictures = await photographs(FIRST);
  const shadowTex = new THREE.Texture(shadowBitmap); Object.assign(shadowTex, { flipY: false, colorSpace: THREE.NoColorSpace, needsUpdate: true });

  const outline = new THREE.DataTexture(Uint8Array.from(atob(meta.outline), (c) => c.charCodeAt(0)), 8, T.length * N * N, THREE.RedFormat); outline.needsUpdate = true;

  // ---- one material for every tree ----
  const st = new THREE.Vector3(sunDir.x * Math.cos(TURN) + sunDir.z * Math.sin(TURN), sunDir.x * Math.sin(TURN) - sunDir.z * Math.cos(TURN), sunDir.y), side = new THREE.Vector2(-st.y, st.x).normalize(), f = CONFIG.forest;
  const defines = { TYPES: T.length, FRAMES: `${N}.0` }, light = (list) => list.map((t) => new THREE.Vector4(t.tint[0] * t.sky, t.tint[1] * t.sky, t.tint[2] * t.sky, t.sun));
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...site.uniforms,
    tLeaf: { value: pictures.leaf.texture }, tShade: { value: pictures.shade.texture }, uFramePx: { value: FIRST }, tShadow: { value: shadowTex }, uShadowTiles: { value: new THREE.Vector2(...meta.shadow) },
    uShape: { value: T.map((t) => new THREE.Vector4(...t.c, t.R)) }, uCrown: { value: T.map((t) => t.crown) }, uLight: { value: light(T) },
    tOutline: { value: outline }, tLeaves: { value: createLeaves() }, uPalm: { value: T.map((t) => (/^(coco|areca)/.test(t.name) ? 1 : 0)) }, uSide: { value: side }, uSunTree: { value: st }, uGrow: { value: 1 }, tNear: { value: null }, uNear: { value: 0 },
    uSunColor: { value: new THREE.Color(lights.sun.color).multiplyScalar(lights.sun.intensity * f.sun) }, uSkyColor: { value: new THREE.Color().fromArray(f.sky) }, uTune: { value: new THREE.Vector2(f.deepSky, f.deepSun) },
    uAway: { value: new THREE.Vector3(...TOO_CLOSE, 0) }, uSight: { value: new THREE.Vector3() },
  };
  /** Which trees make way for the view (see controls.js, `sight`); without `sight` all those right at the camera. */
  function clear(camera, sight = null) {
    const k = sight?.close ?? 0; uniforms.uAway.value.set(...TOO_CLOSE.map((v, i) => v + (IN_SIGHT[i] - v) * k), k);
    if (k) uniforms.uSight.value.subVectors(sight.end, camera.position).multiplyScalar(k); else uniforms.uSight.value.setScalar(0);
  }
  /** clearOfSight() of CLEAR_GLSL: has a tree with its middle `rel` away from the camera made way entirely? */
  const gone = (rel, R, crown) => { const { uAway: { value: { x, z } }, uSight: { value: s } } = uniforms; rel.y += z * Math.max(R - CROWN * crown, 0); return rel.addScaledVector(s, -THREE.MathUtils.clamp(rel.dot(s) / Math.max(s.lengthSq(), 1e-6), 0, 1)).length() < x * (R + (crown - R) * z); };
  const material = new THREE.ShaderMaterial({ name: 'Forest', defines, uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true, alphaToCoverage: true, side: THREE.DoubleSide }); // mirrored trees show their card's back
  const depth = new THREE.ShaderMaterial({ name: 'ForestShadow', defines: { ...defines, SUN_VIEW: '' }, uniforms, vertexShader: VERT, fragmentShader: SHADOW_FRAG, side: THREE.DoubleSide });

  // ---- cards, in tiles of the forest so the ones outside the view are skipped ----
  // a card has its middle and eight corners, which the shader puts where the tree ends
  const card = new THREE.BufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, ...Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4), k]).flat()], 3)); card.setIndex(Array.from({ length: 8 }, (_, k) => [0, 1 + k, 1 + (k + 1) % 8]).flat());
  function tile(list, mat) { // one card per tree in `list`
    const n = list.length, g = new THREE.InstancedBufferGeometry(); g.index = card.index; g.setAttribute('position', card.attributes.position); g.instanceCount = n;
    const p = new Float32Array(n * 4), k = new Float32Array(n * 4), box = new THREE.Box3(), v = new THREE.Vector3();
    list.forEach((t, i) => { const R = T[t.type].R * t.s; p.set([t.x, t.y, t.z, t.s], i * 4); k.set([t.type, t.sun ?? t.mirror + 2 * t.id, t.light, t.hue], i * 4); box.expandByPoint(v.set(t.x - R, t.y - 1, t.z - R)); box.expandByPoint(v.set(t.x + R, t.y + 2 * R, t.z + R)); });
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(p, 4)); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(k, 4));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'ForestTile'; mesh.layers.set(2); mesh.matrixAutoUpdate = false; return mesh;
  }
  const group = new THREE.Group(), tiles = []; group.name = 'Forest';
  const cells = new Map(), size = 90;
  for (const t of trees) { const k = `${Math.floor(t.x / size)},${Math.floor(t.z / size)}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(t); }
  for (const list of cells.values()) { const mesh = tile(list, material); mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.renderOrder = ORDER.forest; group.add(mesh); tiles.push({ mesh, middle: mesh.geometry.boundingSphere.center, from: new THREE.Vector3(1e9, 0, 0), near: new Float32Array(list.length) }); }
  /** Nearest trees first: what stands behind them then costs next to nothing. A tile is sorted again when one looks at it from another side. */
  const eye = new THREE.Vector3(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4();
  function update(camera) {
    frustum.setFromProjectionMatrix(viewMatrix(camera, m4)); eye.setFromMatrixPosition(camera.matrixWorld);
    let left = 8; // tiles sorted per picture at most
    for (const { mesh, middle, from, near } of tiles) {
      const g = mesh.geometry; if (eye.distanceTo(from) < 3 + 0.2 * eye.distanceTo(middle) || !frustum.intersectsBox(g.boundingBox)) continue; if (!left--) break; from.copy(eye);
      const { aPos, aKind } = g.attributes, p = aPos.array, k = aKind.array, n = near.length; for (let i = 0; i < n; i++) near[i] = Math.hypot(p[i * 4] - eye.x, p[i * 4 + 1] - eye.y, p[i * 4 + 2] - eye.z);
      const order = [...near.keys()].sort((a, b) => near[a] - near[b]), p0 = p.slice(), k0 = k.slice(); order.forEach((j, i) => { for (let c = 0; c < 4; c++) { p[i * 4 + c] = p0[j * 4 + c]; k[i * 4 + c] = k0[j * 4 + c]; } }); aPos.needsUpdate = aKind.needsUpdate = true;
    }
  }

  // ---- for the hills beyond the terrain (hills.js) ----
  /** Lists of trees { x, y, z, s, type, sun, light, hue } -> a group with one mesh per list. */
  function cards(lists) {
    const far = new THREE.ShaderMaterial({ name: 'HillTrees', defines: { ...defines, HILLS: '' }, uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true, alphaToCoverage: true });
    const hills = new THREE.Group(); for (const list of lists) { const mesh = tile(list, far); mesh.renderOrder = 890; hills.add(mesh); }
    return hills;
  }
  /** { name: share } -> a function that turns a random number 0-1 into a tree type. */
  function mix(shares) {
    const list = Object.entries(shares).map(([name, v]) => [T.findIndex((t) => t.name === name), v]).filter(([i]) => i >= 0), sum = list.reduce((a, [, v]) => a + v, 0);
    return (r) => { r *= sum; for (const [i, v] of list) if ((r -= v) <= 0) return i; return list[0][0]; };
  }
  /** The scene starts with small photographs; the large ones take their place when they have arrived. */
  async function finer(breathe) {
    if (large === FIRST) return;
    const { trees: list } = await json(`${PATH}${large}/trees.json`), before = pictures; pictures = await photographs(large, breathe);
    uniforms.tLeaf.value = pictures.leaf.texture; uniforms.tShade.value = pictures.shade.texture; uniforms.uFramePx.value = large; uniforms.uLight.value = light(list); before.leaf.dispose(); before.shade.dispose();
  }
  return { group, update, clear, gone, finer, cards, mix, trees, meta, material, uniforms, site, siteAt: (x, z) => ({ cover: site.coverAt(x, z), shade: site.shadeAt(x, z) }) };
}
