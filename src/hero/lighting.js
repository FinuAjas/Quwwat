import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { texture } from './assets.js';
import { LIVE } from './prefetch.js';
import { isEmpty } from './prepare.js';
import { createSunShade } from './shade.js';

const SKY = CONFIG.sky.path ?? `${LIVE}sky/`;

/**
 * Outdoor lighting:
 *  - the sun: a directional light with soft shadows (fitted to the site once the model is loaded)
 *  - the sky: ray-marched clouds, computed offline (tools/live3d), used as the visible background and, pre-filtered, as
 *    the light and reflections on everything, so glass, water and car paint mirror the same clouds the visitor sees
 *  - haze that thins with height and glows towards the sun
 * `ready` resolves once the sky pictures have arrived and the light from them has been worked out.
 */
export function setupLighting(scene, renderer) {
  installAtmosphere(); // must run before any material is compiled
  const center = new THREE.Vector3().fromArray(CONFIG.siteCenter);

  const s = CONFIG.sun;
  const sun = new THREE.DirectionalLight(colour(s.color), s.intensity);
  sun.name = 'Sun';
  sun.position.copy(center).add(new THREE.Vector3().fromArray(s.position));
  sun.target.position.copy(center);
  if (QUALITY.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(QUALITY.shadowMapSize);
    const e = s.shadowExtent;
    Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 20, far: s.shadowFar });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.35;
    setSoftness(sun);
  }
  const shade = QUALITY.shadows ? createSunShade({ renderer, sun }) : null;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3().fromArray(s.position).normalize();

  const sky = createSky(sunDir);
  scene.add(sky.dome);
  scene.fog = new THREE.Fog(0xffffff, 0, 0); // switches the haze on; its distances are not used, its colour darkens the outside (see installAtmosphere)

  /** Light and reflections from the sky, pre-filtered for every roughness. */
  function bakeEnvironment() {
    const envScene = new THREE.Scene();
    envScene.add(sky.environment);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const old = scene.environment;
    scene.environment = pmrem.fromScene(envScene, 0, 0.1, 10).texture;
    old?.dispose();
    pmrem.dispose();
  }
  bakeEnvironment();
  const ready = sky.load().then((loaded) => { if (loaded) bakeEnvironment(); });

  /**
   * Tighten the shadow camera around the given objects (in light space) so the whole shadow map
   * is spent on the site instead of on empty forest. Call once after the model is added.
   */
  function fitShadows(objects, margin = 22) {
    if (!sun.castShadow) return;
    const box = new THREE.Box3();
    objects.filter(Boolean).forEach((o) => box.expandByObject(o));
    if (box.isEmpty()) return;
    box.expandByScalar(margin);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    const view = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up).setPosition(sun.position).invert();
    const p = new THREE.Vector3(), b = new THREE.Box3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(view);
      b.expandByPoint(p);
    }
    cam.left = b.min.x; cam.right = b.max.x; cam.bottom = b.min.y; cam.top = b.max.y;
    cam.near = Math.max(1, -b.max.z - 260); // keep tall trees between the sun and the site as casters
    cam.far = -b.min.z + 40;
    cam.updateProjectionMatrix();
    const texel = Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / sun.shadow.mapSize.x;
    sun.shadow.normalBias = THREE.MathUtils.clamp(texel * 1.6, 0.03, 0.5);
    setSoftness(sun);
    return { width: b.max.x - b.min.x, height: b.max.y - b.min.y, texel };
  }

  /**
   * Everything that stands still goes into the sun's shadow map, once. The camera for that sees all layers (some things have a simpler copy
   * for their shadow on a layer of its own) and looks away from the site. Should the map turn out to be empty (see `isEmpty`), it is drawn again and `onRepeat` is called.
   */
  let drawn = 0, tries = 3;
  function drawShadows(onRepeat = () => {}) {
    if (!shade) return; const trees = scene.getObjectByName('Forest')?.children, mine = ++drawn, { map } = sun.shadow, away = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02), tiny = new THREE.WebGLRenderTarget(1, 1), before = renderer.getRenderTarget(); away.position.set(0, 4000, 0); away.lookAt(0, 8000, 0.1); away.updateMatrixWorld();
    shade.refresh((layer) => { if (layer === null) away.layers.enableAll(); else away.layers.set(layer); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(tiny); renderer.render(scene, away); renderer.setRenderTarget(before); }, trees); tiny.dispose();
    isEmpty(renderer, map, { y: map.height / 2, blank: 255 }).then((lost) => { if (!lost || mine !== drawn || tries < 1) return; tries--; shade.forget(); drawShadows(onRepeat); onRepeat(); });
  }

  return { sun, sunDir, sky, ready, fitShadows, drawShadows, shade };
}

/** A colour given as 0xrrggbb, or as linear [r, g, b] (which may go above 1). */
export const colour = (c) => (Array.isArray(c) ? new THREE.Color().setRGB(...c) : new THREE.Color(c));

/**
 * The sky. Two pictures, both the full circle of compass bearings wide (left edge = north): `sky-dome` covers horizon to
 * zenith at low resolution, `sky-horizon` is a sharp strip from 1 degree below the horizon to 24 above (or CONFIG.sky.strip). Brightness is
 * stored as a cube root (1 = 36), so the dark blue and the bright cloud edges both keep fine steps.
 * What cars, windows and water mirror is a third picture, `around`: the full panorama seen from the middle of the site,
 * with the buildings and trees in it.
 * Until they arrive it is a plain gradient with a glow around the sun.
 */
function createSky(sunDir) {
  const [low, high] = (CONFIG.sky.strip ?? [-1, 24]).map((v) => v.toFixed(1)); // elevations between which `sky-horizon` lies
  const WISPS = CONFIG.sky.wisps; // optional: [degrees by which cloud edges are drawn out, elevation above which, unevenness of the clouds themselves]
  const k = CONFIG.sky, sun = colour(CONFIG.sun.color).multiplyScalar(CONFIG.sun.intensity);
  const uniforms = {
    top: { value: colour(k.top) }, horizon: { value: colour(k.horizon) }, ground: { value: colour(k.ground) },
    gain: { value: k.gain }, sunDir: { value: sunDir.clone() }, sun: { value: sun },
    tDome: { value: null }, tHorizon: { value: null }, tAround: { value: null }, tNoise: { value: null }, unit: { value: CONFIG.unit },
  };
  const material = (environment) => new THREE.ShaderMaterial({
    name: environment ? 'SkyLight' : 'Sky', side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms,
    defines: environment ? { ENVIRONMENT: '' } : {},
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.999999; }`,
    fragmentShader: /* glsl */`
      uniform vec3 top, horizon, ground, sunDir, sun; uniform float gain, unit; uniform sampler2D tDome, tHorizon, tAround, tNoise; varying vec3 vDir;
      vec3 decode(vec4 c) { return c.rgb * c.rgb * c.rgb * 36.0; }
      void main() {
        vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1.0, 1.0))), s = max(dot(d, sunDir), 0.0);
        #if defined( ENVIRONMENT ) && defined( AROUND )
          gl_FragColor = vec4(decode(textureLod(tAround, vec2(atan(d.x, -d.z) / 6.2831853, clamp(0.5 - el / 180.0, 0.002, 0.998)), 0.0)) * unit, 1.0); return;
        #endif
        #ifdef PICTURE
          float u = atan(d.x, -d.z) / 6.2831853, billow = 0.0;
          ${WISPS ? `#ifndef ENVIRONMENT
            // the pictures are soft when they fill the view: fine noise pulls the edges of their clouds into wisps
            vec2 q = d.xz / (1.0 + max(d.y, 0.0)), w = texture2D(tNoise, q * 9.0).rg - 0.5 + (texture2D(tNoise, q.yx * 29.0).gr - 0.5) * 0.3; float free = smoothstep(${WISPS[1].toFixed(1)}, ${(WISPS[1] + 4).toFixed(1)}, el);
            el += w.y * free * ${WISPS[0].toFixed(2)}; u += w.x * free * ${(WISPS[0] / 360).toFixed(5)} / max(sqrt(1.0 - d.y * d.y), 0.15); billow = (w.x - w.y) * free;
          #endif` : ''}
          vec3 c = decode(textureLod(tDome, vec2(u, clamp(1.0 - el / 90.0, 0.002, 0.998)), 0.0));
          #ifndef ENVIRONMENT
            vec3 low = decode(textureLod(tHorizon, vec2(u, clamp((${high} - el) / (${high} - (${low})), 0.004, 0.99)), 0.0));
            c = mix(low, c, smoothstep(${high} - 6.0, ${high} - 1.0, el)); c *= 1.0 + billow * ${(WISPS?.[2] ?? 0).toFixed(2)} * smoothstep(0.55, 0.95, c.r / max(c.b, 1e-4)); // clouds only, not the blue
          #endif
        #else
          vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.6, d.y), 0.8)) + sun * (pow(s, 48.0) * 0.2 + pow(s, 6.0) * 0.05);
        #endif
        c *= gain;
        #ifdef ENVIRONMENT
          c = mix(ground, c, smoothstep(-0.06, 0.02, d.y)); // light from below: the sunlit land
        #else
          c += sun * 14.0 * smoothstep(0.99992, 0.99998, s); // the sun itself
          ${CONFIG.sky.halo ? 'c += sun * (0.9 * pow(max(s, 0.0), 2600.0) + 0.16 * pow(max(s, 0.0), 260.0)); // its glow, where there is no bloom' : ''}
        #endif
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sphere = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(sphere, material(false)), environment = new THREE.Mesh(sphere, material(true));
  dome.name = 'Sky';
  dome.renderOrder = 1000; // last of the solid things: only the pixels nothing else covers are computed
  dome.frustumCulled = environment.frustumCulled = false;

  async function load() {
    try {
      const [a, b, around] = await Promise.all(['sky-dome.webp', CONFIG.sky.band ?? 'sky-horizon.webp', 'around.webp'].map((f) => texture(SKY + f, { generateMipmaps: false, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping }).ready));
      if (WISPS) uniforms.tNoise.value = await texture(`${LIVE}surface/noise.webp`, { repeat: true, anisotropy: 8 }).ready;
      uniforms.tDome.value = a; uniforms.tHorizon.value = b; uniforms.tAround.value = around;
      environment.material.defines.AROUND = '';
      for (const m of [dome.material, environment.material]) { m.defines.PICTURE = ''; m.needsUpdate = true; }
      return true;
    } catch (err) { console.warn('The sky pictures could not be loaded; using a plain gradient', err); return false; }
  }
  return { dome, environment, uniforms, load };
}

/**
 * Hand the shadow shader (shade.js) its two numbers through the one spare per-light value, `shadow.radius`:
 * whole part = widest blur (UV × 16384), fraction = blur in UV per unit of shadow depth. Both depend on the
 * shadow camera's size, so call again whenever that changes. `sh` = { softness, maxBlur }.
 */
export function setSoftness(sun, sh = CONFIG.shadows) {
  const cam = sun.shadow.camera;
  const width = ((cam.right - cam.left) + (cam.top - cam.bottom)) / 2;
  const spread = Math.min(0.999, ((cam.far - cam.near) * sh.softness) / width);
  sun.shadow.radius = Math.max(1, Math.round((sh.maxBlur / width) * 16384)) + spread;
}

let atmosphereInstalled = false;
/**
 * Replaces three.js' flat distance fog with an atmosphere model, for every material at once
 * (standard, instanced foliage, water, sprites) by patching the shared fog shader chunks: haze that thins with height,
 * takes a little more blue than red out of what lies behind it, and adds the light it scatters towards the viewer
 * (strongest when looking towards the sun).
 * Its numbers come from CONFIG.haze; `scene.fog` only switches it on.
 */
function installAtmosphere() {
  if (atmosphereInstalled) return;
  atmosphereInstalled = true;
  const hz = CONFIG.haze;
  const f = (n) => Number(n).toFixed(6);
  const v3 = (c) => { const k = colour(c); return `vec3(${f(k.r)}, ${f(k.g)}, ${f(k.b)})`; };
  const sun = new THREE.Vector3().fromArray(CONFIG.sun.position).normalize();

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
    #ifdef USE_FOG
      varying float vFogDepth;
      varying vec3 vFogWorld;
    #endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */`
    #ifdef USE_FOG
      vFogDepth = -mvPosition.z;
      vFogWorld = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix); // view → world without a matrix inverse
    #endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
    #ifdef USE_FOG
      uniform vec3 fogColor;
      varying float vFogDepth;
      varying vec3 vFogWorld;
      vec3 haze(vec3 c, vec3 world) {
        vec3 ray = world - cameraPosition; float dist = length(ray); ray /= max(dist, 1e-3);
        float t = ray.y * dist / ${f(hz.height)}; // rise along the ray, in heights over which the haze thins
        float k = abs(t) > 1e-3 ? (1.0 - exp(-clamp(t, -20.0, 20.0))) / t : 1.0;
        vec3 keep = exp(-min(${f(hz.density)} * exp(-cameraPosition.y / ${f(hz.height)}) * k * dist, 6.0) * ${v3(hz.tint)});
        float g = 1.5184 - 1.44 * dot(ray, ${`vec3(${f(sun.x)}, ${f(sun.y)}, ${f(sun.z)})`}); // forward scattering
        return c * keep + (${v3(hz.sun)} * (0.02683 / (g * sqrt(g)) + 0.02387) + ${v3(hz.sky)}) * (1.0 - keep);
      }
    #endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
    #ifdef USE_FOG
      gl_FragColor.rgb = haze(gl_FragColor.rgb, vFogWorld) * fogColor; // white, unless the outside is to look darker (Good Hope, seen from a room)
    #endif`;
}
