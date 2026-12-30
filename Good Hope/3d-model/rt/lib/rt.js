// WebGPU host: device, sky, path tracer, post, image output.
export const log = m => { console.log(m); return fetch('/log', { method: 'POST', body: typeof m === 'string' ? m : JSON.stringify(m) }); };
export const done = m => fetch('/done', { method: 'POST', body: m || 'ok' });
const txt = async f => { const r = await fetch(f); if (!r.ok) throw Error('missing ' + f); return r.text(); };
export async function initGPU() {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), L = ad.limits;
  const dev = await ad.requestDevice({ requiredFeatures: ['float32-filterable'].filter(f => ad.features.has(f)), requiredLimits: { maxBufferSize: L.maxBufferSize, maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxStorageBuffersPerShaderStage: 10 } });
  dev.lost.then(i => log('DEVICE LOST ' + i.message)); dev.addEventListener('uncapturederror', e => log('GPU ERR ' + e.error.message.slice(0, 1500))); return dev;
}
export async function mod(dev, code, name) { const m = dev.createShaderModule({ code }); const i = await m.getCompilationInfo(); const er = i.messages.filter(x => x.type === 'error'); if (er.length) { const ln = code.split('\n'); await log('WGSL ' + name + ': ' + er.slice(0, 6).map(e => `${e.lineNum}:${e.linePos} ${e.message}\n   ${(ln[e.lineNum - 1] || '').slice(Math.max(0, e.linePos - 60), e.linePos + 90)}`).join('\n')); throw Error('shader ' + name); } return m; }
const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, UB = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
export const buf = (dev, data, usage = SB) => { const b = dev.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage }); const CH = 64 << 20; for (let o = 0; o < data.byteLength; o += CH) dev.queue.writeBuffer(b, o, data.buffer, data.byteOffset + o, Math.min(CH, data.byteLength - o)); return b; };
const TU = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST;
const tex = (dev, w, h, d = 1, format = 'rgba16float') => dev.createTexture({ size: [w, h, d], dimension: d > 1 ? '3d' : '2d', format, usage: TU });
const N = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
// two-point-perspective camera: yaw only, horizon placed by cy
export function camera(o, W, H) { const a = o.yaw * Math.PI / 180, F = [Math.sin(a), 0, -Math.cos(a)], R = [Math.cos(a), 0, Math.sin(a)]; return { pos: o.pos, F, R, U: [0, 1, 0], focal: W / 2 / Math.tan(o.hfov * Math.PI / 360), cx: W * (o.cx ?? .5), cy: H * o.horizon, aper: o.aper || 0, focus: o.focus || 40 }; }
const E0 = [1.0, .965, .925];
export function sunIrr(el, turb, E) { // same transmittance as sky.wgsl
  const mu = Math.sin(el), RG = 6360, r = RG + .02, RT = 6460, L = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT), od = [0, 0, 0]; for (let i = 0; i < 200; i++) { const a = L * (i / 200) ** 2, b = L * ((i + 1) / 200) ** 2, t = (a + b) / 2, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG, m = Math.exp(-h / 1.2) * turb * (3.996e-3 + 4.4e-3 * .35), q = Math.exp(-h / 8), z = Math.max(0, 1 - Math.abs(h - 25) / 15); [5.802e-3, 13.558e-3, 33.1e-3].forEach((s, k) => od[k] += (s * q + m + [.65e-3, 1.881e-3, .085e-3][k] * z) * (b - a)); }
  return od.map((o, k) => Math.exp(-o) * E * E0[k]);
}
export async function makeSky(dev, sk, cam, W, H) {
  const m = await mod(dev, await txt('sky.wgsl'), 'sky'), nm = await mod(dev, await txt('noise3d.wgsl'), 'noise');
  const ls = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }), rs = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  const n0 = tex(dev, 128, 128, 128, 'rgba8unorm'), n1 = tex(dev, 64, 64, 64, 'rgba8unorm'), np = dev.createComputePipeline({ layout: 'auto', compute: { module: nm, entryPoint: 'main' } });
  for (const [t, s, k] of [[n0, 128, 0], [n1, 64, 1]]) { const e = dev.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(np); p.setBindGroup(0, dev.createBindGroup({ layout: np.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: { buffer: buf(dev, new Uint32Array([s, k, 0, 0]), UB) } }] })); p.dispatchWorkgroups(s / 4, s / 4, s / 4); p.end(); dev.queue.submit([e.finish()]); }
  const tT = tex(dev, 256, 64), mT = tex(dev, 32, 32), env = tex(dev, sk.envW || 2048, (sk.envW || 2048) / 2), bg = tex(dev, W, H);
  const uni = (mode, w, h, y0, rows, spp) => { const b = new ArrayBuffer(160), f = new Float32Array(b), u = new Uint32Array(b); f.set([sk.ramp ?? 6, mode ? (sk.fine ?? .0013) : .003, ...(sk.clear || [1e3, 1e3])], 36); f.set([...sk.sun, sk.E], 0); f.set([...cam.R, cam.focal], 4); f.set([...cam.U, cam.cx], 8); f.set([...cam.F, cam.cy], 12); u.set([w, h, y0, rows, mode, spp], 16); f[22] = sk.turb; f[23] = sk.cover; f.set(sk.seed, 24); f.set(sk.cirrus, 28); f.set([sk.envMax || 60, sk.erode ?? .9, mode ? (sk.steps || 90) : 60, sk.dens ?? 55], 32); return buf(dev, new Uint8Array(b), UB); };
  const run = async (entry, out, u, wx, wy) => { const p = dev.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: entry } }); const all = [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: out.createView() }, { binding: 2, resource: tT.createView() }, { binding: 3, resource: mT.createView() }, { binding: 4, resource: ls }, { binding: 5, resource: n0.createView() }, { binding: 6, resource: n1.createView() }, { binding: 7, resource: rs }], use = { lutT: [0, 1], lutM: [0, 1, 2, 4], main: [0, 1, 2, 3, 4, 5, 6, 7] }[entry]; const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: all.filter(x => use.includes(x.binding)) })); c.dispatchWorkgroups(wx, wy); c.end(); dev.queue.submit([e.finish()]); await dev.queue.onSubmittedWorkDone(); };
  const u0 = uni(0, 1, 1, 0, 1, 1); await run('lutT', tT, u0, 32, 8).catch(e => log('T ' + e.message)); await run('lutM', mT, u0, 4, 4).catch(e => log('M ' + e.message));
  const EW = env.width, EH = env.height, st = 64; for (let y = 0; y < EH; y += st) await run('main', env, uni(0, EW, EH, y, Math.min(st, EH - y), sk.envSpp || 2), Math.ceil(EW / 8), Math.ceil(st / 8));
  if (!sk.noBg) for (let y = 0; y < H; y += st) await run('main', bg, uni(1, W, H, y, Math.min(st, H - y), sk.bgSpp || 2), Math.ceil(W / 8), Math.ceil(st / 8));
  return { env, bg, ls };
}
export class Tracer {
  constructor(dev, W, H) { this.dev = dev; this.W = W; this.H = H; }
  async init(scene, matsArr, sky, consts, aov = false) {
    const d = this.dev; let mt = await txt('material.wgsl'); const code = Object.entries(consts).map(([k, v]) => `const ${k} = ${Number(v).toFixed(5)};`).join('\n') + '\n' + await txt('common.wgsl') + await txt('trace.wgsl') + mt + await txt('main.wgsl');
    this.mod = await mod(d, code, 'tracer'); const t = performance.now(); this.pipe = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: this.mod, entryPoint: 'main' } }); log(`tracer pipeline ${(performance.now() - t | 0)} ms`);
    const gb = x => x instanceof GPUBuffer ? x : buf(d, x); this.b = { nodes: gb(scene.nodes), geo: gb(scene.geo), att: gb(scene.att), inst: gb(scene.inst), mats: buf(d, matsArr) }; this.scene = scene;
    this.acc = d.createBuffer({ size: this.W * this.H * 16, usage: SB }); this.aov = d.createBuffer({ size: aov ? this.W * this.H * 32 : 64, usage: SB }); this.flags = aov ? 1 : 0; this.sky = sky;
    this.uni = d.createBuffer({ size: 256 * 64, usage: UB }); this.spp = 0;
    this.bgs = [...Array(64).keys()].map(i => d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uni, offset: i * 256, size: 208 } }, ...['nodes', 'geo', 'att', 'inst', 'mats'].map((k, j) => ({ binding: j + 1, resource: { buffer: this.b[k] } })), { binding: 6, resource: { buffer: this.acc } }, { binding: 7, resource: sky.env.createView() }, { binding: 8, resource: sky.ls }, { binding: 9, resource: sky.bg.createView() }, { binding: 10, resource: { buffer: this.aov } }] }));
  }
  params(cam, sun, tile, spp0, n, o) {
    const b = new ArrayBuffer(208), f = new Float32Array(b), u = new Uint32Array(b); f.set([...cam.pos, cam.focal], 0); f.set([...cam.R, cam.cx], 4); f.set([...cam.U, cam.cy], 8); f.set([...cam.F, cam.aper], 12); u.set([this.W, this.H, spp0, n], 16); u.set(tile, 20); f.set([...sun.dir, Math.cos(sun.ang)], 24); f.set([...sun.E, cam.focus], 28); u.set([this.scene.tlas, o.bounces || 6, this.flags, o.seed || 1], 32); f.set([0, 0, 0, o.fog ?? 0], 36); f.set([o.clamp ?? 40, o.clampPx ?? 400, o.lamp ?? 1, 0], 40); return new Uint8Array(b);
  }
  // render n more samples per pixel, in small tiles so the display stays responsive
  async render(cam, sun, n, o = {}) {
    const T = o.tile || 256, d = this.dev, tiles = []; const [rx, ry, rw, rh] = o.region || [0, 0, this.W, this.H]; for (let y = ry; y < ry + rh; y += T) for (let x = rx; x < rx + rw; x += T) tiles.push([x, y, Math.min(T, rx + rw - x), Math.min(T, ry + rh - y)]);
    let per = 1, s = 0, slot = 0; const t0 = performance.now(), tgt = o.target || 60; let last = t0; const q = [];
    while (s < n) {
      const k = Math.min(per, n - s); const tp = performance.now();
      for (const t of tiles) { const i = slot++ % 64; d.queue.writeBuffer(this.uni, i * 256, this.params(cam, sun, t, this.spp + s, k, o)); const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(this.pipe); p.setBindGroup(0, this.bgs[i]); p.dispatchWorkgroups(Math.ceil(t[2] / 8), Math.ceil(t[3] / 8)); p.end(); d.queue.submit([e.finish()]); q.push(d.queue.onSubmittedWorkDone()); if (q.length > 3) await q.shift(); }
      await Promise.all(q.splice(0)); s += k; const dt = (performance.now() - tp) / tiles.length / k; per = Math.max(1, Math.min(16, Math.floor(tgt / Math.max(dt, .01)))); if (performance.now() - last > (o.report || 20000)) { last = performance.now(); log(`  ${s}/${n} spp  ${(last - t0) / 1000 | 0}s`); }
    }
    this.spp += n; const sec = (performance.now() - t0) / 1000; return sec;
  }
}
export async function readBuf(dev, b, size, off = 0) { const r = dev.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = dev.createCommandEncoder(); e.copyBufferToBuffer(b, off, r, 0, size); dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); return r; }
export async function develop(dev, acc, W, H, g) { // -> ImageData
  const pm = await mod(dev, await txt('post.wgsl'), 'post'), bm = await mod(dev, await txt('bloom.wgsl'), 'bloom'), f = Math.max(1, Math.round(W / 640)), bw = Math.ceil(W / f), bh = Math.ceil(H / f); const A = tex(dev, bw, bh), B = tex(dev, bw, bh), C = tex(dev, bw, bh); const u = buf(dev, new Float32Array([W, H, f, 0]), UB), u2 = buf(dev, new Float32Array([0, g.bloomMax ?? 30, 0, 0]), UB);
  const go = (entry, ents, w, h) => { const p = dev.createComputePipeline({ layout: 'auto', compute: { module: bm, entryPoint: entry } }), e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: ents })); c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); c.end(); dev.queue.submit([e.finish()]); };
  go('down', [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: acc } }, { binding: 3, resource: A.createView() }, { binding: 4, resource: { buffer: u2 } }], bw, bh); go('bx', [{ binding: 2, resource: A.createView() }, { binding: 3, resource: B.createView() }], bw, bh); go('by', [{ binding: 2, resource: B.createView() }, { binding: 3, resource: C.createView() }], bw, bh);
  const b = new ArrayBuffer(96), F = new Float32Array(b), U = new Uint32Array(b); F.set([g.shadow ?? 0, g.shadowTo ?? .04, 0, 0], 16); U[0] = W; U[1] = H; F.set([g.exp ?? 1, g.sat ?? 1.15, g.contrast ?? 1.12, g.bloom ?? .05, g.vig ?? .18, g.grain ?? .012], 2); F.set(g.wb ?? [1, 1, 1], 8); F[11] = g.sharp ?? 0; F.set(g.lift ?? [0, 0, 0], 12); U[15] = g.mode ?? 0;
  const out = dev.createBuffer({ size: W * H * 4, usage: SB }), p = dev.createComputePipeline({ layout: 'auto', compute: { module: pm, entryPoint: 'main' } }), e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf(dev, new Uint8Array(b), UB) } }, { binding: 1, resource: { buffer: acc } }, { binding: 2, resource: { buffer: out } }, { binding: 3, resource: C.createView() }, { binding: 4, resource: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }] })); c.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8)); c.end(); dev.queue.submit([e.finish()]);
  const r = await readBuf(dev, out, W * H * 4), im = new ImageData(new Uint8ClampedArray(r.getMappedRange().slice(0)), W, H); r.unmap(); r.destroy(); out.destroy(); return im;
}
export async function saveBin(dev, b, bytes, name) { const CH = 32 << 20; for (let o = 0; o < bytes; o += CH) { const n = Math.min(CH, bytes - o), r = await readBuf(dev, b, n, o); await fetch('/save?name=' + name + (o ? '&append=1' : ''), { method: 'POST', body: r.getMappedRange().slice(0) }); r.unmap(); r.destroy(); } }
export async function save(im, name, type = 'image/png', q = .93) { const c = new OffscreenCanvas(im.width, im.height); c.getContext('2d').putImageData(im, 0, 0); const b = await c.convertToBlob({ type, quality: q }); await fetch('/save?name=' + name, { method: 'POST', body: b }); }
export async function texToAcc(dev, t) { // for looking at the sky maps
  const W = t.width, H = t.height, bpr = Math.ceil(W * 8 / 256) * 256, b = dev.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: bpr }, [W, H]); dev.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const h = new Uint16Array(b.getMappedRange()), o = new Float32Array(W * H * 4); const D = x => { const s = (x & 0x8000) ? -1 : 1, ex = (x >> 10) & 31, m = x & 1023; return ex === 0 ? s * m * 2 ** -24 : ex === 31 ? 65504 : s * (1 + m / 1024) * 2 ** (ex - 15); }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * bpr / 2 + x * 4, j = (y * W + x) * 4; o[j] = D(h[i]); o[j + 1] = D(h[i + 1]); o[j + 2] = D(h[i + 2]); o[j + 3] = 1; } b.unmap(); return buf(dev, o);
}

export async function denoise(dev, tr, iters = 5, k = 3.2) { // returns a buffer shaped like the accumulator
  const m = await mod(dev, await txt('denoise.wgsl'), 'denoise'), W = tr.W, H = tr.H, mk = () => dev.createBuffer({ size: W * H * 16, usage: SB }); let a = mk(), b = mk(); const ps = Object.fromEntries(['prep', 'atrous', 'fin'].map(e => [e, dev.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: e } })])), use = { prep: [0, 1, 2, 4], atrous: [0, 1, 2, 3, 4], fin: [0, 1, 2, 3, 4] };
  const go = async (e, src, dst, step) => { const p = ps[e], u = new ArrayBuffer(16); new Uint32Array(u).set([W, H, step]); new Float32Array(u)[3] = k; const all = [buf(dev, new Uint8Array(u), UB), tr.acc, tr.aov, src, dst], c = dev.createCommandEncoder(), q = c.beginComputePass(); q.setPipeline(p); q.setBindGroup(0, dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: use[e].map(i => ({ binding: i, resource: { buffer: all[i] } })) })); q.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8)); q.end(); dev.queue.submit([c.finish()]); await dev.queue.onSubmittedWorkDone(); };
  await go('prep', b, a, 1); for (let i = 0; i < iters; i++) { await go('atrous', a, b, 1 << i); [a, b] = [b, a]; } await go('fin', a, b, 1); a.destroy(); return b;
}
