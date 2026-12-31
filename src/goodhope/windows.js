import * as THREE from 'three';
import { CONFIG, QUALITY, floorHeight } from './config.js';
import { DIR } from './files.js';
import { FLATS, SIDES, place, roomBoxes } from './plan.js';
import { texture } from '../hero/assets.js';

/**
 * What one sees through the windows from outside. The rooms themselves are only loaded when somebody goes in; until then
 * every opening shows a photograph of the finished room, taken in all directions from the middle of that opening
 * (tools/goodhope3d/windows.py). The line of sight is followed to the wall it meets, so the room behind the window moves
 * past correctly when one walks by. Curtains are a second picture, a hand's breadth behind the glass.
 */
export const TILES = [6, 5], ROOM_WHITE = 2, CLOTH_WHITE = 4, MARGIN = 0.16, INSIDE = 0.16;
const f = (n) => Number(n).toFixed(5), v3 = (a) => new THREE.Vector3(...a);

/** All openings of a storey: middle, size, where the glass is, the wall's inner face, the room behind. Heights above the floor. */
export const OPENINGS = (() => {
  const list = [], UP = new THREE.Vector3(0, 1, 0);
  const add = (flat, room, axis, a0, a1, z0, z1, glass, inner, box, at) => {
    const mid = (a0 + a1) / 2, to = axis === 'u' ? at(inner, mid) : at(mid, inner), pane = axis === 'u' ? at(glass, mid) : at(mid, glass), in_ = v3(to).sub(v3(pane)).setY(0).normalize(), right = new THREE.Vector3().crossVectors(in_, UP);
    list.push({ flat, room, w: a1 - a0, z0, z1, in: in_, right, pane: v3(pane).addScaledVector(in_, 0.035).setY((z0 + z1) / 2), eye: v3(to).addScaledVector(in_, INSIDE).setY((z0 + z1) / 2), wall: v3(to).setY(0), box: [v3(at(box[0], box[1])), v3(at(box[2], box[3])).setY(2.8)] });
  };
  FLATS.forEach(({ side }, n) => {
    const { b, door, window: win, bay } = SIDES[side], left = side === 'L', boxes = roomBoxes(n), at = (u, v) => place(n, u, v, 0, 0).map((x, i) => (i === 1 ? 0 : x));
    add(n, 'bedroom', 'u', 3.2, 4.62, 1.0, 2.24, 0.11, 0.15, boxes.bedroom, at); add(n, 'bedroom', 'v', 0.24, 1.18, 0, 2.18, 1.71, 1.82, boxes.bedroom, at); add(n, 'bedroom', 'v', 1.45, 2.74, 1.12, 2.27, 1.71, 1.82, boxes.bedroom, at);
    add(n, 'bedroom2', 'u', 0.42, 1.18, 0, 2.15, b + 0.06, b + 0.15, boxes.bedroom2, at); add(n, 'bedroom2', 'v', ...bay, 1.0, 2.13, 0.12, 0.22, boxes.bedroom2, at);
    add(n, left ? 'living' : 'kitchen', 'v', ...door, 0, 2.25, 2.8, 2.87, boxes[left ? 'living' : 'kitchen'], at); add(n, left ? 'kitchen' : 'living', 'v', ...win, 1.1, 2.25, 2.76, 2.87, boxes[left ? 'kitchen' : 'living'], at);
  });
  const at = (x, y) => [x, 0, -y]; // the ground floor's front door, and the lobby at the end of the passage one sees through its back door
  add(4, 'stairs', 'v', 14.37, 16.08, 0, 2.5, 1.66, 1.78, [12.6, 1.62, 16.24, 10.15], at); add(4, 'lobby', 'v', 15.4, 16.24, 0, 2.8, 10.14, 10.05, [12.17, 1.62, 16.24, 10.15], at);
  return list;
})();

export function createWindows({ cut }) {
  const small = QUALITY.fullPictures ? '' : '-small', options = { generateMipmaps: false, minFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace };
  const rooms = texture(`${DIR}windows${small}.webp`, options), cloth = texture(`${DIR}curtains${small}.webp`, { colorSpace: THREE.NoColorSpace });
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tRooms: { value: rooms }, tCloth: { value: cloth } };
  const material = new THREE.ShaderMaterial({
    name: 'Windows', fog: true, clipping: true, clippingPlanes: [cut], clipShadows: true, shadowSide: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      #include <clipping_planes_pars_vertex>
      attribute vec3 aMin, aMax; attribute vec4 aHow, aAt; // aMin.z: how much higher the pane's middle is than the camera was
      varying vec3 vP; varying vec2 vC; varying vec3 vMin, vMax, vR, vI; varying vec4 vHow, vAt;
      void main() {
        vec4 w = instanceMatrix * vec4(position, 1.0); vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vMin = aMin; vMax = aMax; vHow = aHow; vAt = aAt; vR = instanceMatrix[0].xyz / size.x; vI = instanceMatrix[2].xyz; vP = vec3(position.x * size.x, position.y * size.y + aMin.z, -aAt.x);
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      #include <clipping_planes_pars_fragment>
      uniform sampler2D tRooms, tCloth; varying vec3 vP, vMin, vMax, vR, vI; varying vec4 vHow, vAt; // vHow: picture, curtain picture (negative: mirrored), how far open, lamps; vAt: glass to eye, glass to curtain, size of the curtain picture
      vec2 tile(float n, vec2 e, float edge) { n = floor(n + 0.5); return (vec2(mod(n, ${f(TILES[0])}), floor(n / ${f(TILES[0])})) + clamp(e, edge, 1.0 - edge)) / vec2(${f(TILES[0])}, ${f(TILES[1])}); }
      void main() {
        #include <clipping_planes_fragment>
        vec3 D = normalize(vFogWorld - cameraPosition), d = vec3(dot(D, vR), D.y, dot(D, vI)); if (d.z < 0.02) d.z = 0.02;
        vec3 far = max((vMax - vP) / d, (vec3(vMin.xy, -9.0) - vP) / d), h = vP + d * min(min(far.x, far.y), far.z); h.z = max(h.z, 0.0); h /= abs(h.x) + abs(h.y) + h.z;
        vec3 c = textureLod(tRooms, tile(vHow.x, vec2(h.x + h.y, h.x - h.y) * 0.5 + 0.5, 0.016), 0.0).rgb; c *= c * ${f(ROOM_WHITE * CONFIG.unit)} * vHow.w;
        vec2 k = (vP.xy + d.xy / d.z * vAt.y) / vAt.zw * vec2(vHow.z, 1.0); if (vHow.y > -0.5) { k.x *= sign(vHow.y + 0.25); vec4 t = texture2D(tCloth, tile(vHow.y, k + 0.5, 0.02)); c = c * (1.0 - t.a) + t.rgb * t.rgb * ${f(CLOTH_WHITE * CONFIG.unit)}; }
        gl_FragColor = vec4(haze(c, vFogWorld) * fogColor, 1.0);
      }`,
  });
  // ---- one pane behind every window of the building ----
  const quad = new THREE.PlaneGeometry(1, 1), all = [], rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }; quad.deleteAttribute('normal'); quad.deleteAttribute('uv');
  OPENINGS.forEach((o, n) => {
    for (let level = 0; level < (o.flat === 4 ? 1 : 5); level++) {
      const low = level === 0 && o.z0 === 1 && o.w > 1.3 && o.room === 'bedroom' ? 0.18 : 0, z0 = o.z0 - low - 0.03, z1 = o.z1 + 0.04, w = o.w + 0.1, y = floorHeight(level), m = new THREE.Matrix4().makeBasis(o.right.clone().multiplyScalar(w), new THREE.Vector3(0, z1 - z0, 0), o.in).setPosition(o.pane.x, y + (z0 + z1) / 2, o.pane.z);
      const corners = o.box.map((b) => b.clone().sub(o.eye)), xs = corners.map((c) => c.dot(o.right)), zs = corners.map((c) => c.dot(o.in)), depth = o.eye.clone().sub(o.pane).dot(o.in); // all seen from the place of the photograph
      all.push({ level, lobby: o.flat === 4, m, min: [Math.min(...xs), -o.eye.y, (z0 + z1) / 2 - o.eye.y], max: [Math.max(...xs), 2.8 - o.eye.y, Math.max(...zs)], how: [n, o.flat === 4 ? -1 : n, 1.12 - 0.3 * rnd(n, level), 0.75 + 0.5 * rnd(level + 3, n)], at: [depth, depth - INSIDE + 0.07, o.w + 2 * MARGIN, o.z1 - o.z0 + 0.2] });
    }
  });
  const geometry = new THREE.InstancedBufferGeometry().copy(quad), mesh = new THREE.InstancedMesh(geometry, material, all.length); mesh.name = 'Windows'; mesh.frustumCulled = false; mesh.castShadow = true; // the building behind them is empty: without this the sun would shine in at the front and out at the back
  for (const [name, size] of [['aMin', 3], ['aMax', 3], ['aHow', 4], ['aAt', 4]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(all.length * size), size));
  /** Leave out the storey whose real rooms are on view. In the lobby these are not the flats, whose windows one sees from the back stairs. */
  function leaveOut(level, lobby = false) {
    const list = all.filter((p) => p.level !== level || (lobby && !p.lobby)); mesh.count = list.length;
    list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); geometry.attributes.aMin.setXYZ(i, ...p.min); geometry.attributes.aMax.setXYZ(i, ...p.max); geometry.attributes.aHow.setXYZW(i, ...p.how); geometry.attributes.aAt.setXYZW(i, ...p.at); });
    mesh.instanceMatrix.needsUpdate = true; for (const k of ['aMin', 'aMax', 'aHow', 'aAt']) geometry.attributes[k].needsUpdate = true;
  }
  leaveOut(null);
  const ready = Promise.all([rooms.ready, cloth.ready]).catch(() => { mesh.visible = false; }); // without its pictures (before they are taken) the building is simply hollow
  return { mesh, uniforms, leaveOut, ready };
}
