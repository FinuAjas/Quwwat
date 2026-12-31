import * as THREE from 'three';
import { SITE_BOUNDARY } from './layout.js';
import { blockedBy, mergeScatter } from './legacy.js';
import { mergeVertices, mulberry32, fbm, signedDistToPolygon, pointInPolygon, smoothstep, clamp, lerp, takeOut } from './geom.js';
import { M } from './materials.js';
import { onRoad } from './terrain.js';
import { rockiness } from './rocks.js';

/*
 * Vegetation for the procedural site model.
 *
 *  - Trees are a solid inner canopy (keeps the mass and blocks light) dressed with "leaf cards":
 *    small alpha-clipped quads carrying a drawn leaf cluster, so silhouettes are ragged and leafy.
 *    Palms use the same idea with drooping frond strips. One 512 px texture serves every plant.
 *  - Three levels of detail by distance from the site (the camera always orbits the site, so the
 *    level is chosen when a plant is placed, not per frame):
 *      hero  — in and around the plot: full card count, branches
 *      _mid  — the forest out to 240 m: same shapes, ~1/5 of the triangles
 *      far   — beyond that: one plain blob per tree
 *  - Forest placement follows noise fields: clumps and clearings, stands of old and young trees,
 *    denser growth and palm groves in the valleys, bare patches on steep / rocky ground.
 *  - Inside the plot: avenue trees, clipped hedges along kerbs and paths, flower beds, shrubs.
 * Every plant is an instance; all geometry is ≈ 1 unit tall and scaled per instance.
 */

const HERO_RADIUS = 118, MID_RADIUS = 240; // metres from the site centre (15, 0)

// ---------- leaf texture: 2 × 2 cells (leaf clump A, leaf clump B / palm frond, solid) ----------
const CELL = {
  clumpA: [0.01, 0.51, 0.49, 0.99], clumpB: [0.51, 0.51, 0.99, 0.99], // [u0, v0, u1, v1]
  frond: [0.01, 0.01, 0.49, 0.49],
};
const SOLID_UV = [0.75, 0.25]; // centre of the opaque cell: trunks and inner canopies sample here

function leafAtlas() {
  const S = 512, H = S / 2, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d'), rnd = mulberry32(5);
  const grey = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  const leaf = (x, y, len, wid, ang, shade, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = grey(shade);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.4, -wid, len, 0); g.quadraticCurveTo(len * 0.4, wid, 0, 0); g.fill();
    if (rib) { // the half turned from the light, and a pale midrib
      g.fillStyle = grey(shade * 0.82);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.4, wid, len, 0); g.lineTo(0, 0); g.fill();
    }
    g.restore();
  };
  // Two sprays of many small leaves, painted from the shaded inside of the spray out to the bright tips.
  // Leaves stay below 245 grey: pure white marks the solid cell (see foliage.js).
  for (const cell of [0, 1]) {
    const cx = cell * H + H / 2, cy = H / 2, N = 120, twigs = 7 + cell * 2;
    for (let i = 0; i < N; i++) {
      const t = i / N, tw = Math.floor(rnd() * twigs), a = (tw / twigs) * Math.PI * 2 + cell * 0.4 + (rnd() - 0.5) * 0.5;
      const r = (0.1 + 0.62 * Math.sqrt(rnd())) * H * 0.5;
      leaf(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 24 + rnd() * 16, 7 + rnd() * 5, a + (rnd() - 0.5) * 2.2, 105 + 105 * t + rnd() * 32);
    }
  }
  for (let i = 0; i <= 52; i++) { // palm frond: narrow leaflets either side of a midrib
    const t = i / 52, x = 10 + t * 232, len = 104 * Math.sin(Math.PI * (0.1 + 0.9 * t)) ** 0.7;
    for (const side of [-1, 1]) leaf(x, H + H / 2, len, 4.6, side * (1.1 - 0.35 * t + (rnd() - 0.5) * 0.14), 150 + rnd() * 90, false);
  }
  g.fillStyle = '#d8d8d8'; g.fillRect(8, H + H / 2 - 2, 236, 4);
  g.fillStyle = '#ffffff'; g.fillRect(H, H, H, H); // solid cell
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.name = 'Foliage_Leaves';
  return tex;
}

// ---------- small triangle-soup builder (position / normal / colour / uv) ----------
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  vert(p, n, c, u) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); this.u.push(u[0], u[1]); }
  /** Quad a-b-c-d (counter-clockwise) with one shading normal and colour; uv rect [u0, v0, u1, v1]. */
  quad(a, b, c, d, n, col, uv) {
    const [u0, v0, u1, v1] = uv;
    this.vert(a, n, col, [u0, v0]); this.vert(b, n, col, [u1, v0]); this.vert(c, n, col, [u1, v1]);
    this.vert(a, n, col, [u0, v0]); this.vert(c, n, col, [u1, v1]); this.vert(d, n, col, [u0, v1]);
  }
  /** Add an existing geometry as solid (untextured) surface; colour(y01, index) gives each vertex its colour. */
  solid(geo, colour) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), nn = new THREE.Vector3();
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < P.count; i++) { min = Math.min(min, P.getY(i)); max = Math.max(max, P.getY(i)); }
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); nn.fromBufferAttribute(N, i);
      this.vert(v, nn, colour((v.y - min) / (max - min || 1), i), SOLID_UV);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}

const BARK = new THREE.Color(0.15, 0.115, 0.085), PALM_BARK = new THREE.Color(0.27, 0.235, 0.19);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

/** Noisy ellipsoid (smooth-shaded): the solid heart of a canopy. lobe = { r, sx, sy, sz, x, y, z }. */
function lobeGeometry(l, detail, seed) {
  let g = new THREE.IcosahedronGeometry(l.r, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + fbm(x * 6 + seed, z * 6 + y * 4 - seed, 2) * 0.26;
    p.setXYZ(i, x * k * l.sx + l.x, y * k * l.sy + l.y, z * k * l.sz + l.z);
  }
  g.computeVertexNormals();
  return g;
}
function limb(soup, from, to, r0, r1, sides, bark = BARK) {
  const dir = tmpA.copy(to).sub(from), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(from.x, from.y, from.z);
  soup.solid(g, (t) => bark.clone().multiplyScalar(0.8 + 0.3 * t));
}

/**
 * Scatter leaf cards over a lobe. Cards face roughly outward with a random tilt and roll; they are
 * shaded with the canopy's outward normal (not their own), so the crown lights as one soft volume.
 */
function leafCards(soup, l, count, size, base, rnd, centre, accents = null) {
  const col = new THREE.Color(), dir = new THREE.Vector3(), pos = new THREE.Vector3(), nrm = new THREE.Vector3();
  const face = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    dir.set(rnd() * 2 - 1, rnd() * 1.5 - 0.4, rnd() * 2 - 1).normalize();
    const out = 0.9 + rnd() * 0.22;
    pos.set(l.x + dir.x * l.r * l.sx * out, l.y + dir.y * l.r * l.sy * out, l.z + dir.z * l.r * l.sz * out);
    nrm.copy(pos).sub(centre).normalize();
    face.set(dir.x + (rnd() - 0.5) * 0.9, dir.y + (rnd() - 0.5) * 0.9 + 0.25, dir.z + (rnd() - 0.5) * 0.9).normalize();
    right.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(face).normalize();
    up.crossVectors(face, right);
    const s = size * (0.75 + rnd() * 0.55) * 0.5;
    const lit = 0.85 + 1.0 * clamp((pos.y - (l.y - l.r * l.sy)) / (2 * l.r * l.sy), 0, 1) + (rnd() - 0.5) * 0.36;
    if (accents && rnd() < accents.share) col.set(accents.colors[Math.floor(rnd() * accents.colors.length)]).multiplyScalar(0.9 + rnd() * 0.3);
    else col.set(base).multiplyScalar(lit).offsetHSL((rnd() - 0.5) * 0.045, (rnd() - 0.5) * 0.1, 0);
    nrm.multiplyScalar(0.8).addScaledVector(face, 0.2).normalize();
    soup.quad(
      tmpA.copy(pos).addScaledVector(right, -s).addScaledVector(up, -s).clone(), tmpA.copy(pos).addScaledVector(right, s).addScaledVector(up, -s).clone(),
      tmpA.copy(pos).addScaledVector(right, s).addScaledVector(up, s).clone(), tmpA.copy(pos).addScaledVector(right, -s).addScaledVector(up, s).clone(),
      nrm.clone(), col.clone(), rnd() < 0.5 ? CELL.clumpA : CELL.clumpB,
    );
  }
}

/**
 * Broadleaf tree. `lod` 0 = hero, 1 = mid. shape = { color, trunk, lobes: [...], cards, cardSize }
 * The crown is the species' few big lobes plus smaller boughs grown out of them, so its outline is uneven like a
 * real tree's. The solid heart is small and dark: it only shows as shade between the leaves.
 */
function broadleaf(shape, seed, lod) {
  const soup = new Soup(), rnd = mulberry32(seed), [main, ...sides] = shape.lobes;
  const centre = new THREE.Vector3(0, main.y - main.r * main.sy * 0.2, 0);
  const inner = new THREE.Color(shape.color);
  const core = (l, detail, s) => soup.solid(lobeGeometry({ ...l, r: l.r * 0.8 }, detail, s), (t) => inner.clone().multiplyScalar(0.22 + 0.4 * t));
  const top = new THREE.Vector3(0, shape.trunk, 0);
  const boughs = [];
  if (sides.length) for (let i = 0; i < 6; i++) { // none on the narrow columnar trees
    const host = shape.lobes[i % shape.lobes.length], a = i * 2.4 + rnd() * 0.9, el = -0.1 + rnd() * 1.1, r = host.r * (0.42 + rnd() * 0.2);
    boughs.push({ r, sx: 1, sy: Math.max(0.55, host.sy), sz: 1, x: host.x + Math.cos(a) * Math.cos(el) * host.r * host.sx * 0.86, y: host.y + Math.sin(el) * host.r * host.sy * 0.86, z: host.z + Math.sin(a) * Math.cos(el) * host.r * host.sz * 0.86 });
  }
  const all = [...shape.lobes, ...boughs], area = all.reduce((a, l) => a + l.r * l.r, 0);
  const dress = (count, size) => { for (const l of all) leafCards(soup, l, Math.max(2, Math.round((count * l.r * l.r) / area)), size, shape.color, rnd, centre, shape.accents); };
  limb(soup, new THREE.Vector3(0, -0.03, 0), top, 0.034, 0.02, lod ? 4 : 7);
  if (lod) { // mid: a coarse heart and larger cards — only the outline has to read
    core(main, 0, seed);
    dress(shape.cards * 0.28, shape.cardSize * 1.8);
  } else {
    core(main, 1, seed);
    sides.forEach((l, i) => {
      core(l, 0, seed + 3 + i);
      limb(soup, top.clone().setY(shape.trunk * 0.8), new THREE.Vector3(l.x * 0.8, l.y - l.r * l.sy * 0.5, l.z * 0.8), 0.022, 0.01, 4);
    });
    dress(shape.cards * 1.6, shape.cardSize * 1.05);
  }
  return soup.build();
}
const lobe = (r, sx, sy, sz, x, y, z) => ({ r, sx, sy, sz, x, y, z });
const SHAPES = {
  // dense, round, dark — mango / jackfruit
  oakA: { color: 0x3d5c2a, trunk: 0.4, cards: 78, cardSize: 0.2, lobes: [lobe(0.31, 1, 0.8, 1, 0, 0.66, 0), lobe(0.2, 1, 0.8, 1, 0.19, 0.55, 0.08), lobe(0.2, 1, 0.8, 1, -0.13, 0.6, -0.16), lobe(0.17, 1, 0.8, 1, -0.06, 0.52, 0.2)] },
  // taller oval crown, deep green — teak / mahogany
  oakB: { color: 0x2f4c25, trunk: 0.46, cards: 72, cardSize: 0.19, lobes: [lobe(0.25, 0.9, 1.25, 0.9, 0, 0.68, 0), lobe(0.17, 1, 0.9, 1, 0.13, 0.52, -0.06), lobe(0.16, 1, 0.9, 1, -0.12, 0.56, 0.09)] },
  // lighter, more open — young growth
  oakC: { color: 0x566f35, trunk: 0.42, cards: 62, cardSize: 0.21, lobes: [lobe(0.28, 1, 0.82, 1, 0, 0.67, 0), lobe(0.19, 1, 0.8, 1, 0.17, 0.57, -0.1), lobe(0.18, 1, 0.8, 1, -0.16, 0.58, 0.1)] },
  // wide umbrella — rain tree
  rain: { color: 0x45632d, trunk: 0.52, cards: 84, cardSize: 0.2, lobes: [lobe(0.34, 1.15, 0.46, 1.15, 0, 0.76, 0), lobe(0.24, 1.1, 0.45, 1.1, 0.3, 0.7, 0.08), lobe(0.24, 1.1, 0.45, 1.1, -0.26, 0.71, -0.16), lobe(0.22, 1.1, 0.45, 1.1, -0.06, 0.69, 0.31)] },
  // narrow column — Ashoka / mast tree
  cypress: { color: 0x2a4428, trunk: 0.14, cards: 64, cardSize: 0.13, lobes: [lobe(0.47, 0.3, 1, 0.3, 0, 0.55, 0)] },
};

/** Coconut / areca palm: leaning ringed trunk, crown of drooping frond strips. */
function palm(seed, lod, { height = 0.84, radius = 0.02, fronds = 13, length = 0.42, width = 0.15, color = 0x4a6a30, lean = 0.07, stems = 1, shaft = false }) {
  const soup = new Soup(), rnd = mulberry32(seed), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (let s = 0; s < stems; s++) {
    const h = height * (1 - s * 0.16), a0 = rnd() * 6.28, ox = s ? Math.cos(a0 + s * 2.2) * 0.07 : 0, oz = s ? Math.sin(a0 + s * 2.2) * 0.07 : 0;
    const segs = lod ? 1 : 3, pts = [];
    for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push(new THREE.Vector3(ox + Math.cos(a0) * lean * t * t, h * t, oz + Math.sin(a0) * lean * t * t)); }
    for (let i = 0; i < segs; i++) limb(soup, pts[i], pts[i + 1], radius * (1.25 - 0.3 * (i / segs)), radius * (1.25 - 0.3 * ((i + 1) / segs)), lod ? 4 : 6, PALM_BARK);
    const crown = pts[segs];
    if (shaft && !lod) limb(soup, crown.clone().setY(crown.y - 0.07), crown, radius * 1.3, radius * 0.9, 6, new THREE.Color(0x6f9a44));
    const n = lod ? Math.ceil(fronds * 0.6) : fronds, steps = lod ? 2 : 4;
    for (let f = 0; f < n; f++) {
      const az = (f / n) * Math.PI * 2 + rnd() * 0.5;
      let el = 1.15 - (f % 3) * 0.42 + (rnd() - 0.5) * 0.2;              // three tiers: upright, spreading, hanging
      const L = length * (0.85 + rnd() * 0.3), droop = 0.9 + rnd() * 0.5, w = width * 0.5;
      const side = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
      col.set(color).multiplyScalar(0.8 + rnd() * 0.35 - (f % 3) * 0.07);
      let p0 = crown.clone();
      for (let k = 0; k < steps; k++) {
        const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
        const p1 = p0.clone().addScaledVector(dir, L / steps);
        const nrm = new THREE.Vector3().crossVectors(side, dir).normalize().lerp(up, 0.5).normalize();
        const [u0, v0, u1, v1] = CELL.frond, ua = lerp(u0, u1, k / steps), ub = lerp(u0, u1, (k + 1) / steps);
        soup.quad(p0.clone().addScaledVector(side, -w), p1.clone().addScaledVector(side, -w), p1.clone().addScaledVector(side, w), p0.clone().addScaledVector(side, w), nrm, col.clone(), [ua, v0, ub, v1]);
        p0 = p1; el -= droop / steps;
      }
    }
    if (!lod && !shaft) { // coconuts
      for (let i = 0; i < 4; i++) {
        const a = rnd() * 6.28;
        soup.solid(new THREE.IcosahedronGeometry(0.022, 0).translate(crown.x + Math.cos(a) * 0.03, crown.y - 0.03, crown.z + Math.sin(a) * 0.03), () => new THREE.Color(0x5a5a2c));
      }
    }
  }
  return soup.build();
}

/** Low plants: a small solid mound with cards; `accents` adds blossom-coloured cards. */
function bush(seed, { color, r = 0.5, sy = 0.65, cards = 46, cardSize = 0.24, accents = null }) {
  const soup = new Soup(), rnd = mulberry32(seed), l = lobe(r, 1, sy, 1, 0, r * sy * 0.9, 0), inner = new THREE.Color(color);
  soup.solid(lobeGeometry({ ...l, r: r * 0.88 }, 1, seed), (t) => inner.clone().multiplyScalar(0.3 + 0.45 * t));
  leafCards(soup, l, cards, cardSize, color, rnd, new THREE.Vector3(0, l.y * 0.6, 0), accents);
  return soup.build();
}
/** Clipped hedge length: 1.25 long (local X) × 0.75 high × 0.62 deep, slightly uneven, with a fringe of leaves. */
function hedge(seed, cards = 44) {
  const soup = new Soup(), rnd = mulberry32(seed), color = 0x35592a, inner = new THREE.Color(color);
  let g = new THREE.BoxGeometry(1.25, 0.75, 0.62, 5, 2, 2);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = fbm(x * 5 + seed, z * 7 + y * 5, 2) * 0.05;
    // keep the two ends flat so neighbouring lengths join without gaps
    p.setXYZ(i, x, y + 0.375 + (y > 0 ? k : 0), z * (1 + (y > 0 ? -0.12 : 0)) + k * (Math.abs(x) < 0.6 ? 1 : 0));
  }
  g.computeVertexNormals();
  soup.solid(g, (t) => inner.clone().multiplyScalar(0.5 + 0.5 * t));
  leafCards(soup, lobe(0.5, 1.25, 0.66, 0.62, 0, 0.42, 0), cards, 0.17, color, rnd, new THREE.Vector3(0, 0.2, 0));
  return soup.build();
}
function farTree(color, seed) {
  const g = lobeGeometry(lobe(0.42, 1, 0.8, 1, 0, 0.5, 0), 0, seed).toNonIndexed(); // smooth-shaded; foliage.js draws the leaf texture
  const p = g.attributes.position, c = new THREE.Color(color), out = new THREE.Color(), col = new Float32Array(p.count * 3), rnd = mulberry32(seed);
  for (let i = 0; i < p.count; i += 3) {
    out.copy(c).multiplyScalar(0.5 + 0.7 * p.getY(i) + (rnd() - 0.5) * 0.08);
    for (let k = 0; k < 3; k++) col.set([out.r, out.g, out.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const BLOSSOM = [0xd9477a, 0xe8763a, 0xf2d24b, 0xf4efe6, 0xb04fc4];
const COCONUT = {}, ARECA = { height: 0.9, radius: 0.012, fronds: 9, length: 0.27, width: 0.1, color: 0x5d8c38, lean: 0.03, stems: 3, shaft: true };
// key → geometry factory. Tree species also have a `_mid` version; the far forest has its own two blobs.
const SPECIES = {
  ...Object.fromEntries(Object.entries(SHAPES).flatMap(([k, shape], i) => [[k, () => broadleaf(shape, 11 + i * 12, 0)], [`${k}_mid`, () => broadleaf(shape, 11 + i * 12, 1)]])),
  palm: () => palm(61, 0, COCONUT), palm_mid: () => palm(61, 1, COCONUT),
  areca: () => palm(67, 0, ARECA), areca_mid: () => palm(67, 1, ARECA),
  shrub: (cards) => bush(71, { color: 0x426d2d, cards }),
  flowering: (cards) => bush(83, { color: 0x4d7430, sy: 0.72, cards, accents: { share: 0.4, colors: BLOSSOM.slice(0, 2) } }),
  flower: (cards = 34) => bush(89, { color: 0x4f7a33, r: 0.5, sy: 0.5, cards, cardSize: 0.24, accents: { share: 0.55, colors: BLOSSOM } }),
  hedge: (cards) => hedge(93, cards),
  farA: () => farTree(0x2f4422, 91),
  farB: () => farTree(0x3b522b, 97),
};
const SMALL = new Set(['shrub', 'flowering', 'flower', 'hedge']); // no LOD versions; only planted near the buildings
const GARDEN_CARDS = { shrub: 15, flowering: 20, flower: 11, hedge: 15 }; // the many low plants of the gardens carry fewer leaf cards

// ---------- placement ----------
/**
 * Where every plant goes in one world (legacy.js): a list per species and level of detail, each plant with its
 * size, heading and tint. One random sequence runs through the whole planting, so it must be run on a whole world.
 */
function placeVegetation(world) {
  const { roadData, roadQuery, isBlocked, heightAt, features: F } = world;
  const rand = mulberry32(7);
  const lists = Object.fromEntries(Object.keys(SPECIES).map((k) => [k, []]));
  /** Plant one. The level of detail follows the distance from the site centre. rot: fixed heading (hedges). */
  const put = (sp, x, z, s, sy = 1, rot = rand() * Math.PI * 2) => {
    const r = Math.hypot(x - 15, z);
    const key = SMALL.has(sp) || sp.startsWith('far') || r < HERO_RADIUS ? sp : `${sp}_mid`;
    lists[key].push({ x, z, s, sy, rot });
  };
  const roadClear = (x, z, m) => { const q = roadQuery(x, z); return !q || q.d > q.extent + m; };
  const inPlot = (x, z, m = 1) => pointInPolygon(x, z, SITE_BOUNDARY) && signedDistToPolygon(x, z, SITE_BOUNDARY) < -m;
  const pick = (opts) => { let r = rand() * opts.reduce((a, o) => a + o[1], 0); for (const [k, w] of opts) if ((r -= w) <= 0) return k; return opts[0][0]; };
  const n01 = (x, z, scale, ox = 0, oz = 0, oct = 3) => fbm(x / scale + ox, z / scale + oz, oct) * 0.5 + 0.5;

  // 1) surrounding forest (outside the plot), shaped by noise fields rather than an even grid
  const MIXED = [['oakA', 4], ['oakB', 3], ['oakC', 2.2], ['rain', 1.2], ['palm', 0.5], ['areca', 0.3], ['cypress', 0.25]];
  const GROVE = [['palm', 4], ['areca', 2.5], ['oakA', 2], ['oakC', 1.5]];   // wet low ground
  const STAND = [['oakB', 5], ['oakA', 2], ['rain', 1.5]];                    // tall single-species stands
  for (let gx = -244; gx <= 274; gx += 4.6) for (let gz = -244; gz <= 244; gz += 4.6) {
    const x = gx + (rand() - 0.5) * 4.4, z = gz + (rand() - 0.5) * 4.4, r = Math.hypot(x - 15, z);
    if (r >= MID_RADIUS || signedDistToPolygon(x, z, SITE_BOUNDARY) < 1.5) { rand(); continue; }
    const y = heightAt(x, z);
    const rock = rockiness(x, z, heightAt);                                                             // steep or stony: sparse
    const clump = smoothstep(0.28, 0.62, n01(x, z, 62));                                                // thickets vs clearings
    const valley = 1 - smoothstep(-12, 5, y);                                                           // 1 on the low ground
    if (rand() > clamp((0.46 + 0.45 * clump + 0.22 * valley) * (1 - 0.85 * rock), 0, 0.97)) continue;
    const age = n01(x, z, 46, 9, -4, 2);                                                                // old growth vs regrowth
    const patch = n01(x, z, 95, -3, 7, 2);
    const sp = pick(patch > 0.6 && valley > 0.35 ? GROVE : patch < 0.38 ? STAND : MIXED);
    const tall = sp === 'palm' || sp === 'areca';
    let s = (tall ? lerp(8.5, 14, age) : lerp(5.5, 14.5, age ** 1.3)) * (0.85 + rand() * 0.3) * (1 - 0.3 * rock);
    if (!tall && rand() < 0.03) s *= 1.35;                                                              // the odd giant above the canopy
    put(sp, x, z, s, sp === 'cypress' ? 1 : 0.85 + rand() * 0.35);
  }
  // distant forest: plain blobs, with the same thickets and clearings
  for (let gx = -680; gx <= 680; gx += 13) for (let gz = -680; gz <= 680; gz += 13) {
    const x = gx + (rand() - 0.5) * 12, z = gz + (rand() - 0.5) * 12, r = Math.hypot(x - 15, z);
    if (r < MID_RADIUS || r >= 720 || rand() > 0.5 + 0.45 * smoothstep(0.28, 0.62, n01(x, z, 62))) continue;
    put(rand() < 0.5 ? 'farA' : 'farB', x, z, lerp(15, 30, n01(x, z, 46, 9, -4, 2)) * (0.85 + rand() * 0.3), 0.8 + rand() * 0.3);
  }

  // 2) avenue trees along roads (inside plot)
  for (const { def, samples } of roadData) {
    if (def.surface === 'path') continue;
    const every = def.id === 'hairpin-road' ? 3 : 4; // samples are 2 m apart
    samples.forEach((s, i) => {
      if (i % every) return;
      for (const sign of [1, -1]) {
        const off = (sign > 0 ? s.hl : s.hr) + 2.8 + rand() * 0.8;
        const x = s.x + s.nx * sign * off, z = s.z + s.nz * sign * off;
        if (!inPlot(x, z) || !roadClear(x, z, 2.4) || isBlocked(x, z, 1) || rand() > 0.85) continue;
        const sp = def.id === 'hairpin-road' ? pick([['cypress', 2], ['oakC', 2], ['oakA', 1]]) : pick([['oakA', 2], ['rain', 1.5], ['oakC', 1.5], ['cypress', 1], ['palm', 0.7]]);
        put(sp, x, z, sp === 'cypress' ? 7 + rand() * 3 : sp === 'palm' ? 8 + rand() * 3 : 5.5 + rand() * 3, 0.9 + rand() * 0.25);
      }
    });
  }

  // 3) hedges: along kerbs that have no parking bays, both sides of the footpath, round the play area
  const HEDGE = 2 / 1.25; // instance scale that makes one hedge length span the 2 m between road samples
  const hedgeAt = (x, z, tx, tz, height = 1) => put('hedge', x, z, HEDGE * (0.97 + rand() * 0.06), (0.5 + rand() * 0.06) * height, Math.atan2(-tz, tx));
  for (const { def, samples } of roadData) {
    const path = def.surface === 'path';
    for (const s of samples) for (const sign of [1, -1]) {
      if (!path && (sign > 0 ? s.parkL : s.parkR)) continue;
      const off = (sign > 0 ? s.hl : s.hr) + (path ? 0.75 : 1.45);
      const x = s.x + s.nx * sign * off, z = s.z + s.nz * sign * off;
      if (!inPlot(x, z, 1.5) || !roadClear(x, z, path ? 0.3 : 1.1) || isBlocked(x, z, 0.4)) continue;
      if (n01(x, z, 16, 3, 3, 1) > 0.8) continue; // the odd opening
      hedgeAt(x, z, s.tx, s.tz, path ? 0.75 : 1);
    }
  }
  const ringHedge = ([cx, cz], radius, keep = () => true) => {
    const n = Math.round((2 * Math.PI * radius) / 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
      if (inPlot(x, z, 1.5) && roadClear(x, z, 2.2) && keep(x, z)) hedgeAt(x, z, -Math.sin(a), Math.cos(a), 0.85);
    }
  };
  ringHedge(F.playground.pos, F.playground.radius + 2.4);
  if (F.plaza) ringHedge(F.plaza.pos, F.plaza.radius + 1.6, (x, z) => Math.hypot(x - F.amphitheatre.pos[0], z - F.amphitheatre.pos[1]) > 14); // old layout

  // 3b) Plan 3: the planted bank between the parking drive and the access road. The kerb hedges above already line
  // both roads; this adds a row of broadleaf trees down the middle and shrubs on the slope. Its own random sequence.
  if (F.median) {
    const mr = mulberry32(303), drive = roadData.find((r) => r.def.id === F.median.roads[0]);
    const treeNear = (x, z, r) => Object.entries(lists).some(([k, l]) => !SMALL.has(k) && !k.startsWith('far') && l.some((t) => Math.hypot(t.x - x, t.z - z) < r));
    drive.samples.forEach((s, i) => {
      const at = (t) => [s.x + s.nx * (s.hl + 0.7 + t), s.z + s.nz * (s.hl + 0.7 + t)]; // t metres out from the drive's kerb
      let g = 0.25, hit = null; // g: width of the strip here, kerb to kerb
      for (; g < 20 && !hit; g += 0.25) { const q = roadQuery(...at(g)); if (q && q.road !== drive.def && q.d < q.extent + 0.7) hit = q; }
      if (!hit || hit.road.id !== F.median.roads[1] || g < 2.2) return;
      if (i % 2 === 0) {
        const [x, z] = at(g / 2);
        if (!isBlocked(x, z, 1) && !treeNear(x, z, 3)) put(['oakA', 'rain', 'oakC'][Math.floor(mr() * 3)], x, z, (g > 4 ? 5.4 : 4.6) + mr() * 1.2, 0.9 + mr() * 0.25, mr() * Math.PI * 2);
      }
      for (let k = 0; k < 3; k++) {
        const [bx, bz] = at(g * (0.3 + mr() * 0.4)), along = (mr() - 0.5) * 1.6, x = bx + s.tx * along, z = bz + s.tz * along;
        if (!isBlocked(x, z, 0.5)) put(mr() < 0.6 ? 'shrub' : 'flowering', x, z, 1.4 + mr() * 1.0, 0.8 + mr() * 0.4, mr() * Math.PI * 2);
      }
    });
  }

  // 4) flower beds: drifts along the road verges, and rings at the gates and prayer hall
  const bed = (x, z, n, spread) => {
    for (let i = 0; i < n; i++) {
      const fx = x + (rand() - 0.5) * spread, fz = z + (rand() - 0.5) * spread;
      if (inPlot(fx, fz) && roadClear(fx, fz, 0.9) && !isBlocked(fx, fz, 0.5)) put('flower', fx, fz, 0.7 + rand() * 0.5, 0.8 + rand() * 0.4);
    }
  };
  for (const f of [F.gateSouth, F.gateWest]) bed(f.pos[0], f.pos[1], 90, 26);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    if (F.plaza) bed(F.plaza.pos[0] + Math.cos(a) * (F.plaza.radius + 0.8), F.plaza.pos[1] + Math.sin(a) * (F.plaza.radius + 0.8), 2, 0.6); // old layout
    bed(F.prayerHall.pos[0] + Math.cos(a) * 9.6, F.prayerHall.pos[1] + Math.sin(a) * 9.6, 2, 1.4);
  }

  // 5) lawn trees, boundary planting, shrubs and verge flowers inside the plot
  for (let x = -100; x <= 130; x += 3) for (let z = -92; z <= 94; z += 3) {
    const jx = x + (rand() - 0.5) * 2.6, jz = z + (rand() - 0.5) * 2.6;
    const sd = signedDistToPolygon(jx, jz, SITE_BOUNDARY);
    if (sd > -0.8) continue;
    const q = roadQuery(jx, jz);
    const dRoad = q ? q.d - q.extent : 99;
    if (dRoad < 1.4 || isBlocked(jx, jz, 0.6)) continue;
    const r = rand();
    if (sd > -5 && r < 0.3) put(pick([['oakB', 2], ['oakA', 2], ['palm', 1], ['areca', 1]]), jx, jz, 6 + rand() * 4, 0.9 + rand() * 0.3);
    else if (dRoad > 3 && !isBlocked(jx, jz, 2.5) && r < 0.065) put(pick([['oakA', 3], ['rain', 2], ['oakC', 2], ['palm', 1], ['areca', 0.8]]), jx, jz, 5 + rand() * 4, 0.9 + rand() * 0.3);
    else if (dRoad > 2.2 && dRoad < 4.2 && n01(jx, jz, 9, 2, 6, 2) > 0.55) bed(jx, jz, 3, 1.6);
    else if (dRoad > 2.2 && dRoad < 4.4 && r < 0.3) put(rand() < 0.6 ? 'shrub' : 'flowering', jx, jz, 1.3 + rand() * 1.2, 0.8 + rand() * 0.4);
    else if (r < 0.03) put('shrub', jx, jz, 1.5 + rand() * 1.5);
  }

  // per-plant tint: brightness varies, hue drifts between blue-green and olive/yellow
  const tintRand = mulberry32(2024);
  for (const [sp, list] of Object.entries(lists)) for (const t of list) {
    t.bright = 0.78 + tintRand() * 0.42;
    t.warm = sp === 'hedge' ? tintRand() * 0.3 : tintRand();
  }
  return lists;
}

/**
 * world: the site before the gardens; legacy: before Plan 3 (legacy.js). Outside the Plan 3 work area the planting is exactly
 * what the old site had; inside it, it follows the later roads and structures. What stands in the way of the gardens (garden:
 * gardenClearance in garden-build.js) is taken out; gardenPlants(lists) gives the planting of the gardens: a list per species.
 */
export function buildVegetation(heightAt, world, legacy, garden, gardenPlants) {
  const old = placeVegetation(legacy), now = placeVegetation(world);
  const clear = (o) => { const q = world.roadQuery(o.x, o.z); return (!q || q.d > q.extent + 1.4) && !world.isBlocked(o.x, o.z, 0.6); };
  // The forest around the plot is planted without asking for roads and buildings, but the ring road's far bend and the back of
  // the prayer hall lie in it. (The trees at the south gate are picked by hand: tools/live3d/data/gate_trees.json.)
  const hall = world.features.prayerHall, underRoof = blockedBy([{ x: hall.pos[0], z: hall.pos[1], hx: 8, hz: 6, rot: hall.rot }]);
  const lists = {}, removed = {};
  for (const sp of Object.keys(old)) {
    const base = sp.replace('_mid', '');
    // trees: crowns are wide, so old trees stay for 5 m inside the outline too, if they still stand clear
    const rule = base === 'flower' ? {} : base === 'hedge' ? { gap: 1.2 } : SMALL.has(base) ? { gap: 1 } : sp.startsWith('far') ? {} : { band: 5, gap: 2.5, valid: clear };
    const margin = base === 'hedge' ? 1.1 : SMALL.has(base) ? 1 : 1.9;
    const inTheWay = (t) => garden.gone(t.x, t.z, margin) || onRoad(t.x, t.z, 1) || underRoof(t.x, t.z);
    ({ kept: lists[sp], removed: removed[`Trees_${sp}`] } = takeOut(mergeScatter(old[sp], now[sp], rule), inTheWay));
  }
  for (const [sp, list] of Object.entries(gardenPlants(lists))) lists[`${sp}_garden`] = list; // meshes of their own, after all others

  // build one InstancedMesh per species and level of detail
  const leaves = new THREE.MeshStandardMaterial({ name: 'Foliage_Leaves', map: leafAtlas(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
  const group = new THREE.Group(); group.name = 'Vegetation'; group.userData = { removed };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  let total = 0, tris = 0;
  const tint = new THREE.Color(), counts = {};
  for (const [sp, list] of Object.entries(lists)) {
    if (!list.length) continue;
    const base = sp.replace(/(_bed)?_garden/, ''), geo = SPECIES[base](base === sp ? undefined : GARDEN_CARDS[base]), far = sp.startsWith('far');
    const im = new THREE.InstancedMesh(geo, far ? M.foliage : leaves, list.length);
    im.name = `Trees_${sp}`;
    // keepAll: phones thin out vegetation, but a hedge with lengths missing reads as broken
    im.userData = { castShadow: !far, receiveShadow: true, vegetation: true, ...(sp.startsWith('hedge') ? { keepAll: true } : {}) };
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      im.setMatrixAt(i, m4.compose(v.set(t.x, (t.y ?? heightAt(t.x, t.z)) - 0.015 * t.s, t.z), q, sc.set(t.s, t.s * t.sy, t.s)));
      const b = t.bright, warm = t.warm; // exported as glTF _COLOR_0
      im.setColorAt(i, tint.setRGB(b * (0.9 + warm * 0.32), b * (0.96 + warm * 0.06), b * (1.0 - warm * 0.38)));
    });
    im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    counts[sp] = list.length;
    total += list.length; tris += (geo.attributes.position.count / 3) * list.length;
  }
  // canopy footprints for baked ground shading (skip the distant low-detail forest and the flowers)
  const occluders = [];
  for (const [sp, list] of Object.entries(lists)) {
    const base = sp.replace(/_mid|(_bed)?_garden/, '');
    if (sp.startsWith('far') || base === 'flower') continue;
    const k = base === 'cypress' ? 0.16 : base === 'palm' || base === 'areca' ? 0.3 : base === 'rain' ? 0.42 : SMALL.has(base) ? 0.5 : 0.34;
    for (const t of list) occluders.push({ x: t.x, z: t.z, r: Math.max(1.2, t.s * k) });
  }
  return { group, total, tris, occluders, counts };
}
