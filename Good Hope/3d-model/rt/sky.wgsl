struct S { sun: vec3f, E: f32, camR: vec3f, focal: f32, camU: vec3f, cx: f32, camF: vec3f, cy: f32, size: vec2u, y0: u32, rows: u32, mode: u32, spp: u32, turb: f32, cover: f32, seed: vec4f, cir: vec4f, w: vec4f, seed2: vec4f }
@group(0) @binding(0) var<uniform> U: S;
@group(0) @binding(1) var outT: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var tT: texture_2d<f32>;
@group(0) @binding(3) var mT: texture_2d<f32>;
@group(0) @binding(4) var ls: sampler;
@group(0) @binding(5) var n0: texture_3d<f32>;
@group(0) @binding(6) var n1: texture_3d<f32>;
@group(0) @binding(7) var rs: sampler;
const PI = 3.14159265359; const RG = 6360.0; const RT = 6460.0;
const E0 = vec3f(1.0, 0.965, 0.925);
fn hsh(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
struct Med { sr: vec3f, sm: f32, ext: vec3f }
fn med(h: f32) -> Med { let r = exp(-max(h, 0.0) / 8.0); let m = exp(-max(h, 0.0) / 1.2) * U.turb; let oz = max(0.0, 1.0 - abs(h - 25.0) / 15.0); var o: Med; o.sr = vec3f(5.802e-3, 13.558e-3, 33.1e-3) * r; o.sm = 3.996e-3 * m; o.ext = o.sr + o.sm + 4.4e-3 * 0.35 * m + vec3f(0.650e-3, 1.881e-3, 0.085e-3) * oz; return o; }
fn top(r: f32, mu: f32) -> f32 { let d = r * r * (mu * mu - 1.0) + RT * RT; return max(0.0, -r * mu + sqrt(max(d, 0.0))); }
fn hitG(r: f32, mu: f32) -> f32 { let d = r * r * (mu * mu - 1.0) + RG * RG; if (mu >= 0.0 || d < 0.0) { return -1.0; } return -r * mu - sqrt(d); }
fn trans(h: f32, mu: f32) -> vec3f { return textureSampleLevel(tT, ls, vec2f((mu + 0.2) / 1.2, sqrt(clamp(h, 0.0, 100.0) / 100.0)), 0.0).rgb; }
fn msc(h: f32, mu: f32) -> vec3f { return textureSampleLevel(mT, ls, vec2f((mu + 0.2) / 1.2, clamp(h, 0.0, 100.0) / 100.0), 0.0).rgb; }
fn pR(c: f32) -> f32 { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
fn hg(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
@compute @workgroup_size(8, 8) fn lutT(@builtin(global_invocation_id) g: vec3u) {
  let sz = vec2f(256.0, 64.0); let uv = (vec2f(g.xy)) / (sz - 1.0); let mu = uv.x * 1.2 - 0.2; let r = RG + max(uv.y * uv.y * 100.0, 0.001); let L = top(r, mu); var od = vec3f(0.0); if (hitG(r, mu) > 0.0) { textureStore(outT, g.xy, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  for (var i = 0; i < 80; i++) { let t0 = f32(i) / 80.0; let t1 = f32(i + 1) / 80.0; let a = L * t0 * t0; let b = L * t1 * t1; let t = 0.5 * (a + b); let h = sqrt(r * r + t * t + 2.0 * r * mu * t) - RG; od += med(h).ext * (b - a); }
  textureStore(outT, g.xy, vec4f(exp(-od), 1.0));
}
@compute @workgroup_size(8, 8) fn lutM(@builtin(global_invocation_id) g: vec3u) {
  let uv = vec2f(g.xy) / 31.0; let mus = uv.x * 1.2 - 0.2; let r = RG + max(uv.y * 100.0, 0.01); let sd = vec3f(sqrt(max(0.0, 1.0 - mus * mus)), mus, 0.0); var L2 = vec3f(0.0); var f = vec3f(0.0);
  for (var k = 0; k < 64; k++) { let a = (f32(k) + 0.5) / 64.0; let y = 1.0 - 2.0 * a; let ph = 2.399963 * f32(k); let s = sqrt(1.0 - y * y); let d = vec3f(s * cos(ph), y, s * sin(ph));
    var L = top(r, d.y); let hgd = hitG(r, d.y); if (hgd > 0.0) { L = hgd; } var T = vec3f(1.0); let ds = L / 24.0;
    for (var i = 0; i < 24; i++) { let p = vec3f(0.0, r, 0.0) + d * (f32(i) + 0.4) * ds; let rr = length(p); let h = rr - RG; let m = med(h); let ms = dot(p, sd) / rr; let sc = m.sr + m.sm; let tr = exp(-m.ext * ds); let F = (vec3f(1.0) - tr) / max(m.ext, vec3f(1e-9)); L2 += T * F * sc / (4.0 * PI) * trans(h, ms); f += T * F * sc; T *= tr; }
    if (hgd > 0.0) { let p = vec3f(0.0, r, 0.0) + d * L; let ms = dot(normalize(p), sd); L2 += T * trans(0.0, ms) * max(ms, 0.0) * 0.2 / PI; } }
  L2 /= 64.0; f /= 64.0; textureStore(outT, g.xy, vec4f(L2 / (vec3f(1.0) - min(f, vec3f(0.95))), 1.0));
}
struct Air { L: vec3f, T: vec3f }
fn air(d: vec3f, tmax: f32) -> Air {
  let r = RG + 0.05; var L = top(r, d.y); let hgd = hitG(r, d.y); if (hgd > 0.0) { L = hgd; } L = min(L, tmax); let c = dot(d, U.sun); let a = pR(c); let b = mix(hg(c, 0.76), hg(c, -0.15), 0.12); var o: Air; o.T = vec3f(1.0); o.L = vec3f(0.0); let N = 48;
  for (var i = 0; i < N; i++) { let t0 = f32(i) / f32(N); let t1 = f32(i + 1) / f32(N); let x = L * t0 * t0; let y = L * t1 * t1; let ds = y - x; let p = vec3f(0.0, r, 0.0) + d * (x + 0.45 * ds); let rr = length(p); let h = rr - RG; let m = med(h); let ms = dot(p, U.sun) / rr; let S = (m.sr * a + m.sm * b) * trans(h, ms) + (m.sr + m.sm) * msc(h, ms); let tr = exp(-m.ext * ds); o.L += o.T * S * (vec3f(1.0) - tr) / max(m.ext, vec3f(1e-9)); o.T *= tr; }
  o.L *= E0 * U.E; return o;
}
fn rm(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (x - a) / (b - a) * (d - c); }
const HB = 1.15; const HT = 2.75;
fn cov(p: vec2f) -> f32 { let a = textureSampleLevel(n0, rs, vec3f(p * 0.021 + U.seed.xy, U.seed.z), 0.0); let b = textureSampleLevel(n1, rs, vec3f(p * 0.062 + U.seed.yx, U.seed.w), 0.0).a; let q = p - U.seed2.zw; return clamp(rm(a.r * 0.62 + b * 0.38 - 0.5 * exp(-dot(q, q) / 3.2), 1.0 - U.cover, 1.0 - U.cover + 0.30, 0.0, 1.0), 0.0, 1.0); } // seed2.zw: centre (km) of a patch kept free of cloud
fn ct(x: f32) -> f32 { return clamp((x - 0.36) * 1.9, 0.0, 1.0); }
fn dens(p: vec3f, hi: bool) -> f32 {
  let y = p.y + dot(p.xz, p.xz) / (2.0 * RG); let hn = (y - HB) / (HT - HB); if (hn <= 0.0 || hn >= 1.0) { return 0.0; } let cv = cov(p.xz); if (cv <= 0.0) { return 0.0; }
  var q = vec3f(p.x, y, p.z); let w0 = textureSampleLevel(n1, rs, q * 0.55 + vec3f(0.3, 0.1, 0.7), 0.0).a - 0.5; let w1 = textureSampleLevel(n1, rs, q * 0.55 + vec3f(0.8, 0.6, 0.2), 0.0).a - 0.5; q += vec3f(w0, 0.5 * (w0 - w1), w1) * 0.05;
  let n = textureSampleLevel(n0, rs, q * 0.23 + vec3f(U.seed.z, 0.0, U.seed.x), 0.0); let fb = n.g * 0.625 + n.b * 0.25 + n.a * 0.125; let bs = clamp(rm(n.r, fb - 1.0, 1.0, 0.0, 1.0), 0.0, 1.0);
  let tp = mix(0.28, 1.0, cv); let hgt = smoothstep(0.0, 0.07, hn) * (1.0 - smoothstep(tp * 0.45, tp, hn)); var d = clamp(rm(bs * hgt, 1.0 - cv * 0.86, 1.0, 0.0, 1.0), 0.0, 1.0); if (d <= 0.0) { return 0.0; }
  if (hi) {
    let e = textureSampleLevel(n1, rs, q * 1.25, 0.0); let e2 = textureSampleLevel(n1, rs, q * 4.3 + vec3f(w1, 0.0, w0) * 0.5, 0.0); let e3 = textureSampleLevel(n1, rs, q * 13.7, 0.0); let e4 = textureSampleLevel(n1, rs, q * 41.0, 0.0);
    let fd = 0.27 * ct(e.r) + 0.17 * ct(e.g) + 0.25 * ct(e2.r) + 0.10 * ct(e2.g) + 0.13 * ct(e3.r) + 0.08 * ct(e4.r); let dm = mix(fd, 1.0 - fd, clamp(hn * 4.0, 0.0, 1.0)); d = clamp(rm(d, dm * U.w.y, 1.0, 0.0, 1.0) * U.seed2.x, 0.0, 1.0);
  }
  return d;
}
struct Cl { L: vec3f, T: f32, t: f32 }
fn clouds(d: vec3f, jit: f32, amb: vec3f, gnd: vec3f) -> Cl {
  var o: Cl; o.L = vec3f(0.0); o.T = 1.0; o.t = 0.0; if (d.y < 0.008) { return o; }
  let k = 1.0 / (2.0 * RG) * dot(d.xz, d.xz); let t0 = (-d.y + sqrt(d.y * d.y + 4.0 * k * HB)) / (2.0 * k + 1e-12); let t1 = min((-d.y + sqrt(d.y * d.y + 4.0 * k * HT)) / (2.0 * k + 1e-12), t0 + 26.0); if (t0 > 75.0) { return o; }
  let dc = min((t1 - t0) / U.w.z, 0.16); let c = dot(d, U.sun); var wt = 0.0; let sg = U.w.w; let sc = trans(HB + 0.6, U.sun.y) * E0 * U.E; var t = t0 + dc * jit; var fine = false; var miss = 0.0; var tm = t0;
  for (var i = 0; i < 1400; i++) {
    if (t > t1 || o.T <= 0.0) { break; }
    if (!fine) { if (dens(d * t, false) > 0.0) { fine = true; miss = 0.0; t = max(tm, t - dc); } else { t += dc; continue; } }
    let ds = clamp(t * U.seed2.y, 0.006, 0.09); let p = d * t; let de = dens(p, true);
    if (de > 0.001) {
      miss = 0.0; let ex = de * sg; var od = 0.0; var st = 0.011; var q = p; for (var j = 0; j < 9; j++) { q += U.sun * st; od += dens(q, j < 6) * sg * st; st *= 1.72; }
      var sL = 0.0; var a = 1.0; var bb = 1.0; var g = 1.0; for (var m = 0; m < 5; m++) { sL += a * exp(-od * bb) * mix(hg(c, 0.80 * g), hg(c, -0.22 * g), 0.30); a *= 0.66; bb *= 0.26; g *= 0.5; }
      let y = p.y + dot(p.xz, p.xz) / (2.0 * RG); let hn = (y - HB) / (HT - HB); let am = (amb * (0.40 + 0.95 * hn) + gnd * (1.0 - hn) * 0.60) * (0.45 + 0.55 * exp(-od * 0.10));
      let S = (sc * sL * 1.12 + am) * ex; let tr = exp(-ex * ds); o.L += o.T * (S - S * tr) / ex; let w = o.T * (1.0 - tr); wt += w; o.t += w * t; o.T *= tr; if (o.T < 0.004) { o.T = 0.0; }
    } else { miss += ds; if (miss > dc * 1.2) { fine = false; } }
    t += ds; tm = t;
  }
  o.t = select(0.0, o.t / wt, wt > 0.0); return o;
}
fn n2(p: vec2f, z: f32) -> f32 { return textureSampleLevel(n1, rs, vec3f(p, z), 0.0).a; }
fn cirrus(d: vec3f) -> f32 {
  if (d.y < 0.03) { return 0.0; } let t = 8.6 / d.y; let p = d.xz * min(t, 120.0); let a = U.cir.y; let q = vec2f(p.x * cos(a) + p.y * sin(a), -p.x * sin(a) + p.y * cos(a));
  let w = vec2f(n2(q * 0.010 + U.seed.zw, 0.2), n2(q * 0.010 + U.seed.wx, 0.7)) - 0.5; let s = q * vec2f(0.012, 0.055) + w * 0.55; var v = 0.0; var f = 1.0; var am = 0.5; for (var i = 0; i < 6; i++) { v += am * n2(s * f + f32(i) * 0.37, 0.13 * f32(i)); f *= 2.1; am *= 0.56; }
  let ms = smoothstep(0.42, 0.72, n2(q * 0.0062 + U.seed.xz, 0.4)); return pow(clamp((v - 0.46) * 3.4, 0.0, 1.0), 1.4) * ms * U.cir.x * smoothstep(0.03, 0.16, d.y);
}
fn sky(d0: vec3f, jit: f32) -> vec3f {
  var d = d0; let up = vec3f(0.0, 1.0, 0.0); let ga = air(normalize(vec3f(d0.x, 0.02, d0.z)), 1e9);
  let zen = air(normalize(vec3f(0.25, 1.0, 0.15)), 1e9).L; let amb = zen * 1.5 + ga.L * 0.35; let sc = trans(0.0, U.sun.y) * E0 * U.E; let gnd = (sc * U.sun.y + zen * PI) * vec3f(0.115, 0.125, 0.07) / PI;
  if (d.y < 0.0) { let a = smoothstep(0.0, 0.06, -d.y); return mix(ga.L, gnd, a); }
  d = normalize(vec3f(d.x, max(d.y, 0.0015), d.z)); let a = air(d, 1e9); var L = a.L; let c = dot(d, U.sun);
  let ci = cirrus(d); if (ci > 0.0) { let tau = ci * 0.9; let al = 1.0 - exp(-tau); let cs = trans(8.6, U.sun.y) * E0 * U.E * (hg(c, 0.62) * 0.75 + 0.055) * 1.25 + amb * 0.42; let aa = air(d, 8.6 / max(d.y, 0.04)); L = mix(L, cs * aa.T + aa.L, al); }
  let cl = clouds(d, jit, amb, gnd); if (cl.T < 1.0) { let aa = air(d, cl.t); L = L * cl.T + cl.L * aa.T + aa.L * (1.0 - cl.T); }
  return L;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g0: vec3u) {
  let g = vec2u(g0.x, g0.y + U.y0); if (g.x >= U.size.x || g.y >= U.size.y || g0.y >= U.rows) { return; } var c = vec3f(0.0);
  for (var i = 0u; i < U.spp; i++) {
    let h = hsh(g.x + g.y * 7919u + i * 104729u); let j = vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0; let k = f32(hsh(h) & 0xffffu) / 65536.0; var d: vec3f;
    if (U.mode == 0u) { let uv = (vec2f(g) + j) / vec2f(U.size); let a = (uv.x - 0.5) * 2.0 * PI; let th = uv.y * PI; d = vec3f(sin(th) * cos(a), cos(th), sin(th) * sin(a)); }
    else { let q = vec2f(g) + j; d = normalize(U.camF * U.focal + U.camR * (q.x - U.cx) + U.camU * (U.cy - q.y)); }
    c += max(sky(d, (f32(i) + k) / f32(U.spp)), vec3f(0.0));
  }
  c /= f32(U.spp); if (U.mode == 0u) { c = min(c, vec3f(U.w.x)); } textureStore(outT, g, vec4f(c, 1.0));
}
