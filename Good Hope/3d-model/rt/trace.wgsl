struct Node { lmin: vec3f, l: u32, lmax: vec3f, a: u32, rmin: vec3f, r: u32, rmax: vec3f, b: u32 }
struct Inst { m0: vec4f, m1: vec4f, m2: vec4f, tint: vec3f, seed: f32, root: u32, x: u32, y: u32, z: u32 }
struct Mat { base: vec3f, rough: f32, spec: f32, kind: u32, pat: u32, emis: f32, trans: vec3f, bump: f32 }
struct Params {
  camPos: vec3f, focal: f32, camR: vec3f, cx: f32, camU: vec3f, cy: f32, camF: vec3f, aper: f32,
  size: vec2u, spp0: u32, sppN: u32, tile: vec4u,
  sunDir: vec3f, sunCos: f32, sunE: vec3f, focus: f32,
  tlas: u32, maxB: u32, flags: u32, seed: u32, fog: vec4f, misc: vec4f,
}
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> geo: array<vec4f>;
@group(0) @binding(3) var<storage, read> att: array<u32>;
@group(0) @binding(4) var<storage, read> insts: array<Inst>;
@group(0) @binding(5) var<storage, read> mats: array<Mat>;
@group(0) @binding(6) var<storage, read_write> accum: array<vec4f>;
@group(0) @binding(7) var envT: texture_2d<f32>;
@group(0) @binding(8) var linS: sampler;
@group(0) @binding(9) var bgT: texture_2d<f32>;
@group(0) @binding(10) var<storage, read_write> aov: array<vec4f>;

struct Hit { t: f32, u: f32, v: f32, tri: u32, inst: u32 }
const EXIT = 0xfffffffeu;
const LEAF = 0x80000000u;
fn xpt(i: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); return vec3f(dot(insts[i].m0, q), dot(insts[i].m1, q), dot(insts[i].m2, q)); }
fn xdir(i: u32, d: vec3f) -> vec3f { return vec3f(dot(insts[i].m0.xyz, d), dot(insts[i].m1.xyz, d), dot(insts[i].m2.xyz, d)); }
fn safeInv(d: vec3f) -> vec3f { let e = vec3f(1e-20); return 1.0 / select(d, select(-e, e, d >= vec3f(0.0)), abs(d) < e); }

// any = true: shadow query; returns transmittance in gVis (glass lets light through)
var<private> gVis: vec3f;
fn trace(ro: vec3f, rd: vec3f, tmax: f32, any: bool) -> Hit {
  var h = Hit(tmax, 0.0, 0.0, NONE, NONE);
  var st: array<u32, 56>; var sd: array<f32, 56>; var sp = 0u;
  var o = ro; var d = rd; var iv = safeInv(d); var oi = o * iv;
  var ref_ = P.tlas; var inB = false; var ci = NONE;
  loop {
    var pop = true;
    if ((ref_ & LEAF) == 0u) {
      let n = &nodes[ref_];
      let a0 = (*n).lmin * iv - oi; let a1 = (*n).lmax * iv - oi; let b0 = (*n).rmin * iv - oi; let b1 = (*n).rmax * iv - oi;
      let an = min(a0, a1); let ax = max(a0, a1); let bn = min(b0, b1); let bx = max(b0, b1);
      let ta = max(max(an.x, an.y), max(an.z, 0.0)); let tA = min(min(ax.x, ax.y), min(ax.z, h.t));
      let tb = max(max(bn.x, bn.y), max(bn.z, 0.0)); let tB = min(min(bx.x, bx.y), min(bx.z, h.t));
      let ha = ta <= tA; let hb = tb <= tB;
      if (ha && hb) {
        if (ta <= tb) { ref_ = (*n).l; st[sp] = (*n).r; sd[sp] = tb; } else { ref_ = (*n).r; st[sp] = (*n).l; sd[sp] = ta; }
        sp += 1u; pop = false;
      } else if (ha) { ref_ = (*n).l; pop = false; } else if (hb) { ref_ = (*n).r; pop = false; }
    } else if (!inB) {
      ci = ref_ & 0x0fffffffu; o = xpt(ci, ro); d = xdir(ci, rd); iv = safeInv(d); oi = o * iv;
      st[sp] = EXIT; sd[sp] = 0.0; sp += 1u; inB = true; ref_ = insts[ci].root; pop = false;
    } else {
      let s = ref_ & 0x0fffffffu; let c = ((ref_ >> 28u) & 7u) + 1u;
      for (var i = s; i < s + c; i++) {
        let g = i * 3u; let e1 = geo[g + 1u].xyz; let e2 = geo[g + 2u].xyz; let pv = cross(d, e2); let det = dot(e1, pv);
        if (abs(det) < 1e-18) { continue; }
        let id = 1.0 / det; let A = geo[g]; let tv = o - A.xyz; let u = dot(tv, pv) * id; if (u < 0.0 || u > 1.0) { continue; }
        let qv = cross(tv, e1); let v = dot(d, qv) * id; if (v < 0.0 || u + v > 1.0) { continue; }
        let t = dot(e2, qv) * id;
        if (t > 0.0 && t < h.t) {
          if (any) {
            let m = bitcast<u32>(A.w);
            if (mats[m].kind == 2u) { gVis *= mats[m].trans; continue; }
            h.t = t; h.tri = i; return h;
          }
          h.t = t; h.u = u; h.v = v; h.tri = i; h.inst = ci;
        }
      }
    }
    if (pop) {
      var fin = false;
      loop {
        if (sp == 0u) { fin = true; break; }
        sp -= 1u; ref_ = st[sp];
        if (ref_ == EXIT) { o = ro; d = rd; iv = safeInv(d); oi = o * iv; inB = false; continue; }
        if (sd[sp] <= h.t) { break; }
      }
      if (fin) { break; }
    }
  }
  return h;
}
fn shadow(p: vec3f, d: vec3f, tmax: f32) -> vec3f { gVis = vec3f(1.0); let h = trace(p, d, tmax, true); return select(vec3f(0.0), gVis, h.tri == NONE); }
fn unpackN(u: u32) -> vec3f { var a = unpack2x16unorm(u) * 2.0 - 1.0; let y = 1.0 - abs(a.x) - abs(a.y); if (y < 0.0) { a = (1.0 - abs(a.yx)) * select(vec2f(-1.0), vec2f(1.0), a >= vec2f(0.0)); } return normalize(vec3f(a.x, y, a.y)); }
fn nW(i: u32, n: vec3f) -> vec3f { return normalize(insts[i].m0.xyz * n.x + insts[i].m1.xyz * n.y + insts[i].m2.xyz * n.z); }
