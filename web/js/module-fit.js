// Homes of fixed sizes fitted to the plot outline.
//
// The user gives each home type its size: Length = frontage along the corridor and facade, Width = depth from the
// corridor to the facade (for example 1 bedroom 8.5 × 9.3 m, 2 bedroom 12.8 × 9.3 m, 3 bedroom 18.0 × 9.3 m), and
// optionally a target share. From the plot's buildable outline (inside the setbacks) three kinds of floor plate are
// set out with a double-loaded corridor, plate depth = 2 × the deepest home + the corridor:
//   - a perimeter block that follows the outline, with a courtyard;
//   - parallel bars along the long side of the plot, the distance between buildings apart;
//   - one slab along the long side.
// Each straight stretch of corridor frontage is filled with whole homes: every combination of types that fits is
// tried, and the one chosen gives the most homes, the most floor area, or the mix closest to the target shares
// (the user picks). Homes keep their exact size; what is left at the end of a stretch is reported, never stretched.
// Corners and bar ends are kept for cores (stairs and lifts). Nothing here is a code check: the usual Checks
// (escape distance, dead ends, stairs apart) run on the result like on any other plan.
import * as P from './poly.js';

export const DEFAULT_MODULES = [
  { key: 'm1', label: '1 Bedroom', length: 8.5, width: 9.3, countsAs: 'b1', share: 0 },
  { key: 'm2', label: '2 Bedroom', length: 12.8, width: 9.3, countsAs: 'b2', share: 0 },
  { key: 'm3', label: '3 Bedroom', length: 18.0, width: 9.3, countsAs: 'b3', share: 0 },
];
export const COUNTS_AS = ['studio', 'b1', 'b2', 'b3', 'b4'];
export const OBJECTIVES = { homes: 'Most homes', area: 'Most floor area', mix: 'Closest to the target shares' };
const MAX_COMBOS = 250000;

export function normaliseModules(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Add at least one home type.');
  if (list.length > 8) throw new Error('Use at most 8 home types.');
  return list.map((m, i) => {
    const length = Number(m.length), width = Number(m.width), share = Number(m.share) || 0;
    if (!(length >= 3 && length <= 40)) throw new Error(`${m.label || 'Type ' + (i + 1)}: length must be 3–40 m.`);
    if (!(width >= 4 && width <= 20)) throw new Error(`${m.label || 'Type ' + (i + 1)}: width (depth) must be 4–20 m.`);
    if (share < 0 || share > 100) throw new Error(`${m.label || 'Type ' + (i + 1)}: share must be 0–100 %.`);
    const countsAs = COUNTS_AS.includes(m.countsAs) ? m.countsAs : 'b2';
    return { key: String(m.key || `m${i + 1}`).slice(0, 12), label: String(m.label || `Type ${i + 1}`).slice(0, 40), length, width, countsAs, share };
  });
}

// ------------------------------------------------------------------ packing one straight stretch
/** Every maximal combination of whole homes on a stretch of length R (nothing more fits after it). */
function combos(R, mods) {
  const out = [], minL = Math.min(...mods.map((m) => m.length)), n = new Array(mods.length).fill(0);
  let count = 0;
  const rec = (i, left) => {
    if (count > MAX_COMBOS) return;
    if (i === mods.length - 1) {
      n[i] = Math.floor((left + 1e-6) / mods[i].length);
      const rest = left - n[i] * mods[i].length;
      if (rest < minL - 1e-6) { out.push({ n: n.slice(), left: rest }); count++; }
      return;
    }
    for (let k = Math.floor((left + 1e-6) / mods[i].length); k >= 0; k--) { n[i] = k; rec(i + 1, left - k * mods[i].length); }
  };
  rec(0, R);
  return out;
}

function choose(R, mods, objective, totals) {
  const list = combos(R, mods);
  if (!list.length) return { n: new Array(mods.length).fill(0), left: R };
  const homes = (c) => c.n.reduce((a, b) => a + b, 0), used = (c) => R - c.left;
  if (objective === 'homes') return list.reduce((b, c) => (homes(c) > homes(b) || (homes(c) === homes(b) && used(c) > used(b) + 1e-6) ? c : b));
  if (objective === 'area') return list.reduce((b, c) => (used(c) > used(b) + 1e-6 || (Math.abs(used(c) - used(b)) <= 1e-6 && homes(c) > homes(b)) ? c : b));
  // mix: among the fillings that leave less than the shortest home, the one that brings the running mix closest
  const tot = mods.reduce((t, m) => t + m.share, 0) || 1, target = mods.map((m) => m.share / tot);
  const dev = (c) => {
    const t = totals.map((v, i) => v + c.n[i]), s = t.reduce((a, b) => a + b, 0) || 1;
    return t.reduce((a, v, i) => a + (v / s - target[i]) ** 2, 0);
  };
  return list.reduce((b, c) => (dev(c) < dev(b) - 1e-9 || (Math.abs(dev(c) - dev(b)) <= 1e-9 && used(c) > used(b)) ? c : b));
}

/** Order along a stretch: types interleaved, the longest homes at the ends. */
function order(n, mods) {
  const seq = [], left = n.slice(), total = n.reduce((a, b) => a + b, 0);
  for (let s = 0; s < total; s++) {
    let pick = -1, best = -Infinity;
    left.forEach((c, i) => { if (!c) return; const want = ((s + 1) * n[i]) / total - (n[i] - c); const score = want + (s === 0 || s === total - 1 ? mods[i].length / 100 : 0); if (score > best) { best = score; pick = i; } });
    left[pick]--; seq.push(pick);
  }
  return seq;
}

// ------------------------------------------------------------------ geometry
function simplify(ring) {
  let r = P.ccw(ring).filter((p, i, a) => Math.hypot(p[0] - a[(i + 1) % a.length][0], p[1] - a[(i + 1) % a.length][1]) > 0.3);
  for (let changed = true; changed && r.length > 3;) {
    changed = false;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i - 1 + r.length) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (Math.abs(cr) / (la * lc || 1) < 0.02) { r.splice(i, 1); changed = true; break; }
    }
  }
  return r;
}

/** Straight stretches along a ring for homes `depth` deep, inside the ring (side 'in') or outside it ('out'). */
function ringRuns(ring, depth, side) {
  const r = simplify(ring), n = r.length, runs = [];
  if (n < 3) return runs;
  const angle = (i) => { // interior angle at vertex i of a CCW ring, 0..2π
    const a = r[(i - 1 + n) % n], b = r[i], c = r[(i + 1) % n];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    let t = Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]);
    if (t < 0) t += 2 * Math.PI;
    return 2 * Math.PI - t;
  };
  const cut = (alpha) => {
    if (side === 'in') return Math.abs(depth / Math.tan(alpha / 2));
    const beta = 2 * Math.PI - alpha;
    return beta < Math.PI - 1e-6 ? depth / Math.tan(beta / 2) : 0;
  };
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], inward = [-u[1], u[0]], nrm = side === 'in' ? inward : [-inward[0], -inward[1]];
    const t0 = cut(angle(i)), t1 = cut(angle((i + 1) % n)), len = L - t0 - t1;
    if (len > 2) runs.push({ start: [a[0] + u[0] * t0, a[1] + u[1] * t0], u, n: nrm, len, depth });
  }
  return runs;
}

function rect(o, u, n, s0, s1, d0, d1) {
  const pt = (s, d) => [o[0] + u[0] * s + n[0] * d, o[1] + u[1] * s + n[1] * d];
  return P.ccw([pt(s0, d0), pt(s1, d0), pt(s1, d1), pt(s0, d1)]);
}

/** Fill the runs with homes; returns homes, the strips used and what is left. */
function fillRuns(runs, mods, objective, plate) {
  const homes = [], strips = [], totals = new Array(mods.length).fill(0);
  let left = 0, frontage = 0;
  const sorted = runs.map((r, i) => ({ r, i })).sort((a, b) => b.r.len - a.r.len);
  for (const { r } of sorted) {
    const D = r.depth, c = choose(r.len, mods, objective, totals);
    c.n.forEach((v, i) => (totals[i] += v));
    let s = c.left / 2; // what is left is split between the two ends of the stretch
    frontage += r.len; left += c.left;
    strips.push(rect(r.start, r.u, r.n, 0, r.len, 0, D));
    for (const i of order(c.n, mods)) {
      const m = mods[i];
      // the home's back wall is on the corridor; a shallower type leaves its depth difference at the facade
      const ring = rect(r.start, r.u, r.n, s, s + m.length, D - m.width, D);
      const inside = P.regionArea(P.intersect([{ outer: ring, holes: [] }], plate)) >= 0.98 * m.length * m.width;
      if (inside) homes.push({ key: m.key, type: m.countsAs, label: m.label, length: m.length, width: m.width, ring,
        facade: { p: [r.start[0] + r.u[0] * (s + m.length / 2) + r.n[0] * (D - m.width), r.start[1] + r.u[1] * (s + m.length / 2) + r.n[1] * (D - m.width)], n: [-r.n[0], -r.n[1]], w: m.length } });
      else left += m.length;
      s += m.length;
    }
  }
  return { homes, strips, left, frontage };
}

function summarise(name, kind, plate, corridor, fill, mods, ctx, extra = {}) {
  const gross = P.regionArea(plate), nia = fill.homes.reduce((t, h) => t + h.length * h.width, 0);
  const by = Object.fromEntries(mods.map((m) => [m.key, 0]));
  fill.homes.forEach((h) => by[h.key]++);
  const used = P.unionAll([...fill.strips.map((r) => [{ outer: r, holes: [] }]), corridor]);
  const cores = P.difference(plate, used).filter((s) => P.shapeArea(s) > 4);
  const ftf = ctx.ftf, b = ctx.brief || {};
  let floors = Math.max(1, Math.min(b.max_floors || 99, Math.floor((b.max_height || 1e9) / ftf)));
  if (b.max_far && ctx.plotArea && gross > 0) floors = Math.max(1, Math.min(floors, Math.floor((b.max_far * ctx.plotArea) / gross)));
  return { name, kind, plate, corridor, cores, homes: fill.homes, counts: by, homesPerFloor: fill.homes.length, nia, gross,
    efficiency: gross ? nia / gross : 0, leftover: fill.left, frontage: fill.frontage, floors, totalHomes: fill.homes.length * floors,
    gfa: gross * floors, far: ctx.plotArea ? (gross * floors) / ctx.plotArea : 0, ...extra };
}

// Daylight screen for homes facing each other across a courtyard or the gap between bars: BRE 209's 25° rule. If the
// opposite block rises more than 25° above the centre of the lowest windows (taken 2 m above ground), facing homes on
// the lower floors are likely to have a vertical sky component under 27%. A screen, not a daylight study.
export const DAYLIGHT_RULE = 'BRE 209 (Littlefair 2022): obstruction under 25° from the lowest window centre keeps VSC around 27% or more.';
export function facingDaylight(width, floors, ftf, base = 2) {
  if (!(width > 0) || !(floors > 0)) return null;
  const H = floors * ftf, angle = Math.atan(Math.max(0, H - base) / width) * 180 / Math.PI;
  const maxFloors = Math.max(0, Math.floor((width * Math.tan(25 * Math.PI / 180) + base) / ftf));
  return { width, height: H, angle, ok: angle <= 25 + 1e-9, maxFloors, rule: DAYLIGHT_RULE };
}
function perimeterOption(B, mods, objective, ctx) {
  const big = B.reduce((x, s) => (!x || P.shapeArea(s) > P.shapeArea(x) ? s : x), null);
  if (!big) return null;
  const W = Math.max(...mods.map((m) => m.width)), c = ctx.corridor, T = 2 * W + c;
  const O = [{ outer: simplify(big.outer), holes: [] }];
  const court = P.offset(O, -T).filter((s) => P.shapeArea(s) > 25);
  if (!court.length) return null;
  const plate = P.difference(O, court);
  const corridor = P.difference(P.offset(O, -W), P.offset(O, -(W + c)));
  const runs = [...ringRuns(O[0].outer, W, 'in'), ...court.flatMap((s) => ringRuns(s.outer, W, 'out'))];
  const f = fillRuns(runs, mods, objective, plate);
  const o = summarise('Perimeter block following the plot outline', 'perimeter', plate, corridor, f, mods, ctx,
    { masses: [{ shapes: plate.map((s) => ({ outer: s.outer, holes: s.holes || [] })) }], courtyard: P.regionArea(court) });
  // the narrowest courtyard decides: its width across (twice the largest circle that fits)
  const width = Math.min(...court.map((s) => 2 * P.halfWidth([s])));
  o.facing = { what: 'courtyard', ...facingDaylight(Math.round(width * 10) / 10, o.floors, ctx.ftf) };
  return o;
}

/** The homes fitted into floor plates that are already drawn (the current design's residential buildings): homes
 *  along every facade, the corridor behind them, a courtyard ring of homes where the plate is deep enough. */
function existingOption(masses, mods, objective, ctx) {
  const W = Math.max(...mods.map((m) => m.width)), c = ctx.corridor;
  const plates = [], corridors = [], runs = [], kept = [];
  for (const x of masses || []) {
    for (const s of x.shapes || []) {
      if (s.holes?.length) continue; // courtyards drawn into a footprint: not handled here
      const O = [{ outer: simplify(s.outer), holes: [] }];
      const inner = P.offset(O, -W);
      if (!P.regionArea(inner)) continue; // shallower than one home
      const court = P.offset(O, -(2 * W + c)).filter((q) => P.shapeArea(q) > 25);
      const plate = court.length ? P.difference(O, court) : O;
      const corr = court.length ? P.difference(inner, P.offset(O, -(W + c))) : inner;
      plates.push(...plate); corridors.push(...corr);
      runs.push(...ringRuns(O[0].outer, W, 'in'), ...court.flatMap((q) => ringRuns(q.outer, W, 'out')));
      kept.push({ id: x.id, name: x.name, floors: x.floors, ftf: x.ftf, base: x.base, shapes: plate.map((q) => ({ outer: q.outer, holes: q.holes || [] })) });
    }
  }
  if (!plates.length) return null;
  const f = fillRuns(runs, mods, objective, plates);
  const o = summarise('Your current buildings', 'existing', plates, corridors, f, mods, ctx, { masses: kept });
  o.floors = Math.max(...kept.map((k) => k.floors || 1));
  o.totalHomes = kept.reduce((t, k) => t + f.homes.filter((h) => P.regionArea(P.intersect([{ outer: h.ring, holes: [] }], k.shapes)) > 1).length * (k.floors || 1), 0);
  o.gfa = kept.reduce((t, k) => t + P.regionArea(k.shapes) * (k.floors || 1), 0);
  o.far = ctx.plotArea ? o.gfa / ctx.plotArea : 0;
  return o;
}

/** Directions worth trying for bars: the plot's long and short axis, and every long edge of the outline. */
export function barDirections(big) {
  const k = P.mrr(big.outer), dirs = [{ ang: k.angle, why: 'the long side' }, { ang: k.angle + Math.PI / 2, why: 'the short side' }];
  const r = simplify(big.outer), edges = r.map((p, i) => { const q = r[(i + 1) % r.length]; return { L: Math.hypot(q[0] - p[0], q[1] - p[1]), ang: Math.atan2(q[1] - p[1], q[0] - p[0]) }; })
    .filter((e) => e.L >= 20).sort((x, y) => y.L - x.L).slice(0, 4);
  const same = (a1, a2) => { let d = Math.abs(((a1 - a2) % Math.PI + Math.PI) % Math.PI); d = Math.min(d, Math.PI - d); return d < (4 * Math.PI) / 180; };
  for (const e of edges) if (!dirs.some((d) => same(d.ang, e.ang))) dirs.push({ ang: e.ang, why: `the ${Math.round(e.L)} m edge` });
  return dirs;
}

function barOptions(B, mods, objective, ctx) {
  const big = B.reduce((x, s) => (!x || P.shapeArea(s) > P.shapeArea(x) ? s : x), null);
  if (!big) return [];
  const W = Math.max(...mods.map((m) => m.width)), c = ctx.corridor, T = 2 * W + c, E = W, minL = Math.min(...mods.map((m) => m.length));
  const gap = Math.max(ctx.separation, 0), centre = P.regionCentroid([big]);
  const cands = [];
  for (const dir of barDirections(big)) {
    const u = [Math.cos(dir.ang), Math.sin(dir.ang)], v = [-u[1], u[0]];
    const xs = big.outer.map((p) => (p[0] - centre[0]) * u[0] + (p[1] - centre[1]) * u[1]);
    const ys = big.outer.map((p) => (p[0] - centre[0]) * v[0] + (p[1] - centre[1]) * v[1]);
    const xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys), span = yb - ya;
    const at = (x, y) => [centre[0] + u[0] * x + v[0] * y, centre[1] + u[1] * x + v[1] * y];
    const nMax = Math.max(0, Math.floor((span + gap) / (T + gap)));
    const counts = [...new Set([nMax, nMax - 1, 1].filter((n) => n >= 1))];
    for (const count of counts) {
      const total = count * T + (count - 1) * gap, slack = span - total;
      // the group of bars against one side, centred, or against the other: on an irregular outline it matters
      for (const shift of [...new Set([0, slack / 2, slack].map((x) => Math.round(x * 10) / 10))]) {
        const bars = [];
        for (let j = 0; j < count; j++) {
          const y0 = ya + shift + j * (T + gap), y1 = y0 + T;
          let best = null, cur = null;
          for (let x = xa; x <= xb + 1e-6; x += 0.5) {
            const ok = [y0 + 0.05, (y0 + y1) / 2, y1 - 0.05].every((y) => P.inRegion(at(x, y), B));
            if (ok) { if (!cur) cur = [x, x]; else cur[1] = x; } else if (cur) { if (!best || cur[1] - cur[0] > best[1] - best[0]) best = cur; cur = null; }
          }
          if (cur && (!best || cur[1] - cur[0] > best[1] - best[0])) best = cur;
          if (!best || best[1] - best[0] < 2 * E + minL) continue;
          bars.push({ x0: best[0], x1: best[1], y0, y1 });
        }
        if (!bars.length) continue;
        const plate = [], corridor = [], runs = [];
        for (const bar of bars) {
          plate.push({ outer: P.ccw([at(bar.x0, bar.y0), at(bar.x1, bar.y0), at(bar.x1, bar.y1), at(bar.x0, bar.y1)]), holes: [] });
          corridor.push({ outer: P.ccw([at(bar.x0 + E, bar.y0 + W), at(bar.x1 - E, bar.y0 + W), at(bar.x1 - E, bar.y0 + W + c), at(bar.x0 + E, bar.y0 + W + c)]), holes: [] });
          const L = bar.x1 - bar.x0 - 2 * E;
          // runs start on the facade line and point towards the corridor (as on the perimeter block)
          runs.push({ start: at(bar.x0 + E, bar.y0), u, n: v, len: L, depth: W });
          runs.push({ start: at(bar.x0 + E, bar.y1), u, n: [-v[0], -v[1]], len: L, depth: W });
        }
        const f = fillRuns(runs, mods, objective, plate);
        const deg = Math.round((((dir.ang * 180) / Math.PI) % 180 + 180) % 180);
        const name = bars.length === 1 ? `One slab along ${dir.why}` : `${bars.length} bars along ${dir.why}, ${gap} m apart`;
        const o = summarise(name, bars.length === 1 ? 'slab' : 'bars', plate, corridor, f, mods, ctx, { masses: plate.map((q) => ({ shapes: [q] })), angle: deg });
        if (bars.length > 1) o.facing = { what: 'gap between bars', ...facingDaylight(gap, o.floors, ctx.ftf) };
        cands.push(o);
      }
    }
  }
  // keep the best few: the best slab, and the best bar layouts in different directions
  const f = (o) => (ctx.rank === 'total' ? o.floors : 1);
  const score = (o) => (objective === 'area' ? o.nia * f(o) : objective === 'mix' ? -mixDeviation(o, mods) * 1000 + o.homesPerFloor * f(o) : o.homesPerFloor * f(o));
  cands.sort((x, y) => score(y) - score(x) || y.efficiency - x.efficiency);
  const out = [], seen = new Set();
  for (const o of cands) {
    const key = `${o.kind}:${o.angle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (o.kind === 'slab' && out.some((x) => x.kind === 'slab')) continue;
    out.push(o);
    if (out.length >= 4) break;
  }
  return out;
}

/** Step 1: read the whole boundary before laying anything out. Every figure is measured from the outline. */
export function analyseBoundary(ctx, mods) {
  const B = ctx.B || [], b = ctx.brief || {};
  const big = B.reduce((x, s) => (!x || P.shapeArea(s) > P.shapeArea(x) ? s : x), null);
  const W = Math.max(...mods.map((m) => m.width)), c = ctx.corridor, T = 2 * W + c;
  const out = { plotArea: ctx.plotArea || 0, buildableArea: P.regionArea(B), parts: B.length, homeDepth: W, corridor: c, plateDepth: T,
    setbacks: { front: b.setback_front, side: b.setback_side, rear: b.setback_rear }, notes: [] };
  if (!big) { out.notes.push('Nothing is left to build on after the setbacks.'); return out; }
  const k = P.mrr(big.outer), r = simplify(big.outer);
  const edges = r.map((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  Object.assign(out, {
    length: k.w, width: k.d, angle: Math.round((((k.angle * 180) / Math.PI) % 180 + 180) % 180),
    fill: P.shapeArea(big) / (k.w * k.d || 1), corners: r.length, edges: edges.map((e) => Math.round(e * 10) / 10),
    perimeter: edges.reduce((t, e) => t + e, 0),
    doubleLoaded: P.regionArea(P.offset([big], -T / 2 + 0.01)) > 0,
    courtyard: P.regionArea(P.offset([{ outer: r, holes: [] }], -T).filter((q) => P.shapeArea(q) > 25)),
    maxBars: Math.max(0, Math.floor((k.d + Math.max(ctx.separation, 0)) / (T + Math.max(ctx.separation, 0)))),
    directions: barDirections(big).map((d) => d.why),
    maxGfa: b.max_far && ctx.plotArea ? b.max_far * ctx.plotArea : null,
    maxStoreys: Math.min(b.max_floors || 99, Math.floor((b.max_height || 1e9) / (ctx.ftf || 3.2))),
  });
  out.shape = out.fill > 0.95 ? 'rectangular' : out.fill > 0.8 ? 'nearly rectangular' : 'irregular';
  if (out.parts > 1) out.notes.push(`The setbacks split the plot into ${out.parts} parts; the largest is used.`);
  if (!out.doubleLoaded) out.notes.push(`The buildable area is narrower than two homes and a corridor (${T.toFixed(1)} m): no double-loaded plate fits.`);
  else if (!out.courtyard) out.notes.push(`Too small for a perimeter block with a courtyard (needs more than ${(2 * T).toFixed(1)} m each way).`);
  if (out.shape === 'irregular') out.notes.push('Irregular outline: the perimeter block follows it and bars are also tried along its long edges.');
  return out;
}

/**
 * ctx: { B (buildable region), plotArea, brief, ftf, corridor, separation }. opts: { modules, objective }.
 * Returns { options (best first), modules, notes }.
 */
export function fitModules(ctx, opts = {}) {
  const mods = normaliseModules(opts.modules || DEFAULT_MODULES);
  const objective = OBJECTIVES[opts.objective] ? opts.objective : 'homes';
  if (objective === 'mix' && !mods.some((m) => m.share > 0)) throw new Error('Give target shares to use "Closest to the target shares".');
  if (!P.regionArea(ctx.B || [])) throw new Error('Nothing is left to build on after the setbacks.');
  const analysis = analyseBoundary(ctx, mods);
  ctx = { ...ctx, rank: opts.rank };
  const options = [perimeterOption(ctx.B, mods, objective, ctx), ...barOptions(ctx.B, mods, objective, ctx)].filter((o) => o && o.homesPerFloor > 0);
  const existing = ctx.masses?.length ? existingOption(ctx.masses, mods, objective, ctx) : null;
  // rank: 'floor' = how well one floor uses the boundary (default); 'total' = all floors within the brief's limits
  const rank = opts.rank === 'total' ? 'total' : 'floor', f = (o) => (rank === 'total' ? o.floors : 1);
  const key = (o) => (objective === 'area' ? o.nia * f(o) : objective === 'mix' ? -mixDeviation(o, mods) * 1000 + o.homesPerFloor * f(o) : o.homesPerFloor * f(o));
  options.sort((a, b) => key(b) - key(a) || b.efficiency - a.efficiency);
  if (existing && existing.homesPerFloor > 0) options.push(existing); // always listed last, for comparison
  const notes = [];
  if (!options.length) notes.push('No plate with whole homes fits inside the setbacks: the plot is too small or too narrow for these home sizes.');
  return { analysis, options, modules: mods, objective, rank, notes };
}

export function mixDeviation(o, mods) {
  const tot = mods.reduce((t, m) => t + m.share, 0) || 1, n = o.homesPerFloor || 1;
  return Math.sqrt(mods.reduce((t, m) => t + ((o.counts[m.key] / n) * 100 - (m.share / tot) * 100) ** 2, 0) / mods.length);
}

// ------------------------------------------------------------------ the plan kept on the building
/** A short fingerprint of a building outline (coordinates to the centimetre): the plan is used only while it matches. */
export function shapesKey(shapes) {
  const txt = JSON.stringify(shapes || [], (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  let h = 5381;
  for (let i = 0; i < txt.length; i++) h = ((h * 33) ^ txt.charCodeAt(i)) >>> 0;
  return `${txt.length}:${h.toString(16)}`;
}

/** The plan stored on a building made from an option (kept only while the building's outline is unchanged). */
export function modulePlanOf(option, massShapes) {
  return { version: 1, key: shapesKey(massShapes),
    homes: option.homes.filter((h) => P.regionArea(P.intersect([{ outer: h.ring, holes: [] }], massShapes)) > 0.98 * h.length * h.width)
      .map((h) => ({ key: h.key, type: h.type, label: h.label, length: h.length, width: h.width, ring: h.ring.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]), facade: h.facade })),
    corridor: P.intersect(option.corridor, massShapes).map((s) => ({ outer: s.outer, holes: s.holes || [] })),
    cores: P.intersect(option.cores, massShapes).map((s) => ({ outer: s.outer, holes: s.holes || [] })) };
}

/** Units, corridor and cores of a building's module plan, or null when there is none or the outline changed. */
export function modulePlanUnits(m) {
  const mp = m?.modulePlan;
  if (!mp || mp.version !== 1 || mp.key !== shapesKey(m.shapes) || !mp.homes?.length) return null;
  const units = mp.homes.map((h, i) => ({ id: i + 1, shape: [{ outer: h.ring, holes: [] }], area: h.length * h.width, planned: h.type, type: h.type,
    module: h.label, length: h.length, width: h.width, facade: h.facade }));
  return { units, corridor: mp.corridor || [], cores: mp.cores || [], depth: Math.max(...mp.homes.map((h) => h.width)) };
}
