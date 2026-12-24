// Internal walls for the IFC export, read from a floor layout.
//
// Two sources. Where the layout leaves a thin strip between neighbours (its wall allowance), the strip itself is the
// wall, in its real place and width. Where two spaces touch directly, their shared edge becomes a wall centred on
// it: cores first, then homes, then corridors, each later edge keeping only the parts no earlier wall covers. Edges
// on the edge of the floor plate are left out (the facade wall is exported separately). Each wall is classed by what
// lies either side: a core (core wall), the corridor (corridor wall), otherwise homes (party wall).
// Concept walls: no junction clean-up.
import * as P from './poly.js';

export const WALL_KINDS = {
  core: { label: 'Core wall', thickness: 0.25, loadBearing: true, material: 'Concrete (concept)', predefined: 'SHEAR' },
  party: { label: 'Party wall', thickness: 0.2, loadBearing: false, material: 'Blockwork (concept)', predefined: 'PARTITIONING' },
  corridor: { label: 'Corridor wall', thickness: 0.2, loadBearing: false, material: 'Blockwork (concept)', predefined: 'PARTITIONING' },
};
const MIN_PIECE = 0.3, ON_LINE = 0.06, ANGLE = Math.sin(1.5 * Math.PI / 180), PROBE = 0.35, CLOSE = 0.4, GAP_MAX = 0.7, GAP_MIN_LEN = 0.8;

const shapesOf = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter((s) => s && s.outer && s.outer.length >= 3);
const rings = (s) => [s.outer, ...(s.holes || [])];
function edges(shapes) {
  const out = [];
  for (const s of shapes) for (const r of rings(s)) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= MIN_PIECE) out.push([a, b]);
  }
  return out;
}
// parts of a→b not covered by any collinear segment in `cover`
function uncovered(a, b, cover) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const cut = [];
  for (const [c, e] of cover) {
    const l2 = Math.hypot(e[0] - c[0], e[1] - c[1]); if (l2 < 1e-6) continue;
    const cross = Math.abs(d[0] * (e[1] - c[1]) - d[1] * (e[0] - c[0])) / l2;
    if (cross > ANGLE) continue;
    const off = Math.abs(-d[1] * (c[0] - a[0]) + d[0] * (c[1] - a[1]));
    if (off > ON_LINE) continue;
    const t1 = d[0] * (c[0] - a[0]) + d[1] * (c[1] - a[1]), t2 = d[0] * (e[0] - a[0]) + d[1] * (e[1] - a[1]);
    const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(len, Math.max(t1, t2));
    if (hi > lo) cut.push([lo, hi]);
  }
  cut.sort((p, q) => p[0] - q[0]);
  const free = []; let t = 0;
  for (const [lo, hi] of cut) { if (lo > t) free.push([t, lo]); t = Math.max(t, hi); }
  if (t < len) free.push([t, len]);
  return free.filter(([lo, hi]) => hi - lo >= MIN_PIECE).map(([lo, hi]) => [[a[0] + d[0] * lo, a[1] + d[1] * lo], [a[0] + d[0] * hi, a[1] + d[1] * hi]]);
}

export function internalWalls(L) {
  const units = (L?.planUnits && !L.house ? L.planUnits : L?.units || []).flatMap((u) => shapesOf(u.shape)), cores = shapesOf(L?.cores), corridor = shapesOf(L?.corridor);
  if (!units.length && !cores.length) return [];
  // plate: everything on the floor, gaps between neighbours closed
  const spaces = P.unionAll([...units, ...cores, ...corridor].map((s) => [s]));
  const plate = P.offset(P.offset(spaces, CLOSE), -CLOSE);
  const cover = edges(plate), walls = [];
  const side = (a, b) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const probe = (k) => [m[0] + n[0] * PROBE * k, m[1] + n[1] * PROBE * k];
    const hit = (p) => (cores.some((s) => P.inShape(p, s)) ? 'core' : units.some((s) => P.inShape(p, s)) ? 'home' : corridor.some((s) => P.inShape(p, s)) ? 'corridor' : P.inRegion(p, plate) ? 'void' : null);
    return [hit(probe(1)), hit(probe(-1))];
  };
  const kindOf = (s, source) => (source === 'core' || s.includes('core') ? 'core' : s.includes('corridor') ? 'corridor' : 'party');
  // 1. strips the layout left between spaces
  const gaps = [];
  for (const g of P.difference(plate, spaces)) {
    if (P.shapeArea(g) < 0.15) continue;
    const k = P.mrr(g.outer), long = Math.max(k.w, k.d), thin = Math.min(k.w, k.d);
    if (thin > GAP_MAX || long < GAP_MIN_LEN) continue;
    const ang = k.w >= k.d ? k.angle : k.angle + Math.PI / 2, dir = [Math.cos(ang), Math.sin(ang)], n = [-dir[1], dir[0]];
    const reach = thin / 2 + PROBE;
    const hit = (p) => (cores.some((s) => P.inShape(p, s)) ? 'core' : units.some((s) => P.inShape(p, s)) ? 'home' : corridor.some((s) => P.inShape(p, s)) ? 'corridor' : null);
    const s = [hit([k.c[0] + n[0] * reach, k.c[1] + n[1] * reach]), hit([k.c[0] - n[0] * reach, k.c[1] - n[1] * reach])];
    if (!s[0] && !s[1]) continue;
    const kind = kindOf(s.filter(Boolean));
    const a = [k.c[0] - dir[0] * long / 2, k.c[1] - dir[1] * long / 2], b = [k.c[0] + dir[0] * long / 2, k.c[1] + dir[1] * long / 2];
    gaps.push({ ...WALL_KINDS[kind], a, b, kind, thickness: Math.round(Math.min(thin, P.shapeArea(g) / long) * 1000) / 1000, length: long, outline: P.ccw(g.outer) });
    // the spaces' edges along the strip are now covered
    for (const r of rings(g)) for (let i = 0; i < r.length; i++) cover.push([r[i], r[(i + 1) % r.length]]);
  }
  // 2. edges where two spaces touch directly
  const add = (source, list) => {
    for (const [a, b] of list) for (const [p, q] of uncovered(a, b, cover)) {
      const s = side(p, q);
      if (!s[0] || !s[1] || s.includes('void')) continue; // the facade, or a strip handled above
      const kind = kindOf(s, source);
      walls.push({ a: p, b: q, kind, ...WALL_KINDS[kind] });
      cover.push([p, q]);
    }
  };
  add('core', edges(cores));
  add('home', edges(units));
  add('corridor', edges(corridor));
  return [...gaps, ...walls.map((w) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = [-(w.b[1] - w.a[1]) / len * w.thickness / 2, (w.b[0] - w.a[0]) / len * w.thickness / 2];
    return { ...w, length: len, outline: [[w.a[0] + n[0], w.a[1] + n[1]], [w.b[0] + n[0], w.b[1] + n[1]], [w.b[0] - n[0], w.b[1] - n[1]], [w.a[0] - n[0], w.a[1] - n[1]]] };
  })];
}
