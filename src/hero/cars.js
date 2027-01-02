import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { createGLTFLoader } from './loader.js';
import { LIVE, bytes } from './prefetch.js';

/**
 * The cars: three bodies (sedan, SUV, hatchback), each in three levels of detail, in eight paints, and once more for close
 * views, with lamps one looks into and windows that show the seats. These are a file of their own: desktops fetch it once
 * the scene is on screen, phones when the camera gets near a car.
 *
 * One material draws every part. The vertex attribute `_part` says which part a vertex belongs to (paint, glass, tyre,
 * lamp ...) and how much of the sky the rest of the car hides from it. The light around each parked car was computed
 * offline for six directions (cars.json), so a car under the trees is darker than its neighbour in the open; the sun
 * comes from the shadow map, and paint and glass mirror a panorama of the site (scene.environment).
 */
const KINDS = ['sedan', 'suv', 'hatch'];
const PAINTS = [[0.60, 0.60, 0.585], [0.34, 0.35, 0.36], [0.005, 0.005, 0.006], [0.19, 0.005, 0.006], [0.008, 0.032, 0.125], [0.007, 0.070, 0.080], [0.135, 0.056, 0.020], [0.065, 0.07, 0.075]];
/** Metres from the camera at which the next simpler model takes over: the first one before the joints of the doors, finer than a dot of the screen, break up. */
const NEAR = QUALITY.fine ? [52, 150] : [34, 110];
/** The models for close views: for cars nearer than this (metres), at most so many at a time; phones ask for the file from FETCH metres. */
const CLOSE = QUALITY.fine ? 27 : 16, MANY = QUALITY.fine ? 10 : 5, FETCH = 34;
/** colour, roughness, metalness per part number; part 0 is the paint. Black parts are darker than one would measure them: in the sun the picture is bright enough to turn them grey. */
const PARTS = [
  [1, 1, 1, 0.38, 0], [0.0068, 0.0065, 0.0066, 0.03, 0], [0.006, 0.006, 0.007, 0.08, 0], [0.1, 0.1, 0.11, 0.22, 0.7], [0.3, 0.3, 0.31, 0.18, 1], [0.11, 0.006, 0.005, 0.25, 0.3], [0.005, 0.005, 0.0055, 0.55, 0],
  [0.006, 0.006, 0.0064, 0.62, 0], [0.003, 0.003, 0.003, 0.9, 0], [0.72, 0.72, 0.74, 0.09, 1], [0.068, 0.068, 0.072, 0.06, 0.35], [0.10, 0.011, 0.008, 0.06, 0], [0.48, 0.48, 0.47, 0.35, 0], [0.045, 0.04, 0.036, 0.8, 0],
  [0.92, 0.96, 1, 0.3, 0], [0.62, 0.020, 0.012, 0.3, 0], [0.85, 0.86, 0.88, 0.02, 1], [0.0042, 0.0042, 0.0046, 0.78, 0], [0.2, 0.135, 0.085, 0.55, 0], [0.022, 0.021, 0.02, 0.6, 0], [0.42, 0.42, 0.44, 0.30, 0.95],
  [0.20, 0.185, 0.16, 0.9, 0], [0.004, 0.004, 0.004, 0.7, 0], [0.020, 0.023, 0.028, 0.04, 0], // 18, 19, 21 = seats, dashboard, lining; 20 and 22 = rims and their bolts; 23 = lenses in the headlamps; 1, 10, 11 = panes and lamps from afar, on average as bright as what one sees behind them from close up
];
const WHEELS = [[1.325, 0.318], [1.31, 0.352], [1.225, 0.305]]; // per kind: distance of the axles from the middle, wheel radius
const f = (n) => Number(n).toFixed(4);

/** The mesh's geometry in metres and in place, as plain floats (the file stores small integers). */
export function plainGeometry(mesh) {
  const g = new THREE.BufferGeometry(); g.setIndex(mesh.geometry.index);
  for (const [name, a] of Object.entries(mesh.geometry.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  g.applyMatrix4(mesh.matrixWorld);
  return g;
}

/** Every triangle shows the part its last corner belongs to: that goes into `_part.w`, and corners shared by different parts are doubled. */
function onePart(g) {
  const { count } = g.attributes._part, part = g.attributes._part.array, index = Array.from(g.index.array), shown = new Float32Array(count).fill(-1), copies = new Map(), from = [];
  for (let i = 0; i < index.length; i += 3) {
    const p = part[index[i + 2] * 4];
    for (let k = i; k < i + 3; k++) { const v = index[k], key = v * 64 + p; if (shown[v] < 0) shown[v] = p; else if (shown[v] !== p) { if (!copies.has(key)) { copies.set(key, count + from.length); from.push([v, p]); } index[k] = copies.get(key); } }
  }
  for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize, out = new Float32Array((count + from.length) * n); out.set(a.array); from.forEach(([v], i) => out.copyWithin((count + i) * n, v * n, (v + 1) * n)); g.setAttribute(name, new THREE.BufferAttribute(out, n)); }
  const all = g.attributes._part.array; for (let i = 0; i < count; i++) all[i * 4 + 3] = shown[i] < 0 ? all[i * 4] : shown[i]; from.forEach(([, p], i) => { all[(count + i) * 4 + 3] = p; });
  g.setIndex(index); return g;
}

/** Two shapes as one. */
function joined(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count;
  for (const [name, { array, itemSize }] of Object.entries(a.attributes)) { const more = b.attributes[name].array, all = new Float32Array(array.length + more.length); all.set(array); all.set(more, array.length); g.setAttribute(name, new THREE.BufferAttribute(all, itemSize)); }
  g.setIndex([...Array.from(a.index.array), ...Array.from(b.index.array, (i) => i + n)]); return g;
}

/** What bodies and windows have in common: turning wheels, the light around the car. */
function carVertex(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 _part; // the corner's own part, light that gets there, -, part of the triangle
      #ifdef USE_INSTANCING
        attribute float aCar;
      #endif
      uniform sampler2D tCarLight; varying vec3 vAmbient;
      #ifdef ROLL
        uniform vec3 uWheel; // axle distance, wheel radius, how far the wheels have turned (radians)
      #endif
      varying vec4 vState; varying float vPart, vOpen, vAhead; // no flat values, here or anywhere else: on Windows and Apple devices they slow down all triangles of a shader`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef ROLL
        if (_part.x == 17.0 || _part.x == 20.0 || _part.x == 22.0) {
          vec2 hub = vec2(uWheel.y, position.z > 0.0 ? uWheel.x : -uWheel.x), d = position.yz - hub; float c = cos(uWheel.z), s = sin(uWheel.z);
          transformed.yz = hub + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
        }
      #endif
      {
        #ifdef USE_INSTANCING
          int row = int(aCar + 0.5);
        #else
          int row = 0;
        #endif
        vec3 n = normalize(normal), w = n * n; // light from six sides: front, back, left, right, top, bottom (z, x, y)
        vAmbient = w.z * texelFetch(tCarLight, ivec2(n.z > 0.0 ? 0 : 1, row), 0).rgb + w.x * texelFetch(tCarLight, ivec2(n.x > 0.0 ? 2 : 3, row), 0).rgb + w.y * texelFetch(tCarLight, ivec2(n.y > 0.0 ? 4 : 5, row), 0).rgb;
        vOpen = clamp(dot(texelFetch(tCarLight, ivec2(4, row), 0).rgb, vec3(0.3, 0.5, 0.2)) * 1.1, 0.0, 1.0);
        vPart = _part.w; vState = vec4(position, _part.y / 255.0); vAhead = n.z;
      }`);
}

function carMaterial(uniforms, paint, roll) {
  const coat = QUALITY.fine; // clear coat over the paint: desktops
  const m = new (coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ name: 'Car', color: paint ? new THREE.Color().setRGB(...paint) : 0xffffff });
  if (coat) { m.clearcoat = 1; m.clearcoatRoughness = 0.075; } // sharper than that, one would see the single dots of the panorama
  m.shadowSide = THREE.DoubleSide; // with its far side alone, a body lets the sun through onto tyres and rims in the wheel arches
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, roll);
    if (roll) shader.defines = { ...shader.defines, ROLL: '' };
    carVertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAmbient; varying vec4 vState; varying float vPart, vOpen;
        const vec3 PART_COLOR[${PARTS.length}] = vec3[${PARTS.length}](${PARTS.map((p) => `vec3(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`).join(', ')});
        const vec2 PART_FINISH[${PARTS.length}] = vec2[${PARTS.length}](${PARTS.map((p) => `vec2(${f(p[3])}, ${f(p[4])})`).join(', ')});
        float carRough, carMetal, carCoat, carShine;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          int part = int(vPart + 0.5); vec2 finish = PART_FINISH[part]; carRough = finish.x; carMetal = finish.y; carCoat = 0.0; carShine = part == 7 || part == 17 ? 0.22 : part == 6 ? 0.3 : part == 18 || part == 19 || part == 21 ? 0.0 : 1.0; // rubber and black plastic hardly shine, and there is no sky inside a car
          if (part == 3 || part == 5 || part == 14 || part == 15) { ${coat ? 'carCoat = 1.0;' : 'carRough = 0.12;'} } // the insides of the lamps: the glass over them shines
          float dust = (1.0 - smoothstep(0.18, 0.75, vState.y)) * ${f(CONFIG.dust ?? 0.34)};
          if (part == 0) {
            vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            carMetal = 0.55 * clamp((0.7 - l) / 0.68, 0.0, 1.0) * mix(1.0, 0.45, clamp((s - 0.05) * 5.0, 0.0, 1.0)) * (1.0 - dust); carCoat = 1.0 - dust * 1.6;
            diffuseColor.rgb = mix(c, vec3(0.30, 0.22, 0.15), dust * 0.55); carRough = mix(carRough, 0.75, dust);
          } else {
            diffuseColor.rgb = mix(PART_COLOR[part], vec3(0.20, 0.15, 0.10), (part == 7 || part == 17) ? dust * 0.1 : 0.0);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = carRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = carMetal;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= carShine; material.specularF90 *= carShine;
        #ifdef USE_CLEARCOAT
          material.clearcoat *= carCoat;
          if (vPart < 0.5) { material.specularColor = mix(vec3(0.008), diffuseColor.rgb, carMetal); material.specularF90 = 0.35; } // under a clear coat only the flakes shine
        #endif`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #ifdef ROLL
          { // a car that moves throws no shadow on itself: where hardly any light gets to, as in the wheel arches, the sun does not shine either
            float open = smoothstep(0.10, 0.35, vState.w); reflectedLight.directDiffuse *= open; reflectedLight.directSpecular *= open;
            #ifdef USE_CLEARCOAT
              clearcoatSpecularDirect *= open;
            #endif
          }
        #endif`)
      .replace('#include <lights_fragment_maps>', `
        irradiance += vAmbient * vState.w * ${(Math.PI * CONFIG.unit).toFixed(6)};
        float mirror = mix(0.35, 1.0, vState.w) * mix(0.25, 1.0, vOpen); // a car under the trees mirrors leaves, not sky
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * mirror;
        #ifdef USE_CLEARCOAT
          clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness) * mirror;
        #endif`);
  };
  m.customProgramCacheKey = () => `car-4-${!!roll}`;
  return m;
}

/** Windows one can look through: what they mirror is added to what is behind them, and they darken that, the windscreen less than the others. */
function glassMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ name: 'CarGlass', color: 0x000000, roughness: 0.055, metalness: 0, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false });
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    carVertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vState; varying float vOpen, vAhead;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.06); material.specularF90 = 1.0;') // both faces of the pane
      .replace('#include <lights_fragment_maps>', 'radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * mix(0.25, 1.0, vOpen);')
      .replace('#include <opaque_fragment>', `
        float back = 0.06 + 0.94 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0), tint = mix(0.48, 0.30, smoothstep(0.15, 0.45, vAhead));
        gl_FragColor = vec4(outgoingLight, 1.0 - (1.0 - tint) * (1.0 - back));`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'car-glass-1';
  return m;
}

/**
 * `model` is the loaded cars.glb scene, `places` the list in cars.json.
 * Returns { group, pick, update(camera), moving(kind, paint), shape(kind, distance), finer(breathe, tools) }: `pick` = shapes for the pointer; `moving` makes a car for the traffic, whose
 * `userData.drive(metres)` turns the wheels (its shadow on the road is up to the page, see ground.js and goodhope/vehicles.js). It changes its level of detail
 * in update() like the parked ones, unless one is given: then that is up to the page too, with `shape` = the body in another level of detail (0-2, -1 = for close views).
 * `finer` = from now on the models for close views may be fetched (`renderer`, `prepare`: see prepare.js). `open` = light from six sides for the moving cars (default: the average of the parked ones).
 */
export function createCars({ model, places, open }) {
  const geometry = {};
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isMesh) geometry[o.name] = onePart(plainGeometry(o)); });
  // six light values per car; row 0 is the average of the cars in the open, for the moving ones
  const rows = [open ?? Array.from({ length: 6 }, (_, k) => [0, 1, 2].map((c) => places.reduce((s, p) => s + p.light[k][c], 0) / places.length)), ...places.map((p) => p.light)];
  const data = new Uint16Array(rows.length * 24);
  rows.forEach((row, j) => row.forEach((c, i) => [...c, 1].forEach((v, k) => { data[(j * 6 + i) * 4 + k] = THREE.DataUtils.toHalfFloat(v); })));
  const tCarLight = new THREE.DataTexture(data, 6, rows.length, THREE.RGBAFormat, THREE.HalfFloatType);
  tCarLight.needsUpdate = true;
  const uniforms = { tCarLight: { value: tCarLight } };

  const group = new THREE.Group(), many = KINDS.map((_, k) => places.filter((p) => p.kind === k).length); group.name = 'Cars';
  const material = carMaterial(uniforms), box = new THREE.Box3();
  const cars = places.map((p, i) => {
    const y = new THREE.Vector3(...p.up), z = new THREE.Vector3(...p.fwd), x = y.clone().cross(z), at = new THREE.Vector3(...p.at);
    box.expandByPoint(at);
    return { kind: p.kind, at, matrix: new THREE.Matrix4().makeBasis(x, y, z).setPosition(at), color: new THREE.Color().setRGB(...PAINTS[p.paint]), row: i + 1 };
  });
  const sphere = box.getBoundingSphere(new THREE.Sphere()); sphere.radius += 3;
  /** Room for `n` cars of one shape. */
  function crowd(name, shape, n, look = material) {
    const g = shape.clone(); g.setAttribute('aCar', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const m = new THREE.InstancedMesh(g, look, n); if (look === material) m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.boundingSphere = sphere; m.name = `Cars_${name}`; m.castShadow = m.receiveShadow = true; m.count = 0; m.visible = false; group.add(m); return m; // even of something that is there zero times, three.js asks for the program: the picture would stand still until that is translated
  }
  const meshes = KINDS.map((kind, k) => [0, 1, 2].map((lod) => [crowd(`${kind}_${lod}`, geometry[kind + lod], many[k])])); // per kind and level: the meshes that make up the car
  const last = new THREE.Vector3(Infinity, 0, 0), driving = [], levelAt = (d) => (close && d < CLOSE ? -1 : d < NEAR[0] ? 0 : d < NEAR[1] ? 1 : 2), shape = (kind, lod) => geometry[KINDS[kind] + (lod < 0 ? 'Near' : lod)];
  let seen = 1, close = null, coming = null, tools = null;
  /** The cars for close views. */
  function fetchClose() {
    return (coming ??= (async () => {
      const { renderer, prepare, breathe } = tools, url = `${LIVE}cars-near.glb`, gltf = createGLTFLoader(renderer), { scene } = await gltf.load(url, undefined, await bytes(url)), parts = {}; gltf.dispose(); scene.updateMatrixWorld(true);
      for (const o of scene.children.flatMap((c) => (c.isMesh ? [c] : c.children))) { await breathe(); parts[o.name] = onePart(plainGeometry(o)); }
      const glass = glassMaterial(uniforms), all = []; for (const kind of KINDS) { await breathe(); geometry[`${kind}Near`] = joined(parts[`${kind}N`], parts[`${kind}G`]); } // nobody sits in the cars that drive: their windows stay dark
      for (const [k, kind] of KINDS.entries()) { const n = Math.min(MANY, many[k]); all.push(n ? [crowd(`${kind}_near`, parts[`${kind}N`], n), crowd(`${kind}_windows`, parts[`${kind}G`], n, glass)] : []); }
      prepare.order(all.flat()); await prepare.ready(); await prepare.warm(all.flat(), { breathe }); close = all; last.x = Infinity;
    })());
  }
  /** Choose a level of detail for the moving cars, and for the parked ones whenever the camera has moved a little. `share` of the usual distances: less on slow devices; `nearest` = how far the nearest car is that the page looks after itself. */
  function update(camera, share = 1, nearest = Infinity) {
    for (const { car, body, kind } of driving) { const d = car.visible ? car.position.distanceTo(camera.position) / share : Infinity; nearest = Math.min(nearest, d); body.geometry = shape(kind, levelAt(d)); }
    if (camera.position.distanceToSquared(last) >= 1 || share !== seen) {
      last.copy(camera.position); seen = share;
      const all = [...meshes.flat(2), ...(close ?? []).flat()]; for (const m of all) m.count = 0;
      for (const c of cars) c.far = c.at.distanceTo(last) / share;
      for (const [i, c] of cars.sort((a, b) => a.far - b.far).entries()) {
        const lod = levelAt(c.far); for (const m of lod < 0 && i < MANY ? close[c.kind] : meshes[c.kind][Math.max(lod, 0)]) { const k = m.count++; m.setMatrixAt(k, c.matrix); if (m.instanceColor) m.setColorAt(k, c.color); m.geometry.attributes.aCar.array[k] = c.row; }
      }
      for (const m of all) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.aCar.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    }
    if (tools && !coming && Math.min(nearest, cars[0]?.far ?? Infinity) < FETCH) fetchClose().catch((err) => console.warn('The cars for close views could not be loaded', err));
  }
  update({ position: new THREE.Vector3(1e4, 0, 0) });

  // What the pointer meets instead of the detailed bodies: one box per parked car, never drawn (part of the Parking hotspot).
  const pick = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 1.5, 4.5).translate(0, 0.75, 0), new THREE.MeshBasicMaterial(), cars.length);
  cars.forEach((c, i) => pick.setMatrixAt(i, c.matrix));
  pick.name = 'Cars_Pick'; pick.visible = false; pick.userData.highlight = [material];

  function moving(kind, paint, lod) {
    const wheel = { value: new THREE.Vector3(...WHEELS[kind], 0) };
    const car = new THREE.Group(), body = new THREE.Mesh(geometry[KINDS[kind] + (lod ?? 2)], carMaterial(uniforms, PAINTS[paint], { uWheel: wheel }));
    car.userData.drive = (metres) => { wheel.value.z = (metres / WHEELS[kind][1]) % (2 * Math.PI); };
    body.receiveShadow = true; // passes through the shadows of trees and buildings
    car.add(body);
    if (lod === undefined) driving.push({ car, body, kind });
    return car;
  }
  return { group, pick, update, moving, shape, levelAt, async finer(breathe, { renderer, prepare }) { tools = { breathe, renderer, prepare }; if (QUALITY.early) await fetchClose(); } };
}
