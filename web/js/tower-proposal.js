// Multi-tower proposals: how many towers of one floor plate fit on a large plot, with a minimum clear distance
// between them, and what each count means for storeys, GFA, coverage and FAR. Pure functions, no randomness.
import * as P from './poly.js';
import { uid } from './model.js';

// same local frame as generate.js: square to the road when its angle is given, else the minimum rectangle
function frame(B, roadAngle) {
  let c, a;
  if (Number.isFinite(roadAngle)) { c = P.regionCentroid(B); a = roadAngle; }
  else { const m = P.mrr(P.regionPts(B)); c = m.c; a = m.angle; }
  const toL = (R) => P.mapRegion(R, (p) => P.rot(p, c, -a));
  const toW = (R) => P.mapRegion(R, (p) => P.rot(p, c, a));
  return { c, a, toL, toW };
}
/** Narrowest tower offered when the usual proportion does not fit (m). Concept assumption, as in generate.js. */
const MIN_TOWER_W = 14;
const contains = (outer, inner) => P.regionArea(P.difference(inner, outer)) < 0.05;
const mass = (use, floors, ftf, base, shapes, autoBase = false) => ({ id: uid(), use, floors, ftf, base, autoBase, shapes: P.clean(shapes) });
const scaleAbout = (R, s, c) => P.mapRegion(R, (p) => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s]);
// clear distance between two axis-aligned rectangles {x0,y0,x1,y1} (corner to corner counts)
const gapR = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
const toReg = (r) => P.rect(r.x0, r.y0, r.x1, r.y1);

/** Best grid arrangement of n towers (w x d) spread over box; null if none. Returns {rects, gap}. */
function arrange(n, w, d, box, fits, sep) {
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), eps = 1e-6;
    if (cols * w + (cols - 1) * sep > box.w + eps || rows * d + (rows - 1) * sep > box.h + eps) continue;
    const gxM = cols > 1 ? (box.w - cols * w) / (cols - 1) : 0, gyM = rows > 1 ? (box.h - rows * d) / (rows - 1) : 0;
    for (const s of [1, 0.75, 0.5, 0.25, 0])
      for (const fx of cols === 1 ? [0.5, 0, 1, 0.25, 0.75] : [0.5])
        for (const fy of rows === 1 ? [0.5, 0, 1, 0.25, 0.75] : [0.5]) {
          const gx = cols > 1 ? sep + (gxM - sep) * s : 0, gy = rows > 1 ? sep + (gyM - sep) * s : 0;
          const ox = box.x0 + (box.w - (cols * w + (cols - 1) * gx)) * fx, oy = box.y0 + (box.h - (rows * d + (rows - 1) * gy)) * fy;
          const rects = [];
          for (let i = 0; i < n; i++) {
            const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols);
            const x0 = ox + (cols - inRow) * (w + gx) / 2 + c * (w + gx), y0 = oy + r * (d + gy);
            rects.push({ x0, y0, x1: x0 + w, y1: y0 + d });
          }
          if (rects.some((q) => q.x0 < box.x0 - eps || q.x1 > box.x1 + eps || q.y0 < box.y0 - eps || q.y1 > box.y1 + eps)) continue;
          let gap = Infinity;
          for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) gap = Math.min(gap, gapR(rects[i], rects[j]));
          if (n > 1 && gap < sep - eps) continue;
          if (best && !(gap > best.gap + 1e-9)) continue;
          if (rects.every((q) => fits(toReg(q)))) best = { rects, gap };
        }
  }
  return best;
}

// shared search: the arrangement for every count 1..maxTowers (same placement rules for both exports)
function plan(ctx, opts) {
  const sep = opts && opts.separation;
  if (typeof sep !== 'number' || !Number.isFinite(sep) || sep <= 0) throw new Error('separation must be a positive number of metres');
  const p = ctx.brief, maxT = Math.max(1, Math.floor(opts.maxTowers ?? 8));
  const podium = opts.podium ?? (p.podium_floors > 0 && p.retail_share > 0);
  const use = opts.use ?? (p.office_share > p.res_share ? 'office' : 'residential');
  const plate = opts.plate ?? p.tower_floorplate, aspect = opts.aspect ?? 1.4;
  const out = { sep, maxT, podium, use, plate, arr: [], notes: [], F: null, pod: null };
  if (!ctx.B || !ctx.B.length || !P.regionArea(ctx.B) || !(plate > 0)) return out;
  const capCov = (p.max_coverage / 100) * ctx.plotArea;
  const F = out.F = frame(ctx.B, ctx.roadAngle), L = F.toL(ctx.B), lb = P.bbox(P.regionPts(L)), lc = [(lb.x0 + lb.x1) / 2, (lb.y0 + lb.y1) / 2];
  let pod = null;
  if (podium) {
    pod = L;
    if (P.regionArea(pod) > capCov) pod = P.intersect(scaleAbout(L, Math.sqrt(capCov / P.regionArea(L)), lc), L);
  }
  out.pod = pod;
  const inside = pod || L, ib = P.bbox(P.regionPts(inside.length ? inside : L));
  let w = Math.sqrt(plate * aspect), d = plate / w;
  const fits = (r) => contains(inside, r);
  const find = (n, s) => {
    const a = arrange(n, w, d, ib, fits, s), b = arrange(n, d, w, ib, fits, s);
    return a && b ? (b.gap > a.gap + 1e-9 ? b : a) : a || b;   // keep the more evenly spread orientation
  };
  // narrow plot: when the usual proportion does not fit but the same floor plate does in another, that one is used
  if (opts.aspect == null && !find(1, sep)) for (const q of [1, 1.2, 1.7, 2, 2.5, 3]) {
    const w0 = w, d0 = d;
    w = Math.sqrt(plate * q); d = plate / w;
    if (d >= MIN_TOWER_W && find(1, sep)) { out.notes.push(`Towers are ${w.toFixed(0)} × ${d.toFixed(0)} m: the usual proportion does not fit between the setbacks.`); break; }
    w = w0; d = d0;
  }
  let covBlocked = false;
  for (let n = 1; n <= maxT; n++) {
    const a = find(n, sep);
    if (a && !podium && n * plate > capCov + 1e-6) { covBlocked = true; out.arr[n] = null; continue; }
    out.arr[n] = a;
  }
  const maxCount = out.arr.reduce((m, a, n) => (a ? n : m), 0);
  out.maxCount = maxCount;
  if (!maxCount) out.notes.push('No tower of this floor plate fits inside the setbacks.');
  if (covBlocked) out.notes.push('The site coverage limit stops more towers from standing on the ground.');
  if (maxCount < maxT && !covBlocked && find(maxCount + 1, Math.min(sep, 0.5))) out.notes.push(`The separation of ${sep} m limits the layout to ${maxCount} tower${maxCount === 1 ? '' : 's'}.`);
  out.capCov = capCov;
  return out;
}

/** How many towers of this plate fit with this separation (same placement rules), 0 if none. */
export function towerCapacity(ctx, opts) { return plan(ctx, opts).maxCount || 0; }

/**
 * ctx: {B, plotArea, brief}; opts: {separation, maxTowers?, podium?, use?, plate?, aspect?}
 * Returns {maxCount, recommended, options, notes}. See the options for count, masses, towers (world regions), gfa,
 * storeys, coverage, far, minGap, meetsTarget, notes.
 */
export function proposeTowers(ctx, opts) {
  const pl = plan(ctx, opts), p = ctx.brief, F = pl.F;
  const options = [], notes = [...pl.notes];
  const target = Math.min(p.target_gfa, p.max_far * ctx.plotArea * 0.995);
  const podFloors = Math.max(1, p.podium_floors), podUse = p.retail_share > 0 ? 'retail' : pl.use;
  const podGfa = pl.podium ? P.regionArea(pl.pod) * podFloors : 0;
  const base = pl.podium ? podFloors * p.podium_ftf : 0;
  const lim = Math.max(1, Math.min(p.max_floors - (pl.podium ? podFloors : 0), Math.floor((p.max_height - base) / p.typical_ftf)));
  for (let n = 1; n <= pl.maxT; n++) {
    const a = pl.arr[n];
    if (!a) continue;
    const onotes = [];
    let fl = Math.max(1, Math.ceil((target - podGfa) / n / pl.plate));
    if (fl > lim) { fl = lim; onotes.push('Height limit reached: the target GFA cannot be fully met.'); }
    // whole floors can overshoot: never go above the FAR limit
    while (fl > 1 && podGfa + n * pl.plate * fl > p.max_far * ctx.plotArea + 1e-6) fl--;
    const towers = a.rects.map((r) => F.toW(toReg(r)));
    const masses = [];
    if (pl.podium) masses.push(mass(podUse, podFloors, p.podium_ftf, 0, F.toW(pl.pod)));
    for (const t of towers) masses.push(mass(pl.use, fl, p.typical_ftf, base, t, pl.podium));
    const gfa = masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0);
    const ground = masses.filter((m) => m.base === 0).reduce((t, m) => t + P.regionArea(m.shapes), 0);
    options.push({
      count: n, name: n === 1 ? '1 tower' : `${n} towers`, masses, towers, gfa, storeys: fl + (pl.podium ? podFloors : 0),
      coverage: ground / ctx.plotArea * 100, far: gfa / ctx.plotArea, minGap: n > 1 ? a.gap : null,
      meetsTarget: gfa >= 0.97 * target, notes: onotes,
    });
  }
  let recommended = options.findIndex((o) => o.meetsTarget);
  if (recommended < 0 && options.length) recommended = options.reduce((bi, o, i) => (o.gfa > options[bi].gfa ? i : bi), 0);
  return { maxCount: pl.maxCount || 0, recommended, options, notes };
}
