import * as THREE from 'three';

/** White rings on the ground: places a visitor can step to. Drawn in the scene, so walls and plants hide them properly. */
const MOST = 28;

export function createRings({ scene, renderer }) {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), strength = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1); geometry.setAttribute('strength', strength);
  const material = new THREE.ShaderMaterial({
    name: 'Rings', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { bright: { value: 1 } },
    vertexShader: 'attribute float strength; varying vec2 p; varying float s; void main() { p = position.xz; s = strength; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float bright; varying vec2 p; varying float s;
      float band(float d, float a, float b) { float w = fwidth(d) + 0.004; return smoothstep(a - w, a + w, d) * (1.0 - smoothstep(b - w, b + w, d)); }
      void main() {
        float d = length(p), line = band(d, 0.72, 0.78), dot_ = 1.0 - smoothstep(0.17 - fwidth(d), 0.17 + fwidth(d), d), fill = 1.0 - smoothstep(0.70, 0.74, d), halo = band(d, 0.78, 0.96);
        float a = max(max(line * 0.95, dot_ * 0.95), max(fill * 0.26, halo * 0.18)) * min(s, 1.0); if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.91, 0.79, 0.65), vec3(1.0), max(line, dot_)) * bright * (0.75 + 0.45 * max(0.0, s - 1.0)), a);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, MOST); mesh.name = 'Rings'; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.count = 0; scene.add(mesh);
  let spots = []; const m = new THREE.Matrix4(), p = new THREE.Vector3(), hover = { x: 0, y: 0, z: 0, size: 0.4, on: false }; let over = null, on = true;

  /** list of { x, y, z, size, ... } in three.js axes; size = radius in metres */
  function set(list) { spots = list.slice(0, MOST - 1); over = null; }
  /** a ring that follows the mouse; null = none */
  function follow(at, size) { hover.on = !!at; if (at) Object.assign(hover, at, { size }); }

  /** `from` = where the visitor stands: rings right under the feet and far away fade out. */
  function update(from, far) {
    material.uniforms.bright.value = 2.6 / renderer.toneMappingExposure; let n = 0;
    const put = (s, strong) => { mesh.setMatrixAt(n, m.makeScale(s.size, 1, s.size).setPosition(s.x, s.y + 0.02, s.z)); strength.array[n++] = strong; };
    for (const s of spots) { const d = Math.hypot(s.x - from.x, s.z - from.z), k = Math.min(1, Math.max(0, (d - 0.9) / 0.6)) * Math.min(1, Math.max(0, (far - d) / (far * 0.2))); s.seen = k > 0.3; if (k > 0.01) put(s, k + (s === over ? 1 : 0)); }
    if (hover.on && !over) put(hover, 0.55); mesh.count = n; mesh.visible = on && n > 0; mesh.instanceMatrix.needsUpdate = strength.needsUpdate = true;
  }
  /** the ring under a point of the screen (-1..1), or null */
  function pick(x, y, camera, aspect) {
    let best = null, d0 = 1; for (const s of spots) {
      if (!s.seen) continue; p.set(s.x, s.y, s.z).project(camera); if (p.z > 1) continue; const cx = p.x, cy = p.y; p.set(s.x, s.y, s.z).applyMatrix4(camera.matrixWorldInverse); const r = (s.size * camera.projectionMatrix.elements[5]) / -p.z, flat = Math.max(0.3, Math.abs(camera.position.y - s.y) / Math.max(0.5, camera.position.distanceTo(p.set(s.x, s.y, s.z))));
      const d = Math.hypot(((x - cx) * aspect) / (r * 1.15), (y - cy) / (r * flat * 1.3)); if (d < d0) { d0 = d; best = s; }
    } return best;
  }
  return { mesh, set, follow, update, pick, /** hidden together with the labels */ show(v) { on = v; mesh.visible = v && mesh.count > 0; }, highlight(s) { over = s; }, get spots() { return spots; } };
}
