// node windows.cjs folder [address of the local server] [numbers of single openings]: photographs the finished rooms from their windows (see windows.py)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const args = process.argv.slice(3), [folder] = process.argv.slice(2), site = args.find((a) => /^http/.test(a)) ?? 'http://localhost:5173', only = args.filter((a) => /^\d+$/.test(a)).map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
  if (process.env.THREE_DIR) await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const f = path.join(process.env.THREE_DIR, new URL(r.request().url()).pathname.replace('/npm/three@0.170.0/', '')); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); }); // three.js from a local copy
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('page error', String(e.stack || e).slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 600)); });
  await p.goto(`${site}/good-hope-flats.html?still&3d&tier=high`); await p.waitForFunction('window.__gh', null, { timeout: 300000 }); p.setDefaultTimeout(1800000);
  const got = await p.evaluate(async (only) => (await import('/tools/goodhope3d/windows_page.js')).capture(window.__gh, { only }), only), TILES = 6;
  for (const [name, { size, data }] of Object.entries(got)) {
    const file = path.join(folder, `windows_${name}.rgba`), all = Buffer.from(data, 'base64'), side = size[0] / TILES, keep = only.length ? fs.readFileSync(file) : all;
    for (const n of only) for (let y = 0; y < side; y++) { const at = ((Math.floor(n / TILES) * side + y) * size[0] + (n % TILES) * side) * 4; all.copy(keep, at, at, at + side * 4); } // the others stay as they were
    fs.writeFileSync(file, keep); console.log(name, size.join(' x '), only.length ? `only ${only}` : '');
  }
  fs.writeFileSync(path.join(folder, 'windows.json'), JSON.stringify(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.size])))); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
