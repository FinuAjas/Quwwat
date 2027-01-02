import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { LIVE as DIR, bitmap, bytes, json } from './prefetch.js';
import { isWeak } from './tier.js';
import { groundKinds } from './ground.js';
import { COVER_GLSL, PLANT_PATH, createBuilder, createFlecks, createSheet } from './trees.js';

/**
 * Everything low that grows or lies on the plot: hedges, shrubs, flower beds, boulders, and wild grass and ferns.
 *
 * Hedges and shrubs are built like the close-up trees (trees.js): bunches of real leaves on cards around a dark core.
 * Boulders are sculpted models with a colour per point (stone, moss, lichen, damp soil at the foot) and a repeating
 * stone picture for the fine grain. Each of them knows the light around it from six sides, path-traced offline
 * (tools/live3d), and takes the sun and the shadows of buildings and trees from the scene's shadow map.
 */
const K = CONFIG.unit, SIDES = 6;
const FAR = QUALITY.fine ? [38, 85] : [22, 55]; // metres: full detail, reduced; beyond that fewer, larger bunches
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Light from six sides per item (south, north, west, east, up, down) in a small float texture, one row each. */
function lightTexture(rows) {
  const data = new Uint16Array(rows.length * SIDES * 4), H = THREE.DataUtils.toHalfFloat;
  rows.forEach((row, j) => { for (let i = 0; i < SIDES; i++) { for (let c = 0; c < 3; c++) data[(j * SIDES + i) * 4 + c] = H(row[i * 3 + c]); data[(j * SIDES + i) * 4 + 3] = H(1); } });
  const t = new THREE.DataTexture(data, SIDES, rows.length, THREE.RGBAFormat, THREE.HalfFloatType); t.needsUpdate = true;
  return t;
}
const AROUND_GLSL = /* glsl */`
  uniform sampler2D tAround, tFlecks; varying float vRow; // whole part = row of the small texture, rest = the crowns overhead (see stored)
  vec3 around(vec3 n) { // z south, x east, y up
    vec3 w = n * n; int row = int(vRow + 0.5); return w.z * texelFetch(tAround, ivec2(n.z > 0.0 ? 0 : 1, row), 0).rgb + w.x * texelFetch(tAround, ivec2(n.x > 0.0 ? 3 : 2, row), 0).rgb + w.y * texelFetch(tAround, ivec2(n.y > 0.0 ? 4 : 5, row), 0).rgb;
  }`;
/** The sun's shadow map ends with the plot. Beyond it the crowns overhead decide how much sun comes down, in flecks. */
const WILD_SUN_GLSL = /* glsl */`
  float wildSun(vec3 p, vec3 toSun) {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 c = vDirectionalShadowCoord[0]; vec2 e = min(c.xy, 1.0 - c.xy); float away = 1.0 - smoothstep(0.0, 0.01, min(e.x, e.y)), cover = (vRow - floor(vRow + 0.5)) * 2.5; if (away <= 0.0 || cover <= 0.0) return 1.0;
      vec3 x = normalize(vec3(toSun.z, 0.0, -toSun.x)), y = cross(toSun, x); float fleck = textureLod(tFlecks, vec2(dot(p, x), dot(p, y)) * 0.31, 0.0).r;
      return 1.0 - away * (1.0 - smoothstep(cover * 1.1 - 0.15, cover * 1.1 + 0.15, fleck));
    #else
      return 1.0;
    #endif
  }`;
const stored = (row, cover) => row + 0.4 * Math.min(Math.max(cover, 0), 1);

/** Leaf material: colour, outline and leaf directions from the picture sheet, sunlight on and through the leaves. */
function leafMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ name: 'Garden_Leaves', roughness: 0.5, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFace, aSide, aLight; attribute float aRow; uniform vec2 uWind; varying vec3 vN, vT, vB, vPos; varying vec2 vLeaf, vOpen; varying float vRow, vPart;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat3 turn = mat3(modelMatrix) * mat3(instanceMatrix); vec3 foot = instanceMatrix[3].xyz;
        vN = normalize(turn * aFace.xyz); vT = normalize(turn * aSide.xyz); vB = cross(vN, vT); vLeaf = uv; vOpen = aLight.yz * aLight.yz; vRow = aRow; vPart = aFace.w * 127.0;
        if (vPart > 11.5) vLeaf.x += vLeaf.x < 0.0 ? 0.0 : 0.3 * (fract(sin(dot(foot.xz, vec2(12.9898, 78.233))) * 43758.5453) - 0.35); // some bunches are drier than others
        transformed.xz += uWind.y * transformed.y * (vPart > 11.5 ? 0.10 : 0.012) * vec2(sin(uWind.x * 1.7 + foot.x * 0.6 + foot.z * 0.45 + transformed.x * 3.0), cos(uWind.x * 1.3 + foot.x * 0.5 - foot.z * 0.7 + transformed.z * 3.0));`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tLeaf, tFacing; uniform vec2 uSheet; uniform float uColour; uniform vec3 uSunWay; varying vec3 vN, vT, vB, vPos; varying vec2 vLeaf, vOpen; varying float vPart; vec3 leafThrough, leafN; float leafSun, near = 0.0, shine = 0.7;
        ${AROUND_GLSL} ${COVER_GLSL}`)
      .replace('#include <map_fragment>', `
        int vKind = int(vPart + 0.5); vec3 N = normalize(vN); leafN = N; leafThrough = vec3(0.0); float facing = dot(N, normalize(cameraPosition - vPos)), spot = 0.0, front = facing < 0.0 ? -1.0 : 1.0, open = front > 0.0 ? vOpen.x : vOpen.y;
        if (vKind == 12) { // grass and ferns: real blades, without a picture
          if (distance(cameraPosition, vPos) < 0.8) discard;
          diffuseColor.rgb = vLeaf.x < 0.0 ? mix(vec3(0.030, 0.066, 0.011), vec3(0.060, 0.115, 0.020), vLeaf.y) : mix(mix(vec3(0.030, 0.050, 0.010), vec3(0.088, 0.122, 0.026), vLeaf.y), vec3(0.200, 0.150, 0.062), clamp(vLeaf.x, 0.0, 1.0) * (0.35 + 0.65 * vLeaf.y));
          leafN = normalize(N * front + vec3(0.0, 0.55, 0.0)); leafThrough = diffuseColor.rgb * vec3(1.5, 1.4, 0.9) * 0.36; shine = 0.35;
        } else if (vKind >= 7) {
          vec4 t = texture2D(tLeaf, vLeaf); diffuseColor.a = leafCover(t.a, vLeaf * uSheet, false); diffuseColor.a *= smoothstep(0.5, 1.4, distance(cameraPosition, vPos)) * smoothstep(0.05, 0.30, abs(facing)); if (diffuseColor.a < 0.08) discard; // right at the camera leaves dissolve, and so do bunches seen from the edge: they would be thin lines
          vec2 q = texture2D(tFacing, vLeaf).rg * 2.0 - 1.0; leafN = normalize(vT * q.x + vB * q.y + N * sqrt(max(1.0 - dot(q, q), 0.05))) * front;
          diffuseColor.rgb *= t.rgb * t.rgb * uColour; leafThrough = min(diffuseColor.rgb * vec3(2.1, 1.95, 1.3), 0.6) * 0.36; diffuseColor.rgb *= 0.66;
        } else { // the dark inside of the plant, seen between the bunches: painted with leaves as well
          if (distance(cameraPosition, vPos) < 1.4) discard;
          vec3 w = N * N; float a = texture2D(tFlecks, vPos.zy * 1.9).r * w.x + texture2D(tFlecks, vPos.xz * 1.9).r * w.y + texture2D(tFlecks, vPos.xy * 1.9).r * w.z, b = texture2D(tFlecks, vPos.xy * 0.7 + vPos.z * 0.9).r;
          near = 1.0 - smoothstep(5.0, 13.0, distance(cameraPosition, vPos)); // close by the leaves of that painting are smaller and have edges
          if (near > 0.0) { float fine = texture2D(tFlecks, vPos.zy * 7.3 + 0.3).r * w.x + texture2D(tFlecks, vPos.xz * 7.3 + 0.3).r * w.y + texture2D(tFlecks, vPos.xy * 7.3 + 0.3).r * w.z; a = mix(a, smoothstep(0.25, 0.75, fine) * (0.35 + 0.65 * a), near); b = mix(b, fine, near); spot = fine; }
          diffuseColor.rgb = mix(vec3(0.010, 0.017, 0.005), vec3(0.052, 0.088, 0.020), a * a); leafN = normalize(N + (vec3(a, b, 1.0 - a) - 0.5) * 1.6); open = 0.10 + 0.32 * a; spot = mix(b, spot, near); shine = 0.1;
        }
        vec3 fx = normalize(vec3(uSunWay.z, 0.0, -uSunWay.x)), fy = cross(uSunWay, fx); vec2 fq = vec2(dot(vPos, fx), dot(vPos, fy)) * mix(0.9, 3.7, near); float soft = clamp(length(fwidth(fq)) * 14.0, 0.12, 1.0), share = clamp(open * 1.9, 0.0, 1.0);
        leafSun = mix(clamp((share - texture2D(tFlecks, fq).r) / soft + 0.5, 0.0, 1.0), share, smoothstep(0.55, 1.0, soft));
        if (vKind < 7) leafSun = clamp((share - spot) * 3.0 + 0.5, 0.0, 1.0); // on the inside, flecks drawn out along the sun's rays would be long streaks`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= shine; material.specularF90 *= shine;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(leafN, 0.0)).xyz);')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        float wildSun(vec3 p, vec3 toSun);
        void RE_Direct_Leaf(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight r) {
          IncidentLight l = light; l.color *= leafSun * wildSun(vPos, uSunWay); RE_Direct_Physical(l, p, n, v, cn, material, r);
          r.directDiffuse += max(-dot(n, l.direction), 0.0) * l.color * RECIPROCAL_PI * leafThrough;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Leaf
        #define LIGHT_THROUGH`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${WILD_SUN_GLSL}`)
      .replace('#include <lights_fragment_maps>', `
        vec3 skyFront = around(normalize(leafN + N * front * 0.6)), skyBack = around(-normalize(leafN + N * front * 0.6)); float shut = clamp(open * 2.4, 0.0, 1.0);
        irradiance += skyFront * shut * ${(Math.PI * K).toFixed(6)}; reflectedLight.indirectDiffuse += leafThrough * skyBack * shut * ${K.toFixed(6)};
        radiance += skyFront * shut * 0.5 * ${K.toFixed(6)};`);
  };
  m.customProgramCacheKey = () => 'garden-leaves-7';
  return m;
}

/** Boulders: colour per point, stone picture from three sides, the light around them. */
function rockMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ name: 'Garden_Rocks', roughness: 0.86, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPaint; attribute float aRow; varying vec4 vPaint; varying vec3 vP, vNo, vPos; varying mat3 vTurn; varying float vRow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint; vP = position; vNo = normal; vTurn = mat3(modelMatrix) * mat3(instanceMatrix); vRow = aRow; vPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tRock, tRockNormal; uniform vec3 uSunWay; varying vec4 vPaint; varying vec3 vP, vNo, vPos; varying mat3 vTurn; vec3 rockN;
        ${AROUND_GLSL}`)
      .replace('#include <color_fragment>', `
        vec3 no = normalize(vNo), w = pow(abs(no), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vP * 0.62; vec2 qx = vec2(q.z, -q.y), qy = vec2(q.x, -q.z), qz = vec2(q.x, -q.y); // the picture is 1.6 m wide
        vec3 grain = texture2D(tRock, qx).rgb * w.x + texture2D(tRock, qy).rgb * w.y + texture2D(tRock, qz).rgb * w.z; grain = grain * grain * 4.0;
        vec3 base = vPaint.rgb * vPaint.rgb * 0.6; float moss = smoothstep(0.02, 0.05, base.g - base.r * 0.92); // mossy spots hide the stone's grain
        diffuseColor.rgb = base * mix(mix(vec3(dot(grain, vec3(0.333))), grain, 0.5), vec3(1.0), moss * 0.55);
        vec3 a = texture2D(tRockNormal, qx).xyz * 2.0 - 1.0, b = texture2D(tRockNormal, qy).xyz * 2.0 - 1.0, c = texture2D(tRockNormal, qz).xyz * 2.0 - 1.0;
        rockN = normalize(vTurn * normalize(no + (vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z) * mix(1.0, 0.5, moss)));`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(rockN, 0.0)).xyz);')
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${WILD_SUN_GLSL}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= wildSun(vPos, uSunWay);'))
      .replace('#include <lights_fragment_maps>', `irradiance += around(rockN) * min(vPaint.a * 1.5, 1.0) * ${(Math.PI * K).toFixed(6)};`);
  };
  m.customProgramCacheKey = () => 'garden-rocks-2';
  return m;
}

/** The builder's plants stand with z up; three.js has y up. */
function stand(g) {
  const p = g.attributes.position, f = g.attributes.aFace, s = g.attributes.aSide, n = new Int8Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i), p.getZ(i), -p.getY(i));
    for (const a of [f, s]) { const y = a.array[i * 4 + 1]; a.array[i * 4 + 1] = a.array[i * 4 + 2]; a.array[i * 4 + 2] = -y; }
    n.set([f.array[i * 4], f.array[i * 4 + 1], f.array[i * 4 + 2]], i * 4);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); g.deleteAttribute('aTint');
  return g;
}

/** Collects the points of grass and ferns. They have no picture: uv = how dry a blade is (below 0: a fern) and how far up on it the point lies. */
function sprout() {
  const P = [], F = [], S = [], U = [], L = [], I = [], b = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => Math.round(q / l * 127)); };
  return {
    /** One point: place, the way its upper side looks, the way across, uv, and how much of the sky it sees. */
    point(at, n, t, dry, up, open) { const l = Math.round(Math.sqrt(open) * 255); P.push(...at); F.push(...b(n), 12); S.push(...b(t), 127); U.push(dry, up); L.push(255, l, l, 0); return P.length / 3 - 1; },
    face: (...i) => I.push(...i),
    build() {
      const g = new THREE.BufferGeometry(); g.setIndex(I); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setAttribute('aFace', new THREE.BufferAttribute(new Int8Array(F), 4, true)); g.setAttribute('aSide', new THREE.BufferAttribute(new Int8Array(S), 4, true)); g.setAttribute('aLight', new THREE.BufferAttribute(new Uint8Array(L), 4, true));
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(P.length / 3 * 4).map((_, i) => (i % 4 === 1 ? 127 : 0)), 4, true));
      return g;
    },
  };
}
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A bunch of grass: every blade is a pointed strip that bends outwards. `steps` = pieces of a blade, `dry` = share of straw-coloured ones. */
function grass(seed, { blades, tall, wide, spread, lean, steps, dry }) {
  const rnd = dice(seed), g = sprout();
  for (let k = 0; k < blades; k++) {
    const at = k * 2.39996 + rnd() * 0.9, r = spread * Math.sqrt((k + rnd()) / blades), a = at + (rnd() - 0.5) * 1.7, out = [Math.cos(a), Math.sin(a)], h = tall * (0.5 + 0.5 * rnd()), bend = lean * (0.3 + 0.7 * rnd()) * (0.55 + 0.45 * r / spread), w = wide * (0.7 + 0.6 * rnd()), old = rnd() < dry ? 0.5 + 0.5 * rnd() : 0.22 * rnd();
    let before = null;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = h * bend * t ** 1.8, y = h * (t - 0.38 * bend * t * t) - 0.02, n = [-(1 - 0.76 * bend * t) * out[0], 1.8 * bend * t ** 0.8 + 0.1, -(1 - 0.76 * bend * t) * out[1]], across = [-out[1], 0, out[0]], half = w * 0.5 * (s ? 1 - 0.75 * t ** 2.2 : 0.75), open = 0.20 + 0.42 * t;
      const put = (q) => g.point([Math.cos(at) * r + out[0] * x + across[0] * q, y, Math.sin(at) * r + out[1] * x + across[2] * q], n, across, old, t, open), now = s < steps ? [put(-half), put(half)] : [put(0)];
      if (before) { g.face(before[0], before[1], now[0]); if (now[1] !== undefined) g.face(before[1], now[1], now[0]); } before = now;
    }
  }
  return g.build();
}

/** A fern: fronds that rise and droop, each with `pairs` of leaflets; without pairs a frond is one narrow leaf, for far away. */
function fern(seed, { fronds, long, pairs }) {
  const rnd = dice(seed), g = sprout();
  for (let k = 0; k < fronds; k++) {
    const a = k * 2.39996 + rnd() * 0.5, out = [Math.cos(a), Math.sin(a)], side = [-out[1], 0, out[0]], L = long * (0.7 + 0.3 * rnd()), rise = 0.75 + 0.55 * rnd(), droop = rise + 0.25 + 0.35 * rnd(), line = []; let x = 0.02, y = 0;
    for (let i = 0; i <= 24; i++) { const f = rise - droop * i / 24; line.push([x, y, f]); x += Math.cos(f) * L / 24; y += Math.sin(f) * L / 24; }
    const on = (t) => { const i = Math.min(23, Math.floor(t * 24)), q = t * 24 - i; return line[i].map((v, c) => v + (line[i + 1][c] - v) * q); }, width = (t) => L * 0.27 * Math.sin(Math.PI * Math.min(1, 0.16 + 0.86 * t)) ** 0.75;
    const put = (t, over, forward, drop, open) => { const [u, v, f] = on(t), q = u + Math.cos(f) * forward, h = v + Math.sin(f) * forward - drop; return g.point([out[0] * q + side[0] * over, h, out[1] * q + side[2] * over], [-Math.sin(f) * out[0] + side[0] * Math.sign(over) * 0.35, Math.cos(f), -Math.sin(f) * out[1] + side[2] * Math.sign(over) * 0.35], side, -1, t, open); };
    if (!pairs) { let before = null; for (let i = 0; i <= 4; i++) { const t = 0.08 + 0.92 * i / 4, w = width(t) * 0.72, now = i < 4 ? [put(t, -w, 0, w * 0.2, 0.6), put(t, w, 0, w * 0.2, 0.6)] : [put(1, 0, 0, 0, 0.6)]; if (before) { g.face(before[0], before[1], now[0]); if (now[1] !== undefined) g.face(before[1], now[1], now[0]); } before = now; } continue; }
    const stalk = [0, 0.5, 1].map((t) => { const w = 0.006 * (1.2 - t); return [put(t, -w, 0, 0, 0.3 + 0.3 * t), put(t, w, 0, 0, 0.3 + 0.3 * t)]; }); for (let i = 0; i < 2; i++) g.face(stalk[i][0], stalk[i][1], stalk[i + 1][0], stalk[i][1], stalk[i + 1][1], stalk[i + 1][0]);
    for (let i = 0; i < pairs; i++) for (const d of [-1, 1]) {
      const t = 0.10 + 0.89 * (i + 0.5) / pairs, l = width(t) * (0.92 + 0.16 * rnd()), w = Math.min(L * 0.5 / pairs, l * 0.22), sweep = l * 0.34, open = 0.38 + 0.26 * t;
      const foot = put(t, d * 0.003, 0, 0, open), fore = put(t, d * l * 0.42, sweep * 0.42 + w, l * 0.05, open), rear = put(t, d * l * 0.42, sweep * 0.42 - w, l * 0.05, open), tip = put(t, d * l, sweep, l * 0.22, open); g.face(foot, rear, fore, rear, tip, fore);
    }
  }
  return g.build();
}

/** What grows wild, each kind with a simpler form for further away. */
const WILD = [
  [grass(11, { blades: 26, tall: 0.62, wide: 0.011, spread: 0.13, lean: 0.95, steps: 4, dry: 0.28 }), grass(11, { blades: 13, tall: 0.62, wide: 0.024, spread: 0.13, lean: 0.95, steps: 2, dry: 0.28 })],
  [grass(23, { blades: 30, tall: 0.40, wide: 0.009, spread: 0.17, lean: 0.80, steps: 3, dry: 0.16 }), grass(23, { blades: 14, tall: 0.40, wide: 0.021, spread: 0.17, lean: 0.80, steps: 2, dry: 0.16 })],
  [grass(37, { blades: 24, tall: 0.27, wide: 0.010, spread: 0.11, lean: 1.05, steps: 3, dry: 0.34 }), grass(37, { blades: 12, tall: 0.27, wide: 0.021, spread: 0.11, lean: 1.05, steps: 2, dry: 0.34 })],
  [fern(41, { fronds: 9, long: 0.72, pairs: 13 }), fern(41, { fronds: 9, long: 0.72, pairs: 0 })],
  [fern(59, { fronds: 8, long: 0.52, pairs: 11 }), fern(59, { fronds: 8, long: 0.52, pairs: 0 })],
];

/** Boulder geometry of one level of detail. */
function boulder(meta, buffer, level) {
  const g = new THREE.BufferGeometry(), n = level.n, p = new Int16Array(buffer, level.pos, n * 3), d = new Int8Array(buffer, level.dir, n * 4), P = new Float32Array(n * 3), N = new Int8Array(n * 4), u = meta.unit;
  for (let i = 0; i < n; i++) { P.set([p[i * 3] / u, p[i * 3 + 2] / u, -p[i * 3 + 1] / u], i * 3); N.set([d[i * 4], d[i * 4 + 2], -d[i * 4 + 1]], i * 4); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('aPaint', new THREE.BufferAttribute(new Uint8Array(buffer, level.colour, n * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, level.index[0], level.index[1]), 1));
  return g;
}

/** Picks spots for wild grass and ferns from the map of ground kinds: under the trees and along the edge of the lawn. */
async function scatter({ heightAt, siteAt, count }) {
  const { kinds, width: W, height: H } = await groundKinds(), [x0, y0, x1, y1] = CONFIG.ground.site, kind = (x, z) => { const i = Math.floor((x - x0) / (x1 - x0) * W), j = Math.floor((z + y1) / (y1 - y0) * H); return i < 0 || j < 0 || i >= W || j >= H ? 0 : kinds[j * W + i]; };
  // every try has random numbers of its own: where the ground is changed in one place, the grass everywhere else stays as it is
  let seed = 0; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, spots = [];
  for (let tries = 0; tries < count * 14 && spots.length < count; tries++) {
    seed = Math.imul(tries + 1, 0x9e3779b1);
    const x = x0 + rnd() * (x1 - x0), z = -y1 + rnd() * (y1 - y0), k = kind(x, z); if (k !== 80 && k !== 40) continue;
    let edge = 0; for (let a = 0; a < 6; a++) { const q = kind(x + Math.cos(a * 1.05) * 1.6, z + Math.sin(a * 1.05) * 1.6); if (q !== k) edge++; }
    const site = siteAt(x, z), chance = k === 80 ? 0.55 + edge * 0.1 : edge ? 0.16 : 0; if (rnd() > chance) continue;
    if ([0, 160, 200, 240].includes(kind(x + 0.4, z)) || [0, 160, 200, 240].includes(kind(x - 0.4, z))) continue;
    spots.push({ x, z, y: heightAt(x, z) - 0.03, fern: k === 80 && rnd() < 0.24 * site.cover, wild: k === 40 ? 1 : Math.floor(rnd() * 3), s: (0.75 + rnd() * 0.75) * (k === 40 ? 0.42 : 1), yaw: rnd() * 6.283, cover: site.cover });
  }
  return spots;
}

export async function createGarden({ renderer, forest, heightAt, sunDir }) {
  const [places, placeData, low, lowData, sheetImage, rocks, rockData] = await Promise.all([json(`${DIR}places.json`), bytes(`${DIR}places.bin`), json(`${PLANT_PATH}low.json`), bytes(`${PLANT_PATH}low.bin`), bitmap(`${PLANT_PATH}low.webp`), json(`${DIR}rocks.json`), bytes(`${DIR}rocks.bin`)]);
  const { colour, facing } = createSheet(renderer, sheetImage, low.size), wind = { value: new THREE.Vector2(0, reducedMotion ? 0 : 1) };

  // ---- where everything stands, and the light around it ----
  const view = new DataView(placeData), items = [], rows = [], axes = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1), back = axes.clone().transpose();
  for (let i = 0; i < places.count; i++) {
    const at = i * 68, m = Array.from({ length: 12 }, (_, k) => view.getFloat32(at + k * 4, true));
    items.push({ type: places.types[view.getUint8(at + 66)], matrix: axes.clone().multiply(new THREE.Matrix4().set(...m, 0, 0, 0, 1)).multiply(back), at: new THREE.Vector3(m[3], m[11], -m[7]), size: Math.hypot(m[0], m[4], m[8]), row: rows.length });
    rows.push(Array.from({ length: 18 }, (_, k) => (view.getUint8(at + 48 + k) / 255) ** 2 * places.light));
  }
  // Pieces of a hedge are rounded at their ends: where another one follows they reach well into it, so the hedge has no gaps
  const hedges = items.filter((i) => i.type.startsWith('hedge')), along = new THREE.Vector3(), REACH = 0.13;
  for (const h of hedges) h.ends = [-1, 1].map((side) => { along.setFromMatrixColumn(h.matrix, 0).normalize(); return hedges.some((o) => { const dx = o.at.x - h.at.x, dz = o.at.z - h.at.z, far = (dx * along.x + dz * along.z) * side; return far > 0.2 && far < 2.9 && Math.abs(dz * along.x - dx * along.z) < 1.1; }) ? 1 : 0; });
  for (const { matrix, ends: [a, b] } of hedges) matrix.multiply(new THREE.Matrix4().makeScale(1 + REACH * (a + b), 1, 1).setPosition(REACH * 1.2 * (b - a), 0, 0));
  const open = Array.from({ length: 18 }, (_, k) => { const v = rows.map((r) => r[k]).sort((a, b) => a - b); return v[Math.floor(v.length * 0.8)]; }); // light around a plant in the open
  const siteAt = forest.siteAt, spots = QUALITY.tufts ? await scatter({ heightAt, siteAt, count: QUALITY.tufts }) : [];
  for (const s of spots) { s.row = rows.length; const k = 1 - s.cover * 0.82; rows.push(open.map((v) => v * k)); }

  for (const i of items) i.row = stored(i.row, siteAt(i.at.x, i.at.z).cover); for (const s of spots) s.row = stored(s.row, s.cover);

  const around = { value: lightTexture(rows) }, flecks = { value: createFlecks() }, repeat = (f) => texture(`${DIR}surface/${f}.webp`, { repeat: true, anisotropy: 4 });
  const leaves = leafMaterial({ tAround: around, tLeaf: { value: colour }, tFacing: { value: facing }, tFlecks: flecks, uSheet: { value: new THREE.Vector2(...low.size) }, uColour: { value: low.colour }, uSunWay: { value: sunDir }, uWind: wind });
  const stone = rockMaterial({ tAround: around, tFlecks: flecks, uSunWay: { value: sunDir }, tRock: { value: repeat('rock') }, tRockNormal: { value: repeat('rock-normal') } });

  const group = new THREE.Group(); group.name = 'Garden';
  const sets = new Map();
  const add = (g, material, n, name) => {
    g.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); const m = new THREE.InstancedMesh(g, material, n);
    m.name = name; m.frustumCulled = false; m.count = 0; m.receiveShadow = true; m.castShadow = false; m.userData.garden = true; if (material === leaves) m.layers.set(2); group.add(m); return m;
  };
  for (const name of places.types) {
    const n = items.filter((q) => q.type === name).length; if (!n) continue;
    if (name.startsWith('rock')) { const r = rocks.rocks[+name.slice(4)]; sets.set(name, r.levels.map((l, k) => { const m = add(boulder(rocks, rockData, l), stone, n, `Rock_${name}_${k}`); m.castShadow = false; return m; })); continue; }
    sets.set(name, (isWeak() ? [[0.8, false], [0.4, false], [0.2, false]] : [[1, true], [0.8, false], [0.4, false]]).map(([share, both], k) => { const b = createBuilder(low, lowData); b.cards(low.types[name], share, { both }); b.solid(low.types[name], false); return add(stand(b.build()), leaves, n, `Garden_${name}_${k}`); }));
  }
  const wild = WILD.map((forms, i) => forms.map((g, k) => add(g.clone(), leaves, spots.length || 1, `Garden_wild_${i}_${k}`))), spin = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const s of spots) s.matrix = new THREE.Matrix4().compose(v.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), sc.setScalar(s.s));

  /** How much room every plant and boulder takes: middle, half its width and depth, height above the sea. For the camera (obstacles.js). */
  const box = new THREE.Box3(), bulk = items.map((i) => {
    const g = sets.get(i.type).at(-1).geometry; if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox).applyMatrix4(i.matrix);
    return { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, a: (box.max.x - box.min.x) / 2, b: (box.max.z - box.min.z) / 2, top: box.max.y };
  });

  const last = new THREE.Vector3(Infinity, 0, 0); let seen = 1;
  function put(m, matrix, row) { const i = m.count++; m.setMatrixAt(i, matrix); m.geometry.attributes.aRow.array[i] = row; }
  function flush(m) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.aRow.needsUpdate = true; }
  /** `share` of the usual distances: less on slow devices. */
  function update(time, camera, share = 1) {
    wind.value.x = time;
    if (camera.position.distanceToSquared(last) < 1.5 && share === seen) return; last.copy(camera.position); seen = share; const reach = FAR[1] * 0.9 * share;
    for (const s of sets.values()) for (const m of s) m.count = 0;
    for (const i of items) { const d = i.at.distanceTo(last) / share, s = sets.get(i.type), far = i.type.startsWith('rock') ? 0.75 * Math.max(0.6, i.size) : 1; put(s[d < FAR[0] * far ? 0 : d < FAR[1] * far ? 1 : 2], i.matrix, i.row); }
    for (const s of sets.values()) s.forEach(flush);
    for (const forms of wild) for (const m of forms) m.count = 0;
    for (const s of spots) { const d = (s.x - last.x) ** 2 + (s.y - last.y) ** 2 + (s.z - last.z) ** 2; if (d < reach * reach) put(wild[s.fern ? 3 + (s.wild & 1) : s.wild][d < (FAR[0] * 0.6 * share) ** 2 ? 0 : 1], s.matrix, s.row); }
    for (const forms of wild) forms.forEach(flush);
  }
  return { group, update, items, around, bulk };
}
