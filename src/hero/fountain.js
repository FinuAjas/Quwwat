import * as THREE from 'three';
import { CONFIG, QUALITY } from './config.js';
import { SQUEEZE } from './post.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The fountain: drops of water on ballistic arcs, a tall jet in the middle and two rings of eighteen jets around it.
 * Each drop is drawn as a streak along its way, as a camera would see it. Every one is a pure function of time in the
 * vertex shader (launch speed + gravity), so the processor has nothing to do. With "reduce motion" on, the drops hang still.
 * The model marks the place with a node named `Fountain_Spray`, whose own simple shape is hidden.
 */
export function createFountain(scene, site, sunDir) {
  const marker = site.root.getObjectByName('Fountain_Spray');
  if (!marker) return { update() {} };
  const box = new THREE.Box3().setFromObject(marker), origin = box.isEmpty() ? marker.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3((box.min.x + box.max.x) / 2, 9.95, (box.min.z + box.max.z) / 2);
  marker.visible = false;

  const count = QUALITY.fine ? 5200 : 1100, seed = new Float32Array(count * 4), more = new Float32Array(count * 2);
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), wide = () => (rnd() + rnd() + rnd() - 1.5) / 0.5; // about normally distributed, spread 1
  for (let i = 0; i < count; i++) { seed.set([rnd(), i % 3, wide(), wide()], i * 4); more.set([rnd(), Math.exp(wide() * 0.35)], i * 2); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.instanceCount = count;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); geo.setAttribute('aMore', new THREE.InstancedBufferAttribute(more, 2));
  geo.boundingSphere = new THREE.Sphere(origin.clone(), 4);

  const uniforms = { uTime: { value: 20 }, uOrigin: { value: origin }, uPixel: { value: 0.001 }, uSun: { value: sunDir }, uLight: { value: new THREE.Color(...CONFIG.sun.color).multiplyScalar(CONFIG.sun.intensity / Math.PI) } };
  const mat = new THREE.ShaderMaterial({
    name: 'Fountain_Drops', transparent: true, depthWrite: false, uniforms,
    vertexShader: /* glsl */`
      uniform float uTime, uPixel; uniform vec3 uOrigin; attribute vec4 aSeed; attribute vec2 aMore; varying vec2 vQ; varying float vA; varying vec3 vWay;
      void main() {
        float ring = aSeed.y, v = (ring < 0.5 ? 4.4 : ring < 1.5 ? 3.6 : 2.4) * (1.0 + 0.035 * aSeed.z), el = radians((ring < 0.5 ? 86.0 : ring < 1.5 ? 72.0 : 58.0) + 2.2 * aSeed.w);
        float a = aSeed.x * 6.2831853; if (ring > 0.5) a = floor(a / 0.34907 + 0.5) * 0.34907 + 0.035 * aSeed.w;
        float life = 2.0 * v * sin(el) / 9.8 + 0.25, t = fract(uTime / life + aMore.x) * life;
        vec3 v0 = vec3(cos(a) * cos(el), sin(el), sin(a) * cos(el)) * v, p = uOrigin + v0 * t - vec3(0.0, 4.9 * t * t, 0.0), way = v0 - vec3(0.0, 9.8 * t, 0.0);
        vec4 m = viewMatrix * vec4(p, 1.0); vec2 d = (viewMatrix * vec4(way, 0.0)).xy; float speed = length(d);
        d = speed > 1e-3 ? d / speed : vec2(0.0, 1.0); float w = 0.0036 * aMore.y, thin = max(w, uPixel * -m.z * 0.5); // at least about a pixel wide, then fainter instead
        m.xy += d * position.y * (speed / 160.0 + thin) + vec2(d.y, -d.x) * position.x * thin;
        vQ = position.xy; vA = 0.62 * min(1.0, w / thin * 2.0) * smoothstep(0.0, 0.03, t) * step(7.72, p.y); vWay = p - cameraPosition;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun, uLight; varying vec2 vQ; varying float vA; varying vec3 vWay;
      void main() {
        float a = vA * (1.0 - smoothstep(0.35, 1.0, dot(vQ, vQ) * 0.8)); if (a < 0.01) discard;
        float towards = max(dot(normalize(vWay), uSun), 0.0); // drops shine when the sun is behind them
        gl_FragColor = vec4(uLight * (0.15 + 0.7 * pow(towards, 6.0)) + vec3(0.045, 0.052, 0.062), a); ${SQUEEZE}
      }`,
  });
  const drops = new THREE.Mesh(geo, mat); drops.name = 'Fountain_Drops'; drops.renderOrder = 6; drops.layers.set(1);
  scene.add(drops);
  return {
    drops,
    /** The camera and the height of the picture in pixels, to keep the finest drops visible. */
    update(t, camera, height) {
      if (!reducedMotion) uniforms.uTime.value = t + 20;
      uniforms.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
    },
  };
}
