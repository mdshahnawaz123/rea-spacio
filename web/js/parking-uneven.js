// Basement rows for a large plot whose outline is not a rectangle. The rows of parking.js are laid in the bounding box of the
// plot: on a crooked plot its cross aisles and its ramp then fall outside the outline, the aisles stay apart, and most bays
// are left out. Here every row ends at the outline itself, and neighbouring aisles are joined inside the plot.
import * as P from './poly.js';
import { allocateParking } from './parking-allocation.js';

const EPS = 1e-6, RAMP_W = 7, RAMP_L = 32;

/** x-ranges where the whole height y0…y1 lies inside the rings (outlines and holes together). */
export function bandRanges(rings, y0, y1) {
  const mid = (y0 + y1) / 2, xs = [], shut = [];
  for (const r of rings) for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
    const p = r[j], q = r[i];
    if ((p[1] > mid) !== (q[1] > mid)) xs.push(p[0] + (q[0] - p[0]) * (mid - p[1]) / (q[1] - p[1]));
    const lo = Math.min(p[1], q[1]), hi = Math.max(p[1], q[1]);
    if (hi <= y0 + EPS || lo >= y1 - EPS) continue;
    const at = (y) => (hi - lo < EPS ? null : p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]));
    const a = at(Math.max(lo, y0)) ?? p[0], b = at(Math.min(hi, y1)) ?? q[0];
    shut.push([Math.min(a, b), Math.max(a, b)]);
  }
  xs.sort((a, b) => a - b);
  const open = [];
  for (let i = 0; i + 1 < xs.length; i += 2) open.push([xs[i], xs[i + 1]]);
  return minus(open, shut);
}
export function minus(open, shut) {
  let out = open;
  for (const [a, b] of shut) out = out.flatMap(([p, q]) => (b <= p + EPS || a >= q - EPS ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > EPS)));
  return out;
}
const both = (A, B) => A.flatMap(([a, b]) => B.map(([c, d]) => [Math.max(a, c), Math.min(b, d)])).filter(([a, b]) => b - a > EPS);

function arrange({ L, coresL, front, bw, bl, aw, phase }) {
  const free = P.difference(L, P.offset(coresL, 0.5)), rings = free.flatMap((s) => [s.outer, ...(s.holes || [])]);
  if (!rings.length) return null;
  const b = P.bbox(P.regionPts(free)), module = 2 * bl + aw, rows = [];
  for (let y = b.y0 - module + phase * module; y < b.y1; y += module) {
    const ya = y + bl, yb = ya + aw;
    if (ya < b.y0 - EPS || yb > b.y1 + EPS) continue;
    rows.push({ ya, yb, aisle: bandRanges(rings, ya, yb), low: bandRanges(rings, y, ya), high: bandRanges(rings, yb, yb + bl) });
  }
  if (!rows.length) return null;
  // the ramp starts at the outline, as near as possible to the road, and goes straight on to the first aisle
  let ramp = null;
  if (front) {
    const turned = rings.map((r) => r.map(([x, y]) => [y, x]));
    for (let i = 0; i <= Math.ceil(b.w); i++) for (const side of i ? [-1, 1] : [1]) {
      const x = front[0] - RAMP_W / 2 + side * i, sx = [x, x + RAMP_W];
      if (ramp && Math.abs(x + RAMP_W / 2 - front[0]) >= ramp.far) continue;
      if (x < b.x0 || x + RAMP_W > b.x1) continue;
      for (const [s, e] of bandRanges(turned, ...sx)) for (const up of [true, false]) {
        const from = up ? s : e, foot = up ? s + RAMP_L : e - RAMP_L;
        const far = Math.hypot(x + RAMP_W / 2 - front[0], from - front[1]);
        if (ramp && far >= ramp.far) continue;
        const list = rows.map((r, k) => k).filter((k) => (up ? rows[k].ya >= foot - EPS && rows[k].yb <= e + EPS : rows[k].yb <= foot + EPS && rows[k].ya >= s - EPS));
        const k = up ? list[0] : list[list.length - 1];
        if (k == null || !rows[k].aisle.some(([p, q]) => p <= x + EPS && q >= x + RAMP_W - EPS)) continue;
        ramp = { x, far, k, y: [Math.min(from, foot), Math.max(from, foot)], foot: up ? [foot, rows[k].ya] : [rows[k].yb, foot] };
      }
    }
    if (!ramp) return null;
  }
  const cut = (list, y0, y1, withFoot) => (ramp ? minus(list, [ramp.y, ...(withFoot ? [ramp.foot] : [])].filter(([a, c]) => a < y1 - EPS && c > y0 + EPS).map(() => [ramp.x, ramp.x + RAMP_W])) : list);
  const nodes = [];
  rows.forEach((r, k) => {
    r.low = cut(r.low, r.ya - bl, r.ya, true); r.high = cut(r.high, r.yb, r.yb + bl, true);
    r.runs = cut(r.aisle, r.ya, r.yb, false).filter(([p, q]) => q - p >= aw).map((x) => { const n = { k, x, to: [] }; nodes.push(n); return n; });
  });
  // neighbouring aisles are joined near both ends of the length they share
  for (let k = 0; k + 1 < rows.length; k++) for (const n of rows[k].runs) for (const m of rows[k + 1].runs) {
    const span = both(both(rows[k].high, rows[k + 1].low), both([n.x], [m.x])).filter(([p, q]) => q - p >= aw);
    if (!span.length) continue;
    const first = span[0][0], last = span[span.length - 1][1] - aw, at = last - first >= 2 * aw ? [first, last] : [first];
    for (const x of at) { const j = { x: [x, x + aw], y: [rows[k].yb, rows[k + 1].ya], k, n, m }; n.to.push([m, j]); m.to.push([n, j]); }
  }
  const reach = (from) => { const seen = new Set([from]), joins = new Set(), list = [from]; while (list.length) for (const [m, j] of list.pop().to) { joins.add(j); if (!seen.has(m)) { seen.add(m); list.push(m); } } return { seen, joins }; };
  const bays = (seen, joins) => {
    const out = [];
    rows.forEach((r, k) => {
      const runs = r.runs.filter((n) => seen.has(n)).map((n) => n.x);
      for (const [list, y0, face, side] of [[r.low, r.ya - bl, r.ya, k - 1], [r.high, r.yb, r.yb - 0.2, k]]) {
        const shut = [...joins].filter((j) => j.k === side).map((j) => j.x);
        for (const [p, q] of minus(both(list, runs), shut)) for (let i = 0; p + (i + 1) * bw <= q + EPS; i++) { const x = p + i * bw; out.push({ shape: P.rect(x, y0, x + bw, y0 + bl)[0], frontage: P.rect(x, face, x + bw, face + 0.2) }); }
      }
    });
    return out;
  };
  const groups = [], left = new Set(nodes);
  while (left.size) { const g = reach([...left][0]); g.seen.forEach((n) => left.delete(n)); g.bays = bays(g.seen, g.joins); groups.push(g); }
  if (!groups.length) return null;
  const start = ramp ? rows[ramp.k].runs.find((n) => n.x[0] <= ramp.x + EPS && n.x[1] >= ramp.x + RAMP_W - EPS) : null;
  if (ramp && !start) return null;
  const main = start ? groups.find((g) => g.seen.has(start)) : groups.reduce((x, y) => (y.bays.length > x.bays.length ? y : x));
  return { ramp, rows, main, groups: groups.length, all: groups.reduce((t, g) => t + g.bays.length, 0), score: main.bays.length - (ramp ? ramp.far / bw : 0) };
}

/** A whole level for a crooked plot, in the same form as basementLayout; null when nothing fits. */
export function unevenRows(project, plotRegion, coreRegion, frontMid, options = {}) {
  const pk = project.parking, bw = pk.bay_w, bl = pk.bay_l, aw = pk.aisle_w;
  const region = P.offset(plotRegion, -(options.setback ?? 0.6)); if (!P.regionArea(region)) return null;
  const pts = P.regionPts(region), box = P.mrr(pts), c = box.c, half = Math.PI / 2;
  // rows along the bounding box, or along one of the longest sides; a row angle that was entered is kept
  let angles = [options.angle == null ? box.angle : options.angle * Math.PI / 180];
  if (options.angle == null) {
    const sides = region.flatMap((s) => s.outer.map((p, i) => { const q = s.outer[(i + 1) % s.outer.length]; return { l: Math.hypot(q[0] - p[0], q[1] - p[1]), a: Math.atan2(q[1] - p[1], q[0] - p[0]) }; })).sort((x, y) => y.l - x.l).slice(0, 5).map((s) => s.a);
    const off = (x, y) => { const d = Math.abs(x - y) % half; return Math.min(d, half - d); };
    for (const a of sides) if (angles.every((x) => off(x, a) > 0.035)) angles.push(a);
    angles = angles.flatMap((a) => [a, a + half]);
  }
  let best = null;
  for (const a of angles) {
    const toL = (p) => P.rot(p, c, -a), L = P.mapRegion(region, toL), coresL = P.mapRegion(coreRegion || [], toL), front = frontMid ? toL(frontMid) : null;
    for (const phase of [0, 0.25, 0.5, 0.75]) { const v = arrange({ L, coresL, front, bw, bl, aw, phase }); if (v && (!best || v.score > best.score)) best = { ...v, a }; }
  }
  if (!best || !best.main.bays.length) return null;
  const { a, ramp, rows, main } = best, back = (R) => P.mapRegion(R, (p) => P.rot(p, c, a));
  const rampL = ramp ? P.rect(ramp.x, ramp.y[0], ramp.x + RAMP_W, ramp.y[1]) : [], foot = ramp && ramp.foot[1] - ramp.foot[0] > EPS ? P.rect(ramp.x, ramp.foot[0], ramp.x + RAMP_W, ramp.foot[1]) : [];
  const runs = [...[...main.seen].flatMap((n) => P.rect(n.x[0], rows[n.k].ya, n.x[1], rows[n.k].yb)), ...[...main.joins].flatMap((j) => P.rect(j.x[0], j.y[0], j.x[1], j.y[1])), ...foot];
  const allocation = allocateParking(main.bays.map((x) => x.shape), pk);
  return {
    bays: back(allocation.bays), bayTags: allocation.tags, accessAisles: back(allocation.accessAisles), allocation: allocation.summary, aisles: back(P.union(runs)), aisleRuns: back(runs), ramp: back(rampL),
    cores: coreRegion || [], islands: [], entry: null, lowerLanding: [], rampConnection: null, perLevel: allocation.bays.length, region, components: best.groups, unservedBays: best.all - main.bays.length, style: 'joined', angle: a * 180 / Math.PI, rampInfo: null, uneven: true,
  };
}

/**
 * What is wrong with the rows laid in the bounding box, on a large level: '' (nothing), 'way' (the ramp does not fit, or the
 * aisles are joined over less than their width, so its bays are not really reached) or 'few' (many bays without a way to them).
 */
export function unevenNeed(plain, frontMid, aisle) {
  const total = plain.perLevel + plain.unservedBays;
  if (frontMid && total >= 100 && P.regionArea(plain.ramp) < 0.95 * RAMP_W * RAMP_L) return 'way';
  // levels under 300 bays keep the rows, and the figures, they always had
  if (total >= 300 && plain.perLevel && P.offset(P.offset(plain.aisles, 0.005), -(aisle / 2 - 0.1)).filter((s) => P.shapeArea(s) > 0.1).length > 1) return 'way';
  return plain.unservedBays > 50 ? 'few' : '';
}
