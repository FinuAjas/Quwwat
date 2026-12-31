import * as THREE from 'three';

/**
 * Can a surface be seen, or does something stand in front of it? While the picture is drawn, the graphics card is asked
 * whether any point of the surface lies in front of everything solid (an occlusion query). The answer comes a picture or
 * two later and holds nothing up; until then, and whenever the surface has just come into view, it counts as seen.
 */
export function createSights({ renderer, camera, group }) {
  const gl = renderer.getContext(), KIND = gl.ANY_SAMPLES_PASSED_CONSERVATIVE, list = []; let picture = 0;
  const material = new THREE.ShaderMaterial({ name: 'Sight', transparent: true, colorWrite: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' });
  return {
    /** `corners`: triangles, x y z after x y z, a little in front of the surface. Returns { mesh, seen }. */
    add(corners) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)), material), s = { mesh, seen: true, query: null, open: false, waits: false, at: 0, asked: -99 };
      mesh.name = 'Sight'; mesh.renderOrder = -1; mesh.visible = false; // the first of the transparent things: all that is solid is there by then
      mesh.onBeforeRender = (_, __, eye) => {
        if (eye !== camera) return; s.at = picture; if (s.waits || (s.seen && picture - s.asked < 6)) return;
        s.query ??= gl.createQuery(); gl.beginQuery(KIND, s.query); s.open = true; s.asked = picture;
      };
      mesh.onAfterRender = () => { if (s.open) { gl.endQuery(KIND); s.open = false; s.waits = true; } };
      group.add(mesh); list.push(s); return s;
    },
    /** Once per picture, before it is drawn: which answers have arrived? */
    look() {
      picture++;
      for (const s of list) {
        if (s.waits && gl.getQueryParameter(s.query, gl.QUERY_RESULT_AVAILABLE)) { s.seen = !!gl.getQueryParameter(s.query, gl.QUERY_RESULT); s.waits = false; }
        if (!s.waits && s.at < picture - 2) { s.seen = true; s.asked = -99; } // it was out of view
      }
    },
  };
}
