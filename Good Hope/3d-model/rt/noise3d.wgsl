@group(0) @binding(0) var o: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(1) var<uniform> U: vec4u;
fn hh(p: vec3i) -> vec3f { var x = (bitcast<u32>(p.x) * 0x8da6b343u) ^ (bitcast<u32>(p.y) * 0xd8163841u) ^ (bitcast<u32>(p.z) * 0xcb1ab31fu); x = (x ^ (x >> 16u)) * 0x7feb352du; x = (x ^ (x >> 15u)) * 0x846ca68bu; x = x ^ (x >> 16u); let y = x * 1664525u + 1013904223u; let z = (y ^ (y >> 13u)) * 747796405u; return vec3f(f32(x >> 8u), f32(y >> 8u), f32(z >> 8u)) / 16777216.0; }
fn wrp(p: vec3i, f: i32) -> vec3i { return ((p % f) + f) % f; }
fn worley(p: vec3f, f: i32) -> f32 { let q = p * f32(f); let i = vec3i(floor(q)); let r = fract(q); var d = 9.0; for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let c = vec3i(x, y, z); let h = hh(wrp(i + c, f) + vec3i(f * 7, 3, 1)); let v = vec3f(c) + h - r; d = min(d, dot(v, v)); } } } return 1.0 - clamp(d, 0.0, 1.0); }
fn wfbm(p: vec3f, f: i32) -> f32 { return worley(p, f) * 0.625 + worley(p, f * 2) * 0.25 + worley(p, f * 4) * 0.125; }
fn gr(p: vec3f, f: i32) -> f32 { let q = p * f32(f); let i = vec3i(floor(q)); let r = fract(q); let w = r * r * r * (r * (r * 6.0 - 15.0) + 10.0); var s = 0.0;
  for (var k = 0; k < 8; k++) { let c = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1); let h = normalize(hh(wrp(i + c, f) + vec3i(f * 13, 5, 2)) * 2.0 - 1.0 + 1e-5); let ww = mix(1.0 - w, w, vec3f(c)); s += dot(h, r - vec3f(c)) * ww.x * ww.y * ww.z; } return s; }
fn pfbm(p: vec3f, f0: i32, n: i32) -> f32 { var f = f0; var a = 1.0; var s = 0.0; for (var i = 0; i < n; i++) { s += a * gr(p, f); a *= 0.56; f *= 2; } return s; }
fn rm(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (x - a) / (b - a) * (d - c); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = (vec3f(g) + 0.5) / f32(U.x);
  if (U.y == 0u) { var pf = mix(1.0, pfbm(p, 4, 7), 0.5); pf = abs(pf * 2.0 - 1.0); let w = wfbm(p, 4); textureStore(o, g, vec4f(clamp(rm(pf, 0.0, 1.0, w, 1.0), 0.0, 1.0), w, wfbm(p, 8), wfbm(p, 16))); }
  else { textureStore(o, g, vec4f(wfbm(p, 2), wfbm(p, 4), wfbm(p, 8), clamp(pfbm(p, 4, 5) * 0.5 + 0.5, 0.0, 1.0))); }
}
