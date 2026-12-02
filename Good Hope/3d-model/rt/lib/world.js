// Collects meshes + instances and streams them into GPU buffers one at a time (keeps JS memory small).
import { buildBVH } from './bvh.js';
import { inv } from './mesh.js';
const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
export class World {
  constructor(dev) { this.dev = dev; this.A = []; this.byName = {}; this.I = []; this.nT = 0; this.nN = 0; }
  reg(e) { e.tb = this.nT; e.nb = this.nN; this.nT += e.nt; this.nN += e.nn; this.A.push(e); return this.A.length - 1; }
  mesh(m) { const p = m.pack(4); return this.reg({ nt: p.nt, nn: p.nodes.length / 16, root: p.root, pk: p }); }
  async asset(n) { if (n in this.byName) return this.byName[n]; const j = await (await fetch('/out/a_' + n + '.json')).json(); return this.byName[n] = this.reg({ ...j, file: n }); }
  add(id, M, tint = [1, 1, 1], seed = Math.random()) { this.I.push({ id, M, tint, seed }); }
  async finalize() {
    const d = this.dev, I = this.I, n = I.length, mn = new Float32Array(n * 3), mx = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const r = this.A[I[i].id].root, M = I[i].M; for (let k = 0; k < 3; k++) { let lo = M[k * 4 + 3], hi = lo; for (let j = 0; j < 3; j++) { const a = M[k * 4 + j] * r[j], b = M[k * 4 + j] * r[j + 3]; lo += Math.min(a, b); hi += Math.max(a, b); } mn[i * 3 + k] = lo; mx[i * 3 + k] = hi; } }
    const t = buildBVH(mn, mx, n, 1), tn = new Uint32Array(t.nodes), tb = this.nN, mk = s => d.createBuffer({ size: Math.max(64, s), usage: SB }), out = { nodes: mk((tb + tn.length / 16) * 64), geo: mk(this.nT * 48), att: mk(this.nT * 32), tlas: tb, nT: this.nT, nI: n };
    const put = (b, off, a) => { const C = 32 << 20; for (let o = 0; o < a.byteLength; o += C) d.queue.writeBuffer(b, off + o, a.buffer, a.byteOffset + o, Math.min(C, a.byteLength - o)); };
    for (const e of this.A) { let N, G, T; if (e.pk) { N = e.pk.nodes; G = e.pk.geo; T = e.pk.att; } else { const b = await (await fetch('/out/a_' + e.file + '.bin')).arrayBuffer(); N = new Uint32Array(b, 0, e.nn * 16); G = new Float32Array(b, e.nn * 64, e.nt * 12); T = new Uint32Array(b, e.nn * 64 + e.nt * 48, e.nt * 8); }
      for (let i = 3; i < N.length; i += 8) { const r = N[i]; N[i] = (r & 0x80000000) ? (r + e.tb) >>> 0 : r + e.nb; } put(out.nodes, e.nb * 64, N); put(out.geo, e.tb * 48, G); put(out.att, e.tb * 32, T); e.pk = null; await d.queue.onSubmittedWorkDone(); }
    for (let i = 3; i < tn.length; i += 8) if (!(tn[i] & 0x80000000)) tn[i] += tb; put(out.nodes, tb * 64, tn);
    const ib = new Float32Array(n * 20), iu = new Uint32Array(ib.buffer); for (let i = 0; i < n; i++) { const s = I[t.order[i]], R = inv(s.M); ib.set(R, i * 20); ib.set(s.tint, i * 20 + 12); ib[i * 20 + 15] = s.seed; iu[i * 20 + 16] = this.A[s.id].nb; } out.inst = mk(ib.byteLength); put(out.inst, 0, ib); return out;
  }
}
