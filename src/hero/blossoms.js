import * as THREE from 'three';
import { CONFIG } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';

/**
 * The garlands. Every blossom is a small card that always faces the camera, with the picture of a marigold or a
 * rose on it. Its middle bulges towards the viewer, so neighbours overlap like balls and not like paper. The colour (with the
 * light that falls on the blossom from six sides, path-traced offline) comes with each one; the picture adds the petals.
 * People.js draws them as simple balls until these are loaded.
 */
const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 aAt, aA, aB, aC, aD, aE; uniform vec3 uOrigin; uniform float uUnit; varying vec3 vLight; varying vec2 vCell, vAt;
  void main() {
    vAt = position.xy; vec3 at = vec3(aAt.x, aAt.z, -aAt.y) / uUnit + uOrigin, f = normalize(cameraPosition - at), side = normalize(vec3(f.z, 0.0, -f.x) + vec3(1e-5, 0.0, 0.0)), up = cross(f, side); float r = aAt.w * 1e-4;
    float seed = fract(dot(aAt.xyz, vec3(0.1031, 0.0973, 0.1099))), t = seed * 6.2832; vec2 c = mat2(cos(t), sin(t), -sin(t), cos(t)) * position.xy; bool middle = position.z > 0.5;
    vec3 n = normalize(side * c.x + up * c.y + f * (middle ? 1.0 : 0.25)), w = n * n; // light arriving from where this part of the blossom faces; stored as x, -x, y, -y, z, -z with y north and z up
    vLight = (w.x * (n.x > 0.0 ? aA.rgb : vec3(aA.a, aB.rg)) + w.z * (n.z < 0.0 ? vec3(aB.ba, aC.r) : aC.gba) + w.y * (n.y > 0.0 ? aD.rgb : vec3(aD.a, aE.rg)));
    float kind = floor(aE.b * 255.0 + 0.5), which = floor(fract(seed * 7.31) * 4.0); vCell = (vec2(which, kind > 2.5 ? 1.0 : 0.0) + position.xy * 0.47 + 0.5) / vec2(4.0, 2.0);
    vec4 mvPosition = viewMatrix * vec4(at + (side * c.x + up * c.y) * r * 1.12 + f * r * (middle ? 0.62 : -0.30), 1.0); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tBlossom; uniform float uBright; varying vec3 vLight; varying vec2 vCell, vAt;
  void main() {
    vec4 t = texture2D(tBlossom, vCell); float a = clamp((t.a - 0.5) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0); if (a < 0.02) discard;
    float petals = max(1.0 + (t.r * t.r * 2.6 - 1.0) * 1.7, 0.10) * (1.12 - 0.34 * min(dot(vAt, vAt), 2.0)); // the picture holds square roots, 0.62 on average
    vec3 l = clamp(vLight, 0.0, 1.0); gl_FragColor = vec4(l * l * l * uBright * petals, a); // light stored as cube roots; cards smaller than a pixel give values beyond those of their corners
    #include <fog_fragment>
  }`;

let picture;
/** One mesh for a set of blossoms: { count, at, light, unit, origin } as in people.bin (people_pack.py) and details-stage.bin (export_details.mjs). */
export function createBlossoms({ count, at, light, unit, origin }, bright) {
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = count;
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
  const P = new Int16Array(at), L = new THREE.InstancedInterleavedBuffer(new Uint8Array(light), 20);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(P, 4)); 'ABCDE'.split('').forEach((k, i) => g.setAttribute(`a${k}`, new THREE.InterleavedBufferAttribute(L, 4, i * 4, true)));
  const box = new THREE.Box3(), v = new THREE.Vector3(), o = new THREE.Vector3(origin[0], origin[2], -origin[1]); for (let i = 0; i < count; i++) box.expandByPoint(v.set(P[i * 4], P[i * 4 + 2], -P[i * 4 + 1]).divideScalar(unit).add(o));
  g.boundingBox = box.expandByScalar(0.1); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const map = picture ??= texture(`${LIVE}surface/blossoms.webp`, { anisotropy: 4 }), mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: 'Blossoms', fog: true, alphaToCoverage: true, vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tBlossom: { value: map }, uBright: { value: bright * CONFIG.unit }, uUnit: { value: unit }, uOrigin: { value: o } },
  }));
  mesh.name = 'Blossoms'; mesh.matrixAutoUpdate = false; mesh.ready = map.ready;
  return mesh;
}
