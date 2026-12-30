// Runs the approved Good Hope model (Good Hope/3d-model/rt/lib) in Chromium and saves its geometry for Blender.
// The painted rooms behind the windows are left out, because the mockups have a real interior.
// usage: node export_model.cjs <output folder>
const fs = require('fs'), http = require('http'), path = require('path'), { chromium } = require('playwright');
const LIB = path.join(__dirname, '..', '..', '..', 'Good Hope', '3d-model', 'rt', 'lib'), OUT = path.resolve(process.argv[2]);

// what changes in building.js on the way to the browser: each text must be there exactly once
const PATCHES = [
  ['export function roomBox(m, x0, x1, y0, y1, zf, zb, o = {}) {', 'const NOWHERE = new Mesh();\nexport const CHAIRS = [];\nexport function roomBox(m, x0, x1, y0, y1, zf, zb, o = {}) { m = NOWHERE;'],
  ['m.quad([p[0], bot, p[1]], [q[0], bot, q[1]]', 'NOWHERE.quad([p[0], bot, p[1]], [q[0], bot, q[1]]'], // painted drapes
  ["m.box(3.1, 0, MID, X.e - 3.1, 15.6, -5.92, W, 0, '-z');", ''], // the closed white core behind the rooms
  ['function chair(m, x, y, z, ry) {', 'function chair(m, x, y, z, ry) { CHAIRS.push([x, y, z, ry]); return;'], // real chairs are used instead
];
const patched = () => PATCHES.reduce((s, [a, b]) => { if (s.split(a).length !== 2) throw Error('building.js has changed near: ' + a); return s.replace(a, () => b); }, fs.readFileSync(path.join(LIB, 'building.js'), 'utf8'));

const PAGE = `<!doctype html><script type="module">
import { complete, CHAIRS } from '/building.js'; import { site } from '/site.js'; import { M } from '/mats.js';
const send = (name, data) => fetch('/save?name=' + name, { method: 'POST', body: data });
const mesh = async (name, m) => { await send(name + '.pos', m.p.a.slice(0, m.nt * 9)); await send(name + '.att', m.a.a.slice(0, m.nt * 8)); return m.nt; };
try {
  const info = { materials: Object.keys(M), chairs: CHAIRS, meshes: {}, instances: [] };
  info.meshes.building = await mesh('building', complete());
  let n = 0; const S = { asset: async name => name, mesh: m => { const id = n++ ? 'pot' + (n - 1) : 'ground'; S.list.push([id, m]); return id; }, list: [], add: (what, M, tint, seed) => info.instances.push({ what, M, tint, seed }) };
  await site(S, { kind: 'front', cars: false, people: false });
  for (const [id, m] of S.list) info.meshes[id] = await mesh(id, m);
  await send('info.json', JSON.stringify(info)); document.title = 'done';
} catch (e) { document.title = 'failed: ' + e.stack; }
</script>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/save') { const b = []; q.on('data', d => b.push(d)); q.on('end', () => { fs.writeFileSync(path.join(OUT, path.basename(u.searchParams.get('name'))), Buffer.concat(b)); r.end('ok'); }); return; }
    if (u.pathname === '/') { r.setHeader('content-type', 'text/html'); return r.end(PAGE); }
    r.setHeader('content-type', 'text/javascript'); r.end(u.pathname === '/building.js' ? patched() : fs.readFileSync(path.join(LIB, path.basename(u.pathname))));
  }).listen(0);
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', e => console.error(e)); await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => document.title, null, { timeout: 120000 }); const title = await page.title(); await browser.close(); server.close();
  if (title !== 'done') { console.error(title); process.exit(1); }
  const info = JSON.parse(fs.readFileSync(path.join(OUT, 'info.json'))); console.log(info.meshes, info.instances.length, 'instances', [...new Set(info.instances.map(i => i.what))].join(' '));
})();
