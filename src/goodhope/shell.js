import * as THREE from 'three';
import { CONFIG, QUALITY, floorHeight } from './config.js';
import { DIR } from './files.js';
import { GRASS_GLSL } from './grass.js';
import { GROUND_LIGHT_GLSL, IN_MAP_GLSL, LIGHT_MAX, MOVING_GLSL, UNIT_PI, sunChunk } from './light.js';
import { ORDER } from '../hero/forest.js';
import { NOISE_GLSL } from '../hero/ground.js';
import { createLeaves } from '../hero/leaves.js';
import { texture } from '../hero/assets.js';
import { PLAN_GLSL, SIDES } from './plan.js';
import { CASTERS } from './plants.js';

/**
 * The building, the walls and houses around it, and the ground, in the approved colours.
 *
 * One material draws everything one cannot see through. Every corner carries the number of its material (`info`:
 * normal, material, a random number per part); colours and finishes are the ones of tools/mockups/good-hope/gh_mats.py,
 * worked out per pixel from the position, so brick joints and paving stay sharp up close. Three versions of it differ in
 * where the stored light comes from: a picture (`flat`: walls and slabs), the corners (`corner`: frames, railings,
 * letters) or the pictures from above (`level`: ground).
 */
const PLASTER = 0, BRICK = 1, SLABS = 2, WOOD = 3, PAINT = 4, METAL = 5, DARK = 6, LAMP = 7, GRANITE = 8;
/** kind, colour (linear), roughness, dirt or size of the slabs, shine (1 = like plastic), relief */
const LOOK = {
  white: [PLASTER, [0.80, 0.785, 0.745], 0.8, 0.55, 0.7, 0.35], ochre: [PLASTER, [0.400, 0.255, 0.050], 0.8, 0.5, 0.7, 0.35], slate: [PLASTER, [0.047, 0.062, 0.092], 0.62, 0.4, 0.7, 0.35],
  greywall: [PLASTER, [0.64, 0.645, 0.64], 0.8, 0.3, 0.7, 0.35], soffit: [PLASTER, [0.80, 0.79, 0.765], 0.8, 0.1, 0.7, 0.35], tan: [PLASTER, [0.365, 0.282, 0.182], 0.8, 0.5, 0.7, 0.35],
  concrete: [PLASTER, [0.36, 0.36, 0.35], 0.8, 0.9, 0.7, 0.35], coping: [PLASTER, [0.58, 0.57, 0.54], 0.8, 0.7, 0.7, 0.35], kerb: [PLASTER, [0.46, 0.45, 0.42], 0.8, 0.9, 0.7, 0.35],
  bwall: [PLASTER, [0.235, 0.275, 0.325], 0.85, 0.7, 0.7, 0.9], house: [PLASTER, [0.70, 0.655, 0.565], 0.8, 1, 0.7, 0.35],
  brick: [BRICK, [0.135, 0.0075, 0.0060], 0.82, 0, 0.6, 1], floor: [SLABS, [0.525, 0.495, 0.433], 0.28, 0.6, 0.9, 0.3], path: [SLABS, [0.395, 0.38, 0.3525], 0.84, 0.6, 0.7, 0.8], nameplate: [GRANITE, [0.020, 0.024, 0.026], 0.16, 0, 1.1, 0],
  slat: [WOOD, [0.150, 0.036, 0.018], 0.46, 0.7, 1, 1], batten: [WOOD, [0.30, 0.155, 0.072], 0.4, 0.8, 1, 1],
  black: [PAINT, [0.018, 0.019, 0.021], 0.40, 0, 1, 0], frame: [PAINT, [0.78, 0.775, 0.75], 0.32, 0, 1.1, 0], plastic: [PAINT, [0.028, 0.028, 0.030], 0.45, 0, 1, 0], darkglass: [DARK, [0.020, 0.026, 0.032], 0.04, 0, 1.6, 0],
  steel: [METAL, [0.56, 0.57, 0.58], 0.30, 0, 1, 0], alloy: [METAL, [0.52, 0.53, 0.55], 0.30, 0, 1, 0], gold: [PAINT, [0.64, 0.47, 0.22], 0.36, 0, 1.1, 0], chrome: [METAL, [0.75, 0.76, 0.78], 0.10, 0, 1, 0],
  letters: [PAINT, [0.86, 0.85, 0.82], 0.35, 0, 1, 0], fabric: [PAINT, [0.74, 0.72, 0.67], 0.9, 0, 0.4, 0], pot: [PAINT, [0.70, 0.69, 0.67], 0.4, 0, 1.1, 0], terra: [PAINT, [0.40, 0.155, 0.075], 0.75, 0, 1, 0], rubber: [PAINT, [0.022, 0.022, 0.023], 0.8, 0, 1, 0],
  lamp: [LAMP, [1, 0.74, 0.42], 0.5, 0, 1, 0],
  cane: [PAINT, [0.30, 0.128, 0.034], 0.42, 0, 1, 0], caneseat: [PAINT, [0.66, 0.56, 0.44], 0.85, 0, 0.6, 0], blackmetal: [PAINT, [0.059, 0.031, 0.02], 0.45, 0, 1, 0], bowl: [PAINT, [0.46, 0.47, 0.455], 0.3, 0, 1, 0],
  corewall: [PAINT, [0.81, 0.79, 0.74], 0.65, 0, 0.8, 0], step: [PAINT, [0.32, 0.316, 0.30], 0.25, 0, 1.1, 0], corefloor: [PAINT, [0.52, 0.53, 0.485], 0.18, 0, 1, 0], coremarble: [PAINT, [0.60, 0.555, 0.47], 0.15, 0, 1.1, 0], coresteel: [METAL, [0.56, 0.57, 0.58], 0.32, 0, 1, 0], coredark: [PAINT, [0.022, 0.024, 0.024], 0.14, 0, 1.1, 0],
};
const LIVING = (wall, more) => `mix(${['L', 'R'].map((k) => (SIDES[k][wall] + more).toFixed(3)).join(', ')}, f_.w)`; // where the living rooms begin and end
const f = (n) => Number(n).toFixed(5), vec = (a) => `vec${a.length}(${a.map(f).join(', ')})`;

/** Joints between blocks: how much of the pixel is joint; `id` = which block, `lean` = how steeply the blocks rise from the joint, along `u`.
 * Worked out here, because measured from one dot to the next (as `bump` is) such a narrow edge turns into a row of beads. */
const JOINTS_GLSL = /* glsl */`
  vec2 lean, slope = vec2(0.0), tile = vec2(0.0); // slope = rise of the surface along tile
  float joints(vec2 u, vec2 size, float shift, float j, out vec2 id) {
    vec2 cell = u / size; cell.x += shift * mod(floor(cell.y), 2.0); id = floor(cell);
    vec2 q = fract(cell) * size, e = min(q, size - q); float w = max(max(fwidth(u.x), fwidth(u.y)), 0.0004), full = min(1.0, j / w), t = clamp((min(e.x, e.y) - j * 0.5 + w * 0.5) / (1.5 * w), 0.0, 1.0);
    lean = (e.x < e.y ? vec2(q.x < size.x * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, q.y < size.y * 0.5 ? 1.0 : -1.0)) * 4.0 * t * (1.0 - t) / w * full;
    return (1.0 - t * t * (3.0 - 2.0 * t)) * full;
  }
  float rng(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }`;

const WALLS = /* glsl */`
  vec3 an = abs(gn); vec2 q = an.y > 0.7 ? vec2(p.x, -p.z) : an.x > an.z ? vec2(-p.z, p.y) : vec2(p.x, p.y); tile = q;
  vec4 look = LOOK[id]; vec3 base = BASE[id]; int kind = KIND[id]; c = base; rough = look.x; spec = look.z;
  if (kind == ${PLASTER}) { // painted render, almost new: faint streaks, slightly uneven
    float big = nA(q, 0.45), mid = nB(q, 4.2), fine = nC(q, 45.0), streak = smoothstep(0.55, 0.88, nA(q * vec2(2.6, 0.13), 1.0)), side = 1.0 - an.y, up = smoothstep(0.5, 0.95, gn.y), dirt = look.y;
    c = base * mix(0.95, 1.04, rng(big, 0.25, 0.75)); c = mix(c, base * 0.55, streak * side * 0.26 * dirt); c = mix(c, base * 0.68, smoothstep(0.62, 0.88, mid) * 0.20 * dirt); c = mix(c, vec3(0.336, 0.32, 0.288), up * 0.38 * dirt);
    rough += (mid - 0.5) * 0.2; bump = (fine * 0.4 + mid * 0.6) * 0.004 * look.w;
  } else if (kind == ${BRICK}) {
    vec2 k; float j = joints(q, vec2(0.235, 0.078), 0.5, 0.011, k), r = hash2(k), n = nB(q, 9.0), show = 1.0 - smoothstep(0.03, 0.12, fwidth(q.y));
    vec3 t = r < 0.45 ? mix(base * 0.72, base, r / 0.45) : r < 0.8 ? mix(base, base * 1.25, (r - 0.45) / 0.35) : mix(base * 1.25, vec3(0.160, 0.016, 0.012), (r - 0.8) / 0.2);
    c = mix(base * 1.02, t, show) * mix(0.86, 1.16, rng(n, 0.25, 0.75)); c = mix(c, vec3(0.125, 0.044, 0.036), j); slope = lean * 0.004 * show; bump = nC(q, 80.0) * 0.0012;
  } else if (kind == ${SLABS}) {
    vec2 k; float gap = id == ID_PATH ? 0.010 : 0.005, j = joints(q, vec2(look.y), 0.0, gap, k), r = hash2(k), n = nB(q, 3.5), vary = id == ID_PATH ? 0.2 : 0.06;
    c = base * mix(id == ID_PATH ? 0.912 : 0.953, id == ID_PATH ? 1.088 : 1.05, r) * mix(1.0 - vary, 1.0 + vary * 0.7, rng(n, 0.25, 0.75)); c = mix(c, base * 0.45, j); rough = mix(clamp(rough + (n - 0.5) * 0.3, 0.05, 1.0), 0.9, j); slope = lean * 0.004 * look.w; bump = nC(q, 70.0) * (rough > 0.5 ? 0.12 : 0.0) * 0.004 * look.w;
  } else if (kind == ${WOOD}) {
    vec2 u = vJs * vec2(0.4, 1.0) + vec2(rnd * 7.3, rnd * 3.9); vec3 t = pow(texture2D(tWood, u * look.y).rgb, vec3(2.2)) / vec3(0.0467, 0.01233, 0.0020);
    c = base * mix(vec3(1.0), mix(vec3(t.g), t, 0.4), 0.7) * mix(0.82, 1.18, hash2(vec2(rnd * 91.0, 3.0))) * (1.0 + (nA(vec2(u.x * 0.3, u.y), 1.1) - 0.5) * 0.4); rough += (t.g - 1.0) * 0.06; bump = t.g * 0.00025; // long grain, varnished: hardly any relief
  } else if (kind == ${METAL}) { metal = 1.0; rough += (nB(q, 25.0) - 0.5) * 0.3; }
  else if (kind == ${LAMP}) { c = vec3(0.6); glow = base * 9.0 * UNIT * uLamps; }
  else if (kind == ${GRANITE}) c = mix(base, vec3(0.05, 0.055, 0.06), smoothstep(0.62, 0.72, nC(q, 60.0)));
  else if (kind == ${PAINT}) c *= mix(0.96, 1.03, nB(q, 7.0));`;

/** Ground: herringbone pavers, asphalt, slabs, soil and short grass. */
const LEVEL = /* glsl */`
  vec2 q = vec2(p.x, -p.z); float px = max(fwidth(q.x), fwidth(q.y)); tile = q;
  vec3 d = texture2D(tDetail, q * 0.625).rgb - 0.5, e = texture2D(tDetail, vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 0.17).rgb - 0.5;
  if (id == ID_ASPHALT || id == ID_LINE) {
    float big = nA(q, 0.16), mid = nB(q, 1.4), fin = nC(q, 24.0); vec3 road = texture2D(tRoad, q / 12.0).rgb;
    vec3 tar = vec3(0.0445, 0.0437, 0.0428) * exp2(d.b * 2.4) * mix(vec3(0.78, 0.78, 0.80), vec3(1.25, 1.21, 1.14), smoothstep(0.24, 0.76, big));
    tar = mix(tar, vec3(0.105, 0.088, 0.066), smoothstep(0.56, 0.86, mid) * 0.26); tar = mix(tar, vec3(0.013, 0.012, 0.011), road.r * 0.8); tar = mix(tar, vec3(0.016, 0.015, 0.014), road.g * 0.42);
    c = tar; rough = mix(0.74, 0.93, fin); bump = d.b * 0.0035 - road.r * 0.003; spec = 0.85;
    if (id == ID_LINE) { float worn = smoothstep(0.50, 0.72, fin * 0.42 + mid * 0.66); c = mix(mix(vec3(0.60, 0.59, 0.54), vec3(0.74, 0.73, 0.69), mid) * (1.0 + d.b * 0.2), tar, worn); rough = mix(0.55, rough, worn); }
  } else if (id == ID_DRIVE || id == ID_PAVING) { // herringbone, 105 x 210 mm
    vec2 u = q / 0.105, i = floor(u); float t = mod(i.x - i.y, 4.0); vec2 o = i, s = vec2(2.0, 1.0);
    if (t < 1.5) o.x -= floor(t + 0.5); else { s = vec2(1.0, 2.0); if (t < 2.5) o.y -= 1.0; }
    vec2 a = u - o, b = o + s - u; float edge = min(min(a.x, a.y), min(b.x, b.y)), w = px / 0.105, show = 1.0 - smoothstep(0.35, 1.3, w), up = clamp((edge - 0.035 + w * 0.5) / (0.05 + w), 0.0, 1.0), stone = mix(0.80, up * up * (3.0 - 2.0 * up), show), r = mix(0.5, hash2(o), show), n = nB(q, 5.0), big = nA(q, 0.5);
    vec3 c1 = id == ID_DRIVE ? vec3(0.215, 0.200, 0.188) : vec3(0.20, 0.19, 0.17), c2 = id == ID_DRIVE ? vec3(0.325, 0.300, 0.280) : vec3(0.27, 0.26, 0.235);
    c = mix(c1, c2, r) * mix(0.80, 1.16, rng(n, 0.25, 0.75)) * mix(0.83, 1.12, rng(big, 0.25, 0.75)) * exp2(d.b * 0.5); c = mix(vec3(0.075, 0.068, 0.058), c, stone); rough = 0.68 + 0.18 * n; bump = d.b * 0.25 * 0.0035 * show; spec = 0.8;
    slope = (edge == a.x ? vec2(1.0, 0.0) : edge == b.x ? vec2(-1.0, 0.0) : edge == a.y ? vec2(0.0, 1.0) : vec2(0.0, -1.0)) * 0.2 * up * (1.0 - up) / (0.05 + w) * show * show; // as in joints()
  } else if (id == ID_PATH) {
    vec2 k; float j = joints(q, vec2(0.6), 0.0, 0.010, k), r = hash2(k), n = nB(q, 3.5);
    c = mix(vec3(0.36, 0.345, 0.32), vec3(0.43, 0.415, 0.385), r) * mix(0.80, 1.14, rng(n, 0.25, 0.75)) * exp2(d.b * 0.35); c = mix(c, vec3(0.12, 0.115, 0.10), j); rough = 0.77 + n * 0.14; slope = lean * 0.003; bump = d.b * 0.0006; spec = 0.75;
  } else if (id == ID_KERB) {
    float n = nB(q, 4.2); vec2 k; float j = joints(vec2(q.x, 0.3), vec2(1.0, 0.6), 0.0, 0.008, k); c = vec3(0.46, 0.45, 0.42) * mix(0.66, 1.0, rng(n, 0.25, 0.7)) * exp2(d.b * 0.4) * (1.0 - j * 0.6); rough = 0.85;
  } else { // a mown lawn: blades lying over each other in three directions (leaves.js), with soft clouds of colour and a little bare soil; near the visitor standing blades come on top (grass.js)
    float near = 1.0 - smoothstep(0.004, 0.022, px); vec2 top = vec2(-1.0), qx = dFdx(q), qy = dFdy(q); int looks = near > 0.0 ? 3 : 0; // further away one blade is less than a dot: then the picture of blades is not asked
    for (int i = 0; i < looks; i++) { mat2 m = i == 0 ? mat2(2.9, 0.0, 0.0, 2.9) : i == 1 ? mat2(1.344, 2.912, -2.912, 1.344) : mat2(-1.674, 2.106, -2.106, -1.674); vec2 blade = textureGrad(tLeaves, m * q + (i == 0 ? 0.0 : i == 1 ? 0.37 : 0.71), m * qx, m * qy).ba; if (blade.x > top.x) top = blade; }
    float lum = mix(0.5, top.y * 0.74, near);
    float wild = id == ID_VERGE ? 1.0 : 0.0, small = nB(q + 31.0, 2.7) - 0.5, soil = smoothstep(0.60, 0.95, nA(q, 0.9) + small * 0.25) * mix(0.22, 0.30, wild); vec2 to = normalize(vec2(uSun.x, -uSun.z));
    float lit = (nB(q + to * 0.05, 3.0) - nB(q - to * 0.05, 3.0)) * mix(0.35, 0.8, wild) + (nC(q + to * 0.012, 9.0) - nC(q - to * 0.012, 9.0)) * 0.5; // small humps, with the side towards the sun brighter
    vec3 lawn = grassColour(q, wild) * mix(1.0, 0.40 + 1.25 * lum, near) * (1.0 + small * 0.35) * (1.0 - clamp(lit, -0.5, 0.5)) * exp2(vec3(1.0, 0.94, 0.8) * (d.r * 1.1 + e.r * 0.6)); lawn = mix(lawn, vec3(0.150, 0.125, 0.052) * (0.4 + lum), near * step(0.985, top.x)); // a dry blade here and there
    c = mix(lawn, vec3(0.120, 0.086, 0.050) * (0.5 + lum), soil) * (1.0 - 0.25 * (1.0 - wild) * standing(p)); rough = 0.95; spec = 0.3; // no relief of its own: in the low sun it turned into dots
  }`;

/** The stored light is that of the closed building. When a storey is opened, its balconies have no roof any more: so much light comes in from there on a white
 * wall, for faces that look left, down and back (`below`), and right, up and to the road (`above`). The numbers, here and where they are used, come from tools/goodhope3d/opened_light.py.
 * WELL: the opening in the floor for the back stairs (left, back, right, front), as in tools/goodhope3d/backstairs.py. */
const OPENED = { below: [1.05, 0.45, 0.62], above: [0.89, 0.97, 1.16], colour: [1.05, 1.0, 0.93] }, WELL = [17.35, -15.02, 20.55, -13.25];
/** The wall beside the entrance, seen from the stairs: only the back of the outer wall, whose stored light is the one behind the wooden slats outside. Its light, measured on the inner side, and with the storey opened. */
const FRONT = { z: -1.55, closed: [0.160, 0.130, 0.086], opened: [0.578, 0.498, 0.388] };

export async function createShell({ file, balconies, light, lights }) {
  const mats = [...new Set([...file.meta.materials, ...balconies.meta.materials])], ids = mats.map((m, i) => `#define ID_${m.toUpperCase()} ${i}`).join('\n'), n = mats.length, of = (m) => LOOK[m] ?? LOOK.white;
  const tables = `${ids}
    const vec3 BASE[${n}] = vec3[${n}](${mats.map((m) => vec(of(m)[1])).join(', ')});
    const vec4 LOOK[${n}] = vec4[${n}](${mats.map((m) => vec(of(m).slice(2))).join(', ')});
    const int KIND[${n}] = int[${n}](${mats.map((m) => of(m)[0]).join(', ')});`;
  const picture = texture(`${DIR}shell-light${QUALITY.fullPictures ? '' : '-small'}.webp`, { generateMipmaps: false, minFilter: THREE.LinearFilter });
  const tone = texture(`${DIR}shell-tone.webp`, { generateMipmaps: false, minFilter: THREE.LinearFilter }); // colour of the stored light: share of red on the left half, of blue on the right
  const road = texture(`${DIR}road.webp`, { repeat: true, anisotropy: 8 });
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000); // everything above it is left out ("Look inside")
  const uniforms = { ...light.uniforms, tLight: { value: picture }, tTone: { value: tone }, tRoad: { value: road }, tLeaves: { value: createLeaves(8) }, uLamps: { value: 1 }, uStorey: { value: new THREE.Vector2(-9, -8) }, uCutLight: { value: 0 }, uCutAt: { value: 1000 } }; // uStorey: heights between which the rooms can be seen; uCutLight: brightness of cut walls, 0 = not cut; uCutAt: the height at which they are

  /** What is only needed once the building is opened or a room is entered is left out as long as nothing can be cut (`renderer.localClippingEnabled`): there is a second set of programs for that. */
  const inside = (code) => `\n#if NUM_CLIPPING_PLANES > 0\n${code}\n#endif\n`;
  function material(kind) {
    const m = new THREE.MeshStandardMaterial({ name: `Shell_${kind}`, color: 0xffffff }), level = kind === 'level';
    if (!level) m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; // faces nobody can see were left out, so walls may have no far side to cast from
    if (!level) { m.clippingPlanes = [cut]; m.clipShadows = true; }
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 info; ${kind === 'flat' ? 'attribute vec4 lightUv; centroid varying vec4 vLightUv;' : kind === 'corner' ? 'attribute vec4 light; centroid varying vec3 vCorner;' : ''} attribute vec2 js; varying vec2 vJs; // js: place on the board or plank, for some parts (0 without)
          varying vec3 vPos, vNor; varying float vRnd, vId;`)
        .replace('#include <beginnormal_vertex>', `
          vec2 o_ = info.xy; vec3 objectNormal = vec3(o_, 1.0 - abs(o_.x) - abs(o_.y)); if (objectNormal.z < 0.0) objectNormal.xy = (1.0 - abs(objectNormal.yx)) * vec2(objectNormal.x >= 0.0 ? 1.0 : -1.0, objectNormal.y >= 0.0 ? 1.0 : -1.0); objectNormal = normalize(objectNormal);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vNor = objectNormal; vId = info.z * 127.0; vRnd = info.w;
          ${level ? '' : `vec3 eye_ = cameraPosition - vPos; if (dot(vNor, eye_) < 0.0) { float far_ = length(eye_); gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 + max(0.003 / far_, 0.0001)), 1.0); } // many faces lie back to back in one plane: what is seen from behind stays a hair further away, so that the one turned to the eye wins`}
          ${kind === 'flat' ? 'vLightUv = lightUv;' : kind === 'corner' ? `vCorner = light.rgb * light.rgb * ${f(LIGHT_MAX)};` : ''} vJs = js * 63.998047;`)
        // the parapets on the roof are thin walls one also sees from behind: their shadow is looked up on the side one sees, or they would shade
        // themselves (further down, the backs of walls are only the inside of the empty building behind a window: that stays dark)
        .replace('#include <shadowmap_vertex>', `${kind === 'flat' ? `if (vPos.y > ${f(floorHeight(5) - 0.15)} && dot(transformedNormal, mvPosition.xyz) > 0.0) transformedNormal = -transformedNormal;` : ''}\n#include <shadowmap_vertex>`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          ${tables}
          #define UNIT ${f(CONFIG.unit)}
          varying vec3 vPos, vNor; varying float vRnd, vId; ${kind === 'flat' ? 'centroid varying vec4 vLightUv; uniform sampler2D tLight, tTone;' : kind === 'corner' ? 'centroid varying vec3 vCorner;' : ''} varying vec2 vJs;
          uniform sampler2D tDetail, tWood, tRoad, tLeaves; uniform vec3 uSun; uniform float uLamps, uCutLight, uCutAt; uniform vec2 uStorey;
          ${NOISE_GLSL}${MOVING_GLSL}${level ? '' : PLAN_GLSL}${level ? GROUND_LIGHT_GLSL + GRASS_GLSL : ''}${JOINTS_GLSL}
          float rough = 0.7, metal = 0.0, spec = 1.0, bump = 0.0, sunlit = 1.0; vec2 beyond = vec2(1.0); vec3 glow = vec3(0.0), still = vec3(0.0);`)
        .replace('void main() {', `${level ? IN_MAP_GLSL : ''}\nvoid main() {`)
        .replace('#include <color_fragment>', `${level ? '' : inside(`if (vPos.y > uStorey.x && vPos.y < uStorey.y) { vec4 f_ = inFlat(vPos); vec2 e_ = vec2(${LIVING('b', 1.622)}, ${LIVING('c', -2.972)}); if (f_.z < 3.5 && f_.x < e_.y && (f_.x > e_.x ? f_.y > (int(vId + 0.5) == ID_BRICK ? 2.868 : 2.872) && f_.y < 7.878 : f_.x > e_.x - 1.47 && f_.y > 3.42 && f_.y < 5.56)) discard; } // the outer wall of the red tower would show in two living rooms and, on the top floor, in the passage beside them (the brick a little before the corner of the room, or a thin red line stays there; the sides of doors and windows reach exactly to it)
            if (vPos.y > uStorey.y - 0.2 && vPos.y < uStorey.y + 0.15) { vec4 f_ = inFlat(vPos); bool lies = abs(vNor.y) > 0.9; if (roomAt(f_) < 8 && (f_.z < 3.5 ? lies || vPos.y > uStorey.y - 0.16 : (lies || (vPos.x > 12.2 && vPos.x < 16.2 && f_.y > 1.7 && f_.y < 5.75)) && f_.y > 1.62 && f_.y < 14.69)) discard; } // the roof lies on the ceilings of the top floor and across the stairs, with its edges
            if (uStorey.y > ${f(floorHeight(5) - 0.2)} && vPos.y > ${f(floorHeight(5) + 0.02)} && vPos.x > 12.1 && vPos.x < 16.31 && vPos.z < (int(vId + 0.5) == ID_OCHRE ? -1.2005 : -1.199) && vPos.z > -14.6) discard; // above these stairs, in the tower on the roof: the dark inner sides of its walls
            if (int(vId + 0.5) == ID_LETTERS && cameraPosition.z < -1.2) discard; // the sign on the front of this tower: its outlines would show on the back of the wall
            float end = max(fwidth(vPos.y), 1e-5); if (vPos.y > uCutAt + 2.0 * end) { gl_FragColor = vec4(0.0); return; } // above the cut there is nothing to see (see rooms.js)
            float cutOpen = uCutLight > 0.0 ? clamp((vPos.y - uCutAt + (gl_FrontFacing || int(vId + 0.5) != ID_FRAME ? 0.025 : 0.3)) / end + 0.5, 0.0, 1.0) : 0.0; // the upper end of a cut wall (see RIM in rooms.js), and the inside of window frames`)}
          {
            vec3 p = vPos, gn = normalize(vNor), c = vec3(0.5); int id = int(vId + 0.5); float rnd = vRnd;
            ${level ? LEVEL : WALLS}
            ${kind === 'flat' ? `float all_ = (exp2(textureLod(tLight, vLightUv.xy, 0.0).r * ${f(Math.log2(1 + LIGHT_MAX / file.meta.shade))}) - 1.0) * ${f(3 * file.meta.shade)}, red_ = textureLod(tTone, vLightUv.zw, 0.0).r * ${f(1 / file.meta.tones)}, blue_ = textureLod(tTone, vLightUv.zw + vec2(0.5, 0.0), 0.0).r * ${f(1 / file.meta.tones)};
              still = max(all_ * vec3(red_, 1.0 - red_ - blue_, blue_), 0.0);` : kind === 'corner' ? 'still = vCorner;' : 'vec4 g = groundLight(p.xz); still = g.rgb; beyond = vec2(g.a, inShadowMap());'}
            ${level ? '' : inside(`if (!gl_FrontFacing && id == ID_OCHRE && abs(p.z - ${f(FRONT.z)}) < 0.01) still = mix(${vec(FRONT.closed)} * (1.0 - 0.6 * exp(-20.0 * (p.y - 2.08) * (p.y - 2.08))), ${vec(FRONT.opened)}, min(uCutLight, 1.0)) * (1.0 + 0.3 * (p.x - 13.3)); // darker where the landing meets it
              if (uCutLight > 0.0) { // light from above: into the shafts between the bathrooms, on the balconies of the opened storey, and down the stairs behind the lobby
              vec3 by = p + gn * 0.06, more = vec3(0.0); float deep = uStorey.x - p.y, under = (uCutAt - p.y) / 1.9; vec4 f_ = inFlat(by);
              if (f_.z < 3.5 && f_.x > 0.02 && f_.x < 3.3 && f_.y > 7.15) more = vec3(1.0, gn.y > 0.0 ? 1.0 : 0.35, 1.0) * 1.75 / (1.0 + under * under);
              else if (deep < 0.0) { if (roomAt(f_) == 8 && min(f_.x, f_.y) > 0.02) more = mix(${vec(OPENED.below)}, ${vec(OPENED.above)}, step(0.0, gn)); }
              else if (by.x > ${f(WELL[0])} && by.x < ${f(WELL[2])} && by.z > ${f(WELL[1])} && by.z < ${f(WELL[3])}) more = vec3(0.65, gn.y > 0.0 ? 1.25 : 0.1, 0.65) * exp(-0.75 * deep);
              still += ${vec(OPENED.colour)} * dot(gn * gn, more);
            }`)}
            diffuseColor.rgb = c;
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.03, 1.0);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
        .replace('#include <normal_fragment_maps>', `
          if (bump != 0.0 || slope != vec2(0.0)) { // relief, from the height of the surface
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
            normal = normalize(abs(det) * normal - sign(det) * ((dFdx(bump) + dot(slope, dFdx(tile))) * r1 + (dFdy(bump) + dot(slope, dFdy(tile))) * r2) * (1.0 - smoothstep(0.012, 0.05, length(sx))));
          }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = glow;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= mix(spec, 1.0, metal); material.specularF90 *= mix(min(spec, 1.0), 1.0, metal);')
        .replace('#include <fog_fragment>', level ? '#include <fog_fragment>' : `{ bool room = false; ${inside('room = vPos.y > uStorey.x && vPos.y < uStorey.y && roomAt(inFlat(vPos)) < 8;')} gl_FragColor.rgb = haze(gl_FragColor.rgb, vFogWorld) * (room ? vec3(1.0) : fogColor); } // the room's side of windows and doors is not dimmed with the outside`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>${level ? '' : inside('gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.045, 0.060, 0.052) * uCutLight, cutOpen);')}`)
        .replace('#include <lights_fragment_begin>', sunChunk({ stored: level }))
        .replace('#include <lights_fragment_maps>', `
          irradiance += still * ${UNIT_PI};
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * clamp(dot(still, vec3(0.3, 0.5, 0.2)) * 1.1, 0.0, 1.0);`);
    };
    m.customProgramCacheKey = () => `gh-shell-${kind}`;
    return m;
  }

  // Many walls have panels and bands that stand out by two to five centimetres, no more than a dot or two of the sun's shadow map: their edges threw broken bits
  // of shadow on the wall beside them. So walls and slabs lie this much deeper in the map, in metres. The outlines of their shadows stay where they are.
  const sunk = new THREE.MeshDepthMaterial({ name: 'Shell_sunk', depthPacking: THREE.RGBADepthPacking });
  sunk.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n\tgl_Position = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - 0.06, 1.0);'); };
  sunk.customProgramCacheKey = () => 'gh-shell-sunk';

  const made = new Map(), group = new THREE.Group(), parts = {}; group.name = 'Shell';
  for (const info of file.list) {
    if (info.kind === 'glass') continue;
    if (!made.has(info.kind)) made.set(info.kind, material(info.kind));
    const mesh = new THREE.Mesh(file.geometry(info.name), made.get(info.kind)), far = info.name.includes('.far');
    mesh.name = info.name; mesh.position.fromArray(info.middle); mesh.scale.fromArray(info.scale); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = !far || info.kind === 'level'; mesh.castShadow = !far && info.kind !== 'level'; if (info.kind === 'level') mesh.renderOrder = ORDER.ground;
    if (info.kind === 'flat' && mesh.castShadow) mesh.customDepthMaterial = sunk;
    group.add(mesh); parts[info.name] = mesh;
  }
  // ---- chairs and tables on the sit-outs, and the lobby round the lift (it ends at a door on the ground floor): put on every floor but the one whose real rooms are on view ----
  const { middle, scale } = balconies.info('floor'), storeyWith = (end) => { // one geometry: what every floor has, and one of the two ends of the lobby
    const both = ['floor', end].map(balconies.arrays), g = new THREE.BufferGeometry(), first = both[0].info.array.length / 4;
    for (const [name, { array, size, normalized }] of Object.entries(both[0]).filter(([k]) => k !== 'index')) { const more = both[1][name].array, all = new array.constructor(array.length + more.length); all.set(array); all.set(more, array.length); g.setAttribute(name, new THREE.BufferAttribute(all, size, normalized)); }
    const id = g.attributes.info.array; for (let i = 2; i < id.length; i += 4) id[i] = mats.indexOf(balconies.meta.materials[id[i]]);
    const chairs = [], lobby = []; for (let i = 0; i < both[0].index.length; i += 3) (balconies.meta.materials[both[0].info.array[both[0].index[i] * 4 + 2]].startsWith('core') ? lobby : chairs).push(...both[0].index.subarray(i, i + 3));
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from([...chairs, ...lobby, ...both[1].index.map((i) => i + first)]), 1)); g.userData.chairs = chairs.length; return g;
  };
  const pieces = ['ground', 'upper'].map(storeyWith), chairs = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(pieces[1].attributes)) chairs.setAttribute(name, a); chairs.setIndex(new THREE.BufferAttribute(pieces[1].index.array.slice(0, pieces[1].userData.chairs), 1)); // the same without the lobby
  const storeys = [0, 1, 2, 3, 4].map((n) => { const mesh = new THREE.Mesh(pieces[Math.min(n, 1)], made.get('corner')); mesh.name = `balconies.${n}`; mesh.position.set(middle[0], middle[1] + floorHeight(n), middle[2]); mesh.scale.setScalar(scale); mesh.receiveShadow = mesh.castShadow = true; group.add(mesh); return mesh; });
  // The building is empty until its rooms are loaded. A wall through its middle, which only the sun sees, keeps the sunshine that comes in through the glass front from coming out behind the building.
  const middleWall = new THREE.Mesh(new THREE.PlaneGeometry(28.6, 16.4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); middleWall.name = 'Middle_shade'; middleWall.position.set(14.5, 8.4, -7.95); middleWall.castShadow = true; middleWall.layers.set(CASTERS); group.add(middleWall);
  const furnish = (level, lobby = false, opened = false) => { // the furnished floor has its own edges round windows and doors; in the lobby one does not see it. The real lobbies above and below are there too, and under an opened storey the two below it (rooms.js)
    storeys.forEach((s, n) => { s.visible = n !== level; s.geometry = (lobby && Math.abs(n - level) < 3) || (opened && level > n && level - n < 3) ? chairs : pieces[Math.min(n, 1)]; parts[`building.edges.${n}`].visible = n !== level || lobby; }); middleWall.visible = level === null;
  };
  return { group, parts, cut, uniforms, materials: made, furnish, ready: Promise.all([picture.ready, tone.ready, road.ready]) };
}
