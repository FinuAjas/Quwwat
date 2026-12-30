@group(0) @binding(0) var<uniform> U: vec4f; // srcW, srcH, factor, stage
@group(0) @binding(1) var<storage, read> acc: array<vec4f>;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> E: vec4f;
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) { let D = textureDimensions(dst); if (g.x >= D.x || g.y >= D.y) { return; } let f = u32(U.z); var c = vec3f(0.0); var n = 0.0; for (var y = 0u; y < f; y++) { for (var x = 0u; x < f; x++) { let p = g.xy * f + vec2u(x, y); if (p.x < u32(U.x) && p.y < u32(U.y)) { let a = acc[p.y * u32(U.x) + p.x]; c += min(a.rgb / max(a.w, 1.0), vec3f(E.y)); n += 1.0; } } } textureStore(dst, g.xy, vec4f(c / max(n, 1.0), 1.0)); }
fn blur(g: vec2u, dir: vec2i) -> vec4f { let D = vec2i(textureDimensions(src)); var s = vec3f(0.0); var n = 0.0; for (var i = -48; i <= 48; i++) { let x = f32(i); let w = 0.62 * exp(-x * x / (2.0 * 2.2 * 2.2)) / 2.2 + 0.28 * exp(-x * x / (2.0 * 8.0 * 8.0)) / 8.0 + 0.10 * exp(-x * x / (2.0 * 22.0 * 22.0)) / 22.0; s += w * textureLoad(src, clamp(vec2i(g) + dir * i, vec2i(0), D - 1), 0).rgb; n += w; } return vec4f(s / n, 1.0); }
@compute @workgroup_size(8, 8) fn bx(@builtin(global_invocation_id) g: vec3u) { let D = textureDimensions(dst); if (g.x < D.x && g.y < D.y) { textureStore(dst, g.xy, blur(g.xy, vec2i(1, 0))); } }
@compute @workgroup_size(8, 8) fn by(@builtin(global_invocation_id) g: vec3u) { let D = textureDimensions(dst); if (g.x < D.x && g.y < D.y) { textureStore(dst, g.xy, blur(g.xy, vec2i(0, 1))); } }
