import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { SQUEEZE } from './post.js';
import { container, unpack } from './packed.js';

/**
 * Everybody on the site - the wedding in the amphitheatre, children and parents at the play area, people by the pool, on
 * the benches and in the driveway - and the garlands, cloth and string lights of the wedding stage and the pool.
 *
 * A body is shared by everyone who strikes the same pose. Each person has a set of colours of their own: skin, hair and
 * clothes times the light that falls on them right where they are, path-traced offline (tools/live3d). So nothing here is
 * lit by the scene's sun, and whoever stands in the shade of a tree or of a neighbour really is in the shade.
 *
 * Three levels of detail: `people.bin` has the middle and the far one for every device, `people-near.bin` the full one,
 * which desktops fetch once the scene is on screen, phones when the camera gets near somebody. People are drawn in groups
 * of about ten that share a level.
 */
const K = CONFIG.unit;
const REACH = [QUALITY.nearPeople, QUALITY.fine ? 75 : 55]; // metres from the camera: full detail nearer than the first, far detail beyond the second
const FETCH = 11; // phones fetch the full detail this many metres before they need it
const CLAPS = 1.7; // per second
const ZONES = { play: 'recreation-zone', swing0: 'recreation-zone', swing1: 'recreation-zone', riders: 'recreation-zone', wedding: 'amphitheater', decor: 'amphitheater', pool: 'swimming-pool', prayer: 'prayer-hall' };
const RIDES = { swing0: 'Play_Swing_0', swing1: 'Play_Swing_1', riders: 'Play_Roundabout' }; // groups that move with a part of the playground
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 aLight, aMove; uniform vec2 uTime; varying vec3 vLight; varying float vAway;
  void main() {
    // hands of the clapping guests (aMove.w > 0), or a slight shift of the weight from one foot to the other
    float turn = abs(aMove.w) * 6.2832, k = aMove.w > 0.0 ? 0.5 - 0.5 * cos(uTime.x * ${(CLAPS * 2 * Math.PI).toFixed(4)} + turn) : sin(uTime.x * 0.9 + turn) * 0.6 + sin(uTime.x * 0.53 + turn * 3.0) * 0.4;
    vec4 world = modelMatrix * vec4(position + aMove.xyz * (uTime.y * k), 1.0); vLight = aLight.rgb;
    vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition; vAway = -mvPosition.z;
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform float uBright; varying vec3 vLight; varying float vAway;
  void main() {
    if (vAway < 1.3 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(0.5, 1.3, vAway)) discard; // whoever stands right at the camera dissolves
    vec3 l = clamp(vLight, 0.0, 1.0); // triangles smaller than a pixel give values beyond those of their corners: black and blue dots
    if (!gl_FrontFacing) l *= 0.6; // the inside of a headscarf, a collar or a sleeve lies in shade
    gl_FragColor = vec4(l * l * l * uBright, 1.0); // stored as cube roots: finer steps in the dark
    #include <fog_fragment>
  }`;

function shared(uniforms, name, vertexShader, fragmentShader, more = {}) {
  return new THREE.ShaderMaterial({ name, fog: true, vertexShader, fragmentShader, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms }, ...more });
}

/** Garlands from afar: thousands of marigolds, each a small ball with the light from six sides. `every` = 3 keeps a third of them, larger. (Up close: blossoms.js.) */
function flowers({ count: all, at, light, unit, origin }, every = 1) {
  const P = new Int16Array(at), L = new Uint8Array(light), count = Math.floor(all / every), dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], stride = L.length / all;
  const ball = new THREE.OctahedronGeometry(1, 0), seen = new Map(), unique = [], index = [];
  for (let i = 0; i < ball.attributes.position.count; i++) {
    const v = [0, 1, 2].map((k) => ball.attributes.position.getComponent(i, k)), key = v.map((x) => x.toFixed(3)).join();
    if (!seen.has(key)) { seen.set(key, unique.length); unique.push(v); } index.push(seen.get(key));
  }
  const n = unique.length, pos = new Float32Array(count * n * 3), col = new Uint8Array(count * n * 4), idx = new Uint32Array(count * index.length);
  for (let i = 0; i < count; i++) {
    const f = i * every, x = P[f * 4] / unit + origin[0], y = P[f * 4 + 1] / unit + origin[1], z = P[f * 4 + 2] / unit + origin[2], r = (P[f * 4 + 3] / 1e4) * Math.sqrt(every);
    unique.forEach((d, j) => {
      const q = (i * n + j) * 3, s = r * 1.02;
      pos[q] = x + d[0] * s; pos[q + 1] = z + d[2] * s; pos[q + 2] = -(y + d[1] * s);
      for (let c = 0; c < 3; c++) { let v = 0, w = 0; dirs.forEach((e, k) => { const g = Math.max(d[0] * e[0] + d[1] * e[1] + d[2] * e[2], 0) ** 2; v += g * L[f * stride + k * 3 + c]; w += g; }); col[(i * n + j) * 4 + c] = v / w; }
    });
    for (let j = 0; j < index.length; j++) idx[i * index.length + j] = i * n + index[j];
  }
  const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aLight', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aMove', new THREE.BufferAttribute(new Int8Array(count * n * 4), 4, true));
  return g;
}

/**
 * String lights over the terraces and the flames of the brass lamps: glowing points on thin wires that fade away with distance.
 * Up close a bulb is clear glass with a bright wire inside, and a flame is pointed, pale at its heart and amber at its edge.
 */
function lights({ glow, wires }) {
  const group = new THREE.Group(), m = new THREE.Matrix4();
  for (const { r, c, at } of glow) {
    const flame = r < 0.02, ball = new THREE.IcosahedronGeometry(1, QUALITY.fine ? 2 : 1), p = ball.attributes.position, v = new THREE.Vector3(); // about as wide as high: drawn out to a drop
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const up = v.y * 0.5 + 0.5, w = flame ? Math.sin(Math.PI * Math.pow(Math.max(up, 0.0), 0.62)) * 0.9 + 0.1 * (1 - up) : 1 - 0.42 * up ** 2; const k = Math.hypot(v.x, v.z) || 1, s = flame ? w / k * Math.min(1, k * 1e3) : w; p.setXYZ(i, v.x * s, v.y, v.z * s); }
    const mesh = new THREE.InstancedMesh(ball, new THREE.ShaderMaterial({
      name: 'Glow', uniforms: { uColor: { value: new THREE.Vector3(...c).multiplyScalar(K) } },
      vertexShader: 'varying vec3 vN, vV; varying float vUp; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -p.xyz; vUp = position.y; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform vec3 uColor; varying vec3 vN, vV; varying float vUp; void main() {
        float face = max(dot(normalize(vN), normalize(vV)), 0.0), close = 1.0 - smoothstep(9.0, 26.0, length(vV)); // from afar: a plain bright dot
        vec3 c = ${flame ? 'uColor * mix(vec3(0.75, 0.32, 0.10), vec3(1.05, 1.15, 1.6), smoothstep(0.35, 0.95, face) * (1.0 - 0.45 * smoothstep(0.0, 1.0, vUp)))' : 'uColor * mix(vec3(0.16, 0.10, 0.05), vec3(1.5, 1.6, 1.7), pow(face, 5.0))'};
        gl_FragColor = vec4(mix(uColor, c, close), 1.0); ${SQUEEZE} }`,
    }), at.length);
    at.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeScale(r, r * (flame ? 2.3 : 1.5), r).setPosition(x, z, -y))); mesh.name = 'Lights'; mesh.computeBoundingSphere(); group.add(mesh);
  }
  const P = []; for (const w of wires) for (let i = 0; i + 5 < w.length; i += 3) P.push(w[i], w[i + 2], -w[i + 1], w[i + 3], w[i + 5], -w[i + 4]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const line = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    name: 'Wires', transparent: true, depthWrite: false,
    vertexShader: 'varying float vThin; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; vThin = clamp(9.0 / -p.z, 0.0, 0.85); }',
    fragmentShader: `varying float vThin; void main() { gl_FragColor = vec4(vec3(0.002), vThin); ${SQUEEZE} }`,
  })); line.name = 'Wires'; line.renderOrder = 3; group.add(line);
  group.traverse((o) => { o.matrixAutoUpdate = false; });
  return group;
}

/**
 * `site` is the loaded model: groups on the swings and the roundabout take their motion and pivot from it.
 * Returns { group, update(t, camera), loadNear(), garlands }: `garlands.blossoms` for blossoms.js, `garlands.hide(true)` while those are shown.
 */
export async function createPeople({ site }) {
  const { info, data } = await container('people'), group = new THREE.Group(); group.name = 'People';
  const uniforms = { uTime: { value: new THREE.Vector2(0, 0) }, uBright: { value: info.bright * K } }, material = shared(uniforms, 'People', VERT, FRAG, { side: THREE.DoubleSide });
  const bodies = new Map(Object.entries(info.bodies).map(([k, b]) => [k, { pos: new Int16Array(unpack(data, b.pos)), n: b.n, idx: b.idx.map((e) => unpack(data, e)), wide: b.idx.map((e) => e[3] === 4) }]));

  const sets = new Map(); // people that share a mesh
  info.people.forEach((p, i) => { if (!sets.has(p.group)) sets.set(p.group, { name: p.group, list: [], levels: [null, null, null] }); sets.get(p.group).list.push({ ...p, i }); });
  for (const s of sets.values()) {
    const ride = RIDES[s.name] && site.root.getObjectByName(RIDES[s.name]);
    s.zone = ZONES[s.name.split('-')[0]]; s.motion = ride?.userData.motion; s.pivot = new THREE.Vector3(); if (ride) ride.getWorldPosition(s.pivot);
    s.node = new THREE.Object3D(); s.node.name = `People_${s.name}`; s.node.position.copy(s.pivot); if (s.motion) s.node.userData.motion = s.motion;
    s.node.updateMatrix(); s.node.matrixAutoUpdate = false; group.add(s.node);
  }

  /** One mesh for a group of people at one level of detail. `part(p)` gives { pos, idx, colour, move } of a person. */
  function merge(set, level, part) {
    const parts = set.list.map((p) => ({ p, ...part(p) })), N = parts.reduce((s, q) => s + q.n, 0), T = parts.reduce((s, q) => s + q.idx.length, 0);
    const P = new Float32Array(N * 3), C = new Uint8Array(N * 4), V = new Int8Array(N * 4), I = N < 65536 ? new Uint16Array(T) : new Uint32Array(T); let v0 = 0, t0 = 0;
    for (const { p, n, pos, idx, colour, move } of parts) {
      const m = p.M, u = 1 / info.unit, o = set.pivot, seat = /^(s_|c_|k_sit|k_swing|k_ride|k_slide)/.test(p.body), still = /^(d_|k_run)/.test(p.body); let top = 1e-3;
      for (let i = 0; i < n; i++) top = Math.max(top, pos[i * 4 + 2]);
      const phase = p.clap !== undefined ? 1 + Math.round((p.clap / 6.2832) * 126) : -1 - ((p.i * 37) % 126), swing = 0.6 + ((p.i * 53) % 40) / 100;
      for (let i = 0; i < n; i++) {
        const x = pos[i * 4] * u, y = pos[i * 4 + 1] * u, z = pos[i * 4 + 2] * u, j = v0 + i;
        P[j * 3] = m[0] * x + m[1] * y + m[2] * z + m[3] - o.x; P[j * 3 + 1] = m[8] * x + m[9] * y + m[10] * z + m[11] - o.y; P[j * 3 + 2] = -(m[4] * x + m[5] * y + m[6] * z + m[7]) - o.z;
        let a = 0, b = 0, c = 0;
        if (move) { a = move[i * 4] * info.move; b = move[i * 4 + 1] * info.move; c = move[i * 4 + 2] * info.move; } else if (!still) {
          const h = z / (top * u), w = seat ? Math.max(0, (h - 0.55) / 0.45) : h ** 1.6; a = w * 0.013 * 127 * swing; b = w * 0.006 * 127 * swing;
        }
        V[j * 4] = Math.round(m[0] * a + m[1] * b + m[2] * c); V[j * 4 + 1] = Math.round(m[8] * a + m[9] * b + m[10] * c); V[j * 4 + 2] = Math.round(-(m[4] * a + m[5] * b + m[6] * c)); V[j * 4 + 3] = phase;
      }
      C.set(colour.subarray(0, n * 4), v0 * 4); for (let i = 0; i < idx.length; i++) I[t0 + i] = idx[i] + v0;
      v0 += n; t0 += idx.length;
    }
    const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aLight', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aMove', new THREE.BufferAttribute(V, 4, true));
    const mesh = new THREE.Mesh(g, material); mesh.name = `${set.node.name}_${level}`; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.castShadow = !set.motion; // the shadow map is drawn once: whoever moves casts none
    if (level === 2 && set.zone) mesh.userData.hotspotZone = set.zone; // clicking somebody opens the hotspot they belong to
    set.node.add(mesh); set.levels[level] = mesh;
    return mesh;
  }
  const index = (b, l) => (b.wide[l] ? new Uint32Array(b.idx[l]) : new Uint16Array(b.idx[l]));
  for (const s of sets.values()) for (const l of [1, 2]) {
    merge(s, l, (p) => { const b = bodies.get(p.body); return { n: b.n[l - 1], pos: b.pos, idx: index(b, l - 1), colour: new Uint8Array(unpack(data, p.col[l - 1])), move: p.move && new Int8Array(unpack(data, p.move)) }; });
  }
  for (const s of sets.values()) { s.box = new THREE.Box3(); s.levels[2].geometry.computeBoundingBox(); s.box.copy(s.levels[2].geometry.boundingBox).translate(s.pivot); if (s.motion) s.box.expandByScalar(1); }
  // the stage: garlands in two levels of detail, string lights
  const petals = { ...info.flowers, unit: info.unit, at: unpack(data, info.flowers.at), light: unpack(data, info.flowers.light) };
  const garland = [null, flowers(petals), flowers(petals, 3)].map((g, l) => { if (!g) return null; const m = new THREE.Mesh(g, material); m.name = `Garlands_${l}`; m.castShadow = l === 1; m.visible = false; m.matrixAutoUpdate = false; group.add(m); return m; });
  garland[2].geometry.computeBoundingBox(); sets.set('garlands', { levels: garland, box: garland[2].geometry.boundingBox.clone() });
  const garlands = { blossoms: petals, hidden: false, hide(on) { if (on !== garlands.hidden) { garlands.hidden = on; dirty = true; } } };
  group.add(lights(info));
  group.updateMatrixWorld(true);

  const last = new THREE.Vector3(Infinity, 0, 0); let dirty = true, seen = 1;
  /** `share` of the usual distances: less on slow devices. `visiting`: a visitor looks, this is not a picture for a gallery. */
  function update(t, camera, share = 1, visiting = false) {
    if (!reducedMotion) uniforms.uTime.value.set(t % 3600, 1);
    if (!dirty && camera.position.distanceToSquared(last) < 1 && share === seen) return;
    last.copy(camera.position); dirty = false; seen = share;
    for (const s of sets.values()) {
      const d = s.box.distanceToPoint(last) / share; if (visiting && !coming && s.list && REACH[0] && d < REACH[0] + FETCH && !navigator.connection?.saveData) fetchNear().catch((err) => console.warn('A part for close views could not be loaded', err));
      const want = d < REACH[0] ? 0 : d < REACH[1] ? 1 : 2, use = s.levels[want] ? want : 1;
      s.levels.forEach((m, l) => { if (m) m.visible = l === use && !(garlands.hidden && s.levels === garland); });
    }
  }

  let coming = false;
  /** Full detail for close views; built a group at a time so the page keeps running smoothly. */
  async function fetchNear() {
    coming = true; const { info: near, data: full } = await container('people-near'), made = new Map();
    const body = (k) => { if (!made.has(k)) { const b = near.bodies[k]; made.set(k, { pos: new Int16Array(unpack(full, b.pos)), idx: b.idx[3] === 4 ? new Uint32Array(unpack(full, b.idx)) : new Uint16Array(unpack(full, b.idx)), n: b.pos[2] }); } return made.get(k); };
    for (const s of sets.values()) {
      if (!s.list) continue;
      merge(s, 0, (p) => { const b = body(p.body), e = near.people[p.i]; return { ...b, colour: new Uint8Array(unpack(full, e.col)), move: e.move && new Int8Array(unpack(full, e.move)) }; }).castShadow = false;
      s.node.updateMatrixWorld(true); dirty = true;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return { group, update, async loadNear() { if (QUALITY.fine) await fetchNear(); }, garlands, sets, material };
}
