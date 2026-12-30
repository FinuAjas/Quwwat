import * as THREE from 'three';
import { CONFIG } from './config.js';
import { LIVE, bytes } from './prefetch.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

/** 5-tap moving average, repeated — takes the grid steps out of sampled heights and speeds. */
function blur(arr, passes) {
  const n = arr.length, tmp = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -2; k <= 2; k++) s += arr[Math.min(n - 1, Math.max(0, i + k))];
      tmp[i] = s / 5;
    }
    arr.set(tmp);
  }
}

/**
 * A few cars driving the access road: in through the south gate, up the hairpin, once round the ring
 * road and out again on the other side of the road (left-hand traffic).
 *
 * The route is sampled once: lane position, road height (from the terrain, so it works on any model) and
 * a speed that drops in bends. Every car is the same function of time, offset from the others, so cars
 * never catch each other. The scene's shadow map is static, so each car brings its own shadow (see cars.js).
 */
export function createTraffic(scene, cars, heightAt) {
  const T = CONFIG.traffic;
  if (!T?.count || reducedMotion) return { update() {} };

  // ---- route: in → loop → back out (mirrored), as one smooth centre line ----
  const way = [...T.inbound, ...T.loop, ...T.inbound.slice().reverse()];
  const curve = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = Math.ceil(curve.getLength() / 1.5);
  const px = new Float32Array(n + 1), py = new Float32Array(n + 1), pz = new Float32Array(n + 1);
  const lane = new Float32Array(n + 1), speed = new Float32Array(n + 1), time = new Float32Array(n + 1), dist = new Float32Array(n + 1);
  const pts = [], tangents = [];
  for (let i = 0; i <= n; i++) { pts.push(curve.getPointAt(i / n)); tangents.push(curve.getTangentAt(i / n)); }
  // Signed bend between the directions a few samples either side (radians per metre; negative = left turn).
  const bendAt = (dir, i, metres) => {
    const a = dir(Math.max(0, i - 3)), b = dir(Math.min(n, i + 3));
    return (Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) / metres;
  };
  // Keep left, but drift to the middle of the road on tight left turns (hairpin, junctions) like a real driver —
  // holding the lane there would pivot the car almost on the spot.
  for (let i = 0; i <= n; i++) {
    const bend = bendAt((k) => tangents[k], i, 9);
    lane[i] = T.lane * (bend < 0 ? smooth(5, 16, -1 / bend) : 1);
  }
  blur(lane, 4);
  for (let i = 0; i <= n; i++) {
    px[i] = pts[i].x + tangents[i].z * lane[i]; pz[i] = pts[i].z - tangents[i].x * lane[i]; // left of the direction of travel
    py[i] = heightAt(pts[i].x, pts[i].z);                                                  // roads are level across: use the centre line
  }
  blur(px, 2); blur(pz, 2); blur(py, 3);
  // Speed along the driven line: lateral acceleration capped at ~2 m/s², so cars slow into bends.
  for (let i = 1; i <= n; i++) dist[i] = dist[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  const seg = { x: 0, z: 0 }, seg2 = { x: 0, z: 0 };
  const dirAt = (out) => (k) => { const j = Math.min(n - 1, k); out.x = px[j + 1] - px[j]; out.z = pz[j + 1] - pz[j]; return out; };
  for (let i = 0; i <= n; i++) {
    const a = dirAt(seg)(Math.max(0, i - 3)), b = dirAt(seg2)(Math.min(n, i + 3));
    const metres = Math.max(1, dist[Math.min(n, i + 3)] - dist[Math.max(0, i - 3)]);
    const bend = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) / metres;
    speed[i] = THREE.MathUtils.clamp(Math.sqrt(2 / Math.max(bend, 1e-4)), T.cornerSpeed, T.speed);
  }
  blur(speed, 6);
  for (let i = 1; i <= n; i++) time[i] = time[i - 1] + (2 * (dist[i] - dist[i - 1])) / (speed[i] + speed[i - 1]);
  const length = dist[n], lap = time[n];

  // ---- the cars ----
  const group = new THREE.Group();
  group.name = 'Traffic';
  const list = Array.from({ length: T.count }, (_, i) => {
    const car = cars.moving(...T.cars[i % T.cars.length]);
    car.rotation.order = 'YXZ';
    group.add(car);
    return { car, offset: (i / T.count + (i % 2) * 0.04) * lap };
  });
  scene.add(group);

  function update(t) {
    for (const c of list) {
      const tt = (t + c.offset) % lap;
      let lo = 0, hi = n; // last sample at or before tt
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (time[mid] <= tt) lo = mid; else hi = mid; }
      const k = (tt - time[lo]) / (time[hi] - time[lo]);
      const dx = px[hi] - px[lo], dy = py[hi] - py[lo], dz = pz[hi] - pz[lo];
      c.car.position.set(px[lo] + dx * k, py[lo] + dy * k + 0.02, pz[lo] + dz * k);
      const yaw = Math.atan2(dx, dz);
      c.car.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), yaw, 0);
      // cars grow in / out over a few metres at the gate, where the road leaves the model
      const d = dist[lo] + (dist[hi] - dist[lo]) * k;
      const s = smooth(0, 7, d) * smooth(0, 7, length - d);
      c.car.userData.drive(d);
      c.car.visible = s > 0.01;
      c.car.scale.setScalar(Math.max(s, 0.01));
    }
  }
  update(0);
  return { group, update, length, lap };
}

/**
 * A loose flock of egrets circling over the hill (or several, evenly spread over the circle: `flocks` = birds in each). One sculpted bird (feathers, long neck, trailing legs) in three wing
 * positions; the vertex shader glides from one to the next, so the wings beat and bend.
 * birds.bin: vertices n, triangles m; per vertex 9 x int16 (middle position, then two bends; metres x 16000); 3 bytes
 * colour (square root); triangles. The bird faces +x, z is up.
 */
export async function createBirds(scene, sunDir) {
  const B = CONFIG.birds;
  if (!B?.count) return { update() {} };
  const data = await bytes(`${LIVE}birds.bin`), [n, m] = new Uint32Array(data, 0, 2), p = new Int16Array(data, 8, n * 9), col = new Uint8Array(data, 8 + n * 18, n * 3), at = 8 + n * 21 + ((4 - ((n * 21) % 4)) % 4);
  const geo = new THREE.BufferGeometry(), part = (k) => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) a[i * 3 + j] = p[i * 9 + k * 3 + j] / 16000; return new THREE.BufferAttribute(a, 3); };
  geo.setAttribute('position', part(0)); geo.setAttribute('aBeat', part(1)); geo.setAttribute('aBend', part(2)); geo.setAttribute('aTone', new THREE.BufferAttribute(col, 3, true)); geo.setIndex(new THREE.BufferAttribute(new Uint16Array(data, at, m * 3), 1));
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(B.count), 1).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFlap', flap);
  const material = new THREE.ShaderMaterial({
    name: 'Birds', fog: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: sunDir }, uLight: { value: new THREE.Color(...CONFIG.sun.color).multiplyScalar(CONFIG.sun.intensity / Math.PI) } },
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      attribute vec3 aBeat, aBend, aTone; attribute float aFlap; varying vec3 vTone;
      void main() {
        vec3 q = position + aBeat * aFlap + aBend * aFlap * aFlap; vTone = aTone * aTone;
        vec4 mvPosition = viewMatrix * instanceMatrix * vec4(q.x, q.z, -q.y, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSun, uLight; varying vec3 vTone;
      void main() {
        vec3 n = normalize(cross(dFdx(vFogWorld), dFdy(vFogWorld))); if (dot(n, cameraPosition - vFogWorld) < 0.0) n = -n;
        float nl = dot(n, uSun); // feathers let part of the light through
        gl_FragColor = vec4(vTone * (uLight * (max(nl, 0.0) * 0.8 + max(-nl, 0.0) * 0.35) + mix(vec3(0.030, 0.032, 0.022), vec3(0.075, 0.085, 0.105), n.y * 0.5 + 0.5)), 1.0);
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, material, B.count);
  mesh.name = 'Birds'; mesh.frustumCulled = false; scene.add(mesh);

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), [cx, cz] = B.centre, [rx, rz] = B.radius;
  const { flocks = [B.count], gap = 1, spread = 1, wander = 0 } = B, place = flocks.flatMap((n, k) => Array.from({ length: n }, (_, i) => [i, (k / flocks.length) * Math.PI * 2]));
  const birds = place.map(([i, start]) => ({
    lag: start + (i * 0.028 + rnd() * 0.014) * gap,                  // position along the path (radians behind the leader)
    side: (i % 2 ? 1 : -1) * (1.5 + i * 1.9 + rnd() * 2.5) * spread, // loose V: metres left / right of the path
    lift: rnd() * 5 - 2.5, phase: rnd() * 6.28, rate: 13 + rnd() * 2.5, rest: rnd() * 6.28,
  }));
  const w = B.speed / ((rx + rz) / 2), M = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), v = new THREE.Vector3(), size = new THREE.Vector3().setScalar(B.size);
  function update(t) {
    if (reducedMotion) t = 4;
    birds.forEach((b, i) => {
      const a = t * w - b.lag, ca = Math.cos(a), sa = Math.sin(a); // oval path; the bird looks along its tangent
      let fx = -sa * rx, fz = ca * rz; const l = Math.hypot(fx, fz); fx /= l; fz /= l;
      const beat = smooth(-0.55, -0.25, Math.sin(t * 0.55 + b.rest)), s = Math.sin(t * b.rate + b.phase); // now and then a short glide
      flap.array[i] = s * beat - 0.12 * (1 - beat);
      v.set(cx + ca * rx - fz * b.side + wander * Math.sin(t * 0.043), B.height + b.lift + Math.sin(t * 0.5 + b.phase) * 1.5 - s * beat * 0.05, cz + sa * rz + fx * b.side + wander * 0.8 * Math.sin(t * 0.031 + 1));
      e.set(-0.16, Math.atan2(-fz, fx), 0.03); // leaning into the turn
      M.compose(v, q.setFromEuler(e), size); mesh.setMatrixAt(i, M);
    });
    mesh.instanceMatrix.needsUpdate = flap.needsUpdate = true;
  }
  update(0);
  return { mesh, update };
}
