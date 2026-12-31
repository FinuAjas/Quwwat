import * as THREE from 'three';
import { CONFIG } from './config.js';
import { LIGHT_MAX } from './light.js';
import { NOISE_GLSL } from '../hero/ground.js';

/**
 * Glass. The blue front of the staircase is a mirror whose panes lean a touch differently, so the reflected sky breaks up
 * at the joints; seen from the stairs it is a blue sheet one looks out through. Windows and railings are thin clear
 * panes that add a reflection to what lies behind them. All of them mirror the panorama of the surroundings.
 */
const f = (n) => Number(n).toFixed(5);
export const AROUND_GLSL = /* glsl */`
  uniform sampler2D tAround;
  vec3 aroundView(vec3 d, float blur) { // the surroundings in a direction
    vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853, clamp(0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265, 0.002, 0.998));
    vec3 c = textureLod(tAround, uv, blur).rgb; return c * c * c * ${f(36 * CONFIG.unit)};
  }`;

const VERT = /* glsl */`
  #include <common>
  #include <fog_pars_vertex>
  #include <clipping_planes_pars_vertex>
  attribute vec4 info; attribute vec2 js; varying vec3 vN; varying vec2 vJs; varying float vId;
  void main() {
    vec2 o = info.xy; vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    vN = normalize(n); vJs = js * 63.998047; vId = info.z * 127.0;
    vec4 mvPosition = viewMatrix * (modelMatrix * vec4(position, 1.0)); gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  #include <clipping_planes_pars_fragment>
  uniform float uMirror, uThrough; uniform vec2 uStorey; uniform vec3 uSun; varying vec3 vN; varying vec2 vJs; varying float vId;
  ${AROUND_GLSL}${NOISE_GLSL}
  void main() {
    #include <clipping_planes_fragment>
    vec3 n = normalize(vN), v = normalize(cameraPosition - vFogWorld), p = vFogWorld; vec2 q = abs(n.x) > 0.7 ? p.zy : p.xy;
    #if KIND == 1 // the blue front
      vec2 cell = floor(vJs); vec3 lean = (vec3(hash2(cell), hash2(cell + 41.0), hash2(cell + 87.0)) - 0.5) * 0.0075 + (vec3(nA(q, 0.9), nA(q + 7.0, 0.9), nA(q + 13.0, 0.9)) - 0.5) * 0.006;
      n = normalize(n + lean); float c = max(dot(n, v), 0.0), s = 1.0 - c, fr = max(0.0963 + 0.9037 * s * s * s * s * s, 0.52); bool bar = vJs.x < -5.0; if (bar) fr = 0.0; // the dark bars behind the joints
      vec3 r = reflect(-v, n); // the picture was taken from the middle of the front (its rear half from behind the building): find what the ray meets, trees 50 m away (behind the building 25 m) or the ground, and look there from that place
      float far = mix(52.0, 600.0, smoothstep(0.16, 0.5, r.y)), t = n.z > 0.0 ? (far - p.z) / max(r.z, 0.02) : (p.z + 41.0) / max(-r.z, 0.02); if (r.y < 0.0) t = min(t, -p.y / r.y);
      vec3 roof = p + r * (3.58 - p.y) / min(r.y, -1e-3); bool canopy = n.z > 0.0 && r.y < 0.0 && p.y > 3.58 && abs(roof.x - 14.5) < 1.6 && roof.z < 0.78; // the white canopy over the entrance, seen in the glass from above
      vec3 seen = canopy ? vec3(0.76, 0.735, 0.69) * (vec3(8.23, 6.78, 4.97) * uSun.y + vec3(1.0, 1.15, 1.4)) * UNIT : aroundView(normalize(p + r * t - vec3(14.5, 8.0, n.z > 0.0 ? 1.0 : -17.3)), 0.0);
      gl_FragColor = vec4(mix((bar ? vec3(0.014) : vec3(0.010, 0.042, 0.170)) * (vec3(8.23, 6.78, 4.97) * max(dot(n, uSun), 0.0) + (n.z > 0.0 ? 0.9 : 0.25)) * UNIT, seen * vec3(0.50, 0.70, 1.0), fr), 1.0);
      gl_FragColor.rgb = haze(gl_FragColor.rgb, p) * fogColor; if (p.y > uStorey.x && !bar) gl_FragColor.a = 1.0 - uThrough; // the opened storey has daylight behind it
    #elif KIND == 2 // the same from behind: blue, and one sees through
      gl_FragColor = vec4(vJs.x < -5.0 ? vec3(0.03) : vec3(0.34, 0.52, 0.80), 1.0);
    #else // clear and dark panes: reflection + what is behind
      if (!gl_FrontFacing) n = -n;
      n = normalize(n + (vec3(nA(q, 1.3), nA(q + 7.0, 1.3), nA(q + 13.0, 1.3)) - 0.5) * 0.006);
      float s = 1.0 - max(dot(n, v), 0.0), fr = 0.076 + 0.924 * s * s * s * s * s; vec3 tint = int(vId + 0.5) == ID_SMOKE ? vec3(0.16, 0.175, 0.195) : vec3(0.93, 0.955, 0.945);
      float m = p.y > uStorey.x && p.y < uStorey.y ? uMirror : 1.0; // panes of the storey one is in, or looks into from above, mirror less
      vec3 c = haze(aroundView(reflect(-v, n), 0.0), p) * fogColor * fr * m;
      gl_FragColor = vec4(c, 1.0 - (1.0 - fr * m) * tint.g);
    #endif
  }`;

export function createGlass({ file, light, around, cut, uStorey }) {
  const ids = `#define ID_GLASS ${file.meta.materials.indexOf('glass')}\n#define ID_SMOKE ${file.meta.materials.indexOf('smoke')}\n#define ID_BLUEGLASS ${file.meta.materials.indexOf('blueglass')}\n#define UNIT ${f(CONFIG.unit)}\n`;
  const uniforms = { tNoise: light.uniforms.tNoise, uSun: light.uniforms.uSun, tAround: { value: around }, uMirror: { value: 1 }, uThrough: { value: 0 }, uStorey };
  const make = (kind, more) => {
    const m = new THREE.ShaderMaterial({ name: `Glass_${kind}`, fog: true, clipping: true, clippingPlanes: [cut], defines: { KIND: kind }, vertexShader: VERT, fragmentShader: ids + FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms }, ...more });
    return m;
  };
  const blue = make(1, { blending: THREE.NoBlending }), blueBack = make(2, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
  const thin = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, clear = make(0, thin);
  const dark = make(0, { ...thin, side: THREE.DoubleSide, forceSinglePass: true }); // in the railings: single panes, seen from both sides
  const group = new THREE.Group(), blueId = file.meta.materials.indexOf('blueglass'), smokeId = file.meta.materials.indexOf('smoke'); group.name = 'Glass'; const railings = [];
  for (const info of file.list) {
    if (info.kind !== 'glass') continue;
    const g = file.geometry(info.name), id = g.attributes.info.array, index = g.index.array, sets = { blue: [], dark: [], clear: [] };
    for (let i = 0; i < index.length; i += 3) { const m = id[index[i] * 4 + 2]; (m === blueId ? sets.blue : m === smokeId ? sets.dark : sets.clear).push(index[i], index[i + 1], index[i + 2]); }
    const add = (list, material, order) => {
      if (!list.length) return null; const part = g.clone(); part.setIndex(list); const m = new THREE.Mesh(part, material); m.position.fromArray(info.middle); m.scale.fromArray(info.scale); m.updateMatrix(); m.matrixAutoUpdate = false; m.renderOrder = order; group.add(m); return m;
    };
    add(sets.blue, blue, 0); group.userData.back = add(sets.blue.map((_, i, a) => a[i - (i % 3) + [0, 2, 1][i % 3]]), blueBack, 3) ?? group.userData.back; add(sets.clear, clear, 5); const r = add(sets.dark, dark, 5); if (r) railings.push(r);
  }
  if (group.userData.back) group.userData.back.visible = false; // only from inside
  /** 0 = the blue front is a mirror, more = one also sees through it (only above the floor of the opened storey) */
  const through = (k) => { uniforms.uThrough.value = k; blue.transparent = k > 0; blue.blending = k > 0 ? THREE.NormalBlending : THREE.NoBlending; };
  /** Drawn from far to near: from a room the railings lie behind the thin curtains, from everywhere else in front of them. */
  const inside = (on) => railings.forEach((m) => { m.renderOrder = on ? 3.5 : 5; });
  return { group, uniforms, through, inside, back: group.userData.back };
}
export { LIGHT_MAX };
