// Generative massing: several building typologies fitted to the buildable area and the brief.
// Every option is an ordinary list of masses, so it can be edited afterwards like any other design.
import * as P from './poly.js';
import { uid } from './model.js';
import { computeDesign, settleBases } from './metrics.js';
import { fitColumnGrids } from './column-grid.js';

export const TYPOLOGIES = [
  ['podium_towers', 'Podium + towers'],
  ['point_tower', 'Point tower + plaza'],
  ['courtyard', 'Courtyard block'],
  ['u_block', 'U-block'],
  ['l_block', 'L-block'],
  ['slabs', 'Parallel slabs'],
];

/**
 * Local frame for the typologies. With `roadAngle` (direction of the road edge on a counter-clockwise
 * plot) the road lies along the bottom of the local frame, so towers, bars and U / L openings are set
 * square to the road; without it, the frame of the minimum rotated rectangle is used.
 */
function frame(B, roadAngle) {
  let c, a;
  if (Number.isFinite(roadAngle)) { c = P.regionCentroid(B); a = roadAngle; }
  else { const m = P.mrr(P.regionPts(B)); c = m.c; a = m.angle; }
  const toL = (R) => P.mapRegion(R, (p) => P.rot(p, c, -a));
  const toW = (R) => P.mapRegion(R, (p) => P.rot(p, c, a));
  return { c, a, toL, toW };
}
/** Region R swept along vector v (Minkowski sum with the segment 0→v). */
export function sweepRegion(R, v) {
  if (!P.regionArea(R)) return [];
  const pieces = [R, P.mapRegion(R, (p) => [p[0] + v[0], p[1] + v[1]])];
  for (const sh of R) {
    for (const ring of [sh.outer, ...(sh.holes || [])]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const q = [a, b, [b[0] + v[0], b[1] + v[1]], [a[0] + v[0], a[1] + v[1]]];
        if (Math.abs(P.area2(q)) > 1e-6) pieces.push([{ outer: P.ccw(q), holes: [] }]);
      }
    }
  }
  return P.unionAll(pieces);
}
const contains = (outer, inner) => P.regionArea(P.difference(inner, outer)) < 0.05;

/** Narrowest tower plate offered when the preferred proportion does not fit (m): homes both sides of a corridor. Concept assumption. */
const MIN_TOWER_W = 14;
/**
 * Largest rectangle up to `area` that fits in L (local frame), pushed to `anchor`. It has the asked proportion
 * (w = aspect·d) when that fits; otherwise the nearest proportion that keeps the floor area (narrow plots).
 */
function fitRect(L, area, aspect, anchor) {
  const b = P.bbox(P.regionPts(L)), near = (q) => Math.abs(Math.log(q / aspect));
  const own = Math.min(3, Math.max(1 / 3, b.w / Math.max(1e-6, b.h)));
  const shapes = [aspect, ...[own, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 1 / 1.25, 1 / 1.5, 1 / 1.75, 1 / 2, 1 / 2.5, 1 / 3].sort((p, q) => near(p) - near(q))];
  for (let a = area; a > 120; a *= 0.97) for (const q of shapes) {
    const d = Math.sqrt(a / q), w = q * d;
    if (w > b.w + 1e-6 || d > b.h + 1e-6 || (q !== aspect && Math.min(w, d) < MIN_TOWER_W)) continue;
    const xs = [];
    const step = Math.max(1, (b.w - w) / 40);
    for (let x = b.x0; x + w <= b.x1 + 1e-6; x += step) xs.push(x);
    if (anchor === 'right') xs.reverse();
    if (anchor === 'center') { const mid = (b.x0 + b.x1 - w) / 2; xs.push(mid); xs.sort((p, q2) => Math.abs(p - mid) - Math.abs(q2 - mid)); }
    const cy = (b.y0 + b.y1) / 2;
    for (const x0 of xs) for (const dy of [0, -2, 2, -4, 4, -7, 7, -10, 10]) {
      if (cy - d / 2 + dy < b.y0 - 1e-6 || cy + d / 2 + dy > b.y1 + 1e-6) continue;
      const r = P.rect(x0, cy - d / 2 + dy, x0 + w, cy + d / 2 + dy);
      if (contains(L, r)) return r;
    }
  }
  return null;
}
/** The tower plate: a rectangle, or the outline of L itself where a rectangle loses much of a plate that needs nearly all of it. */
function fitPlate(L, area, aspect, anchor) {
  const r = fitRect(L, area, aspect, anchor), A = P.regionArea(L), got = r ? P.regionArea(r) : 0;
  if (L.length === 1 && !L[0].holes?.length && area >= 0.75 * A && got < 0.95 * Math.min(area, A) && 2 * P.halfWidth(L) >= MIN_TOWER_W) return A <= area ? L : P.intersect(scaleAbout(L, ...Array(2).fill(Math.sqrt(area / A)), P.regionCentroid(L)), L);
  return r;
}

function scaleAbout(R, sx, sy, c) { return P.mapRegion(R, (p) => [c[0] + (p[0] - c[0]) * sx, c[1] + (p[1] - c[1]) * sy]); }

const mass = (use, floors, ftf, base, shapes, autoBase = false) => ({ id: uid(), use, floors, ftf, base, autoBase, shapes: P.clean(shapes) });

/** Narrowest open court (or open side of a U or L) that counts as one (m). Concept assumption, not a code value. */
export const MIN_COURT = 6;
/** Shallowest wing with homes on both sides of a corridor: 2 × 6 m + 1.8 m (m). Concept assumption. */
export const MIN_WING = 14;
/** True when a courtyard, U or L block really is open in the middle: a court or an open side at least MIN_COURT wide. */
export function hasOpenSpace(kind, R) {
  const open = kind === 'courtyard' ? R.flatMap((s) => (s.holes || []).map((h) => ({ outer: P.ccw(h), holes: [] })))
    : P.difference(R.map((s) => ({ outer: P.convexHull(s.outer), holes: [] })), R);
  return P.regionArea(P.offset(open, -(MIN_COURT / 2 - 0.05))) > 0;
}

/**
 * Build one typology. Returns {masses, notes}.
 * ctx: {plot (region), B (buildable region), plotArea, brief, minWing (thinnest wing of a courtyard, U or L; default MIN_WING)}
 */
export function buildTypology(kind, ctx) {
  const { B, plotArea, brief: p } = ctx;
  const notes = [];
  const target = Math.min(p.target_gfa, p.max_far * plotArea * 0.995);
  const capCov = (p.max_coverage / 100) * plotArea;
  const F = frame(B, ctx.roadAngle), L = F.toL(B), lb = P.bbox(P.regionPts(L)), lc = [(lb.x0 + lb.x1) / 2, (lb.y0 + lb.y1) / 2];
  const res = p.office_share > p.res_share ? 'office' : 'residential';
  const upFtf = p.typical_ftf, podFtf = p.podium_ftf;
  const maxFl = (base, below = base > 0 ? 1 : 0) => Math.max(1, Math.min(p.max_floors - below, Math.floor((p.max_height - base) / upFtf)));
  const wantRetail = p.retail_share > 0 && p.podium_floors > 0;
  const masses = [];

  // linear forms (rings, U, L, bars): footprint from a trim parameter t in (0,1]
  const linear = (shapeAt, retailBase) => {
    const base = retailBase ? podFtf : 0;
    let fp = shapeAt(1);
    if (!P.regionArea(fp)) { notes.push('No footprint fits after the setbacks.'); return; }
    if (P.regionArea(fp) > capCov) {
      let lo = 0.05, hi = 1;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (P.regionArea(shapeAt(m)) > capCov) hi = m; else lo = m; }
      fp = shapeAt(lo);
    }
    const A0 = P.regionArea(fp);
    const retailGfa = retailBase ? A0 : 0;
    const lim = maxFl(base);
    let fl = Math.max(1, Math.ceil((target - retailGfa) / A0));
    if (fl > lim) { notes.push('Height limit reached: the target GFA cannot be fully met.'); fl = lim; }
    // trim the footprint so whole floors land on the target instead of overshooting
    if ((A0 * fl + retailGfa) > target * 1.02) {
      let lo = 0.05, hi = 1;
      const tA = P.regionArea(fp);
      for (let i = 0; i < 22; i++) {
        const m = (lo + hi) / 2, a = P.regionArea(shapeAt(m));
        if (Math.min(a, tA) * fl + (retailBase ? Math.min(a, tA) : 0) > target) hi = m; else lo = m;
      }
      const f2 = shapeAt(hi);
      if (P.regionArea(f2) <= capCov + 1) fp = f2;
    }
    const W = F.toW(fp);
    if (retailBase) masses.push(mass('retail', 1, podFtf, 0, W));
    masses.push(mass(res, fl, upFtf, base, W, !!retailBase));
  };

  if (kind === 'podium_towers' || kind === 'point_tower') {
    if (kind === 'point_tower' && !wantRetail) {
      // no shops asked for: the tower stands on the ground, so its homes, cores and columns run through every floor
      const lim = maxFl(0), want = Math.max(p.tower_floorplate * 0.9, target / lim * 1.02);
      const t = fitPlate(L, Math.min(want, Math.max(p.tower_floorplate * 0.9, 2200), capCov, target), 1.25, 'center');
      if (!t) { notes.push('No tower floor plate fits after the setbacks.'); return { masses, notes }; }
      const need = Math.ceil(target / P.regionArea(t) - 1e-6);
      if (need > lim) notes.push('Height limit reached: the target GFA cannot be fully met.');
      masses.push(mass(res, Math.max(1, Math.min(lim, need)), upFtf, 0, F.toW(t)));
      return { masses, notes };
    }
    let pod;
    const podUse = wantRetail ? 'retail' : res;
    const podFloors = Math.max(1, p.podium_floors), lim = maxFl(podFloors * podFtf, podFloors), most = kind === 'point_tower' ? 2200 : 1800;
    let n = 1, rest = 0, plate = 0;
    const size = () => {
      rest = Math.max(0, target - P.regionArea(pod) * podFloors);
      plate = p.tower_floorplate * (kind === 'point_tower' ? 0.9 : 1);
      if (rest > 0) plate = Math.min(Math.max(plate, (rest / (n * lim)) * 1.02), Math.max(plate, most));
    };
    if (kind === 'podium_towers') {
      pod = L;
      if (P.regionArea(pod) > capCov) pod = P.intersect(scaleAbout(L, ...Array(2).fill(Math.sqrt(capCov / P.regionArea(L))), lc), L);
      const pbb = P.bbox(P.regionPts(pod));
      n = (pbb.w - 22) / 2 >= Math.sqrt(p.tower_floorplate * 1.5) * 0.95 && pbb.h >= Math.sqrt(p.tower_floorplate / 1.5) * 0.95 ? 2 : 1;
      size();
    } else {
      pod = P.intersect(scaleAbout(L, 0.55, 0.6, lc), L);
      size();
      // small plot: a base of about half the plot is narrower than the tower it carries, so the base follows the tower
      const r = rest > 0 ? fitPlate(pod, plate, 1.25, 'center') : null;
      if (rest > 0 && (r ? P.regionArea(r) : 0) < 0.97 * plate) {
        const t = fitPlate(L, Math.min(plate, capCov), 1.25, 'center');
        if (t && P.regionArea(t) > (r ? P.regionArea(r) : 0)) {
          const wide = P.intersect(P.offset(t, 3), L);
          pod = P.regionArea(wide) <= capCov ? wide : t;
          size(); plate = Math.min(plate, P.regionArea(t));
        }
      }
      if (P.regionArea(pod) > capCov) { pod = P.intersect(scaleAbout(pod, ...Array(2).fill(Math.sqrt(capCov / P.regionArea(pod))), lc), pod); size(); }
    }
    const towers = [];
    if (n === 2) {
      const pb = P.bbox(P.regionPts(pod)), gap = 22;
      for (const [x0, x1, anc] of [[pb.x0, (pb.x0 + pb.x1 - gap) / 2, 'left'], [(pb.x0 + pb.x1 + gap) / 2, pb.x1, 'right']]) {
        const half = P.intersect(pod, P.rect(x0, pb.y0, x1, pb.y1));
        const r = P.regionArea(half) ? fitPlate(half, plate, 1.5, anc) : null;
        if (r) towers.push(r);
      }
    } else {
      const r = fitPlate(pod, plate, 1.25, 'center');
      if (r) towers.push(r);
    }
    masses.push(mass(podUse, podFloors, podFtf, 0, F.toW(pod)));
    if (!towers.length) notes.push('No tower floor plate fits on the podium.');
    for (const t of towers) {
      const fl = Math.min(lim, Math.max(1, Math.ceil(rest / towers.length / P.regionArea(t))));
      if (Math.ceil(rest / towers.length / P.regionArea(t)) > lim) notes.push('Height limit reached: the target GFA cannot be fully met.');
      if (rest > 0) masses.push(mass(res, fl, upFtf, podFloors * podFtf, F.toW(t), true));
    }
  } else if (kind === 'courtyard' || kind === 'u_block' || kind === 'l_block') {
    let d = p.bar_depth;
    const outline = P.clean(L, 0.3);
    const cut = (ring, hole) => {
      if (kind === 'courtyard') return ring;
      const b = P.bbox(P.regionPts(ring)), far = (b.w + b.h) * 2;
      if (P.regionArea(hole)) {
        // open the courtyard by sweeping it out of the block: the arms keep the plot's own outline
        if (kind === 'u_block') return P.difference(ring, sweepRegion(hole, [0, far]));                       // open to the rear
        return P.difference(ring, sweepRegion(sweepRegion(hole, [far, 0]), [0, far]));                       // two wings, along the road and one side
      }
      if (kind === 'u_block' && b.w <= 2 * d) return ring;       // two wings of this depth already fill the width
      if (kind === 'u_block') return P.difference(ring, P.rect(b.x0 + d, b.y1 - d - 0.01, b.x1 - d, b.y1 + 1));
      return P.difference(ring, P.rect(b.x0 + d, b.y0 + d, b.x1 + 1, b.y1 + 1));
    };
    const at = (t) => {
      // pull the block in from the setback line (wing depth stays d) as t falls
      const b0 = P.bbox(P.regionPts(outline));
      const inset = (1 - t) * Math.min(b0.w, b0.h) * 0.35;
      const o = inset > 0 ? P.offset(outline, -inset) : outline;
      if (!P.regionArea(o)) return [];
      const hole = P.offset(o, -d);
      return cut(P.regionArea(hole) ? P.difference(o, hole) : o, hole);
    };
    const least = ctx.minWing || MIN_WING;
    // the block must stay open in the middle: wings of the asked depth if they leave a court, else the deepest that do
    for (; ; d = Math.max(least, d - 1)) {
      masses.length = notes.length = 0;
      linear(at, wantRetail);
      if (!masses.length || hasOpenSpace(kind, masses.at(-1).shapes)) break;
      // a block that closed up is not the form it is named after: leave the place to another form
      if (d <= least) return { masses: [], notes: [`No ${kind === 'courtyard' ? 'courtyard' : kind === 'u_block' ? 'U-block' : 'L-block'}: this plot and floor area leave no open ${kind === 'courtyard' ? 'court' : 'side'} at least ${MIN_COURT} m wide between wings ${d} m deep.`] };
    }
    if (d < p.bar_depth && masses.length) notes.push(`Wings are ${d} m deep instead of ${p.bar_depth} m, so the ${kind === 'courtyard' ? 'court' : 'middle'} stays open.`);
  } else if (kind === 'slabs') {
    const gap = p.bar_spacing;
    // bars along the road (or the long side); `across` turns them square to it
    const bars = (d, across) => (t) => {
      const out = [], [u0, u1, v0, v1] = across ? [lb.y0, lb.y1, lb.x0, lb.x1] : [lb.x0, lb.x1, lb.y0, lb.y1];
      const len = (u1 - u0) * t, s0 = (u0 + u1) / 2 - len / 2;
      for (let v = v0; v + d <= v1 + 1e-6; v += d + gap) {
        const bar = P.intersect(L, across ? P.rect(v, s0, v + d, s0 + len) : P.rect(s0, v, s0 + len, v + d));
        if (P.regionArea(bar) > 80) out.push(...bar);
      }
      return out;
    };
    // floor area a set of bars can hold inside the coverage, height and target
    const holds = (at) => Math.min(target, Math.min(P.regionArea(at(1)), capCov) * (maxFl(wantRetail ? podFtf : 0) + (wantRetail ? 1 : 0)));
    let d = p.bar_depth, at = bars(d, false);
    // no bar of the asked depth fits: a shallower one is offered, down to the thinnest wing with homes on both sides
    while (!at(1).length && d > MIN_WING) { d = Math.max(MIN_WING, d - 1); at = bars(d, false); }
    let turned = false;
    // turned round only when the limits leave clearly more floor area that way
    if (holds(at) < 0.97 * target) for (let e = p.bar_depth; ; e = Math.max(MIN_WING, e - 1)) {
      const q = bars(e, true);
      if (holds(q) > 1.1 * holds(at)) { at = q; d = e; turned = true; }
      if (q(1).length || e <= MIN_WING) break;
    }
    if (!at(1).length) { notes.push('No slab fits: reduce the bar depth or spacing.'); return { masses, notes }; }
    if (d < p.bar_depth) notes.push(`Bars are ${d} m deep instead of ${p.bar_depth} m to fit between the setbacks.`);
    if (turned) notes.push('Bars stand square to the road: along it they would leave allowed floor area unused.');
    // one mass per bar so each can be edited on its own
    const before = masses.length;
    linear(at, wantRetail);
    const out = masses.splice(before);
    for (const m of out) for (const s of m.shapes) masses.push({ ...m, id: uid(), shapes: [s] });
  }
  return { masses: masses.filter((m) => P.regionArea(m.shapes) > 4), notes: [...new Set(notes)] };
}

/** Whole storeys rarely land on the limit: take floors off the tallest building until the floor area ratio is met. */
function keepWithinFar(o, ctx) {
  const limit = ctx.brief?.max_far > 0 && ctx.plotArea > 0 ? ctx.brief.max_far * ctx.plotArea : Infinity;
  const total = () => o.masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0);
  for (let i = 0; i < 500 && o.masses?.length && total() > limit * (1 + 1e-7); i++) {
    const m = o.masses.filter((x) => x.floors > 1).sort((a, b) => b.floors - a.floors)[0];
    if (!m) break;
    // a hair over (rounded outlines): trim the plates by millimetres rather than lose a floor
    if (total() < limit * 1.0005) { const f = Math.sqrt(limit / total()) * 0.99999; for (const x of o.masses) x.shapes = scaleAbout(x.shapes, f, f, P.regionCentroid(x.shapes)); break; }
    m.floors -= 1;
  }
  return o;
}

export function generateAll(ctx, kinds) {
  return TYPOLOGIES.filter(([k]) => !kinds || kinds.includes(k)).map(([k, name]) => keepWithinFar({ kind: k, name, ...buildTypology(k, ctx) }, ctx));
}

const TOWER_KINDS = new Set(['point_tower', 'podium_towers']);
const BAR_KINDS = new Set(['slabs']);
const PERIMETER_KINDS = new Set(['courtyard', 'u_block', 'l_block']);

function formFamily(kind) {
  if (TOWER_KINDS.has(kind)) return 'tower';
  if (BAR_KINDS.has(kind)) return 'bar';
  if (PERIMETER_KINDS.has(kind)) return 'perimeter';
  return kind;
}

function optionMetrics(o, ctx) {
  const plotA = Math.max(1, ctx?.plotArea || 1);
  const brief = ctx?.brief || {};
  const gfa = o.D?.gfa != null
    ? o.D.gfa
    : (o.masses || []).reduce((t, m) => t + P.regionArea(m.shapes) * (m.floors || 0), 0);
  const footprint = o.D?.footprint != null
    ? o.D.footprint
    : (o.masses?.length ? P.regionArea(P.unionAll(o.masses.flatMap((m) => m.shapes))) : 0);
  const coverage = (100 * footprint) / plotA;
  const openSpace = Math.max(0, 100 - coverage);
  const maxCov = brief.max_coverage ?? 50;
  const overCoverage = Math.max(0, coverage - maxCov);
  const maxFarGfa = brief.max_far ? brief.max_far * plotA : Infinity;
  const target = Math.min(brief.target_gfa || maxFarGfa, maxFarGfa);
  const gfaDiff = isFinite(target) && target > 0 ? Math.abs(gfa - target) : 0;
  const gfaRelErr = isFinite(target) && target > 0 ? gfaDiff / target : 0;
  const covRatio = coverage / Math.max(1, maxCov);
  const breaks = limitBreaks(o, brief, ctx?.project?.rules, { coverage, far: gfa / plotA });
  const extraBasements = o.D ? Math.min(99, Math.max(0, o.D.parking.basements - (ctx?.project?.rules?.max_basements ?? Infinity))) || 0 : 0;
  const score = gfaRelErr + 0.15 * covRatio;
  return { gfa, footprint, coverage, openSpace, overCoverage, target, gfaDiff, gfaRelErr, covRatio, score, breaks, extraBasements, escapeFails: (o.D?.checks || []).filter((c) => c.status === 'fail' && c.group === 'Fire & escape').length };
}

/**
 * The planning, site and parking limits an option breaks, in words ([] = none). With a measured design (o.D) these are
 * the app's own checks; without one only what the outline and the brief tell. The target GFA is a wish, not a limit.
 */
function limitBreaks(o, brief, rules, { coverage, far }) {
  if (o.D?.checks) {
    return o.D.checks.filter((c) => c.status === 'fail' && ((c.group === 'Planning' && c.rule !== 'Target GFA') || c.group === 'Site' || (c.group === 'Parking' && c.rule === 'Parking provided')))
      .map((c) => (c.rule === 'Parking provided' ? parkingBreak(o.D.parking, rules) : `${c.rule.toLowerCase()} ${c.value} (limit ${c.limit})`));
  }
  const out = [], masses = o.masses || [], tops = masses.map((m) => (m.base || 0) + m.floors * m.ftf);
  if (coverage > (brief.max_coverage ?? 50) + 0.5) out.push(`site coverage ${coverage.toFixed(0)}% (limit ${brief.max_coverage ?? 50}%)`);
  if (brief.max_far > 0 && far > brief.max_far * 1.0005) out.push(`floor area ratio ${far.toFixed(2)} (limit ${brief.max_far})`);
  if (brief.max_height > 0 && Math.max(...tops) > brief.max_height + 1e-6) out.push(`height ${Math.max(...tops).toFixed(0)} m (limit ${brief.max_height} m)`);
  return out;
}

const parkingBreak = (pk, rules) => (Number.isFinite(pk.basements) && pk.basements > (rules?.max_basements ?? Infinity)
  ? `${pk.required} parking bays need ${pk.basements} basement levels (limit ${rules.max_basements})` : `no room for the ${pk.required} parking bays required`);

function rankEntries(a, b) {
  if (!!a.m.tiny !== !!b.m.tiny) return a.m.tiny ? 1 : -1;
  if (a.m.breaks.length !== b.m.breaks.length) return a.m.breaks.length - b.m.breaks.length;
  if (a.m.extraBasements !== b.m.extraBasements) return a.m.extraBasements - b.m.extraBasements;
  const aOver = a.m.overCoverage > 0.5 ? a.m.overCoverage : 0;
  const bOver = b.m.overCoverage > 0.5 ? b.m.overCoverage : 0;
  if (Math.abs(aOver - bOver) > 1e-4) return aOver - bOver;
  if (Math.abs(a.m.score - b.m.score) > 1e-4) return a.m.score - b.m.score;
  if (a.m.escapeFails !== b.m.escapeFails) return a.m.escapeFails - b.m.escapeFails;
  return a.order - b.order;
}

/**
 * Pick three distinct concept forms from the generated typologies:
 * - drops options with no masses
 * - at most one tower form (point_tower or podium_towers)
 * - at most one bar form (slabs)
 * - at least one of courtyard / u_block / l_block when available
 * - options that meet the planning, site and parking limits come before those that do not; a second tower form is
 *   offered only when fewer than three other forms fit the plot and it holds at least half the floor area of the
 *   largest option; small plots can give fewer than three concepts
 * With ctx.project every option is measured (areas, parking, checks) before it is ranked; without it only the limits
 * of the brief can be tested. Then ranked by GFA closeness to target and coverage; ties go to the option with fewer
 * escape problems, then to the original order.
 * Attaches a one-line `reason` explaining why each concept was chosen, naming the limits it breaks.
 */
export function selectThreeConcepts(options, ctx) {
  if (ctx?.project) for (const o of options || []) if (o.masses?.length && !o.D) { settleBases(o.masses); fitColumnGrids(o.masses, ctx.project); o.D = computeDesign(ctx.project, { masses: o.masses }); }
  const valid = (options || [])
    .map((o, order) => ({ o, order, family: formFamily(o.kind), m: optionMetrics(o, ctx) }))
    .filter((e) => e.o.masses && e.o.masses.length > 0);
  if (!valid.length) return [];
  // meeting the limits by building almost nothing is no answer: such an option comes last
  const largest = Math.max(...valid.map((e) => e.m.gfa));
  for (const e of valid) e.m.tiny = e.m.gfa < 0.4 * largest;

  const ranked = [...valid].sort(rankEntries);
  const picked = [];
  const usedKinds = new Set();
  const familyCount = { tower: 0, bar: 0, perimeter: 0 };

  const take = (entry, secondTower = false) => {
    if (!entry || usedKinds.has(entry.o.kind)) return false;
    if (!secondTower && entry.family === 'tower' && familyCount.tower >= 1) return false;
    if (entry.family === 'bar' && familyCount.bar >= 1) return false;
    usedKinds.add(entry.o.kind);
    familyCount[entry.family] = (familyCount[entry.family] || 0) + 1;
    picked.push(entry);
    return true;
  };

  // Pick the top-ranked option from each distinct architectural family first (ensures perimeter + form diversity)
  const bestPerimeter = ranked.find((e) => e.family === 'perimeter');
  const bestTower = ranked.find((e) => e.family === 'tower');
  const bestBar = ranked.find((e) => e.family === 'bar');
  const familyWinners = [bestPerimeter, bestTower, bestBar].filter(Boolean).sort(rankEntries);
  // options inside the limits first; then the others, and if a family had no valid masses (e.g. slabs didn't fit)
  // the remaining slots are filled without violating the family caps
  const meets = (e) => !e.m.breaks.length && !e.m.tiny;
  for (const e of [...familyWinners.filter(meets), ...ranked.filter(meets), ...familyWinners, ...ranked]) {
    if (picked.length >= 3) break;
    take(e);
  }
  const most = Math.max(...valid.map((e) => e.m.gfa));
  for (const e of ranked) if (picked.length < 3 && e.m.gfa >= 0.5 * most) take(e, true);
  picked.sort(rankEntries);

  // Assign a concise, truthful one-line reason to each selected concept
  const minErr = Math.min(...picked.map((e) => e.m.gfaRelErr));
  const maxOpen = Math.max(...picked.map((e) => e.m.openSpace));
  let usedClosest = false;
  let usedOpen = false;

  return picked.map((e) => {
    const covPct = Math.round(e.m.coverage);
    const openPct = Math.round(e.m.openSpace);
    const isClosest = Math.abs(e.m.gfaRelErr - minErr) <= 0.002 && e.m.gfaRelErr <= 0.05;
    const isMostOpen = Math.abs(e.m.openSpace - maxOpen) <= 0.5;
    let reason;
    if (isClosest && !usedClosest) {
      usedClosest = true;
      reason = isMostOpen && !usedOpen
        ? ((usedOpen = true), `closest to target GFA and most open space (${openPct}% open)`)
        : `closest to target GFA (${covPct}% coverage)`;
    } else if (isMostOpen && !usedOpen) {
      usedOpen = true;
      reason = `most open space (${openPct}% open, ${covPct}% coverage)`;
    } else if (e.o.kind === 'u_block') {
      reason = `U-block perimeter fits plot with ${openPct}% open space`;
    } else if (e.o.kind === 'l_block') {
      reason = `L-block perimeter fits plot with ${openPct}% open space`;
    } else if (e.o.kind === 'courtyard') {
      reason = `courtyard perimeter frames plot with ${openPct}% open space`;
    } else if (e.o.kind === 'slabs') {
      reason = `parallel bars keep coverage at ${covPct}% (${openPct}% open)`;
    } else if (e.family === 'tower') {
      reason = e.m.gfaRelErr <= 0.05
        ? `tower option meeting target GFA at ${covPct}% coverage`
        : `best tower fit for plot (${covPct}% coverage)`;
    } else {
      reason = `balanced fit at ${covPct}% coverage`;
    }
    if (e.m.gfaRelErr > 0.05) reason += `; reaches ${Math.round(100 * e.m.gfa / e.m.target)}% of the target GFA`;
    if (!e.m.breaks.length) { /* inside the limits */ } else if (!valid.some(meets)) reason = `no option meets every limit; this one breaks: ${e.m.breaks.join(', ')} · ${reason}`;
    else if (!meets(e)) reason = `breaks a limit: ${e.m.breaks.join(', ')} · ${reason}`;
    return { ...e.o, reason, breaks: e.m.breaks };
  });
}
