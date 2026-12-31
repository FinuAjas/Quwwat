// node photograph.cjs FOLDER [cards] [icons]: takes the pictures make.py needs (the local server must run: python serve.py)
//   cards: both live 3D models, 2400 x 1260, as FOLDER/good-hope-flats.png and FOLDER/mountain-courtyard.png
//   icons: every FOLDER/icon-<size>.svg as FOLDER/icon-<size>.png
// Needs playwright. THREE_DIR = folder of the npm package three, when its CDN cannot be reached.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const site = process.env.SITE || 'http://localhost:5173';
// [camera], [what it looks at] in the scene's metres; the building stands in the middle square, the part a small preview keeps
const VIEWS = {
  'good-hope-flats': { at: [-13.5, 6.4, 40.5], look: [9, 9.6, 0], fov: 35 },
  'mountain-courtyard': { at: [-20, 30, 56], look: [-27.5, 12.5, -24], fov: 30 },
};
(async () => {
  const [folder, ...what] = process.argv.slice(2), all = !what.length;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (all || what.includes('icons')) {
    const p = await b.newPage();
    for (const f of fs.readdirSync(folder).filter((f) => /^icon-\d+\.svg$/.test(f))) {
      const n = +f.match(/\d+/)[0]; await p.setViewportSize({ width: n, height: n });
      await p.setContent(`<style>body { margin: 0; } svg { display: block; width: ${n}px; height: ${n}px; }</style>${fs.readFileSync(path.join(folder, f), 'utf8')}`);
      await p.screenshot({ path: path.join(folder, `icon-${n}.png`), omitBackground: true });
    }
  }
  if (all || what.includes('cards')) for (const [name, v] of Object.entries(VIEWS)) {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
    if (process.env.THREE_DIR) await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const f = path.join(process.env.THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.170.0/', '')); return r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); });
    const p = await ctx.newPage(); p.setDefaultTimeout(600000); p.on('pageerror', (e) => console.log('page error', String(e.stack || e).slice(0, 600)));
    await p.addInitScript(() => { let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); }); // the same trees, people and cars each time
    await p.goto(`${site}/${name}.html?3d&still&tier=ultra`);
    if (name === 'good-hope-flats') {
      await p.waitForFunction('window.__gh'); await p.addStyleTag({ content: 'body * { visibility: hidden !important; } #hero canvas { visibility: visible !important; }' });
      await p.evaluate(async ({ at, look, fov }) => {
        const g = window.__gh, V = g.THREE.Vector3; await g.tour.outside('front', { seconds: 0 }); g.scene.getObjectByName('Rings').material.visible = false;
        await g.rig.go({ pos: new V(...at), target: new V(...look), fov, shift: 0 }, { mode: 'orbit', seconds: 0 }); g.tour.adapt(Infinity);
        for (let i = 0; i < 4; i++) g.draw(i ? 0 : 3, 0); await new Promise((r) => setTimeout(r, 100));
      }, v);
      await p.screenshot({ path: path.join(folder, `${name}.png`) });
    } else {
      await p.waitForFunction('window.__hero');
      const url = await p.evaluate(async ({ at, look, fov }) => {
        const h = window.__hero, c = h.camera; h.renderer.setAnimationLoop(null); await h.partsReady;
        c.clearViewOffset(); c.fov = fov; c.position.set(...at); c.lookAt(...look); c.updateProjectionMatrix(); c.updateMatrixWorld();
        h.detail(c); h.traffic.update(5); h.motion.update(5); h.birds.update(5, c); h.fountain.update(5, c, h.renderer.domElement.height);
        h.post.setSharpness?.(1); h.post.update(5); h.post.render(); h.post.render(); return h.renderer.domElement.toDataURL('image/png');
      }, v);
      fs.writeFileSync(path.join(folder, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log(name); await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
