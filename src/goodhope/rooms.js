import * as THREE from 'three';
import { CONFIG, QUALITY, floorHeight } from './config.js';
import { DIR, pack } from './files.js';
import { MOVING_GLSL, UNIT_PI, sunChunk } from './light.js';
import { MIRROR_GLSL, createMirrors } from './mirrors.js';
import { REFLECTION_GLSL, createReflections } from './reflections.js';
import { FLATS, LOBBY, SIDES, place } from './plan.js';
import { CASTERS } from './plants.js';
import { NOISE_GLSL } from '../hero/ground.js';
import { bytes, decode } from '../hero/prefetch.js';
import { texture } from '../hero/assets.js';

/**
 * The furnished floor: four flats, lobby and stairs. It exists once and is put on the storey the visitor chose.
 *
 * Walls, floors, doors, kitchens and baths are drawn by one shader from their position, as outside (colours and finishes
 * are the ones of tools/mockups/good-hope/gh_mats.py). Furniture carries photographs of real pieces (Amazon Berkeley
 * Objects, CC BY 4.0). Daylight and lamps were worked out offline in two versions: with the ceiling on, and for the
 * building opened from above; the sun itself is live and comes in through the windows.
 */
const PAINT = 0, OAK = 1, SLABS = 2, MARBLE = 3, GRANITE = 4, WOOD = 5, PLAIN = 6, METAL = 7, BRUSHED = 8, CLOTH = 9, LAMP = 10;
/** kind, colour (linear), roughness, shine, then: tile [width, height, joint, shift, difference] + second and joint colour, or how much light goes through cloth, or strength of a lamp */
const tile = (w, h, gap, shift, vary, c1, c2, joint, rough) => [SLABS, c1, rough, 1, [w, h, gap, shift], c2, joint, vary];
const LOOK = {
  wall: [PAINT, [0.80, 0.775, 0.725], 0.62, 0.8], ceiling: [PAINT, [0.86, 0.855, 0.84], 0.7, 0.8], sage: [PAINT, [0.255, 0.300, 0.225], 0.62, 0.8], sand: [PAINT, [0.56, 0.435, 0.295], 0.62, 0.8], blue: [PAINT, [0.20, 0.27, 0.33], 0.62, 0.8],
  skirting: [PLAIN, [0.74, 0.72, 0.68], 0.3, 1], oak: [OAK, [0.42, 0.255, 0.135], 0.26, 1],
  tile: tile(0.6, 0.6, 0.0016, 0, 0.05, [0.62, 0.595, 0.545], [0.66, 0.635, 0.585], [0.40, 0.38, 0.34], 0.12), lobbytile: tile(0.8, 0.8, 0.0022, 0, 0.035, [0.50, 0.51, 0.47], [0.55, 0.56, 0.515], [0.30, 0.30, 0.27], 0.08),
  greentile: tile(0.3, 0.3, 0.0028, 0, 0.12, [0.075, 0.150, 0.108], [0.100, 0.190, 0.138], [0.25, 0.29, 0.25], 0.12), greenfloor: tile(0.3, 0.3, 0.0028, 0, 0.12, [0.135, 0.225, 0.170], [0.165, 0.265, 0.205], [0.25, 0.28, 0.25], 0.3),
  whitetile: tile(0.3, 0.6, 0.002, 0, 0.03, [0.74, 0.73, 0.70], [0.77, 0.76, 0.73], [0.50, 0.49, 0.46], 0.08), subway: tile(0.20, 0.066, 0.0024, 0.5, 0.05, [0.70, 0.705, 0.67], [0.76, 0.765, 0.73], [0.44, 0.44, 0.41], 0.07),
  teak: [WOOD, [0.270, 0.125, 0.055], 0.32, 1], oakwood: [WOOD, [0.40, 0.235, 0.120], 0.41, 1], walnut: [WOOD, [0.115, 0.050, 0.022], 0.37, 1],
  white: [PLAIN, [0.80, 0.79, 0.765], 0.22, 1], cream: [PLAIN, [0.72, 0.68, 0.60], 0.3, 1], green: [PLAIN, [0.115, 0.165, 0.115], 0.35, 0.45], greylam: [PLAIN, [0.30, 0.31, 0.30], 0.4, 0.6],
  granite: [GRANITE, [0.016, 0.017, 0.018], 0.10, 1.1, [0, 0, 0, 0], [0.16, 0.165, 0.17]], step: [GRANITE, [0.34, 0.335, 0.32], 0.22, 1.1, [0, 0, 0, 0], [0.16, 0.16, 0.155]], sill: [GRANITE, [0.022, 0.024, 0.024], 0.14, 1.1, [0, 0, 0, 0], [0.12, 0.125, 0.12]],
  marble: [MARBLE, [0.60, 0.555, 0.47], 0.09, 1.1, [0.9, 0, 0, 0], [0.30, 0.235, 0.165]],
  steel: [METAL, [0.60, 0.60, 0.60], 0.24, 1], brushed: [BRUSHED, [0.60, 0.60, 0.59], 0.24, 1], chrome: [METAL, [0.80, 0.81, 0.82], 0.07, 1], brass: [METAL, [0.72, 0.49, 0.21], 0.22, 1], mirror: [METAL, [0.90, 0.92, 0.91], 0.0, 1],
  black: [PLAIN, [0.016, 0.016, 0.017], 0.38, 1], blackglass: [PLAIN, [0.006, 0.006, 0.007], 0.03, 1.1], ceramic: [PLAIN, [0.82, 0.82, 0.80], 0.06, 1.2], clay: [PLAIN, [0.40, 0.17, 0.085], 0.7, 1], plastic: [PLAIN, [0.80, 0.80, 0.78], 0.35, 1],
  paper: [PLAIN, [0.78, 0.77, 0.73], 0.8, 0.8], red: [PLAIN, [0.40, 0.030, 0.018], 0.4, 1], orange: [PLAIN, [0.60, 0.185, 0.018], 0.42, 1], lime: [PLAIN, [0.215, 0.300, 0.035], 0.42, 1], yellow: [PLAIN, [0.62, 0.36, 0.03], 0.4, 1], coir: [CLOTH, [0.135, 0.080, 0.038], 0.95, 0.3],
  linen: [CLOTH, [0.60, 0.53, 0.42], 0.9, 0.4, [0.28, 0, 0, 0]], sheer: [CLOTH, [0.72, 0.71, 0.68], 0.9, 0.2, [0.5, 1, 0, 0]], greencloth: [CLOTH, [0.105, 0.165, 0.095], 0.9, 0.4, [0.15, 0, 0, 0]], ochrecloth: [CLOTH, [0.50, 0.27, 0.055], 0.9, 0.4, [0.15, 0, 0, 0]],
  cove: [LAMP, [1, 0.70, 0.40], 0.5, 1, [6, 0, 0, 0]], down: [LAMP, [1, 0.80, 0.56], 0.5, 1, [40, 0, 0, 0]], bulb: [LAMP, [1, 0.68, 0.36], 0.5, 1, [26, 0, 0, 0]], sign: [LAMP, [0.95, 0.97, 1], 0.5, 1, [3, 0, 0, 0]],
  frame: [PLAIN, [0.78, 0.775, 0.75], 0.32, 1], glass: [PLAIN, [0.93, 0.955, 0.945], 0.0, 1], frost: [PLAIN, [0.80, 0.86, 0.84], 0.35, 1],
};
const f = (n) => Number(n).toFixed(5), vec = (a) => `vec${a.length}(${a.map(f).join(', ')})`;
/** Order of drawing: furniture, then the walls, then everything outside. So the graphics card skips all that is hidden behind them, which is most of it. */
const FIRST = -11;
/** the dark faces where walls are cut open: matt, in the light from above (no shading, so a cut wall looks solid) */
const CUT = [0.045, 0.060, 0.052];
/** A storey is opened this high above its floor (m); see also tour.js. */
const CUT_AT = 1.85;
/** So much of a wall's upper end is dark too (m): behind the outer walls stands a second, hidden one a finger's breadth further in, and its light edge would show as a dotted line. */
const RIM = 0.025;

const COMMON = /* glsl */`
  float rough = 0.6, metal = 0.0, spec = 1.0, bump = 0.0, through = 0.0, sunlit = 1.0, alpha = 1.0; vec3 glow = vec3(0.0), still = vec3(0.0), behind = vec3(0.0), gone = vec3(0.0);
  float nSoft(vec2 p, float s, float fine) { return textureLod(tNoise, p * s * 0.3333, fine).r; } // without its finest detail
  float rng(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
  vec2 lean, slope = vec2(0.0), tile = vec2(0.0); // as in shell.js: the edges of boards and tiles
  float joints(vec2 u, vec2 size, float shift, float j, out vec2 id) {
    vec2 cell = u / size; cell.x += shift * mod(floor(cell.y), 2.0); id = floor(cell);
    vec2 q = fract(cell) * size, e = min(q, size - q); float w = max(max(fwidth(u.x), fwidth(u.y)), 0.0003), full = min(1.0, j / w), t = clamp((min(e.x, e.y) - j * 0.5 + w * 0.5) / (1.5 * w), 0.0, 1.0);
    lean = (e.x < e.y ? vec2(q.x < size.x * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, q.y < size.y * 0.5 ? 1.0 : -1.0)) * 4.0 * t * (1.0 - t) / w * full;
    return (1.0 - t * t * (3.0 - 2.0 * t)) * full;
  }`;
const SURFACE = /* glsl */`
  vec3 an = abs(gn); vec2 q = an.y > 0.7 ? vec2(p.x, -p.z) : an.x > an.z ? vec2(-p.z, p.y) : vec2(p.x, p.y);
  vec4 first = table(id, 0), next = table(id, 1), more = table(id, 3); vec3 base = first.rgb, second = next.rgb; int kind = int(first.a); c = base; rough = fract(first.a) * 2.0; spec = next.a; vec2 fw = max(fwidth(q), vec2(1e-6)); float px = max(fw.x, fw.y); tile = uvm;
  if (kind == ${PAINT}) { c = base * mix(0.97, 1.025, rng(nA(q, 1.1), 0.3, 0.7)); bump = nC(q, 90.0) * 0.00016 * (1.0 - smoothstep(0.001, 0.004, px)); }
  else if (kind == ${OAK}) { // planks 1.25 m long, laid along the house
    vec2 k; float j = joints(uvm, vec2(1.25, 0.148), 0.37, 0.0012, k), r = hash2(k), shade = r < 0.35 ? mix(0.80, 0.96, r / 0.35) : r < 0.7 ? mix(0.96, 1.06, (r - 0.35) / 0.35) : mix(1.06, 1.20, (r - 0.7) / 0.3);
    vec3 t = pow(texture2D(tWood, (uvm + vec2(r * 9.7, r * 5.3)) * vec2(0.62, 0.85)).rgb, vec3(2.2)) / vec3(0.0467, 0.01233, 0.0020);
    c = base * mix(vec3(1.0), mix(vec3(t.g), t, 0.35), 0.85) * shade; c = mix(c, base * 0.22, j); rough = mix(rough - 0.05, rough + 0.10, rng(nB(q, 2.2), 0.3, 0.7)); slope = lean * 0.0005; bump = t.g * 0.00006;
  } else if (kind == ${SLABS}) {
    vec2 k; float j = joints(uvm, more.xy, more.w, more.z, k), r = hash2(k + float(id)), n = nB(q, 3.5); vec4 third = table(id, 2); float v = third.a;
    c = mix(base, second, r) * mix(1.0 - v, 1.0 + v * 0.7, rng(n, 0.3, 0.75)); c = mix(c, third.rgb, j); rough = mix(rough + (n - 0.5) * 0.14, 0.9, j); slope = lean * 0.0006;
  } else if (kind == ${MARBLE}) {
    vec2 u = q * more.x, w = u + (vec2(nSoft(u, 1.4, 2.0), nSoft(u + 5.0, 1.4, 2.0)) - 0.5) * 0.6; float v = 1.0 - smoothstep(0.0, 0.065, abs(nSoft(w, 1.15, 5.0) - 0.5)), v2 = 1.0 - smoothstep(0.0, 0.04, abs(nSoft(w + 3.7, 2.6, 5.0) - 0.5));
    c = mix(base * 0.9, base * 1.08, nSoft(u, 0.8, 2.0)); c = mix(c, second, v * 0.55); c = mix(c, second, v2 * 0.2);
  } else if (kind == ${GRANITE}) { float g = smoothstep(0.60, 0.70, nC(q, 95.0)) * smoothstep(0.42, 0.58, nC(q + 3.1, 21.0)); c = mix(base, second, mix(0.12, g, 1.0 - smoothstep(0.003, 0.012, sqrt(fw.x * fw.y)))); }
  else if (kind == ${WOOD}) {
    vec2 u = uvm + vec2(rnd * 7.3, rnd * 3.9); vec3 t = pow(texture2D(tWood, u * vec2(0.4, 0.9)).rgb, vec3(2.2)) / vec3(0.0467, 0.01233, 0.0020);
    float fine = mix(1.0, pow(texture2D(tWood, u * vec2(1.1, 4.7) + 0.37).g, 2.2) / 0.01233, 0.7 - 0.7 * smoothstep(0.0004, 0.0016, px)), far = 1.0 - smoothstep(0.0012, 0.005, px); // right in front of the eye a second, finer grain
    c = base * mix(vec3(1.0), mix(vec3(t.g), t, 0.35), 0.72) * mix(1.0, fine, 0.6) * mix(0.9, 1.1, hash2(vec2(rnd * 91.0, 3.0))) * (1.0 + (nA(vec2(u.x * 0.3, u.y), 1.3) - 0.5) * 0.35); bump = (t.g * 0.00003 + fine * 0.00002) * far;
  } else if (kind == ${METAL}) { metal = 1.0; if (rough > 0.01) rough += (nA(q, 1.6) - 0.5) * 0.08; }
  else if (kind == ${BRUSHED}) { metal = 1.0; float n = texture2D(tNoise, vec2(uvm.x * 11.0, uvm.y * 0.06)).b; rough = mix(0.18, 0.30, rng(n, 0.3, 0.7)); c *= mix(0.94, 1.04, n); }
  else if (kind == ${CLOTH}) { c *= mix(0.93, 1.05, rng(nB(q, 9.0), 0.3, 0.7)); through = more.x; float w = 1.0 - smoothstep(0.0006, 0.003, px); bump = (sin(uvm.x * 900.0) + sin(uvm.y * 900.0)) * 0.00003 * w; }
  else if (kind == ${LAMP}) { c = vec3(0.0); glow = base * more.x * UNIT * uLamps; }`;

/** What every material of the rooms has in common: oct-packed normals, cutting open, stored light, reflections, sun. */
function dress(m, uniforms, { key, vertexPars, vertexMain, normal, pars = '', main, double = false, cloth = false, polished = false, walls = 'true', solid = 'false' }) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uOpen; uniform vec3 uSun; varying vec3 vPos, vNor;\nvec3 unpackOct(vec2 o) { vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return normalize(n); }\nvec3 rgbe(vec4 c) { return c.rgb * exp2(c.a * 255.0 - 128.0); }\n${vertexPars}`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = ${normal};`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 w_ = vec4(transformed, 1.0); vec3 n_ = objectNormal;
        #ifdef USE_INSTANCING
          w_ = instanceMatrix * w_; n_ = mat3(instanceMatrix) * n_;
        #endif
        vPos = (modelMatrix * w_).xyz; vNor = n_;
        // Cut open, things in one and the same plane would flicker through each other: cupboards and the wall behind them, a wall as seen from the flat and from the lobby. So furniture and the backs of walls stay a hair behind.
        if (uOpen > 0.5) { float hair = ${solid} && dot(n_, cameraPosition - vPos) > 0.0 ? 0.0 : 0.0025; gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 + hair / length(mvPosition.xyz)), 1.0); }
        ${vertexMain}`)
      .replace('#include <shadowmap_vertex>', `${cloth || double ? 'if (dot(transformedNormal, (viewMatrix * vec4(uSun, 0.0)).xyz) < 0.0) transformedNormal = -transformedNormal; // cloth: both sides ask on the sunny side whether the sun gets there' : ''}\n#include <shadowmap_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        #define UNIT ${f(CONFIG.unit)}${cloth || double ? '\n#define LIGHT_THROUGH' : ''}
        varying vec3 vPos, vNor; uniform sampler2D tWood; uniform vec3 uSun; uniform float uOpen, uLamps, uHeads;
        ${NOISE_GLSL}${MOVING_GLSL}${REFLECTION_GLSL}${polished ? MIRROR_GLSL : ''}${COMMON}${pars}`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        float end = max(fwidth(vPos.y), 1e-5); if (vPos.y > uCutAt + 2.0 * end) { gl_FragColor = vec4(0.0); return; } // above the cut there is nothing to see; the dots right at it are still worked out, because their neighbours need them
        ${double || cloth ? '' : `float cutOpen = uOpen > 0.5 && ${walls} ? clamp((vPos.y - uCutAt + ${f(RIM)}) / end + 0.5, 0.0, 1.0) : 0.0; // the upper end of a cut wall, with a smooth edge`}
        { vec3 p = vPos, gn = normalize(vNor), c = vec3(0.5); ${main} diffuseColor.rgb = c; diffuseColor.a *= alpha; sunlit = 1.0 - smoothstep(uHeads - 0.05, uHeads, p.y); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.02, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (bump != 0.0 || slope != vec2(0.0)) {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * ((dFdx(bump) + dot(slope, dFdx(tile))) * r1 + (dFdy(bump) + dot(slope, dFdy(tile))) * r2) * (1.0 - smoothstep(0.012, 0.05, length(sx))) * smoothstep(0.08, 0.4, dot(normal, normalize(vViewPosition)))); // seen flat, fine relief hides itself
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = glow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix(spec, 1.0, metal); material.specularF90 *= mix(min(spec, 1.0), 1.0, metal); material.roughness = max(material.roughness, 0.02);')
      .replace('#include <lights_fragment_begin>', cloth || double ? sunChunk().replaceAll('RE_Direct( directLight', 'gone += directLight.color * max(dot(-geometryNormal, directLight.direction), 0.0); RE_Direct( directLight') : sunChunk())
      .replace('#include <lights_fragment_maps>', `
        irradiance += mix(still, behind, through) * ${UNIT_PI}; vec3 rv = normalize(vPos - cameraPosition), wn = inverseTransformDirection(normal, viewMatrix), wg = inverseTransformDirection(nonPerturbedNormal, viewMatrix), ro = reflect(rv, wn); ro -= 2.0 * min(dot(ro, wg), 0.0) * wg; // never into the surface itself
        ${cloth ? '' : `vec3 below; ${polished ? 'if (rough < 0.2 && vNor.y > 0.98 && onPolished(vPos, rough, below)) radiance += below; else' : ''} radiance += mix(roomView(vPos, wn, ro, min(rough + geometryRoughness * 0.5, 1.0), still * UNIT), still * UNIT, smoothstep(0.25, 0.8, geometryRoughness));`}`) // on thin round things (curtain rods, handles) a mirror picture would only flicker
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${cloth || double ? 'reflectedLight.directDiffuse *= 1.0 - through; reflectedLight.directDiffuse += gone * material.diffuseColor * RECIPROCAL_PI * through;' : ''}`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uCutLight, uCutAt;\nvoid main() {');
    if (!double && !cloth) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, ${vec(CUT)} * uCutLight, cutOpen);`);
  };
  m.customProgramCacheKey = () => `gh-room-${key}`;
  return m;
}

/** Pictures of the furniture: one file, cut into its parts in the browser. */
async function pictures(meta) {
  const name = QUALITY.fullPictures ? 'rooms-pictures' : 'rooms-pictures-small', data = await bytes(`${DIR}${name}.bin`), where = meta.pictures[name];
  return async (key, srgb) => {
    const [at, n] = where[key], bitmap = await decode(new Blob([new Uint8Array(data, at, n)], { type: 'image/webp' })), t = new THREE.Texture(bitmap);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
  };
}

/** `breathe` = pauses, so that the view outside keeps moving while the rooms are built (hero/prepare.js). */
export async function createRooms({ renderer, scene, camera, post, lights, light, garden = [], outside, onEnter = () => {}, breathe = () => {} }) {
  const file = await pack('rooms'), { meta } = file, small = QUALITY.fullPictures ? '' : '-small', mats = meta.materials, n = mats.length, of = (m) => LOOK[m] ?? LOOK.white;
  const reflections = createReflections({ renderer, scene, sky: lights.sky, leaveOut: garden, outside });
  const [closed, open] = ['rooms-light', 'rooms-open'].map((name) => texture(`${DIR}${name}${small}.webp`, { generateMipmaps: false, minFilter: THREE.LinearFilter, format: THREE.RedFormat, colorSpace: THREE.NoColorSpace })); // three grey pictures one above the other: brightness, share of red, share of blue
  const wood = QUALITY.fullPictures ? texture(`${DIR}rooms-wood.webp`, { repeat: true, anisotropy: 8 }) : light.uniforms.tWood.value; // sharper than the one the outside uses
  const lamps = { value: 1 }, cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  const uniforms = { ...light.uniforms, ...reflections.uniforms, tWood: { value: wood }, tClosed: { value: closed }, tOpen: { value: open }, uOpen: { value: 0 }, uLamps: lamps, uCutLight: { value: 1 }, uCutAt: { value: 1000 }, uHeads: { value: 1e4 } }; // uHeads = where the windows end: above that no sun comes in
  // What the materials look like, as a picture with a column for each. As constants in the shaders these tables take more room than the simplest graphics cards have: there the walls would be missing.
  const looks = new THREE.DataTexture(new Float32Array([
    ...mats.flatMap((m) => [...of(m)[1], of(m)[0] + of(m)[2] / 2]), ...mats.flatMap((m) => [...(of(m)[5] ?? [0, 0, 0]), of(m)[3]]), ...mats.flatMap((m) => [...(of(m)[6] ?? [0, 0, 0]), of(m)[7] ?? 0]), ...mats.flatMap((m) => of(m)[4] ?? [0, 0, 0, 0]),
  ]), n, 4, THREE.RGBAFormat, THREE.FloatType); looks.needsUpdate = true; uniforms.tLooks = { value: looks };
  const tables = `uniform sampler2D tLooks; vec4 table(int id, int row) { return texelFetch(tLooks, ivec2(id, row), 0); } bool isWall(int id) { int kind = int(table(id, 0).a); return kind == ${PAINT} || kind == ${SLABS}; }`; // rows: colour, kind + half the roughness; second colour, shine; colour of the joints, difference; the other numbers
  const ID = (m) => mats.indexOf(m);

  // ---- parts made by hand ----
  const info = 'attribute vec4 info; attribute vec2 uvm_; varying vec2 vUvm; varying float vRnd, vIdNo;', infoMain = 'vIdNo = info.z * 127.0; vRnd = info.w; vUvm = uvm_ * 63.998047;';
  const pars = `varying vec2 vUvm; varying float vRnd, vIdNo;\n#define vId int(vIdNo + 0.5)\n${tables}`, start = 'int id = vId; float rnd = vRnd; vec2 uvm = vUvm;';
  const standard = (o) => new THREE.MeshStandardMaterial({ color: 0xffffff, fog: false, clippingPlanes: [cut], clipShadows: true, shadowSide: THREE.DoubleSide, ...o });
  const walls = 'isWall(vId)'; // cupboards that are cut open show their inside
  const bits = (from) => mats.reduce((sum, m, i) => (i >= from && i < from + 32 && [PAINT, SLABS].includes(of(m)[0]) ? sum + 2 ** (i - from) : sum), 0), solid = `(((info.z > ${f(31.5 / 127)} ? ${bits(32)}u >> int(info.z * 127.0 - 31.5) : ${bits(0)}u >> int(info.z * 127.0 + 0.5)) & 1u) == 1u)`; // the same for the vertex shader
  const ofFlat = {
    key: 'flat', polished: true, walls, solid, normal: 'unpackOct(info.xy)', vertexPars: `${info} attribute vec4 lightUv; centroid varying vec4 vLightUv;`, vertexMain: `${infoMain} vLightUv = lightUv;`, pars: `${pars} centroid varying vec4 vLightUv; uniform sampler2D tClosed, tOpen;
      vec3 lit(sampler2D t, vec2 q) { q.y /= 3.0; float r = textureLod(t, q + vec2(0.0, ${f(1 / 3)}), 0.0).r * ${f(1 / meta.share)}, b = textureLod(t, q + vec2(0.0, ${f(2 / 3)}), 0.0).r * ${f(1 / meta.share)}; return max(textureLod(t, q, 0.0).r * 3.0 * vec3(r, 1.0 - r - b, b), 0.0); }`,
    main: `${start}${SURFACE} still = uOpen > 0.5 ? lit(tOpen, vLightUv.xy) : lit(tClosed, vLightUv.xy); still *= still * ${f(meta.white)} * (uOpen > 0.5 ? vLightUv.w : vLightUv.z);`,
  };
  const ofCorner = {
    key: 'corner', polished: true, walls, solid, normal: 'unpackOct(info.xy)', vertexPars: `${info} attribute vec4 light, open; centroid varying vec3 vStill;`, vertexMain: `${infoMain} vStill = rgbe(uOpen > 0.5 ? open : light);`, pars: `${pars} centroid varying vec3 vStill;`, main: `${start}${SURFACE} still = vStill;`,
  };
  const made = (values) => [['Rooms_flat', ofFlat], ['Rooms_corner', ofCorner]].map(([name, how]) => dress(standard({ name, side: THREE.DoubleSide }), values, how)), [flat, corner] = made(uniforms), [flatBeyond, cornerBeyond] = made({ ...uniforms, uOpen: { value: 0 } }); // the storeys below and above keep their own light when this one is cut open
  const clothOptions = (sheer) => ({
    key: sheer ? 'sheer' : 'cloth', cloth: true, normal: 'unpackOct(info.xy)', vertexPars: `${info} attribute vec4 light, back, open; centroid varying vec3 vStill, vBack;`,
    vertexMain: `${infoMain} vStill = rgbe(uOpen > 0.5 ? open : light); vBack = rgbe(uOpen > 0.5 ? open : back);`, pars: `${pars} centroid varying vec3 vStill, vBack;`,
    main: `${start}${SURFACE} bool face = gl_FrontFacing; still = face ? vStill : vBack; behind = face ? vBack : vStill;
      ${sheer ? 'float facing = abs(dot(gn, normalize(cameraPosition - p))); alpha = 1.0 - max(0.50 - 0.5 * pow(1.0 - facing, 1.6), 0.08);' : ''}`,
  });
  const cloth = dress(standard({ name: 'Rooms_cloth', side: THREE.DoubleSide }), uniforms, clothOptions(false));
  const sheer = dress(standard({ name: 'Rooms_sheer', side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true }), uniforms, clothOptions(true));
  const sheerDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, clippingPlanes: [cut] });
  sheerDepth.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('void main() {', 'void main() { vec3 q_ = fract(gl_FragCoord.xyx * 0.1031); q_ += dot(q_, q_.yzx + 33.33); if (fract((q_.x + q_.y) * q_.z) < 0.42) discard;'); };
  const pane = new THREE.ShaderMaterial({
    name: 'Rooms_glass', transparent: true, depthWrite: false, side: THREE.DoubleSide, clipping: true, clippingPlanes: [cut], uniforms, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `#include <common>\n#include <clipping_planes_pars_vertex>\nattribute vec4 info; varying vec3 vPos, vNor; varying float vIdNo;\nvoid main() { vec2 o = info.xy; vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); vNor = normalize(n); vIdNo = info.z * 127.0; vPos = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = viewMatrix * vec4(vPos, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <clipping_planes_pars_fragment>\nvarying vec3 vPos, vNor; varying float vIdNo; ${REFLECTION_GLSL}${MIRROR_GLSL}\nvoid main() {\n#include <clipping_planes_fragment>\n int vId = int(vIdNo + 0.5); vec3 n = normalize(vNor), v = normalize(cameraPosition - vPos); if (dot(n, v) < 0.0) n = -n; float s = 1.0 - max(dot(n, v), 0.0), fr = vId == ${ID('mirror')} ? 1.0 : 0.076 + 0.924 * s * s * s * s * s; vec3 seen = roomView(vPos, n, reflect(-v, n), vId == ${ID('frost')} ? 0.35 : 0.0, vec3(${f(0.12 * CONFIG.unit)})), glass; if (vId == ${ID('mirror')} && inMirror(vPos, n, glass)) seen = glass; gl_FragColor = vec4(seen * fr * (vId == ${ID('mirror')} ? vec3(0.90, 0.92, 0.91) : vec3(1.0)), vId == ${ID('mirror')} ? 1.0 : 1.0 - (1.0 - fr) * (vId == ${ID('frost')} ? 0.86 : 0.95)); }`,
  });

  const group = new THREE.Group(), parts = []; group.name = 'Rooms'; group.visible = false;
  const add = (mesh, zone, order = 0) => { mesh.userData.zone = zone; mesh.renderOrder = order; group.add(mesh); parts.push(mesh); return mesh; };
  /** triangles of a mesh whose material passes a test, as a mesh of its own that shares the corners */
  const split = (g, test) => { const id = g.attributes.info.array, a = g.index.array, yes = [], no = []; for (let i = 0; i < a.length; i += 3) (test(id[a[i] * 4 + 2]) ? yes : no).push(a[i], a[i + 1], a[i + 2]); return [yes, no]; };
  for (const m of file.list) {
    if (!['flat', 'corner', 'cloth', 'glass'].includes(m.kind)) continue; await breathe();
    const g = file.geometry(m.name); if (g.attributes.uv) { g.setAttribute('uvm_', g.attributes.uv); g.deleteAttribute('uv'); }
    const put = (geometry, material, order) => { const mesh = new THREE.Mesh(geometry, material); mesh.name = m.name; mesh.position.fromArray(m.middle); mesh.scale.setScalar(m.scale); mesh.receiveShadow = material !== pane; mesh.castShadow = material !== pane && !m.frame; mesh.userData.frame = !!m.frame; mesh.userData.opened = !!m.opened; mesh.userData.high = !!m.high; mesh.userData.ground = m.ground; return add(mesh, m.zone, order); };
    if (m.kind === 'flat') put(g, flat, FIRST + 1); else if (m.kind === 'corner') put(g, corner, FIRST + 1); else if (m.kind === 'glass') put(g, pane, 7);
    else { const [thin, thick] = split(g, (id) => id === ID('sheer')), a = g.clone(); if (thick.length) { g.setIndex(thick); put(g, cloth, FIRST + 1); } if (thin.length) { a.setIndex(thin); put(a, sheer, 4).customDepthMaterial = sheerDepth; } }
  }

  // Up and down the stairs one sees the lobbies of the neighbouring storeys: the same one again, a storey lower and a storey higher, and through their stairwells the next ones. The flight between two of them belongs to both, so the copies leave out theirs.
  // Cut open, the storey shows the two below it, or one would look through the stairwell down to the lawn under the house.
  const flight = (mesh, by) => { // the triangles without the flight that comes up from below (seen from the storey under it), or without the one that goes up to the next floor
    const g = mesh.geometry, { position: { array: p, itemSize: n, normalized }, info: { array: id } } = g.attributes, k = mesh.scale.x * (normalized ? 1 / 32767 : 1), at = (i, c) => p[i * n + c] * k + mesh.position.getComponent(c), stairs = [ID('step'), ID('wall')], a = g.index.array, rest = [];
    for (let i = 0; i < a.length; i += 3) { const t = [a[i], a[i + 1], a[i + 2]], is = (test) => t.every(test); if (!(stairs.includes(id[t[0] * 4 + 2]) && is((v) => at(v, 0) > 12.45 && at(v, 0) < 13.7 && at(v, 2) > -6.1 && (by > 0 ? at(v, 1) < -0.145 : at(v, 1) > 1.42)))) rest.push(...t); }
    const out = new THREE.BufferGeometry(); for (const [name, attribute] of Object.entries(g.attributes)) out.setAttribute(name, attribute); return out.setIndex(rest);
  };
  const beyond = parts.filter((m) => m.userData.zone === LOBBY && !m.userData.opened).flatMap((mesh) => [-2, -1, 1, 2].filter((by) => !(by < 0 ? /^rail.up/ : /^rail.down/).test(mesh.name)).map((by) => {
    const copy = new THREE.Mesh(flight(mesh, by), mesh.material === flat ? flatBeyond : mesh.material === corner ? cornerBeyond : mesh.material); copy.name = `${mesh.name}.${by < 0 ? 'below' : 'above'}${Math.abs(by) > 1 ? 2 : ''}`; copy.position.copy(mesh.position); copy.position.y += by * (floorHeight(1) - floorHeight(0)); copy.scale.copy(mesh.scale);
    for (const key of ['renderOrder', 'receiveShadow', 'castShadow']) copy[key] = mesh[key]; copy.userData = { by, ground: mesh.userData.ground }; group.add(copy); return copy;
  }));
  // Behind the doors of the flats and of the lift: without the stop a real door frame has one could look out through the gaps round their leaves. These surfaces count as faces that look down: no sun on them.
  const stop = (zone, quads) => {
    const all = quads.flat(), g = new THREE.BufferGeometry(), set = (name, size, one) => g.setAttribute(name, new THREE.Float32BufferAttribute(all.flatMap(one), size));
    set('position', 3, ([x, y, z]) => [x, y, z]); set('info', 4, () => [0, -1, ID('black') / 127, 0.5]); set('uvm_', 2, () => [0, 0]); set('light', 4, () => [0, 0, 0, 0]); set('open', 4, () => [0, 0, 0, 0]); g.setIndex(quads.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
    const mesh = add(new THREE.Mesh(g, corner), zone, FIRST + 1); mesh.name = `stop.${zone}`; mesh.userData.frame = true;
  };
  const inWall = (zone, depth, out) => { // inside the wall, wider than the door; out = to be seen from the lobby
    const { side, back } = FLATS[zone], q = [[6.8, 0], [8, 0], [8, 2.25], [6.8, 2.25]].map(([v, h]) => { const [x, y, z] = place(zone, SIDES[side].c + depth, v, h); return [x, y - floorHeight(0), z]; }); return ((side === 'L') === back) === out ? q.reverse() : q;
  };
  FLATS.forEach((_, zone) => stop(zone, [inWall(zone, 0.034, false)]));
  stop(LOBBY, [...FLATS.map((_, zone) => inWall(zone, 0.012, true)), [[13.3, 0, -10.24], [14.45, 0, -10.24], [14.45, 2.2, -10.24], [13.3, 2.2, -10.24]]]);

  await breathe(); const mirrors = createMirrors({ renderer, scene, camera, post, group, meshes: parts.filter((m) => m.material === pane), id: ID('mirror'), solid: parts.filter((m) => m.material === flat || m.material === corner), tops: [{ id: ID('granite'), height: 0.86, reach: 2.5 }, { id: ID('lobbytile'), height: 0 }], leaveOut: garden, outside }); Object.assign(uniforms, mirrors.uniforms); let here = null;

  // ---- furniture ----
  const wide = 512, data = (key) => { const a = file.arrays(key).l.array, rows = Math.ceil(a.length / 4 / wide), out = new Uint8Array(wide * rows * 4); out.set(a); const t = new THREE.DataTexture(out, wide, rows, THREE.RGBAIntegerFormat, THREE.UnsignedByteType); t.internalFormat = 'RGBA8UI'; t.needsUpdate = true; return t; };
  Object.assign(uniforms, { tPieceClosed: { value: data('lightA') }, tPieceOpen: { value: data('lightB') } });
  const picture = await pictures(meta), sets = new Map(), waits = [closed.ready, open.ready, wood.ready];
  const lit = `attribute float aFirst; uniform highp usampler2D tPieceClosed, tPieceOpen; centroid varying vec3 vStill;`, litMain = `int i_ = int(aFirst + 0.5) + gl_VertexID; ivec2 at_ = ivec2(i_ % ${wide}, i_ / ${wide}); vStill = rgbe(vec4(uOpen > 0.5 ? texelFetch(tPieceOpen, at_, 0) : texelFetch(tPieceClosed, at_, 0)) / 255.0);`;
  for (const item of meta.items) { if (!sets.has(item.name)) sets.set(item.name, []); sets.get(item.name).push(item); }
  const pieces = [], seen = [closed, open, wood, looks, uniforms.tPieceClosed.value, uniforms.tPieceOpen.value];
  for (const [name, items] of sets) {
    await breathe();
    const kind = meta.kinds[name], g = file.geometry(`piece.${name}`), m = file.info(`piece.${name}`), plain = Array.isArray(kind.colour);
    const oct = g.attributes.normal; g.setAttribute('oct', oct); g.deleteAttribute('normal');
    const material = kind.plant
      ? dress(standard({ name: `Piece_${name}`, side: THREE.DoubleSide }), uniforms, { key: 'plant', double: true, normal: 'unpackOct(oct)', vertexPars: `attribute vec2 oct; attribute vec3 tint; centroid varying vec3 vTint; ${lit}`, vertexMain: `${litMain} vTint = tint * tint;`, pars: 'centroid varying vec3 vStill, vTint;', main: 'c = vTint; rough = 0.32; spec = 0.9; still = behind = vStill; through = 0.25;' })
      : dress(standard({ name: `Piece_${name}` }), uniforms, { key: plain ? 'plain' : kind.relief ? 'relief' : 'picture', normal: 'unpackOct(oct)', vertexPars: `attribute vec2 oct; attribute vec3 look; centroid varying vec3 vLook; ${lit}`, vertexMain: `${litMain} vLook = look;`, pars: `centroid varying vec3 vStill, vLook; ${plain ? 'uniform vec3 diffuseTint;' : ''}`, main: `${plain ? 'c = diffuse;' : 'c = texture2D(map, vMapUv).rgb;'} rough = vLook.x; metal = vLook.y; still = vStill;` });
    if (plain) material.color.setRGB(...kind.colour); else if (!kind.plant) { waits.push(picture(kind.colour, true).then((t) => { material.map = t; seen.push(t); })); if (kind.relief) waits.push(picture(kind.relief, false).then((t) => { material.normalMap = t; seen.push(t); })); }
    const mesh = new THREE.InstancedMesh(g, material, items.length), first = new Float32Array(items.length), local = new THREE.Matrix4().compose(new THREE.Vector3(...m.middle), new THREE.Quaternion(), new THREE.Vector3().setScalar(m.scale));
    g.setAttribute('aFirst', new THREE.InstancedBufferAttribute(first, 1)); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = FIRST; group.add(mesh);
    pieces.push({ mesh, first, items: items.map((i) => ({ zone: i.zone, low: i.low, first: i.first, matrix: new THREE.Matrix4().set(...i.m, 0, 0, 0, 1).multiply(local) })) });
  }
  // The lobby is drawn without the flats beside it, whose walls keep the sun out: two plain walls do that in the shadow map only.
  const wall = new THREE.BufferGeometry(), beside = new THREE.Mesh(wall, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); beside.name = 'Lobby_shade'; beside.castShadow = true; beside.layers.set(CASTERS); group.add(beside);
  wall.setAttribute('position', new THREE.Float32BufferAttribute([11.95, 16.46].flatMap((x) => [[1.5, 0], [13.4, 0], [13.4, 1], [1.5, 0], [13.4, 1], [1.5, 1]].flatMap(([y, z]) => [x, z, -y])), 3)); wall.computeVertexNormals();
  // ---- the glow inside the pendant lamps ----
  const hang = meta.items.filter((i) => i.name === 'pendant'), glow = new THREE.InstancedMesh(new THREE.CircleGeometry(0.139, 32).rotateX(Math.PI / 2).translate(0, -0.742, 0), new THREE.ShaderMaterial({
    name: 'Rooms_glow', side: THREE.DoubleSide, vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz / 0.139; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vAt; void main() { float r = length(vAt); gl_FragColor = vec4(mix(vec3(1.0, 0.74, 0.44) * 2.4, vec3(1.0, 0.80, 0.52) * 16.0, exp(-r * r * 6.0)) * ${f(CONFIG.unit)}, 1.0); }`,
  }), hang.length); glow.name = 'Pendant_glow'; glow.frustumCulled = false; group.add(glow);
  // ---- the cover over the walls of an opened storey (tools/goodhope3d/cover.py) ----
  const covers = (meta.cover ?? []).map((c, _, all) => { // for some minutes after an update, a visitor's browser may still keep an older list without it
    const r = Array.isArray(c) ? c : all[c], at = [], index = []; for (let i = 0; i < r.length; i += 4) { const [x0, z0, x1, z1] = r.slice(i, i + 4).map((v) => v / 1000), k = at.length / 3; at.push(x0, CUT_AT, z0, x0, CUT_AT, z1, x1, CUT_AT, z1, x1, CUT_AT, z0); index.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
  });
  const cover = new THREE.Mesh(covers[0], new THREE.ShaderMaterial({ name: 'Rooms_cover', uniforms: { uCutLight: uniforms.uCutLight }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `uniform float uCutLight; void main() { gl_FragColor = vec4(${vec(CUT)} * uCutLight, 1.0); }` }));
  cover.name = 'Cover'; cover.visible = cover.frustumCulled = false; cover.renderOrder = FIRST; cover.position.y = -0.003; group.add(cover); // a hair below the cut: whatever stands out above it is dark too (RIM), and there is no slit to look into
  /** Draw only what the visitor can see: one flat, or everything that stands below the cut. */
  function choose(zone, opened, level) {
    cover.visible = opened && level in covers; if (cover.visible) cover.geometry = covers[level];
    let lit_ = 0; if (!opened) for (const i of hang) if (zone === null || i.zone === zone) glow.setMatrixAt(lit_++, new THREE.Matrix4().set(...i.m, 0, 0, 0, 1)); glow.count = lit_; glow.visible = lit_ > 0; glow.instanceMatrix.needsUpdate = true;
    beside.visible = zone === LOBBY; beside.position.y = -0.2 - 3.05 * Math.min(level, 2); beside.scale.y = 8.85 - beside.position.y;
    for (const mesh of beyond) { const { by, ground } = mesh.userData, n = level + by; mesh.visible = (zone === LOBBY || (opened && by < 0)) && n >= 0 && n < 6 && (ground ?? n === 0) === (n === 0); } // above the top floor: the tower on the roof
    for (const mesh of parts) mesh.visible = (mesh.userData.ground ?? level === 0) === (level === 0) && (zone === null ? !mesh.userData.frame && !mesh.userData.high && (opened || !mesh.userData.opened) : mesh.userData.zone === zone && !mesh.userData.opened); // behind the lift the ground floor is different: it has a door there
    for (const { mesh, first, items } of pieces) { let k = 0; for (const i of items) if (zone === null ? !opened || i.low : i.zone === zone) { mesh.setMatrixAt(k, i.matrix); first[k++] = i.first; } mesh.count = k; mesh.visible = k > 0; mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.aFirst.needsUpdate = true; }
  }
  await Promise.all(waits);

  return {
    group, cut, uniforms, reflections, mirrors, parts, pieces, meta, pictures: seen,
    /** level = storey, zone = 0-3 for a flat, LOBBY, or null for the whole floor; opened = the building is cut open above it; `shade` draws the shadows, which the photographs of the rooms need */
    show(level, zone = null, { opened = false, first = null, shade = () => {} } = {}) {
      onEnter(opened || zone === null ? null : { flat: zone, level });
      group.visible = true; group.position.y = floorHeight(level); group.updateMatrixWorld(true); uniforms.uOpen.value = opened ? 1 : 0; cut.constant = uniforms.uCutAt.value = opened ? floorHeight(level) + CUT_AT : 1000; uniforms.uHeads.value = !opened && zone !== null && zone !== LOBBY ? floorHeight(level) + 2.31 : 1e4; choose(zone, opened, level); here = opened ? null : zone; mirrors.enter(here);
      const photograph = () => { if (opened || zone === null) reflections.leave(); else reflections.enter(zone, level, first); }; shade(photograph); photograph();
    },
    hide() { group.visible = false; reflections.leave(); onEnter(null); },
    /** Before every picture from a room. `more`: also take the next photograph for the reflections. */
    update(more = true) { if (!group.visible) return; if (here !== null) mirrors.update(here); if (more) reflections.update(); },
    /** Takes the next photograph by itself. Returns whether there was one left. */
    photograph() { if (!group.visible || !reflections.waiting) return false; reflections.update(); return true; }, get waiting() { return reflections.waiting; },
  };
}
export { LOBBY };
