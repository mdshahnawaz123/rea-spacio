// The ground around the building in the 3D view: the street in front, planting, and a few cars and people for scale.
// The street and the scale figures are generic scenery ("indicative"), not a survey: neighbours are drawn only from the
// project's own site data. Nothing here is counted, stored or exported.
import * as THREE from 'three';
import * as P from './poly.js';
import { PLANTS } from './plants-uae.js';
import { Solids, instances, shapeOf, randomFrom, steady, unpickable, groundTexture } from './scene-kit.js';

const PLANT = Object.fromEntries(PLANTS.map((p) => [p.id, p]));
const V = (x, y, h) => new THREE.Vector3(x, h, -y), UP = new THREE.Vector3(0, 1, 0);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---------------------------------------------------------------- plants
/** Unit palm: trunk to height 1 and, apart, a crown of drooping fronds of radius 1 around the top. */
function palmGeometry() {
  const trunk = new Solids(), crown = new Solids(), rand = randomFrom(11);
  trunk.add(new THREE.CylinderGeometry(0.55, 0.85, 1, 7).translate(0, 0.5, 0), null, 0xffffff);
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let ringNo = 0; ringNo < 2; ringNo++) for (let i = 0; i < 9; i++) {
    const a = (i + ringNo * 0.5 + rand() * 0.25) * 2 * Math.PI / 9, lift = ringNo ? 0.62 : 0.22, reach = ringNo ? 0.8 : 1, c = Math.cos(a), s = Math.sin(a);
    const pt = (t, side) => { const r = reach * t, y = lift * Math.sin(t * 2.2) - (ringNo ? 0.42 : 0.66) * t * t, w = side * 0.17 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ; return [c * r - s * w, y - Math.abs(w) * 0.65, s * r + c * w]; };
    for (let j = 0; j < 4; j++) { const t0 = j / 4, t1 = (j + 1) / 4; for (const e of [-1, 1]) { tri(pt(t0, 0), pt(t1, 0), pt(t1, e)); tri(pt(t0, 0), pt(t1, e), pt(t0, e)); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // normals lifted toward the sky: fronds then shade softly instead of flickering light and dark
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const y = Math.abs(n.getY(i)); const q = new THREE.Vector3(n.getX(i) * 0.4, y + 0.55, n.getZ(i) * 0.4).normalize(); n.setXYZ(i, q.x, q.y, q.z); }
  crown.add(g, null, 0xffffff, (x, y, z) => 0.62 + 0.38 * Math.min(1, Math.hypot(x, z) * 1.4));
  return { trunk: trunk.geometry(), crown: crown.geometry() };
}
/** Unit broadleaf crown: soft clumps, darker underneath. flat = the umbrella shape of a samr (acacia). */
function crownGeometry(flat) {
  const k = new Solids(), rand = randomFrom(flat ? 23 : 31), lumps = flat ? 8 : 7;
  const lump = (x, y, z, r, sy) => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), q = 1 + 0.16 * Math.sin(a * 5.1 + x * 9) * Math.cos(c * 4.7 + z * 7) + 0.09 * Math.sin(b * 8.3 + y * 5); p.setXYZ(i, a * q, b * q, c * q); }
    const m = new THREE.Matrix4().makeScale(r, r * sy, r).setPosition(x, y, z); g.applyMatrix4(m);
    const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i) - x, (p.getY(i) - y) / sy, p.getZ(i) - z).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    k.add(g, null, 0xffffff, (_, py) => 0.66 + 0.34 * Math.min(1, Math.max(0, (py + (flat ? 0.2 : 0.55)) / (flat ? 0.45 : 1.2))));
  };
  lump(0, flat ? 0.05 : 0.1, 0, flat ? 0.6 : 0.66, flat ? 0.36 : 0.86);
  for (let i = 0; i < lumps; i++) { const a = (i + rand() * 0.6) * 2 * Math.PI / lumps, r = flat ? 0.6 : 0.48; lump(Math.cos(a) * r, (rand() - 0.5) * (flat ? 0.12 : 0.6), Math.sin(a) * r, flat ? 0.38 : 0.36 + rand() * 0.14, flat ? 0.4 : 0.82); }
  return k.geometry();
}
function branchGeometry() {
  const k = new Solids(); k.add(new THREE.CylinderGeometry(0.6, 1, 0.62, 7).translate(0, 0.31, 0), null, 0xffffff);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, g = new THREE.CylinderGeometry(0.26, 0.5, 0.62, 5); g.translate(0, 0.31, 0); const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.55, 0), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); k.add(g, m, 0xffffff); const p = k.p, n = g.toNonIndexed().attributes.position.count; for (let v = p.length / 3 - n; v < p.length / 3; v++) { const h = p[v * 3 + 1] - 0.5; p[v * 3] += Math.cos(a) * h * 5.2; p[v * 3 + 2] += Math.sin(a) * h * 5.2; } }
  return k.geometry();
}
const kit = {};
const part = (name, make) => (kit[name] ||= make());

/** Trees and palms at their real crown size: [{x, y, canopy, species}] -> meshes. pale = a touch greyer (scenery outside the plot). */
export function treeMeshes(list, { pale = 0, ground = () => 0 } = {}) {
  const out = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), palms = [], flat = [], round = [];
  for (const t of list) (PLANT[t.species]?.form === 'palm' ? palms : t.species === 'samr' ? flat : round).push(t);
  const vary = (t, base, spread) => { const u = (steady(`${t.x}/${t.y}`) % 997) / 997; const c = new THREE.Color(base); c.offsetHSL((u - 0.5) * 0.045, (u - 0.5) * 0.1 - pale * 0.12, (((u * 7) % 1) - 0.5) * spread + pale * 0.04); return c; };
  const pose = (t, h, sx, sy) => { const a = (steady(`${t.y}|${t.x}`) % 628) / 100; Q.setFromAxisAngle(UP, a); return M.clone().compose(V(t.x, t.y, h + ground(t.x, t.y)), Q, new THREE.Vector3(sx, sy, sx)); };
  const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, vertexColors: true, ...extra });
  if (palms.length) {
    const g = part('palm', palmGeometry), H = (t) => Math.max(4.5, Math.min(PLANT[t.species]?.height_m || 8, 11)) * (0.88 + (steady(`${t.x}`) % 25) / 100);
    out.push(instances(g.trunk, lam(0x9b8262), palms.map((t) => pose(t, 0, 0.3, H(t)))),
      instances(g.crown, lam(0xffffff, { side: THREE.DoubleSide }), palms.map((t) => ({ matrix: pose(t, H(t) - 0.05, (t.canopy || 5) / 2, (t.canopy || 5) / 2 * 1.05), color: vary(t, 0x6d9156, 0.05) }))));
  }
  for (const [set, umbrella] of [[flat, true], [round, false]]) if (set.length) {
    const r = (t) => (t.canopy || 6) / 2, clear = (t) => Math.max(1.7, r(t) * (umbrella ? 1.0 : 0.72));
    out.push(instances(part('branch', branchGeometry), lam(0x7d6750), set.map((t) => pose(t, 0, 0.1 + r(t) * 0.045, clear(t) + r(t) * 0.25))),
      instances(part(umbrella ? 'flat' : 'round', () => crownGeometry(umbrella)), lam(0xffffff), set.map((t) => ({ matrix: pose(t, clear(t) + r(t) * (umbrella ? 0.3 : 0.6), r(t), r(t) * (umbrella ? 1 : 0.92)), color: vary(t, umbrella ? 0x8a9a5b : 0x6f9552, 0.07) }))));
  }
  return out;
}

/** Low planting that makes a bed read as a bed: small mounds, more of them near the edge. Picture only. */
export function shrubMeshes(regions, { most = 900, seed = 3 } = {}) {
  const spots = [], rand = randomFrom(seed), total = regions.reduce((t, r) => t + P.regionArea(r.region), 0); if (!total) return [];
  for (const { region, h = 0.07, dry = false } of regions) {
    const A = P.regionArea(region), inner = P.offset(region, -0.35), want = Math.min(most * A / total, A / (dry ? 9 : 1.5)); if (!inner.length) continue;
    const b = P.bbox(P.regionPts(inner)); let got = 0;
    for (let i = 0; i < want * 12 && got < want; i++) { const p = [b.x0 + rand() * b.w, b.y0 + rand() * b.h]; if (P.inRegion(p, inner)) { spots.push([p, h, 0.3 + rand() * (dry ? 0.25 : 0.42), rand()]); got++; } }
  }
  const tones = [0x708d52, 0x8a9f63, 0x5f7f4c, 0x9aa274, 0xa58c9a].map((c) => new THREE.Color(c)), Q = new THREE.Quaternion();
  const g = part('shrub', () => { const s = new THREE.IcosahedronGeometry(1, 1), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const q = 1 + 0.2 * Math.sin(p.getX(i) * 6) * Math.cos(p.getZ(i) * 5); p.setXYZ(i, p.getX(i) * q, Math.max(-0.1, p.getY(i) * q), p.getZ(i) * q); } const n = s.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return s; });
  return spots.length ? [instances(g, new THREE.MeshLambertMaterial({ color: 0xffffff }), spots.map(([p, h, r, u]) => ({ matrix: new THREE.Matrix4().compose(V(p[0], p[1], h), Q.setFromAxisAngle(UP, u * 6).clone(), new THREE.Vector3(r, r * (0.8 + u * 0.5), r)), color: tones[Math.floor(u * 4.4)] })))] : [];
}

// ---------------------------------------------------------------- scale figures
function carGeometry() {
  const k = new Solids(), prof = new THREE.Shape([[-2.2, 0.3], [2.2, 0.3], [2.25, 0.75], [1.35, 0.92], [0.75, 1.42], [-1.1, 1.45], [-1.85, 0.98], [-2.25, 0.9]].map((p) => new THREE.Vector2(...p)));
  k.add(new THREE.ExtrudeGeometry(prof, { depth: 1.62, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.08, bevelSegments: 1 }).translate(0, 0, -0.81), null, 0xffffff);
  const glass = new THREE.Shape([[1.2, 0.95], [0.7, 1.36], [-1.05, 1.38], [-1.65, 1.0]].map((p) => new THREE.Vector2(...p)));
  k.add(new THREE.ExtrudeGeometry(glass, { depth: 1.82, bevelEnabled: false }).translate(0, 0, -0.91), null, 0x2a3238);
  for (const x of [-1.38, 1.42]) k.add(new THREE.CylinderGeometry(0.33, 0.33, 1.84, 12).rotateX(Math.PI / 2).translate(x, 0.33, 0), null, 0x1c1c1e);
  return k.geometry();
}
/** Cars at [{x, y, angle}] (drawn at rest). */
export function carMeshes(list) {
  const tones = [0xf4f4f2, 0xc9ccce, 0x55595e, 0xe9e4da, 0x7c8b99].map((c) => new THREE.Color(c)), Q = new THREE.Quaternion();
  return list.length ? [instances(part('car', carGeometry), new THREE.MeshLambertMaterial({ vertexColors: true }), list.map((c, i) => ({ matrix: new THREE.Matrix4().compose(V(c.x, c.y, c.h ?? 0), Q.setFromAxisAngle(UP, c.angle).clone(), new THREE.Vector3(1, 1, 1)), color: tones[i % tones.length] })))] : [];
}
function personGeometry() {
  const k = new Solids();
  k.add(new THREE.CylinderGeometry(0.2, 0.25, 1.4, 8).scale(1, 1, 0.68).translate(0, 0.72, 0), null, 0xffffff);
  k.add(new THREE.SphereGeometry(0.21, 8, 5).scale(1, 0.6, 0.68).translate(0, 1.42, 0), null, 0xffffff); k.add(new THREE.SphereGeometry(0.115, 8, 6).translate(0, 1.64, 0), null, 0x9c8a7c);
  return k.geometry();
}
export function peopleMeshes(list) {
  const tones = [0xf2f0ec, 0x4b4f57, 0x8d8378, 0xded9d0, 0x6b7686].map((c) => new THREE.Color(c)), Q = new THREE.Quaternion();
  return list.length ? [instances(part('person', personGeometry), new THREE.MeshLambertMaterial({ vertexColors: true }), list.map((c, i) => ({ matrix: new THREE.Matrix4().compose(V(c[0], c[1], c[2] || 0.03), Q.setFromAxisAngle(UP, i * 1.7).clone(), new THREE.Vector3(1, 0.96 + (i % 3) * 0.03, 1)), color: tones[i % tones.length] })))] : [];
}

// ---------------------------------------------------------------- street
/** The street sides of the plot as [{a, b, d (along), o (out of the plot), len}], longest first is not assumed. */
export function streetSides(site) {
  const r = P.ccw(site.plot || []), flipped = P.area2(site.plot || []) < 0, n = r.length;
  const list = (Array.isArray(site.frontEdges) && site.frontEdges.length ? site.frontEdges : [0]).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  return list.map((i) => { const k = flipped ? (2 * n - 2 - i) % n : i, a = r[k], b = r[(k + 1) % n], len = dist(a, b) || 1, d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; return { a, b, d, o: [d[1], -d[0]], len }; }).filter((s) => s.len > 4);
}
export const WALK = 3.2, ROAD = 7.4, FAR_WALK = 2.4;
const band = (s, o0, o1, ext0, ext1 = ext0) => { const q = (x, o) => [s.a[0] + s.d[0] * x + s.o[0] * o, s.a[1] + s.d[1] * x + s.o[1] * o]; return [{ outer: P.ccw([q(-ext0, o0), q(s.len + ext1, o0), q(s.len + ext1, o1), q(-ext0, o1)]), holes: [] }]; };

/**
 * A plain front street: footpath, kerb, road with a centre line, far footpath. Only where the project has no road of its
 * own beside that side. drives = [{x (metres along the side), w}] get a dropped kerb. Returns {flats, solids, regions}.
 */
export function streetParts(site, plot, reach, drives = []) {
  const roads = site.context?.roads || [], sides = streetSides(site).filter((s) => {
    const mid = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    return !roads.some((r) => (r.pts || []).slice(1).some((q, i) => P.segDist(mid, r.pts[i], q) < (r.width || 7) / 2 + 14));
  });
  if (!sides.length) return null;
  const clear = (R) => P.difference(R, P.offset(plot, 0.02));
  const road = clear(P.unionAll(sides.map((s) => band(s, WALK, WALK + ROAD, reach))));
  let walk = P.difference(P.unionAll(sides.flatMap((s) => [band(s, 0, WALK, reach), band(s, WALK + ROAD, WALK + ROAD + FAR_WALK, reach)])), P.union(road, P.offset(plot, 0.02)));
  const drive = P.unionAll(sides.flatMap((s, i) => drives.filter((d) => (d.side || 0) === i).map((d) => { const q = (x, o) => [s.a[0] + s.d[0] * x + s.o[0] * o, s.a[1] + s.d[1] * x + s.o[1] * o]; return [{ outer: P.ccw([q(d.x - d.w / 2, 0), q(d.x + d.w / 2, 0), q(d.x + d.w / 2 + 1, WALK), q(d.x - d.w / 2 - 1, WALK)]), holes: [] }]; })));
  if (drive.length) walk = P.difference(walk, drive);
  const kerb = P.intersect(walk, P.offset(road, 0.22)), k = new Solids();
  k.slab(P.difference(walk, kerb), -0.14, 0.03, 0xddd6ca); k.slab(kerb, -0.14, 0.05, 0xf3f0ea);
  if (drive.length) k.slab(drive, -0.14, -0.02, 0xbcb6ac);
  const lines = new Solids();
  for (const s of sides) {
    const ang = Math.atan2(s.d[1], s.d[0]), mid = WALK + ROAD / 2, q = (x, o) => [s.a[0] + s.d[0] * x + s.o[0] * o, s.a[1] + s.d[1] * x + s.o[1] * o], far = Math.min(reach, 160);
    const single = (p) => sides.filter((z) => { const o = (p[0] - z.a[0]) * z.o[0] + (p[1] - z.a[1]) * z.o[1]; return o > WALK - 1 && o < WALK + ROAD + 1; }).length < 2 && P.inRegion(p, road);
    for (let x = -far; x < s.len + far; x += 7) { const p = q(x, mid); if (single(p)) lines.box(...p, -0.1, -0.095, 3, 0.13, ang, 0xf7f5ef); }
    for (const o of [WALK + 0.35, WALK + ROAD - 0.35]) for (let x = -far; x < s.len + far; x += 8) { const p = q(x, o); if (single(p) && !drives.some((d) => o < WALK + 1 && Math.abs(d.x - x) < d.w / 2 + 5)) lines.box(...p, -0.1, -0.096, 8, 0.1, ang, 0xe9e6de); }
  }
  return { sides, road, walk, drive, solids: k, lines };
}

/** Where the scale figures and pavement palms stand: a handful, clear of the doors' approach and the driveway. */
export function streetLife(street, doors, drives, seed) {
  const rand = randomFrom(seed), cars = [], people = [], palms = []; if (!street) return { cars, people, palms };
  street.sides.slice(0, 2).forEach((s, si) => {
    const q = (x, o) => [s.a[0] + s.d[0] * x + s.o[0] * o, s.a[1] + s.d[1] * x + s.o[1] * o], ang = Math.atan2(s.d[1], s.d[0]);
    const free = (p) => street.sides.every((z) => { const o = (p[0] - z.a[0]) * z.o[0] + (p[1] - z.a[1]) * z.o[1]; return z === s || o < 0 || o > WALK + ROAD; });
    const doorsAt = doors.map((d) => (d.at[0] - s.a[0]) * s.d[0] + (d.at[1] - s.a[1]) * s.d[1]), ways = drives.filter((d) => (d.side || 0) === si);
    const step = Math.max(9, s.len / 7);
    for (let x = 3; x < s.len - 2; x += step) { if (doorsAt.some((d) => Math.abs(d - x) < 4.6) || ways.some((d) => Math.abs(d.x - x) < d.w / 2 + 2.6)) continue; const p = q(x, WALK - 0.75); if (free(p)) palms.push({ x: p[0], y: p[1], canopy: 4.4, species: 'date_palm' }); }
    for (const [x, o, turn] of [[-s.len * 0.12 - 6 * rand(), 1.9, 0], [s.len * (0.55 + 0.2 * rand()), 5.5, Math.PI], ...(si ? [] : [[s.len + 14 + 8 * rand(), 1.9, 0]])]) { const p = q(x, WALK + o); if (free(p)) cars.push({ x: p[0], y: p[1], h: -0.11, angle: ang + turn }); }
    for (let i = 0; i < (si ? 2 : 5); i++) { const near = doorsAt[0] ?? s.len / 2, x = i < 3 ? near + (i - 1) * 2.1 + rand() * 1.4 : s.len * rand(), p = q(Math.max(1, Math.min(s.len - 1, x)), 0.7 + rand() * 1.2); if (free(p)) people.push([p[0], p[1], 0.04]); }
  });
  return { cars, people, palms };
}
export { shapeOf, unpickable, groundTexture };
