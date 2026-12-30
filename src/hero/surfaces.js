import { CONFIG } from './config.js';

/**
 * Procedural surface detail for flat-coloured materials, chosen by material name in CONFIG.surfaces —
 * so nothing in the scene is a single flat colour:
 *  - terrain   : grass mottling and speckle, dry patches, bare red earth on steeper ground, rock on the steepest
 *  - asphalt   : aggregate speckle, darker repair patches, hairline cracks;  marking: worn, faded paint
 *  - brick / flagstone / tile : paver patterns with per-stone colour and joints (tile follows the object, e.g. the pool)
 *  - rubber    : granule speckle (play surface)
 *  - timber    : wood grain along the member, weathered grey patches (pergolas, frames, beams)
 *  - wall / stone : building weathering — fading, rain streaks and ground grime; mottling
 *  - roof      : overlapping clay tiles with real relief (they catch the sun and shade each other), each fired a little
 *                differently, with moss and rain-darkened patches
 *  - car       : splits the one car material into paint, glass, rubber and lamps by vertex colour (white = paint)
 *  - rock      : weathered stone — bedding, cracks, mineral speckle, lichen, moss on top, soil at the foot
 *  - cloth     : the people — soft creases and weave on clothes, a little warmth and sheen on skin
 *  - relief    : roof, asphalt, terrain, wall and stone also bend the surface normal, so the sun picks out their texture
 *  - every building also gets its own slight lighter / darker, warmer / cooler cast
 * All of it is computed in the fragment shader from world (or object) position: no textures or UVs, on every tier.
 * Fine detail fades out with distance, so the aerial view does not shimmer.
 * Textured artist materials should not be listed: their detail belongs in the textures.
 */
const KINDS = ['wall', 'roof', 'stone', 'terrain', 'asphalt', 'marking', 'brick', 'flagstone', 'tile', 'rubber', 'timber', 'car', 'rock', 'cloth'];

export function createSurfaces() {
  const W = CONFIG.surfaces;
  const kindOf = new Map();
  if (W?.amount > 0) KINDS.forEach((k) => { for (const name of W[k] ?? []) kindOf.set(name, k); });
  const patched = new Map(); // material.uuid -> patched clone

  function patch(material) {
    if (patched.has(material.uuid)) return patched.get(material.uuid);
    const kind = KINDS.indexOf(kindOf.get(material.name)), A = Number(W.amount).toFixed(3);
    const is = (k) => `KIND == ${KINDS.indexOf(k)}`;
    const mat = material.clone();
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n#define KIND ${kind}\nvarying vec3 vWxPos; varying vec3 vWxLocal; varying vec3 vWxNormal; varying float vWxBase; varying float vWxTint;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vWxLocal = transformed;
          #if defined(USE_INSTANCING) && ${is('rock')}
            vWxPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;   // every rock its own pattern
            vWxNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          #else
            vWxPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            vWxNormal = normalize(mat3(modelMatrix) * normal);
          #endif
          vWxBase = modelMatrix[3].y;                                              // the object's ground level
          vWxTint = fract(sin(dot(modelMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453); // one random value per object`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          #define KIND ${kind}
          varying vec3 vWxPos; varying vec3 vWxLocal; varying vec3 vWxNormal; varying float vWxBase; varying float vWxTint;
          float wxHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float wxNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x), mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          vec3 wxBump = vec3(0.0); // world-space tilt of the normal, set below and applied after the normal is known
          float wxGloss = -1.0, wxMetal = -1.0; // roughness / metalness overrides (cars)
          // slope of the noise field, for relief
          vec2 wxGrad(vec2 p) {
            float n = wxNoise(p);
            return vec2(wxNoise(p + vec2(0.12, 0.0)) - n, wxNoise(p + vec2(0.0, 0.12)) - n) / 0.12;
          }
          // 0–1 noise over all three directions (three projections averaged, contrast restored): no streaks or seams on any side
          float wx3(vec3 p) { return clamp((wxNoise(p.xy) + wxNoise(p.yz + 7.3) + wxNoise(p.zx + 3.1) - 1.5) * 0.6 + 0.5, 0.0, 1.0); }
          // Pavers: q = position in paver units (rows staggered by half). Returns a per-paver tint in x, the joint mask in y (0 on a joint).
          vec2 wxPavers(vec2 q, float joint) {
            q.x += 0.5 * mod(floor(q.y), 2.0);
            vec2 f = fract(q);
            float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
            return vec2(wxHash(floor(q)), smoothstep(joint * 0.5, joint, edge));
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec3 p = vWxPos;
            float h = p.y - vWxBase;                                   // metres above the object's ground level
            float px = length(fwidth(p));                              // metres covered by one pixel
            float near = 1.0 - smoothstep(0.08, 0.3, px);              // fine detail only when close enough to resolve it
            float mid = 1.0 - smoothstep(0.3, 1.1, px);
            float broad = wxNoise(p.xz * 0.2 + p.y * 0.13);
            float fine = wxNoise(p.xz * 5.0 + p.y * 4.0);
            vec3 c = diffuseColor.rgb;
            #if ${is('wall')}
              float streak = 0.5 * (wxNoise(vec2(p.x * 2.3, p.y * 0.22)) + wxNoise(vec2(p.z * 2.3 + 7.0, p.y * 0.22 + 3.0)));
              float splash = 1.0 - smoothstep(0.2, 1.3 + broad * 0.9, h);
              c *= 1.0 + (broad - 0.5) * 0.16 * ${A};
              c = mix(c, c * vec3(0.80, 0.78, 0.72), smoothstep(0.48, 0.76, streak) * 0.4 * ${A});
              c = mix(c, c * vec3(0.64, 0.57, 0.47), splash * 0.5 * ${A});
              c *= 1.0 + (fine - 0.5) * 0.06 * near * ${A};
              wxBump.y = (wxNoise(vec2(p.x + p.z, p.y) * 9.0) - 0.5) * 0.12 * near * ${A};                       // trowelled plaster
            #elif ${is('roof')}
              vec3 rn = normalize(vWxNormal);
              float pitch = length(rn.xz);
              float moss = smoothstep(0.55, 0.85, wxNoise(p.xz * 0.33 + 11.0) * 0.7 + wxNoise(p.xz * 1.7) * 0.3);
              float damp = smoothstep(0.5, 0.8, wxNoise(vec2(dot(p.xz, vec2(-rn.z, rn.x)) * 1.1, p.y * 0.25)));   // runs down the slope
              c *= 1.0 + ((wxNoise(p.xz * 1.1) - 0.5) * 0.2 + (broad - 0.5) * 0.2) * ${A};
              if (pitch > 0.12 && rn.y > 0.2) {
                vec2 down = rn.xz / pitch, side = vec2(-down.y, down.x);
                // tile grid: columns across the slope, courses down it (distance measured along the slope)
                vec2 q = vec2(dot(p.xz, side) / 0.3, dot(p.xz, down) / (0.38 * rn.y));
                float res = max(fwidth(q.x), fwidth(q.y)), show = 1.0 - smoothstep(0.35, 0.95, res);
                vec2 id = floor(q), f = fract(q);
                float fired = wxHash(id), roll = cos(f.x * 6.2831853);
                float lap = smoothstep(0.78, 1.0, f.y);                  // shadow under the lip of the course above
                vec3 tile = c * (0.78 + 0.44 * fired);
                tile = mix(tile, tile * vec3(0.72, 0.62, 0.6), step(0.86, wxHash(id + 7.0)) * 0.8);                // the odd dark, over-fired tile
                tile *= (1.0 - 0.45 * lap) * (0.84 + 0.16 * roll);
                c = mix(c * 0.9, tile, show * ${A});
                vec2 tilt = side * sin(f.x * 6.2831853) * 0.42 + down * (0.1 - 0.5 * lap);
                wxBump = vec3(tilt.x, 0.0, tilt.y) * show * ${A};
              }
              c = mix(c, c * vec3(0.6, 0.56, 0.54), damp * 0.35 * ${A});
              c = mix(c, c * vec3(0.5, 0.58, 0.46), moss * 0.5 * ${A});
            #elif ${is('stone')}
              float foot = 1.0 - smoothstep(0.0, 0.5 + broad * 0.4, h);
              c *= 1.0 + (broad - 0.5) * 0.18 * ${A} + (fine - 0.5) * 0.08 * near * ${A};
              c = mix(c, c * vec3(0.7, 0.66, 0.58), foot * 0.3 * ${A});
              { vec2 g = wxGrad(p.xz * 7.0 + p.y * 5.0) * 0.1 * near * ${A}; wxBump = vec3(g.x, 0.0, g.y); }
            #elif ${is('terrain')}
              float slope = 1.0 - normalize(vWxNormal).y;               // 0 on the flat, ~0.13 at 30°, ~0.3 at 45°
              float patches = wxNoise(p.xz * 0.9), tufts = wxNoise(p.xz * 3.7 + 9.0), blades = wxNoise(p.xz * 15.0 + 3.0);
              c *= 1.0 + ((patches - 0.5) * 0.16 + (tufts - 0.5) * 0.14 * mid + (blades - 0.5) * 0.18 * near) * ${A};
              c = mix(c, c * vec3(1.22, 1.1, 0.7), smoothstep(0.58, 0.85, wxNoise(p.xz * 0.33 + 21.0)) * 0.28 * ${A});   // dry, yellowed patches
              c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * vec3(1.02, 1.04, 0.72), 0.22 * ${A});                        // less uniformly green
              c = mix(c, c * vec3(0.62, 0.74, 0.55), smoothstep(0.5, 0.8, wxNoise(p.xz * 1.9 + 40.0)) * 0.45 * mid * ${A}); // clover and weeds
              { vec2 g = wxGrad(p.xz * 2.2) * 0.16 * mid + wxGrad(p.xz * 11.0) * 0.12 * near; wxBump = vec3(g.x, 0.0, g.y) * ${A}; }
              vec3 earth = vec3(0.2, 0.1, 0.05) * (0.75 + 0.5 * tufts);                                                 // red laterite soil
              c = mix(c, earth, smoothstep(0.09, 0.2, slope + (broad - 0.5) * 0.1) * 0.7 * ${A});
              vec3 rock = vec3(0.13, 0.12, 0.105) * (0.45 + 0.45 * wxNoise(vec2(p.x * 0.9 + p.z * 0.7, p.y * 2.2)) + 0.75 * wxNoise(p.xz * 2.6 + p.y * 1.9) * wxNoise(p.xz * 7.0 + p.y * 5.0 + 3.0) * 1.6); // bedded, broken rock
              c = mix(c, rock, smoothstep(0.24, 0.38, slope + (patches - 0.5) * 0.1) * ${A});
            #elif ${is('asphalt')}
              float repair = smoothstep(0.6, 0.75, wxNoise(p.xz * 0.11 + 4.0));
              c *= 1.0 + ((broad - 0.5) * 0.24 + (wxNoise(p.xz * 1.3) - 0.5) * 0.12) * ${A};
              c = mix(c, c * vec3(1.16, 1.12, 1.04), smoothstep(0.45, 0.8, wxNoise(p.xz * 0.45 + 13.0)) * 0.6 * ${A});     // dust
              c *= 1.0 + (wxHash(floor(p.xz * 40.0)) - 0.5) * 0.36 * near * ${A};                                       // aggregate
              c = mix(c, c * 0.84, repair * 0.5 * ${A});
              { vec2 g = wxGrad(p.xz * 16.0) * 0.12 * near * ${A}; wxBump = vec3(g.x, 0.0, g.y); }
            #elif ${is('marking')}
              float wear = smoothstep(0.3, 0.75, wxNoise(p.xz * 2.4)) * (0.6 + 0.4 * broad);
              c = mix(c, vec3(0.2, 0.2, 0.195), wear * 0.6 * ${A});
            #elif ${is('brick')}
              vec2 pv = wxPavers(p.xz / vec2(0.42, 0.21), 0.09);
              c *= 1.0 + (broad - 0.5) * 0.14 * ${A};
              c *= mix(1.0, (0.8 + 0.4 * pv.x) * mix(0.62, 1.0, pv.y), mid * ${A});
            #elif ${is('flagstone')}
              vec2 pv = wxPavers(p.xz / vec2(1.1, 0.75), 0.05);
              c *= 1.0 + (broad - 0.5) * 0.14 * ${A} + (fine - 0.5) * 0.07 * near * ${A};
              c *= mix(1.0, (0.86 + 0.28 * pv.x) * mix(0.6, 1.0, pv.y), mid * ${A});
            #elif ${is('tile')}
              vec2 q = vWxLocal.xz / 0.6;
              vec2 f = fract(q);
              float joint = smoothstep(0.02, 0.045, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
              c *= 1.0 + (broad - 0.5) * 0.1 * ${A};
              c *= mix(1.0, (0.92 + 0.16 * wxHash(floor(q))) * mix(0.7, 1.0, joint), mid * ${A});
            #elif ${is('rubber')}
              c *= 1.0 + (broad - 0.5) * 0.14 * ${A} + (wxHash(floor(p.xz * 60.0)) - 0.5) * 0.3 * near * ${A};
            #elif ${is('timber')}
              // grain runs along the member: pick the plane the surface lies in
              vec3 an = abs(normalize(vWxNormal));
              vec2 gp = an.y > 0.6 ? p.xz : (an.x > an.z ? p.zy : p.xy);
              float grain = wxNoise(vec2(gp.x * 1.3 + gp.y * 0.4, (gp.y - gp.x * 0.3) * 26.0));
              float grey = smoothstep(0.5, 0.85, wxNoise(p.xz * 0.7 + p.y * 0.5 + 5.0));
              c *= 1.0 + ((broad - 0.5) * 0.2 + (grain - 0.5) * 0.34 * mid) * ${A};
              c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.05, 1.0, 0.94), grey * 0.4 * ${A});
            #elif ${is('car')}
              #ifdef USE_COLOR
                vec3 k = vColor.rgb;
                if (min(k.r, min(k.g, k.b)) < 0.95) {                // not paint: this part keeps its own colour on every car
                  c = k;
                  float top = max(k.r, max(k.g, k.b));
                  if (k.b > k.r * 1.5) { wxGloss = 0.04; wxMetal = 0.0; }         // glass
                  else if (top < 0.02) { wxGloss = 0.85; wxMetal = 0.0; }         // tyres, bumpers
                  else if (k.r > k.g * 4.0) { wxGloss = 0.15; wxMetal = 0.0; }    // tail lamps
                  else { wxGloss = 0.25; wxMetal = top > 0.5 ? 0.2 : 0.7; }       // headlamps, alloys, plates
                } else {
                  float dust = (1.0 - smoothstep(0.25, 0.75, h)) * 0.3;            // road dust on the sills
                  c = mix(c, vec3(0.2, 0.17, 0.13), dust * ${A});
                  wxGloss = mix(0.22, 0.6, dust); wxMetal = 0.25;
                }
              #endif
            #elif ${is('rock')}
              vec3 rn = normalize(vWxNormal);
              float lump = wx3(p * 1.5), grit = wx3(p * 7.0 + 3.0), fleck = wx3(p * 21.0);
              float bed = wxNoise(vec2(dot(p.xz, vec2(0.6, 0.4)) * 0.6, p.y * 4.0 + lump * 3.0));                           // faint bedding
              float crack = 1.0 - smoothstep(0.0, 0.07, abs(wx3(p * 1.0 + 17.0) - 0.5) + 0.05 * grit);
              c *= mix(1.0, (0.4 + 0.55 * lump + 0.16 * bed) * (0.72 + 0.5 * grit) * mix(1.0, 0.65 + 0.7 * fleck, near), ${A});
              c = mix(c, c * vec3(1.3, 0.93, 0.62), smoothstep(0.5, 0.8, wx3(p * 0.8 + 31.0)) * 0.6 * ${A});                 // iron stain
              c *= 1.0 - 0.6 * crack * mid * ${A};
              c = mix(c, vec3(0.24, 0.26, 0.2), smoothstep(0.6, 0.75, wx3(p * 3.0 + 50.0) * 0.6 + fleck * 0.4) * 0.5 * mid * ${A}); // lichen
              c = mix(c, vec3(0.05, 0.08, 0.022) * (0.6 + 0.9 * grit), smoothstep(0.6, 1.0, rn.y + (lump - 0.5) * 0.9) * smoothstep(0.42, 0.6, wxNoise(p.xz * 0.6 + 8.0)) * 0.8 * ${A}); // moss
              wxBump = (vec3(wx3(p * 7.0 + vec3(3.2, 3.0, 3.0)), wx3(p * 7.0 + vec3(3.0, 3.2, 3.0)), wx3(p * 7.0 + vec3(3.0, 3.0, 3.2))) - grit) * 1.9 * mid * ${A};
            #elif ${is('cloth')}
              vec3 l = vWxLocal;                                       // moves with the swings
              bool skin = c.g > c.r * 0.33 && c.g < c.r * 0.68 && c.b > c.g * 0.3 && c.b < c.g * 0.75;
              if (skin) {
                c *= vec3(1.04, 0.98, 0.94) * (0.94 + 0.12 * wxNoise(l.xy * 14.0 + l.z * 9.0));
                wxGloss = 0.55;
              } else {
                vec2 q = vec2((l.x + l.z) * 15.0, l.y * 5.0 + (l.x - l.z) * 6.0);   // creases hang mostly downwards
                float crease = wxNoise(q) * 0.65 + wxNoise(q * 2.3 + 5.0) * 0.35;
                c *= mix(1.0, 0.72 + 0.56 * crease, mid * ${A});
                { vec2 g = wxGrad(q) * 0.3 * mid * ${A}; wxBump = vec3(g.x, 0.0, g.x) * 0.8; }
                wxGloss = 0.9;
              }
            #endif
            #if KIND < 3
              // per-building cast: slightly lighter / darker and warmer / cooler
              c *= (1.0 + (vWxTint - 0.5) * 0.09 * ${A}) * mix(vec3(1.02, 1.0, 0.97), vec3(0.98, 1.0, 1.03), fract(vWxTint * 7.3));
            #endif
            diffuseColor.rgb = c;
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (wxGloss >= 0.0) roughnessFactor = wxGloss;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (wxMetal >= 0.0) metalnessFactor = wxMetal;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal + (viewMatrix * vec4(wxBump, 0.0)).xyz);`);
    };
    mat.customProgramCacheKey = () => `surface-v3-${kind}-${A}`;
    patched.set(material.uuid, mat);
    return mat;
  }

  /** Apply to every mesh under `root` whose material is listed in CONFIG.surfaces. */
  function apply(root) {
    if (!kindOf.size) return;
    root.traverse((o) => {
      if (o.isMesh && o.material?.isMeshStandardMaterial && kindOf.has(o.material.name)) o.material = patch(o.material);
    });
  }
  return { apply };
}
