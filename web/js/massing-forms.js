// Articulated forms for the generator (generate.js): blocks whose top floors step back to leave roof terraces, and towers
// that rise from a lower wing. Everything works in the generator's local frame (road along the bottom) on plain regions,
// and comes back as plates and floor counts, so the result is still an ordinary list of masses.
import * as P from './poly.js';

/** Fewest floors in a set-back top, so it reads as a step and not as a roof room. Concept assumption. */
const MIN_TOP = 2;
/** Shortest wing or tower that takes two stairs and homes both sides of a corridor (m). Concept assumption. */
const MIN_LEN = 26;
/** Shortest top with a core towards each end, and shortest terrace whose floors below get a core of their own (m). Concept assumptions. */
const LONG_TOP = 58, LONG_TERRACE = 22;
/** Clear distance between two towers on one base (m), as elsewhere in the generator. */
export const TOWER_GAP = 22;
const boxOf = (R) => P.bbox(P.regionPts(R));

/** Part of R up to `len` metres from its left (or right) end, `area` m² large. */
function endPart(R, area, right) {
  const b = boxOf(R);
  let lo = 0, hi = b.w;
  const cut = (x) => P.intersect(R, right ? P.rect(b.x1 - x, b.y0 - 1, b.x1 + 1, b.y1 + 1) : P.rect(b.x0 - 1, b.y0 - 1, b.x0 + x, b.y1 + 1));
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (P.regionArea(cut(m)) < area) lo = m; else hi = m; }
  return cut(hi);
}
/** The wing along the road: R up to `d` from its front edge. */
const frontWing = (R, d) => { const b = boxOf(R); return P.intersect(R, P.rect(b.x0 - 1, b.y0 - 1, b.x1 + 1, b.y0 + d + 0.01)); };

/**
 * Step the top of a block of `floors` equal floors with outline `full`: some floors come off the whole block and go, with
 * the same floor area, on top of part of it. Returns {low, high, top} (floors below, floors above, upper outline) or null
 * when the height limit leaves no room for a step, or the upper part would be too short for two stairs far enough apart.
 */
export function stepTop(kind, full, { floors, limit, depth, right = false }) {
  // blocks round a court keep one height: their shorter upper wings cannot hold two stairs far enough apart
  if (!['l_block', 'slabs'].includes(kind) || floors < 5 || limit <= floors || full.length !== 1) return null;
  const A = P.regionArea(full), bar = kind === 'slabs' ? full : frontWing(full, depth), w = boxOf(bar).w, one = P.regionArea(bar) / w, tops = [];
  // the wing along the road, when it is long enough for a core towards each end
  if (w >= LONG_TOP) tops.push({ least: LONG_TOP * one, most: one * (kind === 'slabs' ? w - LONG_TERRACE : w), cut: (area) => endPart(bar, area, right) });
  let best = null;
  for (const t of tops) for (let off = 1; off <= Math.floor(floors * 0.45); off++) for (let high = Math.max(MIN_TOP, off + 1); high <= Math.min(limit - floors + off, 9); high++) {
    const area = (off * A) / high;
    if (area < t.least || area > t.most + 0.5) continue;
    const score = Math.abs(high / (floors - off + high) - 0.35) + 0.4 * (area / A) + 0.05 * tops.indexOf(t);     // about a third of the height, on clearly less of the block
    if (!best || score < best.score - 1e-9) best = { score, low: floors - off, high, area, cut: t.cut };
  }
  if (!best) return null;
  const top = best.cut(best.area - 0.01);
  return top.length === 1 ? { low: best.low, high: best.high, top } : null;
}

/** Different heights for bars standing one behind the other: low in front, high at the back, same floor area. Null when it does not come out. */
export function stepHeights(bars, floors, limit) {
  if (bars.length < 2) return null;
  const areas = bars.map(P.regionArea), sum = areas.reduce((t, a) => t + a, 0), n = bars.length;
  for (let s = Math.min(limit - floors, Math.max(1, Math.round(floors * 0.3)), 4); s > 0; s--) {
    const plan = bars.map((_, i) => floors + Math.round(s * ((2 * i) / (n - 1) - 1)));
    const got = plan.reduce((t, f, i) => t + f * areas[i], 0) / (sum * floors);
    if (Math.min(...plan) >= 3 && got > 0.985 && got < 1.02) return plan;
  }
  return null;
}

/**
 * One tower, or two, beside a low building of homes on the same garden: the low one takes the floor area that the towers
 * cannot. Everything stands on the ground with the clear distance `gap` between, so each has its own cores and daylight.
 * `fit(region, area, anchor)` places a tower plate. Returns {wing, low, high, towers} or null.
 */
export function towersAndWing(L, { target, limit, depth, plate, cover, gap, fit }) {
  const b = boxOf(L);
  let best = null;
  const wings = [P.rect(b.x1 - depth, b.y0, b.x1, b.y1), P.rect(b.x0, b.y0, b.x0 + depth, b.y1), P.rect(b.x0, b.y1 - depth, b.x1, b.y1)].map((r) => P.intersect(L, r));
  wings.forEach((wing, at) => {
    if (wing.length !== 1 || boxOf(wing)[at === 2 ? 'w' : 'h'] < MIN_LEN) return;
    const A = P.regionArea(wing), free = P.difference(L, P.offset(wing, gap)), f = boxOf(free.length ? free : wing);
    if (!free.length) return;
    const mid = (f.x0 + f.x1) / 2, halves = [P.intersect(free, P.rect(f.x0, f.y0, mid - TOWER_GAP / 2, f.y1)), P.intersect(free, P.rect(mid + TOWER_GAP / 2, f.y0, f.x1, f.y1))];
    for (const spots of [halves, [free]]) for (let low = 3; low <= 0.45 * limit; low++) {
      const each = (target - A * low) / spots.length / limit;
      if (each > 1.45 * plate) continue;
      const area = Math.max(each, Math.min(plate, (cover - A) / spots.length)), high = Math.ceil((target - A * low) / spots.length / area - 0.02);
      if (high < 2.2 * low || high < 8 || A + spots.length * area > cover) break;
      const exact = (target - A * low) / spots.length / high, towers = spots.map((r, i) => (P.regionArea(r) >= exact ? fit(r, exact, spots.length > 1 ? (i ? 'right' : 'left') : at === 0 ? 'left' : at === 1 ? 'right' : 'center') : null));
      if (towers.some((t) => !t || P.regionArea(t) < 0.97 * exact)) break;
      const got = towers.reduce((t, r) => t + P.regionArea(r) * high, A * low), score = Math.abs(1 - got / target) * 10 - 0.3 * (spots.length - 1) + 0.05 * at + 0.02 * low;
      if (!best || score < best.score) best = { score, wing, low, high, towers };
      break;
    }
  });
  return best;
}

/** Trims thin cuts off the ends of a bar on a slanted plot: a clean rectangle when that costs little floor area. */
export function tidyBar(R, most = 0.04) {
  if (R.length !== 1 || R[0].outer.length <= 4) return R;
  const b = boxOf(R), A = P.regionArea(R);
  const inside = (x0, x1) => P.regionArea(P.difference(P.rect(x0, b.y0, x1, b.y1), R)) < 0.05;
  for (let cut = 0; cut * b.h <= most * A; cut += 0.25) for (let k = 0; k <= 8; k++) {
    const l = (cut * k) / 8;
    if (inside(b.x0 + l, b.x1 - (cut - l))) return P.rect(b.x0 + l, b.y0, b.x1 - (cut - l), b.y1);
  }
  return R;
}

/** Greatest length and height of the part of a design above its base, to tell a tower from a block. */
export function slenderness(masses) {
  const high = Math.max(...masses.map((m) => m.base + m.floors * m.ftf)), top = masses.filter((m) => m.base + m.floors * m.ftf > high - 0.1);
  return high / Math.max(...top.map((m) => P.mrr(P.regionPts(m.shapes)).w));
}
/** Two designs a client would call the same building: same place on the plot and about the same height. */
export function sameBuilding(a, b) {
  const plan = (o) => P.unionAll(o.masses.map((m) => m.shapes)), tall = (o) => Math.max(...o.masses.map((m) => m.base + m.floors * m.ftf));
  const vol = (o) => o.masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors * m.ftf, 0);
  const A = plan(a), B = plan(b), both = P.regionArea(P.intersect(A, B)), any = P.regionArea(P.union(A, B));
  return both > 0.82 * any && Math.abs(tall(a) - tall(b)) < 0.15 * Math.max(tall(a), tall(b)) && Math.abs(vol(a) - vol(b)) < 0.12 * Math.max(vol(a), vol(b));
}
