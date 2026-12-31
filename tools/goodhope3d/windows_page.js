import * as THREE from 'three';
import { CONFIG, floorHeight } from '../../src/goodhope/config.js';
import { CLOTH_WHITE, MARGIN, OPENINGS, ROOM_WHITE, TILES } from '../../src/goodhope/windows.js';

/** Runs in the page of the live model (see windows.cjs): photographs every room from its windows, and the curtains. */
const PASS = (body) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tCube: { value: null }, tFlat: { value: null }, R: { value: new THREE.Vector3() }, I: { value: new THREE.Vector3() }, size: { value: 1 } }, vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `precision highp float; uniform samplerCube tCube; uniform sampler2D tFlat; uniform vec3 R, I; uniform float size; out vec4 c; ${body}` });
export async function capture(app, { room = 480, cloth = 192, level = 2, only = [] } = {}) { // only: numbers of the openings, none = all
  const { renderer, scene, tour } = app, [nx, ny] = TILES, dy = new THREE.Vector3(0, floorHeight(level), 0); await tour.need(); tour.setSun('day');
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), null), stage = new THREE.Scene(), flatCam = new THREE.Camera(); quad.frustumCulled = false; stage.add(quad);
  const fromCube = PASS(`void main() { vec3 s = vec3(0.0); for (int k = 0; k < 16; k++) { vec2 e = (gl_FragCoord.xy - 0.5 + (vec2(k % 4, k / 4) + 0.5) / 4.0) / size, p = (e - 0.004) / 0.992 * 2.0 - 1.0; vec3 d = vec3((p.x + p.y) * 0.5, (p.x - p.y) * 0.5, 0.0); d.z = max(1.0 - abs(d.x) - abs(d.y), 0.0); d = normalize(d); s += min(textureLod(tCube, R * d.x + vec3(0.0, d.y, 0.0) + I * d.z, 0.0).rgb, vec3(${(ROOM_WHITE * CONFIG.unit * 1.5).toFixed(6)})); } c = vec4(sqrt(clamp(s / 16.0 / ${(ROOM_WHITE * CONFIG.unit).toFixed(6)}, 0.0, 1.0)), 1.0); }`);
  const fromFlat = PASS(`void main() { vec4 s = vec4(0.0); for (int k = 0; k < 9; k++) s += textureLod(tFlat, (gl_FragCoord.xy - 0.5 + (vec2(k % 3, k / 3) + 0.5) / 3.0) / size, 0.0); s /= 9.0; c = vec4(sqrt(clamp(s.rgb / ${(CLOTH_WHITE * CONFIG.unit).toFixed(6)}, 0.0, 1.0)), s.a); }`);
  const cube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(0.02, 600, cube), sheet = new THREE.WebGLRenderTarget(cloth * 3, cloth * 3, { type: THREE.HalfFloatType, samples: 4 }), ortho = new THREE.OrthographicCamera();
  const out = { rooms: new Uint8Array(nx * room * ny * room * 4), cloth: new Uint8Array(nx * cloth * ny * cloth * 4) }, targets = { rooms: new THREE.WebGLRenderTarget(room, room), cloth: new THREE.WebGLRenderTarget(cloth, cloth) };
  const develop = (material, kind, size, n) => { quad.material = material; material.uniforms.size.value = size; renderer.setRenderTarget(targets[kind]); renderer.render(stage, flatCam); const px = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(targets[kind], 0, 0, size, size, px); const x0 = (n % nx) * size, y0 = Math.floor(n / nx) * size; for (let y = 0; y < size; y++) out[kind].set(px.subarray(y * size * 4, (y + 1) * size * 4), ((y0 + y) * nx * size + x0) * 4); };
  const dim = scene.fog.color.clone(), sky = app.lights.sky.uniforms.gain.value; scene.fog.color.setRGB(1, 1, 1); app.lights.sky.uniforms.gain.value = CONFIG.unit;
  let last = null;
  for (let n = 0; n < OPENINGS.length; n++) {
    if (only.length && !only.includes(n)) continue;
    const o = OPENINGS[n], up = o.flat < 4 ? level : o.room === 'lobby' ? 0 : 1, here = o.eye.clone().setY(o.eye.y + floorHeight(up));
    if (last !== o.flat) { await tour.room(o.flat, Object.keys(app.roomNames?.(o.flat) ?? {})[0], { level: up, seconds: 0 }); for (let i = 0; i < 9; i++) app.rooms.update(); if (app.glass.back) app.glass.back.visible = false; last = o.flat; scene.fog.color.setRGB(1, 1, 1); app.lights.sky.uniforms.gain.value = CONFIG.unit; }
    eye.position.copy(here); eye.update(renderer, scene); fromCube.uniforms.tCube.value = cube.texture; fromCube.uniforms.R.value.copy(o.right); fromCube.uniforms.I.value.copy(o.in); develop(fromCube, 'rooms', room, n);
    // the curtains alone, seen straight from outside
    const w = o.w + 2 * MARGIN, h = o.z1 - o.z0 + 0.2, hidden = [], keep = new Set(app.rooms.parts.filter((m) => /cloth|sheer/.test(m.material.name))), far = 30;
    scene.traverse((m) => { if ((m.isMesh || m.isPoints) && m.visible && !keep.has(m)) { m.visible = false; hidden.push(m); } });
    Object.assign(ortho, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: far - 0.20, far: far + 0.02 }); ortho.updateProjectionMatrix(); ortho.position.copy(here).addScaledVector(o.in, -far); ortho.up.set(0, 1, 0); ortho.lookAt(here); ortho.updateMatrixWorld(true);
    const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(sheet); renderer.clear(); renderer.render(scene, ortho); renderer.setClearColor(clear, alpha);
    for (const m of hidden) m.visible = true; fromFlat.uniforms.tFlat.value = sheet.texture; develop(fromFlat, 'cloth', cloth, n);
  }
  renderer.setRenderTarget(null); scene.fog.color.copy(dim); app.lights.sky.uniforms.gain.value = sky;
  const text = (a) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
  return { rooms: { size: [nx * room, ny * room], data: text(out.rooms) }, cloth: { size: [nx * cloth, ny * cloth], data: text(out.cloth) } };
}
