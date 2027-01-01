import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';
import { FINE_LIGHT_GLSL, LIGHT_GLSL, NOISE_GLSL } from './ground.js';

/**
 * What the buildings and everything else that stands still are made of. CONFIG.surfaces names a recipe per material (or per mesh):
 *  - plaster   : trowelled wall paint, faded and rain-streaked, grubby at the foot; `algae` for the old boundary wall
 *  - roof      : overlapping clay tiles in real relief, each fired a little differently, with lichen and shaded gaps
 *  - ridge     : the half-round tiles along ridges and hips
 *  - stone     : cut blocks with joints, from a photographed rock or sandstone
 *  - wood      : grain along every member, worn patches
 *  - glass     : a window with a room behind it (curtains, some lit), mirroring the sky
 *  - paint, metal, furniture, barrier : playground, gates, lamps, benches, the lift barrier at the gate
 * Light: the sun comes from the shadow map; light from the sky and light thrown back by the surroundings were computed
 * offline and are stored in the model itself (vertex attribute `_light`: colour = square root of the light, alpha = a
 * random number per window). Meshes without it are lit by the sky as a whole. Level surfaces one can walk or sit on
 * (CONFIG.ground.tops) take all their light, sun included, from the ground picture (ground.js).
 * Patterns that repeat come from five small pictures; larger-scale weathering is worked out from the position.
 */
/** Brightest baked light that can be stored (irradiance / pi, in the offline renderer's units). */
export const LIGHT_MAX = 3;

/** GLSL that sets `c` (surface colour), `rough`, `metal`, `bump` (metres), `occ` (own shading) and `glow` per recipe. */
const RECIPE = {
  plaster: /* glsl */`
    float big = nA(q, 0.35), mid = nB(q, 4.2), fine = nC(q, 38.0), streak = nA(q * vec2(3.2, 0.16), 1.0);
    float side = 1.0 - abs(gn.y), stv = smoothstep(0.54, 0.84, streak) * smoothstep(0.42, 0.66, nA(q + 4.0, 0.23)) * side; // rain streaks, only here and there
    float low = 1.0 - smoothstep(0.0, 1.1, p.y - uFoot + (mid - 0.5) * 0.9);
    c = uColor * mix(0.93, 1.06, clamp((big - 0.3) * 2.5, 0.0, 1.0));
    c = mix(c, vec3(0.30, 0.26, 0.19), stv * 0.26 * uDirt);
    c = mix(c, vec3(0.28, 0.19, 0.12), low * 0.30 * uDirt);
    c = mix(c, vec3(0.42, 0.36, 0.27), smoothstep(0.45, 0.95, mid) * 0.16 * uDirt);
    #ifdef ALGAE
      float damp = nB(q, 0.9) * 0.5 + nA(q * vec2(1.0, 0.45) + 7.0, 1.6) * 0.5; // monsoon stains: soft-edged, denser towards the top and the foot
      c = mix(c, vec3(0.075, 0.073, 0.050), smoothstep(0.36, 0.80, damp * 0.8 + streak * 0.16 + fine * 0.08) * uAlgae);
      c = mix(c, vec3(0.15, 0.155, 0.080), smoothstep(0.30, 0.95, mid) * uAlgae * 0.40);
    #endif
    rough = mix(0.72, 0.9, mid); bump = (fine * 0.35 + mid * 0.65) * 0.004;`,
  roof: /* glsl */`
    // directions on the slope: across, and up it
    float pitch = length(gn.xz);
    if (pitch > 0.1 && gn.y > 0.25) {
      vec3 across = vec3(gn.z, 0.0, -gn.x) / pitch, up = cross(gn, across);
      vec2 s = vec2(dot(p, across), dot(p, up)), t = s / vec2(0.2365, 0.315), id = floor(t), tuv = t / vec2(8.0, 6.0);
      vec3 k = texture2D(tRoof, tuv).rgb; float r = hash2(id + 17.0);
      float px = max(fwidth(t.x), fwidth(t.y)), show = 1.0 - smoothstep(0.35, 1.1, px); // far away, single tiles fade into their average
      c = r < 0.22 ? mix(vec3(0.235, 0.060, 0.026), vec3(0.34, 0.088, 0.034), r / 0.22) : r < 0.5 ? mix(vec3(0.34, 0.088, 0.034), vec3(0.415, 0.115, 0.042), (r - 0.22) / 0.28)
        : r < 0.78 ? mix(vec3(0.415, 0.115, 0.042), vec3(0.36, 0.105, 0.045), (r - 0.5) / 0.28) : r < 0.93 ? mix(vec3(0.36, 0.105, 0.045), vec3(0.27, 0.085, 0.044), (r - 0.78) / 0.15)
        : mix(vec3(0.27, 0.085, 0.044), vec3(0.48, 0.175, 0.075), (r - 0.93) / 0.07);
      c = mix(vec3(0.352, 0.099, 0.040), c, show);
      c = mix(c, vec3(0.135, 0.045, 0.026), clamp((nB(s, 3.1) - 0.35) * 2.86, 0.0, 1.0) * 0.42);
      c = mix(c, vec3(0.080, 0.062, 0.038), smoothstep(0.35, 0.85, nA(s, 1.15)) * 0.42); c *= 0.90 + 0.20 * nC(s, 9.0); // damp patches, fired clay
      occ = mix(0.90, k.b, show); c *= mix(0.55, 1.0, smoothstep(0.25, 0.95, occ));
      vec2 tilt = (k.rg * 2.0 - 1.0) * show; bn = normalize(across * tilt.x + up * tilt.y + gn * sqrt(max(1.0 - dot(tilt, tilt), 0.05)));
      // the tiles shade each other when the sun is low over the slope
      vec3 toSun = vec3(dot(uSun, across), dot(uSun, up), dot(uSun, gn));
      if (toSun.z > 0.02 && show > 0.02) {
        float h0 = texture2D(tRoofHeight, tuv).r * 0.08, open = 1.0; vec2 dir = toSun.xy / toSun.z / vec2(0.2365 * 8.0, 0.315 * 6.0);
        for (int i = 1; i <= 4; i++) { float rise = 0.0045 * float(i) + 0.001; open = min(open, 1.0 - smoothstep(0.0, 0.003, texture2D(tRoofHeight, tuv + dir * rise).r * 0.08 - h0 - rise)); }
        sunlit = mix(1.0, open, show * 0.85);
      }
    } else c = vec3(0.30, 0.085, 0.036);
    rough = 0.80; spec = 0.35;`,
  ridge: /* glsl */`
    float n = nB(q, 3.1); c = mix(vec3(0.36, 0.105, 0.045), vec3(0.25, 0.072, 0.034), hash2(floor(q * 2.6))) * mix(1.2, 0.7, n);
    c = mix(c, vec3(0.080, 0.062, 0.038), smoothstep(0.35, 0.85, nA(q, 1.15)) * 0.42); rough = 0.80; spec = 0.35; bump = nC(q, 38.0) * 0.002;`,
  stone: /* glsl */`
    vec2 u = q + (vec2(nA(q, 3.0), nB(q + 5.0, 3.0)) - 0.5) * 0.045, cell = u / uBrick.xy; cell.x += 0.5 * mod(floor(cell.y), 2.0);
    vec2 f = fract(cell) * uBrick.xy; float d = min(min(f.x, uBrick.x - f.x), min(f.y, uBrick.y - f.y)), w = max(fwidth(q.x) + fwidth(q.y), 0.001);
    float joint = (1.0 - smoothstep(uBrick.z - w * 0.5, uBrick.z * 1.25 + w * 0.5, d)) * min(1.0, uBrick.z * 2.5 / w), r = hash2(floor(cell) + 3.0);
    vec3 t = pow(texture2D(tStone, q * 0.55).rgb, vec3(2.2)); float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
    t = mix(vec3(max(t.r, max(t.g, t.b))), t, uStone.x) * uStone.y;
    c = t * uColor * mix(0.70, 1.35, r); c = mix(c, uJoint, joint);
    c = mix(c, vec3(0.055, 0.06, 0.03), smoothstep(0.35, 0.95, nA(q + 9.0, 1.4)) * 0.45);
    rough = uStone.z; bump = l * 0.010; occ = 1.0 - joint * 0.35;
    // the edges of the blocks slope into the joints; worked out here, because from the difference between neighbouring pixels such a narrow edge looks like stairs
    float inner = uBrick.z - w * 0.5, wide = max(0.008, w * 2.5), k = clamp((d - inner) / wide, 0.0, 1.0); vec2 toEdge = vec2(min(f.x, uBrick.x - f.x), min(f.y, uBrick.y - f.y));
    slope = (toEdge.x < toEdge.y ? vec2(f.x < uBrick.x * 0.5 ? 1.0 : -1.0, 0.0) : vec2(0.0, f.y < uBrick.y * 0.5 ? 1.0 : -1.0)) * 0.036 * k * (1.0 - k) / wide * min(1.0, uBrick.z * 2.5 / w);`,
  wood: /* glsl */`
    vec3 t = pow(texture2D(tWood, q * 0.9).rgb, vec3(2.2)); float board = nA(vec2(q.x * 0.10, q.y) + 0.37, 1.1), worn = smoothstep(0.35, 0.95, nB(vec2(q.x * 0.05, q.y) + 0.61, 2.2)) * uDirt; // both change slowly along the grain
    c = mix(t * uColor * uStone.y * (0.72 + 0.56 * board), vec3(0.150, 0.100, 0.065), worn * 0.45); rough = uStone.z + 0.10 + worn * 0.15; spec = 0.45; bump = dot(t, vec3(1.0)) * 0.006;`, // old paint: a dull shine
  glass: /* glsl */`
    // a shallow room behind the pane: q runs 0-1 across it, vLight.a is a random number per window
    vec3 view = normalize(cameraPosition - p), par = view - gn * dot(view, gn); float hx = par.x - par.z, r = vLight.a, lit = smoothstep(0.30, 0.36, r);
    float x = q.x - hx * 0.18, z = q.y - par.y * 0.25, op = 0.20 + fract(r * 17.3) * 0.26;
    float cur = max(1.0 - smoothstep(op - 0.012, op, q.x), smoothstep(1.0 - op, 1.012 - op, q.x));
    vec3 cloth = mix(vec3(0.66, 0.56, 0.40), vec3(0.58, 0.40, 0.26), fract(r * 7.7)) * (0.62 + 0.30 * sin(q.x * 95.0));
    vec3 room = mix(vec3(0.055, 0.034, 0.018), vec3(0.21, 0.15, 0.095), smoothstep(0.0, 0.55, z));
    float lamp = 1.0 - smoothstep(0.02, 0.30, length(vec2(x - 0.52, (z - 0.80) * 1.5))), px = 0.34 + fract(r * 31.7) * 0.12;
    room = mix(room, vec3(0.028, 0.017, 0.010), (1.0 - smoothstep(0.235, 0.250, z)) * 0.88);
    room = mix(room, vec3(0.040, 0.022, 0.012), BOX(x, px, px + 0.20) * BOX(z, 0.47, 0.71) * 0.85);
    room = mix(room, vec3(0.150, 0.120, 0.080), BOX(x, px + 0.022, px + 0.178) * BOX(z, 0.50, 0.68) * 0.9);
    glow = (mix(room, cloth * 0.42, cur) * vec3(1.0, 0.66, 0.34) * 3.4 + vec3(1.0, 0.72, 0.40) * pow(lamp, 2.2) * (1.0 - cur) * 7.0) * lit * UNIT;
    c = mix(room * 0.25, cloth * 0.8, cur); rough = 0.04;`,
  paint: /* glsl */`
    float n = nB(q, 7.0), wear = smoothstep(0.50, 0.95, n) * uDirt;
    c = mix(uColor * mix(0.82, 1.1, clamp((n - 0.3) * 2.5, 0.0, 1.0)), vec3(0.16, 0.11, 0.08), wear * 0.35); rough = uStone.z + wear * 0.15;`,
  barrier: /* glsl */`
    // the arm of the lift barrier, red and white, on its post
    float h = p.y - uFoot, s = h / 0.9, w = fwidth(s) + 0.01, band = smoothstep(0.25 - w, 0.25 + w, abs(fract(s) - 0.5));
    c = h < 1.11 ? vec3(0.085, 0.088, 0.092) : mix(uColor, vec3(0.70, 0.68, 0.63), band); rough = uStone.z;`,
  metal: /* glsl */`c = uColor; metal = 1.0; rough = uStone.z + (nB(q, 9.0) - 0.5) * 0.08;`,
  furniture: /* glsl */`c = vColor.rgb * mix(0.7, 1.2, smoothstep(0.3, 0.7, nB(q, 18.0))); rough = 0.5;`,
};
const PICTURE = { roof: 'tRoof, tRoofHeight', stone: 'tStone', wood: 'tWood' }; // samplers besides the shared noise

export function createSurfaces(sunDir, ground) {
  const W = CONFIG.surfaces, textures = {}, wait = [];
  function picture(file) {
    if (!textures[file]) {
      textures[file] = texture(`${LIVE}surface/${file}.webp`, { repeat: true, anisotropy: 8 });
      wait.push(textures[file].ready.catch(() => {}));
    }
    return { value: textures[file] };
  }
  const made = new Map();
  const v3 = (a) => ({ value: new THREE.Vector3(...a) });

  function material(source, recipe, foot, baked, tops) {
    const key = `${source.uuid}|${recipe.kind}|${foot.toFixed(2)}|${baked}|${tops}`;
    if (made.has(key)) return made.get(key);
    const k = recipe.kind;
    const uniforms = {
      tNoise: picture('noise'), uSun: { value: sunDir }, uFoot: { value: recipe.foot === false ? -999 : foot }, uDirt: { value: recipe.dirt ?? 0 }, uAlgae: { value: recipe.algae ?? 0 },
      uColor: v3(recipe.color ?? [1, 1, 1]), uBrick: v3(recipe.block ?? [1, 1, 0]), uJoint: v3(recipe.joint ?? [0, 0, 0]),
      uStone: v3([recipe.saturation ?? 1, recipe.value ?? 1, recipe.roughness ?? 0.6]),
    };
    if (k === 'roof') { uniforms.tRoof = picture('roof'); uniforms.tRoofHeight = picture('roof-height'); }
    if (k === 'stone') uniforms.tStone = picture(recipe.photo ?? 'stone');
    if (k === 'wood') uniforms.tWood = picture('wood');
    if (tops) Object.assign(uniforms, ground.light(tops)); // 'stage' = the amphitheatre, where a finer picture of the light may follow
    const m = new THREE.MeshStandardMaterial({ name: source.name, color: 0xffffff, side: source.side, vertexColors: k === 'furniture' });
    m.shadowSide = THREE.DoubleSide; // faces nobody can see were left out of the model, so walls have no far side to cast from
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      const defines = `#define BAKED ${baked ? 1 : 0}${recipe.algae ? '\n#define ALGAE' : ''}
        #define UNIT ${CONFIG.unit.toFixed(6)}
        #define BOX(v, lo, hi) (smoothstep((lo) - 0.007, (lo) + 0.007, v) * (1.0 - smoothstep((hi) - 0.007, (hi) + 0.007, v)))`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${defines}
          #if BAKED
            attribute vec4 _light;
          #endif
          varying vec4 vLight; varying vec3 vPos; varying vec3 vNor; varying vec2 vTile;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vNor = normalize(mat3(modelMatrix) * normal); vTile = uv;
          #if BAKED
            vLight = vec4(_light.rgb * _light.rgb * ${LIGHT_MAX.toFixed(1)}, _light.a);
          #else
            vLight = vec4(1.0, 1.0, 1.0, 0.5);
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${defines}
          varying vec4 vLight; varying vec3 vPos; varying vec3 vNor; varying vec2 vTile;
          uniform vec3 uSun, uColor, uBrick, uJoint, uStone; uniform float uFoot, uDirt, uAlgae;
          ${PICTURE[k] ? `uniform sampler2D ${PICTURE[k]};` : ''}
          ${NOISE_GLSL}${tops === 'stage' ? FINE_LIGHT_GLSL : tops ? LIGHT_GLSL : ''}
          float level = 0.0; vec3 levelLight = vec3(0.0); // level surfaces: light from the ground picture
          float rough = 0.7, metal = 0.0, spec = 1.0, bump = 0.0, occ = 1.0, sunlit = 1.0; vec2 slope = vec2(0.0); vec3 glow = vec3(0.0), bn = vec3(0.0); // slope = rise of the surface along vTile`)
        .replace('#include <color_fragment>', `{
            vec3 p = vPos, gn = normalize(vNor) * (gl_FrontFacing ? 1.0 : -1.0), c = vec3(0.5); vec2 q = vTile;
            ${RECIPE[k]}
            ${tops ? 'level = smoothstep(0.80, 0.90, gn.y); if (level > 0.0) { levelLight = groundLight(p.xz); sunlit *= 1.0 - level; }' : ''}
            diffuseColor.rgb = c;
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
        .replace('#include <normal_fragment_maps>', `
          if (bn != vec3(0.0)) normal = normalize((viewMatrix * vec4(bn, 0.0)).xyz);
          else if (bump != 0.0) { // relief, from the height of the surface
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
            normal = normalize(abs(det) * normal - sign(det) * ((dFdx(bump) + dot(slope, dFdx(vTile))) * r1 + (dFdy(bump) + dot(slope, dFdy(vTile))) * r2) * (1.0 - smoothstep(0.007, 0.032, length(sx))) * (0.2 + 0.8 * smoothstep(0.04, 0.40, dot(normalize(vNor), uSun)))); // fades with distance and where the sun only grazes: there it turns into grain
          }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = emissive * (0.35 + diffuseColor.rgb) + glow;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= spec; material.specularF90 *= spec;') // fired clay hardly shines
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
          .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunlit;'))
        .replace('#include <lights_fragment_maps>', baked ? `
          float open = clamp(dot(vLight.rgb, vec3(0.3, 0.5, 0.2)) * 0.9, 0.0, 1.0) * occ; // how much of the sky this spot sees
          vec3 tilt = inverseTransformDirection(normal, viewMatrix) - normalize(vNor) * (gl_FrontFacing ? 1.0 : -1.0); // relief shows in the shade too: more light comes from above and from the sunny side
          irradiance += mix(max(vLight.rgb, 0.0), levelLight, level) * occ * ${(Math.PI * CONFIG.unit).toFixed(6)} * (1.0 + 0.55 * dot(tilt, vec3(uSun.x, 0.8, uSun.z)));
          radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * mix(open, 1.0, ${k === 'glass' ? '0.6' : '0.0'});`
          : '#include <lights_fragment_maps>');
    };
    m.customProgramCacheKey = () => `surface-12-${k}-${baked}-${tops}-${!!recipe.algae}`;
    made.set(key, m);
    return m;
  }

  /** Apply to every mesh under `root` whose material has a recipe in CONFIG.surfaces. */
  function apply(root) {
    const box = new THREE.Box3();
    root.traverse((o) => {
      const recipe = o.isMesh && (W[o.name] ?? W[o.material?.name]);
      if (!recipe) return;
      box.setFromObject(o);
      o.material = material(o.material, recipe, (recipe.kind === 'plaster' && recipe.foot !== false) || recipe.kind === 'barrier' ? box.min.y : 0, !!o.geometry.attributes._light, o.name.startsWith('Amphi_') ? 'stage' : CONFIG.ground.tops.some((n) => o.name.startsWith(n)) ? 'plain' : '');
      o.receiveShadow = true;
    });
  }
  return { apply, ready: () => Promise.all(wait) };
}
