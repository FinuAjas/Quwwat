// Edge-aware a-trous filter on demodulated light. Works only where surface normals agree (walls, road, cars); foliage and sky stay untouched.
struct U { size: vec2u, step: i32, k: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read> aov: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> src: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4f>;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn id(p: vec2i) -> u32 { let q = clamp(p, vec2i(0), vec2i(u.size) - 1); return u32(q.y) * u.size.x + u32(q.x); }
fn alb(i: u32) -> vec3f { return max(aov[i * 2u].rgb / max(acc[i].w, 1.0), vec3f(0.02)); }
@compute @workgroup_size(8, 8) fn prep(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.size.x || g.y >= u.size.y) { return; } let i = id(vec2i(g.xy)); let n = max(acc[i].w, 1.0); let c = acc[i].rgb / n; let a = alb(i); let v = max(aov[i * 2u + 1u].w / n - lum(c) * lum(c), 0.0) / n; dst[i] = vec4f(c / a, v / (lum(a) * lum(a)));
}
@compute @workgroup_size(8, 8) fn atrous(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.size.x || g.y >= u.size.y) { return; } let p = vec2i(g.xy); let i = id(p); let n = max(acc[i].w, 1.0); let N0 = aov[i * 2u + 1u].xyz / n; let c0 = length(N0); let me = src[i];
  if (c0 < 0.30 || (c0 < 0.86 && u.step > 2)) { dst[i] = me; return; } let Np = N0 / c0; let zp = aov[i * 2u].w / n; let ap = alb(i);
  var va = 0.0; var wv = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let w = f32((2 - abs(x)) * (2 - abs(y))); va += w * src[id(p + vec2i(x, y))].w; wv += w; } } let sl = u.k * sqrt(va / wv) + 1e-4;
  if (c0 < 0.86) {
    var s2 = vec4f(0.0); var w2 = 0.0; var K2 = array<f32, 3>(0.375, 0.25, 0.0625); let l0 = lum(me.rgb);
    for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
      let q = p + vec2i(x, y) * u.step; if (q.x < 0 || q.y < 0 || q.x >= i32(u.size.x) || q.y >= i32(u.size.y)) { continue; } let j = id(q); let m = max(acc[j].w, 1.0); let dN = aov[j * 2u + 1u].xyz / m - N0; let e = src[j]; let da = ap - alb(j);
      let w = K2[abs(x)] * K2[abs(y)] * exp(-dot(dN, dN) * 30.0 - dot(da, da) * 40.0 - abs(lum(e.rgb) - l0) / sl - abs(aov[j * 2u].w / m - zp) / (zp * 0.004)); s2 += vec4f(e.rgb * w, e.w * w * w); w2 += w;
    } }
    dst[i] = vec4f(s2.rgb / w2, s2.w / (w2 * w2)); return;
  }
  let gz = vec2f(aov[id(p + vec2i(1, 0)) * 2u].w - aov[id(p - vec2i(1, 0)) * 2u].w, aov[id(p + vec2i(0, 1)) * 2u].w - aov[id(p - vec2i(0, 1)) * 2u].w) / (2.0 * n); let lp = lum(me.rgb);
  var s = vec4f(0.0); var ws = 0.0; var K = array<f32, 3>(0.375, 0.25, 0.0625);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let o = vec2i(x, y) * u.step; let q = p + o; if (q.x < 0 || q.y < 0 || q.x >= i32(u.size.x) || q.y >= i32(u.size.y)) { continue; } let j = id(q); let m = max(acc[j].w, 1.0); let Nq = aov[j * 2u + 1u].xyz / m; let cq = length(Nq); if (cq < 0.80) { continue; }
    let zq = aov[j * 2u].w / m; let e = src[j]; let dz = abs(zq - zp) / (abs(dot(gz, vec2f(o))) * 1.6 + zp * 0.0006 + 1e-4); let da = ap - alb(j); let w = K[abs(x)] * K[abs(y)] * pow(max(dot(Np, Nq / cq), 0.0), 64.0) * exp(-dz - abs(lum(e.rgb) - lp) / sl - dot(da, da) * 40.0); s += vec4f(e.rgb * w, e.w * w * w); ws += w;
  } }
  if (ws <= 0.0) { dst[i] = me; return; } let r = vec4f(s.rgb / ws, s.w / (ws * ws)); dst[i] = mix(me, r, smoothstep(0.86, 0.95, c0));
}
@compute @workgroup_size(8, 8) fn fin(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.size.x || g.y >= u.size.y) { return; } let p = vec2i(g.xy); let i = id(p); var c = src[i].rgb; let c0 = length(aov[i * 2u + 1u].xyz) / max(acc[i].w, 1.0);
  if (c0 > 0.30) { var lo = 1e9; var hi = -1.0; var k = 0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if (x == 0 && y == 0) { continue; } let j = id(p + vec2i(x, y)); if (length(aov[j * 2u + 1u].xyz) / max(acc[j].w, 1.0) > 0.30) { let l = lum(src[j].rgb); lo = min(lo, l); hi = max(hi, l); k++; } } } if (k >= 5) { let l = lum(c); c *= clamp(l, lo, hi) / max(l, 1e-6); } }
  dst[i] = vec4f(c * alb(i), 1.0); }
