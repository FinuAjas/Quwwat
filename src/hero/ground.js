import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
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

/** Paving: `f` = position inside a stone, returns how much of the pixel is joint. size = [length, width], j = joint width. */
const PAVING = /* glsl */`
  vec2 stoneId; 
  float joints(vec2 u, vec2 size, float shift, float j) {
    vec2 cell = u / size; cell.x += shift * mod(floor(cell.y), 2.0); stoneId = floor(cell);
    vec2 f = fract(cell) * size; float d = min(min(f.x, size.x - f.x), min(f.y, size.y - f.y)), w = max(max(fwidth(u.x), fwidth(u.y)), 0.0005);
    return (1.0 - smoothstep(j * 0.5 - w * 0.5, j * 0.5 + w, d)) * min(1.0, j / w);
  }`;

/** GLSL per material that sets `c` (colour), `h` (relief in metres), `wet` and `stairs` (it has steps). g = position on the ground, d = fine structure (lawn, forest floor, asphalt; mean 0). */
const ASPHALT = /* glsl */`
    float big = nA(g, 0.16), mid = nB(g, 1.4);
    vec3 tar = vec3(0.0385, 0.0378, 0.0370) * exp2(d.b * 2.4) * mix(0.78, 1.30, smoothstep(0.30, 0.72, big));
    tar = mix(tar, vec3(0.080, 0.068, 0.053), smoothstep(0.52, 0.80, mid) * 0.20); // dust
    tar *= 1.0 - 0.28 * smoothstep(0.56, 0.80, nA(g + 13.0, 0.42)); // oil and damp
    h = d.b * 0.004;`;
const SURFACE = {
  Paving_Road: `${ASPHALT} c = tar;`,
  Road_Marking: `${ASPHALT}
    float worn = smoothstep(0.46, 0.76, nC(g, 24.0) * 0.42 + mid * 0.68);
    c = mix(mix(vec3(0.60, 0.59, 0.54), vec3(0.72, 0.71, 0.67), mid) * (1.0 + d.b * 0.25), tar, worn);`,
  Paving_Kerb: /* glsl */`
    float along = atan(-vFogWorld.z - 24.0, vFogWorld.x + 27.0) * 38.0, j = joints(vec2(along, 0.3), vec2(0.6), 0.0, 0.016), n = nB(g, 5.5);
    c = mix(vec3(0.205, 0.165, 0.130), vec3(0.265, 0.215, 0.170), hash2(stoneId)) * mix(0.82, 1.10, smoothstep(0.3, 0.7, n)) * exp2(d.b * 0.9);
    c = mix(c, vec3(0.075, 0.070, 0.048), smoothstep(0.50, 0.75, nA(g, 0.6)) * 0.35); c = mix(c, vec3(0.045, 0.040, 0.034), j); h = d.b * 0.003;`,
  Paving_Path: /* glsl */`
    float j = joints(g, vec2(0.22, 0.11), 0.5, 0.010), n = nB(g, 5.5);
    c = mix(vec3(0.27, 0.085, 0.042), vec3(0.37, 0.13, 0.065), hash2(stoneId)) * mix(0.62, 1.25, smoothstep(0.3, 0.7, n)) * exp2(d.b * 0.7);
    c = mix(c, vec3(0.05, 0.048, 0.028), smoothstep(0.54, 0.72, nA(g, 0.6)) * 0.35); c = mix(c, vec3(0.10, 0.085, 0.07), j); h = -j * 0.004 + d.b * 0.0015; stairs = true;`,
  Paving_Stone: /* glsl */`
    float j = joints(g, vec2(0.6), 0.5, 0.012), n = nB(g, 5.5);
    c = mix(vec3(0.40, 0.355, 0.285), vec3(0.50, 0.45, 0.365), hash2(stoneId)) * mix(0.74, 1.20, smoothstep(0.3, 0.7, n)) * exp2(d.b * 0.6);
    c = mix(c, vec3(0.05, 0.048, 0.028), smoothstep(0.54, 0.72, nA(g, 0.6)) * 0.30); c = mix(c, vec3(0.16, 0.14, 0.11), j); h = -j * 0.004 + d.b * 0.0015; stairs = true;`,
  Pool_Deck: /* glsl */`
    vec2 u = mat2(0.8829, -0.4695, 0.4695, 0.8829) * g; float j = joints(u, vec2(0.6), 0.0, 0.013), n = nB(g, 5.5);
    c = mix(vec3(0.44, 0.375, 0.285), vec3(0.64, 0.57, 0.45), hash2(stoneId)) * mix(0.88, 1.08, smoothstep(0.3, 0.7, n)) * exp2(d.b * 0.45);
    c = mix(c, vec3(0.20, 0.17, 0.12), smoothstep(0.55, 0.78, nA(g, 0.6)) * 0.30); c = mix(c, vec3(0.19, 0.16, 0.125), j);
    wet = smoothstep(0.54, 0.70, nA(g + 5.0, 0.45)) * 0.8; c *= mix(1.0, 0.58, wet); h = -j * 0.004 + d.b * 0.001 * (1.0 - wet);`,
  Play_Surface: /* glsl */`
    c = vec3(0.560, 0.305, 0.022) * mix(0.84, 1.08, clamp((nB(g, 3.0) - 0.3) * 2.5, 0.0, 1.0)) * exp2(d.b * 0.9);
    c = mix(c, vec3(0.30, 0.17, 0.05), smoothstep(0.52, 0.75, nA(g, 0.5)) * 0.30); h = d.b * 0.003;`,
  Terrain: /* glsl */`
    float share = vCol.g / (vCol.r + vCol.g + vCol.b + 1e-4) + (nB(g, 1.6) - 0.5) * 0.05, light = dot(vCol, vec3(0.2126, 0.7152, 0.0722)) * (0.8 + 0.4 * nB(g + 3.0, 1.1));
    float soil = 1.0 - smoothstep(0.46, 0.55, share), wood = (1.0 - smoothstep(0.055, 0.10, light)) * (1.0 - soil), n = nB(g, 0.9), dry = nA(g, 0.22);
    vec3 lawn = vCol * vec3(0.46, 0.43, 0.33) * mix(0.72, 1.28, smoothstep(0.30, 0.70, nB(g + 31.0, 3.4))) * mix(0.86, 1.10, smoothstep(0.35, 0.65, nB(g + 17.0, 0.45))) * exp2(vec3(1.0, 0.92, 0.75) * (d.r * 1.9 + e.r)) * (1.0 + e.g * vec3(0.35, 0.10, -0.1));
    lawn = mix(lawn, lawn * vec3(1.55, 1.12, 0.85), smoothstep(0.50, 0.75, dry) * 0.6);
    vec3 earth = mix(vec3(0.120, 0.058, 0.030), vec3(0.200, 0.110, 0.060), n) * exp2(d.g * 1.7 + e.g * 0.9) * (1.0 - 0.25 * smoothstep(0.5, 0.75, nB(g + 21.0, 2.6)));
    vec3 litter = mix(vec3(0.036, 0.027, 0.014), vec3(0.075, 0.052, 0.026), smoothstep(0.38, 0.62, n)) * exp2(d.g * 1.9 + e.g * 1.1);
    litter = mix(litter, vec3(0.030, 0.050, 0.012) * exp2(d.r * 1.5), smoothstep(0.52, 0.72, nB(g + 9.0, 2.3)) * 0.55);
    c = mix(mix(lawn, earth, soil), litter, wood * 0.85); h = mix(mix(d.r * 0.030, d.g * 0.014, soil), d.g * 0.030, wood);`,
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
const FRAG = (surface) => /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tValley, tDetail; uniform vec4 uValley; uniform float uHighlight; uniform vec3 uGlow, uSun;
  varying vec3 vN; varying vec3 vCol;
  ${NOISE_GLSL}${LIGHT_GLSL}${CAR_SHADE}${PAVING}
  void main() {
    vec2 g = vFogWorld.xz, b = (g - uValley.xy) * uValley.zw, a = (g - uRect.xy) * uRect.zw, edge = min(a, 1.0 - a);
    float inside = smoothstep(0.0, 0.02, min(edge.x, edge.y)); vec3 radiance = vec3(0.0);
    if (inside < 1.0) { // the picture of the valley is coarse: leaves and twigs on top make up for it
      vec3 far = texture2D(tValley, b).rgb, d = texture2D(tDetail, g * 0.625).rgb - 0.5, e = texture2D(tDetail, vec2(g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8) * 0.17).rgb - 0.5;
      radiance = far * far * far * ${G.brightestValley.toFixed(1)} * exp2(d.g * 1.9 + e.g * 1.6 + (nB(g, 0.9) - 0.5) * 1.5);
    }
    if (inside > 0.0) {
      vec3 n0 = normalize(vN), c = vec3(0.5); vec2 xz = g;
      if (abs(n0.y) < 0.5) g = vec2(dot(xz, normalize(vec2(-n0.z, n0.x))), vFogWorld.y); // upright faces: along the wall and up it
      vec3 e = texture2D(tDetail, vec2(g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8) * 0.17).rgb - 0.5, d = texture2D(tDetail, g * 0.625).rgb - 0.5; // once more turned and larger, against repetition
      float h = 0.0, wet = 0.0, px = length(fwidth(xz)); bool stairs = false;
      ${surface}
      vec3 l = carShade(groundLight(xz + n0.xz * 0.05), vFogWorld); // the side of a kerb takes the light of the ground at its foot
      if (stairs && abs(n0.y) < 0.5) { vec3 sky = min(l, vec3(0.80, 0.76, 0.72)); l = sky * 0.55 + (l - sky) * max(dot(n0, uSun), 0.0) / uSun.y; } // the front of a step: half of the sky, and the sun only if it faces it
      float sun = sunShare(l) * (1.0 - smoothstep(0.02, 0.10, px));
      if (sun > 0.0) { // the low sun picks out every bump
        vec3 sx = dFdx(vFogWorld), sy = dFdy(vFogWorld), r1 = cross(sy, n0), r2 = cross(n0, sx); float det = dot(sx, r1);
        vec3 n = normalize(abs(det) * n0 - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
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
    tDetail: { value: texture(`${LIVE}surface/ground-detail.webp`, { repeat: true, anisotropy: 8 }) }, tNoise: { value: texture(`${LIVE}surface/noise.webp`, { repeat: true, anisotropy: 8 }) },
    tLight: { value: texture(`${LIVE}ground-light${QUALITY.fullPictures ? '' : '-small'}.webp`, { anisotropy: 4 }) }, tValley: { value: texture(`${LIVE}ground-valley.webp`, { anisotropy: 4 }) },
    uRect: { value: new THREE.Vector4(x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0)) }, uValley: { value: new THREE.Vector4(u0, -v1, 1 / (u1 - u0), 1 / (v1 - v0)) },
    uGlow: { value: new THREE.Color(1, 0.7, 0.4) }, uSun: { value: sunDir }, uCars: { value: Array.from({ length: CARS }, () => new THREE.Matrix4().makeTranslation(1e5, 0, 0)) },
  };
  const made = new Map();
  function material(name, colours) {
    const m = new THREE.ShaderMaterial({ name, fog: true, vertexColors: colours, vertexShader: VERT, fragmentShader: FRAG(SURFACE[name]), uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms, uHighlight: { value: 0 } } });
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
  return { apply, uniforms, ready, cars: uniforms.uCars.value };
}
