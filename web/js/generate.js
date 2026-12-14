// Generative massing: several building typologies fitted to the buildable area and the brief.
// Every option is an ordinary list of masses, so it can be edited afterwards like any other design.
import * as P from './poly.js';
import { uid } from './model.js';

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

/** Largest rectangle (w = aspect·d) up to `area` that fits in L (local frame), pushed to `anchor`. */
function fitRect(L, area, aspect, anchor) {
  const b = P.bbox(P.regionPts(L));
  for (let a = area; a > 120; a *= 0.93) {
    const d = Math.sqrt(a / aspect), w = aspect * d;
    if (w > b.w + 1e-6 || d > b.h + 1e-6) continue;
    const xs = [];
    const step = Math.max(1, (b.w - w) / 40);
    for (let x = b.x0; x + w <= b.x1 + 1e-6; x += step) xs.push(x);
    if (anchor === 'right') xs.reverse();
    if (anchor === 'center') { const mid = (b.x0 + b.x1 - w) / 2; xs.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid)); }
    const cy = (b.y0 + b.y1) / 2;
    for (const x0 of xs) for (const dy of [0, -2, 2, -4, 4, -7, 7, -10, 10]) {
      const r = P.rect(x0, cy - d / 2 + dy, x0 + w, cy + d / 2 + dy);
      if (contains(L, r)) return r;
    }
  }
  return null;
}

function scaleAbout(R, sx, sy, c) { return P.mapRegion(R, (p) => [c[0] + (p[0] - c[0]) * sx, c[1] + (p[1] - c[1]) * sy]); }

const mass = (use, floors, ftf, base, shapes, autoBase = false) => ({ id: uid(), use, floors, ftf, base, autoBase, shapes: P.clean(shapes) });

/**
 * Build one typology. Returns {masses, notes}.
 * ctx: {plot (region), B (buildable region), plotArea, brief}
 */
export function buildTypology(kind, ctx) {
  const { B, plotArea, brief: p } = ctx;
  const notes = [];
  const target = Math.min(p.target_gfa, p.max_far * plotArea * 0.995);
  const capCov = (p.max_coverage / 100) * plotArea;
  const F = frame(B, ctx.roadAngle), L = F.toL(B), lb = P.bbox(P.regionPts(L)), lc = [(lb.x0 + lb.x1) / 2, (lb.y0 + lb.y1) / 2];
  const res = p.office_share > p.res_share ? 'office' : 'residential';
  const upFtf = p.typical_ftf, podFtf = p.podium_ftf;
  const podH = p.podium_floors * podFtf;
  const maxFl = (base) => Math.max(1, Math.min(p.max_floors - (base > 0 ? p.podium_floors : 0), Math.floor((p.max_height - base) / upFtf)));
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
    let pod;
    if (kind === 'podium_towers') {
      pod = L;
      if (P.regionArea(pod) > capCov) pod = P.intersect(scaleAbout(L, ...Array(2).fill(Math.sqrt(capCov / P.regionArea(L))), lc), L);
    } else pod = P.intersect(scaleAbout(L, 0.55, 0.6, lc), L);
    const podUse = wantRetail ? 'retail' : res;
    const podFloors = Math.max(1, p.podium_floors);
    const podGfa = P.regionArea(pod) * podFloors;
    const rest = Math.max(0, target - podGfa);
    const pbb = P.bbox(P.regionPts(pod));
    const n = kind === 'podium_towers' && (pbb.w - 22) / 2 >= Math.sqrt(p.tower_floorplate * 1.5) * 0.95 && pbb.h >= Math.sqrt(p.tower_floorplate / 1.5) * 0.95 ? 2 : 1;
    let plate = p.tower_floorplate * (kind === 'point_tower' ? 0.9 : 1);
    const lim = maxFl(podH);
    if (rest > 0) plate = Math.min(Math.max(plate, (rest / (n * lim)) * 1.02), Math.max(plate, kind === 'point_tower' ? 2200 : 1800));
    const towers = [];
    if (n === 2) {
      const pb = P.bbox(P.regionPts(pod)), gap = 22;
      for (const [x0, x1, anc] of [[pb.x0, (pb.x0 + pb.x1 - gap) / 2, 'left'], [(pb.x0 + pb.x1 + gap) / 2, pb.x1, 'right']]) {
        const half = P.intersect(pod, P.rect(x0, pb.y0, x1, pb.y1));
        const r = P.regionArea(half) ? fitRect(half, plate, 1.5, anc) : null;
        if (r) towers.push(r);
      }
    } else {
      const r = fitRect(pod, plate, 1.25, 'center');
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
    const d = p.bar_depth;
    const outline = P.clean(L, 0.3);
    const cut = (ring, hole) => {
      if (kind === 'courtyard') return ring;
      const b = P.bbox(P.regionPts(ring)), far = (b.w + b.h) * 2;
      if (P.regionArea(hole)) {
        // open the courtyard by sweeping it out of the block: the arms keep the plot's own outline
        if (kind === 'u_block') return P.difference(ring, sweepRegion(hole, [0, far]));                       // open to the rear
        return P.difference(ring, sweepRegion(sweepRegion(hole, [far, 0]), [0, far]));                       // two wings, along the road and one side
      }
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
    if (!P.regionArea(P.offset(outline, -d))) notes.push('The plot is too narrow for a courtyard; this became a solid block.');
    linear(at, wantRetail);
  } else if (kind === 'slabs') {
    const d = p.bar_depth, gap = p.bar_spacing;
    const at = (t) => {
      const bars = [];
      const len = (lb.w) * t, x0 = lc[0] - len / 2;
      for (let y = lb.y0; y + d <= lb.y1 + 1e-6; y += d + gap) {
        const bar = P.intersect(L, P.rect(x0, y, x0 + len, y + d));
        if (P.regionArea(bar) > 80) bars.push(...bar);
      }
      return bars;
    };
    if (!at(1).length) { notes.push('No slab fits: reduce the bar depth or spacing.'); return { masses, notes }; }
    // one mass per bar so each can be edited on its own
    const before = masses.length;
    linear(at, wantRetail);
    const out = masses.splice(before);
    for (const m of out) for (const s of m.shapes) masses.push({ ...m, id: uid(), shapes: [s] });
  }
  return { masses: masses.filter((m) => P.regionArea(m.shapes) > 4), notes: [...new Set(notes)] };
}

export function generateAll(ctx, kinds) {
  return TYPOLOGIES.filter(([k]) => !kinds || kinds.includes(k)).map(([k, name]) => ({ kind: k, name, ...buildTypology(k, ctx) }));
}
