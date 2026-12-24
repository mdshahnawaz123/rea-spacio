// Generative massing: several building typologies fitted to the buildable area and the brief.
// Every option is an ordinary list of masses, so it can be edited afterwards like any other design.
import { OFFICE_DEFAULTS } from './office-plan.js';
import * as P from './poly.js';
import { uid } from './model.js';
import { computeDesign, settleBases } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { fitColumnGrids } from './column-grid.js';
import { stepTop, stepHeights, towersAndWing, tidyBar, slenderness, sameBuilding } from './massing-forms.js';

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

/** Moves a plate away from the road as far as the outline allows, so the open ground lies in front of it. */
function slideBack(t, L) {
  const by = (v) => P.mapRegion(t, (p) => [p[0], p[1] + v]);
  let v = 0;
  while (v < 200 && contains(L, by(v + 0.5))) v += 0.5;
  return v ? by(v) : t;
}
/** The shop podium: along the road, as large as the shops asked for but always wider than the tower it carries. */
function shopPodium(L, shops, plate, least) {
  const b = P.bbox(P.regionPts(L)), area = Math.min(P.regionArea(L), Math.max(shops, 1.5 * plate)), strip = (d) => P.intersect(L, P.rect(b.x0, b.y0, b.x1, b.y0 + d));
  let lo = Math.min(least, b.h), hi = b.h;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (P.regionArea(strip(m)) < area) lo = m; else hi = m; }
  return strip(hi);
}

function scaleAbout(R, sx, sy, c) { return P.mapRegion(R, (p) => [c[0] + (p[0] - c[0]) * sx, c[1] + (p[1] - c[1]) * sy]); }

const mass = (use, floors, ftf, base, shapes, autoBase = false, name) => ({ id: uid(), ...(name && { name }), use, ...(use === 'office' ? { officePlan: { ...OFFICE_DEFAULTS } } : {}), floors, ftf, base, autoBase, shapes: P.clean(shapes) });

/** Clear distance kept between a tower and the low building beside it when no rule set is at hand (m). Concept assumption. */
const MIN_GAP = 12;
/** Narrowest open court (or open side of a U or L) that counts as one (m). Concept assumption, not a code value. */
export const MIN_COURT = 6;
/** In a designed block the court is a garden and not a light well: at least this wide, and this share of the height round it. Concept assumptions. */
const GARDEN = 10, GARDEN_BY_HEIGHT = { courtyard: 0.4, u_block: 0.33, l_block: 0 };
/** Shallowest wing with homes on both sides of a corridor: 2 × 6 m + 1.8 m (m). Concept assumption. */
export const MIN_WING = 14;
/** True when a courtyard, U or L block really is open in the middle: a court or an open side at least MIN_COURT wide. */
export function hasOpenSpace(kind, R, width = MIN_COURT) {
  const open = kind === 'courtyard' ? R.flatMap((s) => (s.holes || []).map((h) => ({ outer: P.ccw(h), holes: [] })))
    : P.difference(R.map((s) => ({ outer: P.convexHull(s.outer), holes: [] })), R);
  return P.regionArea(P.offset(open, -(width / 2 - 0.05))) > 0;
}

/**
 * Build one typology. Returns {masses, notes}.
 * ctx: {plot (region), B (buildable region), plotArea, brief, minWing (thinnest wing of a courtyard, U or L; default MIN_WING),
 *  design (true: stepped tops, towers on lower wings and tidy bars where the limits allow), flip (L-block with its side wing on the other side)}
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
  const side = ctx.flip ? -1 : 1;                     // which way the side wing of an L-block stands

  // linear forms (rings, U, L, bars): footprint from a trim parameter t in (0,1]
  const linear = (shapeAt, retailBase, depth = p.bar_depth, wholeAt = null) => {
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
    // shops asked for: the podium closes the court, and its roof is the garden, when that much shop floor is wanted and may be covered
    if (retailBase && wholeAt && fl > 3) {
      const want = (target * p.retail_share) / 100, sum = (t, n) => P.regionArea(shapeAt(t)) * n + P.regionArea(wholeAt(t));
      const fits = (t) => P.regionArea(wholeAt(t)) <= Math.min(capCov, 1.5 * want);
      let t = 1; while (t > 0.5 && !fits(t)) t -= 0.02;
      const n = Math.ceil((target - P.regionArea(wholeAt(t))) / P.regionArea(shapeAt(t)) - 0.02);
      if (fits(t) && n > 2 && n <= lim) {
        let lo = 0.4, hi = t;
        if (sum(t, n) > target) for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (sum(m, n) > target) hi = m; else lo = m; }
        else lo = t;
        masses.push(mass('retail', 1, podFtf, 0, F.toW(wholeAt(lo)), false, 'Podium'), mass(res, n, upFtf, base, F.toW(shapeAt(lo)), true, 'Homes'));
        return;
      }
    }
    const W = F.toW(fp);
    if (retailBase) masses.push(mass('retail', 1, podFtf, 0, W));
    // where the height limit leaves room, a few floors come off the whole block and go on one wing: same floor area, a roof terrace
    const parts = ctx.design && kind === 'slabs' ? fp.map((s) => [s]) : [fp];
    const heights = parts.length > 1 ? stepHeights(parts, fl, lim) : null;
    const steps = ctx.design && !heights ? parts.map((R, i) => stepTop(kind, R, { floors: fl, limit: lim, depth, right: !!ctx.flip !== (i % 2 === 1) })) : [];
    if (heights) {
      if (retailBase) masses.pop();
      parts.forEach((R, i) => { if (retailBase) masses.push(mass('retail', 1, podFtf, 0, F.toW(R))); masses.push(mass(res, heights[i], upFtf, base, F.toW(R), !!retailBase)); });
    } else if (steps.length && steps.every(Boolean)) parts.forEach((R, i) => {
      const { low, high, top } = steps[i];
      if (retailBase && parts.length > 1) { if (!i) masses.pop(); masses.push(mass('retail', 1, podFtf, 0, F.toW(R))); }
      masses.push(mass(res, low, upFtf, base, F.toW(R), !!retailBase), mass(res, high, upFtf, base + low * upFtf, F.toW(top), true));
    });
    else masses.push(mass(res, fl, upFtf, base, W, !!retailBase));
  };

  if (ctx.design && kind === 'point_tower') {
    const lim = maxFl(wantRetail ? p.podium_floors * podFtf : 0, wantRetail ? p.podium_floors : 0), pf = wantRetail ? p.podium_floors : 0;
    // floor area of the shop base: what the brief asks of shops, never less than the tower with a strip round it
    const shops = pf ? (target * p.retail_share) / 100 / pf : 0;
    let t = null, pod = null, rest = target - shops * pf;
    for (let i = 0; i < 2; i++) {
      const want = Math.max(p.tower_floorplate, (rest / lim) * 1.02), area = Math.min(want, Math.max(p.tower_floorplate, 2200), capCov, target);
      t = fitPlate(L, area, 1.25, 'center');
      if (!t) { notes.push('No tower floor plate fits after the setbacks.'); return { masses, notes }; }
      t = slideBack(t, L);
      if (!pf) break;
      const grown = (m) => P.intersect(P.offset(t, m), L);
      let lo = 0, hi = 40;
      const goal = Math.min(capCov, Math.max(shops, P.regionArea(grown(4))));
      for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (P.regionArea(grown(m)) < goal) lo = m; else hi = m; }
      pod = grown(lo); rest = Math.max(0, target - P.regionArea(pod) * pf);
    }
    // whole floors that land on the target: a touch less floor plate rather than a floor too many
    const need = Math.max(1, Math.ceil(rest / P.regionArea(t) - 0.02));
    if (need <= lim && need > 1) t = P.intersect(scaleAbout(t, Math.min(1, rest / need / P.regionArea(t)), 1, P.regionCentroid(t)), L);
    if (need > lim) notes.push('Height limit reached: the target GFA cannot be fully met.');
    if (pf) masses.push(mass('retail', pf, podFtf, 0, F.toW(pod), false));
    masses.push(mass(res, Math.min(lim, need), upFtf, pf * podFtf, F.toW(t), pf > 0));
    return { masses, notes };
  }
  // a plot too tight for two buildings: one tower whose upper floors draw back from the road and one side, with a terrace on the step
  const steppedTower = () => {
    const lim = maxFl(0), base = fitPlate(L, Math.min(capCov, p.tower_floorplate * 1.25, target), 1.25, 'center');
    if (!base || lim < 10) return null;
    const A = P.regionArea(base), b = P.bbox(P.regionPts(base)), cut = Math.min(4, 0.15 * b.w), top = P.intersect(base, P.rect(b.x0, b.y0 + cut, b.x1 - cut, b.y1 + 1)), T = P.regionArea(top);
    if (b.w - cut < 18 || b.h - cut < 18) return null;
    for (let all = Math.min(lim, Math.ceil(target / T)); all >= 10; all--) {
      const low = Math.round((target - T * all) / (A - T));
      if (low >= 0.3 * all && low <= 0.65 * all) return { base, top, low, high: all - low };
    }
    return null;
  };
  if (ctx.design && kind === 'podium_towers' && !wantRetail) {
    // no shops asked for: a podium of homes would be deep and dark, so a low building beside the tower takes its place
    const q = towersAndWing(L, { target, limit: maxFl(0), depth: p.bar_depth, plate: p.tower_floorplate, cover: capCov, gap: Math.max(MIN_GAP, ctx.project?.rules?.min_separation || 0), fit: (R, area, anchor) => fitPlate(R, area, 1.25, anchor) });
    const s = q ? null : steppedTower();
    if (s) {
      masses.push(mass(res, s.low, upFtf, 0, F.toW(s.base)), mass(res, s.high, upFtf, s.low * upFtf, F.toW(s.top), true));
      return { masses, notes };
    }
    if (!q) return { masses, notes: ['No tower beside a low building: the plot, the height or the floor area leave no room for the two.'] };
    for (const t of q.towers) masses.push(mass(res, q.high, upFtf, 0, F.toW(t)));
    masses.push(mass(res, q.low, upFtf, 0, F.toW(q.wing)));
    return { masses, notes };
  }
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
      if (ctx.design) pod = shopPodium(pod, Math.max((target * p.retail_share) / 100 / podFloors, 0), p.tower_floorplate, Math.sqrt(p.tower_floorplate / 1.25) + 4);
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
        const r = P.regionArea(half) ? fitPlate(half, plate, ctx.design ? 1.25 : 1.5, anc) : null;
        if (r) towers.push(r);
      }
    } else {
      const r = fitPlate(pod, plate, 1.25, ctx.design ? 'left' : 'center');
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
        return P.difference(ring, sweepRegion(sweepRegion(hole, [side * far, 0]), [0, far]));                       // two wings, along the road and one side
      }
      if (kind === 'u_block' && b.w <= 2 * d) return ring;       // two wings of this depth already fill the width
      if (kind === 'u_block') return P.difference(ring, P.rect(b.x0 + d, b.y1 - d - 0.01, b.x1 - d, b.y1 + 1));
      return P.difference(ring, side > 0 ? P.rect(b.x0 + d, b.y0 + d, b.x1 + 1, b.y1 + 1) : P.rect(b.x0 - 1, b.y0 + d, b.x1 - d, b.y1 + 1));
    };
    const ringAt = (t) => { const b0 = P.bbox(P.regionPts(outline)), i = (1 - t) * Math.min(b0.w, b0.h) * 0.35; return i > 0 ? P.offset(outline, -i) : outline; };
    const at = (t) => {
      // pull the block in from the setback line (wing depth stays d) as t falls
      const b0 = P.bbox(P.regionPts(outline));
      const inset = (1 - t) * Math.min(b0.w, b0.h) * 0.35;
      const o = inset > 0 ? P.offset(outline, -inset) : outline;
      if (!P.regionArea(o)) return [];
      const hole = P.offset(o, -d);
      return cut(P.regionArea(hole) ? P.difference(o, hole) : o, hole);
    };
    const least = ctx.design ? Math.min(p.bar_depth, 17) : ctx.minWing || MIN_WING;
    const courtFor = () => (ctx.design ? Math.max(kind === 'l_block' ? MIN_COURT : GARDEN, GARDEN_BY_HEIGHT[kind] * Math.max(...masses.map((m) => m.base + m.floors * m.ftf))) : MIN_COURT);
    // the block must stay open in the middle: wings of the asked depth if they leave a court, else the deepest that do
    for (; ; d = Math.max(least, d - 1)) {
      masses.length = notes.length = 0;
      linear(at, wantRetail, d, ctx.design && kind === 'u_block' ? ringAt : null);
      // on a sharply pointed plot the arms of a U run out into spikes: no plan fits there
      if (ctx.design && kind === 'u_block' && masses.length) { const R = masses.at(-1).shapes; if (P.regionArea(P.intersect(P.offset(P.offset(R, -6), 6, 'square'), R)) < 0.88 * P.regionArea(R)) return { masses: [], notes: ['No U-block: its arms would run out into points on this plot.'] }; }
      if (!masses.length || hasOpenSpace(kind, masses.at(ctx.design && kind === 'l_block' ? 0 : -1).shapes, courtFor())) break;
      // a block that closed up is not the form it is named after: leave the place to another form
      if (d <= least) return { notes: [`No ${kind === 'courtyard' ? 'courtyard' : kind === 'u_block' ? 'U-block' : 'L-block'}: this plot and floor area leave no open ${kind === 'courtyard' ? 'court' : 'side'} at least ${masses.length ? courtFor().toFixed(0) : MIN_COURT} m wide between wings ${d} m deep.`], masses: [] };
    }
    if (d < p.bar_depth && masses.length) notes.push(`Wings are ${d} m deep instead of ${p.bar_depth} m, so the ${kind === 'courtyard' ? 'court' : 'middle'} stays open.`);
  } else if (kind === 'slabs') {
    // shortened from both ends along itself, so slanted ends stay parallel to the plot's sides
    const shorter = (R, by) => (by > 0 ? [1, -1].reduce((q, k) => P.intersect(q, P.mapRegion(R, (c) => [c[0] + k * by, c[1]])), R) : R);
    const gap = p.bar_spacing;
    // bars along the road (or the long side); `across` turns them square to it
    const bars = (d, across) => (t) => {
      const out = [], [u0, u1, v0, v1] = across ? [lb.y0, lb.y1, lb.x0, lb.x1] : [lb.x0, lb.x1, lb.y0, lb.y1];
      const len = (u1 - u0) * t, s0 = (u0 + u1) / 2 - len / 2;
      for (let v = v0; v + d <= v1 + 1e-6; v += d + gap) {
        const bar = ctx.design && !across ? shorter(P.intersect(L, P.rect(u0, v, u1, v + d)), (u1 - u0 - len) / 2) : P.intersect(L, across ? P.rect(v, s0, v + d, s0 + len) : P.rect(s0, v, s0 + len, v + d));
        if (P.regionArea(bar) > 80) out.push(...(ctx.design && !across ? tidyBar(bar) : bar));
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
    linear(at, wantRetail, d);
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
    // a stack with its floors already shared out: slim it by up to a few hundredths, whole stacks about one point, rather than lose a floor
    if (o.designed && total() < limit * 1.05) {
      const f = Math.sqrt(limit / total()) * 0.99999, at = new Map(), foot = o.masses.filter((x) => x.base < 0.01);
      for (const x of o.masses) at.set(x, P.regionCentroid((foot.find((g) => P.regionArea(P.intersect(g.shapes, x.shapes)) > 1) || x).shapes));
      for (const x of o.masses) x.shapes = P.intersect(scaleAbout(x.shapes, f, f, at.get(x)), ctx.B);
      break;
    }
    m.floors -= 1;
  }
  settleBases(o.masses);
  return o;
}

export function generateAll(ctx, kinds) {
  return TYPOLOGIES.filter(([k]) => !kinds || kinds.includes(k)).map(([k]) => makeForm(k, ctx));
}
/** One typology with its articulation, held inside the floor area limit, under the name that its shape earns. */
function makeForm(kind, ctx) {
  const o = keepWithinFar({ kind, name: '', designed: true, ...buildTypology(kind, { design: true, ...ctx }) }, ctx);
  delete o.designed;
  o.name = formName(kind, o.masses, ctx);
  if (isTower(kind) && o.masses.length && slenderness(o.masses) < TOWER_SHAPE) o.collapsed = true;      // as low as it is long: not a tower
  // buildings get names a client can follow in the checks and drawings
  if (isTower(kind)) {
    const homes = o.masses.filter((m) => m.use !== 'retail'), tall = Math.max(0, ...homes.map((m) => m.floors)), towers = homes.filter((m) => m.floors > 0.6 * tall);
    if (o.name === 'Stepped tower') o.masses.forEach((m) => { m.name = m.base > 0.01 ? 'Upper floors' : 'Lower floors'; });
    else for (const m of o.masses) m.name = m.use === 'retail' ? 'Podium' : !towers.includes(m) ? 'Garden building' : towers.length > 1 ? `Tower ${towers.indexOf(m) + 1}` : o.collapsed ? 'Block' : 'Tower';
  }
  return o;
}
const isTower = (kind) => kind === 'point_tower' || kind === 'podium_towers';

/** Open ground in front of a tower that a client would call a plaza (m). Concept assumption. */
const MIN_PLAZA = 15;
/** A tower at least this many times as high as it is long; anything lower is a block. Concept assumption. */
const TOWER_SHAPE = 1.1;
/** The name of a design, read off its masses, so it never promises a tower, a plaza or a second bar that is not there. */
export function formName(kind, masses, ctx = {}) {
  const plain = TYPOLOGIES.find(([k]) => k === kind)?.[1] || kind;
  if (!masses?.length) return plain;
  const homes = masses.filter((m) => m.use !== 'retail'), ground = masses.filter((m) => m.base < 0.01);
  const stands = (m) => homes.some((o) => o !== m && Math.abs(o.base + o.floors * o.ftf - m.base) < 0.06 && P.regionArea(P.intersect(o.shapes, m.shapes)) > 1);
  const stepped = homes.some(stands);
  if (isTower(kind)) {
    if (stepped && slenderness(masses) >= TOWER_SHAPE) return 'Stepped tower';
    const slim = slenderness(masses) >= TOWER_SHAPE, over = homes.filter((m) => m.base > 0.01), areaOf = (list) => P.regionArea(P.unionAll(list.map((m) => m.shapes)));
    if (!over.length && ground.length > 1) {                          // tower(s) and a low building, all on the ground
      const tallest = Math.max(...ground.map((m) => m.floors)), n = ground.filter((m) => m.floors > 0.6 * tallest).length;
      return !slim ? 'Blocks round a garden' : `${n > 1 ? 'Twin towers' : 'Tower'} + garden building`;
    }
    const onBase = over.length && areaOf(ground) > 1.15 * areaOf(over);
    if (!slim) return over.length > 1 ? 'Two blocks on a podium' : onBase ? 'Block on a podium' : kind === 'point_tower' ? 'Compact block' : 'Compact block on a base';
    if (kind === 'podium_towers' && onBase) return over.length > 1 ? 'Twin towers on a podium' : 'Podium + tower';
    if (kind === 'podium_towers') return over.length ? 'Tower to the ground' : 'Podium block';
    return plazaDepth(ground, ctx) >= MIN_PLAZA ? 'Point tower + plaza' : 'Point tower';
  }
  if (kind === 'slabs') {
    const bars = homes.filter((m) => !stands(m)), n = bars.reduce((t, m) => t + m.shapes.length, 0);
    const k = bars.length ? P.mrr(P.regionPts(bars[0].shapes)) : null;
    if (n === 1 && !stepped && k.w < 1.5 * k.d) return slenderness(masses) >= TOWER_SHAPE ? 'Tower along the road' : 'Compact block along the road';   // too short for a slab
    return n > 1 ? (stepped || new Set(bars.map((m) => m.floors)).size > 1 ? 'Parallel slabs, stepped' : plain) : stepped ? 'Stepped slab' : 'Single slab';
  }
  const shops = P.unionAll(ground.filter((m) => m.use === 'retail').map((m) => m.shapes)), over = homes.filter((m) => m.base > 0.01 && !stands(m));
  if (shops.length && P.regionArea(shops) > 1.15 * P.regionArea(P.unionAll(over.map((m) => m.shapes)))) return `${plain} on a podium garden`;
  return stepped ? `${plain}, stepped` : plain;
}
/** Open depth between the plot's road edge and the ground floor, measured square to the road. */
function plazaDepth(ground, ctx) {
  if (!ctx.B?.length) return 0;
  const F = frame(ctx.B, ctx.roadAngle), g = P.bbox(P.regionPts(F.toL(ground.flatMap((m) => m.shapes)))), b = P.bbox(P.regionPts(F.toL(ctx.plot?.length ? ctx.plot : ctx.B)));
  return g.y0 - b.y0 + (ctx.plot?.length ? 0 : ctx.brief?.setback_front || 0);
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
  // what the land can earn: net area to sell, less where the homes stray from the asked mix. No price is assumed.
  const value = o.D ? o.D.nia * (1 - 0.3 * mixGap(o.D, ctx?.project)) : null;
  const fails = (o.D?.checks || []).filter((c) => c.status === 'fail');
  return { gfa, footprint, coverage, openSpace, overCoverage, target, gfaDiff, gfaRelErr, covRatio, score, breaks, extraBasements, value,
    safety: fails.filter((c) => SAFETY.has(c.group)).map((c) => `${c.rule.toLowerCase()} ${c.value}`), other: fails.filter((c) => c.rule !== 'Target GFA').length };
}
/** Checks about getting out of the building and reaching every home. */
const SAFETY = new Set(['Fire & escape', 'Vertical access', 'Accessibility']);
/** Share of the homes that would have to change type to meet the asked mix (0 to 1). */
function mixGap(D, project) {
  const mix = project?.units?.mix || {}, all = Object.values(mix).reduce((t, v) => t + (v.share || 0), 0);
  if (!D.units || !all) return 0;
  return Object.entries(mix).reduce((t, [k, v]) => t + Math.abs((D.mix[k] || 0) / D.units - (v.share || 0) / all), 0) / 2;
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

/** Closer than this in sellable value, two options count as equal and the better plan decides. */
const SAME_VALUE = 0.03;
function rankEntries(a, b) {
  if (!!a.m.tiny !== !!b.m.tiny) return a.m.tiny ? 1 : -1;
  if (a.m.breaks.length !== b.m.breaks.length) return a.m.breaks.length - b.m.breaks.length;
  if (a.m.extraBasements !== b.m.extraBasements) return a.m.extraBasements - b.m.extraBasements;
  const aOver = a.m.overCoverage > 0.5 ? a.m.overCoverage : 0;
  const bOver = b.m.overCoverage > 0.5 ? b.m.overCoverage : 0;
  if (Math.abs(aOver - bOver) > 1e-4) return aOver - bOver;
  if (a.m.safety.length !== b.m.safety.length) return a.m.safety.length - b.m.safety.length;
  if (!!a.o.collapsed !== !!b.o.collapsed) return a.o.collapsed ? 1 : -1;
  if (a.m.step !== b.m.step) return a.m.step - b.m.step;
  if (a.m.other !== b.m.other) return a.m.other - b.m.other;
  if (Math.abs(a.m.score - b.m.score) > 1e-4) return a.m.score - b.m.score;
  return a.order - b.order;
}

/** Other ways to draw a form whose first drawing fails a check, tried in turn. */
const REDRAW = {
  point_tower: [{ design: false }], podium_towers: [{ design: false }],
  l_block: [{ flip: true }, { design: false }], u_block: [{ design: false }], courtyard: [{ design: false }], slabs: [{ design: false }],
};
/** Most redrawn options measured in one go: each one costs about as much time as a first drawing. */
const MAX_REDRAWS = 4;

const TOWER_FLOORS = 8;     // a lower building is called a block, not a tower
const MAX_SWAPS = 3;      // full set-outs of a replacement; each takes a second or two
/**
 * Pick up to three designs that are truly different, best first.
 *
 * Order: planning, site and parking limits; then escape and access checks; then what the land can earn (net area to sell,
 * less where the homes stray from the asked mix); then fewer other failed checks. An option that fails one of the first two
 * is never placed before one that passes. Variety comes last: the best of each family (tower, bar, block round a garden)
 * goes in first, and two designs that are the same building under two names count once.
 * - drops options with no masses, and forms that collapsed (a "tower" lower than it is long) unless nothing else is left
 * - at most one tower form and one bar form; a second tower only when fewer than three other forms fit
 * With ctx.project every option is measured (areas, parking, checks) before it is ranked, and one that fails a limit or an
 * escape check is drawn again in another way; without it only the limits of the brief can be tested.
 * Attaches a one-line `reason` explaining why each concept was chosen, naming the limits it breaks.
 * `onStep(i, of, name)` is told which form is being measured; `onReady(n, of, option)` of every design that is certain to be
 * offered, as soon as its own figures are final (their order is settled last).
 */
export function selectThreeConcepts(options, ctx, onStep = null, onReady = null) {
  let valid = (options || []).map((o, order) => ({ o, order, family: formFamily(o.kind) })).filter((e) => e.o.masses && e.o.masses.length > 0);
  if (!valid.length) return [];
  // a collapsed form is measured and offered only when there are not three real ones
  const real = valid.filter((e) => !e.o.collapsed);
  if (real.length >= 3) valid = real;
  // ranked on quick plans; the rooms of every home are set out only for the forms that are offered (full, below)
  const rough = ctx?.project && { ...ctx.project, rules: { ...ctx.project.rules, quick_plans: true } };
  const full = (e) => {
    if (!ctx?.project || !e.quick) return e;
    for (const m of e.o.masses) if (m.use === 'residential') m.soldAsDrawn = true;
    fitColumnGrids(e.o.masses, ctx.project); e.o.D = computeDesign(ctx.project, { masses: e.o.masses }); e.quick = false;
    if (/tower/i.test(e.o.name || '') && Math.max(...e.o.masses.map((m) => (m.base + m.floors * m.ftf) / m.ftf)) < TOWER_FLOORS) e.o = { ...e.o, name: e.o.name.replace(/Tower/g, 'Block').replace(/tower/g, 'block') };
    const { tiny, step } = e.m; e.m = Object.assign(optionMetrics(e.o, ctx), { tiny, step });
    return e;
  };
  const measure = (e) => {
    if (ctx?.project && !e.o.D) { settleBases(e.o.masses); startFacades(e.o.masses); fitColumnGrids(e.o.masses, rough); e.o.D = computeDesign(rough, { masses: e.o.masses }, undefined, { rooms: false }); e.quick = true; }
    e.m = optionMetrics(e.o, ctx);
    // too many bays for the basements allowed and nothing else wrong: a lower building, rather than a design that cannot be built
    const most = ctx?.project?.rules?.max_basements ?? Infinity;
    for (let n = 0; n < 8 && e.o.D && !e.o.wholeHomes && e.m.breaks.length === 1 && (Number.isFinite(e.o.D.parking?.basements) && e.o.D.parking.basements > most || /built-up/.test(e.m.breaks[0])); n++) {
      const tall = e.o.masses.filter((m) => m.floors > 2).sort((a, b) => b.floors - a.floors)[0];
      if (!tall) break;
      const less = Math.max(1, Math.floor(tall.floors * (e.o.D.parking.basements > most ? 1 - most / e.o.D.parking.basements : e.o.D.areas?.bua ? 1 - ctx.project.brief.max_bua / e.o.D.areas.bua : 0) / 2));
      const masses = structuredClone(e.o.masses), same = masses.find((m) => m.id === tall.id) || masses[e.o.masses.indexOf(tall)];
      if (masses.some((m) => m !== same && m.base >= tall.base + tall.floors * tall.ftf - 0.1)) break;      // something stands on it
      same.floors -= less;
      e.o = { ...e.o, masses, D: computeDesign(rough, { masses }, undefined, { rooms: false }) }; e.quick = true; e.m = optionMetrics(e.o, ctx);
    }
    return e;
  };
  valid.forEach((e, i) => { onStep?.(i, valid.length, e.o.name); measure(e); });
  if (ctx?.project && valid.some((e) => e.o.D.units > 0)) valid = valid.filter((e) => e.o.D.units > 0 || !(ctx.brief?.res_share > 0));

  const clean = (e) => !e.m.breaks.length && !e.m.safety.length;
  if (ctx?.project && ctx.B?.length) {
    let left = MAX_REDRAWS;
    const families = () => new Set(valid.filter(clean).map((e) => e.family)).size + Math.max(0, valid.filter((e) => clean(e) && e.family === 'perimeter').length - 1);
    // with three good ones in hand, only a form that could earn more than the best of them is worth another drawing
    const worth = (e) => (e.m.value || 0), bestWorth = () => Math.max(0, ...valid.filter(clean).map(worth));
    // the forms nearest to passing first
    for (const e of [...valid].filter((x) => !clean(x)).sort((a, b) => a.m.breaks.length + a.m.safety.length - b.m.breaks.length - b.m.safety.length)) for (const way of REDRAW[e.o.kind] || []) {
      if (left <= 0 || clean(e) || (families() >= 3 && !(worth(e) > bestWorth()))) break;
      const o = makeForm(e.o.kind, { ...ctx, ...way });
      if (!o.masses.length || (o.collapsed && !e.o.collapsed)) continue;
      left--;
      const again = measure({ ...e, o, quick: false });
      if (again.m.breaks.length + again.m.safety.length < e.m.breaks.length + e.m.safety.length) Object.assign(e, again);
    }
  }
  // meeting the limits by building almost nothing is no answer: such an option comes last
  const largest = Math.max(...valid.map((e) => e.m.gfa)), top = Math.max(0, ...valid.filter((e) => clean(e)).map((e) => e.m.value || 0)) || Math.max(...valid.map((e) => e.m.value || 0));
  for (const e of valid) { e.m.tiny = e.m.gfa < 0.4 * largest; e.m.step = e.m.value && top ? Math.max(0, Math.round((1 - e.m.value / top) / SAME_VALUE)) : 0; }

  const ranked = [...valid].sort(rankEntries);
  const picked = [];
  const usedKinds = new Set();
  const familyCount = { tower: 0, bar: 0, perimeter: 0 };

  const take = (entry, secondTower = false) => {
    if (!entry || usedKinds.has(entry.o.kind)) return false;
    if (!secondTower && entry.family === 'tower' && familyCount.tower >= 1) return false;
    if (entry.family === 'bar' && familyCount.bar >= 1) return false;
    if (entry.m.footprint > 0 && ctx?.project && picked.some((e) => sameBuilding(e.o, entry.o))) return false;
    usedKinds.add(entry.o.kind);
    familyCount[entry.family] = (familyCount[entry.family] || 0) + 1;
    picked.push(entry);
    return true;
  };

  // the best of each family, then the rest: first those that pass everything, then those inside the limits, then the others
  const familyWinners = (list) => ['perimeter', 'tower', 'bar'].map((f) => list.find((e) => e.family === f)).filter(Boolean).sort(rankEntries);
  const meets = (e) => !e.m.breaks.length && !e.m.tiny;
  const passes = (e) => meets(e) && !e.m.safety.length && !e.o.collapsed;
  for (const e of [passes, meets, () => true].flatMap((ok) => { const list = ranked.filter(ok); return [...familyWinners(list), ...list]; })) {
    if (picked.length >= 3) break;
    take(e);
  }
  const most = Math.max(...valid.map((e) => e.m.gfa));
  for (const e of ranked) if (picked.length < 3 && e.m.gfa >= 0.5 * most) take(e, true);
  // a design that breaks a check once its rooms are set out gives way to one of its family that breaks fewer
  const broken = (e) => e.o.D?.checks ? e.o.D.checks.filter((c) => c.status === 'fail').length : 0;
  let spare = ctx?.project ? MAX_SWAPS : 0;
  for (let i = 0; i < picked.length; i++) {
    full(picked[i]);
    for (const e of ranked) {
      if (!spare || !broken(picked[i])) break;
      if (picked.includes(e) || e.family !== picked[i].family || !meets(e) || e.o.collapsed || !e.quick) continue;
      if (picked.some((x, j) => j !== i && sameBuilding(x.o, e.o))) continue;
      spare--; full(e);
      if (meets(e) && broken(e) < broken(picked[i])) picked[i] = e;
    }
    onReady?.(i + 1, picked.length, picked[i].o);
  }
  picked.sort(rankEntries);

  // Assign a concise, truthful one-line reason to each selected concept
  const richest = picked[0]?.m.value && !picked[0].m.step && picked.length > 1 ? picked[0] : null;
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
    if (e === richest && !e.m.tiny) {
      reason = `most net area to sell for the asked homes (${Math.round(e.o.D.nia).toLocaleString('en-US')} m² net, ${openPct}% open)`;
    } else if (isClosest && !usedClosest) {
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
    if (e.m.safety.length) reason += `; still to solve: ${e.m.safety.join(', ')}`;
    if (!e.m.breaks.length) { /* inside the limits */ } else if (!valid.some(meets)) reason = `no option meets every limit; this one breaks: ${e.m.breaks.join(', ')} · ${reason}`;
    else if (!meets(e)) reason = `breaks a limit: ${e.m.breaks.join(', ')} · ${reason}`;
    return { ...e.o, reason, breaks: e.m.breaks };
  });
}
