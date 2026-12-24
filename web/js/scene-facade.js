// Indicative architecture for a massing that has no facade of its own yet, so a concept reads as a building in the view
// and in the report: recessed glazing, floor edges, framed balconies, an entrance, and a used roof.
// A picture only: nothing is stored on the building, no figure or export uses it, and it never takes part in picking.
import * as THREE from 'three';
import * as P from './poly.js';
import { floorBase, bodyHeight } from './parametric.js';
import { massTop, USES } from './model.js';
import { Solids, instances, shapeOf, steady, randomFrom, unpickable, groundTexture } from './scene-kit.js';
import { glassMaterial } from './scene-sky.js';

const V = (x, y, h) => new THREE.Vector3(x, h, -y), UP = new THREE.Vector3(0, 1, 0);
const RECESS = 0.38;
/** Sizes in metres. band = solid floor edge, pier = wall between bays, panel = share of a bay filled with a solid panel. */
export const STYLES = {
  residential: [
    { name: 'framed', bay: 3.4, pier: 0.5, band: 0.62, panel: 0.3, wall: 0xece4d6, accent: 0xb08f6c, stone: 0x857a6d, frame: 0x3d3a37, glass: 0x4d6470, balcony: 'framed', group: 2, gap: 2 },
    { name: 'banded', bay: 3.3, pier: 0, band: 0.92, proud: 0.14, panel: 0.42, wall: 0xf0eeea, accent: 0xc4ad8d, stone: 0x6f6963, frame: 0x45474a, glass: 0x4a6573, balcony: 'long', group: 4, gap: 1 },
    { name: 'deep grid', bay: 3.7, pier: 0.62, band: 0.7, panel: 0.36, wall: 0xe6d9c5, accent: 0xa9825f, stone: 0x6b6259, frame: 0x37312c, glass: 0x50636b, balcony: 'framed', group: 2, gap: 2 },
  ],
  hotel: [{ name: 'hotel', bay: 3.8, pier: 0.34, band: 0.6, panel: 0.26, wall: 0xe9e2da, accent: 0x8d7a6a, stone: 0x57504a, frame: 0x3b3735, glass: 0x4c5f70, balcony: 'framed', group: 1, gap: 1 }],
  office: [{ name: 'office', bay: 1.5, pier: 0.16, proud: 0.12, band: 0.5, panel: 0, wall: 0xd5d9dc, accent: 0x7f8a92, stone: 0x565c61, frame: 0x50585e, glass: 0x466276 }],
  retail: [{ name: 'shopfront', bay: 5, pier: 0.7, band: 0.95, panel: 0, wall: 0xe4ddd3, accent: 0x9a7b5f, stone: 0x5f5750, frame: 0x33312f, glass: 0x5d7178 }],
  parking: [{ name: 'screened', bay: 1.2, pier: 0.2, band: 1.1, panel: 0, wall: 0xcfccc6, accent: 0x9a968e, stone: 0x7a766f, frame: 0x55534f, glass: 0x3c4143, dark: true }],
};
/** One of the styles for this use, always the same one for the same building. */
export function styleOf(m) { const list = STYLES[m.use]; return list ? list[steady(m.id ?? 'building') % list.length] : null; }

/** Straight or gently curving stretches of a ring between real corners: {len, at(s) -> {p, d, o}} with o pointing out. */
export function facadeRuns(ring, outward) {
  const n = ring.length, seg = [];
  for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > 0.02) seg.push({ a, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], len }); }
  const turn = (p, q) => Math.abs(Math.atan2(p.d[0] * q.d[1] - p.d[1] * q.d[0], p.d[0] * q.d[0] + p.d[1] * q.d[1]));
  let first = seg.findIndex((s, i) => turn(seg[(i - 1 + seg.length) % seg.length], s) > 0.42); if (first < 0) first = 0;
  const runs = []; let cur = null;
  for (let k = 0; k < seg.length; k++) { const s = seg[(first + k) % seg.length]; if (!cur || (k && turn(cur.at(-1), s) > 0.42)) runs.push(cur = [s]); else cur.push(s); }
  return runs.map((parts) => ({
    len: parts.reduce((t, s) => t + s.len, 0), straight: parts.length === 1,
    at(x) { let r = Math.max(0, x), s = parts[0]; for (const q of parts) { s = q; if (r <= q.len) break; r -= q.len; } r = Math.min(r, s.len); return { p: [s.a[0] + s.d[0] * r, s.a[1] + s.d[1] * r], d: s.d, o: [outward * s.d[1], -outward * s.d[0]] }; },
  }));
}

/** What other parts of the design a facade piece must keep clear of. */
const blocked = (others, m, p, y0, y1) => others.some((o) => o !== m && (o.base || 0) < y1 && massTop(o) > y0 && o.shapes.some((s) => P.inShape(p, s))) || m.shapes.some((s) => P.inShape(p, s));

/**
 * The facade of one building. opts: {clip, selected, others, door: {at, out}, garage: {at, out, w}, plain}
 * plain leaves out the small parts when many buildings are on the plot. Returns [] when the use has no facade.
 */
export function buildFacade(m, opts = {}) {
  const S = styleOf(m); if (!S || !m.shapes?.length || !(m.floors > 0)) return [];
  const { clip = null, selected = false, others = [m], door = null, garage = null, plain = false } = opts, out = [];
  const glow = selected ? { emissive: 0x203a78, emissiveIntensity: 0.42 } : {}, cut = { clippingPlanes: clip, clipShadows: true, side: clip ? THREE.DoubleSide : THREE.FrontSide };
  const lit = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...cut, ...glow, ...extra });
  const wall = new THREE.Color(S.wall); if (m.use !== 'residential') wall.lerp(new THREE.Color(USES[m.use].color), 0.14);
  const top = (m.base || 0) + bodyHeight(m), base = m.base || 0, onGround = base < 0.6 && m.use !== 'parking', levels = Array.from({ length: m.floors + 1 }, (_, k) => (k < m.floors ? floorBase(m, k) : top));
  const lobbyTop = onGround && m.floors > 1 ? levels[1] : base, rand = randomFrom(steady(`${m.id}/panes`));
  const list = { pier: [], stone: [], panel: [], bar: [], slab: [], rail: [], fin: [], curtain: [] };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  const put = (to, at, off, y0, y1, w, d, color) => { Q.setFromAxisAngle(UP, Math.atan2(at.d[1], at.d[0])); const x = { matrix: M.clone().compose(V(at.p[0] + at.o[0] * off, at.p[1] + at.o[1] * off, (y0 + y1) / 2), Q, new THREE.Vector3(w, y1 - y0, d)) }; if (color) x.color = color; list[to].push(x); };
  const near = (at, spot, w) => spot && Math.hypot(at.p[0] - spot.at[0], at.p[1] - spot.at[1]) < w && at.o[0] * spot.out[0] + at.o[1] * spot.out[1] > 0.9;
  const body = [];
  for (const s of m.shapes) {
    const inner = P.offset([s], -RECESS); if (!inner.length || P.regionArea(inner) < 0.4 * P.shapeArea(s)) return [];
    // the glass line, set back from the wall face
    for (const q of inner) { const g = new THREE.ExtrudeGeometry(shapeOf(q), { depth: top - base - 0.06, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, base, 0); const k = new THREE.Mesh(g, [lit(0xd9d5cc), glassMaterial(S.glass, S.dark ? 0.03 : 0.42, { ...cut, ...glow })]); k.castShadow = k.receiveShadow = true; body.push(unpickable(k)); }
    // floor edges: one ring of wall repeated at every level
    const ring = P.difference(S.proud && !S.dark ? P.offset([s], S.proud) : [s], inner), band = new Solids().slab(ring, 0, 1, 0xffffff), rows = [];
    levels.forEach((y, k) => {
      if (k === 0) { rows.push([y, y + 0.28, onGround ? S.stone : wall]); return; }
      const first = k === 1 && lobbyTop > base, last = k === m.floors, h = Math.min(S.band * (first ? 1.35 : 1), (y - levels[k - 1]) * 0.45);
      rows.push([last ? y - h * 0.8 : y - h * 0.62, last ? y : y + (S.dark ? h * 0.38 : h * 0.38), first ? S.accent : wall]);
    });
    const mesh = instances(band.geometry(), lit(0xffffff), rows.map(([y0, y1, c]) => ({ matrix: new THREE.Matrix4().makeScale(1, y1 - y0, 1).setPosition(0, y0, 0), color: new THREE.Color(c) }))); mesh.frustumCulled = false; body.push(mesh);
    const rings = [s.outer, ...(s.holes || [])];
    rings.forEach((r, ri) => {
      const outward = (P.area2(r) > 0 ? 1 : -1) * (ri ? -1 : 1);
      facadeRuns(r, outward).forEach((run, runNo) => {
        const n = Math.floor((run.len - 1.1) / S.bay), side = n > 0 ? (run.len - n * S.bay) / 2 : run.len / 2, mid = -RECESS / 2;
        if (n < 1) { for (let x = 0; x < run.len - 0.05; x += 1) { const w = Math.min(1, run.len - x); put('pier', run.at(x + w / 2), mid, base, top, w + 0.02, RECESS); } return; }
        // solid corners; ground floor in stone
        for (const x of [side / 2, run.len - side / 2]) { const at = run.at(x); put('pier', at, mid, lobbyTop, top, side, RECESS); if (lobbyTop > base) put('stone', at, mid, base, lobbyTop, side, RECESS); }
        const G = S.group || 1, cycle = G + (S.gap || 0), slots = Math.max(1, Math.floor((n + (S.gap || 0)) / cycle)), lead = Math.floor((n - (slots * cycle - (S.gap || 0))) / 2);
        const inGroup = (i) => S.balcony && n >= G + 1 && i >= lead && (i - lead) % cycle < G && Math.floor((i - lead) / cycle) < slots;
        for (let i = 0; i <= n; i++) {
          const at = run.at(side + i * S.bay), edge = i === 0 || i === n;
          if (S.pier && !edge && !(inGroup(i) && inGroup(i - 1) && (i - lead) % cycle)) put('pier', at, mid + (S.proud || 0) / 2, lobbyTop, top, S.pier, RECESS + (S.proud || 0));
          if (lobbyTop > base && !edge && i % (S.bay < 2.5 ? 3 : 1) === 0 && !near(at, door, 2.6) && !near(at, garage, (garage?.w || 0) / 2 + 0.3)) put('stone', at, mid, base, lobbyTop, Math.max(0.55, S.pier), RECESS);
        }
        for (let i = 0; i < n; i++) {
          const x0 = side + i * S.bay, at = run.at(x0 + S.bay / 2), bal = inGroup(i), flip = (i + runNo) % 2 ? 1 : -1, wide = S.bay - S.pier;
          const panel = S.panel && !bal ? wide * S.panel : 0, open = wide - panel, centre = x0 + S.bay / 2 + flip * panel / 2;
          if (panel) put('panel', run.at(x0 + S.bay / 2 - flip * open / 2), -RECESS * 0.62, lobbyTop, top, panel, RECESS * 0.5);
          if (!plain && !S.dark && S.bay > 2.5) { put('bar', run.at(centre + open * 0.14), -RECESS + 0.04, base, top, 0.07, 0.09); put('bar', run.at(centre - flip * (open / 2 - 0.04)), -RECESS + 0.05, lobbyTop, top, 0.08, 0.12); }
          // some homes have a curtain or blind drawn: a pale pane behind the glass line
          if (!plain && S.bay > 2.5 && m.use !== 'retail') for (let k = lobbyTop > base ? 1 : 0; k < m.floors; k++) { const u = rand(), v = rand(); if (u < 0.36 && list.curtain.length < 5000) { const w = open * (0.24 + 0.24 * v), h = levels[k + 1] - levels[k]; put('curtain', run.at(centre + (u < 0.18 ? -1 : 1) * (open - w) / 2 * 0.94), -RECESS + 0.015, levels[k] + 0.12, levels[k] + h - 0.18, w, 0.03, new THREE.Color(v < 0.5 ? 0x9fa7a6 : v < 0.8 ? 0xb5ab99 : 0x7f8f97)); } }
        }
        if (S.balcony && n >= G + 1) for (let g = 0; g < slots; g++) {
          const i0 = lead + g * cycle; if (i0 + G > n) continue;
          const xm = side + (i0 + G / 2) * S.bay, at = run.at(xm), W0 = G * S.bay - (S.balcony === 'long' ? 0.3 : 0.06), depth = 1.3, w = run.straight ? W0 : Math.min(W0, S.bay);
          const y0 = lobbyTop > base ? lobbyTop : levels[Math.min(1, m.floors)];
          if (y0 >= top || [-w / 2, 0, w / 2].some((t) => blocked(others, m, [at.p[0] + at.o[0] * 1.9 + at.d[0] * t, at.p[1] + at.o[1] * 1.9 + at.d[1] * t], y0, top))) continue;
          for (let k = 0; k < m.floors; k++) { const y = levels[k]; if (y < y0 - 0.01) continue; put('slab', at, depth / 2, y - 0.2, y + 0.04, w, depth); put('rail', at, depth - 0.05, y + 0.1, y + 1.12, w - 0.2, 0.04); if (!plain) put('bar', at, depth - 0.05, y + 1.1, y + 1.16, w - 0.12, 0.08); }
          if (S.balcony === 'framed') {
            for (const t of [-1, 1]) put('fin', { ...at, p: [at.p[0] + at.d[0] * t * w / 2, at.p[1] + at.d[1] * t * w / 2] }, (depth + 0.12) / 2, y0 - 0.2, top, 0.2, depth + 0.12);
            put('fin', at, (depth + 0.12) / 2, top - 0.2, top + 0.06, w + 0.2, depth + 0.12);
          } else put('slab', at, depth / 2, top - 0.2, top, w, depth);
        }
      });
    });
  }
  const box = () => new THREE.BoxGeometry(1, 1, 1), add = (key, material, shadow = {}) => { if (list[key].length) out.push(instances(box(), material, list[key], shadow)); else material.dispose(); };
  out.push(...body);
  add('pier', lit(wall)); add('stone', lit(S.stone)); add('panel', lit(S.accent)); add('bar', lit(S.frame), { cast: false });
  add('curtain', lit(0xffffff), { cast: false }); add('slab', lit(0xf4f1ec)); add('fin', lit(wall));
  add('rail', new THREE.MeshLambertMaterial({ name: 'glass rail', color: 0xa9c0c6, transparent: true, opacity: 0.42, depthWrite: false, ...cut, side: THREE.DoubleSide, ...glow }), { cast: false });
  if (onGround && door) out.push(entrance(S, door, Math.min(m.floors > 1 ? levels[1] - base : 3.2, 4.6) - 0.3, base, cut, glow));
  if (garage) out.push(garageDoor(S, garage, base, cut));
  return out;
}

/** Lobby: a lit recess with double doors, a stone frame and a canopy. */
function entrance(S, door, h, base, cut, glow) {
  const a = Math.atan2(door.out[0], -door.out[1]), k = new Solids(), t = [Math.cos(a), Math.sin(a)];
  const at = (along, off) => [door.at[0] + t[0] * along + door.out[0] * off, door.at[1] + t[1] * along + door.out[1] * off];
  const bx = (along, off, h0, h1, w, d, c) => k.box(...at(along, off), base + h0, base + h1, w, d, a, c);
  bx(0, -0.24, 0, h, 4.8, 0.2, 0xf3d8a8);                                                   // warm light from inside
  for (const s of [-1.6, -0.02, 1.6]) bx(s, -0.1, 0, h, 0.09, 0.1, S.frame);
  bx(0, -0.1, 2.35, 2.45, 4.8, 0.1, S.frame);
  for (const s of [-2.6, 2.6]) bx(s, 0.06, 0, h + 0.05, 0.5, 0.75, S.accent);
  bx(0, 1.05, h - 0.02, h + 0.24, 6.2, 2.7, S.accent); bx(0, 1.05, h - 0.08, h - 0.02, 5.6, 2.3, 0xf6ead2);
  bx(0, 1.3, 0, 0.05, 6.2, 2.6, 0xcfc6b8);
  return k.mesh({ ...cut, ...glow, emissive: 0x2a2114, emissiveIntensity: 0.35 });
}
export function garageDoor(S, g, base, cut) {
  const a = Math.atan2(g.out[0], -g.out[1]), k = new Solids(), t = [Math.cos(a), Math.sin(a)], at = (s, off) => [g.at[0] + t[0] * s + g.out[0] * off, g.at[1] + t[1] * s + g.out[1] * off];
  k.box(...at(0, -0.1), base, base + 2.75, g.w, 0.36, a, 0x2b2c2d); k.box(...at(0, 0.1), base + 2.7, base + 3.0, g.w + 0.7, 0.8, a, S.accent);
  for (const s of [-1, 1]) k.box(...at(s * (g.w / 2 + 0.18), 0.05), base, base + 2.8, 0.36, 0.7, a, S.stone);
  return k.mesh(cut);
}

/**
 * The roof of one building: parapet, stair and lift overrun above the design's own cores, plant behind a screen, solar
 * panels and a terrace. covered = parts built over (they stay clear); garden = the design has a roof garden here.
 */
export function buildRoof(m, { clip = null, cores = [], covered = [], garden = false, plain = false, terrace = m.use === 'residential' || m.use === 'hotel', parapet = true, look = null, plant = true } = {}) {
  const S = look || styleOf(m) || STYLES.residential[0], top = (m.base || 0) + bodyHeight(m), k = new Solids(), panels = new Solids(), wood = new Solids(), out = [];
  const roof = covered.length ? P.difference(m.shapes, covered) : m.shapes; if (P.regionArea(roof) < 12) return out;
  const cut = { clippingPlanes: clip, clipShadows: true }, wall = new THREE.Color(S.wall);
  const outer = P.offset(roof, S.proud || 0.02), inner = P.offset(roof, -0.28);
  if (parapet) { k.slab(P.difference(outer, inner), top - 0.02, top + 0.95, wall); k.slab(P.difference(P.offset(outer, 0.06), P.offset(inner, -0.05)), top + 0.95, top + 1.05, S.frame); }
  if (!garden) for (const s of inner) { const g = new THREE.ShapeGeometry(shapeOf(s)); g.rotateX(-Math.PI / 2); const f = unpickable(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xd8d4cb, map: groundTexture('gravel'), ...cut }))); f.position.y = top + 0.03; f.receiveShadow = true; out.push(f); }
  let free = P.offset(roof, -1.6);
  const long = P.mrr(P.regionPts(roof)), ang = long.angle, u = [Math.cos(ang), Math.sin(ang)], v = [-u[1], u[0]], keep = [];
  // stair and lift overrun, where the design has its cores (or at the middle while it has none)
  const c0 = P.regionCentroid(roof), spots = cores.length ? cores : P.regionArea(roof) > 90 && P.inRegion(c0, free) ? [P.orientedRect(c0, 6, 4, ang)] : [];
  for (const c of spots) { const part = P.intersect([c], P.offset(roof, -0.5)); if (P.regionArea(part) < 4) continue; k.slab(part, top, top + 2.7, look ? wall : 0xe3ddd2); k.slab(P.offset(part, 0.18), top + 2.7, top + 2.88, S.frame); keep.push(...P.offset(part, 1.1)); }
  if (keep.length) free = P.difference(free, keep);
  const fits = (p, w, d) => [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].every(([a, b]) => P.inRegion([p[0] + u[0] * a * w / 2 + v[0] * b * d / 2, p[1] + u[1] * a * w / 2 + v[1] * b * d / 2], free));
  const take = (p, w, d) => { free = P.difference(free, [P.orientedRect(p, w, d, ang)]); };
  const search = (w, d, from) => {      // the nearest free spot that takes a w x d rectangle
    if (!free.length) return null;
    const b = P.bbox(P.regionPts(free)), list = [];
    for (let i = 0; i <= 26; i++) for (let j = 0; j <= 26; j++) { const p = [b.x0 + b.w * i / 26, b.y0 + b.h * j / 26]; list.push([Math.hypot(p[0] - from[0], p[1] - from[1]), p]); }
    return list.sort((p, q) => p[0] - q[0]).find(([, p]) => P.inRegion(p, free) && fits(p, w, d))?.[1] || null;
  };
  const area = P.regionArea(roof), heart = spots[0] ? P.regionCentroid([spots[0]]) : c0;
  // cooling plant behind a louvred screen
  if (plant && !garden && area > 160 && !S.dark) {
    const big = area > 700, w = big ? 10 : 6, d = big ? 5 : 3.6, p = search(w + 1, d + 1, heart);
    if (p) {
      take(p, w + 1, d + 1); const at = (a, b) => [p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b];
      for (let i = 0; i < (big ? 4 : 2); i++) for (const b of big ? [-1.1, 1.1] : [0]) { const q = at((i - (big ? 1.5 : 0.5)) * 2.3, b); k.box(...q, top + 0.15, top + 1.55, 1.8, 1.6, ang, 0xc9cccd); k.box(...q, top + 1.55, top + 1.62, 1.2, 1.2, ang, 0x5b6063); }
      for (const [a, b, ww, dd] of [[0, d / 2, w, 0.1], [0, -d / 2, w, 0.1], [w / 2, 0, 0.1, d], [-w / 2, 0, 0.1, d]]) for (let y = 0; y < 5; y++) k.box(...at(a, b), top + 0.35 + y * 0.32, top + 0.55 + y * 0.32, ww, dd, ang, S.accent);
    }
  }
  // terrace with a pergola and planters
  if (terrace && !garden && area > 260) {
    const w = area > 700 ? 12 : 8, d = 6, far = [c0[0] * 2 - heart[0], c0[1] * 2 - heart[1]], p = search(w, d, far);
    if (p) {
      take(p, w + 1, d + 1); const at = (a, b) => [p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b];
      wood.box(...p, top + 0.05, top + 0.16, w, d, ang, 0xb48e67);
      for (const a of [-w / 4 - 1.6, -w / 4 + 1.6]) for (const b of [-2, 2]) k.box(...at(a, b), top + 0.1, top + 2.65, 0.14, 0.14, ang, S.frame);
      for (let i = 0; i < 9; i++) k.box(...at(-w / 4 - 1.8 + i * 0.45, 0), top + 2.65, top + 2.8, 0.1, 4.6, ang, 0xcdb08b);
      for (const b of [-1, 1]) { k.box(...at(w / 5, b * (d / 2 - 0.5)), top + 0.1, top + 0.65, w * 0.45, 0.7, ang, 0xe6dfd3); k.box(...at(w / 5, b * (d / 2 - 0.5)), top + 0.65, top + 1.15, w * 0.43, 0.55, ang, 0x6f8f56); }
      for (const a of [0.5, 2.4]) k.box(...at(w / 6 + a - 1, 0), top + 0.16, top + 0.5, 0.75, 1.9, ang, 0xf3eee4);
    }
  }
  // solar panels in rows, tilted toward the south
  if (!garden && area > 120 && !S.dark) {
    const b = P.bbox(P.regionPts(roof)), W = 4.2, pitch = 2.9, most = plain ? 40 : 160; let n = 0;
    const room = P.offset(free, -0.4);
    for (let y = b.y0 + 1.5; y < b.y1 && n < most; y += pitch) for (let x = b.x0 + 2.4; x < b.x1 && n < most; x += W + 0.35) {
      if (![[-W / 2, -0.8], [W / 2, -0.8], [W / 2, 0.8], [-W / 2, 0.8], [0, 0]].every((q) => P.inRegion([x + q[0], y + q[1]], room))) continue;
      panels.box(x, y, top + 0.52, top + 0.58, W, 1.7, 0, 0x26364a, 0.3); n++;
    }
  }
  for (const [s, o] of [[k, {}], [wood, { map: null }], [panels, { envMap: null }]]) if (!s.empty) out.push(s.mesh({ ...cut, ...o }));
  return out;
}
