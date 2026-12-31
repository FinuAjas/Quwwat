// node windows.cjs folder [address of the local server]: photographs the finished rooms from their windows (see windows.py)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [folder, site = 'http://localhost:5173'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
  if (process.env.THREE_DIR) await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const f = path.join(process.env.THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.170.0/', '')); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); }); // three.js from a local copy
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('page error', String(e.stack || e).slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 600)); });
  await p.goto(`${site}/good-hope-flats.html?still&3d&tier=high`); await p.waitForFunction('window.__gh', null, { timeout: 300000 }); p.setDefaultTimeout(1800000);
  const got = await p.evaluate(async () => (await import('/tools/goodhope3d/windows_page.js')).capture(window.__gh));
  for (const [name, { size, data }] of Object.entries(got)) { fs.writeFileSync(path.join(folder, `windows_${name}.rgba`), Buffer.from(data, 'base64')); console.log(name, size.join(' x ')); }
  fs.writeFileSync(path.join(folder, 'windows.json'), JSON.stringify(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.size])))); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
