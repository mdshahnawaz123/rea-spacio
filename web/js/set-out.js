// Floor plans set out the way an architect starts one: the core is a clean rectangle with real parts, the corridor is a
// straight band of the asked width, and homes are cut square between corridor and facade, as wide as their rooms need.
//
// Two arrangements are tried on every plate and measured with the same yardstick:
//   block  one core between two corridors, homes on all four sides (compact plates and towers);
//   wings  one corridor along the middle of every wing, cores on one side of it or in the dark inner corners (bars, L, U, T, courts).
// The cores are placed first, by the escape rules (distance between stairs, dead ends, walking distance); then the number and
// types of homes are chosen so that every home is wide enough for its rooms and the whole floor is near the asked mix.
// Returns null where neither arrangement fits; layout.js then uses its older, freer method.
// All widths and depths here are concept assumptions unless a source is named.
import * as P from './poly.js';
import { unitBounds } from './unit-program.js';
import { shortestWalks } from './shortest-walks.js';
import { CORE, sideCore, centralCore, sideCoreWidth, centralCoreWidth, stairDepth, stairsOf } from './core-plan.js';

/** Depth of facade zone a home can use (m). Deeper floor has no daylight; shallower cannot hold a room and a bathroom. */
const MIN_DEPTH = 5.4, MAX_DEPTH = 11, MAX_BLOCK_DEPTH = 12;
/** Room behind a core on the facade side (m): a bedroom is at least 3 m deep (Dubai Building Code 2021, Table B.3). */
const BEHIND = 3.2;
/** Length of corridor wall a home needs for its front door (m). */
const DOOR = 1.2;
/** Column spacing of a flat slab: homes no deeper than this keep all columns on their walls (structure.js). */
const EASY_SPAN = 9;
const BEDS = { studio: 0, b1: 1, b2: 2, b3: 3, b4: 4, key: 0 };
const rot = (R, c, a) => P.mapRegion(R, (p) => P.rot(p, c, a));
const poly = (pts) => [{ outer: P.ccw(pts), holes: [] }];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

/** Narrowest home of a type on the facade (m): living room and bedrooms side by side, each 3 m and 10.5 m² (Table B.3). */
function minWidth(type, depth, leg) {
  const b = BEDS[type] ?? 1, rooms = Math.max(3, 10.5 / Math.max(2, depth - Math.max(2.2, Math.min(3.2, depth * 0.33))));
  if (type === 'studio') return 3.8;
  if (type === 'key') return 3.2;
  return Math.max(rooms * (1 + b - (leg ? 1 : 0)), b === 1 ? 3.6 : 5.4) + 0.05;
}

/** A facade strip: `a` origin on the facade or corridor line, `u` along it, `n` across it, `region` its floor. */
function makeStrip(a, u, n, region, depth) {
  const loc = P.mapRegion(region, (p) => { const q = sub(p, a); return [q[0] * u[0] + q[1] * u[1], q[0] * n[0] + q[1] * n[1]]; });
  const pts = P.regionPts(loc); if (!pts.length) return null;
  const ss = [...new Set(loc.flatMap((s) => [s.outer, ...(s.holes || [])]).flat().map((p) => Math.round(p[0] * 1000) / 1000))].sort((x, y) => x - y);
  const rings = loc.flatMap((s) => [s.outer, ...(s.holes || [])]);
  const height = (s) => { const ys = []; for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if ((p[0] <= s) !== (q[0] <= s)) ys.push(p[1] + (q[1] - p[1]) * (s - p[0]) / (q[0] - p[0])); } ys.sort((x, y) => x - y); let t = 0; for (let i = 0; i + 1 < ys.length; i += 2) t += ys[i + 1] - ys[i]; return t; };
  const knots = [];
  for (let i = 0; i + 1 < ss.length; i++) { const w = ss[i + 1] - ss[i]; if (w < 1e-4) continue; const h1 = height(ss[i] + w * 0.25), h2 = height(ss[i] + w * 0.75); knots.push({ s: ss[i], w, h0: h1 - (h2 - h1) / 2, h1: h2 + (h2 - h1) / 2 }); }
  const area = (s) => { let t = 0; for (const k of knots) { const x = Math.min(k.w, s - k.s); if (x <= 0) break; t += x * (k.h0 + (k.h1 - k.h0) * x / k.w / 2); } return t; };
  const s0 = ss[0], s1 = ss.at(-1), total = area(s1);
  const at = (A) => { let lo = s0, hi = s1; if (A <= 0) return s0; if (A >= total) return s1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (area(m) < A) lo = m; else hi = m; } return (lo + hi) / 2; };
  const W = (s, y) => [a[0] + u[0] * s + n[0] * y, a[1] + u[1] * s + n[1] * y];
  const slab = (x0, x1) => poly([W(x0, -200), W(x1, -200), W(x1, 200), W(x0, 200)]);
  return { a, u, n, region, depth, s0, s1, area, at, W, slab };
}

/** Types of the mix that can be built, with target, least and most area. */
const program = (mix) => { const t = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0), tot = t.reduce((s, [, v]) => s + v.share, 0); return t.map(([k, v]) => ({ ...unitBounds(v), k, share: v.share / tot })).sort((a, b) => a.area - b.area); };

/** Widths of the homes `list` (in order) in an interval: near their targets, never under their least width. Returns { w, cost } or null. */
function widths(I, list) {
  const n = list.length, D = I.depth, known = I.rows ||= new Map();
  // what a home of a type asks for depends only on the ends of the interval it touches
  const rows = list.map((t, i) => {
    const place = (i === 0 ? 1 : 0) + (i === n - 1 ? 2 : 0); let at = known.get(t); if (!at) known.set(t, at = []);
    return at[place] === undefined ? (at[place] = row(t, i)) : at[place];
  });
  function row(t, i) {
    const first = i === 0 ? I.left : null, last = i === n - 1 ? I.right : null, ends = [first, last].filter(Boolean);
    const leg = ends.reduce((s, e) => s + (e.leg || 0), 0), cap = ends.reduce((s, e) => s + (e.cap || 0), 0), need = ends.reduce((s, e) => Math.max(s, e.min || 0), 0), dd = D + cap;
    if (leg && !(BEDS[t.k] > 0)) return null;
    const lo = Math.max(minWidth(t.k, D, leg > 0), need, (0.92 * t.minArea - leg) / dd);
    const most = (1.12 * t.maxArea - leg) / dd;
    return { lo, hi: Math.max(lo, cap ? Math.min(EASY_SPAN - 0.06, most) : most), goal: Math.max(lo, (t.area - leg) / dd), leg, dd, t, cap };
  }
  if (rows.some((r) => !r)) return null;
  const lo = rows.reduce((s, r) => s + r.lo, 0), hi = rows.reduce((s, r) => s + r.hi, 0);
  if (lo > I.len + 0.02 || hi < I.len - 0.02) return null;
  let a = 0, b = 6; const w = (k) => rows.map((r) => Math.min(r.hi, Math.max(r.lo, r.goal * k)));
  const full = (k) => { let s = 0; for (let i = 0; i < n; i++) { const r = rows[i]; s += Math.min(r.hi, Math.max(r.lo, r.goal * k)); } return s; };
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (full(m) < I.len) a = m; else b = m; }
  const out = w(b), scale = I.len / out.reduce((s, v) => s + v, 0);
  let cost = 0;
  out.forEach((v, i) => { const r = rows[i], A = v * r.dd + r.leg, e = (A - r.t.area) / r.t.area; cost += e * e * (e < 0 ? 2 : 1) + (A > r.t.maxArea || A < r.t.minArea ? 0.12 : 0) + (r.cap && v > EASY_SPAN + 0.05 ? 0.06 : 0) + (v > 2.2 * D ? 0.2 : 0); });
  return { w: out.map((v) => v * scale), cost };
}
/** Order of a set of homes in an interval: the widest at ends that ask for width, one with a bedroom beside a core. */
function arrange(I, set) {
  const big = [...set].sort((a, b) => b.area - a.area), n = big.length, out = new Array(n).fill(null);
  const ends = [[0, I.left], [n - 1, I.right]].filter(([, e]) => e).sort((p, q) => ((q[1].min || 0) + (q[1].cap ? 1 : 0)) - ((p[1].min || 0) + (p[1].cap ? 1 : 0)));
  for (const [i, e] of ends) if (!out[i] && big.length && (e.min || e.cap || e.leg)) out[i] = big.shift();
  let turn = false; for (let i = 0; i < n; i++) if (!out[i]) { out[i] = turn ? big.shift() : big.pop(); turn = !turn; }
  return out;
}
/** Every sensible set of homes for an interval, the cheapest first. */
function choices(I, types) {
  const end = (e) => (e ? [e.min || 0, e.leg || 0, e.cap || 0].map((v) => Math.round(v * 20)).join() : ''), key = [Math.round(I.len * 20), Math.round(I.depth * 20), end(I.left), end(I.right)].join('|');
  if (types.memo.has(key)) return types.memo.get(key);
  I.rows = new Map();                         // the ends may have changed since the last time
  const out = [], least = Math.min(...types.map((t) => minWidth(t.k, I.depth, true)), 6), small = types[0].minArea / I.depth * 0.9, most = Math.min(16, Math.floor(I.len / Math.max(3.2, Math.min(small, least * 1.5)) + 1e-6));
  const avg = types.reduce((s, t) => s + t.share * t.area, 0) / I.depth, from = Math.max(1, Math.floor(I.len / avg * 0.65)), to = Math.min(most, Math.ceil(I.len / avg * 1.45));
  const counts = new Array(types.length).fill(0);
  const legs = (I.left?.leg || 0) + (I.right?.leg || 0), caps = (I.left?.cap || 0) + (I.right?.cap || 0), nl = (I.left?.leg ? 1 : 0) + (I.right?.leg ? 1 : 0);
  const lows = types.map((t) => Math.max(minWidth(t.k, I.depth, false), 0.92 * t.minArea / I.depth)), highs = types.map((t) => 1.12 * t.maxArea / I.depth);
  const rec = (k, left) => {
    if (k === types.length - 1) { counts[k] = left;
      if (counts.reduce((s, c, i) => s + c * lows[i], 0) - nl * 3.6 - legs / I.depth - caps * 2 > I.len || Math.max(counts.reduce((s, c, i) => s + c * highs[i], 0), (I.left?.min || 0) + (I.right?.min || 0)) < I.len - 0.02 - 2.5 * ((I.left?.min || 0) + (I.right?.min || 0) > 0 ? 4 : 0)) return;
      const set = counts.flatMap((c, i) => Array(c).fill(types[i])), list = arrange(I, set), r = widths(I, list); if (r) out.push({ n: [...counts], list, ...r }); return; }
    for (let c = 0; c <= left; c++) { counts[k] = c; rec(k + 1, left - c); }
  };
  for (let n = from; n <= Math.max(from, to); n++) rec(0, n);
  const kept = out.sort((a, b) => a.cost - b.cost).slice(0, 60);
  types.memo.set(key, kept);
  return kept;
}
/** Picks one set of homes for every interval so the floor is near the asked mix and the homes near their sizes. */
function chooseHomes(intervals, types, columns = null) {
  const opts = intervals.map((I) => choices(I, types));
  if (opts.some((o) => !o.length)) return null;
  const n = new Array(types.length);
  // `most`: a set that costs this much or more is of no interest, so its columns are not counted
  const rate = (pick, most = Infinity) => {
    let N = 0, dev = 0, cost = 0;
    for (let k = 0; k < n.length; k++) { let s = 0; for (let i = 0; i < pick.length; i++) s += pick[i].n[k]; n[k] = s; N += s; }
    for (let k = 0; k < n.length; k++) dev += Math.abs(n[k] / N - types[k].share);
    for (let i = 0; i < pick.length; i++) cost += pick[i].cost;
    const fixed = 50 * dev + 0 + 70 * cost / N;
    return columns && fixed < most ? 50 * dev + 3 * columns(pick) + 70 * cost / N : fixed;
  };
  let best = null;
  for (const start of [0, 1, 2]) {
    const pick = opts.map((o) => o[Math.min(o.length - 1, start * 4)]); let c = rate(pick);
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (let i = 0; i < opts.length; i++) for (const o of opts[i]) { const was = pick[i]; pick[i] = o; const q = rate(pick, c - 1e-9); if (q < c - 1e-9) { c = q; moved = true; } else pick[i] = was; }
      if (!moved) break;
    }
    if (!best || c < best.cost - 1e-9) best = { cost: c, pick: [...pick] };
  }
  return best;
}
/** Intervals whose corridor ends at a home across it: that home must reach past the end wall so its door is on the corridor. */
function settleCaps(intervals, types) {
  for (const I of intervals) for (const e of [I.left, I.right]) if (e?.over) e.min = e.own || 0;
  let best = chooseHomes(intervals, types);
  if (!best) return null;
  for (let round = 0; round < 3; round++) {
    let short = false;
    const capW = new Map();
    intervals.forEach((I, i) => { const w = best.pick[i].w; if (I.left?.capId != null) capW.set(I.left.capId, w[0]); if (I.right?.capId != null) capW.set(I.right.capId, w.at(-1)); });
    intervals.forEach((I, i) => { const w = best.pick[i].w; for (const [e, v] of [[I.left, w[0]], [I.right, w.at(-1)]]) if (e?.over != null && v < (capW.get(e.over) ?? 0) + DOOR - 0.01) { e.min = Math.max(e.own || 0, (capW.get(e.over) ?? 0) + DOOR); short = true; } });
    if (!short) return best;
    best = chooseHomes(intervals, types);
    if (!best) return null;
  }
  return best;
}
/** Homes of the chosen sets as shapes: each is a slab of its strip, with the room behind a core or the end of the corridor added. */
function cutHomes(intervals, picks) {
  const homes = [];
  intervals.forEach((I, i) => {
    const { w, list } = picks[i], S = I.strip, A0 = S.area(I.s0), total = S.area(I.s1) - A0, sum = w.reduce((a, b) => a + b, 0);
    let run = 0, s = I.s0;
    w.forEach((v, k) => {
      run += v; const e = k === w.length - 1 ? I.s1 : Math.round(S.at(A0 + total * run / sum) * 100) / 100, ends = [k === 0 ? I.left : null, k === w.length - 1 ? I.right : null];
      let shape = P.intersect(S.region, S.slab(s, e));
      for (const q of ends) if (q?.legShape) shape = P.union(shape, q.legShape);
      homes.push({ shape, planned: list[k].k, type: list[k].k, strip: S, s0: s, s1: e, cap: ends.map((q) => q?.capId).filter((q) => q != null) });
      s = e;
    });
  });
  return homes;
}

/**
 * Deep homes (over the slab span) have a row of columns half way in: it stays in the walls only where the party walls of the
 * homes on both sides of the core line up. Counts the columns that cannot, for the best lines at most a span apart.
 */
function columnsInRooms(total) {
  const memo = new Map();
  return (pick) => {
    const key = pick[0].w.map((v) => v.toFixed(2)).join() + '|' + pick[1].w.map((v) => v.toFixed(2)).join();
    if (memo.has(key)) return memo.get(key);
    const walls = [pick[0], pick[1]].map((q) => { let s = 0; return [0, ...q.w.map((v) => (s += v))]; });
    const xs = [...new Set([...walls.flat(), ...Array.from({ length: Math.floor(total) }, (_, i) => i)].map((v) => Math.round(Math.min(v, total) * 100) / 100))].sort((a, b) => a - b);
    const inside = (x) => walls.reduce((t, w) => t + (w.some((v) => Math.abs(v - x) < 0.4) ? 0 : 1), 0), best = xs.map(() => Infinity); best[0] = 0;
    for (let j = 1; j < xs.length; j++) { let b = Infinity; for (let i = j - 1; i >= 0 && xs[j] - xs[i] <= EASY_SPAN + 1e-6; i--) b = Math.min(b, best[i]); best[j] = b + (j === xs.length - 1 ? 0 : inside(xs[j])); }
    memo.set(key, best.at(-1)); return best.at(-1);
  };
}

// ------------------------------------------------------------------ block: one core between two corridors
function blockPlans(G, o0) {
  // each corridor of a block needs a way out at both ends, so the core has its two stairs on low buildings too
  const o = o0.carried ? o0 : { ...o0, need: { ...o0.need, stairs: Math.max(2, o0.need.stairs) } };
  const b = P.bbox(P.regionPts(G)), out = [], { c, need, rules } = o, lifts = need.lifts + need.service, sepNeed = need.stairs >= 2 ? o.sepNeed + 0.1 : 0, carried = o.carried;
  const sl = stairDepth(o.ftf), mid = carried ? null : P.regionCentroid(G);
  const seen = new Set();
  const tryOne = (x0, x1, y0, y1, d, plans, spare) => {
    if (x0 < b.x0 - 1e-6 || x1 > b.x1 + 1e-6 || y0 - c < b.y0 + 4 || y1 + c > b.y1 - 4) return;
    const key = [x0, x1, y0, y1].map((v) => v.toFixed(2)).join(); if (seen.has(key)) return; seen.add(key);
    const core = P.rect(x0, y0, x1, y1), corr = [P.rect(x0, y0 - c, x1, y0)[0], P.rect(x0, y1, x1, y1 + c)[0]];
    if (P.regionArea(P.difference(P.rect(x0, y0 - c, x1, y1 + c), G)) > 0.05) return;
    const types = o.types, strips = [
      makeStrip([b.x0, y0 - c], [1, 0], [0, -1], P.intersect(G, P.rect(b.x0 - 9, b.y0 - 9, b.x1 + 9, y0 - c)), 0),
      makeStrip([b.x0, y1 + c], [1, 0], [0, 1], P.intersect(G, P.rect(b.x0 - 9, y1 + c, b.x1 + 9, b.y1 + 9)), 0),
      makeStrip([x0, y0 - c], [0, 1], [-1, 0], P.intersect(G, P.rect(b.x0 - 9, y0 - c, x0, y1 + c)), 0),
      makeStrip([x1, y0 - c], [0, 1], [1, 0], P.intersect(G, P.rect(x1, y0 - c, b.x1 + 9, y1 + c)), 0)];
    const intervals = [];
    strips.forEach((S, i) => {
      if (!S) return;
      const A = S.area(S.s1), len = i < 2 ? S.s1 - S.s0 : S.s1 - S.s0;
      if (A < 1) return;
      const depth = A / len, box = P.bbox(P.regionPts(S.region)), deep = i < 2 ? box.h : box.w;
      if (deep > 1.35 * MAX_BLOCK_DEPTH || depth < 4) { intervals.push(null); return; }
      const I = { strip: S, s0: S.s0, s1: S.s1, len, depth, left: null, right: null };
      if (i < 2) { I.left = { min: x0 - (b.x0 + S.s0) + DOOR }; I.right = { min: b.x0 + S.s1 - x1 + DOOR }; }
      else I.most = 2;
      intervals.push(I);
    });
    if (intervals.some((v) => !v)) return;
    const picks = o.homes ? chooseHomes(intervals, types, d > EASY_SPAN + 0.05 && intervals.length > 1 ? columnsInRooms(intervals[0].len) : null) : { cost: 0, pick: [] };
    // a home at the short end has its door at the end of one of the two corridors: two homes at most
    if (!picks || (o.homes && picks.pick.some((q, i) => intervals[i].most && q.list.length > intervals[i].most))) return;
    out.push({ kind: 'block', cost: picks.cost, depth: d, cores: core, corridor: corr, plans: plans(x0, y0, x1, y1), homes: o.homes ? cutHomes(intervals, picks.pick) : [], spare, deep: Math.max(...intervals.map((I) => I.depth)) });
  };
  if (carried) {
    // the tower's core stands where it stands; the block round it grows until the homes are no deeper than daylight allows
    const k = P.bbox(P.regionPts(carried)), lim = MAX_BLOCK_DEPTH;
    for (const q of [lim, 10, 9]) for (const e of [lim + 1, 9, 6]) {
      const x0 = Math.min(k.x0, b.x0 + e), x1 = Math.max(k.x1, b.x1 - e), y0 = Math.min(k.y0, b.y0 + q + c), y1 = Math.max(k.y1, b.y1 - q - c);
      tryOne(x0, x1, y0, y1, q, (a0, b0, a1, b1) => podiumCore([a0, b0, a1, b1], o), 0);
    }
    return out;
  }
  const H = b.h, W = b.w;
  for (const D of [sl, CORE.stairL, 7.2, 7.8, 8.4, 9.2, 10, 11, 12.5, 14, 16]) {
    if (D < sl - 1e-6) continue;
    const d = (H - 2 * c - D) / 2;
    if (d < MIN_DEPTH || d > MAX_BLOCK_DEPTH) continue;
    const off = D - Math.min(D, CORE.stairL), least = Math.max(centralCoreWidth(lifts, D), need.stairs >= 2 ? CORE.stairW + Math.sqrt(Math.max(0, sepNeed * sepNeed - off * off)) : 0);
    for (const more of [0, 1.5, 3, 5, 8, 12]) {
      const w = Math.ceil((least + more) * 20) / 20, e = (W - w) / 2;
      if (e < 4.1) break;
      if (e > 13.5) continue;
      const cx = Math.min(Math.max(mid[0], b.x0 + w / 2 + 4.1), b.x1 - w / 2 - 4.1), cy = Math.min(Math.max(mid[1], b.y0 + D / 2 + c + MIN_DEPTH), b.y1 - D / 2 - c - MIN_DEPTH);
      tryOne(cx - w / 2, cx + w / 2, cy - D / 2, cy + D / 2, d, (a0, b0, a1, b1) => [centralCore({ w: a1 - a0, d: b1 - b0, lifts: need.lifts, service: need.service, fire: need.fire, stairs: Math.min(2, need.stairs) }, (p) => [a0 + p[0], b0 + p[1]])], more);
    }
  }
  return out;
}
/** The middle of a podium: the tower core where it stands, a stair at far corners when its own stairs are too close, and stores. */
function podiumCore([x0, y0, x1, y1], o) {
  const parts = [], got = o.carriedPlans || [];
  for (const q of got) parts.push(...q.parts);
  const st = parts.filter((q) => q.kind === 'stair');
  const far = st.reduce((t, a) => st.reduce((u, b) => Math.max(u, Math.hypot(a.rect.c[0] - b.rect.c[0], a.rect.c[1] - b.rect.c[1])), t), 0);
  // the tower's own corridors carry on here, and its lift lobby runs through to both corridors of this floor
  const k = P.bbox(P.regionPts(o.carried)), J = P.rect(x0, y0, x1, y1), bands = parts.filter((q) => q.kind === 'lobby').map((q) => P.bbox(q.shape.outer));
  const across = !bands.length || bands.some((b) => b.h < b.w - 0.01 && b.w > 3) ? P.rect(k.x1, y0, Math.min(x1, k.x1 + o.c), y1) : bands.flatMap((b) => P.rect(b.x0, y0, b.x1, y1));
  // the passages open to the corridor they meet, one part each side
  const taken = [...parts.map((q) => q.shape), ...o.carried], ym = (k.y0 + k.y1) / 2;
  const lay = (region, door) => { for (const q of P.difference(P.intersect(region, J), taken).filter((v) => P.shapeArea(v) > 0.1)) { const b = P.bbox(q.outer); parts.push({ kind: 'lobby', label: P.shapeArea(q) > 4 ? 'Passage' : '', shape: q, rect: null, door: door(b) }); taken.push(q); } };
  const edge = (b) => (Math.abs(b.y0 - y0) < 0.02 ? { p: [(b.x0 + b.x1) / 2, y0], n: [0, -1], w: Math.min(2.4, b.w) } : Math.abs(b.y1 - y1) < 0.02 ? { p: [(b.x0 + b.x1) / 2, y1], n: [0, 1], w: Math.min(2.4, b.w) } : null);
  lay(P.intersect(across, P.rect(x0, y0, x1, ym)), edge); lay(P.intersect(across, P.rect(x0, ym, x1, y1)), edge); lay(o.carriedZone || [], edge);
  const used = () => P.unionAll([parts.map((q) => q.shape), o.carried]);
  {
    const L = CORE.stairL, w = CORE.stairW, c = (q) => [q.x + w / 2, q.y + L / 2], lobby = bands.length ? [Math.min(...bands.map((b) => b.x0)), Math.max(...bands.map((b) => b.x1))] : [k.x1, k.x1];
    const spots = [[x0, y0], [x1 - w, y1 - L], [x1 - w, y0], [x0, y1 - L]].map(([x, y]) => ({ x, y, low: y === y0 })).filter((q) => P.regionArea(P.intersect(P.rect(q.x, q.y, q.x + w, q.y + L), used())) < 0.02);
    // a corridor end further from the lobby than a dead end may be long gets its own stair
    let pick = spots.filter((q) => (q.x === x0 ? lobby[0] - x0 : x1 - lobby[1]) > (o.rules.max_dead_end ?? 15) - 1);
    const all = [...st.map((s) => s.rect.c), ...pick.map(c)], apart = all.reduce((t, a) => all.reduce((u, b) => Math.max(u, Math.hypot(a[0] - b[0], a[1] - b[1])), t), 0);
    if (Math.max(far, apart) < o.sepNeed) {
      let one = null;
      for (const q of spots) { const d = Math.max(0, ...st.map((s) => Math.hypot(s.rect.c[0] - c(q)[0], s.rect.c[1] - c(q)[1]))); if (d >= o.sepNeed + 0.05 && (!one || d > one.d)) one = { d, q: [q] }; }
      if (!one) for (const q of spots) for (const r of spots) { const d = Math.hypot(c(q)[0] - c(r)[0], c(q)[1] - c(r)[1]); if (d >= o.sepNeed && (!one || d > one.d)) one = { d, q: [q, r] }; }
      if (one) pick = [...new Set([...pick, ...one.q])];
    }
    for (const q of pick) parts.push({ kind: 'stair', label: `Stair ${parts.filter((s) => s.kind === 'stair').length + 1}`, shape: P.rect(q.x, q.y, q.x + w, q.y + L)[0], rect: { c: c(q), w, d: L, angle: 0 }, run: Math.PI / 2, door: { p: [q.x + w / 2, q.low ? q.y : q.y + L], n: [0, q.low ? -1 : 1], w: 1 } });
  }
  for (const s of P.difference(P.rect(x0, y0, x1, y1), used())) if (P.shapeArea(s) > 0.05) parts.push({ kind: 'store', label: 'Stores and plant', shape: s, rect: null, door: null });
  return [{ shape: P.rect(x0, y0, x1, y1)[0], rect: { c: [(x0 + x1) / 2, (y0 + y1) / 2], w: x1 - x0, d: y1 - y0, angle: 0 }, kind: 'podium', stairs: parts.filter((q) => q.kind === 'stair').length, lifts: parts.filter((q) => q.kind === 'lift').length, parts }];
}

// ------------------------------------------------------------------ wings: a corridor along the middle of every wing
function readEdges(G, o) {
  const edges = [];
  for (const s of G) for (const [ri, ring] of [P.ccw(s.outer), ...(s.holes || []).map(P.cw)].entries()) {
    const r = ring.filter((p, i, a) => { const q = a[(i + 1) % a.length], z = a[(i - 1 + a.length) % a.length], u = sub(p, z), v = sub(q, p), l = Math.hypot(...u) * Math.hypot(...v); return Math.hypot(...v) > 0.05 && Math.abs(cross(u, v)) > 0.03 * l; }), n = r.length, base = edges.length;
    if (n < 3) return null;
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      edges.push({ id: base + i, a, b, len, u, n: [-u[1], u[0]], prev: base + (i - 1 + n) % n, next: base + (i + 1) % n, hole: ri > 0 });
    }
  }
  // distance across the wing behind each wall; the walls beside it do not count (a slanted end would look like a thin wing)
  const hit = (p, n, me) => { let t = Infinity; for (const e of edges) { if (e.id === me.prev || e.id === me.next) continue; const den = cross(n, e.u); if (Math.abs(den) < 1e-9) continue; const q = sub(e.a, p), k = cross(q, e.u) / den, m = cross(q, n) / den; if (k > 0.05 && m >= -1e-6 && m <= e.len + 1e-6 && k < t) t = k; } return t; };
  for (const e of edges) {
    const ds = Array.from({ length: 40 }, (_, i) => hit([e.a[0] + e.u[0] * e.len * (i + 0.5) / 40, e.a[1] + e.u[1] * e.len * (i + 0.5) / 40], e.n, e));
    e.D = Infinity; for (let i = 0; i + 2 < 40; i++) e.D = Math.min(e.D, Math.max(ds[i], ds[i + 1], ds[i + 2]));
    e.wide = ds.slice(10, 30).sort((x, y) => x - y)[10]; e.turn = cross(edges[e.prev].u, e.u);          // turn at its start: > 0 convex, < 0 inner corner
  }
  const convex = (e) => e.turn > 0.5 && edges[e.next].turn > 0.5;
  for (const e of edges) {
    const p = edges[e.prev], q = edges[e.next];
    e.end = !e.hole && convex(e) && e.len < 26 && e.wide > e.len * (edges.length === 4 ? 1 : 1.12) && Math.min(p.D, q.D) < 1.3 * e.len && Math.min(p.len, q.len) > 0.4 * e.len;
  }
  if (edges.length === 4) { const k = edges[0].len + edges[2].len < edges[1].len + edges[3].len ? 0 : 1; edges.forEach((e, i) => { e.end = i % 2 === k; }); }
  for (const e of edges) {
    if (e.end) { e.d = 0; continue; }
    const D = e.D; e.d = D <= 2 * EASY_SPAN + o.c + 0.8 ? Math.min(EASY_SPAN, (D - o.c) / 2) : (D - o.c) / 2;
    if (e.d < MIN_DEPTH || e.d > MAX_DEPTH) return null;
  }
  return edges;
}
/** Shortest walks from a set of start points over the corridor points. */
function walks(adj, seeds, n) {
  const d = new Float64Array(n).fill(Infinity); for (const [i, v] of seeds) d[i] = Math.min(d[i], v);
  return shortestWalks(adj, d);
}
function wingPlans(G, o) {
  // a bar with a cut or slanted end is planned as the whole bar and trimmed to its outline
  const bb = P.bbox(P.regionPts(G)), whole = P.rect(bb.x0, bb.y0, bb.x1, bb.y1), bar = G.length === 1 && !G[0].holes?.length && (G[0].outer.length !== 4 || P.regionArea(G) < 0.99 * bb.w * bb.h) && P.regionArea(G) > 0.78 * bb.w * bb.h && P.ringArea(G[0].outer) > 0.98 * P.ringArea(P.convexHull(G[0].outer)) && Math.min(bb.w, bb.h) < 2 * MAX_DEPTH + o.c;
  const edges = readEdges(bar ? whole : G, o); if (!edges || !edges.some((e) => e.end || e.hole)) return [];
  const { c, need, rules } = o, total = need.lifts + need.service, sl = stairDepth(o.ftf), out = [];
  const E = (i) => edges[i], long = edges.filter((e) => !e.end), ends = edges.filter((e) => e.end);
  const pt = (e, s, y) => [e.a[0] + e.u[0] * s + e.n[0] * y, e.a[1] + e.u[1] * s + e.n[1] * y];
  const reach = (e, f) => f.d / Math.max(0.5, Math.abs(cross(e.u, f.u)));      // how far the neighbour's zone goes along this edge
  const band = (e, inner) => { const p = E(e.prev), q = E(e.next); return poly([pt(e, inner && e.turn < 0 ? -reach(e, p) : 0, 0), pt(e, e.len + (inner && q.turn < 0 ? reach(e, q) : 0), 0), pt(e, e.len + (inner && q.turn < 0 ? reach(e, q) : 0), e.d), pt(e, inner && e.turn < 0 ? -reach(e, p) : 0, e.d)]); };
  const zone = P.unionAll(long.map((e) => band(e, true))), corr0 = P.intersect(P.difference(G, zone), G).filter((s) => P.shapeArea(s) > 0.5);
  if (corr0.length !== 1) return [];
  // dark inner corners: floor beside the corridor with no outside wall
  const dark = edges.filter((e) => e.turn < 0 && !e.end && !E(e.prev).end).map((e) => { const p = E(e.prev); return { e, w: reach(e, p), shape: P.intersect(poly([pt(e, -reach(e, p), 0), pt(e, 0, 0), pt(e, 0, e.d), pt(e, -reach(e, p), e.d)]), G) }; });
  const darkAll = P.unionAll(dark.map((q) => q.shape));
  const endCut = ends.map((e) => poly([pt(e, -30, 0), pt(e, e.len + 30, 0), pt(e, e.len + 30, 7.5), pt(e, -30, 7.5)]));
  const walk = endCut.length ? P.difference(corr0, P.unionAll(endCut)) : corr0, pts = [];
  { const b = P.bbox(P.regionPts(walk)), st = Math.max(0.9, Math.min(1.6, c * 0.6)); pts.push(...P.gridInRegion(P.steps(b.x0 + st / 2, b.x1, st), P.steps(b.y0 + st / 2, b.y1, st), walk)); if (pts.length < 2) return []; pts.step = st; }
  const n = pts.length, adj = pts.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const w = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (w < 1.5 * pts.step) { adj[i].push([j, w]); adj[j].push([i, w]); } }
  const mid = pts.reduce((t, p) => [t[0] + p[0] / n, t[1] + p[1] / n], [0, 0]), gross = P.regionArea(G);

  for (const owner of long.some((e) => e.turn > 0 && !E(e.prev).end) ? [1, -1] : [1]) {
    // strips: at an outer corner one of the two edges takes the corner square, the other starts behind it
    const owns = (e, f) => owner * (e.len - f.len) > 1e-6 || (Math.abs(e.len - f.len) <= 1e-6 && owner * (e.id - f.id) > 0);
    const strips = long.map((e) => {
      const p = E(e.prev), q = E(e.next); let R = P.difference(P.intersect(band(e, false), G), darkAll);
      const L = { }, Rr = { };
      if (p.end) L.endOf = p.id; else if (e.turn > 0) { if (owns(e, p)) L.min = reach(e, p) + DOOR; else R = P.difference(R, band(p, true)); }
      if (q.end) Rr.endOf = q.id; else if (q.turn > 0) { if (owns(e, q)) Rr.min = reach(e, q) + DOOR; else R = P.difference(R, band(q, true)); }
      R = R.filter((s) => P.shapeArea(s) > 1);
      const S = R.length === 1 ? makeStrip(e.a, e.u, e.n, R, e.d) : null;
      return S && { ...S, e, L, R: Rr };
    });
    if (strips.some((s) => !s)) continue;
    // places a core can stand
    const pool = [], full = (e) => e.d < sl + BEHIND, coreD = (e) => (full(e) ? e.d : sl);
    const slot = (S, e, s0, s1, dc, kind) => {
      const rect = poly([pt(e, s0, e.d), pt(e, s1, e.d), pt(e, s1, e.d - dc), pt(e, s0, e.d - dc)]);
      if (P.regionArea(P.difference(rect, G)) > 0.05) return;
      const flip = s1 - s0 > CORE.stairW + 0.01 && Math.hypot(...sub(pt(e, s1, e.d), mid)) > Math.hypot(...sub(pt(e, s0, e.d), mid)), x0 = flip ? s1 - CORE.stairW : s0, stair = poly([pt(e, x0, e.d), pt(e, x0 + CORE.stairW, e.d), pt(e, x0 + CORE.stairW, e.d - Math.min(dc, CORE.stairL)), pt(e, x0, e.d - Math.min(dc, CORE.stairL))]);
      const near = [], reachOut = Math.max(1.6, c * 0.5 + 0.95), sb = P.bbox(stair[0].outer);
      for (let i = 0; i < n; i++) { const p = pts[i]; if (p[0] < sb.x0 - reachOut || p[0] > sb.x1 + reachOut || p[1] < sb.y0 - reachOut || p[1] > sb.y1 + reachOut) continue; const d = P.inRegion(p, stair) ? 0 : P.ringDist(p, stair[0].outer); if (d < reachOut) near.push([i, d]); }
      if (!near.length) return;
      pool.push({ S, e, s0, s1, dc, rect, kind, flip, c: P.centroid(stair[0].outer), d: walks(adj, near, n), near });
    };
    const wStair = sideCoreWidth(0), perMain = Math.max(1, Math.ceil(total / 4)), wMain = total ? sideCoreWidth(Math.ceil(total / perMain)) : wStair;
    const gap = Math.max(2, strips.reduce((t, S) => t + S.s1 - S.s0, 0) / 60);          // spacing of the places tried (m)
    for (const S of strips) for (let k = 0, m = Math.max(1, Math.round((S.s1 - S.s0) / gap)); k <= m; k++) for (const [w, kind] of wMain > wStair ? [[wMain, 'main'], [wStair, 'stair']] : [[wStair, 'main']]) {
      const s0 = S.s0 + (S.s1 - S.s0 - w) * k / m; if (s0 < S.s0 - 1e-6 || S.s1 - S.s0 < w) continue;
      const a = s0 - S.s0, z = S.s1 - s0 - w;
      if ((a > 0.05 && a < 4) || (z > 0.05 && z < 4) || (a <= 0.05 && (S.L.endOf != null || S.L.min)) || (z <= 0.05 && (S.R.endOf != null || S.R.min))) continue;
      slot(S, S.e, s0, s0 + w, coreD(S.e), kind);
    }
    for (const q of dark) for (const S of strips.filter((t) => t.e === q.e)) for (const [w, kind] of [[wMain, 'main'], [wStair, 'stair']]) { slot(S, q.e, -q.w, Math.max(0, w - q.w), q.e.d, kind); if (pool.at(-1)) pool.at(-1).dark = pool.at(-1).e === q.e && Math.abs(pool.at(-1).s0 + q.w) < 1e-6 ? q : undefined; }
    // cores of the building above stand here already: each must sit against a corridor of this plan
    const fixed = [];
    for (const plan of o.fixed || []) {
      let got = null;
      for (const S of strips) {
        const e = S.e, q = plan.shape.outer.map((p) => { const v = sub(p, e.a); return [v[0] * e.u[0] + v[1] * e.u[1], v[0] * e.n[0] + v[1] * e.n[1]]; }), k = P.bbox(q);
        if (Math.abs(k.w * k.h - P.shapeArea(plan.shape)) > 0.3 || Math.abs(k.y1 - e.d) > 0.08 || k.x1 < S.s0 - 0.1 && k.x0 > -0.1 || k.x0 > S.s1 + 0.1) continue;
        const d1 = dark.find((t) => t.e === e && Math.abs(k.x0 + t.w) < 0.1), st = plan.parts.filter((t) => t.kind === 'stair');
        if (k.x0 < S.s0 - 0.1 && !d1) continue;
        const near = pts.map((p, i) => [i, Math.min(...st.map((t) => (P.inShape(p, t.shape) ? 0 : P.ringDist(p, t.shape.outer))))]).filter(([, d]) => d < Math.max(1.6, c * 0.5 + 0.95));
        if (near.length) { got = { S, e, s0: k.x0, s1: k.x1, dc: k.h, rect: [plan.shape], kind: 'fixed', plan, c: st[0].rect.c, d: walks(adj, near, n), near, dark: d1 }; break; }
      }
      if (!got) { fixed.length = 0; break; }
      fixed.push(got);
    }
    if (o.fixed && !fixed.length) continue;
    pool.push(...fixed);
    const mains = pool.filter((q) => q.kind === 'main'), stairs = pool.filter((q) => q.kind === (wMain > wStair ? 'stair' : 'main'));
    if (!mains.length && !fixed.length) continue;
    const two = need.stairs >= 2, dead = (rules.max_dead_end ?? 15) - 0.4, travel = rules.max_travel;
    pool.forEach((q, i) => { q.no = i; });
    const every = Math.max(1, Math.floor(n / 90)), pair = new Map(), between = (a, b) => { const k = a.no * 4096 + b.no; let v = pair.get(k); if (v === undefined) { v = Math.min(...b.near.map(([i]) => a.d[i])); pair.set(k, v); } return v; };
    const clashes = new Int8Array(pool.length ** 2).fill(-1), clash = (a, b) => { const k = a.no * pool.length + b.no; if (clashes[k] < 0) clashes[k] = clashOf(a, b) ? 1 : 0; return clashes[k] === 1; };
    const clashOf = (a, b) => a.e === b.e ? a.s0 < b.s1 + (a.s0 < b.s0 ? 0 : 4) && b.s0 < a.s1 + (b.s0 < a.s0 ? 0 : 4) : P.regionArea(P.intersect(a.rect, b.rect)) > 0.02;
    // `most`: a set at least this bad is not kept, so its walks are followed no further
    const judge = (set, most = Infinity) => {
      let sep = 0, worst = 0, longest = 0;
      const centre = set.reduce((t, q) => [t[0] + q.c[0] / set.length, t[1] + q.c[1] / set.length], [0, 0]);
      const waste = set.reduce((t, q) => t + (q.dark ? -0.6 * P.regionArea(q.dark.shape) : (q.s1 - q.s0) * q.dc), 0) / gross * 100;
      const lift = Math.max(0, ...set.filter((q) => q.kind === 'main').slice(0, 1).map((q) => Math.hypot(q.c[0] - mid[0], q.c[1] - mid[1]))) * 0.12;
      const off = Math.hypot(centre[0] - mid[0], centre[1] - mid[1]), one = set.length > 1 && set.every((q) => q.e === set[0].e) ? 0.6 : 0;
      const total = () => (two && sep < o.sepNeed + 0.1 ? 40 + 4 * (o.sepNeed - sep) : 0) + (two ? Math.max(0, worst - dead) * 5 : 0) + Math.max(0, longest - travel) * 5 + waste + lift + 0.05 * off + one;
      for (const a of set) for (const b of set) sep = Math.max(sep, Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]));
      const duo = []; for (let x = 0; x < set.length; x++) for (let y = x + 1; y < set.length; y++) duo.push([set[x].d, set[y].d, between(set[x], set[y])]);
      for (let i = 0; i < n; i += every) {
        let near = Infinity, stub = Infinity;
        for (const a of set) near = Math.min(near, a.d[i]);
        stub = near;
        for (const [a, b, ab] of duo) { const v = (a[i] + b[i] - ab) / 2; if (v < stub) stub = v > 0 ? v : 0; }
        if (stub > worst || near > longest) { worst = Math.max(worst, stub); longest = Math.max(longest, near); if (total() >= most) return Infinity; }
      }
      return total();
    };
    let sets = [];
    const KEEP = 24, keep = (list) => list.sort((p, q) => p.v - q.v).slice(0, KEEP);
    if (fixed.length) sets.push({ set: fixed, v: judge(fixed) });
    else for (const a of mains) sets.push({ set: [a], v: judge([a]) });
    sets = perMain > 1 || two ? sets : keep(sets);
    const done = [], enough = fixed.length && sets[0].v < 30;
    if ((!two && perMain === 1) || enough) done.push(...sets);
    for (let k = fixed.length ? fixed.length + 1 : 2; k <= (enough ? 0 : fixed.length + 6); k++) {
      const add = !fixed.length && k <= perMain ? mains : stairs, next = [], best = [];      // best: the KEEP lowest values so far, in order
      for (const { set } of sets) for (const b of add) {
        if (set.some((a) => clash(a, b))) continue;
        const s = [...set, b], v = judge(s, best.length < KEEP ? Infinity : best[KEEP - 1]);
        if (v === Infinity && best.length === KEEP) continue;
        next.push({ set: s, v });
        let i = best.length; while (i && best[i - 1] > v) i--; best.splice(i, 0, v); if (best.length > KEEP) best.pop();
      }
      if (!next.length) break;
      sets = keep(next); if (k >= perMain && (k >= 2 || !two)) done.push(...sets);
      if (sets[0].v < 30 && (fixed.length || k >= Math.max(perMain, two ? 2 : 1) + (dark.length ? 1 : 0))) break;
    }
    done.sort((p, q) => p.v - q.v);
    // a few different placements, not neighbours of the same one
    const tryList = [];
    for (const q of done) { if (tryList.length >= (o.homes ? 7 : 1)) break; if (!tryList.some((t) => t.set.length === q.set.length && t.set.every((a, i) => Math.hypot(a.c[0] - q.set[i].c[0], a.c[1] - q.set[i].c[1]) < 1.9))) tryList.push(q); }
    for (const { set, v } of tryList) {
      const coreR = set.map((q) => q.rect[0]);
      const caps = ends.map((e) => [E(e.prev), E(e.next)]);
      const flips = ends.length <= 2 ? [...Array(2 ** ends.length).keys()] : [0, 1, 2 ** ends.length - 1, 0b101010 % 2 ** ends.length];
      let best = null;
      for (const f of o.homes ? flips : [0]) {
        const capper = new Map(ends.map((e, i) => [e.id, caps[i][(f >> i) & 1].id]));
        const intervals = [];
        for (const S of strips) {
          const here = set.filter((q) => q.S === S || q.e === S.e).filter((q) => q.s1 > S.s0 + 0.01).sort((a, b) => a.s0 - b.s0), marks = [];
          let s = S.s0, left = { ...S.L };
          const push = (e1, right) => { if (e1 - s > 0.3) marks.push({ s0: s, s1: e1, left, right }); else { left.gone = true; right.gone = true; } };
          for (const q of here) {
            const behind = S.e.d - q.dc > 0.05 ? { depth: S.e.d - q.dc, core: q } : null, r = behind ? { behind } : {};
            push(Math.max(s, q.s0), r); s = q.s1; left = behind ? { behind } : {};
          }
          push(S.s1, { ...S.R });
          for (const m of marks) {
            for (const [side, x] of [['left', m.left], ['right', m.right]]) {
              if (x.endOf != null) { if (capper.get(x.endOf) === S.e.id) { x.cap = c; x.capId = x.endOf; } else x.over = x.endOf; x.own = 0; }
              if (x.behind) {
                const q = x.behind.core, w = q.s1 - q.s0, both = w >= 6.6 && marks.some((t) => Math.abs(t.s1 - q.s0) < 0.01) && marks.some((t) => Math.abs(t.s0 - q.s1) < 0.01);
                const only = !both && marks.some((t) => Math.abs(t.s1 - q.s0) < 0.01) && marks.some((t) => Math.abs(t.s0 - q.s1) < 0.01);
                const take = both ? w / 2 : only ? (side === 'right' ? w : 0) : w;
                if (take) { const a0 = side === 'right' ? q.s0 : q.s1 - take; x.legShape = P.intersect(P.intersect(S.region, S.slab(a0, a0 + take)), poly([pt(S.e, a0, 0), pt(S.e, a0 + take, 0), pt(S.e, a0 + take, x.behind.depth), pt(S.e, a0, x.behind.depth)])); x.leg = P.regionArea(x.legShape); }
              }
            }
            const len = (S.area(m.s1) - S.area(m.s0)) / S.depth;
            intervals.push({ strip: S, s0: m.s0, s1: m.s1, len, depth: S.depth, left: m.left, right: m.right });
          }
        }
        const pick = o.homes ? settleCaps(intervals, o.types) : { cost: 0, pick: [] };
        if (pick && (!best || pick.cost < best.cost)) best = { cost: pick.cost, intervals, pick: pick.pick };
      }
      if (!best) continue;
      const homes = o.homes ? cutHomes(best.intervals, best.pick) : [];
      let corridor = corr0;
      for (const h of homes) for (const id of h.cap) {
        // the corridor stops at the wall of the home across its end
        const e = E(id), S = h.strip, inner = S.e.next === id ? h.s0 : h.s1, far = S.e.next === id ? 400 : -400;
        const piece = P.intersect(corridor, poly([S.W(inner, -200), S.W(inner + far, -200), S.W(inner + far, 200), S.W(inner, 200)])).filter((q) => bar || P.regionDistance([q], [{ outer: [e.a, e.b, pt(e, e.len, 0.1), pt(e, 0, 0.1)], holes: [] }]) < 0.5);
        h.shape = P.union(h.shape, piece); corridor = P.difference(corridor, piece);
      }
      const left = Array(perMain).fill(0).map((_, i) => Math.floor(total / perMain) + (i < total % perMain ? 1 : 0)); let serv = need.service, lifts = need.lifts;
      let mi = 0;
      const plans = set.map((q, i) => {
        if (q.plan) return q.plan;
        const main = q.kind === 'main' && mi < perMain, k = main ? left[mi++] : 0, sv = main && serv && k > 1 ? 1 : 0; serv -= sv; lifts -= k - sv;
        return sideCore({ w: q.s1 - q.s0, d: q.dc, lifts: k - sv, service: sv, fire: main ? need.fire : 0, no: i + 1 }, (p) => pt(q.e, q.flip ? q.s1 - p[0] : q.s0 + p[0], q.e.d - p[1]));
      });
      const unused = dark.filter((q) => !set.some((t) => t.dark === q)).map((q) => ({ ...q, shape: P.difference(q.shape, coreR) })).filter((q) => P.regionArea(q.shape) > 0.5);
      const stores = unused.flatMap((q) => q.shape.map((s) => ({ shape: s, rect: null, kind: 'side', stairs: 0, lifts: 0, parts: [{ kind: 'store', label: 'Stores and plant', shape: s, rect: null, door: null }] })));
      out.push({ kind: 'wings', cost: best.cost, depth: Math.max(...long.map((e) => e.d)), cores: [...coreR, ...stores.map((q) => q.shape)], corridor, plans: [...plans, ...stores], homes, fail: v >= 30 ? v : 0, deep: Math.max(...long.map((e) => e.d)) });
    }
  }
  return out;
}

/**
 * The plan of one floor, or null. o: { kind, mix, c (corridor width), need (coreNeed), rules, ftf, axis, carried: { cores, plans } }.
 * `measure(plan, beats)` rates a finished plan (failures of the room and escape checks); the best few are measured. It may stop
 * early, with any cost that no longer `beats` the best so far. `made` keeps the finished plans for a second call with the same F and o.
 */
export function setOutPlan(F, o, measure, made = {}) {
  if (!made.plans) made.plans = finishedPlans(F, o);
  let best = null;
  for (const { score, plan } of made.plans) {
    const beats = (cost) => !best || score + cost < best.s - 1e-9, s = score + (measure ? measure(plan, beats) : 0);
    if (!best || s < best.s - 1e-9) best = { s, plan };
  }
  return best?.plan || null;
}
/** The few best plans of a floor by their homes and floor area, best first: [{ score, plan }]. */
function finishedPlans(F, o) {
  if (!F.length) return [];
  const at = P.regionCentroid(F), G = rot(F, at, -o.axis), area = P.regionArea(F), fr = P.mrr(P.regionPts(F));
  const homes = o.kind === 'residential' || o.kind === 'hotel', types = homes ? program(o.mix) : [];
  types.memo = new Map();
  if (homes && !types.length) return [];
  const opt = { ...o, homes, types, sepNeed: Math.hypot(fr.w, fr.d) / 3, carried: null };
  if (o.carried) {
    opt.carried = rot(o.carried.cores, at, -o.axis);
    opt.carriedZone = rot(o.carried.zone || [], at, -o.axis);
    opt.carriedPlans = (o.carried.plans || []).map((q) => movePlan(q, at, -o.axis));
  }
  let list = blockPlans(G, opt);
  // a wing plan round the cores that come down, where they stand against its corridor
  if (opt.carried && homes && opt.carriedPlans.length) list.push(...wingPlans(G, { ...opt, fixed: opt.carriedPlans.filter((q) => q.stairs) }));
  if (!opt.carried) {
    if (homes || !list.length) list.push(...wingPlans(G, opt));
    // compact plates also take their block the other way round
    if (fr.w < 1.6 * fr.d && !(fr.w - fr.d < 0.1 && area > 0.995 * fr.w * fr.d)) { const T = (R) => rot(R, [0, 0], Math.PI / 2); list.push(...blockPlans(T(G), opt).map((q) => turnPlan(q))); }
  }
  for (const q of list) {
    q.nia = homes ? q.homes.reduce((t, h) => t + (h.area = P.regionArea(h.shape)), 0) : area - P.regionArea(q.cores);
    q.score = q.cost * 0.55 + 100 * (1 - q.nia / area) * 1.0 + (q.fail || 0) + (q.kind === 'wings' && q.deep > EASY_SPAN + 0.05 ? 3 : 0);
  }
  list.sort((p, q) => p.score - q.score);
  const best = []; for (const q of list) { if (best.length >= (homes ? 6 : 1)) break; if (sound(q, area, homes)) best.push(q); }      // looked at from the best down
  return best.map((q) => ({ score: q.score, plan: finish(q, at, o.axis, homes) }));
}
/** Nothing lost, nothing twice, every home in one piece. */
function sound(q, area, homes) {
  if (!homes) return true;
  const sum = q.nia + P.regionArea(q.cores) + P.regionArea(q.corridor);
  // a home with a long thin arm is not a home
  if (q.homes.some((h) => h.area - P.regionArea(P.offset(P.offset(h.shape, -1.3), 1.3)) > 10)) return false;
  // nor is a corridor as wide as a room a corridor
  if (P.regionArea(P.offset(P.offset(q.corridor, -2.2), 2.2)) > 12) return false;
  return Math.abs(sum - area) < Math.max(1.5, 0.004 * area) && q.homes.every((h) => h.shape.filter((s) => P.shapeArea(s) > 0.05).length === 1 && !h.shape.some((s) => s.holes?.length));
}
/** Moves a core plan (turn about c by angle a). */
export function movePlan(q, c, a) {
  const f = (p) => P.rot(p, c, a), v = (p) => P.rot(p, [0, 0], a), r = (k) => (k ? { ...k, c: f(k.c), angle: k.angle + a } : null);
  return { ...q, shape: P.mapShape(q.shape, f), rect: r(q.rect), parts: q.parts.map((s) => ({ ...s, shape: P.mapShape(s.shape, f), rect: r(s.rect), ...(s.run != null ? { run: s.run + a } : {}), door: s.door ? { ...s.door, p: f(s.door.p), n: v(s.door.n) } : null })) };
}
const turnPlan = (q) => { const a = -Math.PI / 2, T = (R) => rot(R, [0, 0], a); return { ...q, cores: T(q.cores), corridor: T(q.corridor), plans: q.plans.map((s) => movePlan(s, [0, 0], a)), homes: q.homes.map((h) => ({ ...h, shape: T(h.shape) })) }; };
function finish(q, at, axis, homes) {
  const W = (R) => rot(R, at, axis), plans = q.plans.map((s) => movePlan(s, at, axis)), cores = W(q.cores);
  const units = q.homes.map((h) => { const shape = W(h.shape.filter((s) => P.shapeArea(s) > 0.05)); return { shape, area: P.regionArea(shape), type: h.type, planned: h.planned, facade: null }; });
  if (homes) {
    const all = [...cores, ...W(q.corridor)];
    units.forEach((u, i) => { u.facade = facadeOf(u, [...all, ...units.flatMap((v, j) => (j === i ? [] : v.shape))]); });
  }
  return { units, cores, corePlans: plans, walk: [...W(q.corridor), ...plans.flatMap((s) => s.parts.filter((t) => t.kind === 'lobby').map((t) => t.shape))], corridor: W(q.corridor), stairs: stairsOf(plans), depth: q.depth, kind: q.kind };
}
/** Longest stretch of outside wall of a home: its middle, direction out and the whole length of outside wall. */
function facadeOf(u, others) {
  let best = null, w = 0;
  for (const s of u.shape) { const r = P.ccw(s.outer); for (let k = 0; k < r.length; k++) {
    const a = r[k], b = r[(k + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) continue;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
    if (P.inRegion([m[0] + n[0] * 0.45, m[1] + n[1] * 0.45], others)) continue;
    w += L; if (!best || L > best.L) best = { L, p: m, n };
  } }
  return best ? { p: best.p, n: best.n, w } : null;
}
