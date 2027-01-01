import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { createLeaves } from './leaves.js';
import { LIVE } from './prefetch.js';

/**
 * Everything one stands or drives on: lawn, soil, forest floor, roads, kerbs, paths, decks.
 *
 * What a surface is made of is worked out per pixel, so joints, road markings and blades of grass stay sharp up close.
 * The light on it never changes (the sun stands still and so do the trees), so it was computed offline by path tracing
 * and is looked up: `ground-light` is the site seen from straight above, painted white, with all the light and shade
 * that buildings, trees, cars and people throw on it. Outside that picture `ground-valley` gives the forest floor of the
 * whole valley, light and colour in one.
 */
const G = CONFIG.ground;

/** Cloudy noise from one small picture (mean 0.5); the largest features are 1 / s metres. A = soft, B = grainier, C = fine. */
export const NOISE_GLSL = /* glsl */`
  uniform sampler2D tNoise;
  float nA(vec2 p, float s) { return texture2D(tNoise, p * s * 0.3333).r; }
  float nB(vec2 p, float s) { return texture2D(tNoise, p * s * 0.16667).g; }
  float nC(vec2 p, float s) { return texture2D(tNoise, p * s * 0.025).b; }
  float hash2(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

/** Light falling on level ground at a point (x east, z south), as irradiance / pi in the offline renderer's units. */
export const LIGHT_GLSL = /* glsl */`
  uniform sampler2D tLight; uniform vec4 uRect;
  vec3 groundLight(vec2 p) { vec3 l = texture2D(tLight, (p - uRect.xy) * uRect.zw).rgb; return l * l * l * ${G.brightest.toFixed(1)}; }
  float sunShare(vec3 l) { return clamp((l.r - 1.0) / 2.4, 0.0, 1.0); } // 1 in full sun, 0 in the shade`;

/** The same for the play area and the amphitheatre, where a finer picture takes over as soon as it has arrived (details.js). */
export const FINE_LIGHT_GLSL = /* glsl */`
  uniform sampler2D tLight, tFine; uniform vec4 uRect, uFine; uniform float uFineOn;
  vec3 groundLight(vec2 p) {
    vec3 l = texture2D(tLight, (p - uRect.xy) * uRect.zw).rgb;
    if (uFineOn > 0.0) { vec2 a = (p - uFine.xy) * uFine.zw, e = min(a, 1.0 - a); l = mix(l, texture2D(tFine, a).rgb, uFineOn * smoothstep(0.0, 0.05, min(e.x, e.y))); }
    return l * l * l * ${G.brightest.toFixed(1)};
  }
  float sunShare(vec3 l) { return clamp((l.r - 1.0) / 2.4, 0.0, 1.0); }`;

/**
 * The picture cannot hold the shadows of cars on the move. Each pixel looks towards the sun itself: is one of the two boxes
 * (body and cabin) of a car in the way? Then only the light of the sky is left, as in the open shade of the picture. Right under
 * a car there is hardly any light at all.
 */
const CARS = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : CONFIG.traffic?.count ?? 0;
const CAR_SHADE = CARS ? /* glsl */`
  uniform mat4 uCars[${CARS}]; // from the world into each car's own frame: x its left, y up, z ahead
  float hides(vec3 p, vec3 d, vec3 c, vec3 h, float soft) { // length of the ray p + d inside the box c +- h, softened
    vec3 k = 1.0 / d, a = (c - h - p) * k, b = (c + h - p) * k, lo = min(a, b), hi = max(a, b);
    return smoothstep(-soft, soft, min(hi.x, min(hi.y, hi.z)) - max(max(lo.x, max(lo.y, lo.z)), 0.0));
  }
  vec3 carShade(vec3 l, vec3 at) {
    float shadow = 0.0, under = 0.0;
    for (int i = 0; i < ${CARS}; i++) {
      vec3 p = (uCars[i] * vec4(at, 1.0)).xyz; if (dot(p, p) > 60.0) continue;
      vec3 d = normalize(mat3(uCars[i]) * uSun + 1e-4), e = max(abs(p) - vec3(0.70, 0.0, 1.95), 0.0);
      shadow = max(shadow, max(hides(p, d, vec3(0.0, 0.58, 0.0), vec3(0.88, 0.30, 2.15), 0.10), hides(p, d, vec3(0.0, 1.12, -0.25), vec3(0.66, 0.30, 1.15), 0.14)));
      under = max(under, exp(-dot(e, e) * 9.0) * 0.8);
    }
    return mix(l, min(l, vec3(0.80, 0.76, 0.72)), shadow) * (1.0 - under);
  }` : /* glsl */`
  vec3 carShade(vec3 l, vec3 at) { return l; }`;

/** Paving: `f` = position inside a stone, returns how much of the pixel is joint. size = [length, width], j = joint width.
 * lean = how steeply the stones rise from the joint, along `u`: worked out here, because measured from one dot to the next (as `h` is) such a narrow edge turns into a row of beads. */
const PAVING = /* glsl */`
  vec2 stoneId, lean = vec2(0.0), tile = vec2(0.0);
  float joints(vec2 u, vec2 size, float shift, float j) {
    vec2 cell = u / size; cell.x += shift * mod(floor(cell.y), 2.0); stoneId = floor(cell);
    vec2 f = fract(cell) * size, e = min(f, size - f); float w = max(max(fwidth(u.x), fwidth(u.y)), 0.0005), full = min(1.0, j / w), t = clamp((min(e.x, e.y) - j * 0.5 + w * 0.5) / (1.5 * w), 0.0, 1.0);
    lean = (e.x < e.y ? vec2(f.x < size.x * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, f.y < size.y * 0.5 ? 1.0 : -1.0)) * 4.0 * t * (1.0 - t) / w * full; tile = u;
    return (1.0 - t * t * (3.0 - 2.0 * t)) * full;
  }`;

/** GLSL per material that sets `c` (colour), `h` (relief in metres), `wet` and `stairs` (it has steps). g = position on the ground, d = fine structure (lawn, forest floor, asphalt; mean 0). */
const ASPHALT = /* glsl */`
    float big = nA(g, 0.16), mid = nB(g, 1.4);
    vec3 tar = vec3(0.0385, 0.0378, 0.0370) * exp2(d.b * 2.4) * (0.70 + 0.62 * big);
    tar = mix(tar, vec3(0.080, 0.068, 0.053), smoothstep(0.35, 0.95, mid) * 0.22); // dust
    tar *= 1.0 - 0.30 * smoothstep(0.45, 0.95, nA(g + 13.0, 0.42)); // oil and damp
    h = d.b * 0.004;`;
/** Fallen leaves: `top` = the one that lies on top (its number, 0-1, and its brightness), from two layers; `near` = 1 where single leaves can be made out. */
const LITTER = /* glsl */`
    vec2 l1 = texture2D(tLeaves, g * 0.62).rg, l2 = texture2D(tLeaves, vec2(g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8) * 0.37).rg, top = l2.x > 0.8 ? vec2(l2.x * 5.0 - 4.0, l2.y) : l1;
    float near = 1.0 - smoothstep(0.015, 0.06, px);`;
const SURFACE = {
  Paving_Road: `${ASPHALT} c = tar;`,
  Road_Marking: `${ASPHALT}
    float worn = smoothstep(0.46, 0.76, nC(g, 24.0) * 0.42 + mid * 0.68);
    c = mix(mix(vec3(0.60, 0.59, 0.54), vec3(0.72, 0.71, 0.67), mid) * (1.0 + d.b * 0.25), tar, worn);`,
  Paving_Kerb: /* glsl */`
    float along = atan(-vFogWorld.z - 24.0, vFogWorld.x + 27.0) * 38.0, j = joints(vec2(along, 0.3), vec2(0.6), 0.0, 0.016), n = nB(g, 5.5);
    c = mix(vec3(0.205, 0.165, 0.130), vec3(0.265, 0.215, 0.170), hash2(stoneId)) * mix(0.82, 1.10, n) * exp2(d.b * 0.9);
    c = mix(c, vec3(0.075, 0.070, 0.048), smoothstep(0.35, 0.95, nA(g, 0.6)) * 0.35); c = mix(c, vec3(0.045, 0.040, 0.034), j); h = d.b * 0.003;`,
  Paving_Path: /* glsl */`
    float j = joints(g, vec2(0.22, 0.11), 0.5, 0.010), n = nB(g, 5.5);
    c = mix(vec3(0.27, 0.085, 0.042), vec3(0.37, 0.13, 0.065), hash2(stoneId)) * mix(0.62, 1.25, n) * exp2(d.b * 0.7);
    c = mix(c, vec3(0.05, 0.048, 0.028), smoothstep(0.35, 0.95, nA(g, 0.6)) * 0.35); c = mix(c, vec3(0.10, 0.085, 0.07), j); slope = 0.004; h = d.b * 0.0015; stairs = true;`,
  Paving_Stone: /* glsl */`
    float j = joints(g, vec2(0.6), 0.5, 0.012), n = nB(g, 5.5);
    c = mix(vec3(0.40, 0.355, 0.285), vec3(0.50, 0.45, 0.365), hash2(stoneId)) * mix(0.74, 1.20, n) * exp2(d.b * 0.6);
    c = mix(c, vec3(0.05, 0.048, 0.028), smoothstep(0.35, 0.95, nA(g, 0.6)) * 0.30); c = mix(c, vec3(0.16, 0.14, 0.11), j); slope = 0.004; h = d.b * 0.0015; stairs = true;`,
  Pool_Deck: /* glsl */`
    vec2 u = abs(n0.y) < 0.5 ? g : mat2(0.8829, -0.4695, 0.4695, 0.8829) * g; float j = joints(u, vec2(0.6), 0.0, 0.013), n = nB(g, 5.5);
    c = mix(vec3(0.44, 0.375, 0.285), vec3(0.64, 0.57, 0.45), hash2(stoneId)) * mix(0.88, 1.08, n) * exp2(d.b * 0.45);
    c = mix(c, vec3(0.20, 0.17, 0.12), smoothstep(0.35, 0.95, nA(g, 0.6)) * 0.30); c = mix(c, vec3(0.19, 0.16, 0.125), j);
    if (abs(n0.y) > 0.5) wet = smoothstep(0.54, 0.70, nA(g + 5.0, 0.45)) * 0.8; c *= mix(1.0, 0.58, wet); slope = 0.004; h = d.b * 0.001 * (1.0 - wet); stairs = true;`,
  Play_Surface: /* glsl */`
    // soft floor of rubber crumbs, poured in several colours: safety zones round the equipment, a ring, dots to jump on, hopscotch (q = metres east and north of the middle)
    vec2 q = vec2(g.x + 75.0, -g.y - 31.8); float e1 = max(px * 0.7, 0.004), n = clamp((nB(g, 3.0) - 0.3) * 2.5, 0.0, 1.0);
    #define FILL(d) (1.0 - smoothstep(-e1, e1, d))
    vec3 base = vec3(0.560, 0.305, 0.022), blue = vec3(0.030, 0.155, 0.36), green = vec3(0.105, 0.27, 0.040), red = vec3(0.43, 0.050, 0.030), sky = vec3(0.13, 0.36, 0.52), cream = vec3(0.62, 0.52, 0.34);
    vec2 a = abs(q - vec2(1.6, -1.75)) - vec2(2.15, 1.75); float swing = length(max(a, 0.0)) - 0.55, spin = length(q - vec2(-2.4, -4.0)), climb = length(q - vec2(4.15, -3.6)) - 1.62;
    c = base; c = mix(c, sky, FILL(swing)); c = mix(c, cream, FILL(abs(swing + 0.16) - 0.035));
    c = mix(c, green, FILL(spin - 2.05)); c = mix(c, base, FILL(spin - 1.62)); c = mix(c, red, FILL(climb)); c = mix(c, base, FILL(climb + 0.30));
    c = mix(c, blue, FILL(length(q - vec2(-1.9, -0.95)) - 0.95)); c = mix(c, blue, FILL(length(q - vec2(1.55, 2.3)) - 1.0)); c = mix(c, blue, FILL(length(q - vec2(-5.75, 0.75)) - 0.85)); // where the slides end
    c = mix(c, green, FILL(length(q - vec2(3.55, 0.95)) - 1.55)); c = mix(c, red, FILL(length(q - vec2(-4.6, -1.5)) - 0.78)); c = mix(c, red, FILL(length(q - vec2(5.25, -0.75)) - 0.78));
    { vec2 w = mat2(0.7071, 0.7071, -0.7071, 0.7071) * (q - vec2(2.9, 3.7)), b = abs(w) - vec2(1.75, 0.30); float saw = length(max(b, 0.0)) - 0.35; c = mix(c, green, FILL(saw)); } // see-saw
    for (int i = 0; i < 9; i++) { // dots to jump on
      vec4 o = i == 0 ? vec4(-3.4, 5.6, 0.30, 0.0) : i == 1 ? vec4(-2.7, 5.95, 0.22, 1.0) : i == 2 ? vec4(-4.1, 2.85, 0.26, 2.0) : i == 3 ? vec4(-3.35, 3.55, 0.20, 0.0) : i == 4 ? vec4(5.6, 2.5, 0.28, 1.0) : i == 5 ? vec4(5.0, 3.2, 0.20, 0.0) : i == 6 ? vec4(0.45, -5.6, 0.30, 2.0) : i == 7 ? vec4(1.2, -6.05, 0.21, 0.0) : vec4(2.0, -5.75, 0.27, 1.0);
      c = mix(c, o.w < 0.5 ? blue : o.w < 1.5 ? red : green, FILL(length(q - o.xy) - o.z));
    }
    { vec2 w = q - vec2(0.20, 3.35); float row = floor(w.y / 0.40), two = mod(row, 3.0) == 1.0 ? 1.0 : 0.0; vec2 f = vec2(two > 0.5 ? mod(w.x + 0.40, 0.40) - 0.20 : w.x, mod(w.y, 0.40) - 0.20), b = abs(f); // hopscotch
      float in_ = step(0.0, row) * step(row, 6.0) * step(abs(w.x), two > 0.5 ? 0.40 : 0.20), box = max(b.x, b.y) - 0.20; c = mix(c, mod(row, 2.0) < 0.5 ? cream : sky, in_ * FILL(box + 0.02)); c = mix(c, vec3(0.62), in_ * FILL(abs(box + 0.015) - 0.012)); }
    c *= mix(0.84, 1.08, n) * exp2(d.b * 0.9); c = mix(c, vec3(0.30, 0.17, 0.05), smoothstep(0.52, 0.75, nA(g, 0.5)) * 0.13); c *= 1.0 - 0.72 * FILL(spin - 1.13); // under the carousel
    { float near = 1.0 - smoothstep(0.006, 0.030, px); vec2 k = floor(g * 160.0); float r = hash2(k); c *= mix(1.0, r < 0.13 ? 0.50 : r > 0.90 ? 1.45 : 0.86 + r * 0.30, near * 0.8); } // the crumbs themselves
    h = d.b * 0.003 + (nC(g, 90.0) - 0.5) * 0.0016;`,
  Terrain: /* glsl */`
    ${LITTER}
    float big = nA(g, 0.16) - 0.5, mid = nB(g + 17.0, 0.6) - 0.5, small = nB(g + 31.0, 2.7) - 0.5; // soft clouds 6, 1.7 and 0.4 m across: no edges, which would look like camouflage cloth
    float share = vCol.g / (vCol.r + vCol.g + vCol.b + 1e-4) + small * 0.06 + d.r * 0.04, light = dot(vCol, vec3(0.2126, 0.7152, 0.0722)) * (1.0 + mid * 0.5 + big * 0.5);
    float soil = 1.0 - smoothstep(0.46, 0.55, share), wood = (1.0 - smoothstep(0.050, 0.108, light)) * (1.0 - soil) * 0.9, few = near * (1.0 - soil) * 0.015;
    vec3 lawn = vCol * vec3(0.49, 0.44, 0.33) * (0.72 + 0.56 * l1.y) * (1.0 + small * 0.35 + mid * 0.45) * mix(vec3(0.92, 0.97, 1.0), vec3(1.30, 1.08, 0.86), smoothstep(-0.25, 0.35, big)) * exp2(vec3(1.0, 0.92, 0.75) * (d.r * 1.9 + e.r)) * (1.0 + e.g * vec3(0.35, 0.10, -0.1));
    vec3 earth = mix(vec3(0.130, 0.064, 0.033), vec3(0.190, 0.104, 0.056), clamp(0.5 + mid * 1.4 + small * 0.6, 0.0, 1.0)) * exp2(d.g * 1.7 + e.g * 0.9);
    vec3 litter = mix(vec3(0.026, 0.018, 0.010), vec3(0.155, 0.098, 0.048), top.x * top.x) * (0.45 + 1.1 * top.y) * (1.0 + big * 0.7 + mid * 0.5) * exp2(d.g * 0.9);
    float green = clamp(0.20 + mid * 1.5 + big * 0.8, 0.0, 0.55); litter = mix(litter, vec3(0.034, 0.062, 0.014) * (0.3 + 1.4 * l2.y), mix(green, step(l2.x, green), near)); // seedlings
    c = mix(mix(lawn, earth, soil), litter, mix(wood, step(1.0 - max(wood, few), top.x), near)); // leaf by leaf
    d = texture2D(tDetail, g * 0.625, 1.6).rgb - 0.5; // softer: slopes from pixel to pixel would sparkle
    h = mix(mix(d.r * 0.030, d.g * 0.014, soil), d.g * 0.030, wood);`,
};
SURFACE.Ground_Shoulder = SURFACE.Terrain;

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  varying vec3 vN; varying vec3 vCol;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal);
    #ifdef USE_COLOR_ALPHA
      vCol = color.rgb;
    #elif defined( USE_COLOR )
      vCol = color;
    #else
      vCol = vec3(1.0);
    #endif
    vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FRAG = (surface, fine) => /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tValley, tDetail, tLeaves; uniform vec4 uValley; uniform float uHighlight; uniform vec3 uGlow, uSun;
  varying vec3 vN; varying vec3 vCol;
  ${NOISE_GLSL}${fine ? FINE_LIGHT_GLSL : LIGHT_GLSL}${CAR_SHADE}${PAVING}
  void main() {
    vec2 g = vFogWorld.xz, b = (g - uValley.xy) * uValley.zw, a = (g - uRect.xy) * uRect.zw, edge = min(a, 1.0 - a);
    float inside = smoothstep(0.0, 0.02, min(edge.x, edge.y)); vec3 radiance = vec3(0.0);
    if (inside < 1.0) { // the picture of the valley is coarse: leaves and twigs on top make up for it
      vec3 far = texture2D(tValley, b).rgb; float px = length(fwidth(g));${LITTER}
      radiance = far * far * far * ${G.brightestValley.toFixed(1)} * mix(vec3(0.42, 0.40, 0.40), vec3(1.90, 1.78, 1.60), top.x * top.x) * (0.45 + 1.1 * top.y) * (1.0 + (nB(g, 0.6) - 0.5) * 0.6);
    }
    if (inside > 0.0) {
      vec3 n0 = normalize(vN), c = vec3(0.5); vec2 xz = g;
      if (abs(n0.y) < 0.5) g = vec2(dot(xz, normalize(vec2(-n0.z, n0.x))), vFogWorld.y); // upright faces: along the wall and up it
      vec3 e = texture2D(tDetail, vec2(g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8) * 0.17).rgb - 0.5, d = texture2D(tDetail, g * 0.625).rgb - 0.5; // once more turned and larger, against repetition
      float h = 0.0, slope = 0.0, wet = 0.0, px = length(fwidth(xz)); bool stairs = false; // slope = depth of the joints
      ${surface}
      vec3 l = carShade(groundLight(xz + n0.xz * 0.05), vFogWorld); // the side of a kerb takes the light of the ground at its foot
      if (stairs && abs(n0.y) < 0.5) { vec2 along = vec2(-n0.z, n0.x) * 0.3, foot = xz + n0.xz * 0.25; l = mix(l, (groundLight(foot) + groundLight(foot + along) + groundLight(foot - along)) / 3.0, 0.8); } // from a wider strip: the fine grain of the picture would turn into stripes up the wall
      if (stairs && abs(n0.y) < 0.5) { vec3 sky = min(l, vec3(0.80, 0.76, 0.72)); l = sky * 0.55 + (l - sky) * max(dot(n0, uSun), 0.0) / uSun.y; } // the front of a step: half of the sky, and the sun only if it faces it
      float sun = sunShare(l) * (1.0 - smoothstep(0.02, 0.10, px));
      if (sun > 0.0) { // the low sun picks out every bump
        vec3 sx = dFdx(vFogWorld), sy = dFdy(vFogWorld), r1 = cross(sy, n0), r2 = cross(n0, sx); float det = dot(sx, r1);
        vec3 n = normalize(abs(det) * n0 - sign(det) * ((dFdx(h) + slope * dot(lean, dFdx(tile))) * r1 + (dFdy(h) + slope * dot(lean, dFdy(tile))) * r2));
        l *= mix(1.0, clamp(dot(n, uSun) / max(dot(n0, uSun), 0.12), 0.25, 1.9), sun);
        if (wet > 0.0) { vec3 v = normalize(cameraPosition - vFogWorld); radiance += pow(max(dot(normalize(v + uSun), n0), 0.0), 900.0) * wet * sun * vec3(26.0, 20.0, 14.0); }
      }
      radiance = mix(radiance, radiance + c * l, inside);
    }
    radiance *= ${CONFIG.unit.toFixed(6)};
    gl_FragColor = vec4(radiance * (1.0 + uGlow * uHighlight * 0.35) + uGlow * uHighlight * 0.010, 1.0);
    #include <fog_fragment>
  }`;

export function createGround(sunDir) {
  const [x0, y0, x1, y1] = G.site, [u0, v0, u1, v1] = G.valley; // metres: x east, y north (three.js z = -y)
  const uniforms = {
    tDetail: { value: texture(`${LIVE}surface/ground-detail.webp`, { repeat: true, anisotropy: 8 }) }, tNoise: { value: texture(`${LIVE}surface/noise.webp`, { repeat: true, anisotropy: 8 }) }, tLeaves: { value: createLeaves(8) },
    tLight: { value: texture(`${LIVE}ground-light${QUALITY.fullPictures ? '' : '-small'}.webp`, { anisotropy: 4 }) }, tValley: { value: texture(`${LIVE}ground-valley${QUALITY.fullPictures ? '' : '-small'}.webp`, { anisotropy: 4 }) },
    uRect: { value: new THREE.Vector4(x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0)) }, uValley: { value: new THREE.Vector4(u0, -v1, 1 / (u1 - u0), 1 / (v1 - v0)) },
    uGlow: { value: new THREE.Color(1, 0.7, 0.4) }, uSun: { value: sunDir }, uCars: { value: Array.from({ length: CARS }, () => new THREE.Matrix4().makeTranslation(1e5, 0, 0)) },
  };
  // Finer pictures of the light where one looks at things from close by; [west, south, east, north] in metres.
  const fine = Object.fromEntries(Object.entries(G.fine ?? {}).map(([k, [w, s, e, n]]) => [k, { tFine: { value: null }, uFineOn: { value: 0 }, uFine: { value: new THREE.Vector4(w, -n, 1 / (e - w), 1 / (n - s)) } }]));
  /** The uniforms for FINE_LIGHT_GLSL. */
  const light = (place) => ({ tLight: uniforms.tLight, uRect: uniforms.uRect, ...fine[place] });
  /** `picture` takes over in this place. */
  const sharpen = (place, picture) => { fine[place].tFine.value = picture; fine[place].uFineOn.value = 1; };
  const made = new Map();
  function material(name, colours) {
    const m = new THREE.ShaderMaterial({ name, fog: true, vertexColors: colours, vertexShader: VERT, fragmentShader: FRAG(SURFACE[name], name === 'Play_Surface'), uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms, ...(name === 'Play_Surface' && fine.play), uHighlight: { value: 0 } } });
    m.zone = name === 'Pool_Deck' || name === 'Play_Surface'; // found in one hotspot only: lights up with it
    m.setHighlight = (v) => { m.uniforms.uHighlight.value = v; };
    return m;
  }
  /** Give every ground surface in a loaded model part its colours and light. */
  function apply(root) {
    root.traverse((o) => {
      const name = o.isMesh && o.material?.name; if (!SURFACE[name]) return;
      if (!made.has(name)) made.set(name, material(name, !!o.geometry.attributes.color));
      o.material = made.get(name); o.castShadow = o.receiveShadow = false;
    });
  }
  const ready = Promise.all([uniforms.tLight, uniforms.tValley, uniforms.tDetail, uniforms.tNoise].map((u) => u.value.ready));
  return { apply, uniforms, light, sharpen, ready, cars: uniforms.uCars.value };
}
