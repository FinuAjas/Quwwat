import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CONFIG, QUALITY } from './config.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * Final pass: exposure, film curve and grade in one, with the same numbers as the design pictures.
 * The curve is AgX (Troy Sobotka; polynomial fit by Benjamin Wrensch): bright colours fade towards white as on film
 * instead of clipping. `punch` deepens it, `slope` and `saturation` are its colour controls; then shadows and highlights
 * are tinted apart, over-bright greens are pulled towards olive, edges get a little crispness, corners a little shade.
 */
const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null }, uExposure: { value: 1 }, uPunch: { value: 1 }, uSaturation: { value: 1 }, uSlope: { value: new THREE.Vector3(1, 1, 1) },
    uShadows: { value: new THREE.Vector3() }, uHighlights: { value: new THREE.Vector3() }, uGreens: { value: 0 }, uSharpen: { value: 0 },
    uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: VERT,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uExposure, uPunch, uSaturation, uGreens, uSharpen, uVignette, uGrain, uTime;
    uniform vec3 uSlope, uShadows, uHighlights; uniform vec2 uRes; varying vec2 vUv;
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
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec3 c = film(texture2D(tDiffuse, vUv).rgb); vec2 px = 1.0 / uRes;
      if (uSharpen > 0.0) {
        vec3 around = film(texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb) + film(texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb) + film(texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb) + film(texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb);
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

/**
 * Post-processing chain (each stage optional per quality tier):
 * scene (HDR, MSAA) → bloom → film curve + grade. (Contact shading is part of the light stored in the model.)
 */
export function createPost(renderer, scene, camera) {
  const P = CONFIG.post;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const w0 = Math.max(1, size.x), h0 = Math.max(1, size.y);
  const target = new THREE.WebGLRenderTarget(w0, h0, { type: THREE.HalfFloatType, samples: QUALITY.msaa });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  // Bloom: only very bright (HDR) pixels — sun glints on water, glass and car paint.
  let bloom = null;
  if (QUALITY.bloom) {
    bloom = new UnrealBloomPass(new THREE.Vector2(w0, h0), P.bloom.strength, P.bloom.radius, P.bloom.threshold);
    // a glint is thousands of times brighter than what is around it: cap it, or one spark of sun would veil the whole picture
    const bright = bloom.materialHighPassFilter;
    bright.uniforms.cap = { value: P.bloom.cap };
    bright.fragmentShader = `uniform float cap;\n${bright.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'min( texture2D( tDiffuse, vUv ), vec4( cap ) );')}`;
    composer.addPass(bloom);
  }

  const grade = new ShaderPass(GradeShader);
  grade.material.toneMapped = false; // the film curve is in the shader: three.js must not add its own on the way to screen
  grade.uniforms.uVignette.value = P.vignette;
  grade.uniforms.uGrain.value = P.grain;
  grade.uniforms.uSharpen.value = P.sharpen;
  composer.addPass(grade);

  function setGrade(g) {
    const u = grade.uniforms;
    u.uPunch.value = g.punch; u.uSaturation.value = g.saturation; u.uGreens.value = g.greens;
    u.uSlope.value.fromArray(g.slope); u.uShadows.value.fromArray(g.shadows); u.uHighlights.value.fromArray(g.highlights);
  }
  setGrade(CONFIG.grade);

  function sizeUniforms() {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    grade.uniforms.uRes.value.set(Math.max(1, s.x), Math.max(1, s.y));
  }
  sizeUniforms();

  return {
    composer, grade, bloom, setGrade,
    render: () => composer.render(),
    /** Per-frame: the exposure (popups and tools may change it) and the grain's seed. */
    update(t) {
      if (!reducedMotion) grade.uniforms.uTime.value = t;
      grade.uniforms.uExposure.value = renderer.toneMappingExposure;
    },
    /** Call after the canvas size or pixel ratio changes. */
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(Math.max(1, w), Math.max(1, h));
      sizeUniforms();
    },
  };
}
