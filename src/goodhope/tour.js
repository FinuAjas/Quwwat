import * as THREE from 'three';
import { CONFIG, floorHeight, isNarrowView } from './config.js';
import { DEPTH, FLATS, LOBBY, roomAt } from './plan.js';
import { WALK, opened, outsideView, roomView, roomViews } from './views.js';
import { loadMap } from './walkmap.js';
import { shadeInView } from './eyes.js';
import { renew } from '../hero/fresh.js';
import { isWeak } from '../hero/tier.js';

/**
 * Where the visitor is, and what that changes: `outside` (turning round the building), `walk` (on foot around it),
 * `opened` (a floor seen from above, the storeys over it taken away) and `room` (inside a flat or the lift lobby).
 * Every place has its mood: exposure, colours, and how bright the outside looks through a window; moving from one to
 * another lets the eye adapt. Listeners get { mode, view, level, flat, room } whenever one of them changes.
 */
const { looks } = CONFIG, OUT = looks.outside, IN = { ...OUT, ...looks.room };
const LOOKS = { outside: OUT, walk: { ...OUT, ...looks.walk }, opened: { ...OUT, ...looks.opened }, sitout: { ...OUT, ...looks.sitout }, living: IN, kitchen: { ...IN, ...looks.kitchen }, bedroom: { ...IN, ...looks.bedroom }, bath: { ...IN, ...looks.bath }, lobby: { ...IN, ...looks.lobby } };
Object.assign(LOOKS, { bedroom2: LOOKS.bedroom, bath2: LOOKS.bath, stairs: LOOKS.lobby, shadySitout: { ...LOOKS.sitout, ...looks.shadySitout }, shade: looks.shade });
const lookIn = (room, z) => LOOKS[room === 'sitout' && z < -DEPTH / 2 ? 'shadySitout' : room] ?? IN;

export function createTour({ renderer, scene, camera, lights, post, light, shell, glass, windows, plants, people, traffic, rig, map, loadRooms, fitSun, soften, drawShadows, veil = async (fn) => fn(), onMap = () => {}, onStatus = () => {} }) {
  const state = { mode: 'outside', view: 'front', level: 2, flat: 0, room: null }, listeners = new Set(), look = { ...OUT }, grade = post.grade.uniforms; let want = OUT, rooms = null, roomMap = null, sunNow = 'day', gone = 0;
  const say = () => listeners.forEach((fn) => fn({ ...state })); // after every change, also when a newer wish has come in: that one may find nothing left to do and say nothing

  // ---- mood ----
  function wear() {
    const x = 2 ** look.ev / CONFIG.unit; renderer.toneMappingExposure = x; grade.uPunch.value = look.punch; grade.uSaturation.value = look.saturation; grade.uGreens.value = look.greens; grade.uVignette.value = look.vignette; grade.uGrain.value = look.grain;
    if (post.glow) { post.glow.strength = look.bloom; post.glow.threshold = look.threshold / x; post.glow.cap = 9.8 / x; }
    scene.fog.color.setScalar(look.dim); lights.sky.uniforms.gain.value = CONFIG.unit * look.dim;
  }
  function adapt(dt) {
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt * 2.6); for (const key in want) look[key] = key === 'dim' ? Math.exp(Math.log(look.dim) + (Math.log(want.dim * 2 ** garden()) - Math.log(look.dim)) * k) : look[key] + (want[key] + (key === 'ev' ? shaded() : 0) - look[key]) * k; wear();
  }
  /** Outside: how much brighter than in the sun, where the building shades what is in view. */
  function shaded() { const w = LOOKS.shade[state.mode]; return w ? w[0] * THREE.MathUtils.smoothstep(shadeInView(camera), w[1], w[2]) : 0; }
  /** The same from inside, for what the windows show: the garden behind the building lies in its shade. The lift lobby looks there on every floor, the flats at the back only see it from the ground floor (higher up they look at sunny treetops). */
  function garden() {
    if (state.mode !== 'room') return 0; const w = state.flat === LOBBY ? LOOKS.shade.lobby : !state.level && FLATS[state.flat].back ? LOOKS.shade.flats : 0; return w ? w * THREE.MathUtils.smoothstep(camera.matrixWorld.elements[10], 0.1, 0.7) : 0; // the last number = how much one looks to the back
  }

  // ---- sun ----
  function setSun(name) {
    if (sunNow === name) return false; sunNow = name; const s = name === 'day' ? CONFIG.sun : CONFIG.highSun; lights.sunDir.fromArray(s.position).normalize(); lights.sun.position.fromArray(CONFIG.siteCenter).add(new THREE.Vector3().fromArray(s.position));
    lights.sun.color.setRGB(...s.color); lights.sun.intensity = s.intensity; lights.sunLight.copy(lights.sun.color).multiplyScalar(s.intensity / Math.PI); fitSun(); return true;
  }

  /** What is left standing: everything (null) or the building up to 1.85 m above a floor. */
  function cutAt(level) {
    const y = level === null ? 1000 : floorHeight(level) + 1.85; shell.cut.constant = shell.uniforms.uCutAt.value = y; plants.below(y); people.below(y);
    const s = level === null ? 0 : ((CONFIG.highSun.intensity / Math.PI) * (CONFIG.highSun.position[1] / Math.hypot(...CONFIG.highSun.position)) + 0.95 * CONFIG.unit); shell.uniforms.uCutLight.value = s; if (rooms) rooms.uniforms.uCutLight.value = s;
  }
  /** Which storey shows its real rooms, and which flat the visitor is in (nobody else stands on its balconies). */
  function storey(level, flat = null) { renderer.localClippingEnabled = level !== null; shell.uniforms.uStorey.value.set(...(level === null ? [-9, -8] : [floorHeight(level) - 0.05, floorHeight(level) + 2.95])); glass.uniforms.uMirror.value = level === null ? 1 : 0.3; glass.through(level !== null && flat === null ? 0.55 : 0); glass.inside(flat !== null); windows.leaveOut(level, flat === LOBBY); shell.furnish(level, flat === LOBBY, flat === null); people.leaveOut(level, flat); soften(flat === null ? undefined : CONFIG.roomShadows); }
  const near = (v) => { if (camera.near !== v) { camera.near = v; camera.updateProjectionMatrix(); } };
  /** The furnished floor; false if it cannot be loaded. */
  async function need() {
    if (rooms) return true; onStatus('Loading the rooms…');
    try { const [a, b] = await Promise.all([loadRooms(), loadMap('rooms-walk')]); rooms = a; roomMap = b; onMap(b); onStatus(''); return true; } catch (err) { console.error(err); onStatus('The rooms could not be loaded. Please try again.', 7); renew(); return false; } // renew: the site was updated while this page was open, and the new rooms do not fit the old page
  }
  const blocked = (x, z) => (traffic.covers(x, z) ? 1 : 0) | (people.covers(x, z) ? 2 : 0), onFoot = { ...map, blocked }; // what moves on the plot is not in the map
  const still = () => gone; // a newer wish has come in meanwhile: then nothing may change any more, also not behind the veil

  /** Turn round the building. */
  async function outside(view = 'front', { seconds = 2.4 } = {}) {
    const to = outsideView(view), from = state.mode, me = ++gone, jump = from === 'room' || from === 'walk', set = () => {
      rooms?.hide(); cutAt(null); storey(null); if (glass.back) glass.back.visible = false; near(1); setSun('day'); drawShadows(); rig.setWalkable(null); Object.assign(rig.limits, ROUND);
    };
    onStatus(''); const now = () => { want = OUT; Object.assign(state, { mode: 'outside', view, room: null }); }; // both at once: as long as `state` says room, update() wants the look of a room
    if (jump) { await veil(async () => { if (me !== still()) return; set(); now(); await rig.go(to, { mode: 'orbit', seconds: 0 }); adapt(Infinity); }); say(); return; }
    if (from === 'outside') near(1); else set(); now(); say(); await rig.go(to, { mode: 'orbit', seconds });
  }
  /** On foot around the building; `from` = 'gate', 'door' or a view. */
  async function walk({ at = null, seconds = 1.8 } = {}) {
    const me = ++gone, was = state.mode, to = at ?? (isNarrowView() ? WALK.phone : WALK.start), set = () => { rooms?.hide(); cutAt(null); storey(null); if (glass.back) glass.back.visible = false; near(0.1); setSun('day'); drawShadows(); };
    const now = async () => { want = LOOKS.walk; Object.assign(state, { mode: 'walk', view: null, room: null }); rig.setWalkable(onFoot); rig.eye.height = 1.62; rig.eye.ground = map.at(to.pos.x, to.pos.z) ?? 0; rig.eye.speed = 2.6; await rig.go(to, { mode: 'eye', seconds: 0 }); };
    onStatus(''); if (was === 'walk' && !at) return; if (was === 'outside' && seconds) { near(0.3); await rig.go(to, { mode: 'orbit', seconds, arc: 1.5 }); if (me !== still()) return; near(0.1); }
    else if (was !== 'walk') { await veil(async () => { if (me !== still()) return; set(); await now(); adapt(Infinity); }); say(); return; }
    await now(); say();
  }
  /** The building opened at a floor, seen from above. */
  async function open(level = state.level, { seconds = 1.8 } = {}) {
    const me = ++gone; if (!(await need()) || me !== still()) return; const was = state.mode, set = () => { rooms.show(level, null, { opened: true }); cutAt(level); storey(level); if (glass.back) glass.back.visible = false; near(1); setSun('high'); drawShadows(); rig.setWalkable(null); const y = floorHeight(level); Object.assign(rig.limits, { minPitch: 0.5, maxPitch: 1.52, minDist: 9, maxDist: 75, floor: y + 4, box: null, area: new THREE.Box3(new THREE.Vector3(2, y, -14), new THREE.Vector3(27, y + 1, -1)) }); };
    const first = was !== 'opened'; Object.assign(state, { mode: 'opened', view: null, level, room: null }); want = LOOKS.opened;
    if (first) { await veil(async () => { if (me !== still()) return; set(); adapt(Infinity); await rig.go(opened(level), { mode: 'orbit', seconds: 0 }); }); say(); } else { say(); set(); await rig.go(opened(level), { mode: 'orbit', seconds }); }
  }
  /** In a room of a flat (or the lift lobby) on a floor. Within the same flat the visitor walks there. */
  async function room(flat = state.flat, name = flat === LOBBY ? 'lobby' : 'living', { level = state.level, seconds = 1, force = false } = {}) {
    const me = ++gone; if (!(await need()) || me !== still()) return; if (!roomViews(flat)[name]) name = Object.keys(roomViews(flat))[0]; const view = roomView(flat, name, level), was = { ...state };
    if (seconds && !force && was.mode === 'room' && was.flat === flat && was.level === level) { const way = roomMap.path(rig.eye.at, view.pos); if (way) { const d = view.target.clone().sub(view.pos); await rig.walkTo(way, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), fov: view.fov, shift: view.shift }); return; } }
    await veil(async () => {
      if (me !== still()) return; cutAt(null); storey(level, flat); setSun('day'); near(0.05); if (glass.back) glass.back.visible = flat === LOBBY; rooms.show(level, flat, { first: ['sitout'].includes(name) ? 'living' : name, shade: drawShadows });
      const y = floorHeight(level); const door = (x, z) => level === 0 && x > 12.1 && x < 16.3 && z < -13.97; /* on the ground floor the lobby ends at the back door */ rig.setWalkable({ at: (x, z) => (roomMap.at(x, z) === null || door(x, z) ? null : y), snap: roomMap.snap }); rig.eye.height = view.pos.y - y; rig.eye.ground = y; rig.eye.speed = 1.7;
      Object.assign(state, { mode: 'room', view: null, level, flat, room: name }); want = lookIn(name, view.pos.z); await rig.go(view, { mode: 'eye', seconds: 0 }); adapt(Infinity);
    }); say();
  }

  function update(dt) {
    if (state.mode === 'room') {
      const at = roomAt(rig.eye.at.x, rig.eye.at.z), name = at?.[0] === LOBBY ? 'lobby' : at?.[1]; if (at && name !== state.room) { state.room = name; say(); } want = lookIn(at?.[1] === 'backstairs' ? 'sitout' : state.room, rig.eye.at.z);
    }
    if (dt) adapt(isWeak() ? Infinity : dt); // the weakest devices do not draw every step on the way
  }
  Object.assign(rig.limits, ROUND); adapt(Infinity);
  return { state, blocked, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, outside, walk, open, room, end() { gone++; listeners.clear(); }, update, look, LOOKS, setSun, get rooms() { return rooms; }, get roomMap() { return roomMap; }, set veil(fn) { veil = fn; }, need, wear, adapt };
}
const BUILDING = new THREE.Box3(new THREE.Vector3(-1.5, -1, -18.5), new THREE.Vector3(30.5, 21, 3)), AREA = new THREE.Box3(new THREE.Vector3(-14, 0, -28), new THREE.Vector3(38, 17, 18));
const ROUND = { minPitch: 0.02, maxPitch: 1.5, minDist: 14, maxDist: 150, floor: 1.1, box: BUILDING, area: AREA }; // how far one may go in the views from outside
export { FLATS, LOBBY };
