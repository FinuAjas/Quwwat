import * as THREE from 'three';
import { QUALITY } from './config.js';
import { DIR } from './files.js';
import { createGLTFLoader } from '../hero/loader.js';
import { createCars } from '../hero/cars.js';
import { LIVE, bytes, json } from '../hero/prefetch.js';
import { createTraffic } from './traffic.js';

/** Soft shade on the ground right under a moving car; its shadow in the sun comes from the shadow map of the moving things (light.js). */
const contact = () => new THREE.ShaderMaterial({
  name: 'CarContact', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  vertexShader: /* glsl */`varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`varying vec2 vP; void main() { vec2 e = max(abs(vP) - vec2(0.62, 1.85), 0.0); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.82 * exp(-dot(e, e) * 7.0)); }`,
});

/** The two parked cars and the traffic. The car bodies are the ones of Mountain Courtyard. `moving` = meshes for the second shadow map. */
export async function createVehicles({ renderer }) {
  const gltf = createGLTFLoader(renderer), [model, places] = await Promise.all([bytes(`${LIVE}cars.glb`).then((b) => gltf.load(`${LIVE}cars.glb`, undefined, b)), json(`${DIR}cars.json`)]);
  gltf.dispose();
  const cars = createCars({ model: model.scene, places: places.parked, open: places.road }), shade = contact(), sheet = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), moving = [], all = [], reach = QUALITY.fine ? [45, 110] : [18, 50];
  const traffic = createTraffic({ make(kind, paint) { const car = cars.moving(kind, paint, 2); const under = new THREE.Mesh(sheet, shade); under.position.y = 0.03; under.renderOrder = 2; car.add(under); car.userData.kind = kind; car.userData.lod = 2; all.push(car); moving.push(car.children[0]); return car; } });
  /** Every car in as much detail as its distance (metres) asks for. `share` of the usual distances: less on slow devices. */
  function update(camera, share = 1) {
    let nearest = Infinity;
    for (const car of all) { if (!car.visible) continue; const d = car.position.distanceTo(camera.position) / share, lod = cars.levelAt(d) < 0 ? -1 : d < reach[0] ? 0 : d < reach[1] ? 1 : 2; nearest = Math.min(nearest, d); if (lod !== car.userData.lod) { car.userData.lod = lod; car.children[0].geometry = cars.shape(car.userData.kind, lod); } }
    cars.update(camera, share, nearest);
  }
  const group = new THREE.Group(); group.name = 'Vehicles'; group.add(cars.group, traffic.group);
  return { group, cars, traffic, moving, update };
}
