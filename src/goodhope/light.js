import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { DIR } from './files.js';
import { texture } from '../hero/assets.js';
import { LIVE } from '../hero/prefetch.js';

/**
 * Light that several parts of the model share.
 *
 * The sun is live: a shadow map drawn once for everything that stands still, and a small second one drawn every frame
 * for the cars and people that move. Light from the sky and light thrown back by walls and ground was worked out offline
 * (tools/goodhope3d) and is stored with the surfaces, as brightness of a white wall: `light * PI * unit` is irradiance.
 * For level ground there are two pictures from above, `near` (the plot and the road) and `far`; their right half holds the
 * share of the sun that gets there, which is used where the shadow map ends.
 */
export const LIGHT_MAX = 3;
const f = (n) => Number(n).toFixed(6);

export const GROUND_LIGHT_GLSL = /* glsl */`
  uniform sampler2D tNear, tFar; uniform vec4 uNear, uFar; // left, top edge and 1 / size of the pictures, in metres
  vec4 fromAbove(sampler2D map, vec2 q) { // rgb: light without the sun, a: share of the sun
    q = clamp(q, 0.002, 0.998); vec3 l = textureLod(map, vec2(q.x * 0.5, q.y), 0.0).rgb; float s = textureLod(map, vec2(q.x * 0.5 + 0.5, q.y), 0.0).g;
    return vec4(l * l * ${f(LIGHT_MAX)}, s);
  }
  vec4 groundLight(vec2 p) {
    vec2 a = (p - uNear.xy) * uNear.zw, b = (p - uFar.xy) * uFar.zw, e = min(a, 1.0 - a), g = min(b, 1.0 - b);
    float k = smoothstep(0.0, 0.03, min(e.x, e.y)), away = smoothstep(0.0, 0.05, min(g.x, g.y));
    vec4 l = vec4(0.72, 0.68, 0.66, 0.8); if (k < 1.0 && away > 0.0) l = mix(l, fromAbove(tFar, b), away); if (k > 0.0) l = mix(l, fromAbove(tNear, a), k); return l;
  }`;

/** The big shadow map blended over nine of its dots (they are 2 to 6 cm wide): shadows with round edges, for what one looks at from close by. */
export const ROUND_SHADOW_GLSL = /* glsl */`
  float roundShadow(sampler2D map, vec2 size, vec3 c) {
    vec2 q = c.xy * size, i = floor(q), t = q - i - 0.5; vec3 x = vec3(0.5 * (0.5 - t.x) * (0.5 - t.x), 0.75 - t.x * t.x, 0.5 * (0.5 + t.x) * (0.5 + t.x)), y = vec3(0.5 * (0.5 - t.y) * (0.5 - t.y), 0.75 - t.y * t.y, 0.5 * (0.5 + t.y) * (0.5 + t.y)); float s = 0.0;
    for (int b = 0; b < 3; b++) for (int a = 0; a < 3; a++) s += x[a] * y[b] * texture2DCompare(map, (i + vec2(float(a), float(b)) - 0.5) / size, c.z);
    return s;
  }`;

/** Shadows of the things that move: their own depth picture, in the same frame as the sun's shadow map. */
export const MOVING_GLSL = /* glsl */`
  uniform highp sampler2DShadow tMoving; uniform mat4 uMoving; uniform float uMovingTexel;
  float movingShade(vec3 p) {
    vec4 c = uMoving * vec4(p, 1.0); if (any(lessThan(c.xyz, vec3(0.002))) || any(greaterThan(c.xyz, vec3(0.998)))) return 1.0;
    float s = 0.0, t = uMovingTexel; c.z -= 0.0006;
    s += textureLod(tMoving, c.xyz + vec3(-t, -t * 0.4, 0.0), 0.0); s += textureLod(tMoving, c.xyz + vec3(t * 0.4, -t, 0.0), 0.0); s += textureLod(tMoving, c.xyz + vec3(t, t * 0.4, 0.0), 0.0); s += textureLod(tMoving, c.xyz + vec3(-t * 0.4, t, 0.0), 0.0);
    return s * 0.25;
  }`;

export function createLight({ renderer, lights, ground }) {
  const [near, far] = ['near', 'far'].map((k) => texture(`${DIR}ground-${k}.webp`, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
  const rect = ([x0, y0, x1, y1]) => new THREE.Vector4(x0, -y1, 1 / (x1 - x0), 1 / (y1 - y0));
  const size = QUALITY.moving, target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
  target.depthTexture.compareFunction = THREE.LessEqualCompare; target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.LinearFilter;
  renderer.initRenderTarget(target); // rooms may be photographed before the first frame
  const uniforms = {
    tNear: { value: near }, tFar: { value: far }, uNear: { value: rect(ground.near) }, uFar: { value: rect(ground.far) },
    tNoise: { value: texture(`${LIVE}surface/noise.webp`, { repeat: true, anisotropy: 8 }) }, tDetail: { value: texture(`${LIVE}surface/ground-detail.webp`, { repeat: true, anisotropy: 8 }) }, tWood: { value: texture(`${LIVE}surface/wood.webp`, { repeat: true, anisotropy: 8 }) },
    tMoving: { value: target.depthTexture }, uMoving: { value: new THREE.Matrix4() }, uMovingTexel: { value: 1 / size }, uSun: { value: lights.sunDir }, uBlades: { value: new THREE.Vector3() }, // how far the blades of grass reach (lawn.js)
  };

  // ---- the second shadow map ----
  const stage = new THREE.Scene(), depth = new THREE.MeshBasicMaterial({ colorWrite: false }); stage.matrixAutoUpdate = false;
  const toUv = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  /** Draw `objects` (they need `userData.shadowMaterial`, or cast as they are) into it. */
  function drawMoving(objects) {
    const cam = lights.sun.shadow.camera, kept = [];
    cam.updateMatrixWorld(); uniforms.uMoving.value.multiplyMatrices(toUv, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const before = renderer.getRenderTarget(), layers = cam.layers.mask; cam.layers.enableAll();
    for (const o of objects) { if (!o.visible) continue; kept.push([o, o.parent, o.material]); }
    renderer.setRenderTarget(target); renderer.clear(false, true, false);
    for (const [o] of kept) { stage.children.push(o); if (o.isMesh) o.material = o.userData.shadowMaterial ?? depth; }
    const auto = stage.matrixWorldAutoUpdate; stage.matrixWorldAutoUpdate = false; renderer.render(stage, cam); stage.matrixWorldAutoUpdate = auto;
    for (const [o, , m] of kept) if (o.isMesh) o.material = m;
    stage.children.length = 0; cam.layers.mask = layers; renderer.setRenderTarget(before);
  }
  /** What `drawMoving` will draw, for hero/prepare.js. */
  const orderMoving = (prepare, objects) => prepare.order(objects.map((o) => prepare.as(o, o.userData.shadowMaterial ?? depth)), { target, within: stage });
  return { uniforms, drawMoving, orderMoving, ready: Promise.all([near, far, uniforms.tNoise.value, uniforms.tDetail.value, uniforms.tWood.value].map((t) => t.ready)) };
}

/**
 * GLSL for a standard material's `lights_fragment_begin`: the sun counts `sunlit` times, and moving things shade it too.
 * `stored`: the material has a vec2 `beyond` = share of the sun stored for this spot, and how far to trust the shadow map (0 to 1).
 */
export function sunChunk({ stored = false } = {}) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunlit;')
    .replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;)/, '$1\n\t\tif ( directLight.color.g > 0.0 ) directLight.color *= movingShade( vPos );');
  return stored ? chunk.replace(/directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*);/, 'directLight.color *= mix(beyond.x, $1, beyond.y);') : chunk;
}
/** Is this spot inside the sun's shadow map? 1 = yes; 0 = use the stored share of the sun. */
export const IN_MAP_GLSL = /* glsl */`
  float inShadowMap() {
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy); return smoothstep(0.0, 0.07, min(e.x, e.y));
    #else
      return 0.0;
    #endif
  }`;
export const UNIT_PI = f(Math.PI * CONFIG.unit);

// Pixels at an edge are computed slightly outside the surface, where a light value can fall below zero: that showed as
// black specks. So stored light is passed on `centroid` (only where the surface covers the pixel), and nothing is darker than black.
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace('vec4( outgoingLight,', 'vec4( max( outgoingLight, 0.0 ),');
