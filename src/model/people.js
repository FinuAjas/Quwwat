import * as THREE from 'three';
import { FEATURES, PADS, HOTSPOTS, toY } from './layout.js';
import { merge, prep, paint, mulberry32, mergeVertices } from './geom.js';
import { PLAY } from './play.js';

/**
 * People, for life and scale: children at the play equipment (with a few parents), and a wedding in the
 * amphitheatre (bride and groom on the stage, family beside them, guests on the tiers).
 * Each figure is posed from a few joint angles and built from contoured lofts (limbs, torso, folded cloth) with a
 * shaped head: features, hairline, beard or scarf; all figures of one place are merged into one indexed, vertex-coloured mesh.
 * Local frame of a figure: feet at y = 0, facing +Z.
 *
 * Weight: near figures have more sides, eyes with whites, ears, collars and thumbs; far ones (`far: true`, seated guests
 * on the upper tiers) keep the same shapes with fewer sides. The build stats print the total.
 */
const SKIN = [0xc68e63, 0xb57a50, 0xd3a077, 0xa9683f, 0xddb08a];
const HAIR = [0x17120f, 0x241a14, 0x2e2018, 0x0f0d0c];
const KID_TOPS = [0xe2483c, 0xf2b72c, 0x2f7fd0, 0x3ea560, 0xe86fa2, 0xf47b2a, 0x7c4fc4, 0x21a9a3];
const KID_BOTTOMS = [0x2c3e5c, 0x3a4a3c, 0x6b4a33, 0x1f2a44, 0x8a8f96];
const SHIRTS = [0xf1ede4, 0xcfd9e6, 0xe4d2b3, 0x9fb7cf, 0xd8c2c2, 0xb9cbb0, 0xe9e2c8];
const TROUSERS = [0x23262d, 0x3a3f4a, 0x4a3d31, 0x1c2433, 0xe9e4d6];
const DRESSES = [0xb8243a, 0x1f7a6d, 0xd9912a, 0x6a2c8f, 0x1f4f9c, 0xc9457f, 0x2f8f4a, 0xd8572a, 0x8c1c4a, 0xe0b23a, 0x147a94];
const SCARVES = [0xf0e6d2, 0xd9b6c4, 0xb8d0c8, 0xe6cf9a, 0xc9c2de, 0xf2d7c4];

const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const part = (g, color) => paint(prep(g), color);

/**
 * Loft: a smooth tube through `pts` (arrays), one elliptical ring per point: radii[i] = [half-width across the body (x),
 * half-depth]. Ends are closed with a low point unless `open`. `fold(angle, i)` scales the radius (pleats).
 * The rings lie across the path, so a bent arm or knee stays one piece.
 */
function loft(pts, radii, color, n = 7, { open = false, fold = null } = {}) {
  const P = pts.map((a) => new THREE.Vector3(...a)), pos = [], idx = [], m = P.length;
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  P.forEach((c, i) => {
    const d = P[Math.min(m - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    const ref = Math.abs(d.x) > 0.9 ? Z : X, right = ref.clone().addScaledVector(d, -ref.dot(d)).normalize(), fwd = right.clone().cross(d);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, f = fold ? fold(a, i) : 1;
      pos.push(...c.clone().addScaledVector(right, Math.cos(a) * radii[i][0] * f).addScaledVector(fwd, Math.sin(a) * radii[i][1] * f).toArray());
    }
  });
  for (let i = 0; i < m - 1; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k, b = i * n + ((k + 1) % n);
    idx.push(a, a + n, b + n, a, b + n, b);
  }
  if (!open) {
    const cap = (i, j) => P[i].clone().add(P[i].clone().sub(P[j]).normalize().multiplyScalar(Math.min(...radii[i]) * 0.6)).toArray();
    const lo = pos.length / 3; pos.push(...cap(0, 1), ...cap(m - 1, m - 2));
    for (let k = 0; k < n; k++) { const l = (k + 1) % n, t = (m - 1) * n; idx.push(k, l, lo, t + k, lo + 1, t + l); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals(); // while still indexed, so the shading stays smooth after prep()
  return part(g, color);
}
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Skull shape: a point on the unit sphere → head space (radius ≈ 1; face towards +Z, narrow jaw, flat temples). */
function skull(x, y, z) {
  const low = Math.max(0, -0.1 - y) / 0.9, front = Math.max(0, z);
  return [x * (0.8 - 0.26 * low), y * 1.08 - 0.06 * low * front, z * 0.94 + low * (z > 0 ? 0.02 : 0.24) - 0.05 * front * Math.max(0, y)];
}
/** A shell `size` head radii from the middle of the head, only where keep(x, y, z) holds (unit-sphere triangle centres): skin, hair, beard, scarf. */
function headShell(c, r, size, color, w, h, keep) {
  const g = new THREE.SphereGeometry(1, w, h).rotateY(Math.PI / 2 / w).toNonIndexed(), q = g.attributes.position, pos = [];
  for (let i = 0; i < q.count; i += 3) {
    const v = [0, 1, 2].map((k) => [q.getX(i + k), q.getY(i + k), q.getZ(i + k)]);
    if (keep && !keep(...[0, 1, 2].map((a) => (v[0][a] + v[1][a] + v[2][a]) / 3))) continue;
    for (const u of v) pos.push(...skull(...u).map((e, a) => c[a] + e * r * size));
  }
  let out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out = mergeVertices(out); out.computeVertexNormals();
  return part(out, color);
}
/** A small patch lying on the face: centre (x, y), half-size (w, h) in unit-sphere terms, `tilt` raises its outer end. */
function facePatch(c, r, x, y, w, h, color, size = 1.03, tilt = 0) {
  const pos = [], at = (dx, dy) => { const u = x + dx, v = y + dy + tilt * dx * Math.sign(x || 1); return skull(u, v, Math.sqrt(Math.max(0, 1 - u * u - v * v))).map((e, a) => c[a] + e * r * size); };
  const A = at(-w, 0), B = at(0, -h), C = at(w, 0), D = at(0, h);
  pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return part(g, color);
}
const shade = (color, k) => new THREE.Color(color).multiplyScalar(k);
let styleRand = mulberry32(8086); // beards, borders and shawls: its own stream, so nobody's pose or colours change

const ball = (c, r, color, s = [1, 1, 1], w = 6, h = 4) => part(new THREE.SphereGeometry(r, w, h).scale(...s).translate(...c), color);
const gem = (c, r, color) => part(new THREE.OctahedronGeometry(r, 0).translate(...c), color); // 8 triangles: hands, small flowers

const POSES = {
  stand: {},
  // legs: [thigh forward, knee bend]; arms: [swing forward, out sideways, elbow bend, hands inward]
  walk: { legL: [0.45, 0.25], legR: [-0.3, 0.35], armL: [-0.45, 0.12, 0.35], armR: [0.5, 0.12, 0.5] },
  run: { lean: 0.22, legL: [0.95, 0.9], legR: [-0.55, 0.75], armL: [-0.9, 0.2, 1.3], armR: [0.9, 0.2, 1.4] },
  sit: { sit: true, legL: [1.5, 1.5], legR: [1.5, 1.5], armL: [0.55, 0.12, 0.7, 0.25], armR: [0.55, 0.12, 0.7, 0.25] },
  sitClap: { sit: true, legL: [1.5, 1.5], legR: [1.5, 1.5], armL: [0.9, 0.1, 1.5, 0.75], armR: [0.9, 0.1, 1.5, 0.75] },
  sitLap: { sit: true, legL: [1.5, 1.5], legR: [1.5, 1.5], armL: [0.3, 0.06, 1.15, 0.5], armR: [0.3, 0.06, 1.15, 0.5] },
  sitPhoto: { sit: true, legL: [1.5, 1.5], legR: [1.5, 1.5], armL: [1.15, 0.1, 1.2, 0.55], armR: [1.15, 0.1, 1.2, 0.55] },
  sitWave: { sit: true, legL: [1.5, 1.5], legR: [1.5, 1.5], armL: [0.55, 0.12, 0.7, 0.25], armR: [2.6, 0.5, 0.3] },
  cheer: { armL: [2.7, 0.45, 0.25], armR: [2.75, 0.45, 0.25] },
  wave: { armR: [2.6, 0.5, 0.35] },
  push: { lean: 0.2, legL: [0.35, 0.15], legR: [-0.35, 0.2], armL: [1.35, 0.1, 0.2], armR: [1.35, 0.1, 0.2] },
  photo: { legL: [0.12, 0.05], legR: [-0.12, 0.1], armL: [1.15, 0.1, 1.2, 0.55], armR: [1.15, 0.1, 1.2, 0.55] },
  swing: { sit: true, lean: -0.22, legL: [1.25, 0.5], legR: [1.25, 0.5], armL: [1.9, 0.3, 0.9], armR: [1.9, 0.3, 0.9] },
  slide: { sit: true, lean: -0.3, legL: [1.3, 0.25], legR: [1.3, 0.25], armL: [2.6, 0.5, 0.2], armR: [2.6, 0.5, 0.2] },
  ride: { sit: true, lean: 0.12, legL: [0.9, 1.1], legR: [0.9, 1.1], armL: [1.0, 0.25, 0.6, 0.2], armR: [1.0, 0.25, 0.6, 0.2] },
  seesaw: { sit: true, legL: [1.1, 0.9], legR: [1.1, 0.9], armL: [1.0, 0.1, 0.6, 0.35], armR: [1.0, 0.1, 0.6, 0.35] },
  holdL: { armL: [0.5, 0.25, 0.9, 0.3] },                      // offering a hand / holding a bouquet side
  holdR: { armR: [0.5, 0.25, 0.9, 0.3] },
  bouquet: { armL: [0.6, 0.1, 1.2, 0.7], armR: [0.6, 0.1, 1.2, 0.7] },
  holdDown: { armR: [0.15, 0.35, 0.1] },                       // a parent's hand held out low, to a child
  reachUp: { armL: [2.4, 0.3, 0.2] },
};

/**
 * One figure. o: { h, pose, skin, hair, top, bottom, shoes, sleeves ('short' | 'long'), skirt (hem radius, 0 = none),
 * skirtColor, scarf (colour), longHair, bun, female, child, far, extras(parts, joints) }.
 * Measures are fractions of the height, after ordinary body proportions (a head is about 1/7.5 of an adult).
 */
function figure(o) {
  const H = o.h, p = { ...POSES.stand, ...(typeof o.pose === 'string' ? POSES[o.pose] : o.pose) };
  const child = o.child, far = !!o.far, parts = [], n = far ? 4 : 7, sr = styleRand();
  const R = (list, k = 1) => list.map(([a, b = a]) => [a * H * k, b * H * k]);
  const headR = H * (child ? 0.075 : 0.062), slim = child ? 0.95 : o.female ? 0.9 : 1, limbR = H * (child ? 0.034 : 0.031);
  const thigh = H * 0.245, shin = H * 0.235, torsoLen = H * (child ? 0.27 : 0.29), hipW = H * 0.05, shoulderW = H * (child ? 0.093 : o.female ? 0.098 : 0.11);
  const upper = H * 0.165, fore = H * 0.15;
  const legs = [p.legL ?? [0.03, 0.03], p.legR ?? [-0.03, 0.03]];
  // pelvis height: seated figures sit on y = 0, standing ones have their lowest foot on y = 0
  let pelvisY = limbR * 1.45;
  if (!p.sit) pelvisY = Math.max(...legs.map(([t, k]) => thigh * Math.cos(t) + shin * Math.cos(t - k))) + limbR * 1.5;
  const lean = p.lean ?? 0;
  const neck = [0, pelvisY + torsoLen * Math.cos(lean), torsoLen * Math.sin(lean)];
  const spine = (t) => [0, pelvisY + torsoLen * Math.cos(lean) * t, torsoLen * Math.sin(lean) * t]; // 0 = pelvis, 1 = base of the neck
  const longSkirt = o.skirt && !p.sit, skirtColor = o.skirtColor ?? o.bottom;

  // legs: one bent tube each (thigh, knee, calf, ankle), then a shoe
  const lap = o.skirt && p.sit && !child; // seated in a dress: one piece over the lap and shins (below) replaces the legs
  legs.forEach(([t, k], i) => {
    const x = (i ? 1 : -1) * hipW, s = t - k;
    const hip = [x, pelvisY, 0], knee = [x * 0.95, hip[1] - thigh * Math.cos(t), thigh * Math.sin(t)];
    const ankle = [x * 0.9, knee[1] - shin * Math.cos(s), knee[2] + shin * Math.sin(s)];
    const bare = o.shorts || (o.skirt && child);
    if (!lap && !longSkirtHidesLegs(o, p)) {
      if (bare) {
        parts.push(loft([mix3(hip, knee, 0.3), knee, mix3(knee, ankle, 0.35), ankle], R([[0.037], [0.029], [0.031], [0.019]]), o.skin, n));
        if (!o.skirt) parts.push(loft([hip, mix3(hip, knee, 0.45), mix3(hip, knee, 0.86)], R([[0.053], [0.05], [0.046]]), o.bottom, n));
      } else if (far) parts.push(loft([hip, knee, ankle], R([[0.05], [0.037], [0.029]], slim), o.bottom, n));
      else parts.push(loft([hip, mix3(hip, knee, 0.5), knee, mix3(knee, ankle, 0.4), ankle], R([[0.052], [0.047], [0.037], [0.036], [0.03]], slim), o.bottom, n));
    }
    const along = (d, y) => [ankle[0] + (i ? 1 : -1) * Math.max(0, d) * 0.12, ankle[1] + Math.sin(s) * d - y * Math.cos(s), ankle[2] + Math.cos(s) * d + y * Math.sin(s)];
    const shoe = o.shoes ?? 0x2a2622;
    parts.push(far ? loft([along(-H * 0.02, H * 0.024), along(H * 0.09, H * 0.032)], R([[0.02, 0.02], [0.02, 0.011]]), shoe, 4)
      : loft([along(-H * 0.026, H * 0.024), along(H * 0.015, H * 0.022), along(H * 0.06, H * 0.031), along(H * 0.095, H * 0.034)], R([[0.017, 0.019], [0.021, 0.022], [0.025, 0.014], [0.018, 0.01]]), shoe, 6));
  });
  if (lap) {
    const [t, k] = legs[0], s = t - k;
    const knee = [0, pelvisY - thigh * Math.cos(t), thigh * Math.sin(t)], hem = [0, knee[1] - shin * 0.86 * Math.cos(s), knee[2] + shin * 0.86 * Math.sin(s)];
    // cloth pulled over two knees: dips between them, and falls in folds to the hem
    parts.push(loft([[0, pelvisY, -limbR], mix3([0, pelvisY, 0], knee, 0.55), knee, mix3(knee, hem, 0.5), hem], R([[0.09, 0.05], [0.095, 0.05], [0.088, 0.044], [0.086, 0.044], [0.1, 0.055]]), skirtColor, far ? 8 : 12,
      { fold: (a, i) => 1 + (i > 0 ? 0.09 * Math.cos(a * (far ? 4 : 6)) : 0) }));
  }
  const border = o.female && !child && o.skirt < 0.5 && sr < 0.6 ? (sr < 0.4 ? 0xc99a3c : 0xe8dcc0) : null; // woven border on some dresses
  if (longSkirt) { // dress or gown: falls from the waist in folds that deepen towards the hem
    const top = pelvisY + H * 0.1, hem = o.skirtHem ?? H * 0.05, r = o.skirt, m = r > 0.4 ? 30 : far ? 10 : 20, pleats = r > 0.4 ? 10 : far ? 5 : 7;
    const depth = [0, 0.02, 0.05, 0.085, 0.085], at = (t) => [0, top + (hem - top) * t, r * 0.06 * t];
    const w0 = H * (child ? 0.068 : 0.072), hips = Math.min(r * 0.8, H * 0.1), rad = (t) => (t < 0.25 ? w0 + (hips - w0) * (t / 0.25) : hips + (r - hips) * ((t - 0.25) / 0.75) ** (r > 0.4 ? 0.85 : 1.15));
    const ring = (t) => [rad(t), rad(t) * (0.78 + 0.2 * t)], fold = (d) => (a, i) => 1 + d[i] * Math.cos(a * pleats + Math.sin(a * 2 + sr * 6));
    const ts = [0, 0.25, 0.6, border ? 0.93 : 1];
    parts.push(loft(ts.map(at).reverse(), ts.map(ring).reverse(), skirtColor, m, { open: true, fold: fold(depth.slice(0, 4).reverse()) }));
    if (border) parts.push(loft([at(1), at(0.93)], [ring(1), ring(0.93)], border, m, { open: true, fold: fold([0.085, 0.085]) }));
  }

  // hips, then the torso as one contoured piece up to the collar
  const hipsR = o.female ? [[0.07, 0.052], [0.09, 0.064], [0.075, 0.054]] : child ? [[0.066, 0.05], [0.077, 0.058], [0.07, 0.052]] : [[0.066, 0.05], [0.083, 0.06], [0.078, 0.056]];
  parts.push(loft([spine(-0.12), spine(0.04), spine(0.2)], R(hipsR), o.skirt ? skirtColor : o.bottom, n + 1));
  const body = child ? [[0.079, 0.06], [0.072, 0.056], [0.076, 0.057], [0.08, 0.052], [0.034, 0.03]]
    : o.female ? [[0.09, 0.064], [0.067, 0.051], [0.083, 0.066], [0.084, 0.05], [0.032, 0.029]]
      : [[0.087, 0.063], [0.08, 0.058], [0.097, 0.068], [0.098, 0.054], [0.036, 0.032]];
  parts.push(loft([spine(0.06), spine(0.36), spine(0.7), spine(0.91), spine(1.03)], R(body), o.top, far ? 7 : 12));
  const head = [0, neck[1] + headR * 1.42, neck[2] + headR * 0.2];
  parts.push(loft([spine(0.96), [head[0], head[1] - headR * 0.45, head[2] - headR * 0.12]], R([[0.03], [0.027]]), o.skin, far ? 5 : 7, { open: true }));
  if (!far && !o.female) parts.push(loft([spine(0.985), spine(1.07)], R([[0.041, 0.037], [0.033, 0.031]]), shade(o.top, 0.86), 8, { open: true })); // collar

  // head: skull, features, hair
  const w = far ? 7 : 12, h = far ? 5 : 9;
  parts.push(headShell(head, headR, 1, o.skin, w, h));
  const face = (...a) => parts.push(facePatch(head, headR, ...a));
  for (const sx of [-1, 1]) {
    if (!far) face(sx * 0.36, 0.06, 0.17, 0.085, 0xd8d0c6, 1.02);     // white of the eye, iris over it
    face(sx * 0.35, 0.06, far ? 0.13 : 0.08, 0.085, 0x120c09, 1.035);
    face(sx * 0.37, 0.25, 0.22, 0.05, shade(o.hair, 0.9), 1.04, 0);
    if (!far && !o.scarf) parts.push(ball([sx * headR * 0.82, head[1] - headR * 0.05, head[2] - headR * 0.05], headR * 0.17, o.skin, [0.5, 1.2, 0.8], 5, 3));
  }
  const bearded = !o.female && !child && sr < 0.55;
  if (bearded) parts.push(headShell(head, headR, 1.035, o.hair, w, h, (x, y, z) => y < -0.3 && z > (y < -0.75 ? -0.1 : 0.12)));
  face(0, -0.47, 0.22, 0.065, shade(o.skin, o.female ? 0.5 : 0.62).multiply(new THREE.Color(1.25, 0.8, 0.85)), 1.06);
  { // nose: a small wedge
    const at = (x, y, z) => [head[0] + x * headR, head[1] + y * headR, head[2] + z * headR], g = new THREE.BufferGeometry();
    const a = at(0, 0.12, 0.9), t = at(0, -0.2, 1.14), l = at(-0.15, -0.26, 0.86), r = at(0.15, -0.26, 0.86);
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...l, ...t, ...a, ...t, ...r, ...l, ...r, ...t], 3)); g.computeVertexNormals();
    parts.push(part(g, shade(o.skin, 0.95)));
  }
  if (o.scarf) { // head scarf: wraps the head round the face, then drapes over the shoulders
    parts.push(headShell(head, headR, 1.13, o.scarf, w, h + 1, (x, y, z) => !(z > 0.3 && Math.abs(x) < 0.66 && y < 0.62 && y > -0.86)));
    const S = shoulderW;
    parts.push(loft([[0, neck[1] - H * 0.085, neck[2] + H * 0.004], spine(0.93), [0, neck[1] + H * 0.012, neck[2]], [0, head[1] - headR * 0.75, head[2] - headR * 0.1]],
      [[S * 1.08, H * 0.082], [S * 1.02, H * 0.07], [H * 0.05, H * 0.048], [headR * 0.72, headR * 0.85]], o.scarf, far ? 9 : 14, { open: true, fold: (a, i) => 1 + [0.07, 0.045, 0.03, 0][i] * Math.cos(a * (far ? 3 : 5) + sr * 6) }));
  } else {
    parts.push(headShell(head, headR, 1.1, o.hair, w, h, (x, y, z) => y * 0.9 - z * 0.72 > (o.longHair ? -0.12 : -0.02)));
    if (o.bun) parts.push(ball([0, head[1] + headR * 0.2, head[2] - headR * 1.12], headR * 0.42, o.hair, [1.1, 1, 0.85], far ? 6 : 8, far ? 4 : 5));
    else if (o.longHair) parts.push(loft([[0, head[1] + headR * 0.35, head[2] - headR * 0.72], [0, head[1] - headR * 0.6, head[2] - headR * 0.85], [0, neck[1] - H * 0.05, neck[2] - H * 0.058], [0, neck[1] - H * 0.13, neck[2] - H * 0.066 - lean * H * 0.03]],
      [[headR * 0.7, headR * 0.35], [headR * 0.78, headR * 0.34], [headR * 0.72, headR * 0.26], [headR * 0.4, headR * 0.16]], o.hair, far ? 5 : 7));
  }
  if (o.female && !child && !o.scarf && !p.sit && !lean) { // shawl: over the left shoulder, across the body to the right hip
    const c = border ?? shade(o.top, 1.7), pos = [], N = 10, pt = (t, e) => { // t: front hip → shoulder → back hip
      const up = 1 - Math.abs(t * 2 - 1), v = 0.16 + up * 0.84, front = t < 0.5 ? 1 : -1, side = 0.075 - up * 0.135 + e * 0.022;
      const dep = (0.074 - 0.02 * up ** 4) * Math.sqrt(Math.max(0, 1 - (side / 0.115) ** 2)) * (1 - up ** 6);
      const q = spine(v); return [side * H, q[1] + e * H * 0.02 + up ** 6 * H * 0.012, q[2] + front * dep * H];
    };
    for (let i = 0; i < N; i++) { const a = pt(i / N, -1), b = pt(i / N, 1), d = pt((i + 1) / N, -1), e = pt((i + 1) / N, 1); pos.push(...a, ...b, ...e, ...a, ...e, ...d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    parts.push(part(g, c));
  }

  // arms: sleeve (or skin), forearm, hand with a thumb
  const hands = [], clapParts = [];
  [p.armL ?? [0.05, 0.1, 0.12], p.armR ?? [-0.05, 0.1, 0.12]].forEach(([sw, out, bend, inward = 0], i) => {
    const side = i ? 1 : -1;
    const sh = [side * shoulderW * 0.93, neck[1] - H * 0.038, neck[2]];
    const dir = (a, inw) => new THREE.Vector3(side * (Math.sin(out) - inw), -Math.cos(out) * Math.cos(a), Math.cos(out) * Math.sin(a)).normalize();
    const u = dir(sw + lean, 0), f = dir(sw + bend + lean, inward);
    const go = (a, d, l) => [a[0] + d.x * l, a[1] + d.y * l, a[2] + d.z * l];
    const elbow = go(sh, u, upper), wrist = go(elbow, f, fore), long = o.sleeves === 'long';
    if (long) parts.push(loft([sh, go(sh, u, upper * 0.4), elbow], R([[0.034], [0.031], [0.026]], slim), o.top, n));
    else {
      parts.push(loft([sh, go(sh, u, upper * 0.4), go(sh, u, upper * 0.72)], R([[0.034], [0.034], [0.034]], slim), o.top, n));
      parts.push(loft([go(sh, u, upper * 0.6), elbow], R([[0.026], [0.022]], slim), o.skin, n));
    }
    const forearm = loft([elbow, go(elbow, f, fore * 0.35), wrist], R(long ? [[0.026], [0.026], [0.021]] : [[0.022], [0.023], [0.015]], slim), long ? o.top : o.skin, n);
    const hand = loft([go(wrist, f, -H * 0.006), go(wrist, f, H * 0.03), go(wrist, f, H * 0.062), go(wrist, f, H * 0.088)], R([[0.012, 0.013], [0.012, 0.022], [0.01, 0.021], [0.006, 0.013]]), o.skin, far ? 4 : 6);
    parts.push(forearm, hand);
    if (o.clap) clapParts.push({ geo: forearm, elbow, wrist, side }, { geo: hand, elbow, wrist, side, whole: true });
    if (!far && !o.clap) parts.push(loft([go(wrist, f, H * 0.012), [wrist[0] + f.x * H * 0.04 - side * H * 0.004, wrist[1] + f.y * H * 0.04 + H * 0.016, wrist[2] + f.z * H * 0.04 + H * 0.02]], R([[0.007], [0.006]]), o.skin, 4));
    hands.push(wrist);
  });
  o.extras?.(parts, { H, head, headR, neck, pelvisY, hands, shoulderW });
  if (o.clap) addClap(parts, clapParts, limbR);
  return merge(parts);
}

/** A standing adult in a full-length dress: the cone hides the thighs and shins, so they are not built. */
function longSkirtHidesLegs(o, p) { return o.skirt && !p.sit && !o.child && (o.skirtHem ?? o.h * 0.05) <= o.h * 0.06 && !p.lean && !p.legL; }

/**
 * Last step for one place: positions rounded to the millimetre (they compress far better in the model file and the
 * error is invisible), then shared vertices merged so the geometry is stored indexed.
 */
function finish(geo) {
  const a = geo.attributes.position.array;
  for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * 1000) / 1000;
  return mergeVertices(geo);
}

/** Places a figure geometry: seat/foot point [x, y, z] and heading (yaw 0 = facing +Z). */
/**
 * Clapping (Plan 4, H6): every part of the figure gets a `sway` vertex attribute; on the forearms and hands xyz is how
 * far that vertex moves towards the middle of the body at full stroke (nothing at the elbow, all of it at the hand, so
 * the forearm turns about the elbow), w is this figure's phase. src/hero/motion.js moves them in the vertex shader,
 * by up to that much either way: in until the hands meet, out to twice the gap.
 */
let clapRand = mulberry32(5150); // its own stream, so the clappers do not change anyone's colours
function addClap(parts, clapParts, limbR) {
  const phase = clapRand() * Math.PI * 2, byGeo = new Map(clapParts.map((c) => [c.geo, c]));
  for (const g of parts) {
    const p = g.attributes.position, n = p.count, s = new Float32Array(n * 4), c = byGeo.get(g);
    for (let i = 0; i < n; i++) s[i * 4 + 3] = phase;
    if (c) {
      const [ex, ey, ez] = c.elbow, ax = c.wrist[0] - ex, ay = c.wrist[1] - ey, az = c.wrist[2] - ez, len2 = ax * ax + ay * ay + az * az;
      const reach = Math.max(0.04, Math.abs(c.wrist[0]) - limbR * 1.1); // half the gap between the hands at rest (they meet in the middle), at least 4 cm
      for (let i = 0; i < n; i++) {
        const t = c.whole ? 1 : Math.min(1, Math.max(0, ((p.getX(i) - ex) * ax + (p.getY(i) - ey) * ay + (p.getZ(i) - ez) * az) / len2));
        s[i * 4] = -c.side * reach * t;
      }
    }
    g.setAttribute('sway', new THREE.BufferAttribute(s, 4));
  }
}

let figures = 0; // figures placed by the current buildPeople() call, for the build stats
function put(list, geo, [x, y, z], yaw = 0) {
  figures++;
  const s = geo.attributes.sway; // clap directions turn with the figure (rotateY only turns positions and normals)
  if (s && yaw) {
    const c = Math.cos(yaw), n = Math.sin(yaw);
    for (let i = 0; i < s.count; i++) { const sx = s.getX(i), sz = s.getZ(i); s.setXYZ(i, sx * c + sz * n, s.getY(i), -sx * n + sz * c); }
  }
  list.push(geo.rotateY(yaw).translate(x, y, z));
}

// ---------- who they are ----------
function kid(rand, pose, o = {}) {
  const girl = o.girl ?? rand() < 0.5;
  return figure({
    h: o.h ?? 1.02 + rand() * 0.32, child: true, pose, skin: pick(rand, SKIN), hair: pick(rand, HAIR), longHair: girl,
    top: o.top ?? pick(rand, KID_TOPS), bottom: pick(rand, KID_BOTTOMS), shorts: !girl && rand() < 0.6,
    skirt: girl && rand() < 0.5 ? 0.2 : 0, skirtHem: 0.38, skirtColor: pick(rand, KID_TOPS), shoes: pick(rand, [0xf2f2f2, 0x2a2622, 0xd23c3c, 0x2c64b8]), ...o,
  });
}
function man(rand, pose, o = {}) {
  return figure({ h: 1.68 + rand() * 0.14, pose, skin: pick(rand, SKIN), hair: pick(rand, HAIR), top: pick(rand, SHIRTS), bottom: pick(rand, TROUSERS), sleeves: rand() < 0.6 ? 'long' : 'short', ...o });
}
function woman(rand, pose, o = {}) {
  const h = 1.54 + rand() * 0.12, dress = pick(rand, DRESSES);
  return figure({
    h, pose, female: true, skin: pick(rand, SKIN), hair: pick(rand, HAIR), longHair: true, bun: rand() < 0.35, top: dress, bottom: dress, skirt: h * 0.2, skirtColor: dress,
    sleeves: 'long', scarf: rand() < 0.55 ? pick(rand, SCARVES) : null, shoes: 0x5a3b2a, ...o,
  });
}
const adult = (rand, pose, o) => (rand() < 0.5 ? man(rand, pose, o) : woman(rand, pose, o));

/** Seats a figure on a bench { x, y, z, yaw } (furniture.js: seat 0.48 m up, front faces +Z of the bench), off metres along it. */
function sitOnBench(list, geo, b, off) {
  put(list, geo, [b.x + Math.cos(b.yaw) * off - Math.sin(b.yaw) * 0.03, b.y + 0.49, b.z - Math.sin(b.yaw) * off - Math.cos(b.yaw) * 0.03], b.yaw);
}
/** The play area's benches when the model's own list is not given: furniture.js puts five round the edge, facing the middle. */
function defaultPlayBenches() {
  const R = FEATURES.playground.radius + 1.9;
  return [75, 130, 185, 240, 290].map((a) => { const t = (a * Math.PI) / 180, x = Math.cos(t) * R, z = Math.sin(t) * R; return { x, y: 0, z, yaw: Math.atan2(-x, -z) }; });
}

// ---------- play area ----------
/**
 * The play area's people: { still, swings: [one geometry per swing], riders }. The children on the swings and the
 * roundabout are their own geometries, with their origin at that equipment's pivot (src/model/play.js), so they move
 * with it.
 */
function playPeople(rand, benches) {
  const list = [], swingKids = PLAY.swings.seats.map(() => []), riders = [], G = PLAY.G; // G: top of the play surface
  // slide and tower
  const tx = -1.9, tz = -2.3;
  put(list, kid(rand, 'slide', { h: 1.12 }), [tx, G + 0.83, tz + 0.8 + 1.5], 0);
  put(list, kid(rand, 'wave', { h: 1.15 }), [tx + 0.1, G + 1.55, tz + 0.15], 0.5);
  put(list, kid(rand, 'reachUp', { h: 1.05 }), [tx, G, tz - 1.75], 0);              // waiting at the ladder
  put(list, kid(rand, 'cheer', { h: 1.2 }), [tx - 1.0, G, tz + 0.8 + 3.3], Math.PI / 2); // beside the foot of the slide, clear of the roundabout
  // swings: two children, one pushed by a parent
  const { x0: sx0, z0: sz0 } = PLAY.swings;
  PLAY.swings.seats.forEach((c, i) => put(swingKids[i], kid(rand, 'swing', { h: 1.1 + rand() * 0.15 }), [sx0 + c, G + 0.56, sz0 + 0.14], 0));
  put(list, woman(rand, 'push'), [sx0 - 1.12, G, sz0 - 1.3], 0.22); // behind the seat and half a step aside, out of its path
  // see-saw
  const wx = 2.9, wz = -3.7, wr = -Math.PI / 4;
  for (const s of [-1, 1]) {
    put(list, kid(rand, 'seesaw', { h: 1.08 }), [wx + Math.cos(wr) * s * 1.48, G + 0.6 + s * 0.24, wz - Math.sin(wr) * s * 1.48], Math.atan2(-s * Math.cos(wr), s * Math.sin(wr)));
  }
  // roundabout: two riding, one running round with it
  const { x: rx, z: rz } = PLAY.roundabout;
  // on the deck's edge (radius 1.15), facing out, so their legs hang over it instead of through it
  for (const a of [0.9, 3.9]) put(riders, kid(rand, 'sitWave', { h: 1.1 }), [rx + Math.cos(a) * 0.95, G + 0.35, rz + Math.sin(a) * 0.95], Math.atan2(Math.cos(a), Math.sin(a)));
  put(list, kid(rand, 'run', { h: 1.25 }), [rx + Math.cos(2.4) * 1.75, G, rz + Math.sin(2.4) * 1.75], Math.atan2(-Math.sin(2.4), Math.cos(2.4)));
  // spring riders
  put(list, kid(rand, 'ride', { h: 0.98 }), [5.25, G + 0.84, 0.75], 0.5);
  put(list, kid(rand, 'ride', { h: 1.0 }), [-4.6, G + 0.84, 1.5], 0.5);
  put(list, man(rand, 'holdDown'), [-5.25, G, 1.9], 0.5 + Math.PI / 2);               // dad beside the small one
  // tag across the open middle, and a ball game
  put(list, kid(rand, 'run', { h: 1.3 }), [-0.45, G, -0.62], 2.2);
  put(list, kid(rand, 'run', { h: 1.22 }), [1.0, G, -0.95], 2.3);
  put(list, kid(rand, 'cheer', { h: 1.18 }), [0.2, G, -4.35], 0.9);
  put(list, kid(rand, 'walk', { h: 1.1 }), [1.2, G, -5.3], -1.6);
  list.push(ball([1.28, G + 0.13, 3.8], 0.13, 0xe8462f, [1, 1, 1], 8, 5));
  // toddler holding a parent's hand, and a parent taking a photo
  // in front of the swings, beyond their reach, and 5 m from the middle: the moving cars cut across the play area's
  // east edge (their route, not the road, is off there; see Plan 4, H5)
  put(list, woman(rand, 'holdDown'), [2.3, G, 4.75], -2.3);
  put(list, kid(rand, 'reachUp', { h: 0.86 }), [1.95, G, 4.4], -2.3);
  put(list, man(rand, 'photo'), [0.2, G, 5.35], Math.PI * 0.92);
  // parents on the benches round the edge: only on benches the model really has (local frame; see buildPeople)
  const seats = [[[-0.4, woman], [0.35, man]], [[0.3, woman]], [[-0.3, man]], [[0.2, woman]], []];
  benches.forEach((b, i) => {
    for (const [off, who] of seats[i % seats.length]) sitOnBench(list, who(rand, pick(rand, ['sit', 'sitLap', 'sitWave'])), b, off);
  });
  return { still: finish(merge(list)), swings: swingKids.map((l) => merge(l)), riders: merge(riders) };
}

// ---------- wedding in the amphitheatre ----------
function weddingPeople(rand) {
  const f = FEATURES.amphitheatre, list = [], S = 0.25; // stage top (structures.js)
  const IVORY = 0xf6f0e2, GOLD = 0xd8b45a;
  // The couple, centre stage in front of the timber backdrop, facing the seats (local -Z)
  const bride = figure({
    h: 1.6, pose: 'bouquet', skin: SKIN[2], hair: HAIR[0], top: IVORY, bottom: IVORY, sleeves: 'long', skirt: 0.52, skirtHem: 0.0, skirtColor: IVORY, scarf: 0xfbf7ee,
    extras(parts, j) {
      // veil down the back, train on the floor, gold trim at the hem and a bouquet in the hands
      parts.push(part(new THREE.CylinderGeometry(j.headR * 0.9, 0.42, 1.25, 10, 1, true).scale(1, 1, 0.5).translate(0, j.head[1] - 0.58, j.head[2] - 0.2), 0xfdfaf2));
      parts.push(part(new THREE.CylinderGeometry(0.3, 0.75, 0.05, 12, 1, true).scale(1, 1, 1.5).translate(0, 0.03, -0.75), IVORY));
      parts.push(part(new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI / 2).scale(1, 1, 1.5).translate(0, 0.055, -0.75), IVORY));
      parts.push(part(new THREE.TorusGeometry(0.52, 0.02, 3, 16).rotateX(Math.PI / 2).translate(0, 0.04, 0.03), GOLD));
      const b = [(j.hands[0][0] + j.hands[1][0]) / 2, j.hands[0][1] + 0.04, j.hands[0][2] + 0.05];
      for (const [dx, dy, dz, c] of [[0, 0.03, 0, 0xd9304a], [0.06, 0, 0.02, 0xf4e9e2], [-0.06, 0, 0.02, 0xf07a9a], [0, -0.03, 0.05, 0xf4e9e2], [0.02, 0.06, 0.04, 0xf07a9a]]) parts.push(gem([b[0] + dx, b[1] + dy, b[2] + dz], 0.06, c));
      parts.push(gem([b[0], b[1] - 0.06, b[2]], 0.075, 0x3d7a44));
    },
  });
  put(list, bride, [-0.42, S, -1.9], Math.PI);
  const groom = figure({
    h: 1.76, pose: 'holdL', skin: SKIN[1], hair: HAIR[0], top: 0x1c2740, bottom: 0x1c2740, sleeves: 'long', shoes: 0x14110f,
    extras(parts, j) { // shirt front, tie and a buttonhole flower
      parts.push(part(new THREE.BoxGeometry(0.1, 0.3, 0.03).translate(0, j.neck[1] - 0.16, 0.112), 0xf7f5ef));
      parts.push(part(new THREE.BoxGeometry(0.035, 0.26, 0.035).translate(0, j.neck[1] - 0.16, 0.122), 0x8c1c2c));
      parts.push(gem([-0.1, j.neck[1] - 0.13, 0.112], 0.035, 0xf4e9e2));
    },
  });
  put(list, groom, [0.42, S, -1.9], Math.PI);

  // flower arch on the backdrop behind the couple, petals on the aisle
  const flowers = [0xf4e9e2, 0xf07a9a, 0xd9304a, 0xf6c7d2, 0x4f8f56];
  for (let i = 0; i <= 38; i++) { // 20-triangle blooms, two at each step round the arch
    const t = i / 38, a = Math.PI * t, x = Math.cos(a) * 1.75, y = S + 0.2 + Math.sin(a) * 3.0;
    for (let k = 0; k < 2; k++) list.push(part(new THREE.IcosahedronGeometry(0.12 + rand() * 0.06, 0).translate(x + (rand() - 0.5) * 0.24, y + (rand() - 0.5) * 0.24, -0.42 + (rand() - 0.5) * 0.16), pick(rand, flowers)));
  }
  for (let i = 0; i < 70; i++) list.push(part(new THREE.CircleGeometry(0.045, 5).rotateX(-Math.PI / 2).translate((rand() - 0.5) * 1.3, S + 0.012, -2.4 - rand() * 1.6), pick(rand, flowers)));

  // family beside the couple, flower girls in front, a photographer
  put(list, woman(rand, 'stand', { scarf: 0xe6cf9a }), [-1.75, S, -1.6], Math.PI - 0.35);
  put(list, man(rand, 'stand', { top: 0x3a3f4a, bottom: 0x3a3f4a, sleeves: 'long' }), [-2.5, S, -1.35], Math.PI - 0.45);
  put(list, man(rand, 'stand', { top: 0x6d7f8f, bottom: 0x6d7f8f, sleeves: 'long' }), [1.75, S, -1.6], Math.PI + 0.35);
  put(list, woman(rand, 'wave'), [2.5, S, -1.35], Math.PI + 0.45);
  put(list, kid(rand, 'bouquet', { h: 1.05, girl: true, top: 0xf6c7d2, skirt: 0.24, skirtColor: 0xf6c7d2 }), [-1.1, S, -2.7], Math.PI - 0.2);
  put(list, kid(rand, 'cheer', { h: 1.12, girl: false, top: 0xf1ede4 }), [1.55, S, -2.5], Math.PI + 0.25);
  put(list, man(rand, 'photo', { top: 0x23262d, bottom: 0x23262d }), [0.9, S, -3.75], 0.25);

  // guests on the tiers: seated facing the stage, between the aisles; a few standing on the top walkway
  const aisles = [45, 90, 135];
  for (let i = 0; i < f.tiers; i++) {
    // the lowest tier sits further back, so knees and feet stay clear of the raised stage edge
    const r = f.r0 + i * f.tierDepth + (i ? 0.42 : 0.7), y = (i + 1) * f.tierRise, stepDeg = (0.64 / r) * (180 / Math.PI);
    for (let d = f.arc[0] + 5; d < f.arc[1] - 4; d += stepDeg) {
      if (aisles.some((a) => Math.abs(d - a) < (0.85 / r) * (180 / Math.PI))) continue;
      if (rand() > (i < 3 ? 0.86 : 0.62)) continue;
      const t = ((d + (rand() - 0.5) * 1.2) * Math.PI) / 180, x = r * Math.cos(t), z = -r * Math.sin(t);
      const turned = rand() < 0.14 ? (rand() < 0.5 ? -0.6 : 0.6) : 0;        // a few are talking to a neighbour
      const yaw = Math.atan2(-x, -z - 0.57) + (rand() - 0.5) * 0.25 + turned; // towards the couple
      const q = rand(), pose = q < 0.24 ? 'sitClap' : q < 0.32 ? 'sitWave' : q < 0.52 ? 'sitLap' : q < 0.6 ? 'sitPhoto' : 'sit';
      const far = i > 0, clap = pose === 'sitClap'; // far: the lowest tier is seen up close beside the couple; the others in the crowd
      const g = rand() < 0.14 ? kid(rand, pose, { h: 1.05 + rand() * 0.25, far, clap }) : adult(rand, pose, { far, clap });
      put(list, g, [x, y, z], yaw);
    }
  }
  const rw = f.r0 + f.tiers * f.tierDepth + f.walkway * 0.45, yw = f.tiers * f.tierRise;
  for (const d of [11, 38, 53, 127, 139]) {
    const t = (d * Math.PI) / 180, x = rw * Math.cos(t), z = -rw * Math.sin(t);
    put(list, adult(rand, rand() < 0.4 ? 'wave' : rand() < 0.5 ? 'photo' : 'stand'), [x, yw, z], Math.atan2(-x, -z));
  }
  // and seated on the walkway's four benches (furniture.js: at 24, 68, 112 and 152 degrees, facing the stage)
  const rb = f.r0 + f.tiers * f.tierDepth + f.walkway / 2;
  [24, 68, 112, 152].forEach((d, i) => {
    const t = (d * Math.PI) / 180, x = rb * Math.cos(t), z = -rb * Math.sin(t), b = { x, y: yw, z, yaw: Math.atan2(-x, -z) };
    for (const off of i % 2 ? [-0.38, 0.38] : [0.3]) {
      const pose = pick(rand, ['sit', 'sitLap', 'sitClap']);
      sitOnBench(list, adult(rand, pose, { far: true, clap: pose === 'sitClap' }), b, off);
    }
  });
  // everything in one mesh needs the same attributes: no clapping for the rest
  for (const g of list) if (!g.attributes.sway) g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
  return finish(merge(list));
}

/**
 * Group "People": one mesh per place, in the same local frames as the structures they stand on.
 * benches: the model's benches as world { x, y, z, yaw } (y = the ground under the bench). Those round the play area
 * get parents sitting on them; without the list, the five that furniture.js places there are assumed.
 * Returns { group, counts: { people, peopleTris } }.
 */
export function buildPeople({ benches = null } = {}) {
  figures = 0;
  clapRand = mulberry32(5150); styleRand = mulberry32(8086);
  const group = new THREE.Group(); group.name = 'People';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }); mat.name = 'People';
  const padY = (id) => toY(PADS.find((p) => p.id === id).elev);
  // hotspotZone: the hotspot these people belong to, so clicking one opens it (src/hero/hotspots.js)
  const zone = (group) => HOTSPOTS.find((h) => h.group === group).id;
  const add = (name, geo, pos, y, rot, extra) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.userData = { castShadow: true, receiveShadow: true, ...extra };
    m.position.set(pos[0], y, pos[1]); m.rotation.y = rot;
    group.add(m);
    return m;
  };
  const pg = FEATURES.playground, py = padY('playground');
  const near = benches
    ? benches.map((b) => ({ x: b.x - pg.pos[0], y: b.y - py, z: b.z - pg.pos[1], yaw: b.yaw })).filter((b) => Math.hypot(b.x, b.z) < pg.radius + 3.5)
      .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x))
    : defaultPlayBenches();
  const play = playPeople(mulberry32(4117), near), playZone = zone('RecreationZone');
  add('People_PlayArea', play.still, pg.pos, py, 0, { hotspotZone: playZone });
  // the children on the swings and the roundabout: origin at the equipment's pivot, the same motion, and no shadow
  // (the shadow map is drawn once, so theirs would stay behind)
  const { x0, z0, beam } = PLAY.swings, { x: rx, z: rz } = PLAY.roundabout;
  PLAY.swings.seats.forEach((c, i) => add(`People_Swing_${i}`, finish(play.swings[i].translate(-(x0 + c), -(PLAY.G + beam), -z0)),
    [pg.pos[0] + x0 + c, pg.pos[1] + z0], py + PLAY.G + beam, 0, { hotspotZone: playZone, motion: PLAY.motion.swings[i], castShadow: false }));
  add('People_Roundabout', finish(play.riders.translate(-rx, -PLAY.G, -rz)), [pg.pos[0] + rx, pg.pos[1] + rz], py + PLAY.G, 0,
    { hotspotZone: playZone, motion: PLAY.motion.roundabout, castShadow: false });
  add('People_Wedding', weddingPeople(mulberry32(9203)), FEATURES.amphitheatre.pos, padY('amphitheatre'), FEATURES.amphitheatre.rot, { hotspotZone: zone('Amphitheater') });
  let tris = 0;
  group.traverse((o) => { if (o.isMesh) tris += o.geometry.index.count / 3; });
  return { group, counts: { people: figures, peopleTris: Math.round(tris) } };
}
