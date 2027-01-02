import * as THREE from 'three';
import { QUALITY } from './config.js';
import { createSights } from './sight.js';

/**
 * Real mirrors: wardrobe doors, the mirrors over the wash basins, and polished level surfaces (granite worktops, the
 * lobby's floor). What they show is drawn a second time, from the visitor's place as seen in the mirror; only for the one
 * that fills most of the view, and without the garden's details. A mirror that a wall or a cupboard hides is left out (sight.js).
 */
export const MIRROR_GLSL = /* glsl */`
  uniform sampler2D tMirror; uniform mat4 uMirrorView; uniform vec4 uMirrorPlane;
  bool inMirror(vec3 p, vec3 n, out vec3 seen) { if (uMirrorPlane.w > 9000.0 || abs(dot(p, uMirrorPlane.xyz) - uMirrorPlane.w) > 0.02 || dot(n, uMirrorPlane.xyz) < 0.9) return false; vec4 q = uMirrorView * vec4(p, 1.0); seen = texture2D(tMirror, q.xy / q.w).rgb; return true; }
  bool onPolished(vec3 p, float soft, out vec3 seen) { // the same for a polished surface that one looks down on, a little blurred
    vec3 a; p.y += 0.004; /* walls end a hair above the floor: do not look through under them */ if (!inMirror(p, vec3(0.0, 1.0, 0.0), a)) return false; vec4 q = uMirrorView * vec4(p, 1.0); vec2 u = q.xy / q.w; float s = soft * 0.02;
    seen = a * 0.28 + 0.18 * (texture2D(tMirror, u + vec2(s, s * 0.6)).rgb + texture2D(tMirror, u + vec2(-s * 0.6, s)).rgb + texture2D(tMirror, u + vec2(-s, -s * 0.6)).rgb + texture2D(tMirror, u + vec2(s * 0.6, -s)).rgb); return true;
  }`;

const FRONT = 0.006; // how far in front of a mirror one looks whether it can be seen
/** The mirrors among the glass of the rooms: { zone, box, normal, offset, corners } in the coordinates of the storey. */
function find(meshes, id) {
  const list = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const mesh of meshes) {
    const { position, info } = mesh.geometry.attributes, ix = mesh.geometry.index.array, s = mesh.scale.x;
    for (let i = 0; i < ix.length; i += 3) {
      if (info.array[ix[i] * 4 + 2] !== id) continue;
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, ix[i + k]).multiplyScalar(s).add(mesh.position));
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)); if (n.length() < 0.01) continue; n.normalize(); if (Math.abs(n.y) > 0.1) continue;
      const w = n.dot(a), near = list.find((m) => m.zone === mesh.userData.zone && m.normal.dot(n) > 0.99 && Math.abs(m.offset - w) < 0.01 && m.box.distanceToPoint(a) < 0.3) ?? (list.push({ zone: mesh.userData.zone, normal: n.clone(), offset: w, box: new THREE.Box3(), corners: [] }), list[list.length - 1]);
      for (const p of [a, b, c]) { near.box.expandByPoint(p); near.corners.push(...p.clone().addScaledVector(n, FRONT).toArray()); }
    }
  }
  return list.filter((m) => m.box.getSize(a).length() > 0.5);
}

/** Level polished surfaces: `tops` = [{ id, height }], the material and its height above the floor. */
function findTops(meshes, tops) {
  const list = [], p = [0, 1, 2].map(() => new THREE.Vector3());
  for (const mesh of meshes) {
    const { position, info } = mesh.geometry.attributes, ix = mesh.geometry.index.array, s = mesh.scale.x;
    for (let i = 0; i < ix.length; i += 3) {
      const top = tops.find((t) => t.id === info.array[ix[i] * 4 + 2]); if (!top) continue; p.forEach((v, k) => v.fromBufferAttribute(position, ix[i + k]).multiplyScalar(s).add(mesh.position)); if (p.some((v) => Math.abs(v.y - top.height) > 0.004)) continue;
      const near = list.find((m) => m.zone === mesh.userData.zone && m.offset === top.height) ?? (list.push({ zone: mesh.userData.zone, normal: new THREE.Vector3(0, 1, 0), offset: top.height, level: true, reach: top.reach, box: new THREE.Box3(), corners: [] }), list[list.length - 1]);
      for (const v of p) { near.box.expandByPoint(v); near.corners.push(v.x, v.y + FRONT, v.z); }
    }
  }
  return list;
}

export function createMirrors({ renderer, scene, camera, post, group, meshes, id, solid = [], tops = [], leaveOut = [], outside = (eye, draw) => draw() }) {
  const list = [...find(meshes, id), ...findTops(solid, tops)], sights = createSights({ renderer, camera, group }), target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: QUALITY.fullPictures ? 4 : 2 }), eye = new THREE.PerspectiveCamera(); eye.layers.enable(2); // the trees outside, see hero/scene.js
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; // while the mirror's picture is drawn, nothing may read from it
  const uniforms = { tMirror: { value: target.texture }, uMirrorView: { value: new THREE.Matrix4() }, uMirrorPlane: { value: new THREE.Vector4(0, 0, 0, 9999) } };
  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), at = new THREE.Vector3(), up = new THREE.Vector3(), box = new THREE.Box3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(); let turn = 0;
  for (const m of list) m.sight = sights.add(m.corners);
  function choose(zone) {
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let best = null, most = 0.02;
    for (const m of list) {
      if (m.zone !== zone || !m.sight.seen) continue; const front = m.normal.dot(v.copy(camera.position).sub(group.position)) - m.offset; if (front < 0.02) continue; box.copy(m.box).translate(group.position); if (!frustum.intersectsBox(box)) continue;
      if (m.reach && box.distanceToPoint(camera.position) > m.reach) continue; const d = box.distanceToPoint(camera.position) + 0.3, share = (box.getSize(v).length() * front) / d ** 3; if (share > most) { most = share; best = m; }
    }
    return best;
  }
  return {
    uniforms, list,
    /** The visitor comes into a flat, or leaves (null). */
    enter(zone) { for (const m of list) m.sight.mesh.visible = m.zone === zone; },
    update(zone) {
      camera.updateMatrixWorld(); sights.look(); const m = choose(zone); if (!m) { uniforms.uMirrorPlane.value.w = 9999; return; }
      const offset = m.offset + m.normal.dot(group.position), same = uniforms.uMirrorPlane.value.w === offset; uniforms.uMirrorPlane.value.set(m.normal.x, m.normal.y, m.normal.z, offset); if (same && !QUALITY.fullPictures && turn++ % 3) return; // phones: every third picture
      // the visitor's eye, mirrored
      const mirrored = (p) => p.addScaledVector(m.normal, -2 * (m.normal.dot(p) - offset)); mirrored(eye.position.copy(camera.position)); camera.getWorldDirection(at).add(camera.position); mirrored(at); up.set(0, 1, 0).applyQuaternion(camera.quaternion); up.addScaledVector(m.normal, -2 * up.dot(m.normal));
      eye.up.copy(up); eye.lookAt(at); eye.near = camera.near; eye.far = camera.far; eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
      uniforms.uMirrorView.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      // nothing between that eye and the mirror may be drawn: the mirror itself becomes the near end of the view
      plane.setFromNormalAndCoplanarPoint(m.normal, v.copy(m.normal).multiplyScalar(offset + (m.level ? 0.0008 : 0.004))).applyMatrix4(eye.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const [w, h] = [post.picture.width, post.picture.height].map((n) => Math.max(1, Math.round(n * (QUALITY.fullPictures ? 0.75 : 0.5)))); if (target.width !== w || target.height !== h) target.setSize(w, h);
      const shown = leaveOut.filter((o) => o.visible), before = renderer.getRenderTarget(); for (const o of shown) o.visible = false; const plane0 = uniforms.uMirrorPlane.value.w; uniforms.uMirrorPlane.value.w = 9999; uniforms.tMirror.value = blank;
      renderer.setRenderTarget(target); renderer.clear(); outside(eye, () => renderer.render(scene, eye)); renderer.setRenderTarget(before); uniforms.uMirrorPlane.value.w = plane0; uniforms.tMirror.value = target.texture; for (const o of shown) o.visible = true;
    },
  };
}
