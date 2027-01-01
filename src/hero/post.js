import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Smooth edges. The graphics card averages the few samples of a pixel (MSAA) before the film curve, and there something sunlit
 * counts many times as much as the shade beside it: its edge would stay a staircase. So every material ends with SQUEEZE, which
 * brings all brightness below 1, and the steps in this file read the picture through `wide`, which undoes it. Materials with
 * the fog chunk get it by themselves (see lighting.js), others add it at their end. CONFIG.post.squeeze = 1 / medium brightness; none = off.
 */
const S = CONFIG.post.squeeze;
export const SQUEEZE = S ? `gl_FragColor.rgb *= ${S.toFixed(1)} / (1.0 + ${S.toFixed(1)} * max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)));` : '';
const WIDE = `vec3 wide(vec3 c) { ${S ? `return c / (${S.toFixed(1)} * max(1.0 - max(c.r, max(c.g, c.b)), 2e-3));` : 'return c;'} }`;
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Final pass: exposure, film curve and grade in one, with the same numbers as the design pictures.
 * The curve is AgX (Troy Sobotka; polynomial fit by Benjamin Wrensch): bright colours fade towards white as on film
 * instead of clipping. `punch` deepens it, `slope` and `saturation` are its colour controls; then shadows and highlights
 * are tinted apart, over-bright greens are pulled towards olive, edges get a little crispness, corners a little shade.
 */
const GradeShader = {
  uniforms: {
    tPicture: { value: null }, tGlow: { value: null }, uExposure: { value: 1 }, uPunch: { value: 1 }, uSaturation: { value: 1 }, uSlope: { value: new THREE.Vector3(1, 1, 1) },
    uShadows: { value: new THREE.Vector3() }, uHighlights: { value: new THREE.Vector3() }, uGreens: { value: 0 }, uSharpen: { value: 0 },
    uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uStep: { value: new THREE.Vector2(1, 1) },
  },
  fragmentShader: /* glsl */`
    uniform sampler2D tPicture, tGlow; uniform float uExposure, uPunch, uSaturation, uGreens, uSharpen, uVignette, uGrain, uTime;
    uniform vec3 uSlope, uShadows, uHighlights; uniform vec2 uRes, uStep; varying vec2 vUv; // size of the canvas, size of one pixel of the picture
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    vec3 film(vec3 c) {
      const mat3 inset = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
      const mat3 outset = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
      c = inset * max(c * uExposure, 1e-10);
      vec3 x = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0), x2 = x * x, x4 = x2 * x2;
      c = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
      c = pow(max(c, 0.0), vec3(uPunch)) * uSlope;
      c = mix(vec3(dot(c, LUMA)), c, uSaturation);
      return clamp(outset * c, 0.0, 1.0);
    }
    ${WIDE}
    vec3 at(vec2 uv) { return wide(textureLod(tPicture, uv, 0.0).rgb); }
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      #ifdef GLOW
        vec3 glow = textureLod(tGlow, vUv, 0.0).rgb;
      #else
        const vec3 glow = vec3(0.0);
      #endif
      vec3 c = film(at(vUv) + glow);
      if (uSharpen > 0.0) {
        vec2 x = vec2(uStep.x, 0.0), y = vec2(0.0, uStep.y);
        vec3 around = film(at(vUv + x) + glow) + film(at(vUv - x) + glow) + film(at(vUv + y) + glow) + film(at(vUv - y) + glow);
        c += clamp(c - around * 0.25, -0.05, 0.05) * uSharpen;
      }
      float l = dot(c, LUMA), dark = pow(clamp(1.0 - l * 2.2, 0.0, 1.0), 1.5), light = clamp(l * 1.7 - 0.7, 0.0, 1.0);
      c *= 1.0 + dark * uShadows + light * uHighlights;
      float green = clamp((c.g - max(c.r, c.b)) * 5.0, 0.0, 1.0) * uGreens; l = dot(c, LUMA);
      c = mix(c, (l + (c - l) * 0.80) * vec3(1.07, 0.955, 0.92), green);
      vec2 d = vUv - 0.5; c *= 1.0 - uVignette * 1.1 * dot(d, d);
      c += (hash(vUv * uRes + fract(uTime) * 311.7) - 0.5) * uGrain * (1.0 - 0.6 * l);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

const BLUR = /* glsl */`
  uniform sampler2D tFrom; uniform vec2 uWay; uniform int uReach; uniform float uWeights[11]; varying vec2 vUv;
  void main() {
    float all = uWeights[0]; vec3 sum = textureLod(tFrom, vUv, 0.0).rgb * all;
    for (int i = 1; i < uReach; i++) { vec2 o = uWay * float(i); sum += (textureLod(tFrom, vUv + o, 0.0).rgb + textureLod(tFrom, vUv - o, 0.0).rgb) * uWeights[i]; all += 2.0 * uWeights[i]; }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;
const BRIGHT = /* glsl */`
  uniform sampler2D tFrom; uniform float uThreshold, uCap; varying vec2 vUv; ${WIDE}
  void main() { vec3 c = min(wide(textureLod(tFrom, vUv, 0.0).rgb), uCap); gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722))), 1.0); }`;
const JOIN = /* glsl */`
  uniform sampler2D t0, t1, t2, t3, t4; uniform float uShare[5]; varying vec2 vUv;
  void main() { gl_FragColor = vec4(textureLod(t0, vUv, 0.0).rgb * uShare[0] + textureLod(t1, vUv, 0.0).rgb * uShare[1] + textureLod(t2, vUv, 0.0).rgb * uShare[2] + textureLod(t3, vUv, 0.0).rgb * uShare[3] + textureLod(t4, vUv, 0.0).rgb * uShare[4], 1.0); }`;

/**
 * Glow around very bright pixels only: sun glints on water, glass and car paint. The bright spots are blurred five times,
 * each time wider and at half the size. The sums are those of three.js' UnrealBloomPass, but it lays the glow over the
 * picture, which means smoothing the edges of the whole picture a second time; here the last pass adds it.
 */
function createGlow(pass, { strength, radius, threshold, cap }) {
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), bright = target(), steps = [3, 5, 7, 9, 11].map((reach) => ({ reach, across: target(), down: target(), weights: Array.from({ length: 11 }, (_, i) => Math.exp((-0.5 * i * i) / (reach * reach))) }));
  const take = pass('GlowBright', BRIGHT, { tFrom: { value: null }, uThreshold: { value: threshold }, uCap: { value: cap } });
  const blur = pass('GlowBlur', BLUR, { tFrom: { value: null }, uWay: { value: new THREE.Vector2() }, uReach: { value: 3 }, uWeights: { value: steps[0].weights } });
  const join = pass('GlowJoin', JOIN, { ...Object.fromEntries(steps.map((s, i) => [`t${i}`, { value: s.down.texture }])), uShare: { value: [0, 0, 0, 0, 0] } });
  const glow = {
    strength, threshold, cap, // cap: a glint is thousands of times brighter than what is around it; without a limit one spark of sun would veil the whole picture
    target: steps[0].across, texture: steps[0].across.texture, passes: [[take, bright], [blur, bright], [join, bright]],
    setSize(w, h) { let x = w, y = h; for (const s of steps) { x = Math.max(1, Math.round(x / 2)); y = Math.max(1, Math.round(y / 2)); if (s === steps[0]) bright.setSize(x, y); s.across.setSize(x, y); s.down.setSize(x, y); } },
    draw(picture) {
      take.uniforms.tFrom.value = picture; take.uniforms.uThreshold.value = glow.threshold; take.uniforms.uCap.value = glow.cap; take.draw(bright);
      const u = blur.uniforms; let from = bright;
      for (const s of steps) {
        u.uReach.value = s.reach; u.uWeights.value = s.weights;
        u.tFrom.value = from.texture; u.uWay.value.set(1 / s.across.width, 0); blur.draw(s.across);
        u.tFrom.value = s.across.texture; u.uWay.value.set(0, 1 / s.across.height); blur.draw(s.down); from = s.down;
      }
      const share = [1, 0.8, 0.6, 0.4, 0.2].map((f) => glow.strength * (f + (1.2 - 2 * f) * radius)), all = share.reduce((a, v) => a + v); join.uniforms.uShare.value = share.map((v) => v * all); join.draw(steps[0].across);
    },
  };
  return glow;
}

/**
 * From the scene to the screen (each stage optional per quality tier):
 * scene (HDR, MSAA) → glow → film curve + grade. (Contact shading is part of the light stored in the model.)
 *
 * The scene is drawn into a picture of its own, which may have fewer pixels than the canvas: `setSharpness` (see performance.js).
 */
export function createPost(renderer, scene, camera) {
  const P = CONFIG.post, eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.BufferGeometry(), size = new THREE.Vector2(1, 1);
  sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3)); sheet.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  /** A step that fills a whole picture. */
  function pass(name, fragmentShader, uniforms, defines = {}) {
    const material = new THREE.ShaderMaterial({ name, uniforms, defines, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }), mesh = new THREE.Mesh(sheet, material); mesh.frustumCulled = false; // toneMapped: the film curve is in the last shader, three.js must not add its own
    return { mesh, uniforms, draw(target) { renderer.setRenderTarget(target); renderer.render(mesh, eye); } };
  }

  // one picture with every pixel of the canvas and one with fewer, so that going back and forth between them costs nothing
  const slim = QUALITY.packed && S && renderer.extensions.has('EXT_color_buffer_float') ? { format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' } : {}; // half the memory per sample; enough once brightness is squeezed
  const pictures = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: QUALITY.msaa, resolveDepthBuffer: false, ...slim })); let picture = pictures[0], sharpness = 1;
  const glow = QUALITY.bloom ? createGlow(pass, P.bloom) : null;
  const grade = pass('Grade', GradeShader.fragmentShader, GradeShader.uniforms, glow ? { GLOW: '' } : {}), u = grade.uniforms;
  u.uVignette.value = P.vignette; u.uGrain.value = P.grain; u.uSharpen.value = P.sharpen; u.tGlow.value = glow?.texture ?? null;

  function setGrade(g) {
    u.uPunch.value = g.punch; u.uSaturation.value = g.saturation; u.uGreens.value = g.greens;
    u.uSlope.value.fromArray(g.slope); u.uShadows.value.fromArray(g.shadows); u.uHighlights.value.fromArray(g.highlights);
  }
  setGrade(CONFIG.grade);

  function fit() {
    picture = pictures[sharpness < 1 ? 1 : 0]; const w = Math.max(1, Math.round(size.x * sharpness)), h = Math.max(1, Math.round(size.y * sharpness));
    if (picture.width !== w || picture.height !== h) picture.setSize(w, h); u.uStep.value.set(1 / w, 1 / h);
  }
  let glows = Boolean(glow);
  /** Without the glow a picture costs less; the last step then adds black. */
  function setGlow(on) { if (!glow || on === glows) return; glows = on; if (!on) { const before = renderer.getRenderTarget(); renderer.setRenderTarget(glow.target); renderer.clear(); renderer.setRenderTarget(before); } }
  return {
    grade, glow, setGrade, setGlow,
    /** The steps after the scene, with where they are drawn to (null = canvas), for prepare.js. */
    passes: [...(glow?.passes ?? []), [grade, null]],
    get picture() { return picture; },
    /** Share of the canvas' width and height with which the scene is drawn. */
    get sharpness() { return sharpness; },
    setSharpness(share) { if (share === sharpness) return; sharpness = share; fit(); },
    render() {
      const before = renderer.getRenderTarget(); renderer.setRenderTarget(picture); renderer.render(scene, camera);
      if (glows) glow.draw(picture.texture); u.tPicture.value = picture.texture; grade.draw(null); renderer.setRenderTarget(before);
    },
    /** Per-frame: the exposure (tools may change it) and the grain's seed. */
    update(t) {
      if (!reducedMotion) u.uTime.value = t;
      u.uExposure.value = renderer.toneMappingExposure;
    },
    /** Call after the canvas has changed its size. */
    setSize() { renderer.getDrawingBufferSize(size); size.set(Math.max(1, size.x), Math.max(1, size.y)); u.uRes.value.copy(size); glow?.setSize(size.x, size.y); fit(); },
  };
}
