fn envL(d: vec3f) -> vec3f { let uv = vec2f(atan2(d.z, d.x) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI); return textureSampleLevel(envT, linS, uv, 0.0).rgb; }
fn sunDisc(d: vec3f) -> vec3f { if (dot(d, P.sunDir) > P.sunCos) { return P.sunE / (2.0 * PI * (1.0 - P.sunCos)); } return vec3f(0.0); }
fn schlick(f0: vec3f, c: f32) -> vec3f { let k = 1.0 - sat(c); let k2 = k * k; return f0 + (max(vec3f(1.0), f0) - f0) * (k2 * k2 * k); }
fn ggxD(a: f32, nh: f32) -> f32 { let a2 = a * a; let k = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * k * k); }
fn g1(a: f32, c: f32) -> f32 { let a2 = a * a; return 2.0 * c / (c + sqrt(a2 + (1.0 - a2) * c * c)); }
fn vndf(v: vec3f, a: f32, u: vec2f) -> vec3f { // v in tangent space
  let vh = normalize(vec3f(a * v.x, a * v.y, v.z)); let l = vh.x * vh.x + vh.y * vh.y; var t1 = vec3f(1.0, 0.0, 0.0); if (l > 0.0) { t1 = vec3f(-vh.y, vh.x, 0.0) / sqrt(l); } let t2 = cross(vh, t1);
  let r = sqrt(u.x); let ph = 2.0 * PI * u.y; let p1 = r * cos(ph); var p2 = r * sin(ph); let s = 0.5 * (1.0 + vh.z); p2 = (1.0 - s) * sqrt(max(0.0, 1.0 - p1 * p1)) + s * p2;
  let nh = p1 * t1 + p2 * t2 + sqrt(max(0.0, 1.0 - p1 * p1 - p2 * p2)) * vh; return normalize(vec3f(a * nh.x, a * nh.y, max(0.0, nh.z)));
}
fn cosDir(n: vec3f, u: vec2f) -> vec3f { let r = sqrt(u.x); let p = 2.0 * PI * u.y; return normalize(basis(n) * vec3f(r * cos(p), r * sin(p), sqrt(max(0.0, 1.0 - u.x)))); }
fn sunSample(u: vec2f) -> vec3f { let c = 1.0 - u.x * (1.0 - P.sunCos); let s = sqrt(max(0.0, 1.0 - c * c)); let p = 2.0 * PI * u.y; return normalize(basis(P.sunDir) * vec3f(s * cos(p), s * sin(p), c)); }
fn clampL(c: vec3f, m: f32) -> vec3f { let l = max(c.x, max(c.y, c.z)); if (l > m) { return c * (m / l); } if (!(l >= 0.0)) { return vec3f(0.0); } return c; }

fn hazeC() -> vec3f { var s = vec3f(0.0); for (var i = 0; i < 11; i++) { let a = (f32(i) - 5.0) * 0.26; s += envL(normalize(P.camF * cos(a) + P.camR * sin(a) + vec3f(0.0, 0.07, 0.0))); } return s / 11.0; } // one even haze colour for the whole view
struct Res { L: vec3f, alb: vec3f, nrm: vec3f, z: f32 }
fn pathTrace(ro0: vec3f, rd0: vec3f, px: vec2u) -> Res {
  var ro = ro0; var rd = rd0; var thr = vec3f(1.0); var L = vec3f(0.0); var spec = true; var rough = false; var b = 0u; var pass_ = 0u;
  var res: Res; res.z = 0.0; res.alb = vec3f(1.0); var first = true; var seen = false; let CL = P.misc.x;
  loop {
    let h = trace(ro, rd, 1e7, false);
    if (h.tri == NONE) {
      var e: vec3f;
      if (b == 0u && pass_ == 0u) { e = textureLoad(bgT, px, 0).rgb; } else { e = envL(rd); if (spec && !rough) { e += sunDisc(rd); } }
      L += select(thr * e, clampL(thr * e, CL), b > 0u); break;
    }
    var s = surface(h, ro, rd);
    if (first) { // aerial perspective on what the camera sees
      let T = exp(-P.fog.w * h.t); let hz = hazeC(); L += thr * hz * (1.0 - T); thr *= T; res.z = h.t; first = false;
    }
    if (!seen && s.kind != 2u) { res.alb = s.base + s.f0; res.nrm = select(s.ns, vec3f(0.0), s.kind == 1u); seen = true; }
    if (s.lamp && rough) { s.emis = vec3f(0.0); } // tiny lamps add only noise to daylight: visible directly and in mirrors only
    L += select(thr * s.emis, clampL(thr * s.emis, CL), b > 0u);
    let V = -rd;
    if (s.kind == 2u) { // thin glass
      let c = abs(dot(s.ns, V)); let f = min(0.95, 2.0 * schlick(s.f0, c).x / (1.0 + schlick(s.f0, c).x)); let u = rnd2();
      if (u.x < f) { if (!seen) { res.nrm = s.ns; seen = true; } rd = reflect(rd, s.ns); if (dot(rd, s.ng) < 0.0) { rd = reflect(rd, s.ng); } ro = s.p + s.ng * 2e-3; spec = true; b += 1u; if (b >= P.maxB) { break; } } else { thr *= s.trans; ro = s.p - s.ng * 2e-3; pass_ += 1u; if (pass_ > 10u) { break; } }
      continue;
    }
    let NV = max(dot(s.ns, V), 1e-3); let a = max(s.rough * s.rough, 4e-4); let F = schlick(s.f0, NV); let lF = lum(F); let kd = (1.0 - lF) * s.base; let kt = (1.0 - lF) * s.trans;
    let wS = lF; let wD = lum(kd); let wT = lum(kt); let wA = max(wS + wD + wT, 1e-6);
    // sun
    let sd = sunSample(rnd2()); let nl = dot(s.ns, sd); let gl = dot(s.ng, sd);
    var f = vec3f(0.0); var o = s.ng;
    if (nl > 0.0 && gl > 0.0) { f = kd / PI; if (s.rough > 0.06) { let H = normalize(V + sd); let nh = dot(s.ns, H); f += schlick(s.f0, dot(V, H)) * (ggxD(a, nh) * g1(a, NV) * g1(a, nl) / (4.0 * NV * nl)); } f *= nl; }
    else if (gl < 0.0 && wT > 0.0) { f = kt / PI * abs(nl); o = -s.ng; }
    if (max(f.x, max(f.y, f.z)) > 0.0) { let vis = shadow(s.p + o * 2e-3, sd, 1e7); let c = thr * f * P.sunE * vis; L += select(c, clampL(c, CL), b > 0u); }
    // continue
    b += 1u; if (b >= P.maxB) { break; }
    let q = rnd2(); let u = rnd2(); let pS = wS / wA; let pD = wD / wA;
    if (q.x < pS) {
      let B = basis(s.ns); let v = V * B; let H = B * vndf(v, a, u); rd = reflect(-V, H); let nl2 = dot(s.ns, rd); if (nl2 <= 0.0 || dot(rd, s.ng) <= 0.0) { break; }
      thr *= schlick(s.f0, dot(V, H)) * g1(a, nl2) / pS; spec = s.rough <= 0.06; ro = s.p + s.ng * 2e-3;
    } else if (q.x < pS + pD) { rd = cosDir(s.ns, u); if (dot(rd, s.ng) <= 0.0) { break; } thr *= kd / pD; spec = false; rough = true; ro = s.p + s.ng * 2e-3; }
    else { rd = cosDir(-s.ns, u); if (dot(rd, s.ng) >= 0.0) { break; } thr *= kt / max(wT / wA, 1e-6); spec = false; rough = true; ro = s.p - s.ng * 2e-3; }
    if (b > 1u) { let m = min(0.95, 1.3 * max(thr.x, max(thr.y, thr.z))); if (q.y > m) { break; } thr /= m; }
  }
  res.L = L; return res;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= P.tile.z || g.y >= P.tile.w) { return; }
  let px = P.tile.xy + g.xy; let idx = px.y * P.size.x + px.x; var sum = vec3f(0.0); var A = vec4f(0.0); var N = vec4f(0.0);
  for (var i = 0u; i < P.sppN; i++) {
    gSeed = hc(pcg(idx), P.seed); gIdx = P.spp0 + i; gDim = 0u;
    let j = rnd2(); let r = min(1.6, 0.46 * sqrt(-2.0 * log(max(1e-6, 1.0 - j.x)))); let q = vec2f(f32(px.x) + 0.5 + r * cos(2.0 * PI * j.y), f32(px.y) + 0.5 + r * sin(2.0 * PI * j.y));
    var rd = normalize(P.camF * P.focal + P.camR * (q.x - P.cx) + P.camU * (P.cy - q.y)); var ro = P.camPos;
    if (P.aper > 0.0) { let l = rnd2(); let a = 2.0 * PI * l.y; let o = (P.camR * cos(a) + P.camU * sin(a)) * (P.aper * sqrt(l.x)); let fp = ro + rd * (P.focus / dot(rd, P.camF)); ro += o; rd = normalize(fp - ro); }
    let e = pathTrace(ro, rd, px); let eL = clampL(e.L, P.misc.y); sum += eL; A += vec4f(e.alb, e.z); N += vec4f(e.nrm, lum(eL) * lum(eL));
  }
  accum[idx] += vec4f(sum, f32(P.sppN));
  if ((P.flags & 1u) != 0u) { aov[idx * 2u] += A; aov[idx * 2u + 1u] += N; }
}
