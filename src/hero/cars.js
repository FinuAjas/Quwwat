import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { SITE_LIGHT_GLSL } from './forest.js';

/**
 * The cars: three bodies (sedan, SUV, hatchback), each in three levels of detail, in eight paints.
 *
 * One material draws every part. The vertex attribute `_part` says which part a vertex belongs to (paint, glass, tyre,
 * lamp ...) and how much of the sky the rest of the car hides from it. The light around each parked car was computed
 * offline for six directions (cars.json), so a car under the trees is darker than its neighbour in the open; the sun
 * comes from the shadow map, and paint and glass mirror a panorama of the site (scene.environment).
 */
const KINDS = ['sedan', 'suv', 'hatch'];
const PAINTS = [[0.74, 0.74, 0.72], [0.40, 0.41, 0.42], [0.007, 0.007, 0.008], [0.27, 0.007, 0.009], [0.010, 0.040, 0.150], [0.008, 0.085, 0.095], [0.20, 0.085, 0.030], [0.075, 0.08, 0.085]];
/** Metres from the camera at which the next simpler model takes over. */
const NEAR = QUALITY.bloom ? [70, 150] : [45, 110];
/** colour, roughness, metalness per part number; part 0 is the paint. */
const PARTS = [
  [1, 1, 1, 0.38, 0], [0.010, 0.012, 0.011, 0.03, 0], [0.006, 0.006, 0.007, 0.08, 0], [0.1, 0.1, 0.11, 0.22, 0.7], [0.3, 0.3, 0.31, 0.18, 1], [0.16, 0.012, 0.01, 0.25, 0.3], [0.010, 0.010, 0.011, 0.55, 0],
  [0.018, 0.018, 0.019, 0.62, 0], [0.003, 0.003, 0.003, 0.9, 0], [0.72, 0.72, 0.74, 0.09, 1], [0.34, 0.35, 0.37, 0.06, 0.35], [0.17, 0.010, 0.008, 0.06, 0], [0.72, 0.72, 0.70, 0.35, 0], [0.045, 0.04, 0.036, 0.8, 0],
  [0.92, 0.96, 1, 0.3, 0], [1, 0.045, 0.02, 0.3, 0], [0.85, 0.86, 0.88, 0.02, 1], [0.016, 0.016, 0.017, 0.78, 0], [0.2, 0.135, 0.085, 0.55, 0], [0.022, 0.021, 0.02, 0.6, 0], [0.42, 0.42, 0.44, 0.30, 0.95],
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

function carMaterial(uniforms, paint, roll) {
  const coat = QUALITY.bloom; // clear coat over the paint: desktops
  const m = new (coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ name: 'Car', color: paint ? new THREE.Color().setRGB(...paint) : 0xffffff });
  if (coat) { m.clearcoat = 1; m.clearcoatRoughness = 0.03; }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, roll);
    if (roll) shader.defines = { ...shader.defines, ROLL: '' };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 _part;
        #ifdef USE_INSTANCING
          attribute float aCar;
        #endif
        uniform sampler2D tCarLight; varying vec3 vAmbient;
        #ifdef ROLL
          uniform vec3 uWheel; // axle distance, wheel radius, how far the wheels have turned (radians)
        #endif
        varying vec4 vState; flat varying int vPart; varying float vOpen;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef ROLL
          if (_part.x == 17.0 || _part.x == 20.0) {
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
          vPart = int(_part.x + 0.5); vState = vec4(position, _part.y / 255.0);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAmbient; varying vec4 vState; flat varying int vPart; varying float vOpen;
        const vec3 PART_COLOR[21] = vec3[21](${PARTS.map((p) => `vec3(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`).join(', ')});
        const vec2 PART_FINISH[21] = vec2[21](${PARTS.map((p) => `vec2(${f(p[3])}, ${f(p[4])})`).join(', ')});
        float carRough, carMetal, carCoat;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 finish = PART_FINISH[vPart]; carRough = finish.x; carMetal = finish.y; carCoat = 0.0;
          float dust = (1.0 - smoothstep(0.18, 0.75, vState.y)) * ${f(CONFIG.dust ?? 0.34)};
          if (vPart == 0) {
            vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
            carMetal = 0.55 * clamp((0.7 - l) / 0.68, 0.0, 1.0) * mix(1.0, 0.45, clamp((s - 0.05) * 5.0, 0.0, 1.0)) * (1.0 - dust); carCoat = 1.0 - dust * 1.6;
            diffuseColor.rgb = mix(c, vec3(0.30, 0.22, 0.15), dust * 0.55); carRough = mix(carRough, 0.75, dust);
          } else {
            diffuseColor.rgb = mix(PART_COLOR[vPart], vec3(0.20, 0.15, 0.10), (vPart == 7 || vPart == 17) ? dust : 0.0);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = carRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = carMetal;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= carCoat;
        #endif`)
      .replace('#include <lights_fragment_maps>', `
        irradiance += vAmbient * vState.w * ${(Math.PI * CONFIG.unit).toFixed(6)};
        float mirror = mix(0.35, 1.0, vState.w) * mix(0.25, 1.0, vOpen); // a car under the trees mirrors leaves, not sky
        radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * mirror;
        #ifdef USE_CLEARCOAT
          clearcoatRadiance += getIBLRadiance(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness) * mirror;
        #endif`);
  };
  m.customProgramCacheKey = () => `car-2-${!!roll}`;
  return m;
}

/** Shadow under a moving car, worked out in the shader: a ray towards the sun against two boxes (body and cabin), plus soft contact shade. */
function shadowMaterial(site, sunDir) {
  return new THREE.ShaderMaterial({
    name: 'CarShadow', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { ...site.uniforms, uSunDir: { value: sunDir } },
    vertexShader: /* glsl */`varying vec3 vP, vSun, vW; uniform vec3 uSunDir; void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vSun = transpose(mat3(modelMatrix)) * uSunDir; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      varying vec3 vP, vSun, vW; ${SITE_LIGHT_GLSL}
      float box(vec3 p, vec3 d, vec3 c, vec3 h, float soft) { // length of the ray inside the box, softened
        vec3 k = 1.0 / d, a = (c - h - p) * k, b = (c + h - p) * k, lo = min(a, b), hi = max(a, b);
        return smoothstep(-soft, soft, min(hi.x, min(hi.y, hi.z)) - max(max(lo.x, max(lo.y, lo.z)), 0.0));
      }
      void main() {
        vec3 d = normalize(vSun + vec3(1e-4)), p = vec3(vP.x, 0.0, vP.z);
        float sun = max(box(p, d, vec3(0.0, 0.58, 0.0), vec3(0.88, 0.30, 2.15), 0.10), box(p, d, vec3(0.0, 1.12, -0.25), vec3(0.66, 0.30, 1.15), 0.14));
        vec2 e = max(abs(vP.xz) - vec2(0.70, 1.95), 0.0); float contact = exp(-dot(e, e) * 9.0) * 0.8;
        vec4 around = siteLight(vW.xz); float lit = smoothstep(-2.0, 2.0, vW.y - around.x);
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - (1.0 - sun * 0.72 * lit) * (1.0 - contact));
      }`,
  });
}

/**
 * `model` is the loaded cars.glb scene, `places` the list in cars.json, `site` the light grid from the forest.
 * Returns { group, pick, update(camera), moving(kind, paint) }: `pick` = shapes for the pointer; `moving` makes a car with its shadow for the traffic, whose
 * `userData.drive(metres)` turns the wheels, and `shape(kind, lod)` the body in another level of detail. `open` = light from six sides for the moving cars (default: the average of the parked ones).
 */
export function createCars({ model, places, site, sunDir, open }) {
  const geometry = {};
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isMesh) geometry[o.name] = plainGeometry(o); });
  // six light values per car; row 0 is the average of the cars in the open, for the moving ones
  const rows = [open ?? Array.from({ length: 6 }, (_, k) => [0, 1, 2].map((c) => places.reduce((s, p) => s + p.light[k][c], 0) / places.length)), ...places.map((p) => p.light)];
  const data = new Uint16Array(rows.length * 24);
  rows.forEach((row, j) => row.forEach((c, i) => [...c, 1].forEach((v, k) => { data[(j * 6 + i) * 4 + k] = THREE.DataUtils.toHalfFloat(v); })));
  const tCarLight = new THREE.DataTexture(data, 6, rows.length, THREE.RGBAFormat, THREE.HalfFloatType);
  tCarLight.needsUpdate = true;
  const uniforms = { tCarLight: { value: tCarLight } };

  const group = new THREE.Group(); group.name = 'Cars';
  const material = carMaterial(uniforms), box = new THREE.Box3();
  const cars = places.map((p, i) => {
    const y = new THREE.Vector3(...p.up), z = new THREE.Vector3(...p.fwd), x = y.clone().cross(z), at = new THREE.Vector3(...p.at);
    box.expandByPoint(at);
    return { kind: p.kind, at, matrix: new THREE.Matrix4().makeBasis(x, y, z).setPosition(at), color: new THREE.Color().setRGB(...PAINTS[p.paint]), row: i + 1 };
  });
  const sphere = box.getBoundingSphere(new THREE.Sphere()); sphere.radius += 3;
  const meshes = KINDS.map((kind, k) => [0, 1, 2].map((lod) => {
    const g = geometry[kind + lod].clone(), n = cars.filter((c) => c.kind === k).length;
    g.setAttribute('aCar', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    const m = new THREE.InstancedMesh(g, material, n);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); m.boundingSphere = sphere; m.name = `Cars_${kind}_${lod}`; m.castShadow = m.receiveShadow = true; m.count = 0;
    group.add(m);
    return m;
  }));
  const last = new THREE.Vector3(Infinity, 0, 0);
  /** Choose a level of detail per car whenever the camera has moved a little. */
  function update(camera) {
    if (camera.position.distanceToSquared(last) < 4) return;
    last.copy(camera.position);
    for (const row of meshes) for (const m of row) m.count = 0;
    for (const c of cars) {
      const d = c.at.distanceTo(last), m = meshes[c.kind][d < NEAR[0] ? 0 : d < NEAR[1] ? 1 : 2], i = m.count++;
      m.setMatrixAt(i, c.matrix); m.setColorAt(i, c.color); m.geometry.attributes.aCar.array[i] = c.row;
    }
    for (const row of meshes) for (const m of row) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.geometry.attributes.aCar.needsUpdate = true; }
  }
  update({ position: new THREE.Vector3(1e4, 0, 0) });

  // What the pointer meets instead of the detailed bodies: one box per parked car, never drawn (part of the Parking hotspot).
  const pick = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 1.5, 4.5).translate(0, 0.75, 0), new THREE.MeshBasicMaterial(), cars.length);
  cars.forEach((c, i) => pick.setMatrixAt(i, c.matrix));
  pick.name = 'Cars_Pick'; pick.visible = false; pick.userData.highlight = [material];

  const shade = shadowMaterial(site, sunDir), sheet = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
  function moving(kind, paint, lod = QUALITY.bloom ? 1 : 2) {
    const wheel = { value: new THREE.Vector3(...WHEELS[kind], 0) };
    const car = new THREE.Group(), body = new THREE.Mesh(geometry[KINDS[kind] + lod], carMaterial(uniforms, PAINTS[paint], { uWheel: wheel }));
    car.userData.drive = (metres) => { wheel.value.z = (metres / WHEELS[kind][1]) % (2 * Math.PI); };
    body.receiveShadow = true; // passes through the shadows of trees and buildings
    const shadow = new THREE.Mesh(sheet, shade); shadow.position.y = 0.03; shadow.renderOrder = 2;
    car.add(body, shadow);
    return car;
  }
  return { group, pick, update, moving, shape: (kind, lod) => geometry[KINDS[kind] + lod] };
}
