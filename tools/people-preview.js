/**
 * People preview: loads the real page in a hidden frame and renders stills of the people in the live scene (play area and
 * wedding guests) through the page's full post-processing. Saves them to docs/previews/ through serve.py.
 * `window.__preview.shoot({ name, target, position, fov })` renders one more view by hand.
 */
const SIZE = [1920, 1200], T = 1000; // image size; the frozen scene time in seconds
const SHOTS = [
  { name: 'people-play-area', target: [-75, 8.3, -31.6], position: [-65.5, 13.8, -18], fov: 35 },
  { name: 'people-wedding', target: [-33.4, 5.4, 8.6], position: [-45.8, 17.6, -4.8], fov: 33 },
];

const logEl = document.getElementById('log'), shotsEl = document.getElementById('shots');
const log = (msg) => { logEl.textContent += `\n${msg}`; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const frame = document.createElement('iframe');
  frame.src = '../index.html?tier=ultra';
  document.body.appendChild(frame);
  let hero = null;
  for (let i = 0; i < 600 && !hero; i++) { await sleep(200); hero = frame.contentWindow.__hero; }
  if (!hero) throw new Error('the 3D scene did not start within 2 minutes');
  await hero.partsReady; // the people for close views
  await sleep(2500);
  const { renderer, scene, camera, lights, hotspots, post, motion, detail } = hero;
  const Vector3 = camera.position.constructor; // the page's own three.js

  renderer.setAnimationLoop(null);
  hotspots.clear?.();
  const target = new Vector3();
  async function shoot({ name, target: t, position, fov = 35 }) {
    const [w, h] = SIZE;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false); post.setSize(); post.setSharpness(1);
    camera.clearViewOffset(); camera.aspect = w / h; camera.fov = fov; camera.updateProjectionMatrix();
    camera.position.fromArray(position); camera.lookAt(target.fromArray(t)); camera.updateMatrixWorld();
    motion.update(T); detail(camera);
    renderer.info.reset();
    post.update(T); post.render(); // the copy below must be taken in the same task
    const copy = document.createElement('canvas'); copy.width = w; copy.height = h;
    copy.getContext('2d').drawImage(renderer.domElement, 0, 0);
    const { triangles, calls } = renderer.info.render;
    const blob = await new Promise((r) => copy.toBlob(r, 'image/jpeg', 0.92));
    const res = await fetch(`/api/save-preview?name=${name}.jpg`, { method: 'POST', body: blob });
    const fig = document.createElement('figure');
    fig.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="" /><figcaption>${name}.jpg · ${Math.round(blob.size / 1024)} KB · ${triangles} triangles, ${calls} draw calls · ${res.ok ? 'saved' : `not saved (${res.status})`}</figcaption>`;
    shotsEl.prepend(fig);
    return { name, kb: Math.round(blob.size / 1024), saved: res.ok };
  }
  const out = [];
  for (const s of SHOTS) out.push(await shoot(s));
  log(`Saved ${out.filter((o) => o.saved).length} of ${out.length} images to docs/previews/`);
  window.__preview = { shoot, out, hero, scene, lights };
}

run().catch((err) => { log(`Failed: ${err.message}`); window.__preview = { error: String(err) }; console.error(err); });
