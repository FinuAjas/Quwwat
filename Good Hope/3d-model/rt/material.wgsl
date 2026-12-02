struct Surf { p: vec3f, ng: vec3f, ns: vec3f, base: vec3f, rough: f32, f0: vec3f, trans: vec3f, emis: vec3f, kind: u32, lamp: bool }
fn bumpN(n: vec3f, g: vec3f) -> vec3f { return normalize(n - (g - dot(g, n) * n)); }
fn gradV(p: vec3f) -> vec3f { let e = 0.08; let c = vnoise(p); return vec3f(vnoise(p + vec3f(e, 0.0, 0.0)) - c, vnoise(p + vec3f(0.0, e, 0.0)) - c, vnoise(p + vec3f(0.0, 0.0, e)) - c) / e; }
// distance to the nearest cell edge of a jittered 2D voronoi: used for cracks
fn crack(p: vec2f) -> f32 {
  let ip = floor(p); var d1 = 9.0; var d2 = 9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let c = vec3i(i32(ip.x) + i, i32(ip.y) + j, 7); let q = vec2f(f32(c.x), f32(c.y)) + vec2f(r3(c), r3(c + vec3i(0, 0, 9))) - p; let d = dot(q, q); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } } }
  return sqrt(d2) - sqrt(d1);
}
// rectangular block pattern: returns (edge distance in m, id hash, local x, local y)
fn blocks(p: vec2f, s: vec2f, shift: f32) -> vec4f {
  let r = floor(p.y / s.y); var q = vec2f(p.x + shift * s.x * r, p.y); let c = vec2f(floor(q.x / s.x), r); q -= c * s;
  let e = min(min(q.x, s.x - q.x), min(q.y, s.y - q.y)); return vec4f(e, r3(vec3i(i32(c.x), i32(c.y), 3)), q.x / s.x, q.y / s.y);
}
fn herring(p: vec2f, w: f32) -> vec4f { // 2:1 herringbone
  let g = p / w; let i = floor(g); let f = g - i; let k = ((i32(i.x) - i32(i.y)) % 4 + 4) % 4; var id = i; var q = f; var hor = true;
  if (k == 0) { q = vec2f(f.x, f.y); } else if (k == 1) { q = vec2f(f.x + 1.0, f.y); id.x -= 1.0; } else if (k == 2) { hor = false; q = vec2f(f.x, f.y + 1.0); id.y -= 1.0; } else { hor = false; }
  let s = select(vec2f(1.0, 2.0), vec2f(2.0, 1.0), hor); let e = min(min(q.x, s.x - q.x), min(q.y, s.y - q.y)) * w; return vec4f(e, r3(vec3i(i32(id.x), i32(id.y), select(11, 5, hor))), q.x / s.x, q.y / s.y);
}
fn surface(h: Hit, ro: vec3f, rd: vec3f) -> Surf {
  var s: Surf; let g = h.tri * 3u; let A = geo[g]; let e1 = geo[g + 1u].xyz; let e2 = geo[g + 2u].xyz; let mi = bitcast<u32>(A.w); let m = mats[mi]; let ii = h.inst; let k = h.tri * 8u;
  let po = A.xyz + e1 * h.u + e2 * h.v; let p = ro + rd * h.t; let w = 1.0 - h.u - h.v;
  var ng = nW(ii, cross(e1, e2)); let fr = dot(ng, rd) < 0.0; if (!fr) { ng = -ng; }
  var ns = nW(ii, unpackN(att[k]) * w + unpackN(att[k + 1u]) * h.u + unpackN(att[k + 2u]) * h.v); if (dot(ns, ng) < 0.0) { ns = -ns; } if (dot(ns, rd) > -0.02) { ns = normalize(ns - rd * (dot(ns, rd) + 0.03)); }
  let uv = unpack2x16float(att[k + 3u]) * w + unpack2x16float(att[k + 4u]) * h.u + unpack2x16float(att[k + 5u]) * h.v;
  let col = unpack4x8unorm(att[k + 6u]); let tint = insts[ii].tint; let seed = insts[ii].seed;
  s.p = p; s.ng = ng; s.ns = ns; s.kind = m.kind; s.base = m.base * col.rgb * tint; s.rough = m.rough; s.f0 = vec3f(m.spec); s.trans = m.trans; s.emis = vec3f(0.0); s.lamp = m.pat == 22u;
  let an = abs(ng);
  switch (m.pat) {
    case 1u: { // painted plaster: slight unevenness, faint weathering
      let big = fbm(p * vec3f(0.45, 0.3, 0.45), 3) - 0.5; let mid = fbm(p * vec3f(2.3, 1.6, 2.3) + 40.0, 3) - 0.5; let st = fbm(p * vec3f(7.0, 0.35, 7.0) + 9.0, 3);
      var d = 1.0 + 0.07 * big + 0.05 * mid;
      if (an.y < 0.5) { d *= 1.0 - 0.05 * smoothstep(0.5, 0.8, st); let sp = sat(1.0 - (p.y - 0.05) / 0.55); let q = sp * sp * (0.5 + 0.8 * fbm(p * 5.0, 3)); s.base = mix(s.base, s.base * vec3f(0.62, 0.55, 0.46), q * 0.55); }
      if (ng.y > 0.5) { d *= 0.86 + 0.12 * fbm(p * 1.7, 4); }
      s.base *= d; s.ns = bumpN(ns, gradV(p * 1.1) * 0.0085 + gradV(p * 7.0 + 3.0) * 0.010 + gradV(p * 55.0) * 0.05 * m.bump);
    }
    case 2u: { // brick cladding
      let q = select(vec2f(p.x, p.y), vec2f(p.z, p.y), an.x > 0.5); let b = blocks(q, vec2f(0.235, 0.078), 0.5); let mo = 1.0 - smoothstep(0.0035, 0.0075, b.x);
      let v = b.y; let hue = r3(vec3i(i32(v * 9999.0), 4, 1)); var c = m.base * (0.72 + 0.5 * v) * mix(vec3f(1.0), vec3f(1.0, 0.72, 0.62), hue * 0.55); c *= 0.92 + 0.16 * fbm(p * 24.0, 3); c *= 1.0 + 0.10 * (fbm(p * 0.5, 3) - 0.5);
      s.base = mix(c, vec3f(0.105, 0.040, 0.032), mo); let tx = (r3(vec3i(i32(v * 9999.0), 7, 2)) - 0.5) * 0.05; let ty = (r3(vec3i(i32(v * 9999.0), 8, 5)) - 0.5) * 0.05;
      let edge = (1.0 - smoothstep(0.004, 0.011, b.x)); let ey = select(-1.0, 1.0, b.w > 0.5) * edge * 0.35 * step(min(b.w, 1.0 - b.w) * 0.078, b.x + 0.0005);
      let tg = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), an.x > 0.5); s.ns = normalize(ns + tg * tx + vec3f(0.0, 1.0, 0.0) * (ty + ey)); s.rough = mix(0.8, 0.95, mo);
    }
    case 3u: { // reflective curtain-wall glass: each pane sits at a slightly different angle and bows a little
      let id = floor(vec2f(uv.x, uv.y)); let f = uv - id; let a = r3(vec3i(i32(id.x), i32(id.y), 1)) - 0.5; let b = r3(vec3i(i32(id.x), i32(id.y), 2)) - 0.5; let v = r3(vec3i(i32(id.x), i32(id.y), 3));
      let bow = (f - 0.5) * 0.010; let wv = gradV(vec3f(p.x * 1.5, p.y * 1.5, 3.0)) * 0.0022; s.ns = normalize(ns + vec3f(a * 0.009 + bow.x + wv.x, b * 0.009 + bow.y + wv.y, 0.0)); s.base *= 0.8 + 0.4 * v; s.f0 = vec3f(0.17, 0.25, 0.40) * (0.92 + 0.16 * v); s.rough = 0.02;
    }
    case 4u: { // asphalt
      let big = fbm(vec3f(p.x * 0.22, 0.0, p.z * 0.6), 4); let agg = r3(vec3i(floor(p * 140.0))); let ag2 = vnoise(p * 60.0); let mid = fbm(p * 2.6, 4);
      var c = m.base * (0.74 + 0.42 * big) * (0.86 + 0.28 * mid); c *= 0.72 + 0.34 * agg + 0.24 * ag2;
      let z = (p.z - RZ0) / (RZ1 - RZ0); let l = fract(z * 2.0); let wheel = exp(-pow((l - 0.27) / 0.09, 2.0)) + exp(-pow((l - 0.73) / 0.09, 2.0)); c *= 1.0 + 0.20 * wheel * (0.6 + 0.8 * mid) - 0.20 * exp(-pow((l - 0.5) / 0.11, 2.0)) * (0.3 + 1.2 * big);
      let we = 0.02 * vnoise(vec3f(p.x * 3.0, 0.0, p.z * 3.0)); let p1 = max(abs(p.x - 17.4 + we) - 0.42, abs(p.z - 12.6) - 2.6); let p2 = max(abs(p.x + 6.8) - 1.5, abs(p.z - 15.9 + we) - 0.75); let p3 = max(abs(p.x - 40.0) - 2.2, abs(p.z - 12.1 + we) - 0.8); let pd = min(p1, min(p2, p3)); c = mix(c, c * 0.70, 1.0 - smoothstep(-0.01, 0.01, pd)); c *= 1.0 - 0.35 * exp(-pow(pd / 0.025, 2.0));
      let cr = crack(p.xz * vec2f(0.16, 0.42) + 0.5 * vec2f(fbm(p * 1.1, 3), fbm(p * 1.1 + 31.0, 3))); let cm = (1.0 - smoothstep(0.0, 0.006, cr)) * smoothstep(0.50, 0.60, fbm(p * 0.13 + 3.0, 2)); c *= 1.0 - 0.55 * cm;
      let ed = min(p.z - RZ0, RZ1 - p.z); let du = exp(-max(ed, 0.0) / 0.32) * (0.35 + 0.9 * fbm(p * 1.9 + 8.0, 4)); c = mix(c, vec3f(0.30, 0.235, 0.165) * (0.8 + 0.4 * agg), sat(du) * 0.75);
      var pm = 0.0; let cz = abs(p.z - 0.5 * (RZ0 + RZ1)); if (cz < 0.06 && fract(p.x / 6.0) < 0.5) { pm = 1.0; } if (abs(ed - 0.28) < 0.05) { pm = 1.0; }
      pm *= smoothstep(0.30, 0.52, fbm(p * 7.0, 4) + 0.10) * (0.72 + 0.28 * agg); c = mix(c, vec3f(0.62, 0.60, 0.55), pm * 0.85);
      s.base = c; s.rough = mix(0.78, 0.62, wheel * 0.4); s.ns = bumpN(ns, gradV(p * 70.0) * 0.10 + gradV(p * 160.0) * 0.10 + gradV(p * 0.8) * 0.006);
    }
    case 5u: { // footpath: concrete slabs
      let b = blocks(p.xz, vec2f(0.60, 0.60), 0.0); let j = 1.0 - smoothstep(0.003, 0.009, b.x); var c = m.base * (0.86 + 0.26 * b.y) * (0.82 + 0.34 * fbm(p * 2.2, 4)) * (0.88 + 0.24 * r3(vec3i(floor(p * 120.0)))); c *= 1.0 - 0.25 * smoothstep(0.55, 0.75, fbm(p * 0.7 + 5.0, 3));
      s.base = mix(c, vec3f(0.07, 0.075, 0.05), j * 0.85); s.ns = normalize(bumpN(ns, gradV(p * 45.0) * 0.05) + vec3f(b.y - 0.5, 0.0, r3(vec3i(i32(b.y * 9999.0), 2, 2)) - 0.5) * 0.012);
    }
    case 6u: { // interlocking driveway pavers
      let b = herring(p.xz, 0.105); let j = 1.0 - smoothstep(0.0015, 0.006, b.x); let v = b.y; var c = mix(m.base, vec3f(0.30, 0.135, 0.095), step(0.72, v)); c *= 0.80 + 0.38 * r3(vec3i(i32(v * 9999.0), 1, 9)); c *= 0.80 + 0.36 * fbm(p * 1.4, 4); c *= 0.88 + 0.24 * r3(vec3i(floor(p * 130.0)));
      s.base = mix(c, vec3f(0.075, 0.07, 0.05), j * 0.85); s.ns = normalize(bumpN(ns, gradV(p * 50.0) * 0.05) + vec3f(v - 0.5, 0.0, r3(vec3i(i32(v * 9999.0), 2, 2)) - 0.5) * 0.025);
    }
    case 7u: { // ground under grass, earth shoulders
      let a = fbm(p * 0.35, 4); let b = fbm(p * 3.1, 4); let e = smoothstep(0.42, 0.62, fbm(p * vec3f(0.5, 0.5, 0.9) + 21.0, 4)); let gr = m.base * (0.65 + 0.7 * b) * (0.8 + 0.4 * a); let so = vec3f(0.20, 0.13, 0.078) * (0.6 + 0.7 * b) * (0.8 + 0.3 * r3(vec3i(floor(p * 90.0)))); s.base = mix(gr, so, e * m.bump); s.ns = bumpN(ns, gradV(p * 9.0) * 0.12 + gradV(p * 30.0) * 0.10);
    }
    case 8u: { // timber-look slats: grain runs along the long axis (stored in uv.x)
      let gr = fbm(vec3f(uv.x * 1.6, uv.y * 42.0, seed * 7.0 + col.a * 13.0), 4); let fi = vnoise(vec3f(uv.x * 9.0, uv.y * 260.0, 2.0)); s.base *= (0.66 + 0.62 * gr) * (0.86 + 0.28 * fi); s.ns = bumpN(ns, gradV(p * 40.0) * 0.012);
    }
    case 9u: { // lit curtain seen through the window
      let f = 0.80 + 0.20 * vnoise(vec3f(p.x * 26.0 + p.z * 26.0, p.y * 0.4, 1.0)); let v = 0.62 + 0.38 * smoothstep(0.0, 1.0, uv.y); s.emis = s.base * m.emis * P.misc.z * f * v; s.base *= 0.8;
    }
    case 10u: { // leaves: base/transmission share the tint, midrib slightly lighter
      s.trans = m.trans * col.rgb * tint; let r = abs(uv.x - 0.5); let mr = 1.0 - smoothstep(0.0, 0.05, r); s.base *= 1.0 + 0.25 * mr; s.ns = normalize(ns + (vec3f(vnoise(p * 60.0), vnoise(p * 60.0 + 7.0), vnoise(p * 60.0 + 19.0)) - 0.5) * 0.22);
    }
    case 11u: { // bark
      let b = fbm(vec3f(po.x * 14.0, po.y * 2.6, po.z * 14.0), 4); let ri = fbm(vec3f(po.x * 30.0, po.y * 5.0, po.z * 30.0) + 9.0, 3); s.base *= (0.45 + 1.0 * b) * (0.7 + 0.55 * ri); s.ns = bumpN(ns, gradV(vec3f(po.x * 26.0, po.y * 5.0, po.z * 26.0)) * 0.30);
      let mo = smoothstep(0.55, 0.75, fbm(po * 2.2 + 5.0, 3)); s.base = mix(s.base, vec3f(0.16, 0.18, 0.10), mo * 0.35);
    }
    case 12u: { // float glass: gentle waviness
      let wv = gradV(p * 1.7 + col.a * 50.0) * 0.0035; s.ns = normalize(ns + wv);
    }
    case 13u: { // plain concrete
      let b = fbm(p * 1.3, 4); let f = fbm(p * 14.0, 3); s.base *= (0.74 + 0.5 * b) * (0.86 + 0.28 * f); let st = fbm(p * vec3f(5.0, 0.4, 5.0), 3); if (an.y < 0.5) { s.base *= 1.0 - 0.22 * smoothstep(0.5, 0.75, st); } s.ns = bumpN(ns, gradV(p * 30.0) * 0.04);
    }
    case 14u: { // polished floor tile
      let b = blocks(p.xz, vec2f(0.60, 0.60), 0.0); let j = 1.0 - smoothstep(0.001, 0.004, b.x); s.base = mix(s.base * (0.94 + 0.12 * b.y), s.base * 0.45, j); s.rough = mix(0.16, 0.6, j);
    }
    case 16u: { // palm trunk: ring scars
      let r = fract(po.y * 9.0 + 0.35 * vnoise(vec3f(po.x * 9.0, po.y * 1.5, po.z * 9.0))); s.base *= (0.62 + 0.5 * smoothstep(0.0, 0.25, r)) * (0.65 + 0.7 * fbm(po * vec3f(12.0, 5.0, 12.0), 4)); s.ns = normalize(ns + vec3f(0.0, (0.5 - r) * 0.45, 0.0));
    }
    case 17u: { // lit room surfaces: the lamp's glow is baked in as a soft gradient
      s.emis = s.base * m.emis * P.misc.z * (0.35 + 0.65 * smoothstep(0.0, 1.0, uv.y)) * (0.55 + 0.45 * uv.x);
    }
    case 18u: { // textured compound-wall plaster
      let a = fbm(p * 1.1, 4); let b = fbm(p * vec3f(9.0, 0.6, 9.0), 3); let t = fbm(p * 26.0, 3); s.base *= (0.82 + 0.34 * a) * (0.88 + 0.24 * t); if (an.y < 0.5) { s.base *= 1.0 - 0.18 * smoothstep(0.48, 0.75, b); let sp = sat(1.0 - (p.y) / 0.4); s.base = mix(s.base, vec3f(0.24, 0.18, 0.12), sp * sp * 0.5 * fbm(p * 4.0, 3)); }
      s.ns = bumpN(ns, gradV(p * 26.0) * 0.16 + gradV(p * 60.0) * 0.12);
    }
    case 19u: { // clay roof tiles (background houses)
      let u = fract(p.x * 3.6 + p.z * 0.0) - 0.5; let r = fract(length(p.xz) * 0.0 + p.y * 5.0); s.base *= (0.7 + 0.6 * fbm(p * 2.0, 3)) * (0.75 + 0.4 * r); s.ns = normalize(ns + vec3f(u * 0.9, 0.0, 0.0));
    }
    case 20u: { s.base *= 0.86 + 0.28 * vnoise(p * 38.0); s.ns = bumpN(ns, gradV(p * 18.0) * 0.10); } // cloth
    case 21u: { // terracotta / glazed pots
      s.base *= 0.8 + 0.4 * fbm(p * 8.0, 3);
    }
    default: {}
  }
  if (m.kind == 3u) { s.f0 = s.base; s.base = vec3f(0.0); s.kind = 0u; }
  if (m.kind != 1u && m.kind != 2u) { s.trans = vec3f(0.0); }
  if (m.pat != 9u && m.pat != 17u && m.emis > 0.0) { s.emis = s.base * m.emis; }
  if (dot(s.ns, rd) > -0.01) { s.ns = normalize(s.ns - rd * (dot(s.ns, rd) + 0.02)); }
  s.base = clamp(s.base, vec3f(0.0), vec3f(0.95)); return s;
}
