import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';
import { container, unpack } from './packed.js';
import { FINE_LIGHT_GLSL, NOISE_GLSL } from './ground.js';
import { createBlossoms } from './blossoms.js';

/**
 * The play equipment of the children's park and everything that dresses the amphitheatre for a wedding.
 *
 * Both exist in a plain version for views from afar, which comes with the first picture, and in one with every bolt, chain
 * and cushion. Desktops fetch that one once the scene is on screen, phones a lighter one when the camera gets near.
 * With it come a finer picture of the light on the ground there (ground.js) and the blossoms of the garlands (blossoms.js).
 *
 * Every point knows its colour, what it is made of (KINDS in tools/live3d/shapes.py), the light it gets from the sky and
 * from its surroundings, and its share of the sun, all path-traced offline (tools/live3d/details.py). What one stands or
 * sits on takes its light from the picture of the ground. Only what moves uses the shadow map.
 */
const PLACES = { play: { zone: 'RecreationZone', hotspot: 'recreation-zone' }, stage: { zone: 'Amphitheater', hotspot: 'amphitheater' } };
const MOVES = { swing0: 'Play_Swing_0', swing1: 'Play_Swing_1', round: 'Play_Roundabout' }; // what hangs on a part of the model that moves (motion.js)
const NEAR = QUALITY.fine ? 75 : 40, FETCH = 95, PETALS = QUALITY.fine ? 45 : 30; // metres: every detail nearer than this; phones ask for the file from here; blossoms with petals

const VERT = /* glsl */`
  attribute vec4 aColor, aSoft; attribute float aKind; varying vec4 vTone; varying vec3 vSoft, vPos, vNor, vOwn; flat varying float vKind; varying vec2 vPrint;`;
const VERT_MAIN = /* glsl */`
  vPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vNor = normalize(mat3(modelMatrix) * normal); vOwn = position * length(modelMatrix[0].xyz);
  vTone = vec4(aColor.rgb * aColor.rgb, aColor.a); vSoft = aSoft.rgb * aSoft.rgb * uSoftest; vKind = aKind; vPrint = uv;`;
/** What each material looks like. Sets c (colour), rough, metal, bump (metres), glow and shine (share of the usual reflection). n1-n3 = cloudy noise, mean 0.5, from large to small. */
const LOOK = /* glsl */`
  const float ROUGH[16] = float[16](0.85, 0.40, 0.24, 0.34, 0.24, 0.50, 0.92, 0.42, 0.60, 0.50, 0.92, 0.14, 0.82, 0.05, 0.90, 0.30);
  void look(int k, vec2 q, float n1, float n2, float n3, vec3 gn, inout vec3 c, out float rough, out float metal, out float bump, out vec3 glow, inout float shine) {
    rough = ROUGH[k]; metal = 0.0; bump = 0.0; glow = vec3(0.0); float flatness = max(gn.y, 0.0);
    if (k == 0) c *= mix(0.86, 1.10, n2);                                                       // stone, dough, paper
    else if (k == 1) { float black = 1.0 - smoothstep(0.02, 0.09, max(c.r, max(c.g, c.b))); rough += black * 0.25; shine = 1.0 - black * 0.85; c *= 1.0 - black * 0.55; c *= mix(0.90, 1.07, n1) * mix(0.96, 1.03, n3); rough += (n2 - 0.5) * 0.22; bump = n3 * 0.0003; c = mix(c, vec3(0.30, 0.23, 0.15), smoothstep(0.55, 0.85, n1) * (0.10 - black * 0.08) * flatness); } // moulded plastic, a little dusty on top; the black one of loudspeakers and cameras is matt
    else if (k == 2) { c *= mix(0.92, 1.05, n1); c = mix(c, c * 0.45 + vec3(0.03, 0.015, 0.008), smoothstep(0.72, 0.82, n2) * 0.35); rough += smoothstep(0.55, 0.8, n2) * 0.25; } // enamelled steel with small scratches
    else if (k == 3) { metal = 1.0; rough += (n3 - 0.5) * 0.30 + (n1 - 0.5) * 0.15; }
    else if (k == 4) { metal = 1.0; c *= mix(0.74, 1.10, n2); rough += (n1 - 0.5) * 0.22 + (n3 - 0.5) * 0.12; } // brass, unevenly polished
    else if (k == 5) { c *= mix(0.72, 1.18, n2) * mix(0.9, 1.08, n3); bump = n3 * 0.0010; }
    else if (k == 6) { c *= mix(0.88, 1.08, n1) * mix(0.90, 1.08, n3); bump = n3 * 0.0014; }
    else if (k == 7) { c *= mix(0.90, 1.08, n1); bump = n2 * 0.0010; }
    else if (k == 8) c *= mix(0.80, 1.15, n3);
    else if (k == 9) glow = c * 9.0;
    else if (k == 10) { c = c * mix(0.70, 1.25, n3) + vec3(0.006) * n2; bump = n3 * 0.0012; }
    else if (k == 11) { // polished marble with grey veins; the gold inlay is darker and has none
      float white = smoothstep(0.30, 0.50, c.b), v = 1.0 - smoothstep(0.0, 0.055, abs(n1 + (n2 - 0.5) * 0.35 - 0.5)), w = 1.0 - smoothstep(0.0, 0.03, abs(n2 + (n3 - 0.5) * 0.2 - 0.52));
      c = mix(c, c * mix(0.93, 1.03, n1), white); c = mix(c, vec3(0.30, 0.29, 0.29), white * (v * 0.34 + w * 0.13)); metal = (1.0 - white) * 0.85; rough += (1.0 - white) * 0.10 + (n2 - 0.5) * 0.08; }
    else if (k == 12) { c *= mix(0.88, 1.08, n3); bump = n3 * 0.0012; }
    else if (k == 15) glow = c * mix(2.2, 3.6, n2);                                             // panes of a lantern with a candle behind them
  }`;

function material({ print, moving, light, ground, prints, fine }) {
  const m = new THREE.MeshStandardMaterial({ name: print ? 'Details_Prints' : moving ? 'Details_Moving' : 'Details', color: 0xffffff }), uniforms = { uSoftest: { value: light }, tNoise: ground.uniforms.tNoise, ...ground.light(fine), ...(print && { tPrint: prints }) };
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nuniform float uSoftest;${VERT}`).replace('#include <project_vertex>', `#include <project_vertex>${VERT_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vTone; varying vec3 vSoft, vPos, vNor, vOwn; flat varying float vKind; varying vec2 vPrint; ${print ? 'uniform sampler2D tPrint;' : ''}
        ${NOISE_GLSL}${FINE_LIGHT_GLSL}${LOOK}
        float rough, metal, bump, shine = 1.0, sunlit = 1.0; vec3 glow, soft; bool thin;`)
      .replace('#include <color_fragment>', `{
          vec3 gn = normalize(vNor), a = abs(gn), c = max(vTone.rgb, 0.0); vec2 q = a.y > 0.6 ? vOwn.xz : a.x > a.z ? vOwn.zy : vOwn.xy;
          int kind = int(vKind + 0.5), k = kind % 32; bool lying = (kind / 32) % 2 == 1; thin = kind >= 64;
          float n1 = nA(q, 1.3), n2 = nB(q + 3.0, 7.0), n3 = nC(q, 60.0); ${print ? 'c *= texture2D(tPrint, vec2(vPrint.x, 1.0 - vPrint.y)).rgb;' : ''}
          look(k, q, clamp((n1 - 0.5) * 1.6 + 0.5, 0.0, 1.0), clamp((n2 - 0.5) * 1.8 + 0.5, 0.0, 1.0), n3, gn, c, rough, metal, bump, glow, shine);
          soft = max(vSoft, 0.0); sunlit = clamp(vTone.a, 0.0, 1.0); // beyond the values of the corners: triangles smaller than a pixel
          float level = !lying ? 0.0 : thin ? 1.0 : smoothstep(0.80, 0.92, gn.y); vec3 ground = groundLight(vPos.xz); // light on the floor, on steps and carpets, sun included
          soft = mix(soft, ground, level); sunlit *= 1.0 - level; diffuseColor.rgb = c;
        }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= shine; material.specularF90 *= shine;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `
        if (bump != 0.0) {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2) * (1.0 - smoothstep(0.004, 0.015, length(sx))));
        }`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = emissive * (0.10 + 1.3 * diffuseColor.rgb) + glow * ${CONFIG.unit.toFixed(6)};`)
      .replace('#include <lights_fragment_begin>', `${THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunlit;')}
        #if NUM_DIR_LIGHTS > 0
          if (thin) reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * directionalLights[0].color * (sunlit * 0.35 * max(-dot(normal, directionalLights[0].direction), 0.0)); // the sun shines through cloth and petals
        #endif`)
      .replace('#include <lights_fragment_maps>', `
        irradiance += soft * ${(Math.PI * CONFIG.unit).toFixed(6)};
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * clamp(dot(vSoft, vec3(0.3, 0.5, 0.2)) * 1.1, 0.0, 1.0); // the sky, as far as this spot sees it`);
  };
  m.customProgramCacheKey = () => `details-2-${print}`;
  return m;
}

/**
 * `site`: the loaded model; the parts are hung into the groups of the two places, so hovering and clicking works as before.
 * Returns { update(camera, share, visiting), loadNear(), places, garlands, ready }: `garlands` = what people.js knows of the garlands (see there), set by app.js.
 */
export async function createDetails({ site, ground }) {
  const first = await container('details-far'), prints = { value: texture(`${LIVE}surface/prints-far.webp`, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }) }, places = new Map(), m4 = new THREE.Matrix4();
  for (const [name, p] of Object.entries(PLACES)) places.set(name, { name, hotspot: p.hotspot, root: site.root.getObjectByName(p.zone), box: new THREE.Box3(), far: [], near: null, coming: null, close: false, looks: new Map() });

  /** Turns the parts of a file into meshes; `keep(place)` gets the ones of a place. */
  function build({ info, data }, near) {
    const all = [];
    for (const part of info.parts) {
      const p = places.get(part.place), g = new THREE.BufferGeometry(), pos = new THREE.InterleavedBuffer(new Int16Array(unpack(data, part.pos)), 4), moving = site.root.getObjectByName(MOVES[part.name] ?? '');
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(pos, 3, 0)); g.setAttribute('aKind', new THREE.InterleavedBufferAttribute(pos, 1, 3));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(unpack(data, part.nor)), 4), 3, 0, true));
      g.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(unpack(data, part.col)), 4, true)); g.setAttribute('aSoft', new THREE.BufferAttribute(new Uint8Array(unpack(data, part.soft)), 4, true));
      if (part.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(unpack(data, part.uv)), 2, true));
      const idx = unpack(data, part.idx); g.setIndex(new THREE.BufferAttribute(part.idx[3] === 4 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
      const look = `${part.print}|${!!moving}`; if (!p.looks.has(look)) p.looks.set(look, null);
      const mesh = new THREE.Mesh(g, p.looks.get(look)?.material ?? material({ print: part.print, moving: !!moving, light: info.light, ground, prints, fine: p.name })); // the same material as from afar: it lights up when somebody points at the place
      if (!p.looks.get(look)) p.looks.set(look, mesh);
      mesh.name = `Details_${part.place}_${part.name}${near ? '_near' : ''}`; mesh.castShadow = !near && !/^swing/.test(part.name); mesh.receiveShadow = !!moving; mesh.userData.hotspotZone = p.hotspot;
      const parent = moving ?? p.root; parent.updateWorldMatrix(true, false); mesh.matrixAutoUpdate = false; mesh.matrix.makeTranslation(...part.origin);
      if (near) mesh.raycast = () => {}; // the plain one answers for the mouse
      if (moving) mesh.matrix.identity(); else mesh.matrix.premultiply(m4.copy(parent.matrixWorld).invert()); // where a moving part hangs is its origin
      mesh.matrix.scale(new THREE.Vector3().setScalar(1 / info.unit)); mesh.visible = !near; parent.add(mesh); mesh.updateMatrixWorld(true); all.push([p, mesh]);
    }
    return all;
  }
  for (const [p, mesh] of build(first, false)) { p.far.push(mesh); mesh.geometry.computeBoundingBox(); p.box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)); }

  /** Everything for close views of a place. */
  function fetchNear(p) {
    const small = QUALITY.fine ? '' : '-small';
    p.coming ??= (async () => {
      const [file, light] = await Promise.all([container(`details-${p.name}${small}`), lightPicture(p, small), p.name === 'stage' ? sharpPrints(small) : null]);
      const parts = build(file, true).map(([, mesh]) => mesh); ground.sharpen(p.name, light);
      if (p.name === 'stage') for (const set of [api.garlands?.blossoms, file.info.blossoms && { ...file.info.blossoms, at: unpack(file.data, file.info.blossoms.at), light: unpack(file.data, file.info.blossoms.light) }]) {
        if (!set) continue; const mesh = createBlossoms(set, 10); await mesh.ready; places.get('stage').root.parent.add(mesh); p.petals = [...(p.petals ?? []), mesh];
      }
      p.near = parts;
    })();
    return p.coming;
  }
  const lightPicture = (p, small) => texture(`${LIVE}details-${p.name}-light${small}.webp`, { anisotropy: 4 }).ready;
  const sharpPrints = (small) => { const t = texture(`${LIVE}surface/prints${small}.webp`, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 }); return t.ready.then(() => { prints.value = t; }); };

  const api = {
    garlands: null, places, ready: prints.value.ready,
    /** Shows the plain or the detailed version. `share` of the usual distances: less on slow devices; `visiting` = a visitor looks at it, this is not just a picture for the gallery. */
    update(camera, share = 1, visiting = false) {
      for (const p of places.values()) {
        const d = p.box.distanceToPoint(camera.position);
        if (visiting && !p.coming && !QUALITY.fine && d < FETCH) fetchNear(p).catch((err) => console.warn('A part for close views could not be loaded', err));
        const close = !!p.near && d / share < NEAR * (p.close ? 1.06 : 1); if (close !== p.close) { p.close = close; for (const m of p.far) m.visible = !close; for (const m of p.near ?? []) m.visible = close; }
        if (p.petals) { const petals = close && d / share < PETALS; for (const m of p.petals) m.visible = petals; api.garlands?.hide(petals); }
      }
    },
    /** Desktops: both places in full detail, once the scene is on screen. */
    async loadNear() { if (QUALITY.fine) for (const p of places.values()) await fetchNear(p); },
  };
  return api;
}
