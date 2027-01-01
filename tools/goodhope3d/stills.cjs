// node stills.cjs folder [names ...]: photographs the finished live page, wide and upright (see stills.py)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const VIEWS = ['front', 'gate', 'right', 'back', 'left', 'above', 'opened', 'living', 'kitchen', 'bedroom', 'bedroom2', 'sitout', 'lobby'], site = process.env.SITE || 'http://localhost:5173';
(async () => {
  const [folder, ...only] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [shape, width, height, deviceScaleFactor] of [['wide', 1920, 1080, 2], ['upright', 585, 1266, 3]]) {
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor });
    if (process.env.THREE_DIR) await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const f = path.join(process.env.THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.170.0/', '')); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); }); // three.js from a local copy
    const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('page error', String(e.stack || e).slice(0, 600)));
    await p.goto(`${site}/good-hope-flats.html?still&3d&tier=ultra`); await p.waitForFunction('window.__gh', null, { timeout: 300000 }); p.setDefaultTimeout(600000);
    await p.addStyleTag({ content: 'body * { visibility: hidden !important; } #hero canvas { visibility: visible !important; }' });
    await p.evaluate(() => { window.__gh.scene.getObjectByName('Rings').material.visible = false; }); // no circles to walk to
    for (const name of VIEWS.filter((n) => !only.length || only.includes(n))) {
      await p.evaluate(async (name) => {
        const g = window.__gh, now = { seconds: 0, force: true };
        if (name === 'opened') await g.tour.open(2, now); else if (name === 'lobby') await g.tour.room(4, name, { level: 0, ...now }); else if (g.OUTSIDE[name]) await g.tour.outside(name, now); else await g.tour.room(0, name, { level: 2, ...now });
        for (let i = 0; i < 8; i++) g.rooms?.update(); // all pictures of the furniture
        while (g.rooms?.reflections.update()); // what shiny things mirror is drawn one direction at a time
        g.tour.adapt(Infinity); g.draw(0, 0); g.draw(0, 0); await new Promise((r) => setTimeout(r, 100));
      }, name);
      await p.screenshot({ path: path.join(folder, `still_${name}_${shape}.png`) }); console.log(name, shape);
    }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
