import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { GROUND_LIGHT_GLSL, MOVING_GLSL } from './light.js';
import { NOISE_GLSL } from '../hero/ground.js';
import { createBlades, createField, SIDE } from '../hero/lawn.js';

/**
 * Short grass near the camera: real blades on the painted lawn (shell.js), in the garden and across the road.
 *
 * It grows wherever nothing lies on the bare ground: no paving, kerb, wall or building, which is found out once from the
 * triangles of the model. Longer grass and tufts are in grass.js. The blades have the colour of the painted lawn under
 * them, the sky's light that is stored for the ground, and the sun's from the shadow maps.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const RECT = [-44, -36, 92, 52], STEP = 0.125; // west, north, east and south end of the area with blades (x and z); cells of the map of what is covered: metres

/** Colour of the grass at q = (x, -z) and how much of it is bare earth (a). verge: 1 across the road; near: 0 from far, where its two greens blend; d, e, w: the same grass at three sizes (`tDetail`), so from every distance one of them shows. */
export const TURF_GLSL = /* glsl */`
  vec4 turf(vec2 q, float verge, float near, vec3 d, vec3 e, vec3 w) {
    float n = nB(q, 0.55), dry = nA(q, 0.9), soil = smoothstep(0.62, 0.80, dry + (e.g + w.g) * 0.25) * mix(0.55, 0.30, verge), tone = mix(0.40 + 0.35 * (n - 0.5), smoothstep(0.35, 0.70, n), mix(0.25, 1.0, near));
    vec3 lawn = mix(mix(vec3(0.056, 0.098, 0.022), vec3(0.095, 0.120, 0.034), tone), mix(vec3(0.046, 0.092, 0.017), vec3(0.082, 0.114, 0.025), tone), verge);
    return vec4(mix(lawn * uLawn, vec3(0.140, 0.088, 0.050), soil) * exp2(vec3(1.0, 0.92, 0.75) * (d.r * 4.4 + e.r * 1.5 + w.r * 1.0)), soil);
  }
  vec2 wide(vec2 q) { return vec2(q.x * 0.28 + q.y * 0.96, q.y * 0.28 - q.x * 0.96) * 0.046; } // where to look for w
  vec2 middle(vec2 q) { return vec2(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 0.17; } // and for e`;

const VERT = /* glsl */`
  #include <common>
  #include <packing>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform highp sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  #endif
  attribute vec3 aBlade; // across, up, number of the blade
  attribute vec4 aSpot;  // where the tuft stands, its rank (0..1): low ones are still there far away
  attribute vec4 aTone;  // 1 across the road, -, -, how deep inside the grass it is
  uniform vec3 uBlades, uLawn, uSun, uSunLight; uniform vec2 uWind; uniform sampler2D tDetail; // uBlades: all tufts up to, none beyond (metres), half the width of a blade per metre of distance
  varying vec3 vLight;
  ${NOISE_GLSL}${GROUND_LIGHT_GLSL}${MOVING_GLSL}${TURF_GLSL}
  float h1(float n) { return fract(sin(n) * 43758.5453); }
  float sunAt(vec3 p, float stored, float turn) { // four points around p: the edge of a shadow is as soft as the grass is deep
    float s = stored;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 c = directionalShadowMatrix[0] * vec4(p, 1.0); c.xyz /= c.w; vec2 e = min(c.xy, 1.0 - c.xy), t = vec2(cos(turn), sin(turn)) * 2.2 / directionalLightShadows[0].shadowMapSize; float k = smoothstep(0.0, 0.07, min(e.x, e.y));
      if (k > 0.0) { vec4 deep = vec4(unpackRGBAToDepth(textureLod(directionalShadowMap[0], c.xy + t, 0.0)), unpackRGBAToDepth(textureLod(directionalShadowMap[0], c.xy - t, 0.0)), unpackRGBAToDepth(textureLod(directionalShadowMap[0], c.xy + t.yx * vec2(-0.6, 0.6), 0.0)), unpackRGBAToDepth(textureLod(directionalShadowMap[0], c.xy + t.yx * vec2(0.6, -0.6), 0.0)));
        s = mix(s, dot(step(vec4(c.z), deep), vec4(0.25)), k); }
    #endif
    return s > 0.0 ? s * movingShade(p) : 0.0;
  }
  void main() {
    vec3 foot = aSpot.xyz; vec2 g = foot.xz, q = vec2(g.x, -g.y); float verge = aTone.r, d = distance(foot, cameraPosition), end = min(uBlades.y, uBlades.x / sqrt(aSpot.w));
    float id = fract(dot(g, vec2(3.17, 7.93))) * 83.0 + aBlade.z * 7.31, r = h1(id), r2 = h1(id + 3.7), r3 = h1(id + 9.1), t = aBlade.y, lean = 0.20 + 0.75 * r3, a = r2 * 6.2831853;
    // colour: that of the painted lawn, but every blade differs a little, and some are dry
    vec4 c = turf(q, verge, 1.0, vec3(0.0), textureLod(tDetail, middle(q), 2.0).rgb - 0.5, textureLod(tDetail, wide(q), 1.0).rgb - 0.5);
    float lush = texture2D(tNoise, g * 0.11).r, tall = mix(0.026, 0.062, r) * mix(0.72, 1.35, smoothstep(0.35, 0.68, lush)) * mix(1.0, 1.35, verge) * (1.0 - 0.9 * c.a) * (1.0 - smoothstep(0.70 * end, end, d)) * smoothstep(0.50, 0.98, aTone.a);
    vec2 away = vec2(cos(a), sin(a)), across = vec2(-away.y, away.x); float wide_ = tall > 0.004 ? max(0.0021, uBlades.z * d) * (0.75 + 0.5 * r3) : 0.0;
    vec3 p = foot; p.xz += away * 0.075 * sqrt(h1(id + 5.5)) + across * aBlade.x * wide_ * (1.0 - t * t) + away * tall * lean * pow(t, 1.8); p.y += tall * (t - lean * 0.40 * t * t) - 0.012;
    p.xz += uWind.y * tall * t * t * 0.10 * vec2(sin(uWind.x * 2.1 + g.x * 1.3 + r * 3.0), cos(uWind.x * 1.7 + g.y * 1.1 + r * 3.0));
    c.rgb *= mix(0.55, 1.75, h1(id + 1.3) * h1(id + 1.7)); c.rgb = mix(c.rgb, c.rgb * vec3(2.3, 1.55, 1.25), step(0.955, h1(id + 2.9)));
    // light: what falls on the ground there, its sun on either side of the blade; down between the blades it is dark
    vec3 n = normalize(vec3(-away.x, 0.15 + 1.3 * lean * t, -away.y)); vec4 l = groundLight(g); vec3 sky = l.rgb * ${CONFIG.unit.toFixed(6)}, sun = uSunLight * sunAt(foot + vec3(0.0, 0.03, 0.0), l.a, a);
    float seen = dot(n, cameraPosition - p) < 0.0 ? -1.0 : 1.0, lit = dot(n, uSun) * seen;
    vLight = c.rgb * (sky * mix(0.40, 1.15, t) + sun * mix(0.30, 1.10, t) * (lit > 0.0 ? vec3(0.60 * lit) : vec3(0.78, 0.70, 0.36) * -lit));
    vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; if (wide_ == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  varying vec3 vLight;
  void main() {
    gl_FragColor = vec4(vLight, 1.0);
    #include <fog_fragment>
  }`;

/** Where nothing lies on the ground, 0..1, as a function of x and z. `meshes`: everything that may lie on it, `bare(id)`: is this material the ground itself? */
function openGround(meshes, bare) {
  const [x0, z0, x1, z1] = RECT, w = Math.round((x1 - x0) / STEP), h = Math.round((z1 - z0) / STEP), open = new Uint8Array(w * h).fill(1), P = new THREE.Vector3();
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(); const { position, info } = mesh.geometry.attributes, { array: index } = mesh.geometry.index, X = new Float32Array(position.count), Y = new Float32Array(position.count), Z = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) { P.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld); X[i] = (P.x - x0) / STEP; Y[i] = P.y; Z[i] = (P.z - z0) / STEP; }
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2]; if (Math.min(Y[a], Y[b], Y[c]) > 2.5 || bare(Math.round(info.getZ(a) * 127))) continue;
      const area = (X[b] - X[a]) * (Z[c] - Z[a]) - (X[c] - X[a]) * (Z[b] - Z[a]); if (Math.abs(area) < 1e-4) continue; // upright
      const i0 = Math.max(0, Math.floor(Math.min(X[a], X[b], X[c]) - 0.5)), i1 = Math.min(w - 1, Math.ceil(Math.max(X[a], X[b], X[c]) - 0.5)), j0 = Math.max(0, Math.floor(Math.min(Z[a], Z[b], Z[c]) - 0.5)), j1 = Math.min(h - 1, Math.ceil(Math.max(Z[a], Z[b], Z[c]) - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = Math.min(Math.max(i + 0.5, Math.min(X[a], X[b], X[c])), Math.max(X[a], X[b], X[c])), z = Math.min(Math.max(j + 0.5, Math.min(Z[a], Z[b], Z[c])), Math.max(Z[a], Z[b], Z[c])); // strips narrower than a cell count too
        const u = ((x - X[a]) * (Z[c] - Z[a]) - (X[c] - X[a]) * (z - Z[a])) / area, v = ((X[b] - X[a]) * (z - Z[a]) - (x - X[a]) * (Z[b] - Z[a])) / area; if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) open[j * w + i] = 0;
      }
    }
  }
  return (x, z) => {
    const u = (x - x0) / STEP - 0.5, v = (z - z0) / STEP - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > w - 2 || j > h - 2) return 0;
    const a = u - i, b = v - j, k = j * w + i; return (open[k] * (1 - a) + open[k + 1] * a) * (1 - b) + (open[k + w] * (1 - a) + open[k + w + 1] * a) * b;
  };
}

/** `shell`: the building and the ground (shell.js). */
export function createLawn({ shell, light, lights }) {
  if (!QUALITY.lawn) return { group: new THREE.Group(), update() {} };
  const { soil, verge } = shell.ids, KERB = 8.35, [x0, z0, x1, z1] = RECT; // KERB: z where the road begins
  const open = openGround(Object.values(shell.parts).filter((m) => /^(ground|building)\.(far\.)?(level|flat|corner)$/.test(m.name)), (id) => id === soil || id === verge), fields = [];
  for (let j = z0 / SIDE; j < z1 / SIDE; j++) for (let i = x0 / SIDE; i < x1 / SIDE; i++) {
    let any = false; for (let b = 0.25; b < SIDE && !any; b += 0.5) for (let a = 0.25; a < SIDE && !any; a += 0.5) any = open(i * SIDE + a, j * SIDE + b) > 0.5;
    if (any) { const f = createField(i, j); f.box.set(new THREE.Vector3(i * SIDE, -0.03, j * SIDE), new THREE.Vector3((i + 1) * SIDE, 0.03, (j + 1) * SIDE)); fields.push(f); }
  }
  function scatter({ box: { min } }, rnd, tufts, put) {
    for (let k = Math.floor(SIDE * SIDE * tufts + rnd()); k > 0; k--) { const x = min.x + rnd() * SIDE, z = min.z + rnd() * SIDE, inside = open(x, z); if (inside > 0.5) put(x, z > KERB ? -0.015 : -0.03, z, z > KERB ? 1 : 0, 0, 0, inside); }
  }
  const wind = new THREE.Vector2(0, reducedMotion ? 0 : 1), material = new THREE.ShaderMaterial({
    name: 'Lawn', vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, uLawn: shell.uniforms.uLawn, uSunLight: { value: lights.sunLight }, uWind: { value: wind } },
  });
  return createBlades({ fields, scatter, material, uLawn: light.uniforms.uBlades, from: [-6, 0, -8], wind });
}
