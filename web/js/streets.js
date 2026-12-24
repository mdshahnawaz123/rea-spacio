// Streets of a design as data: a line on the ground and the strips across it, from the left side to the right side as you walk
// from the first point. alt.streets = [{ id, name, type, points: [[x, y]...], curved, bands: [{ kind, w, every?, species? }] }].
// Everything else (surfaces, trees, parking bays, lane lines, figures) is worked out from that. The widths of the types below
// are our own starting points to change, not a road authority standard.
import * as P from './poly.js';

/** kind -> landscape surface it counts as, look in the view and on the site plan; `over`: which one stays on top where streets cross. */
export const BANDS = Object.freeze({
  plant: { surface: 'planting', tone: 0x9aa678, css: '#9fb27c', over: 1, w: 2 },
  walk: { surface: 'paving', tone: 0xe0d8ca, css: '#e4ddd0', over: 2, w: 2 },
  parking: { surface: 'road', tone: 0x8c9194, css: '#c2c6c9', over: 3, w: 2.5 },
  bike: { surface: 'road', tone: 0xb0695a, css: '#d9a79b', over: 4, w: 2 },
  shared: { surface: 'paving', tone: 0xcbbfa9, css: '#d5cab6', over: 5, w: 5.5 },
  lane: { surface: 'road', tone: 0x6d7275, css: '#a9aeb1', over: 6, w: 3.3 },
});
const b = (kind, w, more = {}) => ({ kind, w, ...more }), tree = (every = 8, species = 'ghaf') => ({ every, species });
export const STREET_TYPES = Object.freeze({
  sikka: [b('plant', 1.2, tree(6, 'sidr')), b('walk', 3.6), b('plant', 1.2, tree(6, 'sidr'))],
  shared: [b('walk', 1.5), b('shared', 6), b('plant', 1.5, tree(9, 'sidr'))],
  villa: [b('walk', 2), b('lane', 3.3), b('lane', 3.3), b('parking', 2.5), b('plant', 1.6, tree(9)), b('walk', 2)],
  homes: [b('walk', 2.4), b('plant', 1.6, tree()), b('parking', 2.5), b('lane', 3.3), b('lane', 3.3), b('parking', 2.5), b('plant', 1.6, tree()), b('walk', 2.4)],
  shops: [b('walk', 4.5), b('plant', 1.6, tree(8, 'date_palm')), b('parking', 2.5), b('lane', 3.3), b('lane', 3.3), b('plant', 1.6, tree(8, 'date_palm')), b('walk', 4.5)],
  collector: [b('walk', 2.4), b('bike', 2), b('plant', 2, tree()), b('lane', 3.5), b('lane', 3.5), b('plant', 4, tree(9, 'date_palm')), b('lane', 3.5), b('lane', 3.5), b('plant', 2, tree()), b('bike', 2), b('walk', 2.4)],
  promenade: [b('walk', 5), b('plant', 3, tree(8, 'ghaf')), b('bike', 3), b('plant', 3, tree(8, 'date_palm'))],
});
export const LIMITS = Object.freeze({ w: [0.5, 30], every: [3, 50], streets: 40, points: 60, bands: 20 });
const fin = (v) => typeof v === 'number' && Number.isFinite(v), uid = () => Math.random().toString(36).slice(2, 10), r2 = (v) => Math.round(v * 100) / 100;
export const streetWidth = (s) => s.bands.reduce((t, q) => t + q.w, 0);

/** Why a street cannot be used, or ''. */
export function streetIssue(s) {
  if (!s || !Array.isArray(s.points) || s.points.length < 2 || s.points.length > LIMITS.points || s.points.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(fin))) return 'Click at least 2 points for the street.';
  if (s.points.every((p) => Math.hypot(p[0] - s.points[0][0], p[1] - s.points[0][1]) < 1)) return 'The street is too short.';
  if (!Array.isArray(s.bands) || !s.bands.length || s.bands.length > LIMITS.bands) return 'A street needs 1 to 20 strips.';
  for (const q of s.bands) { if (!Object.hasOwn(BANDS, q?.kind)) return 'Unknown street strip.'; if (!fin(q.w) || q.w < LIMITS.w[0] || q.w > LIMITS.w[1]) return 'A strip is 0.5 to 30 m wide.'; if (q.every != null && (!fin(q.every) || q.every < LIMITS.every[0] || q.every > LIMITS.every[1])) return 'Trees stand 3 to 50 m apart.'; }
  return '';
}
export function makeStreet(points, type, name = '') {
  const s = { id: uid(), name, type, curved: true, points: points.map((p) => [r2(p[0]), r2(p[1])]).filter((p, i, r) => !i || Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) > 0.5), bands: structuredClone(STREET_TYPES[type]) };
  const e = streetIssue(s); if (e) throw new Error(e); return s;
}
export const usable = (alt) => (alt?.streets || []).filter((s) => !streetIssue(s));

/** The middle line with the direction across it (to the right) at every step: [{ p, n, d }], d in metres from the start. */
export function streetLine(s) {
  const q = s.points, pts = [];
  if (!s.curved || q.length < 3) q.forEach((p, i) => { if (i) { const a = q[i - 1], L = Math.hypot(p[0] - a[0], p[1] - a[1]), k = Math.max(1, Math.ceil(L / 4)); for (let j = 1; j <= k; j++) pts.push([a[0] + (p[0] - a[0]) * j / k, a[1] + (p[1] - a[1]) * j / k]); } else pts.push(p); });
  else {      // a smooth curve through every point (centripetal Catmull-Rom, which makes no loops between points)
    const at = (i) => (i < 0 ? [2 * q[0][0] - q[1][0], 2 * q[0][1] - q[1][1]] : i >= q.length ? [2 * q.at(-1)[0] - q.at(-2)[0], 2 * q.at(-1)[1] - q.at(-2)[1]] : q[i]), gap = (a, c) => Math.max(1e-3, Math.sqrt(Math.hypot(c[0] - a[0], c[1] - a[1])));
    const mix = (a, c, ta, tc, t) => [0, 1].map((k) => (a[k] * (tc - t) + c[k] * (t - ta)) / (tc - ta));
    pts.push(q[0]);
    for (let i = 0; i + 1 < q.length; i++) { const [a, c, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t0 = 0, t1 = gap(a, c), t2 = t1 + gap(c, d), t3 = t2 + gap(d, e), k = Math.max(2, Math.ceil(Math.hypot(d[0] - c[0], d[1] - c[1]) / 2)); for (let j = 1; j <= k; j++) { const t = t1 + (t2 - t1) * j / k, A1 = mix(a, c, t0, t1, t), A2 = mix(c, d, t1, t2, t), A3 = mix(d, e, t2, t3, t); pts.push(mix(mix(A1, A2, t0, t2, t), mix(A2, A3, t1, t3, t), t1, t2, t)); } }
  }
  let d = 0; const dir = (a, c) => { const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / L, (c[1] - a[1]) / L]; };
  return pts.map((p, i) => {
    if (i) d += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const u = i ? dir(pts[i - 1], p) : dir(p, pts[1]), v = i + 1 < pts.length ? dir(p, pts[i + 1]) : u, m = [u[0] + v[0], u[1] + v[1]], L = Math.hypot(...m) || 1, k = Math.min(2, 1 / Math.max(0.5, (m[0] * u[0] + m[1] * u[1]) / L));
    return { p, n: [(m[1] / L) * k, (-m[0] / L) * k], d };
  });
}
export const streetLength = (s) => streetLine(s).at(-1).d;
/** Point, across direction (unit) and heading at `d` metres along a line of streetLine. */
export function alongLine(line, d) {
  let i = 1; while (i < line.length - 1 && line[i].d < d) i++; const a = line[i - 1], c = line[i], L = c.d - a.d || 1, t = Math.max(0, Math.min(1, (d - a.d) / L)), u = [(c.p[0] - a.p[0]) / L, (c.p[1] - a.p[1]) / L];
  return { p: [a.p[0] + (c.p[0] - a.p[0]) * t, a.p[1] + (c.p[1] - a.p[1]) * t], n: [u[1], -u[0]], angle: Math.atan2(u[1], u[0]) };
}
function strip(line, o0, o1) {
  const at = (q, o) => [q.p[0] + q.n[0] * o, q.p[1] + q.n[1] * o], ring = [...line.map((q) => at(q, o0)), ...line.slice().reverse().map((q) => at(q, o1))]; let folded = false;
  const quads = line.slice(1).map((q, i) => { const r = [at(line[i], o0), at(q, o0), at(q, o1), at(line[i], o1)]; if (!(P.area2(r) < 0) || !P.isSimple(r)) folded = true; return [{ outer: P.ccw(r), holes: [] }]; });
  return !folded && P.isSimple(ring) ? [{ outer: P.ccw(ring), holes: [] }] : P.unionAll(quads).filter((q) => P.shapeArea(q) > 0.05);
}
const kept = new Map();
/** { line, length, width, bands: [{ i, kind, w, from, to, region }] } of one street; from and to are metres right of the middle line. */
export function streetShape(s) {
  const key = JSON.stringify([s.points, s.curved, s.bands]); let r = kept.get(key); if (r) return r;
  const line = streetLine(s), width = streetWidth(s); let o = -width / 2;
  r = { line, length: line.at(-1).d, width, bands: s.bands.map((q, i) => { const from = o; o += q.w; return { i, ...q, from, to: o, region: strip(line, from, o) }; }) };
  if (kept.size > 120) kept.clear(); kept.set(key, r); return r;
}

/** The strips as landscape surfaces, lowest first, so where streets cross the traffic lanes run through. */
export function streetZones(alt) {
  return usable(alt).flatMap((s) => streetShape(s).bands.flatMap((q) => q.region.map((shape, k) => ({ id: `${s.id}:${q.i}:${k}`, kind: BANDS[q.kind].surface, level: 'ground', shape, street: s.id, band: q.kind, order: BANDS[q.kind].over })))).sort((a, c) => a.order - c.order);
}
/** Street trees: in the middle of the planted strips, clear of the traffic of every other street. */
export function streetTrees(alt, canopyOf = () => 6) {
  const list = usable(alt), out = [];
  for (const s of list) {
    const G = streetShape(s), others = list.filter((o) => o !== s).flatMap((o) => streetShape(o).bands.filter((q) => q.kind !== 'plant' && q.kind !== 'walk').flatMap((q) => q.region));
    for (const q of G.bands) if (q.kind === 'plant' && q.every) for (let d = Math.min(3, G.length / 2), k = 0; d < G.length - 1; d += q.every, k++) {
      const { p, n } = alongLine(G.line, d), at = [p[0] + n[0] * (q.from + q.to) / 2, p[1] + n[1] * (q.from + q.to) / 2]; if (others.length && P.inRegion(at, others)) continue;
      out.push({ id: `${s.id}:${q.i}:t${k}`, x: r2(at[0]), y: r2(at[1]), canopy: Math.min(canopyOf(q.species) || 6, 7), species: q.species, street: s.id });
    }
  }
  return out;
}
export const BAY = 6;
/** Lane lines, parking bay lines and the middles of the parking bays: { dashes, ticks: [{ x, y, angle, l }], bays: [{ x, y, angle }] }. */
export function streetMarks(s, clear = () => true) {
  const G = streetShape(s), out = { dashes: [], ticks: [], bays: [] };
  G.bands.forEach((q, i) => {
    const next = G.bands[i + 1], at = (d, o) => { const a = alongLine(G.line, d); return { x: a.p[0] + a.n[0] * o, y: a.p[1] + a.n[1] * o, angle: a.angle }; };
    if (q.kind === 'lane' && next?.kind === 'lane') for (let d = 2; d < G.length - 2; d += 6) { const m = at(d, q.to); if (clear(m)) out.dashes.push({ ...m, l: 3 }); }
    if (q.kind === 'parking') for (let d = 1; d + BAY < G.length; d += BAY) { const c = at(d + BAY / 2, (q.from + q.to) / 2); if (!clear(c)) continue; out.bays.push(c); for (const e of [d, d + BAY]) out.ticks.push({ ...at(e, (q.from + q.to) / 2), l: q.w }); }
  });
  return out;
}
/** Figures of every street inside the open plot: LF = landscapeFigures. */
export function streetFigures(alt, LF, footprint = []) {
  return usable(alt).map((s) => {
    const G = streetShape(s), mine = LF.zones.filter((z) => z.street === s.id), region = mine.flatMap((z) => z.region), whole = G.bands.reduce((t, q) => t + P.regionArea(q.region), 0), area = mine.reduce((t, z) => t + z.area, 0), all = P.unionAll(G.bands.map((q) => q.region));
    return { id: s.id, length: G.length, width: G.width, whole, area, trees: LF.treeList.filter((t) => t.street === s.id).length, bays: streetMarks(s, (m) => P.inRegion([m.x, m.y], region)).bays.length, building: footprint.length ? P.regionArea(P.intersect(all, footprint)) : 0 };
  });
}

/** The nearest place on a street to a point: { d, off } (metres along it, metres from the middle). */
export function nearestOn(s, p) {
  const line = streetShape(s).line; let best = { off: Infinity, d: 0 };
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], c = line[i], v = [c.p[0] - a.p[0], c.p[1] - a.p[1]], L2 = v[0] ** 2 + v[1] ** 2 || 1, t = Math.max(0, Math.min(1, ((p[0] - a.p[0]) * v[0] + (p[1] - a.p[1]) * v[1]) / L2)), off = Math.hypot(p[0] - a.p[0] - v[0] * t, p[1] - a.p[1] - v[1] * t); if (off < best.off) best = { off, d: a.d + (c.d - a.d) * t }; }
  return best;
}
/** One street cut into two at `d` metres; both keep the line and the strips, and can then have a type of their own. */
export function splitStreet(s, d) {
  const line = streetLine(s), L = line.at(-1).d; if (!(d > 3 && d < L - 3)) throw new Error('Split at least 3 m from the ends of the street.');
  const cut = alongLine(line, d).p.map(r2), places = s.points.map((p) => nearestOn(s, p).d);
  // a new end changes how the curve leaves the points near it, so points on the old line hold it: beside the cut, and half way
  // along the stretch of the cut and the stretch next to it
  const bent = s.curved && s.points.length > 2, side = (far, e0) => {
    const known = places.map((q, i) => ({ d: q, p: s.points[i] })).filter((q) => (q.d - d) * far > 2.5).sort((x, y) => (x.d - y.d) * far), out = known.slice(), add = (e) => out.push({ d: e, p: alongLine(line, e).p.map(r2) });
    if (bent) { const [k0, k1] = [known[0]?.d ?? e0, known[1]?.d]; if (Math.abs(k0 - d) > 5) add(d + far * 2); if (Math.abs(k0 - d) > 12) add((k0 + d) / 2); if (k1 != null && Math.abs(k1 - k0) > 12) add((k0 + k1) / 2); }
    return out.sort((x, y) => x.d - y.d).map((q) => q.p);
  };
  const one = [...side(-1, 0), cut], two = [cut, ...side(1, L)];
  return [{ ...structuredClone(s), points: one }, { ...structuredClone(s), id: uid(), points: two }];
}
/** The street seen from the other end: the same place, strips swapped from side to side. */
export const flipStreet = (s) => ({ ...s, bands: s.bands.slice().reverse() });
