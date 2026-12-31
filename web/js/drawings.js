import { buildingGrid } from './structure.js';
import { houseWhy, officeWhy } from './plan-words.js';
import { wallFrame, largestRect, trimSpurs, planText } from './apartment-rooms.js';
import { analyzeDesignRooms } from './furniture.js';
import { floorKit, facadeOf, stairIn, cutSpans, DRAWN } from './plan-geometry.js';
import { floorBase, bodyHeight, storeyHeight, buildingParts, roofFrame, roofElevation, detailsOf, floorUse, floorIndex, floorLayout } from './parametric.js';
// Automatic drawings: numbered A3 / A1 sheets (cover, sheet list, area schedule, site plan, parking,
// floor plans, elevations, sections, typical unit plans) as SVG for viewing / PDF export, and DXF in real-world metres.
import * as P from './poly.js';
import { USES, UNIT_TYPES, massTop } from './model.js';
import { unitLabel } from './layout.js';
import { DXF } from './dxf.js';
import { contours, heightAt, baseOf } from './terrain.js';
import { H, N } from './util.js';
import { hasRoofShape, roofShape, roofSurfaceAt } from './roof-shapes.js';
import { hasFacadeSystem } from './facade-system.js';
import { ZONE_KINDS } from './landscape.js';
import { gardenOf } from './house-garden.js';
import { BANDS, streetTrees } from './streets.js';
import { buildStreetPlanView, streetCrown } from './street-section.js';
import { buildAccessDiagram } from './access-diagram.js';

export const PAPER_SIZES = Object.freeze({
  A3: Object.freeze({ name: 'A3', w: 420, h: 297, margin: 6, titleW: 74 }),
  A1: Object.freeze({ name: 'A1', w: 841, h: 594, margin: 10, titleW: 110 }),
});

export function paperConfig(key = 'A3') {
  const p = PAPER_SIZES[String(key || 'A3').toUpperCase()] || PAPER_SIZES.A3;
  const x = p.margin + 6;
  const y = p.margin + 6;
  const titleX = p.w - p.margin - p.titleW;
  const area = { x, y, w: titleX - x - 6, h: p.h - 2 * y };
  return { ...p, titleX, area };
}

const PLAN_SCALES = [50, 100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000];
const UNIT_PLAN_SCALES = [50, 100];
const UCOL = Object.fromEntries(UNIT_TYPES.map((t) => [t.key, t.css]));
UCOL.key = '#d8c8f0';

const ST = {
  plot: 'fill:none;stroke:#c0392b;stroke-width:.35',
  setback: 'fill:none;stroke:#d49a1c;stroke-width:.25;stroke-dasharray:2 1',
  ctx: 'fill:#e4e4e4;stroke:#9a9a9a;stroke-width:.15',
  road: 'fill:#f0f0f0;stroke:none',
  green: 'fill:#e3efd9;stroke:none',
  water: 'fill:#dbe9f6;stroke:none',
  outline: 'fill:none;stroke:#111;stroke-width:.6',
  unit: 'stroke:none',
  room: 'fill:none;stroke:none',
  bayLost: 'stroke:#c0392b;stroke-width:.12;stroke-dasharray:.5 .3',
  balcony: 'stroke:#65a30d;stroke-width:.08;stroke-dasharray:.6 .4',
  lobby: 'stroke:#3b82f6;stroke-width:.12',
  core: 'fill:#5a5a5a;stroke:#222;stroke-width:.15',
  corr: 'fill:#f4f4f2;stroke:none',
  below: 'fill:none;stroke:#8a8a8a;stroke-width:.15;stroke-dasharray:2 .8',
  thin: 'fill:none;stroke:#555;stroke-width:.12',
  wallExt: 'fill:#1b1b1b;stroke:#1b1b1b;stroke-width:.1',
  wallCore: 'fill:#1b1b1b;stroke:#1b1b1b;stroke-width:.06',
  wallParty: 'fill:#2b2b2b;stroke:#2b2b2b;stroke-width:.05',
  wallInt: 'fill:#5c5c5c;stroke:#5c5c5c;stroke-width:.04',
  door: 'fill:none;stroke:#222;stroke-width:.22',
  doorArc: 'fill:none;stroke:#777;stroke-width:.09',
  glass: 'fill:none;stroke:#3f6f92;stroke-width:.14',
  stairFill: 'fill:#fff;stroke:#444;stroke-width:.1',
  stair: 'fill:none;stroke:#555;stroke-width:.1',
  stairWell: 'fill:none;stroke:#222;stroke-width:.25',
  stairPath: 'fill:none;stroke:#111;stroke-width:.18',
  stairArrow: 'fill:#111;stroke:none',
  arrow: 'fill:#111;stroke:none',
  lift: 'fill:#fff;stroke:#222;stroke-width:.18',
  liftX: 'fill:none;stroke:#555;stroke-width:.1',
  liftDoor: 'fill:none;stroke:#111;stroke-width:.3',
  riser: 'fill:#e8edf1;stroke:#222;stroke-width:.15',
  column: 'fill:#111;stroke:none',
  columnAbove: 'fill:none;stroke:#444;stroke-width:.14;stroke-dasharray:.6 .4',
  gridExt: 'fill:none;stroke:#6f8fb5;stroke-width:.12;stroke-dasharray:3 1 .5 1',
  gridBubble: 'fill:#fff;stroke:#1f4e8c;stroke-width:.22',
  cutMark: 'fill:#fff;stroke:#b3261e;stroke-width:.3',
  cutArrow: 'fill:#b3261e;stroke:none',
  plotLine: 'fill:none;stroke:#b3261e;stroke-width:.18;stroke-dasharray:3 1 .6 1',
  levelMark: 'fill:#2b3a4a;stroke:none',
  face: 'fill:#fff;stroke:#333;stroke-width:.2',
  faceCtx: 'fill:#f3f3f3;stroke:#aaa;stroke-width:.12',
  elevOut: 'fill:none;stroke:#111;stroke-width:.5',
  elevLine: 'fill:#fff;stroke:#444;stroke-width:.12',
  elevThin: 'fill:none;stroke:#777;stroke-width:.07',
  elevRail: 'fill:#ffffff;fill-opacity:.55;stroke:#555;stroke-width:.09',
  elevDoor: 'fill:#dfe5ea;stroke:#222;stroke-width:.2',
  floor: 'fill:none;stroke:#a5a5a5;stroke-width:.08',
  win: 'fill:#dbe7ef;stroke:#4d6b82;stroke-width:.09',
  cut: 'fill:#1f1f1f;stroke:#1f1f1f;stroke-width:.08',
  cutThin: 'fill:#666;stroke:#666;stroke-width:.05',
  sectRoom: 'fill:#fff;stroke:none',
  sectLine: 'fill:none;stroke:#888;stroke-width:.09',
  sectSeen: 'fill:#f1f1f1;stroke:#777;stroke-width:.1',
  earth: 'fill:none;stroke:#7a6b4a;stroke-width:.12',
  ground: 'fill:none;stroke:#000;stroke-width:.7',
  basement: 'fill:#f1f1f1;stroke:#555;stroke-width:.2;stroke-dasharray:1.5 1',
  bay: 'fill:none;stroke:#7a7a7a;stroke-width:.12',
  aisle: 'fill:#f3f3f3;stroke:none',
  ramp: 'fill:#d9d9d9;stroke:#555;stroke-width:.2',
  cutline: 'fill:none;stroke:#d63b3b;stroke-width:.3;stroke-dasharray:4 1 1 1',
  grid: 'fill:none;stroke:#9db8d8;stroke-width:.09;stroke-dasharray:3 1 .5 1',
  dim: 'fill:none;stroke:#2b3a4a;stroke-width:.14',
  dimExt: 'fill:none;stroke:#6b7c8f;stroke-width:.1',
  tree: 'fill:#7fae6d;fill-opacity:.35;stroke:#5c8a4c;stroke-width:.1',
  overhead: 'fill:none;stroke:#555;stroke-width:.2;stroke-dasharray:1.6 .8',
  furn: 'fill:#ffffff;fill-opacity:.6;stroke:#8793a1;stroke-width:.1',
  furnClr: 'fill:none;stroke:#b8c2cd;stroke-width:.08;stroke-dasharray:.9 .7',
  contour: 'fill:none;stroke:#b4ab95;stroke-width:.12',
  contourMajor: 'fill:none;stroke:#9a8f75;stroke-width:.25',
  exground: 'fill:none;stroke:#7a6b4a;stroke-width:.35;stroke-dasharray:2 1',
};
const LAYER = {
  below: ['A-OVHD', 8], thin: ['A-DETL', 8], wallExt: ['A-WALL-EXTR', 7], wallCore: ['S-CORE-WALL', 7], wallParty: ['A-WALL-PRTY', 7], wallInt: ['A-WALL-PRTN', 8], door: ['A-DOOR', 2], doorArc: ['A-DOOR', 2],
  glass: ['A-GLAZ', 4], stairFill: ['A-FLOR-STRS', 8], stair: ['A-FLOR-STRS', 8], stairWell: ['A-FLOR-STRS', 8], stairPath: ['A-FLOR-STRS', 8], stairArrow: ['A-FLOR-STRS', 8], arrow: ['A-ANNO', 7], lift: ['A-FLOR-EVTR', 8], liftX: ['A-FLOR-EVTR', 8],
  liftDoor: ['A-FLOR-EVTR', 8], riser: ['A-FLOR-SHFT', 8], column: ['S-COLS', 7], columnAbove: ['S-COLS-ABOVE', 8], gridExt: ['S-GRID', 5], gridBubble: ['S-GRID-IDEN', 5], cutMark: ['A-SECT-LINE', 1], cutArrow: ['A-SECT-LINE', 1], plotLine: ['A-SITE-PLOT', 1],
  levelMark: ['A-DIMS', 7], elevOut: ['A-ELEV-OTLN', 7], elevLine: ['A-ELEV', 7], elevThin: ['A-ELEV-FINE', 9], elevRail: ['A-ELEV-FINE', 9], elevDoor: ['A-DOOR', 2], cutThin: ['A-SECT-CUT', 7], sectRoom: ['A-SECT-ROOM', 9], sectLine: ['A-SECT-BEYOND', 9], sectSeen: ['A-SECT-BEYOND', 9], earth: ['A-GRND', 8],
  plot: ['A-SITE-PLOT', 1], setback: ['A-SITE-SETBACK', 2], ctx: ['A-CONTEXT', 8], road: ['A-ROADS', 9], green: ['A-GREEN', 3], water: ['A-WATER', 5],
  outline: ['A-WALL', 7], unit: ['A-AREA-UNITS', 30], room: ['A-AREA-ROOMS', 9], bayLost: ['A-PARK-BAYS-NOT-COUNTED', 1], balcony: ['A-AREA-BALCONY', 3], lobby: ['A-AREA-LOBBY', 5], core: ['A-CORE', 250], corr: ['A-CORRIDOR', 9], face: ['A-ELEV', 7], faceCtx: ['A-ELEV-CONTEXT', 8], floor: ['A-ELEV-FLOOR', 9],
  win: ['A-GLAZ', 4], cut: ['A-SECT-CUT', 7], slab: ['A-SECT-SLAB', 7], ground: ['A-GRND', 7], basement: ['A-BASEMENT', 8], bay: ['A-PARK-BAYS', 8], aisle: ['A-PARK-AISLE', 9],
  ramp: ['A-PARK-RAMP', 8], tree: ['L-PLNT-TREE', 3], overhead: ['A-PARK-RAMP-BELOW', 8], contour: ['C-TOPO-MINR', 9], contourMajor: ['C-TOPO-MAJR', 8], exground: ['C-TOPO-SECT', 8], cutline: ['A-SECT-LINE', 1], grid: ['S-GRID', 5], dim: ['A-DIMS', 7], dimExt: ['A-DIMS', 8], furn: ['A-FURN', 8], furnClr: ['A-FURN', 9], title: ['A-TITLE', 7], schedule: ['A-SCHEDULE', 7], text: ['A-TEXT', 7] };

// ------------------------------------------------------------------ architectural dimensioning helper (metres -> SVG & DXF A-DIMS)
function addDimension(o, p1, p2, offset, opts = {}) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
  if (L < 0.05) return null;
  const ux = dx / L, uy = dy / L;
  // Normal direction: explicit normal vector or left-hand normal of p1->p2 scaled by offset
  const nx = opts.normal ? opts.normal[0] : -uy;
  const ny = opts.normal ? opts.normal[1] : ux;
  const d1 = [p1[0] + nx * offset, p1[1] + ny * offset];
  const d2 = [p2[0] + nx * offset, p2[1] + ny * offset];
  const extStart = opts.extGap ?? 0.35;
  const extOver = opts.extOver ?? 0.55;
  const sgn = offset >= 0 ? 1 : -1;
  const e1a = [p1[0] + nx * (sgn * extStart), p1[1] + ny * (sgn * extStart)];
  const e1b = [d1[0] + nx * (sgn * extOver), d1[1] + ny * (sgn * extOver)];
  const e2a = [p2[0] + nx * (sgn * extStart), p2[1] + ny * (sgn * extStart)];
  const e2b = [d2[0] + nx * (sgn * extOver), d2[1] + ny * (sgn * extOver)];
  const dimMeta = { dimKind: opts.kind || 'linear', ...(opts.storeySpanM != null ? { storeySpanM: opts.storeySpanM } : {}) };
  // Extension lines + main dimension line
  if (Math.abs(offset) > extStart + 0.05) {
    o.push({ t: 'poly', pts: [e1a, e1b], closed: false, cls: 'dimExt', ...dimMeta });
    o.push({ t: 'poly', pts: [e2a, e2b], closed: false, cls: 'dimExt', ...dimMeta });
  }
  o.push({ t: 'poly', pts: [d1, d2], closed: false, cls: 'dim', ...dimMeta });
  // 45° architectural tick marks at both ends
  const tk = opts.tickSize ?? Math.min(0.45, Math.max(0.18, L * 0.03));
  const tx = (ux + nx) * tk * 0.707, ty = (uy + ny) * tk * 0.707;
  o.push({ t: 'poly', pts: [[d1[0] - tx, d1[1] - ty], [d1[0] + tx, d1[1] + ty]], closed: false, cls: 'dim', ...dimMeta });
  o.push({ t: 'poly', pts: [[d2[0] - tx, d2[1] - ty], [d2[0] + tx, d2[1] + ty]], closed: false, cls: 'dim', ...dimMeta });
  const decimals = opts.decimals ?? 2;
  const exactM = Math.round(L * 1000) / 1000;
  const label = opts.label ?? `${exactM.toFixed(decimals)} m`;
  const mid = [(d1[0] + d2[0]) / 2, (d1[1] + d2[1]) / 2];
  const textOff = opts.textOffset ?? (sgn * Math.max(0.45, tk * 1.3));
  o.push({
    t: 'text',
    p: [mid[0] + nx * textOff, mid[1] + ny * textOff],
    s: label,
    size: Math.max(2.5, opts.size ?? 2.5),
    rot: Math.atan2(dy, dx),
    color: opts.color || '#1e293b',
    cls: 'dim',
    across: [[mid[0] + nx * textOff, mid[1] + ny * textOff], [mid[0] - nx * textOff, mid[1] - ny * textOff]],
    dimValue: exactM,
    ...dimMeta,
  });
  return exactM;
}

export function gridLabelAlpha(i) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return i < letters.length ? letters[i] : `G${i + 1}`;
}

// ------------------------------------------------------------------ view builders (model units: metres)
function ringPrims(R, cls, extra = {}) { const o = []; for (const s of R) { o.push({ t: 'poly', pts: s.outer, closed: true, cls, ...extra }); for (const h of s.holes || []) o.push({ t: 'poly', pts: h, closed: true, cls, hole: true, ...extra }); } return o; }
const shapeFill = (s, cls, fill) => ({ t: 'path', shape: s, cls, fill });
const linePrim = (pts, cls, extra = {}) => ({ t: 'poly', pts, closed: false, cls, ...extra });
const boxPrim = (x0, y0, x1, y1, cls, extra = {}) => ({ t: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true, cls, ...extra });
const circlePts = (c, r, n = 32) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]);
/** Paper millimetres in model metres at a scale: annotation keeps its printed size whatever the scale. */
const paperMM = (scale) => (v) => (v * scale) / 1000;
/** A dimension set out in paper millimetres. */
const dimMM = (o, a, b, off, mm, opts = {}) => addDimension(o, a, b, mm(off), { extGap: mm(1.2), extOver: mm(1.2), tickSize: mm(1.3), textOffset: mm(1.9) * (off < 0 ? -1 : 1), size: 2.5, ...opts });
/** An arrow head at p pointing along unit vector d. */
const arrowHead = (p, d, s, cls = 'arrow') => ({ t: 'poly', pts: [p, [p[0] - d[0] * s - d[1] * s * 0.38, p[1] - d[1] * s + d[0] * s * 0.38], [p[0] - d[0] * s + d[1] * s * 0.38, p[1] - d[1] * s - d[0] * s * 0.38]], closed: true, cls });
const dirOf = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

function contextPrims(project) {
  const c = project.site.context || {}, o = [];
  (c.waters || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'water' }));
  (c.greens || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'green' }));
  (c.roads || []).forEach((rd) => P.strip(rd.pts, rd.width || 7).forEach((s) => o.push(shapeFill(s, 'road'))));
  (c.buildings || []).forEach((b) => o.push({ t: 'poly', pts: b.outer, closed: true, cls: 'ctx' }));
  return o;
}

/** The road edges of the plot as { a, b, n }: n points out to the road. */
function roadEdges(site) {
  const r = site?.plot || [], sg = r.length > 2 && P.area2(r) < 0 ? -1 : 1;
  return (site?.frontEdges || []).filter((i) => r[i]).map((i) => { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, n: [sg * (b[1] - a[1]) / l, -sg * (b[0] - a[0]) / l] }; });
}
/** The road outside, the planting, the way in for cars: what a site plan shows around the buildings. */
function siteSurroundings(project, D, mm) {
  const o = [], roads = roadEdges(project.site), known = (project.site.context?.roads || []).length > 0;
  for (const { a, b, n } of known ? [] : roads) {
    const q = (p, d) => [p[0] + n[0] * d, p[1] + n[1] * d], c = q([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 6.5);
    let rot = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (rot > 90.1) rot -= 180; if (rot <= -89.9) rot += 180;
    o.push(shapeFill({ outer: P.ccw([q(a, 3), q(b, 3), q(b, 10), q(a, 10)]), holes: [] }, 'road'), linePrim([q(a, 3), q(b, 3)], 'dimExt'), linePrim([q(a, 10), q(b, 10)], 'dimExt'));
    o.push({ t: 'text', p: [c[0] + (b[0] - a[0]) * 0.3, c[1] + (b[1] - a[1]) * 0.3], s: 'ROAD (width not surveyed)', size: 2.2, rot, dimKind: 'use', optional: true });
  }
  for (const z of D.landscape?.zones || []) if (z.level === 'ground') for (const s of z.region) o.push(shapeFill(s, 'green', z.band ? `${BANDS[z.band].css}aa` : `${ZONE_KINDS[z.kind].css}66`));
  for (const t of D.landscape?.treeList || []) o.push({ t: 'poly', pts: circlePts([t.x, t.y], (t.canopy || 6) / 2, 20), closed: true, cls: 'tree' });
  return o;
}
/** The car ramp: solid in the open, dashed where the building stands over it. */
function rampOnGround(D, mm) {
  const o = [], R = D.parking?.basements > 0 ? D.parking.layout?.ramp || [] : [];
  if (!R.length) return o;
  const over = D.masses.filter((x) => x.m.base < 0.1).flatMap((x) => x.m.shapes), open = P.difference(R, over), under = P.intersect(R, over);
  for (const s of open) o.push(shapeFill(s, 'ramp'));
  for (const s of under) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'overhead' });
  if (P.regionArea(open) > 4) o.push({ t: 'text', p: innerPoint(open), s: 'CAR RAMP DOWN', size: 2.2, bold: true, dimKind: 'use' });
  return o;
}
function sitePlan(project, D, scale, cutLines = []) {
  const mm = paperMM(scale), o = [...contextPrims(project), ...siteSurroundings(project, D, mm)];
  const T = project.site.terrain;
  if (T) {
    const pb = P.bbox(D.plot[0].outer), pad = Math.max(40, Math.max(pb.w, pb.h) * 0.4);
    const inside = (p) => p[0] > pb.x0 - pad && p[0] < pb.x1 + pad && p[1] > pb.y0 - pad && p[1] < pb.y1 + pad;
    const rng = Math.max(...T.z) - Math.min(...T.z);
    for (const c of contours(T, rng > 40 ? 5 : rng > 10 ? 1 : 0.5)) {
      let labelled = false;
      for (const [a, b] of c.segs) if (inside(a) && inside(b)) {
        o.push({ t: 'poly', pts: [a, b], closed: false, cls: c.major ? 'contourMajor' : 'contour' });
        if (c.major && !labelled) { o.push({ t: 'text', p: a, s: N(c.level, 1), size: 2.0, color: '#8a7f65' }); labelled = true; }
      }
    }
  }
  o.push(...ringPrims(D.plot, 'plot'), ...ringPrims(D.buildable, 'setback'));
  // Mark plot holes (easements / excluded pockets) on the site plan sheet
  let holeNum = 0;
  for (const s of D.plot) {
    for (const h of s.holes || []) {
      holeNum++;
      o.push({ t: 'path', shape: { outer: P.ccw(h), holes: [] }, cls: 'plot', fill: '#fde8e8' });
      o.push({ t: 'text', p: P.centroid(h), s: `Hole ${holeNum} · ${N(P.ringArea(h))} m²`, size: 2.2, color: '#991b1b' });
    }
  }
  for (const x of D.masses) for (const q of gardenOf(x.m)) o.push({ t: 'poly', pts: q.shape.outer, closed: true, cls: q.kind === 'pool' ? 'water' : 'thin' }, { t: 'poly', pts: q.shape.outer, closed: true, cls: 'thin' }, { t: 'text', p: P.centroid(q.shape.outer), s: q.label, size: 2.2, dimKind: 'use', optional: true });
  const ms = [...D.masses].sort((a, b) => a.top - b.top);
  ms.forEach((x) => {
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', USES[x.m.use]?.css + '55'));
    // the roof edge as a second, thin line
    if (hasRoofShape(x.m)) for (const f of roofShape(x.m)?.faces || []) { if (!f.wall) o.push({ t: 'poly', pts: f.pts.map((p) => [p[0], p[1]]), closed: true, cls: 'thin' }); }
    else if (detailsOf(x.m).roof === 'flat' || !x.m.details) o.push(...ringPrims(P.offset(x.m.shapes, -mm(0.9)), 'thin'));
    if (hasRoofShape(x.m)) for (const q of roofShape(x.m)?.lights || []) o.push({ t: 'poly', pts: q.pts.map((p) => [p[0], p[1]]), closed: true, cls: 'thin' });
  });
  // a point well inside each building that no higher building covers, so names do not print on top of each other
  ms.forEach((x, i) => {
    const seen = ms.slice(i + 1).reduce((r, y) => P.difference(r, y.m.shapes), x.m.shapes);
    const own = seen.length && P.regionArea(seen) > 0.12 * P.regionArea(x.m.shapes) ? seen : null;
    const other = ms.slice(i + 1).find((y) => P.regionArea(P.intersect(y.m.shapes, x.m.shapes)) > 1);
    if (!own && other) return;
    const c = innerPoint(own || x.m.shapes);
    o.push({ t: 'text', p: c, s: `${x.m.name || 'Building'} · ${x.storeys} floor${x.storeys === 1 ? '' : 's'}`, size: 2.6, bold: true, dy: -1.7, tagKind: 'site' });
    o.push({ t: 'text', p: c, s: `Roof +${x.top.toFixed(2)} m`, size: 2.5, dy: 1.9, tagKind: 'site' });
  });
  o.push(...rampOnGround(D, mm));
  // ways in from the street: a solid triangle pointing at the door
  for (const x of D.masses) if (x.m.base < 0.1) {
    const L = x.floorData?.[0]?.layout, w = L?.entrance; if (!w?.door) continue;
    const { p, n } = w.door, r = mm(1.6), t = [-n[1], n[0]], q = (d, e) => [p[0] + n[0] * d + t[0] * e, p[1] + n[1] * d + t[1] * e];
    o.push({ t: 'poly', pts: [q(mm(0.4), 0), q(mm(0.4) + 1.6 * r, r), q(mm(0.4) + 1.6 * r, -r)], closed: true, cls: 'cutArrow' }, { t: 'text', p: q(mm(5.2), 0), s: 'Homes entrance', size: 2.2, bold: true, dimKind: 'use' });
  }
  const road = roadEdges(project.site)[0];
  if (road) o.push({ t: 'text', p: [road.a[0] + (road.b[0] - road.a[0]) * 0.08 - road.n[0] * mm(3), road.a[1] + (road.b[1] - road.a[1]) * 0.08 - road.n[1] * mm(3)], s: '±0.00 (assumed)', size: 2.2, dimKind: 'use', optional: true });
  // Section lines: a thin chain line with an arrow in the viewing direction and the letter at each end
  for (const [cc, uu, lab] of cutLines) {
    const all = [...D.plot.flatMap((s) => s.outer), ...D.masses.flatMap((x) => P.regionPts(x.m.shapes))], ts = all.map((p) => (p[0] - cc[0]) * uu[0] + (p[1] - cc[1]) * uu[1]);
    const v = [-uu[1], uu[0]], r = mm(3.2);
    for (const [t, out] of [[Math.min(...ts) - mm(12), -1], [Math.max(...ts) + mm(12), 1]]) {
      const e = [cc[0] + uu[0] * t, cc[1] + uu[1] * t], c = [e[0] + uu[0] * out * r, e[1] + uu[1] * out * r];
      o.push({ t: 'poly', pts: circlePts(c, r), closed: true, cls: 'cutMark' }, arrowHead([c[0] + v[0] * (r + mm(2.6)), c[1] + v[1] * (r + mm(2.6))], v, mm(2.6), 'cutArrow'), { t: 'text', p: c, s: lab, size: 3, bold: true, color: '#b3261e', dimKind: 'section-mark' });
    }
    const p0 = Math.min(...ts) - mm(12), p1 = Math.max(...ts) + mm(12);
    o.push(linePrim([[cc[0] + uu[0] * p0, cc[1] + uu[1] * p0], [cc[0] + uu[0] * p1, cc[1] + uu[1] * p1]], 'cutline'));
  }
  // Plot boundary dimensions on A-DIMS (SVG + DXF)
  const r = D.plot[0].outer, ccw = P.area2(r) > 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 2) continue;
    const n = ccw ? [(b[1] - a[1]) / L, -(b[0] - a[0]) / L] : [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    dimMM(o, a, b, 6, mm, { normal: n, color: '#7f1d1d', kind: 'plot' });
  }
  (project.site.context?.roads || []).filter((rd) => rd.name).slice(0, 12).forEach((rd) => {
    const m = rd.pts[Math.floor(rd.pts.length / 2)], n = rd.pts[Math.min(rd.pts.length - 1, Math.floor(rd.pts.length / 2) + 1)];
    o.push({ t: 'text', p: m, s: rd.name, size: 2.2, rot: Math.atan2(n[1] - m[1], n[0] - m[0]), color: '#777' });
  });
  return o;
}
/** A point as far as possible from the edges of a region (coarse grid search). */
function innerPoint(R) {
  const c = P.regionCentroid(R), b = P.bbox(P.regionPts(R));
  const depth = (p) => { const s = R.find((q) => P.inShape(p, q)); return s ? Math.min(...[s.outer, ...(s.holes || [])].map((r) => P.ringDist(p, r))) : -1; };
  let best = c, bd = depth(c) * 1.35;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const p = [b.x0 + (b.w * i) / 16, b.y0 + (b.h * j) / 16], d = depth(p); if (d > bd) { bd = d; best = p; } }
  return best;
}

/** A saved surface layout (residential workflow) as revalidated against the current design: counted bays,
 *  bays that are no longer reachable (with the reason), the usable aisle network and the entry. */
function storedParkingPlan(D, acc) {
  const o = [...ringPrims(D.plot, 'plot')];
  acc.drivable.forEach((s) => o.push(shapeFill(s, 'aisle')));
  acc.reachable.forEach((s) => o.push({ t: 'path', shape: s, cls: 'aisle', fill: '#dcecf9' }));
  for (const st of acc.stalls) for (const s of st.shape) {
    o.push({ t: 'poly', pts: s.outer, closed: true, cls: st.status === 'reachable' ? 'bay' : 'bayLost', fill: st.status === 'reachable' ? '#e6f4e6' : '#f6d0bc' });
  }
  for (const x of D.masses) for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline' });
  for (const e of acc.entries) {
    const pts = e.route || [e.from, e.to];
    if (pts?.length >= 2) o.push({ t: 'poly', pts, closed: false, cls: 'cutline' }, { t: 'text', p: pts[0], s: `ENTRY (${e.kind}${e.valid ? '' : ' - blocked'})`, size: 2.5, bold: true });
  }
  const b = P.bbox(P.regionPts(D.plot));
  const lost = acc.stalls.filter((x) => x.status !== 'reachable');
  o.push({ t: 'text', p: [b.x0, b.y0 - 4], s: `${acc.bays} of ${acc.recorded} recorded bays reachable (green); ${lost.length} not counted (red). Entry: ${acc.entryStatus}.`, size: 2.5, bold: true });
  o.push({ t: 'text', p: [b.x0, b.y0 - 7.5], s: 'Plan-geometry connectivity only; swept paths, turning radii and the road connection are not verified.', size: 2.5 });
  return o;
}

/** Stairs with treads and the way up, lifts with a cross, risers with a diagonal, and the doors of a core. */
function corePrims(cores, { up = 'UP', small = false, treads = true } = {}) {
  const o = [];
  for (const c of cores) {
    for (const s of c.stairs) {
      o.push({ t: 'poly', pts: s.ring, closed: true, cls: 'stairFill' });
      if (treads) for (const pts of s.treads) o.push(linePrim(pts, 'stair'));
      if (treads && s.well) o.push(linePrim(s.well, 'stairWell'));
      if (s.path?.length > 1) { const n = s.path.length, d = dirOf(s.path[n - 2], s.path[n - 1]); o.push(linePrim(s.path, 'stairPath'), arrowHead(s.path[n - 1], d, small ? 0.6 : 0.45, 'stairArrow')); }
      if (up) o.push({ t: 'text', p: s.path?.[0] || P.centroid(s.ring), s: s.down ? 'DN' : up, size: 2.2, bold: true, secondaryLabel: true, optional: true, rot: 0 });
    }
    for (const l of c.lifts) {
      o.push({ t: 'poly', pts: l.ring, closed: true, cls: 'lift' }, linePrim([l.ring[0], l.ring[2]], 'liftX'), linePrim([l.ring[1], l.ring[3]], 'liftX'));
      if (l.door) o.push(linePrim(l.door, 'liftDoor'));
    }
    for (const r of c.risers) if (r.store) o.push({ t: 'text', p: P.centroid(r.ring), s: r.label || 'Store', size: 2.5, color: '#475569', optional: true });
    for (const r of c.risers) { o.push({ t: 'poly', pts: r.ring, closed: true, cls: 'riser' }); if (!r.store) o.push(linePrim([r.ring[0], r.ring[2]], 'liftX')); }
  }
  return o;
}
function doorPrims(doors) {
  return doors.filter((d) => !d.open).flatMap((d) => [linePrim(d.leaf, 'door'), linePrim(d.arc, 'doorArc')]);
}
function windowPrims(windows, t) {
  return windows.flatMap((w) => { const at = (p, k) => [p[0] + w.n[0] * k, p[1] + w.n[1] * k]; return [{ t: 'poly', pts: [at(w.a, 0), at(w.b, 0), at(w.b, -t), at(w.a, -t)], closed: true, cls: 'win' }, linePrim([at(w.a, -t * 0.5), at(w.b, -t * 0.5)], 'glass')]; });
}
function wallPrims(w, map = (R) => R) {
  return [['partition', 'wallInt'], ['party', 'wallParty'], ['core', 'wallCore'], ['external', 'wallExt']].flatMap(([k, cls]) => map(w[k]).map((s) => shapeFill(s, cls)));
}

/** Grid lines with numbered bubbles, bay and overall dimensions of one building, all sized in paper millimetres. */
function gridPrims(o, x, project, mm, { others = [], columns = true, overall = true, clip = null, columnCls = 'column', around = null, style = 'full' } = {}) {
  const fr = P.mrr(P.regionPts(x.m.shapes)), at = (f, lx, ly) => P.rot([f.c[0] + lx, f.c[1] + ly], f.c, f.angle);
  const ux = [Math.cos(fr.angle), Math.sin(fr.angle)], uy = [-ux[1], ux[0]], sg = buildingGrid(x, project);
  // annotation goes on the sides that are clear of the neighbouring buildings; up and left when both are
  const clash = (sx, sy) => { const w = fr.w / 2, h = fr.d / 2, m = mm(24), r = sx ? [at(fr, sx * w, -h), at(fr, sx * (w + m), -h), at(fr, sx * (w + m), h), at(fr, sx * w, h)] : [at(fr, -w, sy * h), at(fr, w, sy * h), at(fr, w, sy * (h + m)), at(fr, -w, sy * (h + m))]; return P.regionArea(P.intersect([{ outer: P.ccw(r), holes: [] }], others)); };
  const upY = Math.abs(uy[1]) > Math.abs(ux[1]) ? Math.sign(uy[1]) || 1 : 1, leftX = Math.abs(ux[0]) >= Math.abs(uy[0]) ? -(Math.sign(ux[0]) || 1) : -1;
  const sy = clash(0, upY) > clash(0, -upY) + 0.5 ? -upY : upY, sx = clash(leftX, 0) > clash(-leftX, 0) + 0.5 ? -leftX : leftX;
  const nT = [uy[0] * sy, uy[1] * sy], nL = [ux[0] * sx, ux[1] * sx];
  // where the drawing is wider than the building (a basement), the annotation starts outside all of it
  const past = (n, half) => (around ? Math.max(0, ...around.map((p) => (p[0] - fr.c[0]) * n[0] + (p[1] - fr.c[1]) * n[1] - half)) : 0) * (style === 'inside' ? 0 : 1), pT = past(nT, fr.d / 2), pL = past(nL, fr.w / 2);
  const out = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d];
  if (overall && style === 'full') {
    dimMM(o, out(at(fr, -fr.w / 2, sy * fr.d / 2), nT, pT), out(at(fr, fr.w / 2, sy * fr.d / 2), nT, pT), 12, mm, { normal: nT, kind: 'building-overall' });
    dimMM(o, out(at(fr, sx * fr.w / 2, -fr.d / 2), nL, pL), out(at(fr, sx * fr.w / 2, fr.d / 2), nL, pL), 12, mm, { normal: nL, kind: 'building-overall' });
  }
  if (!sg) return null;
  const g = sg.grid, gw = g.frame.w / 2, gd = g.frame.d / 2, r = mm(2.9);
  const bubble = (edge, n, label, back, far) => {
    const c = out(edge, n, mm({ full: 21, bubbles: 6, inside: 7 }[style]) + back + far);
    o.push(linePrim([[edge[0] + n[0] * mm(1.2), edge[1] + n[1] * mm(1.2)], [c[0] - n[0] * r, c[1] - n[1] * r]], 'gridExt'), { t: 'poly', pts: circlePts(c, r), closed: true, cls: 'gridBubble' }, { t: 'text', p: c, s: label, size: 2.6, bold: true, color: '#1f4e8c', dimKind: 'grid-label' });
  };
  for (const [a, b] of g.lines) o.push(linePrim([a, b], 'grid'));
  if (columns) for (const c of g.columns) {
    // columns stand flush with the outside face, inside the building line
    const q = P.rot(c, g.frame.c, -g.frame.angle), lx = Math.max(-gw + 0.3, Math.min(gw - 0.3, q[0] - g.frame.c[0])), ly = Math.max(-gd + 0.3, Math.min(gd - 0.3, q[1] - g.frame.c[1])), k = at(g.frame, lx, ly);
    const ring = P.orientedRect(k, 0.6, 0.6, g.frame.angle).outer, inside = clip ? P.intersect([{ outer: P.ccw(ring), holes: [] }], clip) : [{ outer: ring, holes: [] }];
    for (const s of inside) if (P.shapeArea(s) > 0.05) o.push({ t: 'poly', pts: s.outer, closed: true, cls: columnCls });
  }
  const run = (vals, n, name, edge, kind, far) => {
    let last = -Infinity, back = 0;
    vals.forEach((v, i) => {
      back = v - last < mm(6.4) && back === 0 ? mm(6.6) : 0; last = v;
      bubble(edge(v), n, name(i), back, far);
      if (i + 1 < vals.length && style === 'full') dimMM(o, out(edge(v), n, far), out(edge(vals[i + 1]), n, far), 6, mm, { normal: n, kind, label: (vals[i + 1] - v).toFixed(2) });
    });
  };
  run(g.xs, nT, gridLabelAlpha, (v) => at(g.frame, v, sy * gd), 'grid-bay', pT);
  run(g.ys, nL, (i) => String(i + 1), (v) => at(g.frame, sx * gw, v), 'grid-bay', pL);
  // the drawing must say what the grid is: a guide for planning, not a structure that has been designed
  return `INDICATIVE GRID ${N(g.spans[0], 1)} × ${N(g.spans[1], 1)} m, limit ${N(sg.maxSpan, 1)} m, not a structural design`;
}

function basementPlan(project, D, L = D.parking.layout, scale = 250, extra = {}) {
  const o = [], mm = paperMM(scale), below = L === D.parking.layout;
  o.push(...ringPrims(D.plot, 'plot'));
  (L.islands || []).forEach((s) => o.push(shapeFill(s, 'green')));
  L.aisles.forEach((s) => o.push(shapeFill(s, 'aisle')));
  (L.accessAisles || []).forEach((s) => o.push({ t: 'path', shape: s, cls: 'bay', fill: '#dcecf9' }));
  // bays are numbered in the order they are counted, so the last number on the sheet is the count
  const fits = (project.parking?.bay_w || 2.5) * 1000 / scale >= 4.4, per = (w) => w * 1000 / scale;
  L.bays.forEach((s, i) => {
    const kind = L.bayTags?.[i]?.kind, c = P.regionCentroid([s]);
    o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'bay', ...(kind === 'accessible' ? { fill: '#b8d7f4' } : kind === 'ev' ? { fill: '#cde9d1' } : {}) });
    if (fits) o.push({ t: 'text', p: c, s: String(i + 1), size: per(2.5) >= 8 ? 2.2 : 1.8, rot: 0, color: '#444', tagKind: 'bay' });
    if (kind === 'accessible' || kind === 'ev') o.push({ t: 'text', p: c, s: kind === 'accessible' ? 'AC' : 'EV', size: 2.0, rot: 0, dy: fits ? 2.8 : 0, bold: true });
  });
  L.ramp.forEach((s) => o.push(shapeFill(s, 'ramp')));
  // the basement's outside wall stands around the parking floor
  if (below && L.region?.length) for (const s of P.difference(P.offset(L.region, DRAWN.retaining), L.region)) o.push(shapeFill(s, 'wallExt'));
  o.push(...ringPrims(L.region, below ? 'thin' : 'outline'));
  // cores come down from the buildings above, with their stairs and lifts
  const ground = D.masses.filter((x) => x.m.base < 0.1), notes = [];
  (L.cores || []).forEach((s) => o.push(shapeFill(s, 'core', '#ffffff')));
  if (below) for (const x of ground) {
    const kit = floorKit(x, 0, project), here = kit.cores.filter((c) => P.regionArea(P.intersect([c.shape], L.cores || [])) > 0.5 * P.shapeArea(c.shape));
    if (here.length) { o.push(...corePrims(here), ...kit.walls.core.filter((s) => here.some((c) => P.regionArea(P.intersect([s], [c.shape])) > 0.02)).map((s) => shapeFill(s, 'wallCore')), ...doorPrims(here.flatMap((c) => c.doors))); }
    const note = gridPrims(o, x, project, mm, { columnCls: 'columnAbove', around: P.regionPts(D.plot), style: extra.style || 'full' });
    if (note) notes.push(note);
  }
  const plotEdge = D.plot.flatMap((s) => [s.outer, ...(s.holes || [])]);
  // aisle widths, measured across each aisle
  for (const s of L.aisleRuns?.length ? L.aisleRuns : L.aisles) {
    const k = P.mrr(s.outer), long = Math.max(k.w, k.d), wide = Math.min(k.w, k.d);
    if (long < 7 || wide < 2.4 || P.shapeArea(s) < 0.8 * k.w * k.d) continue;
    const a = k.w >= k.d ? k.angle : k.angle + Math.PI / 2, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]];
    let spot = null;
    for (const t of [0.3, -0.3, 0.38, -0.38, 0.2, -0.2, 0]) {
      const m = [k.c[0] + d[0] * long * t, k.c[1] + d[1] * long * t], strip = P.orientedRect(m, mm(6), wide * 0.9, a);
      if (P.regionArea(P.intersect([strip], [...L.ramp, ...(L.cores || []), ...L.bays])) < 0.3) { spot = m; break; }
    }
    if (spot) addDimension(o, [spot[0] - n[0] * wide / 2, spot[1] - n[1] * wide / 2], [spot[0] + n[0] * wide / 2, spot[1] + n[1] * wide / 2], 0, { tickSize: mm(1.3), textOffset: mm(1.9), size: 2.5, kind: 'aisle', label: `${wide.toFixed(2)}` });
  }
  if (L.bays.length) {
    const k = P.mrr(L.bays[0].outer), bw = Math.min(k.w, k.d), bl = Math.max(k.w, k.d);
    notes.push(`Bays ${bw.toFixed(2)} × ${bl.toFixed(2)} m, numbered 1 to ${L.bays.length}${below ? ' on each level' : ''}. Aisle widths in metres.${ground.length && below ? ' Dashed squares: columns of the building above, to be coordinated with the bays.' : ''}`);
  }
  if (L.allocation?.accessibleTarget || L.allocation?.evTarget) notes.push('Concept bay provisions only; pedestrian routes and charger equipment not verified.');
  for (const route of L.pedestrianRoutes || []) {
    route.region.forEach((shape) => o.push({ t: 'path', shape, cls: 'bay', fill: route.passed ? '#cde9d1' : '#f6d0bc' }));
    o.push({ t: 'text', p: route.points.at(-1), s: (route.name || '') + ' PEDESTRIAN: ' + (route.passed ? 'PLAN CLEAR' : 'REVIEW'), size: 2.5, rot: 0 });
  }
  for (const entry of L.entries || (L.entry ? [L.entry] : [])) if (entry.points.length) o.push({ t: 'poly', pts: entry.points, closed: false, cls: 'cutline' }, { t: 'text', p: entry.points[0], s: (entry.name ? entry.name + ' · ' : '') + (entry.valid ? 'ENTRY' : 'ENTRY: REVIEW'), size: 2.5, rot: 0 });
  if (L.rampConnection) { o.push({ t: 'poly', pts: L.rampConnection.points, closed: false, cls: 'cutline' }, { t: 'text', p: L.rampConnection.points.at(-1), s: 'RAMP LINK', size: 2.5, rot: 0 }); }
  // the ramp starts at the plot edge and goes down into the parking
  if (L.ramp.length) {
    const s = [...L.ramp].sort((p, q) => P.shapeArea(q) - P.shapeArea(p))[0], k = P.mrr(s.outer), l = Math.max(k.w, k.d), w = Math.min(k.w, k.d), a = k.w >= k.d ? k.angle : k.angle + Math.PI / 2;
    let d = [Math.cos(a), Math.sin(a)];
    const end = (q) => Math.min(...plotEdge.map((r) => P.ringDist([k.c[0] + q[0] * l / 2, k.c[1] + q[1] * l / 2], r)));
    if (end(d) < end([-d[0], -d[1]])) d = [-d[0], -d[1]];
    const n = [-d[1], d[0]], p = (t, q) => [k.c[0] + d[0] * t + n[0] * q, k.c[1] + d[1] * t + n[1] * q];
    o.push(linePrim([p(-l * 0.4, 0), p(l * 0.4, 0)], 'stairPath'), arrowHead(p(l * 0.4, 0), d, mm(3), 'stairArrow'));
    for (let t = -l / 2 + mm(5); t < l / 2 - mm(3); t += mm(9)) o.push(linePrim([p(t, -w * 0.32), p(t + mm(2), 0), p(t, w * 0.32)], 'stair'));
    const drop = L.rampInfo?.drop ?? project.parking?.basement_h, slope = L.rampInfo ? `1:${N(L.rampInfo.ratio)}` : drop > 0 ? `1:${N(l / drop, 1)} average` : '';
    const rot = Math.atan2(d[1], d[0]);
    o.push({ t: 'text', p: p(-l * 0.12, w * 0.22), s: `RAMP DOWN${slope ? ` ${slope}` : ''}`, size: 2.5, bold: true, rot, dimKind: 'ramp' });
    addDimension(o, p(-l / 2 + mm(3), -w / 2), p(-l / 2 + mm(3), w / 2), 0, { tickSize: mm(1.3), textOffset: mm(1.9), size: 2.5, kind: 'ramp', label: w.toFixed(2) });
  }
  extra.notes = notes;
  return o;
}

/** Storey levels: one entry per floor height band, with the volumes present. */
/** Floors with other windows, doors or balconies get a plan of their own, also where the homes are the same. */
const facadeSig = (x, k) => (hasFacadeSystem(x.m) ? ['windows', 'doors', 'balconies', 'rails'].flatMap((q) => facadeOf(x)[q].filter((b) => b.floor === k).map((b) => `${b.x.toFixed(2)},${b.y.toFixed(2)},${b.w.toFixed(2)}`)).join(';') : '');
export function levels(D) {
  const cuts = new Set([0]);
  for (const x of D.masses) for (let k = 0; k <= x.m.floors; k++) cuts.add(Math.round((floorBase(x.m, k)) * 100) / 100);
  const hs = [...cuts].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < hs.length - 1; i++) {
    const mid = (hs[i] + hs[i + 1]) / 2;
    const present = D.masses.filter((x) => mid > x.m.base && mid < x.m.base + bodyHeight(x.m));
    if (!present.length) continue;
    out.push({ h: hs[i], top: hs[i + 1], present, sig: present.map((x) => { const k = floorIndex(x.m, mid); return `${x.m.id}:${x.stairs?.length ? k : ''}:${floorUse(x.m, k)}:${storeyHeight(x.m, k)}:${(x.floorData?.[k]?.layout.units || []).map((u) => u.area.toFixed(1) + (u.roomPlan ? planText(u.roomPlan) : '') + (x.m.planEdits ? u.type : '')).join(',')}:${x.m.homePlan ? k + JSON.stringify(x.m.homePlan) : ''}${(x.floorData?.[k]?.layout.planUnits || []).map((u) => `${u.label}${u.area.toFixed(1)}`).join()}:${x.floorData?.[k]?.layout.access?.automatic && k === 0 ? 'entry' : ''}:${JSON.stringify((x.m.doorPlan?.doors || []).filter((d) => d.floor === k).map(({ floor, ...d }) => d))}${facadeSig(x, k)}`; }).join(',') });
  }
  const groups = [];
  for (const l of out) {
    const g = groups[groups.length - 1];
    if (g && g.sig === l.sig) { g.to = groups.length && out.indexOf(l); g.levels.push(l); }
    else groups.push({ sig: l.sig, levels: [l], present: l.present });
  }
  return { list: out, groups };
}

function unitCode(massIdx, floorIdx, uIdx) {
  return `B${massIdx + 1}-L${String(floorIdx).padStart(2, '0')}-U${String(uIdx + 1).padStart(3, '0')}`;
}

const SHORT_TYPE = { studio: 'Stu', b1: '1B', b2: '2B', b3: '3B', b4: '4B', key: 'Key' };

function floorPlan(project, D, group, opts = {}, scale = 200, extra = {}) {
  const tierColors = opts?.unitTierColors || null, mm = paperMM(scale), detail = scale <= 250;
  const o = [], notes = [];
  // Mark plot & setback as contextOnly so floor-plan framing/scale fits the buildings on this level
  o.push(...ringPrims(D.plot, 'plot', { contextOnly: true }), ...ringPrims(D.buildable, 'setback', { contextOnly: true }));
  for (const x of D.masses) if (!group.present.includes(x) && x.m.base < group.levels[0].h) for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'below', contextOnly: true });
  let unitSeq = 0;
  const outlines = group.present.map((x) => x.m.shapes);
  for (const x of group.present) {
    const massIdx = D.masses.indexOf(x);
    const k = floorIndex(x.m, group.levels[0].h), L = floorLayout(x, k), use = floorUse(x.m, k), kit = floorKit(x, k, project);
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', '#ffffff'));
    L.corridor.forEach((s) => o.push(shapeFill(s, 'corr')));
    (L.lobby || []).forEach((s) => o.push(shapeFill(s, 'lobby', '#eff6ff'), { t: 'text', p: P.centroid(s.outer), s: `LOBBY ${N(P.shapeArea(s), 1)} m²`, size: 2.5, bold: true }));
    kit.homes.forEach(({ u, rooms, items }, uIdx) => {
      if (!u.shape?.length) return;
      unitSeq += 1;
      const tierCol = tierColors ? tierColors.get(`${x.m.id}|${k}|${u.id}`) : null;
      for (const s of u.shape) o.push(shapeFill(s, 'unit', tierCol ? tierCol + 'aa' : (UCOL[u.type] || '#dddddd') + '3d'));
      for (const s of u.balcony || []) o.push(shapeFill(s, 'balcony', '#eef3e8'));
      for (const rm of rooms) for (const s of rm.shape || []) o.push({ ...shapeFill(s, 'room', rm.kind === 'bath' ? '#e6eef2' : rm.kind === 'void' ? '#e3e3e3' : 'none') });
      if (detail) o.push(...itemPrims(items));
      const ub = P.bbox(P.regionPts(u.shape)), c = P.regionCentroid(u.shape);
      const uId = unitCode(massIdx, k, uIdx);
      const niaVal = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
      // a home of a fixed size is known by its size: module name and its two sides
      const sizeText = u.module ? `${u.module} ${N(u.length, 1)}×${N(u.width, 1)}` : null;
      const tFull = sizeText || (u.house ? `${u.label || unitLabel(u.type)} house` : u.label) || unitLabel(u.type);
      const tShort = u.type === 'office' ? `${u.label}, ${u.people} people` : u.house ? tFull : SHORT_TYPE[u.type] || tFull;
      // 2-line home tag (code, then type and area), placed clear of furniture and walls at print time
      const net = P.offset(u.shape, -0.15);
      o.push({
        t: 'text', p: c, s: uId, size: 2.5, bold: true, tagKind: 'unit', inside: net, rooms: rooms.map((r) => r.shape),
        unitSeq, unitId: uId, unitTypeLabel: tFull, unitShortType: tShort, unitNia: niaVal, unitBox: ub, unitSizeText: sizeText,
      });
      o.push({
        t: 'text', p: c, s: `${tShort} · ${N(niaVal, 1)} m²${u.areas ? ' int.' : ''}`, size: 2.5, dy: 3.0, tagKind: 'unit-area',
        unitSeq, unitId: uId,
      });
      for (const rm of rooms) {
        const ra = Number.isFinite(rm.area) ? rm.area : P.regionArea(rm.shape || []);
        if (ra >= 2.5 && rm.shape?.length) o.push({ t: 'text', p: P.regionCentroid(rm.shape), s: `${rm.label || rm.kind} ${N(ra, 1)} m²`, short: rm.label || rm.kind, area: `${N(ra, 1)} m²`, size: 2.5, color: '#475569', tagKind: 'room', inside: P.offset(rm.shape, -0.08) });
      }
    });
    // cores: the reserved outline, what stands in it, and its walls
    L.cores.forEach((s) => o.push(shapeFill(s, 'core', '#ffffff')));
    o.push(...corePrims(kit.cores, { small: scale > 200, treads: scale <= 500, up: detail ? 'UP' : '' }));
    if (kit.need && kit.placed && (kit.placed.stairs < kit.need.stairs || kit.placed.lifts < kit.need.lifts)) notes.push(`Core shown with ${kit.placed.stairs} of ${kit.need.stairs} stairs and ${kit.placed.lifts} of ${kit.need.lifts} lifts: the rest do not fit the reserved core at the drawn sizes.`);
    if (!kit.cores.some((c) => c.stairs.length || c.lifts.length)) L.cores.forEach((s) => o.push({ t: 'text', p: P.centroid(s.outer), s: 'CORE', size: 2.5, bold: true, secondaryLabel: true }));
    for (const b of kit.balconies || []) o.push(shapeFill({ outer: b.ring, holes: [] }, 'balcony', '#eef3e8'), linePrim(b.recessed ? [b.a, b.b] : [[b.a[0] + b.n[0] * b.t0, b.a[1] + b.n[1] * b.t0], [b.a[0] + b.n[0] * b.t1, b.a[1] + b.n[1] * b.t1], [b.b[0] + b.n[0] * b.t1, b.b[1] + b.n[1] * b.t1], [b.b[0] + b.n[0] * b.t0, b.b[1] + b.n[1] * b.t0]], 'elevRail'));
    if (kit.balconies?.some((b) => b.recessed) && !notes.includes(NICHE_NOTE)) notes.push(NICHE_NOTE);
    o.push(...windowPrims(kit.windows, kit.tExt), ...wallPrims(kit.walls));
    // ways in on the ground floor, by name and with their door at every scale
    if (!detail) o.push(...doorPrims(kit.doors.filter((d) => d.way)));
    if (L.entrance?.shape?.length) { const p = innerPoint(L.entrance.shape); o.push({ t: 'text', p, s: L.entrance.label, size: 2.5, bold: true, dy: -1.7, dimKind: 'use' }, { t: 'text', p, s: `${N(L.entrance.area, 1)} m²`, size: 2.5, dy: 1.7, dimKind: 'use' }); }
    for (const w of L.exits || []) if (w.shape?.length) o.push({ t: 'text', p: innerPoint(w.shape), s: 'Exit', size: 2.5, dimKind: 'use', optional: true });
    if (detail) o.push(...doorPrims([...kit.doors, ...kit.cores.flatMap((c) => c.doors)]));
    for (const b of buildingParts(x.m).doors.filter((b) => b.floor === k)) o.push({ t: 'text', p: [b.x, b.y], s: `Door ${N(b.w, 1)} m`, size: 2.5, dy: -2.6, optional: true });
    if (L.access?.entryPoint) o.push({ t: 'text', p: L.access.entryPoint, s: 'ENTRY', size: 2.5, bold: true });
    for (const stair of (x.stairs || []).filter((s) => s.floor === k && s.valid)) {
      for (const shape of stair.region) o.push(shapeFill(shape, 'corr', '#ffffff'));
      for (const pts of stair.treads) o.push({ t: 'poly', pts, closed: false, cls: 'stair' });
      const way = stair.path.map((v) => v.p);
      o.push(linePrim(way, 'stairPath'), arrowHead(way.at(-1), dirOf(way.at(-2), way.at(-1)), 0.45, 'stairArrow'), { t: 'text', p: way[0], s: `UP ${stair.roof ? 'ROOF' : 'L' + stair.toFloor} · ${stair.risers}R × ${N(stair.riser, 3)} / ${N(stair.going, 2)} · CONCEPT`, size: 2.5, dy: -2.6, dimKind: 'stair' });
    }
    const others = group.present.filter((y) => y !== x).flatMap((y) => y.m.shapes);
    const note = gridPrims(o, x, use === 'parking' ? null : project, mm, { others, clip: x.m.shapes, columns: use !== 'parking' && !L.housePlan, around: (kit.balconies || []).flatMap((b) => (b.recessed ? [] : b.ring)).concat(P.regionPts(x.m.shapes)) });      // a house stands on its walls
    if (note && use !== 'parking' && !notes.includes(note)) notes.push(note);
    // porch, shaded cars, terrace and pool of a planned house: beside the building, in no area
    for (const q of L.outside || []) o.push({ t: 'poly', pts: q.shape.outer, closed: true, cls: 'overhead' }, { t: 'text', p: P.centroid(q.shape.outer), s: q.label, size: 2.5, dimKind: 'use', optional: true });
    if (L.housePlan && !L.housePlan.ok) notes.push(`${x.m.name || 'House'}: ${houseWhy(L.housePlan)}`);
    if (L.office && use === 'office') notes.push(L.office.why ? `${x.m.name || 'Building'}: ${officeWhy(L.office.why)}` : `Desks, meeting rooms and pantry are an indication: ${N(L.office.people)} people at ${N(x.m.officePlan?.m2 || 10, 1)} m² of net area each, an assumption to change.`);
    if (!L.units.length && !L.planUnits && use !== 'parking') {
      // the name of an open floor sits in its largest clear part, off the core and the corridor
      const clear = P.difference(x.m.shapes, [...L.cores, ...L.corridor]), p = innerPoint(clear.length ? clear : x.m.shapes);
      o.push({ t: 'text', p, s: USES[use]?.label || use, size: 3, bold: true, dy: -2, dimKind: 'use' }, { t: 'text', p, s: `Net area ${N(L.nia)} m²`, size: 2.5, dy: 2, dimKind: 'use' });
    }
    for (const u of L.leftover || []) { const p = innerPoint(u.shape); o.push({ t: 'text', p, s: 'No home fits here', size: 2.5, dy: -1.6, dimKind: 'use' }, { t: 'text', p, s: `${N(u.area)} m²`, size: 2.5, dy: 1.6, dimKind: 'use' }); }
    for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline', sw: 0.25 }, ...(s.holes || []).map((h) => ({ t: 'poly', pts: h, closed: true, cls: 'outline', sw: 0.25 })));
  }
  if (group.levels[0].h < 0.1 && D.parking?.basements > 0) {
    const R = P.intersect(D.parking.layout?.ramp || [], group.present.filter((x) => x.m.base < 0.1).flatMap((x) => x.m.shapes));
    for (const s of R) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'overhead' });
    if (P.regionArea(R) > 4) { o.push({ t: 'text', p: innerPoint(R), s: 'Car ramp below', size: 2.2, dimKind: 'use', optional: true }); notes.push('Dashed: the car ramp passes under this floor. Where it is less than about 2.5 m down, the floor needs an opening there; its area is not taken off.'); }
  }
  if (detail) notes.push('Wall thickness, furniture, and any door, window, stair or lift the design does not hold itself are drawn at concept sizes.');
  extra.notes = notes;
  return o;
}
/** Furniture as light line work; clearance zones only where asked for (unit plans). */
function itemPrims(items, { zones = false, map = (r) => r } = {}) {
  const o = [];
  for (const it of items) {
    if (zones && it.zone) o.push({ t: 'poly', pts: map(it.zone), closed: true, cls: 'furnClr' });
    o.push({ t: 'poly', pts: map(it.ring), closed: true, cls: 'furn' });
    for (const l of it.lines) o.push({ t: 'poly', pts: map(l.pts), closed: l.closed, cls: 'furn' });
  }
  return o;
}

const NICHE_NOTE = 'Recessed balconies are drawn inside the outline; the areas of the homes still include them.';
const hasOwnFacade = (m) => !!m.details || hasFacadeSystem(m) || !!(m.facadeStudy && Object.keys(m.facadeStudy).length);
const flatRoof = (m) => !roofFrame(m) && !hasRoofShape(m);
/** Parts of a building's roof that no other building stands on: only there is a parapet drawn. */
function openRoof(D, x) {
  const on = D.masses.filter((y) => y !== x && Math.abs(y.m.base - (x.m.base + bodyHeight(x.m))) < 0.6).flatMap((y) => y.m.shapes);
  const R = on.length ? P.difference(x.m.shapes, on) : x.m.shapes;
  return P.regionArea(R) > 0.04 * P.regionArea(x.m.shapes) ? R : [];
}

/** Elevation / section projection: viewer looks along v; a = right-hand axis. */
function projectView(project, D, v, opts = {}) {
  const a = [v[1], -v[0]];
  const pr = (p) => p[0] * a[0] + p[1] * a[1];
  const dp = (p) => p[0] * v[0] + p[1] * v[1];
  const faces = [];
  const addFaces = (shapes, base, top, kind, x) => {
    for (const s of shapes) for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
      let p = r[i], q = r[(i + 1) % r.length];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.05) continue;
      const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
      if (nx * v[0] + ny * v[1] >= -1e-6) continue;
      if (opts.minDepth != null) {                     // only the part of the wall beyond the cut
        const a0 = dp(p) - opts.minDepth, a1 = dp(q) - opts.minDepth;
        if (a0 <= 0 && a1 <= 0) continue;
        const at = (t) => [r[i][0] + (r[(i + 1) % r.length][0] - r[i][0]) * t, r[i][1] + (r[(i + 1) % r.length][1] - r[i][1]) * t];
        if (a0 < 0) p = at(a0 / (a0 - a1)); else if (a1 < 0) q = at(a0 / (a0 - a1));
      }
      const d = (dp(p) + dp(q)) / 2;
      const s0 = pr(p), s1 = pr(q);
      if (Math.abs(s1 - s0) < 0.02) continue;
      faces.push({ s0: Math.min(s0, s1), s1: Math.max(s0, s1), base, top, d, kind, x, m: x?.m, p, q, n: [nx, ny], parts: [] });
    }
  };
  const T = project.site.terrain, pl = D.platform || 0;
  const ctxRange = (b) => { const base = baseOf(T, pl, b.outer); const top = (T ? Math.max(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl)) : 0) + (b.h || 10); return [base, top]; };
  for (const b of project.site.context?.buildings || []) addFaces([{ outer: P.ccw(b.outer), holes: [] }], ...ctxRange(b), 'ctx');
  for (const x of D.masses) addFaces(x.m.shapes.map(P.norm), x.m.base, x.m.base + bodyHeight(x.m), 'mass', x);
  faces.sort((p, q) => q.d - p.d);
  const o = [], loose = [], quadOf = (p, q, z0, z1, cls) => ({ t: 'poly', pts: [[pr(p), z0], [pr(q), z0], [pr(q), z1], [pr(p), z1]], closed: true, cls });
  // windows, doors and balconies are drawn with the wall they belong to, so a nearer building covers them
  const attach = (x, mid, n, prim) => {
    if (n[0] * v[0] + n[1] * v[1] >= -0.05 || (opts.minDepth != null && dp(mid) < opts.minDepth)) return;
    let best = null, bd = 2.6;
    for (const f of faces) if (f.x === x && f.n[0] * n[0] + f.n[1] * n[1] > 0.9) { const d = P.segDist(mid, f.p, f.q); if (d < bd) { bd = d; best = f; } }
    if (best) best.parts.push(prim); else if (opts.minDepth == null) loose.push(prim);
  };
  for (const x of D.masses) {
    if (hasOwnFacade(x.m)) {
      const parts = facadeOf(x, project);
      for (const [key, cls] of [['balconies', 'elevLine'], ['doors', 'elevDoor'], ['windows', 'win'], ['frames', 'elevThin'], ['rails', 'elevRail'], ['cornices', 'elevThin'], ['fins', 'elevLine'], ['screens', 'elevThin']]) for (const b of parts[key] || []) {
        const normal = [Math.sin(b.angle), -Math.cos(b.angle)], axis = [Math.cos(b.angle), Math.sin(b.angle)];
        if (b.arch) { const rise = Math.min(b.w / 2, b.h * 0.45), pts = [[-0.5, -b.h / 2], [0.5, -b.h / 2], ...Array.from({ length: 9 }, (_, i) => { const t = (Math.PI * i) / 8; return [Math.cos(t) / 2, b.h / 2 - rise + rise * Math.sin(t)]; })].map(([u, z]) => [pr([b.x + axis[0] * b.w * u, b.y + axis[1] * b.w * u]), b.z + z]); attach(x, [b.x, b.y], normal, { t: 'poly', pts, closed: true, cls }); continue; }
        attach(x, [b.x, b.y], normal, quadOf([b.x - axis[0] * b.w / 2, b.y - axis[1] * b.w / 2], [b.x + axis[0] * b.w / 2, b.y + axis[1] * b.w / 2], b.z - b.h / 2, b.z + b.h / 2, cls));
      }
      // laths of a screen and blades of a louvre
      for (const b of parts.screens || []) { const normal = [Math.sin(b.angle), -Math.cos(b.angle)], axis = [Math.cos(b.angle), Math.sin(b.angle)], p = (u, v) => [pr([b.x + axis[0] * b.w * u, b.y + axis[1] * b.w * u]), b.z + b.h * v], line = (l) => attach(x, [b.x, b.y], normal, linePrim(l, 'elevThin'));
        if (b.kind === 'louvres') for (let i = 1; i < 6; i++) line([p(-0.5, i / 6 - 0.5), p(0.5, i / 6 - 0.5)]); else for (const s of [-1, 1]) for (const c of [-0.5, 0, 0.5]) line([p(Math.max(-0.5, c - 0.5) * s, Math.max(-0.5, -c - 0.5)), p(Math.min(0.5, c + 0.5) * s, Math.min(0.5, 0.5 - c))]); }
    } else for (let k = 0; k < x.m.floors; k++) {
      if (floorUse(x.m, k) === 'parking') continue;
      const y = floorBase(x.m, k);
      for (const w of floorKit(x, k, project).windows) attach(x, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], w.n, quadOf(w.a, w.b, y + w.sill, y + w.head, 'win'));
    }
  }
  const near = faces.length ? Math.min(...faces.filter((f) => f.kind === 'mass').map((f) => f.d)) : 0, par = new Map(D.masses.map((x) => [x, flatRoof(x.m) && openRoof(D, x).length ? DRAWN.parapet : 0]));
  const cloud = [];
  for (const f of faces) {
    const up = f.kind === 'mass' ? par.get(f.x) : 0;
    if (f.kind === 'mass') cloud.push([{ outer: [[f.s0, f.base], [f.s1, f.base], [f.s1, f.top + up], [f.s0, f.top + up]], holes: [] }]);
    // walls further back are drawn with a finer line
    o.push(boxPrim(f.s0, f.base, f.s1, f.top + up, f.kind === 'ctx' ? 'faceCtx' : 'face', f.kind === 'mass' && f.d > near + 3 ? { sw: 0.13, fill: '#f7f7f6' } : {}));
    if (f.kind !== 'mass') continue;
    for (let k = 1; k < f.m.floors; k++) { const y = floorBase(f.m, k); o.push(linePrim([[f.s0, y], [f.s1, y]], 'floor')); }
    if (up) o.push(linePrim([[f.s0, f.top], [f.s1, f.top]], 'floor'));
    o.push(...f.parts);
  }
  o.push(...loose);
  for (const x of D.masses) if (hasOwnFacade(x.m) || hasRoofShape(x.m)) {
    const parts = facadeOf(x, project) || buildingParts(x.m, project);
    for (const face of parts.roof) { if (opts.minDepth != null && Math.min(...face.map(dp)) < opts.minDepth) continue; o.push({ t: 'poly', pts: face.map((p) => [pr(p), p[2]]), closed: true, cls: 'face' }); cloud.push([{ outer: P.ccw(face.map((p) => [pr(p), p[2]])), holes: [] }]); }
    for (const light of parts.roofLights) for (const [faces2, cls] of [[light.walls, 'face'], [light.cap, 'face'], [[light.glass], 'win'], [light.frames, 'elevLine']]) for (const face of faces2) if (opts.minDepth == null || Math.min(...face.map(dp)) >= opts.minDepth) o.push({ t: 'poly', pts: face.map((p) => [pr(p), p[2]]), closed: true, cls });
  }
  return { o, pr, dp, a, ctxRange, cloud, parapet: [...par.values()].some((h) => h > 0) };
}

/** Ground: a heavy line, and earth below it outside the basement. gaps = where the ground line is broken by the building. */
function groundPrims(o, x0, x1, gaps, mm, deep = null) {
  let at = x0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > at) o.push(linePrim([[at, 0], [a, 0]], 'ground')); at = Math.max(at, b); }
  if (at < x1) o.push(linePrim([[at, 0], [x1, 0]], 'ground'));
  const step = mm(2.4), h = mm(2.2);
  for (let x = x0 + step; x < x1; x += step) { const covered = deep && deep.some(([a, b]) => x > a && x - h * 0.8 < b); if (!covered) o.push(linePrim([[x, 0], [x - h * 0.8, -h]], 'earth')); }
}

function elevation(project, D, v, scale = 500, extra = {}) {
  const mm = paperMM(scale), { o, pr, cloud, parapet } = projectView(project, D, v);
  const xs = D.plot[0].outer.map(pr), ms = D.masses.flatMap((x) => P.regionPts(x.m.shapes)).map(pr);
  const x0 = Math.min(...xs, ...ms) - mm(2.5), x1 = Math.max(...xs, ...ms) + mm(2.5);
  // the outline of the whole building in the heaviest line
  if (cloud.length) o.push(...ringPrims(P.unionAll(cloud), 'elevOut'));
  groundPrims(o, x0, x1, [], mm);
  boundaryMarks(o, xs, mm);
  if (ms.length) dimMM(o, [Math.min(...ms), 0], [Math.max(...ms), 0], 9, mm, { normal: [0, -1], kind: 'elevation-width' });
  levelMarks(o, D, x1 + mm(1), ms.length ? Math.min(...ms) : x0, mm);
  extra.notes = [ ...(parapet ? [`Parapet ${DRAWN.parapet.toFixed(1)} m is a drawing assumption, not counted in the height.`] : []), ...(D.masses.some((x) => !hasOwnFacade(x.m)) ? ['Windows are indicative: one opening per room or bay at the glazing ratio of the brief.'] : [])];
  return o;
}
function boundaryMarks(o, xs, mm) {
  for (const [x, anchor] of [[Math.min(...xs), 'start'], [Math.max(...xs), 'end']]) o.push(linePrim([[x, -mm(5)], [x, mm(9)]], 'plotLine'), { t: 'text', p: [x + (anchor === 'start' ? mm(1) : -mm(1)), mm(8)], s: 'Plot line', size: 2, anchor, color: '#b3261e', optional: true });
}

function levelMarks(o, D, xRight, xLeft = null, mm = paperMM(500), basements = []) {
  // Collect all unique storey floor & roof datums (metres), each with the level name used on the floor plan sheets
  const names = new Map([[0, 'Ground']]), lv = levels(D).list, key = (h) => Math.round(h * 1000) / 1000;
  const datumSet = new Set([0]);
  for (const x of D.masses) {
    for (let k = 0; k <= x.m.floors; k++) datumSet.add(key(floorBase(x.m, k)));
    datumSet.add(key(x.top));
  }
  lv.forEach((l, i) => names.set(key(l.h), `Level ${i}`));
  const datums = [...datumSet].sort((a, b) => a - b), topH = datums[datums.length - 1] || 0;
  names.set(topH, 'Roof'); names.set(0, 'Level 0');
  const mark = (h, s) => {
    const x = xRight, r = mm(1.5);
    o.push(linePrim([[x - mm(1), h], [x + mm(3.6), h]], 'dim'), { t: 'poly', pts: [[x + mm(1.6), h], [x + mm(1.6) - r * 0.7, h + r], [x + mm(1.6) + r * 0.7, h + r]], closed: true, cls: 'levelMark' });
    o.push({ t: 'text', p: [x + mm(4.4), h], s, size: 2.5, anchor: 'start', cls: 'dim', dimValue: h, dimKind: 'datum' });
  };
  mark(0, `${names.get(0)}  ±0.00${D.earth ? ` (+${N(D.platform, 2)} m ASL)` : ''}`);
  // Show every level when they fit on paper, otherwise a regular selection, always the first floor and the roof
  let last = 0;
  datums.forEach((h, idx) => {
    if (h <= 0.001) return;
    if (idx !== datums.length - 1 && (h - last < mm(3.6) || topH - h < mm(3.6))) return;
    last = h;
    mark(h, `${names.get(h) ? `${names.get(h)}  ` : ''}+${h.toFixed(2)}`);
  });
  for (const b of basements) mark(b.h, `${b.name}  −${Math.abs(b.h).toFixed(2)}`);
  // Storey-to-storey vertical dimensions + overall building height on A-DIMS (left side)
  if (xLeft != null && datums.length >= 2) {
    dimMM(o, [xLeft, 0], [xLeft, topH], 9, mm, { normal: [-1, 0], kind: 'overall-height' });
    // Individual storey heights (left out at print time where the paper spacing is too small to read)
    const seen = new Set();
    for (let i = 0; i < datums.length - 1; i++) {
      const span = datums[i + 1] - datums[i], id = span.toFixed(3);
      if (span < 0.5 || (datums.length > 12 && seen.has(id))) continue;
      seen.add(id);
      dimMM(o, [xLeft, datums[i]], [xLeft, datums[i + 1]], 4, mm, { normal: [-1, 0], kind: 'storey-height', storeySpanM: span });
    }
  }
}

/** Where the two sections are cut: along the main building through a stair flight, and across it through a lift or stair. */
function sectionLines(project, D) {
  const big = [...D.masses].sort((p, q) => q.gfa - p.gfa)[0];
  const m = P.mrr(big ? P.regionPts(big.m.shapes) : D.plot[0].outer), u = [Math.cos(m.angle), Math.sin(m.angle)], v = [-u[1], u[0]];
  let a = big ? P.regionCentroid(big.m.shapes) : m.c, b = a;
  if (big) {
    const cores = floorKit(big, Math.min(big.m.floors - 1, 1), project).cores, stairs = cores.flatMap((c) => c.stairs), lifts = cores.flatMap((c) => c.lifts);
    // of the lines that pass through a stair or a lift, the one that shows most of the building; a stair cut along its
    // flights counts extra, and a line that would run inside a wall is moved off it
    const kit = floorKit(big, Math.min(big.m.floors - 1, 1), project), kits = [kit, ...D.masses.map((x) => floorKit(x, 0, project))], walls = kits.flatMap((q) => [...q.walls.core, ...q.walls.party, ...q.walls.partition, ...q.walls.external]), total = (R, p, d) => cutSpans(R, p, d).reduce((t, q) => t + q[1] - q[0], 0);
    const pick = (d, not = null) => {
      let best = null;
      const tryAt = (p, bonus) => { const score = total(big.m.shapes, p, d) + bonus - 3 * total(walls, p, d); if (!best || score > best.score) best = { p, score }; };
      for (const s of stairs) {
        const along = Math.abs(s.v[0] * d[0] + s.v[1] * d[1]) > 0.7;
        for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) tryAt([s.o[0] + s.u[0] * s.fw * (along ? t : 1) + s.v[0] * s.l * (along ? 0.5 : t), s.o[1] + s.u[1] * s.fw * (along ? t : 1) + s.v[1] * s.l * (along ? 0.5 : t)], (along ? 14 : 4) - (s === not ? 1 : 0));
      }
      for (const l of lifts) { const c = P.centroid(l.ring); for (const t of [0, 0.4, -0.4]) tryAt([c[0] + u[0] * t + v[0] * t, c[1] + u[1] * t + v[1] * t], 3); }
      return best?.p;
    };
    a = pick(u) || a; b = pick(v) || b;
  }
  return [[a, u, 'A'], [b, v, 'B']];
}

/** Section through point c along direction u (plan); the viewer looks along v. */
function section(project, D, c, u, scale = 500, extra = {}) {
  const mm = paperMM(scale), v = [-u[1], u[0]], a = [v[1], -v[0]], dc = c[0] * v[0] + c[1] * v[1];
  const { o, pr, ctxRange } = projectView(project, D, v, { minDepth: dc });
  const spans = (R) => cutSpans(R, c, a), at = (sx) => [c[0] + a[0] * (sx - pr(c)), c[1] + a[1] * (sx - pr(c))];
  const xs = D.plot[0].outer.map(pr), ms = D.masses.flatMap((x) => P.regionPts(x.m.shapes)).map(pr);
  const x0 = Math.min(...xs, ...ms) - mm(2.5), x1 = Math.max(...xs, ...ms) + mm(2.5);
  const rect = (s, z0, z1, cls = 'cut') => { if (s[1] - s[0] > 0.004 && z1 - z0 > 0.004) o.push(boxPrim(s[0], z0, s[1], z1, cls)); };
  const less = (list, holes) => holes.reduce((r, [h0, h1]) => r.flatMap(([p, q]) => (h1 <= p || h0 >= q ? [[p, q]] : [[p, Math.min(q, h0)], [Math.max(p, h1), q]].filter(([m, n]) => n - m > 0.01))), list);
  const bl = isFinite(D.parking.basements) ? D.parking.basements : 0, bh = project.parking.basement_h, bRegion = bl > 0 ? (D.parking.layout.region?.length ? D.parking.layout.region : P.offset(D.plot, -0.6)) : [];
  const slabOf = (x) => (x.m.details ? detailsOf(x.m).slab : DRAWN.slab);

  /** Walls, openings and shafts cut on one storey between floor level z0 and the underside z1 of the slab above. */
  const storey = (kit, z0, z1, onlyCore = false) => {
    const W = onlyCore ? [['core', 'cut']] : [['external', 'cut'], ['party', 'cut'], ['core', 'cut'], ['partition', 'cutThin']];
    if (!onlyCore) {
      for (const w of kit.windows) {
        const q = [w.a, w.b, [w.b[0] - w.n[0] * kit.tExt, w.b[1] - w.n[1] * kit.tExt], [w.a[0] - w.n[0] * kit.tExt, w.a[1] - w.n[1] * kit.tExt]];
        for (const s of spans([{ outer: P.ccw(q), holes: [] }])) { rect(s, z0, z0 + w.sill); rect(s, Math.min(z1, z0 + w.head), z1); const m = (s[0] + s[1]) / 2; o.push(boxPrim(m - 0.04, z0 + w.sill, m + 0.04, Math.min(z1, z0 + w.head), 'win')); }
      }
      for (const d of [...kit.doors, ...kit.cores.flatMap((k) => k.doors)]) if (!d.open) { const t = d.kind === 'room' ? 0.05 : 0.1, q = [[d.a, t], [d.b, t], [d.b, -t], [d.a, -t]].map(([p, k]) => [p[0] + d.n[0] * k, p[1] + d.n[1] * k]); for (const s of spans([{ outer: P.ccw(q), holes: [] }])) { rect(s, z0 + DRAWN.doorHead, z1, 'cutThin'); o.push(boxPrim(s[0], z0, s[1], z0 + DRAWN.doorHead, 'sectLine')); } }
    }
    if (!onlyCore) for (const b of kit.balconies || []) if (!b.recessed) for (const s of spans([{ outer: b.ring, holes: [] }])) { rect(s, z0 - 0.2, z0); o.push(boxPrim(s[0], z0, s[1], z0 + 1.2, 'sectLine')); }
    for (const [k, cls] of W) for (const s of spans(kit.walls[k])) rect(s, z0, z1, s[1] - s[0] > 2.2 ? 'sectSeen' : cls);        // a line along a wall shows its face, not a solid block
    for (const k of kit.cores) for (const l of k.lifts) for (const s of spans([{ outer: P.ccw(l.ring), holes: [] }])) o.push(linePrim([[s[0], z0], [s[1], z1]], 'sectLine'), linePrim([[s[0], z1], [s[1], z0]], 'sectLine'));
  };
  /** One storey of stair: two flights and the half landing, cut or seen depending on how the section runs. */
  const flights = (s, z0, rise) => {
    const S = stairIn(s.o, s.u, s.v, s.w, s.l, rise), hit = spans([{ outer: P.ccw(S.ring), holes: [] }]);
    if (!hit.length) return;
    const par = S.v[0] * a[0] + S.v[1] * a[1], half = z0 + rise / 2, p = (t) => pr([S.o[0] + S.v[0] * t, S.o[1] + S.v[1] * t]);
    if (Math.abs(par) < 0.7) {                      // across the stair: the half landing cut, the steps of both flights beyond
      const [s0, s1] = hit[0], mid = Math.abs((c[0] - S.o[0]) * S.v[0] + (c[1] - S.o[1]) * S.v[1]);
      for (let i = 1; i < S.risers; i++) o.push(linePrim([[i < S.half ? s0 : (s0 + s1) / 2, z0 + i * S.riser], [i < S.half ? (s0 + s1) / 2 : s1, z0 + i * S.riser]], 'sectLine'));
      if (mid > S.land + S.run) rect([s0, s1], half - 0.15, half);
      return;
    }
    const k = 1 / par, lineU = ((c[0] - S.o[0]) * S.u[0] + (c[1] - S.o[1]) * S.u[1]), first = lineU < S.w / 2;
    const zig = (from, to, z, up) => { const pts = [[p(from), z]], n = S.half; for (let i = 1; i <= n; i++) { const t = from + ((to - from) * Math.min(i, n - 1)) / (n - 1), t0 = from + ((to - from) * (i - 1)) / (n - 1); pts.push([p(t0), z + i * S.riser]); if (i < n) pts.push([p(t), z + i * S.riser]); } const e = pts.at(-1); return [...pts, [e[0], e[1] - 0.3], [pts[0][0], z - 0.02 > z0 ? z - 0.3 : z]]; };
    const one = zig(S.land, S.land + S.run, z0), two = zig(S.land + S.run, S.land, half);
    o.push({ t: 'poly', pts: first ? two : one, closed: true, cls: 'sectSeen' }, { t: 'poly', pts: first ? one : two, closed: true, cls: 'cut' });
    const e0 = p(S.land + S.run), e1 = p(S.l); rect([Math.min(e0, e1), Math.max(e0, e1)], half - 0.2, half);
    return k;
  };
  /** The floor opening of a stair (all but the door landing), or the whole stair when cut across. */
  const voids = (kit) => kit.cores.flatMap((k) => [...k.stairs.flatMap((s) => { const q = (t0, t1) => [[0, t0], [s.w, t0], [s.w, t1], [0, t1]].map(([m, n]) => [s.o[0] + s.u[0] * m + s.v[0] * n, s.o[1] + s.u[1] * m + s.v[1] * n]); return spans([{ outer: P.ccw(q(s.land, s.l)), holes: [] }]); }), ...[...k.lifts, ...k.risers].flatMap((l) => spans([{ outer: P.ccw(l.ring), holes: [] }]))]);

  // --- neighbours that the section cuts, as plain outlines
  for (const b of project.site.context?.buildings || []) { const [b0, b1] = ctxRange(b); for (const s of spans([{ outer: P.ccw(b.outer), holes: [] }])) o.push(boxPrim(s[0], b0, s[1], b1, 'faceCtx')); }

  // --- buildings
  for (const x of D.masses) {
    const F = x.m.shapes, slab = slabOf(x), roofed = openRoof(D, x), carries = D.masses.some((y) => y !== x && Math.abs(y.m.base - (x.m.base + bodyHeight(x.m))) < 0.6 && P.regionArea(P.intersect(y.m.shapes, F)) > 1);
    const cut = spans(F);
    if (!cut.length) continue;
    const top = x.m.base + bodyHeight(x.m), frame = roofFrame(x.m), shaped = hasRoofShape(x.m) && roofShape(x.m);
    for (const s of cut) o.push(boxPrim(s[0], x.m.base, s[1], top, 'sectRoom'));
    for (let k = 0; k < x.m.floors; k++) {
      const kit = floorKit(x, k, project), z = floorBase(x.m, k), h = storeyHeight(x.m, k), last = k === x.m.floors - 1;
      const holes = k > 0 || x.m.base > 0.1 || bl > 0 ? voids(kit) : [];
      for (const s of less(cut, holes)) rect(s, z - slab, z);
      if (!last || carries) for (const c1 of kit.cores) for (const st of c1.stairs) flights(st, z, h);
      storey(kit, z, z + h - slab);
      if (scale <= 250) for (const { rooms } of kit.homes) for (const r of rooms) for (const s of spans(r.shape)) if (s[1] - s[0] > 1.2) o.push({ t: 'text', p: [(s[0] + s[1]) / 2, z + (h - slab) * 0.62], s: r.label || r.kind, size: 2.5, color: '#64748b', optional: true, maxW: (s[1] - s[0] - 0.3) * 1000 / scale });
      if (!kit.homes.length && kit.use !== 'parking') { const s = less(cut, kit.cores.flatMap((q) => spans([q.shape]))).sort((p, q) => q[1] - q[0] - p[1] + p[0])[0]; if (s) o.push({ t: 'text', p: [(s[0] + s[1]) / 2, z + (h - slab) / 2], s: USES[kit.use]?.label || kit.use, size: 2.5, color: '#64748b', optional: true, maxW: (s[1] - s[0]) * 1000 / scale }); }
    }
    // roof: slab, and a parapet round the part nothing stands on; a pitched roof follows its own planes
    for (const s of cut) {
      if (shaped && x.m.roof.eaves > 0) {
        // with eaves the cut runs on past the walls and hangs below their top
        const e = x.m.roof.eaves + 0.4, a0 = s[0] - e, n = Math.max(8, Math.min(600, Math.ceil((s[1] - s[0] + 2 * e) / 0.05)));
        const line = Array.from({ length: n + 1 }, (_, i) => { const sx = a0 + (s[1] - s[0] + 2 * e) * i / n, near = sx > s[0] - e && sx < s[1] + e, h = near ? roofSurfaceAt(x.m, at(sx)) : null; return h == null ? null : [sx, top + h]; }).filter(Boolean);
        rect(s, top - slab, top);
        if (line.length > 1) o.push({ t: 'poly', pts: [...line, ...line.slice().reverse().map(([p, q]) => [p, q > top && p > s[0] && p < s[1] ? Math.max(top, q - 0.3) : q - 0.25])], closed: true, cls: 'cut' });
      } else if (shaped) {
        // the cut line of the roof surface, with a point wherever it changes slope
        const w = s[1] - s[0], n = Math.max(8, Math.min(400, Math.ceil(w / 0.1))), line = Array.from({ length: n + 1 }, (_, i) => { const sx = s[0] + 0.001 + (w - 0.002) * i / n; return [sx, roofElevation(x.m, at(sx))]; });
        const bend = line.filter((p, i) => !i || i === n || Math.abs((line[i + 1][1] - p[1]) - (p[1] - line[i - 1][1])) > 1e-4);
        rect(s, top - slab, top);
        o.push({ t: 'poly', pts: [...bend, ...bend.slice().reverse().map(([p, q]) => [p, Math.max(top, q - 0.3)])], closed: true, cls: 'cut' });
      } else if (frame) {
        const topPts = [s[1], s[0]];
        if (detailsOf(x.m).roof === 'gable') { const local = (sx) => P.rot(at(sx), frame.c, -frame.angle)[1] - frame.c[1], y0 = local(s[0]), y1 = local(s[1]); if (y0 * y1 < 0) topPts.splice(1, 0, s[0] + (s[1] - s[0]) * (-y0) / (y1 - y0)); }
        const outer = topPts.map((sx) => [sx, roofElevation(x.m, at(sx))]);
        rect(s, top - slab, top);
        o.push({ t: 'poly', pts: [...outer, ...outer.slice().reverse().map(([p, q]) => [p, Math.max(top, q - 0.3)])], closed: true, cls: 'cut' });
      } else rect(s, top - slab, top);
    }
    if (!frame && !shaped) for (const s of spans(roofed)) for (const [p, q] of [[s[0], s[0] + 0.2], [s[1] - 0.2, s[1]]]) if (cut.some((g) => Math.abs(g[0] - p) < 0.05 || Math.abs(g[1] - q) < 0.05)) rect([p, q], top, top + DRAWN.parapet);
  }

  // --- basement
  const deep = bl ? spans(P.offset(bRegion, DRAWN.retaining)) : [], floorsBelow = [];
  if (bl) {
    const inner = spans(bRegion), ground = D.masses.filter((x) => x.m.base < 0.1), kits = ground.map((x) => floorKit(x, 0, project)), zb = -bl * bh;
    const holes = kits.flatMap(voids), built = D.masses.filter((x) => x.m.base < 0.1).flatMap((x) => spans(x.m.shapes));
    for (const s of deep) o.push(boxPrim(s[0], zb, s[1], -DRAWN.slab, 'sectRoom'));
    for (const s of less(less(deep, built), holes)) rect(s, -DRAWN.slab, 0);
    // columns of the building seen beyond the cut
    for (const x of ground) { const g = buildingGrid(x, project)?.grid; if (g) for (const q of new Set(g.columns.filter((p) => p[0] * v[0] + p[1] * v[1] > dc).map((p) => Math.round(pr(p) * 10) / 10))) if (inner.some(([p, r]) => q > p + 0.5 && q < r - 0.5)) for (let k = 0; k < bl; k++) o.push(boxPrim(q - 0.3, -(k + 1) * bh, q + 0.3, -k * bh - DRAWN.slab, 'sectSeen')); }
    for (let k = 1; k <= bl; k++) {
      const z = -k * bh;
      if (k < bl) for (const s of less(inner, holes)) rect(s, z - DRAWN.slab, z);
      for (const kit of kits) { for (const c1 of kit.cores) for (const st of c1.stairs) flights(st, z, bh); storey(kit, z, z + bh - DRAWN.slab, true); }
      floorsBelow.push({ h: z, name: `B${k}` });
      const s = less(inner, kits.flatMap((q) => q.cores.flatMap((g) => spans([g.shape])))).sort((p, q) => q[1] - q[0] - p[1] + p[0])[0];
      if (s) o.push({ t: 'text', p: [(s[0] + s[1]) / 2, z + (bh - DRAWN.slab) / 2], s: 'Parking', size: 2.5, color: '#64748b', optional: true, maxW: (s[1] - s[0]) * 1000 / scale });
    }
    for (const s of deep) { rect([s[0], s[0] + DRAWN.retaining], zb, 0); rect([s[1] - DRAWN.retaining, s[1]], zb, 0); rect(s, zb - DRAWN.raft, zb); }
  }
  groundPrims(o, x0, x1, bl ? deep : D.masses.filter((x) => x.m.base < 0.1).flatMap((x) => spans(x.m.shapes)), mm, bl ? deep : null);
  boundaryMarks(o, xs, mm);
  const T = project.site.terrain;
  if (T) {
    const pts = [];
    for (let sx = x0; sx <= x1; sx += 2) { const [px, py] = at(sx); pts.push([sx, heightAt(T, px, py) - (D.platform || 0)]); }
    o.push({ t: 'poly', pts, closed: false, cls: 'exground' });
    o.push({ t: 'text', p: [x0, pts[0][1] + 1.5], s: 'existing ground', size: 2.5, anchor: 'start', color: '#7a6b4a' });
  }
  const wide = D.masses.flatMap((x) => spans(x.m.shapes));
  if (wide.length) { const w0 = Math.min(...wide.map((s) => s[0])), w1 = Math.max(...wide.map((s) => s[1])); dimMM(o, [w0, bl ? -bl * bh - DRAWN.raft : 0], [w1, bl ? -bl * bh - DRAWN.raft : 0], bl ? 5 : 9, mm, { normal: [0, -1], kind: 'section-width' }); }
  levelMarks(o, D, x1 + mm(1), ms.length ? Math.min(...ms) : x0, mm, floorsBelow);
  extra.notes = ['Slab, wall, raft and parapet sizes are drawing assumptions; the parapet is not counted in the height.'];
  return o;
}

// ------------------------------------------------------------------ A-020 Area Schedule (exact parity with metrics.js)
export function areaScheduleData(D) {
  const lv = levels(D);
  const rows = lv.list.map((l, idx) => {
    const mid = (l.h + l.top) / 2;
    let gfa = 0, gia = 0, nia = 0, units = 0;
    const mix = Object.fromEntries(UNIT_TYPES.map((t) => [t.key, 0]));
    const uses = new Set();
    for (const x of l.present) {
      const k = floorIndex(x.m, mid);
      const fd = x.floorData?.[k];
      if (!fd) continue;
      gfa += fd.gfa || 0;
      gia += fd.gia || 0;
      nia += fd.nia || 0;
      uses.add(USES[fd.use]?.label || fd.use);
      if (fd.use === 'residential') {
        const uList = fd.layout?.units || [];
        units += uList.length;
        for (const u of uList) {
          if (u.type in mix) mix[u.type] += 1;
        }
      }
    }
    return {
      level: `Level ${idx}`,
      elevation: l.h,
      uses: [...uses].join(', '),
      gfa,
      gia,
      nia,
      efficiency: gfa > 0 ? (100 * nia) / gfa : 0,
      units,
      mix,
    };
  });
  const totals = {
    gfa: D.gfa || 0,
    gia: D.gia || 0,
    nia: D.nia || 0,
    efficiency: D.gfa ? (100 * (D.nia || 0)) / D.gfa : 0,
    units: D.units || 0,
    mix: Object.fromEntries(UNIT_TYPES.map((t) => [t.key, D.mix?.[t.key] || 0])),
  };
  return { rows, totals };
}

// ------------------------------------------------------------------ A-400 Typical Unit Plans (1:50 or 1:100)
function typicalUnitViews(D, project) {
  const picked = new Map(), houses = [];
  D.masses.forEach((x, massIdx) => {
    if (x.m.homePlan) {          // a planned house: one sheet view for each of its floors, once for houses that are alike
      const alike = JSON.stringify([x.floorData.map((f) => (f.layout.planUnits || []).map((u) => (u.rooms || []).map((r) => [r.label, r.area.toFixed(1)]))), x.m.floors]);
      if (!houses.some((h) => h.alike === alike) && houses.length < 6) for (const fd of x.floorData) for (const u of fd.layout.planUnits || []) if (u.rooms?.length) houses.push({ alike, u, x, massIdx, floorIdx: fd.k, uIdx: 0, buildingName: x.m.name || `Building ${massIdx + 1}`, floor: x.m.homePlan.level ? 'upper floor' : fd.k ? (x.m.floors > 2 ? `floor ${fd.k}` : 'first floor') : 'ground floor' });
      return;
    }
    for (const fd of x.floorData || []) {
      if (fd.use !== 'residential' || !fd.layout?.units?.length) continue;
      fd.layout.units.forEach((u, uIdx) => {
        if (!u.type || !u.shape?.length || (picked.has(u.type) && !(u.roomPlan && !picked.get(u.type).u.roomPlan))) return;      // a home with a chosen room layout is shown first
        picked.set(u.type, { u, x, massIdx, floorIdx: fd.k, uIdx, buildingName: x.m.name || `Building ${massIdx + 1}` });
      });
    }
  });
  const views = [];
  for (const { t, item } of [...UNIT_TYPES.map((q) => ({ t: q, item: picked.get(q.key) })), ...houses.map((h) => ({ t: { key: h.u.type, label: 'house' }, item: h }))]) {
    if (!item) continue;
    const { u, x, massIdx, floorIdx, uIdx, buildingName } = item;
    const kit = floorKit(x, floorIdx, project), home = kit.homes.find((h) => h.u === u) || { rooms: [], items: [] };
    // Turn the home square to the sheet, along its own walls, with its longer side across
    const outline = trimSpurs(u.shape);
    const f = wallFrame(outline);
    const turn = f.angle + (f.b.h > f.b.w ? Math.PI / 2 : 0);
    const toLocal = (p) => {
      const q = P.rot(p, f.c, -turn);
      return [q[0] - f.c[0], q[1] - f.c[1]];
    };
    const turnN = (n) => P.rot(n, [0, 0], -turn), localShape = P.mapRegion(outline, toLocal), b = P.bbox(P.regionPts(localShape)), rooms = home.rooms;
    const near = P.offset(outline, kit.tExt + 0.05), hit = (d) => P.inRegion([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], P.offset(outline, 0.35));
    const mapDoor = (d) => ({ ...d, leaf: d.leaf.map(toLocal), arc: d.arc.map(toLocal) }), mapWin = (w) => ({ ...w, a: toLocal(w.a), b: toLocal(w.b), n: turnN(w.n) });
    const uId = unitCode(massIdx, floorIdx, uIdx);
    const niaVal = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
    const make = (scale, extra) => {
      const mm = paperMM(scale), o = [];
      for (const s of localShape) o.push(shapeFill(s, 'unit', (UCOL[u.type] || '#e2e8f0') + '2e'));
      for (const s of localShape) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline', sw: 0.1 });
      const labels = [];
      for (const rm of rooms) {
        const rLocal = P.mapRegion(rm.shape, toLocal);
        for (const s of rLocal) o.push(shapeFill(s, 'room', rm.kind === 'bath' ? '#e6eef2' : rm.kind === 'void' ? '#e3e3e3' : 'none'));
        // The tag sits in the largest clear rectangle of the room, which for an L-shaped room is not its centroid
        const rf = P.bbox(P.regionPts(rLocal));
        const box = (P.regionArea(rLocal) < 0.97 * rf.w * rf.h ? largestRect(P.regionPts(rLocal), rLocal, (p) => p, 0.9, 0.1)?.b : null) || rf;
        const ra = Number.isFinite(rm.area) ? rm.area : P.regionArea(rLocal);
        labels.push({
          t: 'text', p: [box.x0 + box.w / 2, box.y0 + box.h / 2], s: rm.label || rm.kind, size: 2.6, bold: true, color: '#0f172a', tagKind: 'room-tag',
          roomBox: { w: box.w, h: box.h }, extra: [`${N(ra, 1)} m²`, ...(scale <= 50 && Math.min(rf.w, rf.h) > 1.2 ? [`${rf.w.toFixed(2)} × ${rf.h.toFixed(2)}`] : [])],
        });
      }
      o.push(...itemPrims(home.items, { zones: true, map: (r) => r.map(toLocal) }));
      if (u.stair) o.push(...corePrims(kit.cores).map((q) => ({ ...q, ...(q.pts ? { pts: q.pts.map(toLocal) } : {}), ...(q.p ? { p: toLocal(q.p) } : {}) })));
      o.push(...windowPrims(kit.windows.filter(hit).map(mapWin), kit.tExt));
      o.push(...wallPrims(kit.walls, (R) => P.mapRegion(P.intersect(R, near), toLocal)));
      o.push(...doorPrims(kit.doors.filter(hit).map(mapDoor)), ...labels);
      // Room widths along both long walls, then the overall size, on A-DIMS
      const chain = (y, dir) => {
        const list = rooms.map((r) => P.bbox(P.regionPts(P.mapRegion(r.shape, toLocal)))).filter((q) => Math.abs((dir > 0 ? q.y1 : q.y0) - y) < 0.25 && q.w > 0.6).sort((p, q) => p.x0 - q.x0);
        if (list.length > 1 && list.every((q, i) => !i || q.x0 > list[i - 1].x1 - 0.1)) for (const q of list) dimMM(o, [q.x0, y], [q.x1, y], 6, mm, { normal: [0, dir], kind: 'unit-room', label: q.w.toFixed(2) });
      };
      chain(b.y1, 1); chain(b.y0, -1);
      dimMM(o, [b.x0, b.y0], [b.x1, b.y0], 12, mm, { normal: [0, -1], kind: 'unit-overall' });
      dimMM(o, [b.x1, b.y0], [b.x1, b.y1], 6, mm, { normal: [1, 0], kind: 'unit-overall' });
      if (!rooms.length) {
        const c = P.regionCentroid(localShape);
        o.push({ t: 'text', p: c, s: `${uId} · ${t.label}`, size: 2.8, bold: true, tagKind: 'unit' });
        o.push({ t: 'text', p: c, s: `NIA ${N(niaVal, 1)} m²`, size: 2.5, dy: 3.4, tagKind: 'unit-area' });
      }
      extra.notes = ['Room areas and sizes run to the wall centre lines. Furniture is indicative.'];
      return o;
    };
    views.push({
      title: item.floor ? `${buildingName}, ${item.floor} · net ${N(niaVal, 1)} m²` : `Typical ${t.label} (${uId}, ${buildingName}) · NIA ${N(niaVal, 1)} m²`,
      make, size: [b.w, b.h],
      plan: true,
      unitPlan: true,
      unitType: t.key,
      north: turn,        // the plan is turned by this much, so the north arrow turns with it
    });
  }
  return views;
}

// ------------------------------------------------------------------ sheets
function bboxOf(prims, { ignoreContext = false, scale = 0 } = {}) {
  const pts = [];
  for (const p of prims) {
    if (ignoreContext && p.contextOnly) continue;
    if (p.t === 'poly') pts.push(...p.pts);
    else if (p.t === 'path') pts.push(...p.shape.outer);
    else if (p.t === 'text') {
      pts.push(p.p);
      if (scale && !p.optional) { const q = textBoxPaper(0, -(p.dy || 0), p.s, p.size || 2.5, p.anchor || 'middle', p.rot ? (-p.rot * 180) / Math.PI : 0), k = scale / 1000; if (!p.tagKind) pts.push([p.p[0] + q.x0 * k, p.p[1] + q.y0 * k], [p.p[0] + q.x1 * k, p.p[1] + q.y1 * k]); }
    }
  }
  if (!pts.length && ignoreContext) return bboxOf(prims, { ignoreContext: false, scale });
  return P.bbox(pts.length ? pts : [[0, 0], [1, 1]]);
}
/** The largest standard scale at which a view and its annotation fit w x h paper millimetres. Sets prims, bbox, scale. */
function fitView(v, w, h, scales) {
  const make = v.make || (() => v.prims), last = scales[scales.length - 1];
  for (const s of scales) {
    if (s !== last && v.size && ((v.size[0] * 1000) / s > w || (v.size[1] * 1000) / s > h)) continue;
    // some views can give up part of their annotation to be drawn at a larger scale
    for (const style of v.styles || [null]) {
      const extra = { style }, prims = make(s, extra), b = bboxOf(prims, { ignoreContext: !!v.floorPlan, scale: s });
      if (s === last || ((b.w * 1000) / s <= w && (b.h * 1000) / s <= h)) return { prims, bbox: b, scale: s, notes: extra.notes || v.notes || [] };
    }
  }
  return null;
}
/** The plot round a floor plan: shown whole when it fits the sheet at the plan's scale, else cut off at the frame. */
function frameContext(f, w, h) {
  const k = f.scale / 1000, W = w * k, H0 = h * k, all = bboxOf(f.prims, { scale: f.scale }), b = f.bbox;
  if (all.w <= W && all.h <= H0) { f.bbox = all; return; }
  const slot = (lo, hi, a0, a1, size) => Math.max(hi - size, Math.min(lo, (a0 + a1 - size) / 2)), x0 = slot(b.x0, b.x1, all.x0, all.x1, W), y0 = slot(b.y0, b.y1, all.y0, all.y1, H0);
  f.bbox = { x0, y0, x1: x0 + W, y1: y0 + H0, w: W, h: H0 };
  const box = f.bbox;
  f.prims = f.prims.flatMap((p) => {
    if (!p.contextOnly || p.t !== 'poly' || p.pts.every((q) => q[0] >= box.x0 && q[0] <= box.x1 && q[1] >= box.y0 && q[1] <= box.y1)) return [p];
    const n = p.pts.length, segs = [];
    for (let i = 0; i < (p.closed ? n : n - 1); i++) { const s = clipLine(p.pts[i], p.pts[(i + 1) % n], box); if (!s) continue; const g = segs.at(-1); if (g && Math.hypot(g.at(-1)[0] - s[0][0], g.at(-1)[1] - s[0][1]) < 1e-6) g.push(s[1]); else segs.push(s); }
    return segs.map((pts) => ({ ...p, pts, closed: false }));
  });
  f.notes = [...f.notes, 'The plot line runs past this sheet: see the site plan.'];
}
function clipLine(a, b, r) {
  let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - r.x0], [d[0], r.x1 - a[0]], [-d[1], a[1] - r.y0], [d[1], r.y1 - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 - t0 > 1e-6 ? [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]] : null;
}

export function buildSheets(project, D, opts = {}) {
  const paper = paperConfig(opts.paper || project.titleBlock?.paper || 'A3');
  const AREA = paper.area;
  const sheets = [];
  const add = (num, title, views, extra) => sheets.push({ num, title, views, extra: extra || {}, paper, area: AREA });

  const roomChecks = roomResult(D);
  add('A-000', 'Cover and key figures', [], { cover: true, roomChecks });
  add('A-010', 'Sheet list', [], { sheetList: true });
  add('A-020', 'Area schedule', [], { areaSchedule: areaScheduleData(D), roomChecks });
  const cutLines = sectionLines(project, D), pb = P.bbox(P.regionPts(D.plot)), size = [pb.w, pb.h];
  add('A-100', 'Site plan', [{ title: 'Site plan', make: (k) => sitePlan(project, D, k, cutLines), size, plan: true }]);

  const acc = D.parking.surfaceAccess, park = (title, L) => ({ title, make: (k, extra) => basementPlan(project, D, L, k, extra), size, plan: true, styles: ['full', 'bubbles', 'inside'] });
  if (acc) add('A-102', `Surface parking (${acc.bays}/${acc.recorded} bays reachable)`, [{ title: 'Surface parking · saved layout, revalidated', prims: storedParkingPlan(D, acc), plan: true }]);
  else if (D.parking.surfaceBays) add('A-102', `Surface parking (${D.parking.surfaceBays} bays)`, [park('Surface parking · concept layout', D.parking.surface)]);
  if (D.parking.perLevel && (D.parking.layout.rampInfo || D.parking.basements > 0 && isFinite(D.parking.basements))) add('A-101', D.parking.basements > 0 && isFinite(D.parking.basements) ? `Basement parking (${D.parking.basements} level${D.parking.basements > 1 ? 's' : ''})` : 'Basement parking (concept preview)', [park(`Typical basement level · ${D.parking.perLevel} bays`, D.parking.layout)]);

  const vehicleViews = [];
  for (const [name, L] of [['Surface', D.parking.surface], ['Underground', D.parking.layout]]) if (L.vehicle?.enabled && L.vehicle.routes.length) {
    const box = P.bbox(P.regionPts(L.region).length ? P.regionPts(L.region) : [[0, 0]]), v = L.vehicle.vehicle;
    const make = (k, extra) => {
      const prims = basementPlan(project, D, L, k, extra), mm = paperMM(k), top = Math.max(box.y1, pb.y1) + mm(28);
      prims.push({ t: 'text', p: [box.x0, top], s: `Body ${v.length} × ${v.width} m · margin ${v.margin} m · centre radius ${v.radius} m`, size: 2.8, anchor: 'start', rot: 0 });
      L.vehicle.routes.forEach((r, i) => prims.push({ t: 'text', p: [box.x0, top + mm(4.5) * (i + 1)], s: `${r.name}: ${r.passed ? 'fits sampled check' : r.issue || r.failedPoses + ' overlapping poses'}`, size: 2.8, anchor: 'start', rot: 0 }));
      for (const route of L.vehicle.routes) { for (const s of route.envelope) prims.push({ t: 'path', shape: s, cls: 'setback' }); for (const s of route.failures) prims.push({ t: 'poly', pts: s.outer, closed: true, cls: 'cutline' }); }
      return prims;
    };
    vehicleViews.push({ title: `${name} sampled vehicle envelopes · ${L.vehicle.passed ? 'fits sampled check' : 'review required'}`, make, size, plan: true });
  }
  if (vehicleViews.length) add('A-104', 'Vehicle clearance screening', vehicleViews);

  const ramp = D.parking.layout.rampInfo;
  if (ramp) {
    const prims = [{ t: 'poly', pts: ramp.profile, closed: false, cls: 'outline' }, { t: 'text', p: [0, 2], s: `Inclination 1:${N(ramp.ratio)} · ${N(ramp.grade, 2)}% · main run ${N(ramp.run, 2)} m`, size: 3, anchor: 'start', rot: 0 }, { t: 'text', p: [0, 4], s: `Drop ${N(ramp.drop, 2)} m · total ${N(ramp.length, 2)} m · landings ${N(ramp.landing, 2)} m · easing ${N(ramp.transition || 0, 2)} m each`, size: 3, anchor: 'start', rot: 0 }, { t: 'text', p: [0, -ramp.drop - 2], s: ramp.valid ? (ramp.connected ? `Aisle connection: ${ramp.servedBays} served bays · steering / overhead geometry not checked` : ramp.connectionIssue) : ramp.issue, size: 2.8, anchor: 'start', rot: 0 }];
    if (ramp.clearance?.enabled) prims.push({ t: 'text', p: [0, -ramp.drop - 4], s: `Underside ${N(ramp.clearance.minimumBottom * 1000, 0)} mm after margin · declared roof allowance ${N(ramp.clearance.roofClearance, 2)} m · no overhead survey`, size: 2.8, anchor: 'start', rot: 0 });
    add('A-103', 'First-basement ramp section', [{ title: 'Concept ramp profile · declared clearance requires independent verification', prims, plan: false }]);
  }

  const activeAlt = project.alternatives?.find((a) => a.id === project.activeAlt) || { streets: D.streets || [] };
  const spView = buildStreetPlanView(project, D, activeAlt);
  if (spView) {
    const prims = [...ringPrims(D.plot, 'plot')];
    for (const st of spView.streets) {
      for (const b of st.bands) {
        const col = BANDS[b.kind]?.css || '#cbd5e1';
        for (const s of b.region) prims.push(shapeFill(s, 'unit', col));
      }
      const midBand = st.bands[Math.floor(st.bands.length / 2)];
      if (midBand?.region?.[0]) {
        prims.push({ t: 'text', p: P.regionCentroid(midBand.region), s: `${st.name} (${N(st.width, 1)} m)`, size: 2.8, rot: 0 });
      }
    }
    for (const tr of streetTrees(activeAlt, streetCrown)) {
      prims.push({ t: 'circle', c: [tr.x, tr.y], r: tr.canopy / 2, cls: 'outline' });
    }
    if (spView.hasTerrain) {
      for (const c of spView.contours) {
        for (const seg of c.segs) prims.push({ t: 'poly', pts: seg, closed: false, cls: c.major ? 'contourMajor' : 'contour' });
        prims.push({ t: 'text', p: c.segs[Math.floor(c.segs.length / 2)][0], s: N(c.level, 1), size: 2.0, color: '#8a7f65' });
      }
    }
    const legNames = [...new Set(spView.streets.flatMap((s) => s.bands.map((b) => `${b.kind} ${N(b.w, 1)}m`)))].slice(0, 8).join(' · ');
    prims.push({ t: 'text', p: [pb.x0, pb.y0 - 4], s: `Legend: ${legNames}${spView.hasTerrain ? ' · Ground height lines (m)' : ''}`, size: 2.5, anchor: 'start', rot: 0 });
    add('L-100', 'Street plan', [{ title: `Street plan (${spView.streets.length} street${spView.streets.length > 1 ? 's' : ''})`, prims, plan: true }]);
  }

  // T-067B: Access diagram sheet (entrances, cores, walking routes, car entry & ramp if basement, planted areas)
  if (D.masses?.length) {
    const accDiag = buildAccessDiagram(project, D);
    const prims = [...ringPrims(D.plot, 'plot')];
    for (const s of accDiag.planted) prims.push(shapeFill(s, 'unit', '#c5ddb3'));
    for (const x of D.masses) prims.push(...ringPrims(x.m.shapes, 'outline'));
    for (const c of accDiag.cores) prims.push(shapeFill(c, 'core'));
    for (const s of accDiag.ramp) prims.push(shapeFill(s, 'ramp'));
    for (const r of accDiag.walkRoutes) prims.push({ t: 'poly', pts: r.pts, closed: false, cls: 'stairPath' });
    for (const pts of accDiag.manualWalks) prims.push({ t: 'poly', pts, closed: false, cls: 'stairPath' });
    for (const e of accDiag.entrances) {
      prims.push({ t: 'circle', c: e.p, r: 1.4, cls: 'cutline' });
      prims.push({ t: 'text', p: [e.p[0], e.p[1] + 2.2], s: `IN: ${e.name}${e.assumed ? ' (assumed)' : ''}`, size: 2.3, rot: 0 });
    }
    if (accDiag.carEntry) {
      prims.push({ t: 'circle', c: accDiag.carEntry, r: 1.8, cls: 'outline' });
      prims.push({ t: 'text', p: [accDiag.carEntry[0], accDiag.carEntry[1] - 2.4], s: 'CAR ENTRY', size: 2.3, rot: 0 });
    }
    if (accDiag.hasRamp) prims.push({ t: 'text', p: P.regionCentroid(accDiag.ramp), s: 'BASEMENT RAMP', size: 2.3, rot: 0 });
    const assumed = accDiag.entrances.filter((e) => e.assumed).length, lost = accDiag.noRoute.length;
    const leg = `Legend: Entrances (${accDiag.entrances.length}${assumed ? `, ${assumed} assumed: no entrance door chosen` : ''}) · Stair and lift cores (${accDiag.cores.length}) · Walking routes${lost ? ` (${lost} not found)` : ''}${accDiag.planted.length ? ' · Planted areas' : ''}${accDiag.hasRamp ? ' · Basement ramp' : ''}`;
    prims.push({ t: 'text', p: [pb.x0, pb.y0 - 4], s: leg, size: 2.5, anchor: 'start', rot: 0 });
    add('A-105', 'Access diagram', [{ title: 'Site access & circulation diagram', prims, plan: true }], { accessDiagram: accDiag });
  }

  const roofSpaces = D.masses.filter((x) => x.roofSpace);
  if (roofSpaces.length) {
    roofSpaces.forEach((x, i) => {
      const r = x.roofSpace, b = P.bbox(P.regionPts(x.m.shapes)), prims = [...ringPrims(x.m.shapes, 'outline'), ...r.headroomRegion.map((s) => shapeFill(s, 'aisle', '#e9edf0')), ...r.region.map((s) => shapeFill(s, 'unit', '#b9dae5')), ...r.cores.map((s) => shapeFill(s, 'core')), { t: 'text', p: [b.x0, b.y0 - 4], s: r.valid ? `${N(r.area, 1)} m² candidate · min clear height ${N(r.minimum, 2)} m · floor +${N(r.base, 2)} m` : r.issue, size: 2.5, anchor: 'start', rot: 0 }, { t: 'text', p: [b.x0, b.y0 - 8], s: 'Excluded from floor totals; access, habitable use and approval not verified', size: 2.5, anchor: 'start', rot: 0 }];
      if (r.layout) {
        for (const room of r.layout.rooms) prims.push(...room.shape.map((s) => shapeFill(s, 'unit', '#d7e8cf')), { t: 'text', p: P.regionCentroid(room.shape), s: `${room.id}${room.planConnected ? '' : ' — ROUTE REVIEW'} · ${N(room.area, 1)} m²`, size: 2.5, rot: 0 });
        for (const s of r.layout.corridor) prims.push(shapeFill(s, 'corr'));
        for (const s of r.layout.walls) prims.push(shapeFill(s, 'core'));
        for (const room of r.layout.rooms) prims.push({ t: 'poly', pts: room.door, closed: false, cls: 'win' });
        prims.push({ t: 'text', p: [b.x0, b.y0 - 12], s: r.layout.valid ? `${r.layout.rooms.length} concept rooms · ${N(r.layout.unusedArea, 1)} m² unallocated; no verified roof-level access` : r.layout.issue, size: 2.5, anchor: 'start', rot: 0 });
      }
      add(i ? 'A-191.' + (i + 1) : 'A-191', 'Roof-space candidate plan · ' + (x.m.name || 'Building'), [{ title: (x.m.name || 'Building') + ' roof-space candidate', prims, plan: true }], { massId: x.m.id });
    });
  }

  const roofReservations = (D.verticalAccess || []).filter((v) => v.roofEnabled && v.roofRegion.length);
  if (roofReservations.length) {
    const prims = [...ringPrims(D.plot, 'plot')];
    for (const x of D.masses) prims.push(...ringPrims(x.m.shapes, 'outline'));
    for (const r of roofReservations) for (const s of r.roofRegion) prims.push(shapeFill(s, 'core'), { t: 'text', p: P.centroid(s.outer), s: 'ROOF ACCESS', size: 2.5, bold: true });
    add('A-190', 'Flat-roof access reservations', [{ title: 'Concept shaft reservations · no detailed stairs/doors', prims, plan: true }]);
  }

  const L = levels(D);
  let n = 110;
  L.groups.forEach((g) => {
    const first = L.list.indexOf(g.levels[0]), last = L.list.indexOf(g.levels[g.levels.length - 1]);
    const name = first === last ? `Level ${first}` : `Levels ${first}–${last}`;
    const gb = P.bbox(g.present.flatMap((x) => P.regionPts(x.m.shapes)));
    add(`A-${n++}`, `Floor plan ${name}`, [{ title: `${name} · +${g.levels[0].h.toFixed(2)} m`, make: (k, extra) => floorPlan(project, D, g, opts, k, extra), size: [gb.w, gb.h], plan: true, floorPlan: true }]);
  });

  const face = (title, v) => ({ title, make: (k, extra) => elevation(project, D, v, k, extra) });
  add('A-200', 'Elevations south and north', [face('South elevation', [0, 1]), face('North elevation', [0, -1])]);
  add('A-201', 'Elevations east and west', [face('East elevation', [-1, 0]), face('West elevation', [1, 0])]);
  add('A-300', 'Sections', cutLines.map(([c, u, l]) => ({ title: `Section ${l}–${l}`, make: (k, extra) => section(project, D, c, u, k, extra) })), { cutLines });
  for (const sh of sheets) if (/^A-[23]/.test(sh.num)) sh.split = true;

  // Layout views on paper: every view at the largest standard scale that fits, two views stacked or side by side
  const place = (views, cols, scales) => {
    const rows = Math.ceil(views.length / cols), gap = 8, w = (AREA.w - gap * (cols - 1)) / cols, h = (AREA.h - gap * (rows - 1)) / rows, inner = [w - 3, h - VIEW_FOOTER_H - 3];
    let list = views.map((v) => fitView(v, ...inner, scales));
    const s = Math.max(...list.map((f) => f.scale));                       // views on one sheet share a scale
    list = list.map((f, i) => (f.scale === s ? f : fitView(views[i], ...inner, [s])));
    return { scale: s, list, boxes: views.map((_, i) => ({ x: AREA.x + (i % cols) * (w + gap), y: AREA.y + Math.floor(i / cols) * (h + gap), w, h })), inner };
  };
  const settle = (views, plan) => views.forEach((v, i) => { const f = plan.list[i]; if (v.floorPlan) frameContext(f, ...plan.inner); Object.assign(v, f, { box: plan.boxes[i] }); });

  // A-400 Typical unit plans: 1:50 with a sheet each where the home fits, else 1:100 with more to a sheet
  const uViews = typicalUnitViews(D, project), pages = [], perSheet = paper.name === 'A1' ? 4 : 2;
  let batch = [];
  for (const v of uViews) {
    const large = paper.name !== 'A1' && place([v], 1, UNIT_PLAN_SCALES).scale === 50;
    if (large) { if (batch.length) pages.push(batch); batch = []; pages.push([v]); } else { batch.push(v); if (batch.length === perSheet) { pages.push(batch); batch = []; } }
  }
  if (batch.length) pages.push(batch);
  pages.forEach((chunk, i) => add(i ? `A-${400 + i}` : 'A-400', i ? `Typical unit plans (${i + 1})` : 'Typical unit plans', chunk, { unitPlans: true }));

  for (const sh of sheets) {
    const k = sh.views.length;
    if (!k) continue;
    if (sh.extra.unitPlans) { settle(sh.views, place(sh.views, k > 1 && paper.name === 'A1' ? 2 : 1, UNIT_PLAN_SCALES)); continue; }
    let plan = place(sh.views, 1, PLAN_SCALES);
    if (k === 2) { const side = place(sh.views, 2, PLAN_SCALES); if (side.scale < plan.scale) plan = side; }
    if (sh.split && k > 1) {
      const own = sh.views.map((v) => place([v], 1, PLAN_SCALES)), s = Math.max(...own.map((q) => q.scale));
      if (s < plan.scale) { sh.own = sh.views.map((v, i) => { settle([v], own[i].scale === s ? own[i] : place([v], 1, [s])); return v; }); continue; }
    }
    settle(sh.views, plan);
  }
  // elevations and sections go on a sheet each when that lets them be drawn at a larger scale
  for (const first of ['A-200', 'A-201', 'A-300']) {
    const i = sheets.findIndex((q) => q.num === first), sh = sheets[i];
    if (!sh?.own) continue;
    const { own, split, ...base } = sh;
    sheets.splice(i, 1, ...own.map((v) => ({ ...base, title: v.title, views: [v] })));
  }
  let nE = 200, nS = 300;
  for (const sh of sheets) { if (/^A-2\d\d$/.test(sh.num)) sh.num = `A-${nE++}`; else if (/^A-3\d\d$/.test(sh.num)) sh.num = `A-${nS++}`; }

  // Populate sheet list rows on A-010 after all sheet numbers & scales are known
  const sl = sheets.find((s) => s.num === 'A-010');
  if (sl) {
    sl.extra.sheetListRows = sheets.map((s) => ({
      num: s.num,
      title: s.title,
      scale: s.views.length ? `1:${s.views[0].scale}` : 'N.T.S.',
      paper: paper.name,
    }));
  }

  sheets.forEach((s) => { s.project = project; s.D = D; s.opts = opts; });
  return sheets;
}

// ------------------------------------------------------------------ SVG
const esc = H;
function styleOf(p) {
  let s = ST[p.cls] || 'fill:none;stroke:#333;stroke-width:.2';
  if (p.fill) s = s.replace(/fill:[^;]+/, '') + `;fill:${p.fill}`;
  if (p.sw) s = s.replace(/stroke-width:[^;]+/, `stroke-width:${p.sw}`);
  return s;
}

export function resolveTitleBlock(sh) {
  const p = sh.project || {};
  const tb = { ...(p.titleBlock || {}), ...(sh.opts?.titleBlock || {}) };
  const date = tb.date ?? sh.opts?.date ?? new Date().toISOString().slice(0, 10);
  const scale = sh.views.length ? `1:${sh.views[0].scale} @ ${sh.paper.name}` : 'N.T.S.';
  return {
    projectName: p.name || '',
    address: p.site?.address || '',
    altName: sh.opts?.altName || '',
    drawingTitle: sh.title || '',
    drawingNumber: sh.num || '',
    scale,
    paper: sh.paper.name,
    date,
    revision: tb.revision ?? '',         // blank unless entered by user
    status: tb.status !== undefined ? tb.status : 'Concept, not for construction',
    drawnBy: tb.drawnBy ?? '',           // blank unless entered by user
    checkedBy: tb.checkedBy ?? '',       // blank unless entered by user
    client: tb.client ?? '',             // blank unless entered by user
    authorityRef: p.compliance?.reference || '',
    revisions: Array.isArray(tb.revisions) ? tb.revisions : [],
  };
}

const VIEW_FOOTER_H = 13;

function textBoxPaper(x, y, text, fontSize, anchor = 'middle', angDeg = 0) {
  const s = String(text ?? '');
  const w0 = Math.max(fontSize * 0.7, s.length * fontSize * 0.56);
  const h0 = fontSize * 1.12;
  const vertical = Math.abs(Math.abs(angDeg) - 90) < 35;
  const w = vertical ? h0 : w0;
  const h = vertical ? w0 : h0;
  let x0;
  if (anchor === 'start') x0 = vertical ? x - w / 2 : x;
  else if (anchor === 'end') x0 = vertical ? x - w / 2 : x - w;
  else x0 = x - w / 2;
  return { x0, y0: y - h / 2, x1: x0 + w, y1: y + h / 2, w, h, text: s };
}

function boxesOverlap(a, b, pad = 0.35) {
  return a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0;
}

function scaleBarMeters(scale) {
  return scale <= 100 ? 5 : scale <= 200 ? 10 : scale <= 500 ? 20 : scale <= 1000 ? 50 : 100;
}

const TAG_LEAD = 3.2;   // paper mm between the lines of a room tag (2.5 mm text)

/** The lines of a room tag, set out so they fit a room of rw x rh paper mm: across if possible, else upright,
 *  breaking "Open kitchen" and similar into two lines before turning. */
function roomTagLines(p, rw, rh) {
  const width = (s) => textBoxPaper(0, 0, s, 2.5).w;
  const rows = (name) => [...name.map((s) => ({ s, bold: true, kind: 'room' })), ...p.extra.map((s) => ({ s, bold: false, kind: 'room-area' }))];
  const options = [rows([p.s])];
  if (p.s.includes(' ')) options.push(rows(p.s.split(' ')));
  const fits = (list, along, across) => Math.max(...list.map((r) => width(r.s))) <= along - 0.6 && list.length * TAG_LEAD <= across - 0.4;
  for (const list of options) if (fits(list, rw, rh)) return { rows: list, vertical: false };
  for (const list of options) if (fits(list, rh, rw)) return { rows: list, vertical: true };
  return { rows: options[options.length - 1], vertical: rh > rw };
}

/** Measure paper-mm bounding boxes of a view's title, scale text, and scale bar. */
export function measureViewHeaderBoxes(v, PAPER) {
  const titleY = v.box.y + v.box.h - 8.2;
  const scaleY = v.box.y + v.box.h - 1.2;
  const titleText = String(v.title || '');
  const scaleText = `Scale 1:${v.scale} at ${PAPER.name}`;
  const titleBox = textBoxPaper(v.box.x, titleY, titleText, 3.2, 'start', 0);
  const scaleTextBox = textBoxPaper(v.box.x, scaleY, scaleText, 2.5, 'start', 0);
  const barX = v.box.x + Math.max(40, scaleTextBox.w + 6);
  const barM = scaleBarMeters(v.scale);
  const barLen = (barM * 1000) / v.scale;
  const scaleBarBox = v.plan
    ? { x0: barX, y0: scaleY - 3.6, x1: barX + barLen, y1: scaleY + 0.6, w: barLen, h: 4.2, text: `${barM} m` }
    : null;
  return { titleY, scaleY, barX, titleBox, scaleTextBox, scaleBarBox };
}

/**
 * Lay out all text primitives for one view in paper mm: labels never overlap each other, home and room tags stay inside
 * their walls and look for a spot clear of the furniture, and storey dimensions too tight to read are left out.
 */
function layoutViewTexts(v, PAPER) {
  const k = 1000 / v.scale;
  const b = v.bbox;
  const drawH = Math.max(20, v.box.h - VIEW_FOOTER_H);
  const ox = v.box.x + (v.box.w - b.w * k) / 2;
  const oy = v.box.y + (drawH - b.h * k) / 2 + b.h * k;
  const X = (x) => ox + (x - b.x0) * k;
  const Y = (y) => oy - (y - b.y0) * k;
  const back = (x, y) => [b.x0 + (x - ox) / k, b.y0 + (oy - y) / k];

  const placed = []; // { x, y, s, size, anchor, color, bold, ang, box, kind }
  const unitKeyRows = [];
  const skipStoreyDims = new Set();

  // Decide per storey-height span whether its label fits cleanly with >= 1 mm breathing room
  const storeyFits = (spanM, fontSize, sampleStr = '3.20 m') => {
    const paperSpan = (spanM * 1000) / v.scale;
    const labelAlong = Math.max(fontSize, String(sampleStr).length * fontSize * 0.56);
    return paperSpan >= labelAlong + 1.0;
  };

  const canPlace = (box, pad = 0.35) => !placed.some((q) => boxesOverlap(box, q.box, pad));
  const addPlaced = (item) => { placed.push(item); };

  // furniture and door swings, as paper boxes that labels try to avoid
  const busy = [];
  for (const p of v.prims) if ((p.cls === 'furn' && p.closed) || p.cls === 'doorArc' || p.cls === 'column') { const q = P.bbox(p.pts); busy.push({ x0: X(q.x0), y0: Y(q.y1), x1: X(q.x1), y1: Y(q.y0), w: p.cls === 'column' ? 3 : 1 }); }
  const clash = (q) => busy.reduce((t, f) => t + f.w * Math.max(0, Math.min(q.x1, f.x1) - Math.max(q.x0, f.x0)) * Math.max(0, Math.min(q.y1, f.y1) - Math.max(q.y0, f.y0)), 0);
  const within = (q, R) => [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1], [(q.x0 + q.x1) / 2, q.y0], [(q.x0 + q.x1) / 2, q.y1]].every(([x, y]) => P.inRegion(back(x, y), R));
  /** Best spot for a block of centred lines inside region R: [{s, bold}] -> {x, y, boxes} or null. */
  const spot = (lines, R, size, { rooms = null, lead = 3.2 } = {}) => {
    if (!R?.length) return null;
    const q = P.bbox(P.regionPts(R)), bx = { x0: X(q.x0), x1: X(q.x1), y0: Y(q.y1), y1: Y(q.y0) }, w = Math.max(...lines.map((l) => textBoxPaper(0, 0, l.s, size).w)), h = lead * (lines.length - 1) + size * 1.12;
    if (w > bx.x1 - bx.x0 || h > bx.y1 - bx.y0) return null;
    const c = P.regionCentroid(R), cx = X(c[0]), cy = Y(c[1]), step = Math.max(1, (bx.x1 - bx.x0 - w) / 14), stepY = Math.max(1, (bx.y1 - bx.y0 - h) / 14);
    let best = null;
    for (let x = bx.x0 + w / 2; x <= bx.x1 - w / 2 + 1e-6; x += step) for (let y = bx.y0 + h / 2; y <= bx.y1 - h / 2 + 1e-6; y += stepY) {
      const all = { x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
      const away = 0.05 * Math.hypot(x - cx, y - cy);
      if (best && away >= best.cost) continue;
      const cost = clash(all) + away;
      if (best && cost >= best.cost) continue;
      if (!canPlace(all, 0.4) || !within(all, R)) continue;
      const room = rooms && rooms.length ? (rooms.some((r) => within(all, r)) ? 0 : 14) : 0;
      if (best && cost + room >= best.cost) continue;
      best = { x, y, cost: cost + room, all };
    }
    return best && { ...best, boxes: lines.map((l, i) => { const ly = best.y + (i - (lines.length - 1) / 2) * lead; return { ...l, x: best.x, y: ly, box: textBoxPaper(best.x, ly, l.s, size) }; }) };
  };

  // Pre-collect paired unit-area texts by unitSeq
  const areaBySeq = new Map();
  for (const p of v.prims) {
    if (p.t === 'text' && p.tagKind === 'unit-area' && p.unitSeq != null) {
      areaBySeq.set(p.unitSeq, p);
    }
  }

  // Pass 1: Dimensions, grid bubbles, datums, and stair annotations (secondary labels like CORE come after them)
  const datumYs = [], later = [];
  const TAGS = new Set(['unit', 'unit-area', 'room', 'room-area', 'room-tag', 'bay']);
  const pass1Prims = v.prims.filter((p) => p.t === 'text' && !TAGS.has(p.tagKind));
  const rank = (p) => (p.secondaryLabel || p.optional ? 2 : p.dimKind === 'grid-label' || p.dimKind === 'section-mark' ? 0 : 1);
  pass1Prims.sort((p, q) => rank(p) - rank(q));
  for (const p of pass1Prims) {
    const fontSize = Math.max(p.tagKind || p.cls === 'dim' ? 2.5 : 1.5, p.size || 2.5);
    if (p.dimKind === 'storey-height' && p.storeySpanM != null && !storeyFits(p.storeySpanM, fontSize, p.s)) {
      skipStoreyDims.add(p.storeySpanM);
      continue;
    }
    let x = X(p.p[0]);
    let y = Y(p.p[1]) + (p.dy || 0);
    let ang = p.rot ? -p.rot * 180 / Math.PI : 0;
    if (ang > 90 + 1e-6) ang -= 180;
    if (ang <= -90 - 1e-6) ang += 180;
    const anchor = p.anchor || 'middle';
    let box = textBoxPaper(x, y, p.s, fontSize, anchor, ang);
    if (p.maxW && box.w > p.maxW) continue;

    // On elevations/sections, skip intermediate level datums that crowd within fontSize + 1 mm
    if (p.dimKind === 'datum' && p.dimValue > 0.001) {
      const isTop = v.prims.every((q) => q.dimKind !== 'datum' || (q.dimValue ?? 0) <= p.dimValue + 1e-4);
      if (!isTop && datumYs.some((dy) => Math.abs(y - dy) < fontSize + 1.0)) continue;
      datumYs.push(y);
    }
    if (p.dimKind === 'datum' && p.dimValue === 0) datumYs.push(y);

    // A dimension that does not fit its place moves across the line or along it; one with no room at all is left out
    if (p.across && !canPlace(box, 0.2)) {
      let found = null;
      const rad = (ang * Math.PI) / 180, along = [Math.cos(rad), Math.sin(rad)];
      for (const [m, n] of [[1, 0], [0, box.w * 0.6], [0, -box.w * 0.6], [1, box.w * 0.6], [1, -box.w * 0.6]]) {
        const nx = X(p.across[m ? 1 : 0][0]) + along[0] * n, ny = Y(p.across[m ? 1 : 0][1]) + along[1] * n, q = textBoxPaper(nx, ny, p.s, fontSize, anchor, ang);
        if (canPlace(q, 0.2)) { found = { nx, ny, q }; break; }
      }
      if (!found) { if (p.dimKind === 'grid-bay' || p.dimKind === 'unit-room' || p.dimKind === 'aisle') continue; } else { x = found.nx; y = found.ny; box = found.q; }
    }
    // Avoid secondary plan text (CORE, Door, LOBBY) colliding with already placed text
    if (((!p.cls && !p.dimKind) || p.optional) && !canPlace(box, 0.3)) continue;
    addPlaced({ x, y, s: p.s, size: fontSize, anchor, color: p.color || '#222', bold: !!p.bold, ang, box, kind: p.dimKind || p.cls || 'label', halo: ['stair', 'ramp', 'use'].includes(p.dimKind) || p.tagKind === 'site' });
  }

  // Parking bay numbers
  for (const p of v.prims) if (p.t === 'text' && p.tagKind === 'bay') { const x = X(p.p[0]), y = Y(p.p[1]), box = textBoxPaper(x, y, p.s, p.size); if (canPlace(box, 0.1)) addPlaced({ x, y, s: p.s, size: p.size, anchor: 'middle', color: p.color, bold: false, ang: 0, box, kind: 'bay' }); }

  // Pass 2: home tags (code, then type and area), shortened to the home number, or a number in the Unit Key when tight
  for (const p of v.prims) {
    if (p.t !== 'text' || p.tagKind !== 'unit') continue;
    const fontSize = Math.max(2.5, p.size || 2.5);
    const areaP = p.unitSeq != null ? areaBySeq.get(p.unitSeq) : null;
    const line2 = areaP ? areaP.s : (p.unitNia != null ? `${p.unitShortType || ''} · ${N(p.unitNia, 1)} m²` : '');
    const R = p.inside || (p.unitBox ? P.rect(p.unitBox.x0, p.unitBox.y0, p.unitBox.x1, p.unitBox.y1) : P.rect(p.p[0] - 1e3, p.p[1] - 1e3, p.p[0] + 1e3, p.p[1] + 1e3));
    const short = String(p.s).split('-').at(-1), L1 = (s) => ({ s, bold: true, kind: 'unit' }), L2 = line2 ? [{ s: line2, bold: false, kind: 'unit-area' }] : [], L3 = p.unitSizeText ? [{ s: p.unitSizeText, bold: false, kind: 'unit-size' }] : [];
    const parts = line2.split(' · ');
    const options = [[L1(p.s), ...L2, ...L3], [L1(short), ...L2, ...L3], [L1(p.s), ...L2], [L1(short), ...L2], ...(parts.length === 2 ? [[L1(short), { s: parts[0], bold: false, kind: 'unit-area' }, { s: parts[1], bold: false, kind: 'unit-area' }]] : [])];
    let hit = null, used = null;
    for (const lines of options) {
      const at = spot(lines, R, fontSize, { rooms: p.rooms });
      if (at && (!hit || at.cost < hit.cost - 12)) { hit = at; used = lines; }
      if (hit && hit.cost < 8) break;
    }
    const key = (num) => { if (p.unitId && !unitKeyRows.some((r) => r.unitId === p.unitId)) unitKeyRows.push({ num, unitId: p.unitId, typeLabel: p.unitSizeText || p.unitTypeLabel || '', nia: p.unitNia }); };
    if (hit) {
      for (const l of hit.boxes) addPlaced({ x: l.x, y: l.y, s: l.s, size: fontSize, anchor: 'middle', color: l.bold ? '#111' : '#334155', bold: l.bold, ang: 0, box: l.box, kind: l.kind, halo: true });
      if (p.unitSizeText && !used.some((l) => l.kind === 'unit-size')) key(short);
    } else if (p.unitSeq != null) {
      const one = spot([L1(String(p.unitSeq))], R, fontSize) || spot([L1(String(p.unitSeq))], R, 2);
      if (one) addPlaced({ x: one.x, y: one.y, s: String(p.unitSeq), size: fontSize, anchor: 'middle', color: '#111', bold: true, ang: 0, box: one.boxes[0].box, kind: 'unit-key', halo: true });
      key(String(p.unitSeq));
    }
  }

  // Unit-plan room tags: name, area and size, broken into lines and turned upright so they stay inside the room
  for (const p of v.prims) {
    if (p.t !== 'text' || p.tagKind !== 'room-tag') continue;
    const x = X(p.p[0]), y = Y(p.p[1]);
    const rw = p.roomBox.w * k, rh = p.roomBox.h * k;
    let lines = roomTagLines(p, rw, rh);
    const ang = lines.vertical ? -90 : 0, rowsW = Math.max(...lines.rows.map((r) => textBoxPaper(0, 0, r.s, 2.5).w)), rowsH = lines.rows.length * TAG_LEAD, bw = lines.vertical ? rowsH : rowsW, bh = lines.vertical ? rowsW : rowsH;
    // move the tag inside its room to where it covers the least furniture
    let best = { x, y, cost: Infinity };
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const mx = Math.max(0, (rw - bw) / 2 - 0.8), my = Math.max(0, (rh - bh) / 2 - 0.8), cx = x - mx + (2 * mx * i) / 12, cy = y - my + (2 * my * j) / 12;
      const q = { x0: cx - bw / 2, x1: cx + bw / 2, y0: cy - bh / 2, y1: cy + bh / 2 }, cost = clash(q) + 0.04 * Math.hypot(cx - x, cy - y) + (canPlace(q, 0.3) ? 0 : 1e4);
      if (cost < best.cost - 1e-6) best = { x: cx, y: cy, cost };
    }
    lines.rows.forEach((row, i) => {
      const off = (i - (lines.rows.length - 1) / 2) * TAG_LEAD;
      const lx = lines.vertical ? best.x + off : best.x, ly = lines.vertical ? best.y : best.y + off;
      addPlaced({ x: lx, y: ly, s: row.s, size: 2.5, anchor: 'middle', color: p.color, bold: row.bold, ang, box: textBoxPaper(lx, ly, row.s, 2.5, 'middle', ang), kind: row.kind, room: { x, y, w: rw, h: rh }, halo: true });
    });
  }

  // Pass 3: room names (with the area where it fits), always inside the room and never on another label
  for (const p of v.prims) {
    if (p.t !== 'text' || (p.tagKind !== 'room' && p.tagKind !== 'room-area')) continue;
    if (v.scale > 250) continue;
    const fontSize = Math.max(2.5, p.size || 2.5);
    if (!p.inside) { const x = X(p.p[0]), y = Y(p.p[1]) + (p.dy || 0), box = textBoxPaper(x, y, p.s, fontSize, p.anchor || 'middle', 0); if (canPlace(box, 0.35)) addPlaced({ x, y, s: p.s, size: fontSize, anchor: p.anchor || 'middle', color: p.color || '#475569', bold: !!p.bold, ang: 0, box, kind: p.tagKind }); continue; }
    const name = p.short || p.s, words = name.split(' '), row = (s) => ({ s, bold: false, kind: 'room' });
    const options = [...(v.scale <= 200 && p.area ? [[row(name), row(p.area)]] : []), [row(name)], ...(words.length > 1 ? [words.map(row)] : [])];
    let hit = null;
    for (const lines of options) { const at = spot(lines, p.inside, fontSize, { lead: 3.05 }); if (at && (!hit || at.cost < hit.cost - 6)) hit = at; if (hit && hit.cost < 4) break; }
    if (hit) for (const l of hit.boxes) addPlaced({ x: l.x, y: l.y, s: l.s, size: fontSize, anchor: 'middle', color: p.color || '#475569', bold: false, ang: 0, box: l.box, kind: 'room', halo: true });
  }

  return { X, Y, ox, oy, drawH, placed, unitKeyRows, skipStoreyDims, storeyFits };
}

/**
 * Inspect placed text bounding boxes and header/scale-bar boxes for a sheet (used by unit tests to prove 0 overlaps).
 */
export function measureSheetTextBoxes(sh) {
  const PAPER = sh.paper || paperConfig('A3');
  return (sh.views || []).map((v) => {
    const lay = layoutViewTexts(v, PAPER);
    const hdr = measureViewHeaderBoxes(v, PAPER);
    const overlaps = [];
    for (let i = 0; i < lay.placed.length; i++) {
      for (let j = i + 1; j < lay.placed.length; j++) {
        if (boxesOverlap(lay.placed[i].box, lay.placed[j].box, 0.1)) {
          overlaps.push([lay.placed[i].s, lay.placed[j].s]);
        }
      }
    }
    const titleScaleOverlap = hdr.scaleBarBox
      ? (boxesOverlap(hdr.titleBox, hdr.scaleBarBox, 0.2) || boxesOverlap(hdr.scaleTextBox, hdr.scaleBarBox, 0.2))
      : false;
    return {
      title: v.title,
      scale: v.scale,
      textCount: lay.placed.length,
      // room tag lines that are wider or taller than the room they name
      tagsOutsideRoom: lay.placed.filter((t) => t.room && (t.box.x0 < t.room.x - t.room.w / 2 - 0.1 || t.box.x1 > t.room.x + t.room.w / 2 + 0.1 || t.box.y0 < t.room.y - t.room.h / 2 - 0.1 || t.box.y1 > t.room.y + t.room.h / 2 + 0.1)).map((t) => t.s),
      unitKeyCount: lay.unitKeyRows.length,
      overlaps,
      titleScaleOverlap,
      header: hdr,
    };
  });
}

export function sheetSVG(sh) {
  const { project, D } = sh;
  const PAPER = sh.paper || paperConfig('A3');
  const AREA = sh.area || PAPER.area;
  let defs = '';
  let body = '';
  sh.views.forEach((v, vIdx) => {
    const lay = layoutViewTexts(v, PAPER);
    const hdr = measureViewHeaderBoxes(v, PAPER);
    const { X, Y, drawH, placed, unitKeyRows, storeyFits } = lay;

    let g = '';
    for (const p of v.prims) {
      if (p.dimKind === 'storey-height' && p.storeySpanM != null && !storeyFits(p.storeySpanM, 2.5)) continue;
      if (p.t === 'poly') g += `<${p.closed ? 'polygon' : 'polyline'} points="${p.pts.map((q) => `${X(q[0]).toFixed(2)},${Y(q[1]).toFixed(2)}`).join(' ')}" style="${styleOf(p)}"/>`;
      else if (p.t === 'path') {
        const d = [p.shape.outer, ...(p.shape.holes || [])].map((r) => 'M' + r.map((q) => `${X(q[0]).toFixed(2)},${Y(q[1]).toFixed(2)}`).join('L') + 'Z').join('');
        g += `<path d="${d}" fill-rule="evenodd" style="${styleOf(p)}"/>`;
      }
    }
    const turnBy = (t) => (t.ang ? ` transform="rotate(${t.ang.toFixed(1)} ${t.x.toFixed(2)} ${t.y.toFixed(2)})"` : '');
    // a light backing under labels that may stand on line work, then the text; the baseline is set here because PDF
    // and picture tools do not all centre text themselves
    for (const t of placed) if (t.halo) { const q = textBoxPaper(t.x, t.y, t.s, t.size, t.anchor); g += `<rect x="${(q.x0 - 0.2).toFixed(2)}" y="${(q.y0 - 0.1).toFixed(2)}" width="${(q.w + 0.4).toFixed(2)}" height="${(q.h + 0.2).toFixed(2)}" fill="#ffffff" fill-opacity="0.7"${turnBy(t)}/>`; }
    for (const t of placed) g += `<text x="${t.x.toFixed(2)}" y="${(t.y + t.size * 0.35).toFixed(2)}" font-size="${t.size}" text-anchor="${t.anchor}" fill="${t.color}"${t.bold ? ' font-weight="700"' : ''}${turnBy(t)}>${esc(t.s)}</text>`;

    if (v.floorPlan) {
      const clipId = `vpclip_${sh.num.replace(/[^A-Za-z0-9]/g, '_')}_${vIdx}`;
      defs += `<clipPath id="${clipId}"><rect x="${(v.box.x - 1).toFixed(2)}" y="${(v.box.y - 1).toFixed(2)}" width="${(v.box.w + 2).toFixed(2)}" height="${(drawH + 2).toFixed(2)}"/></clipPath>`;
      body += `<g clip-path="url(#${clipId})">${g}</g>`;
    } else {
      body += `<g>${g}</g>`;
    }

    // Compact Unit Key table on floor-plan sheets when any unit fell back to short code / number
    if (unitKeyRows.length) {
      const wide = unitKeyRows.some((r) => String(r.typeLabel).length > 12) ? 16 : 0;   // room for "Bedroom 12.8×9.3"
      const kw = 68 + wide;
      const rowH = 3.8;
      const maxK = Math.min(unitKeyRows.length, Math.floor((drawH - 18) / rowH));
      const kh = 6.5 + maxK * rowH;
      // the key goes in the corner of the sheet where it covers the least of the drawing
      const full = v.prims.filter((p) => p.t !== 'text' && ['wallExt', 'outline', 'gridBubble', 'dim'].includes(p.cls)).flatMap((p) => (p.t === 'poly' ? p.pts : p.shape.outer)).map((q) => [X(q[0]), Y(q[1])]);
      const corners = [[v.box.x + 1.5, v.box.y + 1.5], [v.box.x + v.box.w - kw - 1.5, v.box.y + 1.5], [v.box.x + v.box.w - kw - 1.5, v.box.y + drawH - kh - 1], [v.box.x + 1.5, v.box.y + drawH - kh - 1]];
      const covers = ([x, y]) => full.filter((q) => q[0] > x - 1 && q[0] < x + kw + 1 && q[1] > y - 1 && q[1] < y + kh + 1).length;
      const [kx, ky] = corners.reduce((p, q) => (covers(q) < covers(p) ? q : p));
      let kt = `<g><rect x="${kx}" y="${ky}" width="${kw}" height="${kh}" fill="#ffffff" fill-opacity="0.95" stroke="#334155" stroke-width=".25"/>`;
      kt += `<rect x="${kx}" y="${ky}" width="${kw}" height="5.2" fill="#f1f5f9"/>`;
      kt += `<text x="${kx + 2}" y="${ky + 3.4}" font-size="2.5" font-weight="700" fill="#0f172a">UNIT KEY</text>`;
      kt += `<text x="${kx + 18}" y="${ky + 3.4}" font-size="2.2" font-weight="700" fill="#475569">ID</text>`;
      kt += `<text x="${kx + 43}" y="${ky + 3.4}" font-size="2.2" font-weight="700" fill="#475569">Type</text>`;
      kt += `<text x="${kx + kw - 2}" y="${ky + 3.4}" font-size="2.2" font-weight="700" text-anchor="end" fill="#475569">NIA</text>`;
      unitKeyRows.slice(0, maxK).forEach((kr, ri) => {
        const ry = ky + 8.4 + ri * rowH;
        kt += `<text x="${kx + 2}" y="${ry}" font-size="2.3" font-weight="700" fill="#111">${esc(kr.num)}</text>`;
        kt += `<text x="${kx + 18}" y="${ry}" font-size="2.2" fill="#1e293b">${esc(kr.unitId)}</text>`;
        kt += `<text x="${kx + 43}" y="${ry}" font-size="2.2" fill="#334155">${esc(kr.typeLabel)}</text>`;
        kt += `<text x="${kx + kw - 2}" y="${ry}" font-size="2.2" text-anchor="end" fill="#334155">${N(kr.nia, 1)} m² int.</text>`;
      });
      kt += '</g>';
      body += kt;
    }

    // View title on line 1; scale text + scale bar on line 2 (guaranteed zero overlap)
    body += `<text x="${v.box.x}" y="${(hdr.titleY + 1.1).toFixed(2)}" font-size="3.2" font-weight="700" fill="#111">${esc(v.title)}</text>`;
    body += `<text x="${v.box.x}" y="${(hdr.scaleY + 0.9).toFixed(2)}" font-size="2.5" fill="#555">Scale 1:${v.scale} at ${PAPER.name}</text>`;
    if (v.plan) body += northArrow(v.box.x + v.box.w - 7, v.box.y + v.box.h - 6, v.north) + scaleBar(hdr.barX, hdr.scaleY + 0.4, v.scale);
    // notes, set between the title and the north arrow
    const nx0 = Math.max(hdr.titleBox.x1, hdr.scaleBarBox?.x1 || hdr.scaleTextBox.x1) + 8, nx1 = v.box.x + v.box.w - (v.plan ? 15 : 0), rows = wrapNotes(v.notes || [], nx1 - nx0);
    rows.forEach((r, i) => { body += `<text x="${nx1.toFixed(2)}" y="${(v.box.y + v.box.h - 1.2 - (rows.length - 1 - i) * 2.9 + 0.8).toFixed(2)}" font-size="2.1" text-anchor="end" fill="#555">${esc(r)}</text>`; });
  });
  if (sh.extra.cover) body += coverBody(project, D, sh.opts, AREA, sh.extra.roomChecks);
  if (sh.extra.sheetList) body += sheetListBody(sh, AREA);
  if (sh.extra.areaSchedule) body += areaScheduleBody(sh, AREA);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAPER.w} ${PAPER.h}" width="${PAPER.w}mm" height="${PAPER.h}mm" font-family="Arial, Helvetica, sans-serif">
    ${defs ? `<defs>${defs}</defs>` : ''}
    <rect x="0" y="0" width="${PAPER.w}" height="${PAPER.h}" fill="#fff"/>
    <rect x="${PAPER.margin}" y="${PAPER.margin}" width="${PAPER.w - 2 * PAPER.margin}" height="${PAPER.h - 2 * PAPER.margin}" fill="none" stroke="#111" stroke-width=".5"/>
    ${body}${titleBlock(sh)}</svg>`;
}

/** Notes in lines of at most w paper millimetres, four lines at most. */
function wrapNotes(notes, w) {
  const out = [], max = Math.max(20, Math.floor(w / (2.1 * 0.5)));
  for (const n of notes) { let line = ''; for (const word of String(n).split(' ')) { if (line && line.length + word.length + 1 > max) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word; } if (line) out.push(line); }
  return out.slice(0, 4);
}

function northArrow(x, y, turn = 0) {
  // a plan turned by `turn` radians (anticlockwise model axes) has north that far clockwise of up on paper
  const deg = (turn * 180) / Math.PI;
  return `<g${Math.abs(deg) > 0.05 ? ` transform="rotate(${deg.toFixed(1)} ${x} ${y})"` : ''}><path d="M${x},${y - 4} L${x + 2.4},${y + 4} L${x},${y + 2.4} L${x - 2.4},${y + 4}Z" fill="#111"/><text x="${x}" y="${y - 5}" font-size="2.8" text-anchor="middle" font-weight="700">N</text></g>`;
}
function scaleBar(x, y, scale) {
  const m = scale <= 100 ? 5 : scale <= 200 ? 10 : scale <= 500 ? 20 : scale <= 1000 ? 50 : 100, len = (m * 1000) / scale;
  return `<g><rect x="${x}" y="${y - 2}" width="${len / 2}" height="1.4" fill="#111"/><rect x="${x + len / 2}" y="${y - 2}" width="${len / 2}" height="1.4" fill="#fff" stroke="#111" stroke-width=".2"/><text x="${x}" y="${y - 3}" font-size="2.5">0</text><text x="${x + len}" y="${y - 3}" font-size="2.5" text-anchor="end">${m} m</text></g>`;
}

function titleBlock(sh) {
  const PAPER = sh.paper || paperConfig('A3');
  const tb = resolveTitleBlock(sh);
  const x = PAPER.titleX, w = PAPER.titleW, topY = PAPER.margin, botY = PAPER.h - PAPER.margin;
  const pad = 4;
  // Revision table positioned in middle of title block (4 rows, empty rows stay blank)
  const revTop = Math.max(topY + 62, botY - 134);
  const revRowH = 6.2;
  const maxRevRows = 4;
  let revSvg = `<line x1="${x}" y1="${revTop}" x2="${x + w}" y2="${revTop}" stroke="#111" stroke-width=".3"/>
    <text x="${x + pad}" y="${revTop + 4.5}" font-size="2.5" font-weight="700" fill="#334155">REVISIONS</text>
    <line x1="${x}" y1="${revTop + 6.5}" x2="${x + w}" y2="${revTop + 6.5}" stroke="#94a3b8" stroke-width=".2"/>
    <text x="${x + 3}" y="${revTop + 10.5}" font-size="2.2" fill="#555">Rev</text>
    <text x="${x + 14}" y="${revTop + 10.5}" font-size="2.2" fill="#555">Date</text>
    <text x="${x + 34}" y="${revTop + 10.5}" font-size="2.2" fill="#555">Description</text>
    <text x="${x + w - 3}" y="${revTop + 10.5}" font-size="2.2" fill="#555" text-anchor="end">By</text>`;
  for (let i = 0; i < maxRevRows; i++) {
    const ry = revTop + 12.5 + i * revRowH;
    const row = tb.revisions[i] || null;
    revSvg += `<line x1="${x}" y1="${ry}" x2="${x + w}" y2="${ry}" stroke="#cbd5e1" stroke-width=".18"/>`;
    if (row) {
      revSvg += `<text x="${x + 3}" y="${ry + 4.2}" font-size="2.2">${esc(row.rev || '')}</text>
        <text x="${x + 14}" y="${ry + 4.2}" font-size="2.2">${esc(row.date || '')}</text>
        <text x="${x + 34}" y="${ry + 4.2}" font-size="2.2">${esc(String(row.desc || '').slice(0, 18))}</text>
        <text x="${x + w - 3}" y="${ry + 4.2}" font-size="2.2" text-anchor="end">${esc(row.by || '')}</text>`;
    }
  }
  const revBot = revTop + 12.5 + maxRevRows * revRowH;
  revSvg += `<line x1="${x}" y1="${revBot}" x2="${x + w}" y2="${revBot}" stroke="#111" stroke-width=".3"/>`;

  const infoTop = botY - 82;
  return `<g font-size="2.6">
    <line x1="${x}" y1="${topY}" x2="${x}" y2="${botY}" stroke="#111" stroke-width=".4"/>
    <text x="${x + pad}" y="${topY + 10}" font-size="${Math.min(4.6, (w - 2 * pad) / Math.max(1, tb.projectName.length * 0.6)).toFixed(2)}" font-weight="700">${esc(tb.projectName)}</text>
    <text x="${x + pad}" y="${topY + 16}" fill="#555">${esc(tb.address.slice(0, 60))}</text>
    ${tb.client ? `<text x="${x + pad}" y="${topY + 22}" fill="#555">Client: ${esc(tb.client)}</text>` : ''}
    <text x="${x + pad}" y="${topY + 28}" fill="#555">Design: ${esc(tb.altName)}</text>
    ${tb.authorityRef ? `<text x="${x + pad}" y="${topY + 34}" fill="#555">Ref: ${esc(tb.authorityRef)}</text>` : ''}
    ${revSvg}
    <line x1="${x}" y1="${infoTop}" x2="${x + w}" y2="${infoTop}" stroke="#111" stroke-width=".3"/>
    <text x="${x + pad}" y="${infoTop + 6}" font-size="2.3" fill="#555">Drawing Title</text>
    <text x="${x + pad}" y="${infoTop + 12}" font-size="3.4" font-weight="700">${esc(tb.drawingTitle)}</text>
    <line x1="${x}" y1="${infoTop + 17}" x2="${x + w}" y2="${infoTop + 17}" stroke="#cbd5e1" stroke-width=".2"/>
    <text x="${x + pad}" y="${infoTop + 23}" font-size="2.3" fill="#555">Status</text>
    <text x="${x + pad}" y="${infoTop + 28}" font-size="2.6">${esc(tb.status)}</text>
    <line x1="${x}" y1="${infoTop + 32}" x2="${x + w}" y2="${infoTop + 32}" stroke="#cbd5e1" stroke-width=".2"/>
    <text x="${x + pad}" y="${infoTop + 38}" font-size="2.3" fill="#555">Scale</text>
    <text x="${x + pad}" y="${infoTop + 43}" font-size="2.6">${esc(tb.scale)}</text>
    <text x="${x + w / 2 + 2}" y="${infoTop + 38}" font-size="2.3" fill="#555">Paper</text>
    <text x="${x + w / 2 + 2}" y="${infoTop + 43}" font-size="2.6">${esc(tb.paper)}</text>
    <line x1="${x}" y1="${infoTop + 47}" x2="${x + w}" y2="${infoTop + 47}" stroke="#cbd5e1" stroke-width=".2"/>
    <text x="${x + pad}" y="${infoTop + 53}" font-size="2.3" fill="#555">Drawn by</text>
    <text x="${x + pad}" y="${infoTop + 58}" font-size="2.6">${esc(tb.drawnBy)}</text>
    <text x="${x + w / 2 + 2}" y="${infoTop + 53}" font-size="2.3" fill="#555">Date</text>
    <text x="${x + w / 2 + 2}" y="${infoTop + 58}" font-size="2.6">${esc(tb.date)}</text>
    <line x1="${x}" y1="${infoTop + 62}" x2="${x + w}" y2="${infoTop + 62}" stroke="#111" stroke-width=".3"/>
    <text x="${x + pad}" y="${infoTop + 68}" font-size="2.3" fill="#555">Rev</text>
    <text x="${x + pad}" y="${infoTop + 76}" font-size="4.4" font-weight="700">${esc(tb.revision)}</text>
    <text x="${x + w - pad}" y="${infoTop + 68}" font-size="2.3" fill="#555" text-anchor="end">Drawing No.</text>
    <text x="${x + w - pad}" y="${infoTop + 77}" font-size="6.8" font-weight="700" text-anchor="end">${esc(tb.drawingNumber)}</text>
  </g>`;
}

function sheetListBody(sh, AREA) {
  const tb = resolveTitleBlock(sh);
  const rows = sh.extra.sheetListRows || [];
  let s = `<text x="${AREA.x}" y="${AREA.y + 10}" font-size="6.5" font-weight="700">DRAWING REGISTER — SHEET LIST</text>
    <text x="${AREA.x}" y="${AREA.y + 17}" font-size="3.0" fill="#555">${esc(tb.projectName)}${tb.altName ? ` · ${esc(tb.altName)}` : ''} · ${rows.length} sheets (${esc(sh.paper.name)})</text>`;
  const y0 = AREA.y + 28;
  const cols = [
    { label: 'Sheet No.', x: AREA.x, anchor: 'start' },
    { label: 'Drawing Title', x: AREA.x + 28, anchor: 'start' },
    { label: 'Scale', x: AREA.x + AREA.w - 92, anchor: 'start' },
    { label: 'Size', x: AREA.x + AREA.w - 64, anchor: 'start' },
    { label: 'Rev', x: AREA.x + AREA.w - 46, anchor: 'start' },
    { label: 'Status', x: AREA.x + AREA.w, anchor: 'end' },
  ];
  s += `<rect x="${AREA.x}" y="${y0 - 5}" width="${AREA.w}" height="7.5" fill="#f1f5f9"/>`;
  for (const col of cols) s += `<text x="${col.x}" y="${y0}" font-size="2.8" font-weight="700" text-anchor="${col.anchor}">${esc(col.label)}</text>`;
  s += `<line x1="${AREA.x}" y1="${y0 + 2.5}" x2="${AREA.x + AREA.w}" y2="${y0 + 2.5}" stroke="#111" stroke-width=".35"/>`;
  const rowH = Math.min(7.5, Math.max(5.4, (AREA.h - 46) / Math.max(1, rows.length)));
  rows.forEach((r, i) => {
    const y = y0 + 8 + i * rowH;
    s += `<text x="${cols[0].x}" y="${y}" font-size="2.7" font-weight="700">${esc(r.num)}</text>
      <text x="${cols[1].x}" y="${y}" font-size="2.7">${esc(r.title)}</text>
      <text x="${cols[2].x}" y="${y}" font-size="2.6" fill="#475569">${esc(r.scale)}</text>
      <text x="${cols[3].x}" y="${y}" font-size="2.6" fill="#475569">${esc(r.paper)}</text>
      <text x="${cols[4].x}" y="${y}" font-size="2.6">${esc(tb.revision)}</text>
      <text x="${cols[5].x}" y="${y}" font-size="2.5" fill="#475569" text-anchor="end">${esc(tb.status)}</text>
      <line x1="${AREA.x}" y1="${y + 2.2}" x2="${AREA.x + AREA.w}" y2="${y + 2.2}" stroke="#e2e8f0" stroke-width=".2"/>`;
  });
  return s;
}

function areaScheduleBody(sh, AREA) {
  const sched = sh.extra.areaSchedule || areaScheduleData(sh.D);
  const tb = resolveTitleBlock(sh);
  let s = `<text x="${AREA.x}" y="${AREA.y + 10}" font-size="6.5" font-weight="700">AREA &amp; ACCOMMODATION SCHEDULE</text>
    <text x="${AREA.x}" y="${AREA.y + 17}" font-size="3.0" fill="#555">${esc(tb.projectName)}${tb.altName ? ` · ${esc(tb.altName)}` : ''} · Figures directly from ArchiTwin Concept model</text>`;
  const y0 = AREA.y + 28;
  const W = AREA.w;
  const cols = [
    { label: 'Level', x: AREA.x, anchor: 'start' },
    { label: 'Elev (m)', x: AREA.x + W * 0.11, anchor: 'end' },
    { label: 'Uses', x: AREA.x + W * 0.13, anchor: 'start' },
    { label: 'GFA (m²)', x: AREA.x + W * 0.38, anchor: 'end' },
    { label: 'GIA (m²)', x: AREA.x + W * 0.48, anchor: 'end' },
    { label: 'NIA (m²)', x: AREA.x + W * 0.58, anchor: 'end' },
    { label: 'Eff %', x: AREA.x + W * 0.65, anchor: 'end' },
    { label: 'St', x: AREA.x + W * 0.71, anchor: 'end' },
    { label: '1B', x: AREA.x + W * 0.77, anchor: 'end' },
    { label: '2B', x: AREA.x + W * 0.83, anchor: 'end' },
    { label: '3B', x: AREA.x + W * 0.89, anchor: 'end' },
    { label: '4B', x: AREA.x + W * 0.94, anchor: 'end' },
    { label: 'Homes', x: AREA.x + W, anchor: 'end' },
  ];
  s += `<rect x="${AREA.x}" y="${y0 - 5}" width="${W}" height="7.5" fill="#f1f5f9"/>`;
  for (const col of cols) s += `<text x="${col.x}" y="${y0}" font-size="2.6" font-weight="700" text-anchor="${col.anchor}">${esc(col.label)}</text>`;
  s += `<line x1="${AREA.x}" y1="${y0 + 2.5}" x2="${AREA.x + W}" y2="${y0 + 2.5}" stroke="#111" stroke-width=".35"/>`;

  const maxRows = Math.min(sched.rows.length, Math.floor((AREA.h - 56) / 5.4));
  const rowH = Math.min(6.6, Math.max(5.0, (AREA.h - 56) / Math.max(1, maxRows + 1)));
  sched.rows.slice(0, maxRows).forEach((r, i) => {
    const y = y0 + 7.5 + i * rowH;
    const vals = [
      r.level, `+${N(r.elevation, 2)}`, r.uses.slice(0, 26),
      N(r.gfa, 1), N(r.gia, 1), N(r.nia, 1), `${N(r.efficiency, 1)}%`,
      String(r.mix.studio || 0), String(r.mix.b1 || 0), String(r.mix.b2 || 0), String(r.mix.b3 || 0), String(r.mix.b4 || 0), String(r.units),
    ];
    vals.forEach((v, ci) => {
      s += `<text x="${cols[ci].x}" y="${y}" font-size="2.5" text-anchor="${cols[ci].anchor}">${esc(v)}</text>`;
    });
    s += `<line x1="${AREA.x}" y1="${y + 2}" x2="${AREA.x + W}" y2="${y + 2}" stroke="#e2e8f0" stroke-width=".18"/>`;
  });

  // Totals row (strictly equal to metrics.js totals)
  const ty = y0 + 9 + maxRows * rowH;
  const T = sched.totals;
  s += `<rect x="${AREA.x}" y="${ty - 4.5}" width="${W}" height="7.5" fill="#e2e8f0"/>
    <line x1="${AREA.x}" y1="${ty - 4.5}" x2="${AREA.x + W}" y2="${ty - 4.5}" stroke="#111" stroke-width=".35"/>`;
  const tVals = [
    'TOTAL', '', `${sched.rows.length} levels`,
    N(T.gfa, 1), N(T.gia, 1), N(T.nia, 1), `${N(T.efficiency, 1)}%`,
    String(T.mix.studio || 0), String(T.mix.b1 || 0), String(T.mix.b2 || 0), String(T.mix.b3 || 0), String(T.mix.b4 || 0), String(T.units),
  ];
  tVals.forEach((v, ci) => {
    s += `<text x="${cols[ci].x}" y="${ty}" font-size="2.7" font-weight="700" text-anchor="${cols[ci].anchor}">${esc(v)}</text>`;
  });

  // Room-size and furniture results are design checks: they belong in the checks list, not on the drawings
  if (sh.extra?.roomChecks?.homes && ty + 12 < AREA.y + AREA.h) s += `<text x="${AREA.x}" y="${ty + 10}" font-size="2.5" fill="#334155">Room-size and furniture results are in the checks list on sheet A-000.</text>`;
  return s;
}

/** Homes checked and homes with a room below size or its furniture. Floors that share a layout are worked out once. */
function roomResult(D) {
  const once = new Map();
  let homes = 0, failed = 0;
  for (const x of D.masses) for (let k = 0; k < x.m.floors; k++) {
    if (floorUse(x.m, k) !== 'residential') continue;
    const L = floorLayout(x, k);
    if (L.house && k) continue;          // a house is one home, looked at once
    if (!once.has(L)) { const r = analyzeDesignRooms({ masses: [{ m: { name: x.m.name, use: 'residential', floors: 1 }, floorData: [{ layout: L }] }] }, null); once.set(L, [r.totals.units, r.units.filter((u) => u.status === 'fail').length]); }
    homes += once.get(L)[0]; failed += once.get(L)[1];
  }
  return { homes, failed };
}
/** The room-size and furniture result as one line of the checks list; null when there is nothing to check or the list has it. */
export function roomCheckRow(D, rc) {
  if (!rc?.homes || (D.checks || []).some((c) => /room sizes|furniture/i.test(c.rule))) return null;
  const n = rc.failed;
  return { group: 'Homes', rule: 'Room sizes and furniture', value: n ? `${n} of ${rc.homes} homes to review` : `${rc.homes} homes checked`, status: n ? 'fail' : 'ok' };
}

function coverBody(project, D, opts, AREA, roomChecks = null) {
  const rows = [
    ...(D.plotHolesArea > 0
      ? [
          ['Plot area (gross)', `${N(D.plotArea)} m²`],
          ['Plot area (net, excl. holes)', `${N(D.plotNetArea)} m²`],
          ['FAR / coverage basis', 'Gross plot area (holes excluded from buildable area)'],
        ]
      : [['Plot area', `${N(D.plotArea)} m²`]]),
    ['Gross floor area (GFA)', `${N(D.gfa)} m²`], ['GIA estimate', `${N(D.gia)} m²`], ['Net internal area (NIA)', `${N(D.nia)} m²`],
    ['Efficiency', `${N(100 * D.efficiency, 1)}%`], ['Floor area ratio', N(D.far, 2)], ['Site coverage', `${N(D.coverage, 1)}%`],
    ['Height / storeys', `${N(D.height, 1)} m / ${D.storeys}`], ['Homes', N(D.units)], ['Average home', `${N(D.avgUnit)} m²`],
    ['Parking required / provided', `${N(D.parking.required)} / ${N(D.parking.provided)}`], ['Open space', `${N(D.openSpace, 1)}%`],
    ...(D.earth ? [['Platform level', `+${N(D.platform, 2)} m ASL`], ['Cut / fill', `${N(D.earth.cut)} / ${N(D.earth.fill)} m³`]] : []),
  ];
  const imgW = Math.min(190, AREA.w * 0.56), imgH = imgW * 0.66;
  const tx = AREA.x + imgW + 10, tw = AREA.w - imgW - 10;
  let s = `<text x="${AREA.x}" y="${AREA.y + 10}" font-size="8" font-weight="700">${esc(project.name)}</text>
    <text x="${AREA.x}" y="${AREA.y + 18}" font-size="3.6" fill="#555">${esc(opts.altName || '')} · Concept design set</text>`;
  if (opts.image) s += `<image href="${opts.image}" x="${AREA.x}" y="${AREA.y + 26}" width="${imgW}" height="${imgH}" preserveAspectRatio="xMidYMid slice"/><rect x="${AREA.x}" y="${AREA.y + 26}" width="${imgW}" height="${imgH}" fill="none" stroke="#ccc" stroke-width=".3"/>`;
  s += `<text x="${tx}" y="${AREA.y + 30}" font-size="3.6" font-weight="700">Key figures</text>`;
  rows.forEach((r, i) => { const y = AREA.y + 38 + i * 6.2; s += `<text x="${tx}" y="${y}" font-size="2.8" fill="#555">${esc(r[0])}</text><text x="${tx + tw}" y="${y}" font-size="2.8" text-anchor="end" font-weight="700">${esc(r[1])}</text><line x1="${tx}" y1="${y + 2}" x2="${tx + tw}" y2="${y + 2}" stroke="#e5e5e5" stroke-width=".2"/>`; });
  const mixY = AREA.y + Math.max(160, imgH + 38);
  s += `<text x="${AREA.x}" y="${mixY}" font-size="3.6" font-weight="700">Unit mix</text>`;
  const tot = Object.values(D.mix).reduce((a, b) => a + b, 0) || 1;
  UNIT_TYPES.forEach((t, i) => { const n = D.mix[t.key] || 0, y = mixY + 7 + i * 6; s += `<rect x="${AREA.x}" y="${y - 3}" width="3.4" height="3.4" fill="${t.css}"/><text x="${AREA.x + 6}" y="${y}" font-size="2.8">${t.label}</text><text x="${AREA.x + 60}" y="${y}" font-size="2.8" text-anchor="end">${n} (${N((100 * n) / tot)}%)</text>`; });
  s += `<text x="${tx}" y="${mixY}" font-size="3.6" font-weight="700">Checks</text>`;
  const order = { fail: 0, stale: 1, unverified: 1 }, all = [...D.checks, roomCheckRow(D, roomChecks)].filter(Boolean), listed = all.map((c, i) => [c, i]).sort((p, q) => (order[p[0].status] ?? 2) - (order[q[0].status] ?? 2) || p[1] - q[1]).map((p) => p[0]);
  if (listed.length > 15) s += `<text x="${tx + tw}" y="${mixY}" font-size="2.6" text-anchor="end" fill="#555">${listed.filter((c) => c.status === 'fail').length} not met of ${listed.length}, first 15 shown</text>`;
  listed.slice(0, 15).forEach((c, i) => { const y = mixY + 7 + i * 5.6; const col = c.status === 'ok' ? '#1f9d55' : c.status === 'fail' ? '#d63b3b' : c.status === 'unverified' ? '#d08a00' : '#999'; s += `<circle cx="${tx + 1.4}" cy="${y - 1}" r="1.3" fill="${col}"/><text x="${tx + 5}" y="${y}" font-size="2.6">${esc(c.rule)}</text><text x="${tx + tw}" y="${y}" font-size="2.6" text-anchor="end" fill="#555">${esc(c.value)}</text>`; });
  return s;
}

// ------------------------------------------------------------------ DXF (model units: metres)
function dxfTable(dx, ox, title, headers, rows, colWidths) {
  const schedLayer = dx.layer(...LAYER.schedule);
  const titleLayer = dx.layer(...LAYER.title);
  const totalW = colWidths.reduce((a, b) => a + b, 0);
  const rowH = 3.2;
  const totalH = (rows.length + 2) * rowH + 6;
  const topY = totalH;

  // Outer CAD frame & table title
  dx.poly([[ox - 2, -2], [ox + totalW + 2, -2], [ox + totalW + 2, topY + 5], [ox - 2, topY + 5]], true, titleLayer);
  dx.text(ox, topY + 1.2, title, 2.2, titleLayer);

  // Header row
  const hdrY = topY - rowH;
  dx.line([ox, hdrY + rowH - 0.6], [ox + totalW, hdrY + rowH - 0.6], schedLayer);
  dx.line([ox, hdrY - 0.6], [ox + totalW, hdrY - 0.6], schedLayer);
  let cx = ox;
  headers.forEach((h, i) => {
    dx.text(cx + 0.6, hdrY, h, 1.5, schedLayer);
    cx += colWidths[i];
  });

  // Data rows
  rows.forEach((row, ri) => {
    const ry = hdrY - (ri + 1) * rowH;
    let rx = ox;
    row.forEach((cell, ci) => {
      dx.text(rx + 0.6, ry, String(cell ?? ''), 1.3, schedLayer);
      rx += colWidths[ci];
    });
    dx.line([ox, ry - 0.6], [ox + totalW, ry - 0.6], schedLayer);
  });
  return totalW;
}

export function sheetsDXF(sheets) {
  const dx = new DXF();
  const titleLayer = dx.layer(...LAYER.title);
  let ox = 0;
  for (const sh of sheets) {
    // 1. Drawing Register (Sheet List A010)
    if (sh.extra?.sheetList && Array.isArray(sh.extra.sheetListRows)) {
      const tb = resolveTitleBlock(sh);
      const rows = sh.extra.sheetListRows.map((r) => [r.num, r.title, r.scale, r.paper, tb.revision, tb.status]);
      const w = dxfTable(dx, ox, `${sh.num} DRAWING REGISTER — SHEET LIST`, ['No.', 'Drawing Title', 'Scale', 'Paper', 'Rev', 'Status'], rows, [14, 48, 16, 12, 10, 26]);
      ox += w + 30;
      continue;
    }

    // 2. Area & Accommodation Schedule (A-020)
    if (sh.extra?.areaSchedule) {
      const sched = (typeof sh.extra.areaSchedule === 'object' && sh.extra.areaSchedule) ? sh.extra.areaSchedule : areaScheduleData(sh.D);
      const T = sched.totals;
      const rows = [
        ...sched.rows.map((r) => [
          r.level, `+${N(r.elevation, 2)}`, r.uses.slice(0, 24),
          N(r.gfa, 1), N(r.gia, 1), N(r.nia, 1), `${N(r.efficiency, 1)}%`,
          String(r.mix.studio || 0), String(r.mix.b1 || 0), String(r.mix.b2 || 0), String(r.mix.b3 || 0), String(r.mix.b4 || 0), String(r.units),
        ]),
        [
          'TOTAL', '', `${sched.rows.length} levels`,
          N(T.gfa, 1), N(T.gia, 1), N(T.nia, 1), `${N(T.efficiency, 1)}%`,
          String(T.mix.studio || 0), String(T.mix.b1 || 0), String(T.mix.b2 || 0), String(T.mix.b3 || 0), String(T.mix.b4 || 0), String(T.units),
        ],
      ];
      const w = dxfTable(
        dx, ox, `${sh.num} AREA & ACCOMMODATION SCHEDULE`,
        ['Level', 'Elev(m)', 'Uses', 'GFA', 'GIA', 'NIA', 'Eff%', 'St', '1B', '2B', '3B', '4B', 'Homes'],
        rows,
        [14, 12, 34, 14, 14, 14, 10, 7, 7, 7, 7, 7, 10]
      );
      ox += w + 30;
      continue;
    }

    // 3. Plan, Elevation, Section & Furnished Unit Views (real-world metres)
    for (const v of sh.views || []) {
      const b = v.bbox, sx = ox - b.x0, sy = -b.y0;
      // Viewport frame & title/scale block
      dx.poly([[ox - 2, -2], [ox + b.w + 2, -2], [ox + b.w + 2, b.h + 10], [ox - 2, b.h + 10]], true, titleLayer);
      dx.text(ox, b.h + 5.5, `${sh.num} ${v.title} (Scale 1:${v.scale})`, 2.2, titleLayer);
      (v.notes || []).forEach((n, i) => dx.text(ox, -4.5 - i * 0.0035 * v.scale, n, (2.1 * v.scale) / 1000, dx.layer(...LAYER.text)));
      for (const p of v.prims) {
        const [ln, col] = LAYER[p.cls] || LAYER.text;
        if (p.t === 'poly') dx.poly(p.pts.map((q) => [q[0] + sx, q[1] + sy]), p.closed, dx.layer(ln, col));
        else if (p.t === 'path') for (const r of [p.shape.outer, ...(p.shape.holes || [])]) dx.poly(r.map((q) => [q[0] + sx, q[1] + sy]), true, dx.layer(ln, col));
        else if (p.t === 'text') {
          const textLayer = p.cls === 'dim' ? LAYER.dim : LAYER.text;
          dx.text(p.p[0] + sx, p.p[1] + sy - (p.dy ? (p.dy * v.scale) / 1000 : 0), p.s, (p.size * v.scale) / 1000, dx.layer(...textLayer), p.rot ? (p.rot * 180) / Math.PI : 0, p.anchor === 'start' ? 0 : p.anchor === 'end' ? 2 : 1, 2);
        }
      }
      ox += b.w + 30;
    }
  }
  return dx.toString();
}
