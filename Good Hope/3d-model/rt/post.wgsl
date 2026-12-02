struct Q { size: vec2u, exp: f32, sat: f32, contrast: f32, bloom: f32, vig: f32, grain: f32, wb: vec3f, sharp: f32, lift: vec3f, mode: u32, ext: vec4f }
@group(0) @binding(0) var<uniform> q: Q;
@group(0) @binding(1) var<storage, read> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outp: array<u32>;
@group(0) @binding(3) var bl: texture_2d<f32>;
@group(0) @binding(4) var sm: sampler;
fn at(x: i32, y: i32) -> vec3f { let a = acc[u32(clamp(y, 0, i32(q.size.y) - 1)) * q.size.x + u32(clamp(x, 0, i32(q.size.x) - 1))]; return a.rgb / max(a.w, 1.0); }
fn agxC(x: vec3f) -> vec3f { let x2 = x * x; let x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
fn agx(c: vec3f) -> vec3f {
  let M = mat3x3f(vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3f(0.0784335999999992, 0.878468636469772, 0.0784336), vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  var v = M * max(c, vec3f(1e-9)); v = clamp((log2(v) + 12.47393) / (4.026069 + 12.47393), vec3f(0.0), vec3f(1.0)); v = agxC(v);
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722)); v = max(vec3f(0.0), l + q.sat * (pow(max(v + q.lift, vec3f(0.0)), vec3f(q.contrast)) - l));
  let I = mat3x3f(vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116)); return clamp(I * v, vec3f(0.0), vec3f(1.0));
}
fn ph(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= q.size.x || g.y >= q.size.y) { return; } let x = i32(g.x); let y = i32(g.y); let uv = (vec2f(g.xy) + 0.5) / vec2f(q.size);
  var c = at(x, y);
  if (q.sharp > 0.0) { let b = (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) * 0.17 + (at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1)) * 0.08; let l0 = dot(c, vec3f(0.3, 0.6, 0.1)); let l1 = dot(b, vec3f(0.3, 0.6, 0.1)); let r = clamp(1.0 + q.sharp * (l0 - l1) / max(l0 + l1, 1e-4), 0.6, 1.5); c *= r; }
  if (q.bloom > 0.0) { c = mix(c, textureSampleLevel(bl, sm, uv, 0.0).rgb, q.bloom); }
  let d = (uv - 0.5) * vec2f(1.0, f32(q.size.y) / f32(q.size.x)) * 2.0; let r2 = dot(d, d); c *= 1.0 - q.vig * smoothstep(0.15, 1.4, r2);
  c = c * q.wb * q.exp; if (q.ext.x > 0.0) { c *= 1.0 + q.ext.x * exp(-dot(c, vec3f(0.2126, 0.7152, 0.0722)) / q.ext.y); } var v = agx(c);
  if (q.mode == 1u) { v = pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)); }
  let h = ph(g.x + g.y * 9173u); let n = (f32(h & 0xffffu) + f32(h >> 16u)) / 65535.0 - 1.0; let l = dot(v, vec3f(0.33)); v += n * q.grain * (0.35 + l * (1.0 - l) * 2.6);
  let o = vec3u(clamp(v, vec3f(0.0), vec3f(1.0)) * 255.0 + 0.5); outp[g.y * q.size.x + g.x] = o.x | (o.y << 8u) | (o.z << 16u) | 0xff000000u;
}
