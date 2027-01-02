import * as THREE from 'three';
import { isEmpty } from '../hero/prepare.js';
import { QUALITY } from './config.js';
import { LOBBY, PLAN_GLSL, ROOMS, place, roomBoxes } from './plan.js';

/**
 * What floors, tiles and mirrors in the rooms reflect. The room itself is photographed once in all directions from its
 * middle (in the visitor's browser, when a flat is entered), blurred for rough surfaces and kept in one picture; a
 * reflected ray is followed to the wall it meets and looked up there, so windows and lamps stand in the right place.
 */
const ATLAS = 1024, LEVELS = [0, 0.12, 0.25, 0.45, 0.8], N = 8;

export const REFLECTION_GLSL = /* glsl */`
  ${PLAN_GLSL}
  uniform sampler2D tRooms; uniform vec4 uRoomMid[${N}]; uniform vec3 uRoomMin[${N}], uRoomMax[${N}]; uniform float uFlat;
  vec2 octa(vec3 d) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 q = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0); return q * 0.5 + 0.5; }
  vec3 roomTile(int room, vec2 e, int level) {
    vec2 at = vec2(float(room - room / 2 * 2) * 512.0, float(room / 2) * 256.0); float n = 256.0;
    if (level > 0) { int k = level - 1; at += vec2(256.0 + float(k - k / 2 * 2) * 128.0, float(k / 2) * 128.0); n = 128.0; }
    return textureLod(tRooms, (at + 0.5 + e * (n - 1.0)) / ${ATLAS.toFixed(1)}, 0.0).rgb;
  }
  vec3 roomSeen(int room, vec3 d, float rough) {
    vec2 e = octa(normalize(d));
    if (rough < ${LEVELS[1]}) return mix(roomTile(room, e, 0), roomTile(room, e, 1), rough / ${LEVELS[1]}); if (rough < ${LEVELS[2]}) return mix(roomTile(room, e, 1), roomTile(room, e, 2), (rough - ${LEVELS[1]}) / ${(LEVELS[2] - LEVELS[1]).toFixed(3)});
    if (rough < ${LEVELS[3]}) return mix(roomTile(room, e, 2), roomTile(room, e, 3), (rough - ${LEVELS[2]}) / ${(LEVELS[3] - LEVELS[2]).toFixed(3)}); return mix(roomTile(room, e, 3), roomTile(room, e, 4), min((rough - ${LEVELS[3]}) / ${(LEVELS[4] - LEVELS[3]).toFixed(3)}, 1.0));
  }
  /** light from direction r at p, for a surface with normal n whose stored light is l; without a photograph: a room as bright as the surface itself */
  vec3 roomView(vec3 p, vec3 n, vec3 r, float rough, vec3 l) {
    vec4 q = inFlat(p + n * 0.08); int k = roomAt(q); // a little in front: doors stand right on the border between two rooms
    if (k > 7 || abs(q.z - uFlat) > 0.5 || uRoomMid[k].w < 0.5) return l * 0.85;
    vec3 o = clamp(p, uRoomMin[k] + 0.01, uRoomMax[k] - 0.01), i = 1.0 / (r + vec3(equal(r, vec3(0.0))) * 1e-5), m = max((uRoomMax[k] - o) * i, (uRoomMin[k] - o) * i); vec3 d = o + r * min(min(m.x, m.y), m.z) - uRoomMid[k].xyz;
    vec3 near = roomTile(k, octa(n), 4); float shade = clamp(dot(l, vec3(0.3, 0.5, 0.2)) / max(dot(near, vec3(0.3, 0.5, 0.2)), 1e-5) * 1.15, 0.0, 1.0); // corners that get little light mirror little of it
    return roomSeen(k, d, rough) * mix(shade, 1.0, 0.25 + 0.6 * (1.0 - smoothstep(0.05, 0.3, rough)));
  }`;

const FILTER = /* glsl */`
  precision highp float; uniform samplerCube tCube; uniform vec4 uTile; uniform float uRough, uFace; out vec4 colour; // uTile: corner, size
  vec3 from(vec2 e) { e = e * 2.0 - 1.0; vec3 d = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (d.y < 0.0) d.xz = (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0); return normalize(d); }
  vec3 look(vec3 d, float lod) { return min(textureLod(tCube, d, lod).rgb, vec3(400.0)); }
  void main() {
    vec3 n = from((gl_FragCoord.xy - uTile.xy - 0.5) / (uTile.z - 1.0)); if (uRough < 0.01) { colour = vec4(look(n, 0.0), 1.0); return; }
    vec3 h = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), t = normalize(cross(h, n)), b = cross(n, t), sum = vec3(0.0); float a = uRough * uRough, a2 = a * a, w = 0.0;
    for (int i = 0; i < 48; i++) { // directions a surface this rough reflects, seen straight on
      float u = (float(i) + 0.5) / 48.0, f = float(i) * 2.39996323, c = sqrt((1.0 - u) / (1.0 + (a2 - 1.0) * u)), s = sqrt(1.0 - c * c); vec3 m = normalize(t * cos(f) * s + b * sin(f) * s + n * c), l = reflect(-n, m); float nl = dot(n, l); if (nl <= 0.0) continue;
      float d = c * c * (a2 - 1.0) + 1.0, pdf = a2 / (3.14159265 * d * d) * 0.25, lod = max(0.0, 0.5 * log2(1.0 / (48.0 * pdf) / (12.5663706 / (6.0 * uFace * uFace))) + 0.6); sum += look(l, lod) * nl; w += nl;
    }
    colour = vec4(sum / max(w, 1e-4), 1.0);
  }`;

/** `leaveOut`: groups without which a photograph is taken, `outside(eye, draw, all)`: see outlook.js. */
export function createReflections({ renderer, scene, sky, leaveOut = [], outside = (eye, draw) => draw() }) {
  const face = QUALITY.fullPictures ? 256 : 128;
  const atlas = new THREE.WebGLRenderTarget(ATLAS, ATLAS, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const cube = new THREE.WebGLCubeRenderTarget(face, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), eye = new THREE.CubeCamera(0.05, 4000, cube); eye.layers.enable(2); // the trees outside, see hero/scene.js
  const fill = (make) => Array.from({ length: N }, make);
  const uniforms = { tRooms: { value: atlas.texture }, uRoomMid: { value: fill(() => new THREE.Vector4(0, 0, 0, 0)) }, uRoomMin: { value: fill(() => new THREE.Vector3()) }, uRoomMax: { value: fill(() => new THREE.Vector3()) }, uFlat: { value: -1 } };
  const filter = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { tCube: { value: cube.texture }, uTile: { value: new THREE.Vector4() }, uRough: { value: 0 }, uFace: { value: face } }, vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FILTER, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), filter), flat = new THREE.Scene(), cam = new THREE.Camera(); quad.frustumCulled = false; flat.add(quad);
  let todo = [], side = 0, visit = 0, tries = 8; const black = new THREE.Color(0, 0, 0), dim = new THREE.Color();

  /** One of the six pictures that together show a room in all directions. */
  function look(k, i) {
    const before = renderer.getRenderTarget(), sun = sky.uniforms.sun.value, gain = sky.uniforms.gain.value; dim.copy(scene.fog.color);
    sky.uniforms.sun.value = black; sky.uniforms.gain.value = api.gain; scene.fog.color.setRGB(1, 1, 1); // the outside at its real brightness, without the sun's disc (the sun has its own glint)
    const shown = leaveOut.filter((o) => o.visible); for (const o of shown) o.visible = false;
    if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); }
    eye.position.copy(uniforms.uRoomMid.value[k]); eye.updateMatrixWorld(true); cube.texture.generateMipmaps = i === 5; renderer.setRenderTarget(cube, i); outside(eye, () => renderer.render(scene, eye.children[i]), true); renderer.setRenderTarget(before);
    for (const o of shown) o.visible = true; sky.uniforms.sun.value = sun; sky.uniforms.gain.value = gain; scene.fog.color.copy(dim);
  }
  /** Puts them into the picture that the rooms look things up in, sharp and blurred. */
  function keep(k) {
    const before = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false;
    LEVELS.forEach((r, n) => {
      const size = n ? 128 : 256, x = (k % 2) * 512 + (n ? 256 + ((n - 1) % 2) * 128 : 0), y = Math.floor(k / 2) * 256 + (n ? Math.floor((n - 1) / 2) * 128 : 0);
      filter.uniforms.uTile.value.set(x, y, size, size); filter.uniforms.uRough.value = r; atlas.viewport.set(x, y, size, size); atlas.scissor.set(x, y, size, size); atlas.scissorTest = true; renderer.setRenderTarget(atlas); renderer.render(flat, cam);
    });
    renderer.autoClear = auto; renderer.setRenderTarget(before); uniforms.uRoomMid.value[k].w = 1;
    const now = visit; isEmpty(renderer, atlas, { x: (k % 2) * 512, y: Math.floor(k / 2) * 256 + 128, width: 256 }).then((lost) => { if (lost && now === visit && tries > 0) { tries--; photograph(k); } });
  }
  const photograph = (k) => { for (let i = 0; i < 6; i++) { look(k, i); renderer.getContext().flush(); } keep(k); }; // handed over one by one: Windows takes a graphics card away that is busy with one piece of work for two seconds

  const api = {
    uniforms, gain: sky.uniforms.gain.value,
    /** A flat (or the lobby) on a floor is entered: photograph its rooms, the one the visitor is in first. */
    enter(flatNo, level, first) {
      uniforms.uFlat.value = flatNo; for (const m of uniforms.uRoomMid.value) m.w = 0; todo = []; side = 0; visit++;
      for (const [name, [u0, v0, u1, v1]] of Object.entries(roomBoxes(flatNo))) {
        const k = ROOMS.indexOf(name), a = place(flatNo, u0, v0, 0, level), b = place(flatNo, u1, v1, 2.8, level), lo = a.map((v, i) => Math.min(v, b[i])), hi = a.map((v, i) => Math.max(v, b[i]));
        uniforms.uRoomMin.value[k].fromArray(lo); uniforms.uRoomMax.value[k].fromArray(hi); uniforms.uRoomMid.value[k].set((lo[0] + hi[0]) / 2, lo[1] + 1.4, (lo[2] + hi[2]) / 2, 0); if (name === first) todo.unshift(k); else todo.push(k);
      }
      if (first && ROOMS.indexOf(first) >= 0) photograph(todo.shift());
    },
    leave() { todo = []; side = 0; visit++; uniforms.uFlat.value = -1; },
    /** The other rooms follow while the visitor looks round: one direction per frame. */
    update() { if (todo.length) { look(todo[0], side++); if (side === 6) { side = 0; keep(todo.shift()); } } return todo.length; },
    /** Are there any left? */
    get waiting() { return todo.length > 0; },
    again(name) { const k = ROOMS.indexOf(name); if (k >= 0) photograph(k); },
    order: (prepare) => prepare.order([quad], { target: atlas, within: flat }), // see hero/prepare.js
  };
  return api;
}
export { LOBBY };
