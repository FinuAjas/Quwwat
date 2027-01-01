import * as THREE from 'three';
import { CONFIG, QUALITY, floorHeight } from './config.js';
import { isLean } from '../hero/tier.js';
import { pack } from './files.js';
import { GROUND_LIGHT_GLSL, MOVING_GLSL, ROUND_SHADOW_GLSL } from './light.js';
import { track } from './traffic.js';
import { viewMatrix } from '../hero/view.js';

/**
 * People: some walk along the footpath, a mother and her daughter visit somebody in the building, others talk near the
 * entrance or stand on their balconies.
 *
 * A body is one mesh in three levels of detail, moved by 24 bones. Their positions through a step or a gesture were
 * worked out offline (tools/goodhope3d/people.py) and lie in one picture, one line per moment; the shader mixes the two
 * moments nearest to now. Walkers move exactly as far as their feet do, so no foot slides.
 */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NEAR = QUALITY.fine ? [13, 46] : [8, 24]; // metres at which the next simpler body takes over (at the field of view of a computer; a phone's wide one counts them 1.7 times)
const ASK = QUALITY.fine || isLean() ? 0 : 14; // phones fetch the finest bodies when somebody is as near as that
const UNIT = CONFIG.unit.toFixed(6);

const BODY = /* glsl */`
  attribute vec4 bone, weight; uniform highp sampler2D tBones; uniform vec4 uMoment, uPlace; // two lines of the picture, share of the second, size; place and heading
  mat3x4 boneAt(int b, int line) { return mat3x4(texelFetch(tBones, ivec2(b * 3, line), 0), texelFetch(tBones, ivec2(b * 3 + 1, line), 0), texelFetch(tBones, ivec2(b * 3 + 2, line), 0)); }
  mat3x4 bones() {
    int a = int(uMoment.x + 0.5), b = int(uMoment.y + 0.5); mat3x4 m = mat3x4(0.0);
    for (int i = 0; i < 4; i++) { float w = weight[i]; if (w > 0.0) { int k = int(bone[i] * 255.0 + 0.5); m += w * (boneAt(k, a) * (1.0 - uMoment.z) + boneAt(k, b) * uMoment.z); } }
    return m;
  }
  vec3 turned(vec3 v) { float c = cos(uPlace.w), s = sin(uPlace.w); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }`;
const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  attribute vec2 normal2; attribute vec4 colour; uniform vec3 uSun; varying vec3 vWorld, vN; centroid varying vec4 vCol;
  ${BODY}
  void main() {
    mat3x4 m = bones(); vec3 n = vec3(normal2, 1.0 - abs(normal2.x) - abs(normal2.y)); float t = max(-n.z, 0.0); n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
    vWorld = turned(vec4(position * 3.2767, 1.0) * m) * uMoment.w + uPlace.xyz; vN = normalize(turned(vec4(normalize(n), 0.0) * m)); vCol = vec4(colour.rgb * colour.rgb, colour.a * colour.a);
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0); gl_Position = projectionMatrix * mvPosition;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(vWorld + uSun * 0.04 + vN * 0.02, 1.0);
    #endif
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <packing>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  uniform vec3 uSun, uSunLight, uSix[6]; uniform float uOwn; uniform vec4 uPlace; varying vec3 vWorld, vN; centroid varying vec4 vCol;
  ${GROUND_LIGHT_GLSL} ${MOVING_GLSL} ${ROUND_SHADOW_GLSL}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld); if (!gl_FrontFacing) n = -n; vec4 g = groundLight(uPlace.xz); float sun = g.a;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); float k = smoothstep(0.0, 0.03, min(e.x, e.y));
      if (k > 0.0) sun = mix(sun, roundShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, c), k);
    #endif
    sun *= movingShade(vWorld + n * 0.03);
    vec3 up = g.rgb * ${UNIT}, back = 0.24 * (up + uSunLight * g.a * uSun.y), side = up * 0.60 + back * 0.55, w = n * n;
    vec3 around = uOwn > 0.5 ? (w.z * uSix[n.z > 0.0 ? 0 : 1] + w.x * uSix[n.x > 0.0 ? 3 : 2] + w.y * uSix[n.y > 0.0 ? 4 : 5]) * ${UNIT} : w.y * (n.y > 0.0 ? up : back) + (1.0 - w.y) * side;
    if (uOwn < 0.5 && n.z < 0.0) around += w.z * uSunLight * vec3(0.20, 0.188, 0.165) * clamp(1.0 - uPlace.z / 12.0, 0.0, 1.0) * smoothstep(-6.0, 2.0, uPlace.x) * (1.0 - smoothstep(27.0, 35.0, uPlace.x)); // the sunlit front of the building lights whoever stands before it
    vec3 h = normalize(uSun + v); float gloss = pow(max(dot(n, h), 0.0), 24.0) * 0.06, rim = 0.05 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 S = uSunLight * sun * max(dot(n, uSun), 0.0) * mix(0.75, 1.0, vCol.a);
    gl_FragColor = vec4(max(vCol.rgb * (S + around * vCol.a) + S * gloss + around * rim * vCol.a, 0.0), 1.0);
    #include <fog_fragment>
  }`;
const SHADOW = /* glsl */`${BODY} void main() { gl_Position = projectionMatrix * viewMatrix * vec4(turned(vec4(position * 3.2767, 1.0) * bones()) * uMoment.w + uPlace.xyz, 1.0); }`;

const KERB = 10.08, WALL = 9.02, FAR = 92; // the footpath: who walks east keeps to the kerb, who walks west to the wall
const LAMPS = [-12.6, 27.4], POSTS = LAMPS.flatMap((x) => [[x - 2.4, KERB], [x - 0.8, 9.42], [x + 0.8, 9.42], [x + 2.4, KERB]]); // round the lamp posts
const EAST = track([[-88, KERB], ...POSTS, [96, KERB]], 0.8), WEST = track([[96, WALL], [-88, WALL]]);
const IN = [[9.5, 6.6], [13.2, 3.5], [14.7, 2.1], [15.1, 0.35], [15.15, -0.75]], VISIT = track([[FAR, WALL], [9.8, WALL], ...IN], 1.6), HOME = track([...[...IN].reverse(), [9.9, KERB], ...POSTS.slice(4), [FAR, KERB]], 1.4);
/** share of the way on which the picture of the first moment (as in the design) is met */
const CAST = [
  { who: 'm_shirt', way: EAST, at: 81.4, pace: 1.22 }, { who: 'boy', with: 'm_shirt', side: 0.62, back: 0.35 },
  { who: 'f_saree2', way: WEST, at: 71.6, pace: 0.92 }, { who: 'f_kurta', with: 'f_saree2', side: 0.62, back: 0.2 },
  { who: 'f_abaya_walk', visit: true, way: VISIT, at: 94.1, pace: 0.86 }, { who: 'girl', with: 'f_abaya_walk', side: 0.6, back: 0.1 },
  { who: 'm_mundu', clip: 'talk', at: [12.3, 0, 7.3], look: [15, 2] }, { who: 'm_stripe', clip: 'talk', at: [17.6, 0, 2.05], look: [14.6, 3.6] },
  { who: 'f_kurta_h', clip: 'stand', at: [8.9, floorHeight(1), -1.18], heading: -0.17 }, { who: 'm_old', clip: 'stand', at: [20.6, floorHeight(3), -1.12], heading: -0.09 },
  { who: 'f_abaya2', clip: 'stand', at: [1.7, floorHeight(2), -0.5], heading: -0.52 }, { who: 'm_tee', clip: 'stand', at: [11.0, floorHeight(4), -1.12], heading: 0.35 },
];

export async function createPeople({ light, lights, map, traffic }) {
  const file = await pack('people'), { people, bones: B, frames } = file.meta, m = file.arrays('bones').m, half = new Uint16Array(frames * B * 12), H = THREE.DataUtils.toHalfFloat;
  // three texels per bone (the rows of its matrix), one line per moment; the file stores shares of one with 15 bits, moves in 1/8 mm
  for (let i = 0; i < half.length; i++) half[i] = H(m.array[i] / (i % 4 === 3 ? 8000 : 32000 / 1.02));
  const tBones = new THREE.DataTexture(half, B * 3, frames, THREE.RGBAFormat, THREE.HalfFloatType); tBones.needsUpdate = true;
  const { sunLight } = lights, group = new THREE.Group(), moving = [], list = [], way = new THREE.Vector3(), here = new THREE.Vector3(), eye = new THREE.Vector3(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(); group.name = 'People';
  const inView = (at, r) => { ball.center.set(at.x, at.y + 0.9, at.z); ball.radius = r; return frustum.intersectsSphere(ball); };
  const api = { guest: () => null }; // guest: where a visitor on foot is ({ x, z }), or null
  // soft shade under the feet
  const spot = new THREE.PlaneGeometry(1.1, 0.8).rotateX(-Math.PI / 2), shade = new THREE.ShaderMaterial({
    name: 'Feet', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; void main() { float d = dot(vP, vP); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * exp(-d * 4.5) * (1.0 - smoothstep(0.6, 1.0, d))); }' });
  for (const c of CAST) {
    const info = people[c.who]; if (!info) continue;
    const own = { uMoment: { value: new THREE.Vector4(0, 0, 0, 1) }, uPlace: { value: new THREE.Vector4() }, uOwn: { value: info.light ? 1 : 0 }, uSix: { value: (info.light ?? Array(6).fill([0, 0, 0])).map((v) => new THREE.Vector3(...v)) } };
    const material = new THREE.ShaderMaterial({ name: 'Person', vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, uSunLight: { value: sunLight }, tBones: { value: tBones }, ...own } });
    const body = (from, n) => { const g = from.geometry(`${c.who}.${n}`); g.setAttribute('normal2', g.attributes.normal); g.deleteAttribute('normal'); const o = new THREE.Mesh(g, material); o.name = `${c.who}_${n}`; o.frustumCulled = false; o.visible = false; o.receiveShadow = true; group.add(o); return o; };
    const levels = [null, body(file, 1), body(file, 2)];
    const caster = new THREE.Mesh(levels[2].geometry, new THREE.ShaderMaterial({ vertexShader: SHADOW, fragmentShader: 'void main() {}', colorWrite: false, side: THREE.DoubleSide, uniforms: { tBones: { value: tBones }, uMoment: own.uMoment, uPlace: own.uPlace } }));
    caster.frustumCulled = false; caster.userData.shadowMaterial = caster.material; moving.push(caster); // only in the shadow map of the moving things
    const feet = new THREE.Mesh(spot, shade); feet.renderOrder = 2; group.add(feet);
    const p = { ...c, info, own, body, levels, caster, feet, phase: Math.random(), pos: new THREE.Vector3(), turn: c.heading ?? 0, wait: 0, going: true, clip: c.clip ?? 'walk', metres: 0, speed: c.pace ?? 0, dir: 0, file: 0, aside: 0, round: 0, waited: 0, held: 0 }; // file: 1 = one behind the other
    if (Array.isArray(c.at)) { p.pos.set(...c.at); p.fixed = true; if (c.look) p.turn = Math.atan2(c.look[0] - c.at[0], c.look[1] - c.at[2]); }
    list.push(p);
  }
  const find = (who) => list.find((p) => p.who === who);
  for (const p of list) if (p.with) p.lead = find(p.with);

  // ---- at the gates and on the drive: a car stops for whoever is on its way, people do not step in front of one that moves ----
  if (traffic) traffic.walkers = () => list.filter((p) => !p.gone && p.pos.y < 1).map((p) => p.pos);
  const atCar = (x, z) => !!traffic?.covers(x, z, 0.25);
  const inWay = (x, z) => traffic?.list.some((c) => c.moves?.some((q) => Math.hypot(q.x - x, q.z - z) < 1.6)) ?? false;
  // ---- on the footpath: couples meet others one behind the other, nobody walks into the back of somebody slower ----
  const groups = list.filter((p) => !p.fixed && !p.lead);
  function heed(p, dt) {
    let near = p.dir && LAMPS.some((x) => Math.abs((x - p.pos.x) * p.dir - 0.4) < 2.8) ? 1 : 0, slow = Infinity; for (const o of groups) {
      if (o === p || !o.dir || o.gone || Math.abs(o.pos.y - p.pos.y) > 1) continue; const ahead = (o.pos.x - p.pos.x) * p.dir;
      if (o.dir === p.dir) { if (ahead > 0 && ahead < 3.4) slow = Math.min(slow, o.speed * (ahead < 2.4 ? 0.8 : 1)); } else if (p.dir && ahead > -2.6 && ahead < 7) near = 1;
    }
    const g = api.guest(); if (g && Math.hypot(g.x - p.pos.x, g.z - p.pos.z) < 6) near = 1;
    p.file += Math.max(-dt * 0.45, Math.min(dt * 0.6, near - p.file)); return slow;
  }
  /** a visitor lets others pass before stepping onto the footpath */
  const pathBusy = (p) => p.visit && p.way === HOME && p.pos.z < 8.3 && p.pos.z > 7.2 && groups.some((o) => o !== p && o.dir && Math.abs(o.pos.x - 9.8) < 2.6);
  function step(p, dt) {
    if (p.fixed || p.lead) return;
    if (p.wait > 0) { p.wait -= dt; p.speed = 0; if (p.wait <= 0 && p.visit) { if (p.way === HOME && groups.some((o) => o !== p && Math.abs(o.pos.x - FAR) < 10)) p.wait = 0.5; else { p.way = p.way === VISIT ? HOME : VISIT; p.at = 0; } } return; }
    p.way.at(p.at + 0.9, here, way); p.dir = Math.abs(way.x) > 0.9 && here.z > 8.6 ? Math.sign(way.x) : 0; const slow = heed(p, dt), stands = atCar(here.x, here.z) && !atCar(p.pos.x, p.pos.z); p.held = !stands ? 0 : traffic.list.some((c) => c.forGuest) ? p.held : p.held + dt; const blocked = (inWay(here.x, here.z) && !inWay(p.pos.x, p.pos.z)) || pathBusy(p) || p.yields || (stands && p.held < 8); p.speed += Math.max(-3 * dt, Math.min(2 * dt, (blocked ? 0 : Math.min(p.pace, slow)) - p.speed)); p.at += p.speed * dt;
    if (p.at >= p.way.length) { p.at = p.way.length; if (p.visit) p.wait = p.way === VISIT ? 12 : 16; else p.at = 0; }
  }
  /**
   * Metres to the left somebody who is `s` metres along the way steps aside for a visitor on foot: on the side they pass on
   * already, or on the other one where there is no room. Who has to leave their half of the footpath waits for others first.
   */
  const ROOM = 0.8, spotOn = new THREE.Vector3(), wayOn = new THREE.Vector3();
  function giveWay(p, l, s, beside, dt) {
    const g = p.pos.y < 1 ? api.guest() : null; let want = 0, busy = false; if (g && Math.hypot(g.x - p.pos.x, g.z - p.pos.z) < 7) {
      let least = Infinity, ahead = 0, left = 0, free = [true, true]; for (let d = -3; d <= 6; d += 0.3) { // where the way comes closest to the visitor
        if (s + d < 0 || s + d > l.way.length) continue; l.way.at(s + d, spotOn, wayOn); const dx = g.x - spotOn.x, dz = g.z - spotOn.z, q = Math.hypot(dx, dz); if (q >= least) continue; least = q; ahead = d; left = dx * wayOn.z - dz * wayOn.x;
        free = [-1, 1].map((k) => !map || map.at(spotOn.x + wayOn.z * (left + k * ROOM), spotOn.z - wayOn.x * (left + k * ROOM)) !== null);
      }
      left -= beside; const near = 1 - THREE.MathUtils.smoothstep(Math.abs(ahead), 0.5, 2.6); if (!near || Math.abs(left) > ROOM + 0.3) p.round = 0; else if (!p.round) { p.round = left > 0 ? -1 : 1; if (Math.abs(left) < 0.45 && !free[p.round > 0 ? 1 : 0] && free[p.round > 0 ? 0 : 1]) p.round *= -1; }
      const most = p.round < 0 ? Math.min(0, left - ROOM) : p.round > 0 ? Math.max(0, left + ROOM) : 0; want = most * near;
      busy = Math.abs(most) > 0.4 && ahead > 1.2 && ahead < 2.4 && list.some((o) => { const { dir } = o.lead ?? o, past = (o.pos.x - g.x) * dir; return !o.fixed && !o.gone && (o.lead ?? o) !== l && dir !== l.dir && Math.hypot(o.pos.x - g.x, o.pos.z - g.z) < (past > 0.8 ? 0 : dir ? 6.5 : 3.4); });
    } else p.round = 0;
    if (p === l) { p.waited = p.round ? p.waited + (busy ? dt : 0) : 0; p.yields = busy && p.waited < 8; } p.aside += (want - p.aside) * (1 - Math.exp(-dt * 5)); return p.aside;
  }
  const floorAt = (x, z) => map?.at(x, z) ?? (z > 8.72 && z < 10.6 ? 0.13 : 0);
  function put(p, dt, first) {
    const l = p.lead ?? p; let moved = 0;
    if (!p.fixed) { const file = l.file * THREE.MathUtils.smoothstep(Math.min(l.at, l.way.length - l.at), 0.4, 2.4), beside = (p.side ?? 0) * (l.visit && l.way === HOME ? -1 : 1) * (1 - THREE.MathUtils.smoothstep(file, 0, 1)); // where they turn back they stand side by side, and stay on the same side of each other
      const s = Math.max(0, l.at - (p.lead ? p.back + file * 0.85 : 0)); l.way.at(s, here, way); let hide = l.visit && l.way === HOME && l.at >= l.way.length;
      const narrow = l.visit ? THREE.MathUtils.smoothstep(Math.abs(here.x - 15) + Math.max(0, here.z - 2), 0.5, 3) * 0.35 + 0.65 : 1, x0 = here.x + way.z * beside * narrow, z0 = here.z - way.x * beside * narrow - (l.dir < 0 ? 0.15 * l.file : 0), out = giveWay(p, l, s, beside * narrow, dt); let x = x0 + way.z * out, z = z0 - way.x * out; // side: metres to the left
      const far = Math.hypot(x - p.pos.x, z - p.pos.z), most = 2 * dt; if (!first && !p.gone && far > most && far < 2.5) { x = p.pos.x + (x - p.pos.x) * (most / far); z = p.pos.z + (z - p.pos.z) * (most / far); } // whoever is behind catches up on foot
      moved = first ? 0 : Math.hypot(x - p.pos.x, z - p.pos.z); if (moved > 2) moved = 0; const y = floorAt(x, z); p.pos.set(x, first || Math.abs(y - p.pos.y) > 1 ? y : p.pos.y + (y - p.pos.y) * (1 - Math.exp(-dt * 7)), z);
      const to = Math.atan2(way.x, way.z), d = ((to - p.turn + Math.PI * 3) % (Math.PI * 2)) - Math.PI; p.turn += first ? d : d * (1 - Math.exp(-dt * 5)); p.gone = hide;
    } else if (first) p.pos.y = Math.max(p.pos.y, p.at[1] > 1 ? p.at[1] : floorAt(p.pos.x, p.pos.z));
    // the moment of the clip
    const still = !p.fixed && l.speed < 0.05 && p.info.clips.stand, clip = p.info.clips[p.fixed ? p.clip : still ? 'stand' : 'walk'];
    if (clip.metres) p.phase += moved / clip.metres; else if (!reducedMotion) p.phase += dt / clip.seconds; p.phase %= 1;
    const f = p.phase * clip.frames, a = Math.floor(f) % clip.frames; p.own.uMoment.value.set(clip.at + a, clip.at + ((a + 1) % clip.frames), f - Math.floor(f), 1); p.own.uPlace.value.set(p.pos.x, p.pos.y, p.pos.z, p.turn); p.feet.position.set(p.pos.x, p.pos.y + 0.012, p.pos.z); p.feet.rotation.y = p.turn;
  }
  list.forEach((p) => put(p, 0, true));
  /** `share` of the usual distances: less on slow devices. `all`: also the shadows of people out of view; from a room on the ground floor one may see the shadow, but not who casts it. */
  let asked = false;
  function update(dt, camera, share = 1, all = false) {
    if (reducedMotion) dt = 0; frustum.setFromProjectionMatrix(viewMatrix(camera, m4)); eye.setFromMatrixPosition(camera.matrixWorld); const zoom = 1 / camera.projectionMatrix.elements[5] / 0.36;
    for (const p of list) step(p, dt);
    for (const p of list) { put(p, dt); const d = p.pos.distanceTo(eye) * zoom, n = d < NEAR[0] * share && p.levels[0] ? 0 : d < NEAR[1] * share ? 1 : 2, on = !p.gone && !p.hidden && d < QUALITY.reach, seen = on && inView(p.pos, 1.4); p.levels.forEach((o, i) => { if (o) o.visible = seen && i === n; }); p.caster.visible = on && d < 160 && (all || inView(p.pos, 6)); p.feet.visible = seen && d < 90; if (seen && d < ASK && !asked) { asked = true; loadNear(() => new Promise((next) => setTimeout(next, 60))).catch((err) => console.warn('The people for close up could not be loaded', err)); } } // the shadow reaches further than the person
  }
  /** The bodies for close up: fetched after the start, on phones as soon as somebody is near. */
  const loadNear = async (breathe) => { const f = await pack('people-near'); for (const p of list) if (f.has(`${p.who}.0`)) { await breathe(); p.levels[0] = p.body(f, 0); } };
  const finer = async (breathe) => { if (QUALITY.fine) await loadNear(breathe); };
  /** Leave out who stands higher than y, when the building is opened. */
  let top = Infinity, home = [null, null]; const hide = () => { for (const p of list) p.hidden = p.pos.y > top || (p.fixed && home[1] !== null && Math.abs(p.pos.y - floorHeight(home[0])) < 1 && (p.pos.x > 14.2 ? 1 : 0) + (p.pos.z < -7.95 ? 2 : 0) === home[1]); };
  const below = (y) => { top = y; hide(); };
  /** Nobody stands on the balconies of the flat the visitor is in. */
  const leaveOut = (level, flat) => { home = [level, flat]; hide(); };
  /** Does somebody stand there? */
  const covers = (x, z, gap = 0.42) => list.some((p) => !p.gone && !p.hidden && p.pos.y < 1 && Math.hypot(p.pos.x - x, p.pos.z - z) < gap);
  Object.assign(api, { group, update, below, leaveOut, covers, list, moving, finer }); return api;
}
