const PI = 3.14159265359;
const NONE = 0xffffffffu;
// ---- hashing, noise
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn hc(a: u32, b: u32) -> u32 { return pcg(a ^ (b + 0x9e3779b9u + (a << 6u) + (a >> 2u))); }
fn h3(p: vec3i) -> u32 { var x = (bitcast<u32>(p.x) * 0x8da6b343u) ^ (bitcast<u32>(p.y) * 0xd8163841u) ^ (bitcast<u32>(p.z) * 0xcb1ab31fu); x = (x ^ (x >> 16u)) * 0x7feb352du; x = (x ^ (x >> 15u)) * 0x846ca68bu; return x ^ (x >> 16u); }
fn r3(p: vec3i) -> f32 { return f32(h3(p) >> 8u) * (1.0 / 16777216.0); }
fn u2f(x: u32) -> f32 { return f32(x >> 8u) * (1.0 / 16777216.0); }
fn vnoise(p: vec3f) -> f32 {
  let i = vec3i(floor(p)); let f = p - floor(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = mix(mix(r3(i), r3(i + vec3i(1, 0, 0)), w.x), mix(r3(i + vec3i(0, 1, 0)), r3(i + vec3i(1, 1, 0)), w.x), w.y);
  let b = mix(mix(r3(i + vec3i(0, 0, 1)), r3(i + vec3i(1, 0, 1)), w.x), mix(r3(i + vec3i(0, 1, 1)), r3(i + vec3i(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z);
}
fn fbm(p0: vec3f, oct: i32) -> f32 { var p = p0; var s = 0.0; var a = 0.5; var n = 0.0; for (var i = 0; i < oct; i++) { s += a * vnoise(p); n += a; a *= 0.5; p = p * 2.03 + vec3f(17.3, 9.1, 5.7); } return s / n; }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// ---- Owen-scrambled Sobol pairs
fn lk(x: u32, seed: u32) -> u32 { var v = x + seed; v ^= v * 0x6c50b47cu; v ^= v * 0xb82f1e52u; v ^= v * 0xc7afe638u; v ^= v * 0x8d22f6e6u; return v; }
fn owen(x: u32, seed: u32) -> u32 { return reverseBits(lk(reverseBits(x), seed)); }
fn sobol1(i0: u32) -> u32 { var i = i0; var y = 0u; var c = 0x80000000u; while (i != 0u) { if ((i & 1u) != 0u) { y ^= c; } c ^= c >> 1u; i >>= 1u; } return y; }
var<private> gSeed: u32; var<private> gIdx: u32; var<private> gDim: u32;
fn rnd2() -> vec2f {
  let s = hc(gSeed, gDim); gDim += 1u; let i = owen(gIdx, s);
  return vec2f(u2f(owen(reverseBits(i), hc(s, 1u))), u2f(owen(sobol1(i), hc(s, 2u))));
}
fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
