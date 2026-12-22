import { buildingGrid } from './structure.js';
import { roomsForUnit, wallFrame, largestRect, trimSpurs } from './apartment-rooms.js';
import { checkRoom, furniturePrims, analyzeDesignRooms } from './furniture.js';
import { floorBase, bodyHeight, storeyHeight, buildingParts, roofFrame, roofElevation, detailsOf, floorUse, floorIndex, floorLayout } from './parametric.js';
// Automatic drawings: numbered A3 / A1 sheets (cover, sheet list, area schedule, site plan, parking,
// floor plans, elevations, sections, typical unit plans) as SVG for viewing / PDF export, and DXF in real-world metres.
import * as P from './poly.js';
import { USES, UNIT_TYPES, massTop } from './model.js';
import { unitLabel } from './layout.js';
import { DXF } from './dxf.js';
import { contours, heightAt, baseOf } from './terrain.js';
import { H, N } from './util.js';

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

const SCALES = [50, 100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000];
const PLAN_SCALES = [100, 200, 250, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000];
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
  unit: 'stroke:#333;stroke-width:.18',
  room: 'fill:none;stroke:#666;stroke-width:.12',
  bayLost: 'stroke:#c0392b;stroke-width:.12;stroke-dasharray:.5 .3',
  balcony: 'stroke:#65a30d;stroke-width:.08;stroke-dasharray:.6 .4',
  lobby: 'stroke:#3b82f6;stroke-width:.12',
  core: 'fill:#5a5a5a;stroke:#222;stroke-width:.3',
  corr: 'fill:#ececec;stroke:#a0a0a0;stroke-width:.12',
  face: 'fill:#fff;stroke:#222;stroke-width:.25',
  faceCtx: 'fill:#f3f3f3;stroke:#aaa;stroke-width:.15',
  floor: 'fill:none;stroke:#8a8a8a;stroke-width:.1',
  win: 'fill:#d6e6f3;stroke:#6f8fac;stroke-width:.08',
  cut: 'fill:#2b2b2b;stroke:#000;stroke-width:.35',
  slab: 'fill:none;stroke:#fff;stroke-width:.18',
  ground: 'fill:none;stroke:#000;stroke-width:.7',
  basement: 'fill:#f1f1f1;stroke:#555;stroke-width:.2;stroke-dasharray:1.5 1',
  bay: 'fill:none;stroke:#7a7a7a;stroke-width:.12',
  aisle: 'fill:#f3f3f3;stroke:none',
  ramp: 'fill:#d9d9d9;stroke:#555;stroke-width:.2',
  cutline: 'fill:none;stroke:#d63b3b;stroke-width:.3;stroke-dasharray:4 1 1 1',
  grid: 'fill:none;stroke:#5b8fd6;stroke-width:.12;stroke-dasharray:3 1 .5 1',
  dim: 'fill:none;stroke:#2b3a4a;stroke-width:.14',
  dimExt: 'fill:none;stroke:#6b7c8f;stroke-width:.1',
  furn: 'fill:#ffffff;fill-opacity:.75;stroke:#475569;stroke-width:.14',
  furnClr: 'fill:none;stroke:#94a3b8;stroke-width:.1;stroke-dasharray:.9 .7',
  roomFail: 'fill:none;stroke:#dc2626;stroke-width:.32;stroke-dasharray:1.6 .9',
  contour: 'fill:none;stroke:#b4ab95;stroke-width:.12',
  contourMajor: 'fill:none;stroke:#9a8f75;stroke-width:.25',
  exground: 'fill:none;stroke:#7a6b4a;stroke-width:.35;stroke-dasharray:2 1',
};
const LAYER = { plot: ['A-SITE-PLOT', 1], setback: ['A-SITE-SETBACK', 2], ctx: ['A-CONTEXT', 8], road: ['A-ROADS', 9], green: ['A-GREEN', 3], water: ['A-WATER', 5],
  outline: ['A-WALL', 7], unit: ['A-AREA-UNITS', 30], room: ['A-AREA-ROOMS', 9], bayLost: ['A-PARK-BAYS-NOT-COUNTED', 1], balcony: ['A-AREA-BALCONY', 3], lobby: ['A-AREA-LOBBY', 5], core: ['A-CORE', 250], corr: ['A-CORRIDOR', 9], face: ['A-ELEV', 7], faceCtx: ['A-ELEV-CONTEXT', 8], floor: ['A-ELEV-FLOOR', 9],
  win: ['A-GLAZ', 4], cut: ['A-SECT-CUT', 7], slab: ['A-SECT-SLAB', 7], ground: ['A-GRND', 7], basement: ['A-BASEMENT', 8], bay: ['A-PARK-BAYS', 8], aisle: ['A-PARK-AISLE', 9],
  ramp: ['A-PARK-RAMP', 8], contour: ['C-TOPO-MINR', 9], contourMajor: ['C-TOPO-MAJR', 8], exground: ['C-TOPO-SECT', 8], cutline: ['A-SECT-LINE', 1], grid: ['S-GRID', 5], dim: ['A-DIMS', 7], dimExt: ['A-DIMS', 8], furn: ['A-FURN', 8], furnClr: ['A-FURN', 9], roomFail: ['A-ROOM-FAIL', 1], title: ['A-TITLE', 7], schedule: ['A-SCHEDULE', 7], text: ['A-TEXT', 7] };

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
    dimValue: exactM,
    ...dimMeta,
  });
  return exactM;
}

function gridLabelAlpha(i) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return i < letters.length ? letters[i] : `G${i + 1}`;
}

// ------------------------------------------------------------------ view builders (model units: metres)
function ringPrims(R, cls, extra = {}) { const o = []; for (const s of R) { o.push({ t: 'poly', pts: s.outer, closed: true, cls, ...extra }); for (const h of s.holes || []) o.push({ t: 'poly', pts: h, closed: true, cls, hole: true, ...extra }); } return o; }
const shapeFill = (s, cls, fill) => ({ t: 'path', shape: s, cls, fill });

function contextPrims(project) {
  const c = project.site.context || {}, o = [];
  (c.waters || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'water' }));
  (c.greens || []).forEach((r) => o.push({ t: 'poly', pts: r, closed: true, cls: 'green' }));
  (c.roads || []).forEach((rd) => P.strip(rd.pts, rd.width || 7).forEach((s) => o.push(shapeFill(s, 'road'))));
  (c.buildings || []).forEach((b) => o.push({ t: 'poly', pts: b.outer, closed: true, cls: 'ctx' }));
  return o;
}

function sitePlan(project, D) {
  const o = [...contextPrims(project)];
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
  const ms = [...D.masses].sort((a, b) => a.top - b.top);
  ms.forEach((x) => {
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', USES[x.m.use]?.css + '55'));
  });
  ms.forEach((x) => {
    const c = P.regionCentroid(x.m.shapes);
    o.push({ t: 'text', p: c, s: `${x.m.name || 'Building'} · ${x.storeys}F`, size: 2.6, bold: true });
    o.push({ t: 'text', p: [c[0], c[1]], s: `+${N(x.top, 2)} m`, size: 2.5, dy: 3.4 });
  });
  // Plot boundary dimensions on A-DIMS (SVG + DXF)
  const r = D.plot[0].outer, cc = P.centroid(r);
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 2) continue;
    let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if ((mx + nx - cc[0]) ** 2 + (my + ny - cc[1]) ** 2 < (mx - cc[0]) ** 2 + (my - cc[1]) ** 2) { nx = -nx; ny = -ny; }
    addDimension(o, a, b, 3.2, { normal: [nx, ny], color: '#b91c1c', size: 2.5, kind: 'plot' });
  }
  (project.site.context?.roads || []).filter((rd) => rd.name).slice(0, 12).forEach((rd) => {
    const m = rd.pts[Math.floor(rd.pts.length / 2)], n = rd.pts[Math.min(rd.pts.length - 1, Math.floor(rd.pts.length / 2) + 1)];
    o.push({ t: 'text', p: m, s: rd.name, size: 2.2, rot: Math.atan2(n[1] - m[1], n[0] - m[0]), color: '#777' });
  });
  return o;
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
    if (pts?.length >= 2) o.push({ t: 'poly', pts, closed: false, cls: 'cutline' }, { t: 'text', p: pts[0], s: `ENTRY (${e.kind}${e.valid ? '' : ' — blocked'})`, size: 2.5, bold: true });
  }
  const b = P.bbox(P.regionPts(D.plot));
  const lost = acc.stalls.filter((x) => x.status !== 'reachable');
  o.push({ t: 'text', p: [b.x0, b.y0 - 4], s: `${acc.bays} of ${acc.recorded} recorded bays reachable (green); ${lost.length} not counted (red). Entry: ${acc.entryStatus}.`, size: 2.5, bold: true });
  o.push({ t: 'text', p: [b.x0, b.y0 - 7.5], s: 'Plan-geometry connectivity only; swept paths, turning radii and the road connection are not verified.', size: 2.5 });
  return o;
}

function basementPlan(project, D, L = D.parking.layout) {
  const o = [];
  o.push(...ringPrims(D.plot, 'plot'));
  (L.islands || []).forEach((s) => o.push(shapeFill(s, 'green')));
  L.aisles.forEach((s) => o.push(shapeFill(s, 'aisle')));
  (L.accessAisles || []).forEach((s) => o.push({ t: 'path', shape: s, cls: 'bay', fill: '#dcecf9' }));
  L.bays.forEach((s, i) => {
    const kind = L.bayTags?.[i]?.kind;
    o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'bay', ...(kind === 'accessible' ? { fill: '#b8d7f4' } : kind === 'ev' ? { fill: '#cde9d1' } : {}) });
    if (kind === 'accessible' || kind === 'ev') o.push({ t: 'text', p: P.regionCentroid([s]), s: kind === 'accessible' ? 'AC' : 'EV', size: 2.0, rot: 0 });
  });
  L.ramp.forEach((s) => o.push(shapeFill(s, 'ramp')));
  (L.cores || []).forEach((s) => o.push(shapeFill(s, 'core')));
  o.push(...ringPrims(L.region, 'outline'));
  if (L.allocation?.accessibleTarget || L.allocation?.evTarget) {
    const b = P.bbox(P.regionPts(L.region).length ? P.regionPts(L.region) : [[0, 0]]);
    o.push({ t: 'text', p: [b.x0, b.y0 - 4], s: 'Concept bay provisions only; pedestrian routes and charger equipment not verified', size: 2.5, anchor: 'start', rot: 0 });
  }
  for (const route of L.pedestrianRoutes || []) {
    route.region.forEach((shape) => o.push({ t: 'path', shape, cls: 'bay', fill: route.passed ? '#cde9d1' : '#f6d0bc' }));
    o.push({ t: 'text', p: route.points.at(-1), s: (route.name || '') + ' PEDESTRIAN — ' + (route.passed ? 'PLAN CLEAR' : 'REVIEW'), size: 2.5, rot: 0 });
  }
  for (const entry of L.entries || (L.entry ? [L.entry] : [])) if (entry.points.length) o.push({ t: 'poly', pts: entry.points, closed: false, cls: 'cutline' }, { t: 'text', p: entry.points[0], s: (entry.name ? entry.name + ' · ' : '') + (entry.valid ? 'ENTRY' : 'ENTRY — REVIEW'), size: 2.5, rot: 0 });
  if (L.rampConnection) { o.push({ t: 'poly', pts: L.rampConnection.points, closed: false, cls: 'cutline' }, { t: 'text', p: L.rampConnection.points.at(-1), s: 'RAMP LINK', size: 2.5, rot: 0 }); }
  if (L.ramp.length) o.push({ t: 'text', p: P.regionCentroid(L.ramp), s: 'RAMP', size: 2.5, rot: 0 });
  return o;
}

/** Storey levels: one entry per floor height band, with the volumes present. */
export function levels(D) {
  const cuts = new Set([0]);
  for (const x of D.masses) for (let k = 0; k <= x.m.floors; k++) cuts.add(Math.round((floorBase(x.m, k)) * 100) / 100);
  const hs = [...cuts].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < hs.length - 1; i++) {
    const mid = (hs[i] + hs[i + 1]) / 2;
    const present = D.masses.filter((x) => mid > x.m.base && mid < x.m.base + bodyHeight(x.m));
    if (!present.length) continue;
    out.push({ h: hs[i], top: hs[i + 1], present, sig: present.map((x) => { const k = floorIndex(x.m, mid); return `${x.m.id}:${x.stairs?.length ? k : ''}:${floorUse(x.m, k)}:${storeyHeight(x.m, k)}:${(x.floorData?.[k]?.layout.units || []).map((u) => u.area.toFixed(1)).join(',')}:${x.floorData?.[k]?.layout.access?.automatic && k === 0 ? 'entry' : ''}:${JSON.stringify((x.m.doorPlan?.doors || []).filter((d) => d.floor === k).map(({ floor, ...d }) => d))}`; }).join(',') });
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

function resolveUnitRooms(u, L) {
  if (Array.isArray(u.rooms) && u.rooms.length) return u.rooms;
  if (!u.shape || !u.shape.length) return [];
  try {
    const access = [...(L.corridor || []), ...(L.cores || [])];
    const others = (L.units || []).filter((v) => v !== u).flatMap((v) => v.shape || []);
    const res = roomsForUnit(u, access, others);
    return res?.rooms || [];
  } catch {
    return [];
  }
}

const SHORT_TYPE = { studio: 'Stu', b1: '1B', b2: '2B', b3: '3B', b4: '4B', key: 'Key' };

function floorPlan(project, D, group, opts = {}) {
  const tierColors = opts?.unitTierColors || null;
  const o = [];
  // Mark plot & setback as contextOnly so floor-plan framing/scale fits the buildings on this level
  o.push(...ringPrims(D.plot, 'plot', { contextOnly: true }), ...ringPrims(D.buildable, 'setback', { contextOnly: true }));
  for (const x of D.masses) if (!group.present.includes(x)) for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'setback', contextOnly: true });
  let unitSeq = 0;
  for (const x of group.present) {
    const massIdx = D.masses.indexOf(x);
    const k = floorIndex(x.m, group.levels[0].h), L = floorLayout(x, k), use = floorUse(x.m, k);
    for (const s of x.m.shapes) o.push(shapeFill(s, 'outline', '#fafafa'));
    L.corridor.forEach((s) => o.push(shapeFill(s, 'corr')));
    (L.lobby || []).forEach((s) => o.push(shapeFill(s, 'lobby', '#eff6ff'), { t: 'text', p: P.centroid(s.outer), s: `LOBBY ${N(P.shapeArea(s), 1)} m²`, size: 2.5, bold: true }));
    L.units.forEach((u, uIdx) => {
      unitSeq += 1;
      const tierCol = tierColors ? tierColors.get(`${x.m.id}|${k}|${u.id}`) : null;
      for (const s of u.shape) o.push(shapeFill(s, 'unit', (tierCol || UCOL[u.type] || '#ddd') + 'aa'));
      for (const s of u.balcony || []) o.push(shapeFill(s, 'balcony', '#dce8d2'));
      const rooms = resolveUnitRooms(u, L);
      const uNia = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
      for (const rm of rooms) {
        const chk = checkRoom(rm, { unitArea: uNia });
        for (const s of rm.shape || []) o.push(shapeFill(s, 'room', 'none'));
        o.push(...furniturePrims(chk.furniture));
        if (chk.status === 'fail') {
          for (const s of rm.shape || []) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'roomFail' });
        }
      }
      const c = P.regionCentroid(u.shape);
      const ub = P.bbox(P.regionPts(u.shape));
      const uId = unitCode(massIdx, k, uIdx);
      const niaVal = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
      // a home of a fixed size is known by its size: module name and its two sides
      const sizeText = u.module ? `${u.module} ${N(u.length, 1)}×${N(u.width, 1)}` : null;
      const tFull = sizeText || unitLabel(u.type);
      const tShort = SHORT_TYPE[u.type] || tFull;
      // Short 2-line unit tag (unit code on line 1, type + NIA on line 2); falls back to key number + key table if unit is too small at sheet scale
      o.push({
        t: 'text', p: c, s: uId, size: 2.5, bold: true, tagKind: 'unit',
        unitSeq, unitId: uId, unitTypeLabel: tFull, unitShortType: tShort, unitNia: niaVal, unitBox: ub, unitSizeText: sizeText,
      });
      o.push({
        t: 'text', p: c, s: `${tShort} · ${N(niaVal, 1)} m²${u.areas ? ' int.' : ''}`, size: 2.5, dy: 3.0, tagKind: 'unit-area',
        unitSeq, unitId: uId,
      });
      // Room name + area tags where rooms are computed (collision-filtered at render time)
      for (const rm of rooms) {
        const ra = Number.isFinite(rm.area) ? rm.area : P.regionArea(rm.shape || []);
        if (ra >= 5 && rm.shape?.length) {
          const rc = P.regionCentroid(rm.shape);
          if (Math.hypot(rc[0] - c[0], rc[1] - c[1]) >= 2.2) {
            o.push({ t: 'text', p: rc, s: `${rm.label || rm.kind} ${N(ra, 1)} m²`, size: 2.5, color: '#475569', tagKind: 'room' });
          }
        }
      }
    });
    for (const b of buildingParts(x.m).doors.filter((b) => b.floor === k)) {
      const a = [Math.cos(b.angle) * b.w / 2, Math.sin(b.angle) * b.w / 2];
      o.push({ t: 'poly', pts: [[b.x - a[0], b.y - a[1]], [b.x + a[0], b.y + a[1]]], closed: false, cls: 'core' }, { t: 'text', p: [b.x, b.y], s: `Door ${N(b.w, 1)} m`, size: 2.5, dy: -2.6 });
    }
    if (L.access?.entryPoint) o.push({ t: 'text', p: L.access.entryPoint, s: 'ENTRY', size: 2.5, bold: true });
    L.cores.forEach((s) => o.push(shapeFill(s, 'core')));
    L.cores.forEach((s) => o.push({ t: 'text', p: P.centroid(s.outer), s: 'CORE', size: 2.5, color: '#fff', bold: true, secondaryLabel: true }));
    for (const stair of (x.stairs || []).filter((s) => s.floor === k && s.valid)) {
      for (const shape of stair.region) o.push(shapeFill(shape, 'corr', '#ffffff'));
      for (const pts of stair.treads) o.push({ t: 'poly', pts, closed: false, cls: 'room' });
      o.push({ t: 'poly', pts: stair.path.map((v) => v.p), closed: false, cls: 'cutline' }, { t: 'text', p: stair.path[0].p, s: `UP ${stair.roof ? 'ROOF' : 'L' + stair.toFloor} · ${stair.risers}R × ${N(stair.riser, 3)} / ${N(stair.going, 2)} · CONCEPT`, size: 2.5, dy: -2.6, dimKind: 'stair' });
    }
    // Indicative column grid (structure.js) + grid bay dimensions + overall building dimensions on A-DIMS
    const fr = P.mrr(P.regionPts(x.m.shapes));
    const toWorld = (lx, ly) => P.rot([fr.c[0] + lx, fr.c[1] + ly], fr.c, fr.angle);
    const ux = [Math.cos(fr.angle), Math.sin(fr.angle)], uy = [-Math.sin(fr.angle), Math.cos(fr.angle)];
    // Overall width (along bottom) and depth (along right)
    const cBL = toWorld(-fr.w / 2, -fr.d / 2), cBR = toWorld(fr.w / 2, -fr.d / 2), cTR = toWorld(fr.w / 2, fr.d / 2);
    addDimension(o, cBL, cBR, 5.0, { normal: [-uy[0], -uy[1]], size: 2.5, kind: 'building-overall' });
    addDimension(o, cBR, cTR, 5.0, { normal: [ux[0], ux[1]], size: 2.5, kind: 'building-overall' });

    if (use !== 'parking') {
      const sg = buildingGrid(x, project);
      if (sg) {
        const g = sg.grid;
        const gToW = (lx, ly) => P.rot([g.frame.c[0] + lx, g.frame.c[1] + ly], g.frame.c, g.frame.angle);
        const gux = [Math.cos(g.frame.angle), Math.sin(g.frame.angle)];
        const guy = [-Math.sin(g.frame.angle), Math.cos(g.frame.angle)];
        for (const [a, b] of g.lines) o.push({ t: 'poly', pts: [a, b], closed: false, cls: 'grid' });
        // the drawing must say what the grid is: a guide for planning, not a structure that has been designed
        const low = P.bbox([cBL, cBR, cTR, toWorld(-fr.w / 2, fr.d / 2)]);
        o.push({ t: 'text', p: [low.x0, low.y0 - 8], s: `INDICATIVE GRID ${N(g.spans[0], 1)} × ${N(g.spans[1], 1)} m · limit ${N(sg.maxSpan, 1)} m · not a structural design`, size: 2.5, anchor: 'start', rot: 0, dimKind: 'grid-note' });
        for (const c of g.columns) o.push({ t: 'poly', pts: [[c[0] - .3, c[1] - .3], [c[0] + .3, c[1] - .3], [c[0] + .3, c[1] + .3], [c[0] - .3, c[1] + .3]], closed: true, cls: 'core' });
        // Grid bay dimensions along X (bottom, closer than overall dim) + grid labels A, B, C...
        for (let i = 0; i < g.xs.length; i++) {
          const topPt = gToW(g.xs[i], g.frame.d / 2 + 1.8);
          o.push({ t: 'text', p: topPt, s: gridLabelAlpha(i), size: 2.5, bold: true, color: '#2563eb' });
          if (i + 1 < g.xs.length) {
            addDimension(o, gToW(g.xs[i], -g.frame.d / 2), gToW(g.xs[i + 1], -g.frame.d / 2), 2.4, { normal: [-guy[0], -guy[1]], size: 2.5, kind: 'grid-bay' });
          }
        }
        // Grid bay dimensions along Y (right, closer than overall dim) + grid labels 1, 2, 3...
        for (let j = 0; j < g.ys.length; j++) {
          const leftPt = gToW(-g.frame.w / 2 - 1.8, g.ys[j]);
          o.push({ t: 'text', p: leftPt, s: String(j + 1), size: 2.5, bold: true, color: '#2563eb' });
          if (j + 1 < g.ys.length) {
            addDimension(o, gToW(g.frame.w / 2, g.ys[j]), gToW(g.frame.w / 2, g.ys[j + 1]), 2.4, { normal: [gux[0], gux[1]], size: 2.5, kind: 'grid-bay' });
          }
        }
      }
    }
    if (!L.units.length && use !== 'parking') x.m.shapes.forEach((s) => o.push({ t: 'text', p: P.centroid(s.outer), s: `${USES[use]?.label || use} · NIA ${N(L.nia)} m²`, size: 2.6, bold: true, dy: 4 }));
    for (const s of x.m.shapes) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline' }, ...(s.holes || []).map((h) => ({ t: 'poly', pts: h, closed: true, cls: 'outline' })));
  }
  return o;
}

/** Elevation / section projection: viewer looks along v; a = right-hand axis. */
function projectView(project, D, v, opts = {}) {
  const a = [v[1], -v[0]];
  const pr = (p) => p[0] * a[0] + p[1] * a[1];
  const dp = (p) => p[0] * v[0] + p[1] * v[1];
  const faces = [];
  const wwr = project.units.wwr / 100;
  const addFaces = (shapes, base, top, kind, m) => {
    for (const s of shapes) for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.05) continue;
      const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
      if (nx * v[0] + ny * v[1] >= -1e-6) continue;
      const d = (dp(p) + dp(q)) / 2;
      if (opts.minDepth != null && d < opts.minDepth) continue;
      const s0 = pr(p), s1 = pr(q);
      faces.push({ s0: Math.min(s0, s1), s1: Math.max(s0, s1), base, top, d, kind, m, facing: Math.abs(nx * v[0] + ny * v[1]) });
    }
  };
  const T = project.site.terrain, pl = D.platform || 0;
  const ctxRange = (b) => { const base = baseOf(T, pl, b.outer); const top = (T ? Math.max(...b.outer.map((p) => heightAt(T, p[0], p[1]) - pl)) : 0) + (b.h || 10); return [base, top]; };
  for (const b of project.site.context?.buildings || []) addFaces([{ outer: b.outer, holes: [] }], ...ctxRange(b), 'ctx');
  for (const x of D.masses) addFaces(x.m.shapes, x.m.base, x.m.base + bodyHeight(x.m), 'mass', x.m);
  faces.sort((p, q) => q.d - p.d);
  const o = [];
  for (const f of faces) {
    const pts = [[f.s0, f.base], [f.s1, f.base], [f.s1, f.top], [f.s0, f.top]];
    o.push({ t: 'poly', pts, closed: true, cls: f.kind === 'ctx' ? 'faceCtx' : 'face' });
    if (f.kind !== 'mass') continue;
    const m = f.m;
    for (let k = 1; k < m.floors; k++) { const y = floorBase(m, k); o.push({ t: 'poly', pts: [[f.s0, y], [f.s1, y]], closed: false, cls: 'floor' }); }
    if (!m.details && f.facing > 0.25 && f.s1 - f.s0 > 2) {
      const bay = 3.0, n = Math.max(1, Math.round((f.s1 - f.s0) / bay)), bw = (f.s1 - f.s0) / n;
      for (let k = 0; k < m.floors; k++) {
        if (floorUse(m, k) === 'parking') continue;
        const fh = storeyHeight(m, k), wh = fh * .58, ww = Math.min(bw * .86, (wwr * bw * fh) / wh);
        const y0 = floorBase(m, k) + storeyHeight(m, k) * 0.22;
        for (let j = 0; j < n; j++) { const cx = f.s0 + (j + 0.5) * bw; o.push({ t: 'poly', pts: [[cx - ww / 2, y0], [cx + ww / 2, y0], [cx + ww / 2, y0 + wh], [cx - ww / 2, y0 + wh]], closed: true, cls: 'win' }); }
      }
    }
  }
  for (const x of D.masses) if (x.m.details || (x.m.facadeStudy && Object.keys(x.m.facadeStudy).length)) {
    const parts = buildingParts(x.m, project);
    for (const face of parts.roof) o.push({ t: 'poly', pts: face.map((p) => [pr(p), p[2]]), closed: true, cls: 'face' });
    for (const light of parts.roofLights) for (const [faces2, cls] of [[[light.glass], 'win'], [light.frames, 'outline'], [light.walls, 'face'], [light.cap, 'face']]) for (const face of faces2) o.push({ t: 'poly', pts: face.map((p) => [pr(p), p[2]]), closed: true, cls });
    for (const [key, cls] of [['doors', 'outline'], ['windows', 'win'], ['frames', 'outline'], ['balconies', 'outline'], ['rails', 'outline'], ['cornices', 'floor'], ['fins', 'outline']]) for (const b of parts[key] || []) {
      const normal = [Math.sin(b.angle), -Math.cos(b.angle)]; if (normal[0] * v[0] + normal[1] * v[1] >= -1e-6) continue;
      const axis = [Math.cos(b.angle), Math.sin(b.angle)], p0 = pr([b.x - axis[0] * b.w / 2, b.y - axis[1] * b.w / 2]), p1 = pr([b.x + axis[0] * b.w / 2, b.y + axis[1] * b.w / 2]);
      o.push({ t: 'poly', pts: [[p0, b.z - b.h / 2], [p1, b.z - b.h / 2], [p1, b.z + b.h / 2], [p0, b.z + b.h / 2]], closed: true, cls });
    }
  }
  return { o, pr, dp, a, ctxRange };
}

function elevation(project, D, v) {
  const { o, pr } = projectView(project, D, v);
  const xs = D.plot[0].outer.map(pr);
  const x0 = Math.min(...xs) - 15, x1 = Math.max(...xs) + 15;
  o.push({ t: 'poly', pts: [[x0, 0], [x1, 0]], closed: false, cls: 'ground' });
  levelMarks(o, D, x1 + 2, x0 - 2);
  return o;
}

function levelMarks(o, D, xRight, xLeft = null) {
  // Collect all unique storey floor & roof datums (metres)
  const datumSet = new Set([0]);
  for (const x of D.masses) {
    for (let k = 0; k <= x.m.floors; k++) {
      datumSet.add(Math.round(floorBase(x.m, k) * 1000) / 1000);
    }
    datumSet.add(Math.round(x.top * 1000) / 1000);
  }
  const datums = [...datumSet].sort((a, b) => a - b);
  // Datum markers on right side
  o.push({ t: 'poly', pts: [[xRight - 1.5, 0], [xRight + 1.5, 0]], closed: false, cls: 'dim' });
  o.push({ t: 'text', p: [xRight + 2.0, 0], s: D.earth ? `±0.00 (+${N(D.platform, 2)} m ASL)` : '±0.00', size: 2.5, anchor: 'start', cls: 'dim', dimValue: 0, dimKind: 'datum' });
  const topH = datums[datums.length - 1] || 0;
  // Show every level datum when <= 12 levels, otherwise ground + podium + every 2nd/3rd + roof so labels never stack
  const stepSkip = datums.length > 14 ? Math.ceil(datums.length / 10) : 1;
  datums.forEach((h, idx) => {
    if (h <= 0.001) return;
    const isMajor = idx === datums.length - 1 || idx === 1 || idx % stepSkip === 0;
    o.push({ t: 'poly', pts: [[xRight - 1.5, h], [xRight + 1.5, h]], closed: false, cls: 'dim' });
    if (isMajor) {
      o.push({ t: 'text', p: [xRight + 2.0, h], s: `+${h.toFixed(2)} m`, size: 2.5, anchor: 'start', cls: 'dim', dimValue: h, dimKind: 'datum' });
    }
  });
  // Storey-to-storey vertical dimensions + overall building height on A-DIMS (left side)
  if (xLeft != null && datums.length >= 2) {
    // Overall height dimension
    addDimension(o, [xLeft, 0], [xLeft, topH], 4.8, { normal: [-1, 0], size: 2.5, kind: 'overall-height' });
    // Individual storey heights (render-filtered by paper spacing >= text height + 1 mm in sheetSVG)
    if (datums.length <= 12) {
      for (let i = 0; i < datums.length - 1; i++) {
        const span = datums[i + 1] - datums[i];
        if (span >= 0.5) {
          addDimension(o, [xLeft, datums[i]], [xLeft, datums[i + 1]], 1.8, { normal: [-1, 0], size: 2.5, kind: 'storey-height', storeySpanM: span });
        }
      }
    } else {
      const s0 = datums[1] - datums[0];
      const s1 = datums[datums.length - 1] - datums[datums.length - 2];
      addDimension(o, [xLeft, datums[0]], [xLeft, datums[1]], 1.8, { normal: [-1, 0], size: 2.5, kind: 'storey-height', storeySpanM: s0 });
      addDimension(o, [xLeft, datums[datums.length - 2]], [xLeft, datums[datums.length - 1]], 1.8, { normal: [-1, 0], size: 2.5, kind: 'storey-height', storeySpanM: s1 });
    }
  }
}

/** Section through point c along direction u (plan); the viewer looks along v. */
function section(project, D, c, u) {
  const v = [-u[1], u[0]];
  const a = [v[1], -v[0]];
  const dc = c[0] * v[0] + c[1] * v[1];
  const { o, pr, ctxRange } = projectView(project, D, v, { minDepth: dc });
  const cutIntervals = (shape) => {
    const ts = [];
    for (const r of [shape.outer, ...(shape.holes || [])]) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      const dp = (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1], dq = (q[0] - c[0]) * v[0] + (q[1] - c[1]) * v[1];
      if ((dp > 0) === (dq > 0)) continue;
      const t = dp / (dp - dq), x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
      ts.push(x * a[0] + y * a[1]);
    }
    ts.sort((x, y) => x - y);
    const out = [];
    for (let i = 0; i + 1 < ts.length; i += 2) out.push([ts[i], ts[i + 1]]);
    return out;
  };
  const xs = D.plot[0].outer.map(pr);
  const x0 = Math.min(...xs) - 15, x1 = Math.max(...xs) + 15;
  const bl = isFinite(D.parking.basements) ? D.parking.basements : 0, bh = project.parking.basement_h;
  for (const iv of cutIntervals({ outer: P.offset(D.plot, -0.6)[0]?.outer || D.plot[0].outer })) {
    for (let k = 1; k <= bl; k++) o.push({ t: 'poly', pts: [[iv[0], -k * bh], [iv[1], -k * bh], [iv[1], -(k - 1) * bh], [iv[0], -(k - 1) * bh]], closed: true, cls: 'basement' });
  }
  for (const x of D.masses) for (const s of x.m.shapes) for (const iv of cutIntervals(s)) {
    const at = (sx) => [c[0] + a[0] * (sx - pr(c)), c[1] + a[1] * (sx - pr(c))], frame = roofFrame(x.m);
    const top = [iv[1], iv[0]];
    if (frame && detailsOf(x.m).roof === 'gable') {
      const local = (sx) => P.rot(at(sx), frame.c, -frame.angle)[1] - frame.c[1], y0 = local(iv[0]), y1 = local(iv[1]);
      if (y0 * y1 < 0) top.splice(1, 0, iv[0] + (iv[1] - iv[0]) * (-y0) / (y1 - y0));
    }
    o.push({ t: 'poly', pts: [[iv[0], x.m.base], [iv[1], x.m.base], ...top.map((sx) => [sx, roofElevation(x.m, at(sx))])], closed: true, cls: 'cut' });
    for (let k = 1; k < x.m.floors; k++) { const y = floorBase(x.m, k); o.push({ t: 'poly', pts: [[iv[0] + 0.3, y], [iv[1] - 0.3, y]], closed: false, cls: 'slab' }); }
  }
  for (const b of project.site.context?.buildings || []) { const [b0, b1] = ctxRange(b); for (const iv of cutIntervals({ outer: b.outer, holes: [] })) o.push({ t: 'poly', pts: [[iv[0], b0], [iv[1], b0], [iv[1], b1], [iv[0], b1]], closed: true, cls: 'cut' }); }
  o.push({ t: 'poly', pts: [[x0, 0], [x1, 0]], closed: false, cls: 'ground' });
  const T = project.site.terrain;
  if (T) {
    const pts = [];
    for (let sx = x0; sx <= x1; sx += 2) { const px = c[0] + a[0] * (sx - (c[0] * a[0] + c[1] * a[1])), py = c[1] + a[1] * (sx - (c[0] * a[0] + c[1] * a[1])); pts.push([sx, heightAt(T, px, py) - (D.platform || 0)]); }
    o.push({ t: 'poly', pts, closed: false, cls: 'exground' });
    o.push({ t: 'text', p: [x0, pts[0][1] + 1.5], s: 'existing ground', size: 2.5, anchor: 'start', color: '#7a6b4a' });
  }
  levelMarks(o, D, x1 + 2, x0 - 2);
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
function typicalUnitViews(D) {
  const picked = new Map();
  D.masses.forEach((x, massIdx) => {
    for (const fd of x.floorData || []) {
      if (fd.use !== 'residential' || !fd.layout?.units?.length) continue;
      fd.layout.units.forEach((u, uIdx) => {
        if (!u.type || picked.has(u.type) || !u.shape?.length) return;
        picked.set(u.type, { u, L: fd.layout, massIdx, floorIdx: fd.k, uIdx, buildingName: x.m.name || `Building ${massIdx + 1}` });
      });
    }
  });
  const views = [];
  for (const t of UNIT_TYPES) {
    const item = picked.get(t.key);
    if (!item) continue;
    const { u, L, massIdx, floorIdx, uIdx, buildingName } = item;
    // Turn the home square to the sheet, along its own walls, with its longer side across
    const outline = trimSpurs(u.shape);
    const f = wallFrame(outline);
    const turn = f.angle + (f.b.h > f.b.w ? Math.PI / 2 : 0);
    const toLocal = (p) => {
      const q = P.rot(p, f.c, -turn);
      return [q[0] - f.c[0], q[1] - f.c[1]];
    };
    const localShape = P.mapRegion(outline, toLocal);
    const b = P.bbox(P.regionPts(localShape));
    const o = [];
    for (const s of localShape) o.push(shapeFill(s, 'unit', (UCOL[u.type] || '#e2e8f0') + '77'));
    for (const s of localShape) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'outline' });
    // Rooms from apartment-rooms.js + T-035 furniture blocks & clearances (layer A-FURN) + failing room outlines
    const rooms = resolveUnitRooms(u, L);
    const niaVal0 = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
    for (const rm of rooms) {
      if (!rm.shape?.length) continue;
      const chk = checkRoom(rm, { unitArea: niaVal0 });
      const rLocal = P.mapRegion(rm.shape, toLocal);
      for (const s of rLocal) o.push(shapeFill(s, 'room', 'none'));
      o.push(...furniturePrims(chk.furniture, toLocal));
      if (chk.status === 'fail') {
        for (const s of rLocal) o.push({ t: 'poly', pts: s.outer, closed: true, cls: 'roomFail' });
      }
      // The tag sits in the largest clear rectangle of the room, which for an L-shaped room is not its centroid
      const rf = P.bbox(P.regionPts(rLocal));
      const clear = P.regionArea(rLocal) < 0.97 * rf.w * rf.h ? largestRect(P.regionPts(rLocal), rLocal, (p) => p, 0.9, 0.1)?.b : null;
      const box = clear || rf;
      const ra = Number.isFinite(rm.area) ? rm.area : P.regionArea(rLocal);
      o.push({
        t: 'text', p: [box.x0 + box.w / 2, box.y0 + box.h / 2], s: rm.label || rm.kind, size: 2.6, bold: true, color: chk.status === 'fail' ? '#b91c1c' : '#0f172a', tagKind: 'room-tag',
        roomBox: { w: box.w, h: box.h }, extra: [`${N(ra, 1)} m²`, ...(chk.fitOk ? [] : ['FIT FAIL'])],
      });
    }
    // Overall unit dimensions on A-DIMS
    addDimension(o, [b.x0, b.y0], [b.x1, b.y0], 1.1, { normal: [0, -1], size: 2.5, kind: 'unit-overall' });
    addDimension(o, [b.x1, b.y0], [b.x1, b.y1], 1.1, { normal: [1, 0], size: 2.5, kind: 'unit-overall' });
    const uId = unitCode(massIdx, floorIdx, uIdx);
    const niaVal = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area;
    if (!rooms.length) {
      const c = P.regionCentroid(localShape);
      o.push({ t: 'text', p: c, s: `${uId} · ${t.label}`, size: 2.8, bold: true, tagKind: 'unit' });
      o.push({ t: 'text', p: c, s: `NIA ${N(niaVal, 1)} m²`, size: 2.5, dy: 3.4, tagKind: 'unit-area' });
    }
    views.push({
      title: `Typical ${t.label} (${uId}, ${buildingName}) · NIA ${N(niaVal, 1)} m²`,
      prims: o,
      plan: true,
      unitPlan: true,
      unitType: t.key,
      north: turn,        // the plan is turned by this much, so the north arrow turns with it
    });
  }
  return views;
}

// ------------------------------------------------------------------ sheets
function bboxOf(prims, { ignoreContext = false } = {}) {
  const pts = [];
  for (const p of prims) {
    if (ignoreContext && p.contextOnly) continue;
    if (p.t === 'poly') pts.push(...p.pts);
    else if (p.t === 'path') pts.push(...p.shape.outer);
    else if (p.t === 'text') pts.push(p.p);
  }
  if (!pts.length && ignoreContext) return bboxOf(prims, { ignoreContext: false });
  return P.bbox(pts.length ? pts : [[0, 0], [1, 1]]);
}
function fitScale(b, w, h, scaleList = PLAN_SCALES) {
  for (const s of scaleList) if ((b.w * 1000) / s <= w && (b.h * 1000) / s <= h) return s;
  return scaleList[scaleList.length - 1];
}

export function buildSheets(project, D, opts = {}) {
  const paper = paperConfig(opts.paper || project.titleBlock?.paper || 'A3');
  const AREA = paper.area;
  const sheets = [];
  const add = (num, title, views, extra) => sheets.push({ num, title, views, extra: extra || {}, paper, area: AREA });

  add('A-000', 'Cover and key figures', [], { cover: true });
  add('A-010', 'Sheet list', [], { sheetList: true });
  const roomChecks = analyzeDesignRooms(D, null);
  add('A-020', 'Area schedule', [], { areaSchedule: areaScheduleData(D), roomChecks });
  add('A-100', 'Site plan', [{ title: 'Site plan', prims: sitePlan(project, D), plan: true }]);

  const acc = D.parking.surfaceAccess;
  if (acc) add('A-102', `Surface parking (${acc.bays}/${acc.recorded} bays reachable)`, [{ title: 'Surface parking · saved layout, revalidated', prims: storedParkingPlan(D, acc), plan: true }]);
  else if (D.parking.surfaceBays) add('A-102', `Surface parking (${D.parking.surfaceBays} bays)`, [{ title: 'Surface parking · concept layout', prims: basementPlan(project, D, D.parking.surface), plan: true }]);
  if (D.parking.perLevel && (D.parking.layout.rampInfo || D.parking.basements > 0 && isFinite(D.parking.basements))) add('A-101', D.parking.basements > 0 && isFinite(D.parking.basements) ? `Basement parking (${D.parking.basements} level${D.parking.basements > 1 ? 's' : ''})` : 'Basement parking (concept preview)', [{ title: `Typical basement level · ${D.parking.perLevel} bays`, prims: basementPlan(project, D), plan: true }]);

  const vehicleViews = [];
  for (const [name, L] of [['Surface', D.parking.surface], ['Underground', D.parking.layout]]) if (L.vehicle?.enabled && L.vehicle.routes.length) {
    const prims = basementPlan(project, D, L), box = P.bbox(P.regionPts(L.region).length ? P.regionPts(L.region) : [[0, 0]]), v = L.vehicle.vehicle;
    prims.push({ t: 'text', p: [box.x0, box.y1 + 6], s: `Body ${v.length} × ${v.width} m · margin ${v.margin} m · centre radius ${v.radius} m`, size: 2.8, anchor: 'start', rot: 0 });
    L.vehicle.routes.forEach((r, i) => prims.push({ t: 'text', p: [box.x0, box.y1 + 10 + i * 4], s: `${r.name}: ${r.passed ? 'fits sampled check' : r.issue || r.failedPoses + ' overlapping poses'}`, size: 2.8, anchor: 'start', rot: 0 }));
    for (const route of L.vehicle.routes) { for (const s of route.envelope) prims.push({ t: 'path', shape: s, cls: 'setback' }); for (const s of route.failures) prims.push({ t: 'poly', pts: s.outer, closed: true, cls: 'cutline' }); }
    vehicleViews.push({ title: `${name} sampled vehicle envelopes · ${L.vehicle.passed ? 'fits sampled check' : 'review required'}`, prims, plan: true });
  }
  if (vehicleViews.length) add('A-104', 'Vehicle clearance screening', vehicleViews);

  const ramp = D.parking.layout.rampInfo;
  if (ramp) {
    const prims = [{ t: 'poly', pts: ramp.profile, closed: false, cls: 'outline' }, { t: 'text', p: [0, 2], s: `Inclination 1:${N(ramp.ratio)} · ${N(ramp.grade, 2)}% · main run ${N(ramp.run, 2)} m`, size: 3, anchor: 'start', rot: 0 }, { t: 'text', p: [0, 4], s: `Drop ${N(ramp.drop, 2)} m · total ${N(ramp.length, 2)} m · landings ${N(ramp.landing, 2)} m · easing ${N(ramp.transition || 0, 2)} m each`, size: 3, anchor: 'start', rot: 0 }, { t: 'text', p: [0, -ramp.drop - 2], s: ramp.valid ? (ramp.connected ? `Aisle connection: ${ramp.servedBays} served bays · steering / overhead geometry not checked` : ramp.connectionIssue) : ramp.issue, size: 2.8, anchor: 'start', rot: 0 }];
    if (ramp.clearance?.enabled) prims.push({ t: 'text', p: [0, -ramp.drop - 4], s: `Underside ${N(ramp.clearance.minimumBottom * 1000, 0)} mm after margin · declared roof allowance ${N(ramp.clearance.roofClearance, 2)} m · no overhead survey`, size: 2.8, anchor: 'start', rot: 0 });
    add('A-103', 'First-basement ramp section', [{ title: 'Concept ramp profile · declared clearance requires independent verification', prims, plan: false }]);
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
    add(`A-${n++}`, `Floor plan ${name}`, [{ title: `${name} · +${N(g.levels[0].h, 2)} m`, prims: floorPlan(project, D, g, opts), plan: true, floorPlan: true }]);
  });

  add('A-200', 'Elevations south and north', [{ title: 'South elevation', prims: elevation(project, D, [0, 1]) }, { title: 'North elevation', prims: elevation(project, D, [0, -1]) }]);
  add('A-201', 'Elevations east and west', [{ title: 'East elevation', prims: elevation(project, D, [-1, 0]) }, { title: 'West elevation', prims: elevation(project, D, [1, 0]) }]);

  const big = [...D.masses].sort((p, q) => q.gfa - p.gfa)[0];
  const m = P.mrr(big ? P.regionPts(big.m.shapes) : D.plot[0].outer), u = [Math.cos(m.angle), Math.sin(m.angle)];
  const c = big ? P.regionCentroid(big.m.shapes) : m.c;
  const pm = P.mrr(D.plot[0].outer);
  add('A-300', 'Sections', [{ title: 'Section A–A', prims: section(project, D, c, u) }, { title: 'Section B–B', prims: section(project, D, c, [-u[1], u[0]]) }],
    { cutLines: [[c, u, 'A'], [c, [-u[1], u[0]], 'B']] });

  // A-400 Typical unit plans (1:50 or 1:100) for every unit type used
  const uViews = typicalUnitViews(D);
  if (uViews.length) {
    const perSheet = paper.name === 'A1' ? 4 : 2;
    for (let i = 0; i < uViews.length; i += perSheet) {
      const chunk = uViews.slice(i, i + perSheet);
      const sheetNum = i === 0 ? 'A-400' : `A-${400 + Math.floor(i / perSheet)}`;
      add(sheetNum, i === 0 ? 'Typical unit plans' : `Typical unit plans (${Math.floor(i / perSheet) + 1})`, chunk, { unitPlans: true });
    }
  }

  // Section cut lines on site plan
  const sp = sheets.find((s) => s.num === 'A-100');
  const span = Math.max(pm.w, pm.d) * 0.65;
  for (const [cc, uu, lab] of sheets.find((s) => s.num === 'A-300').extra.cutLines) {
    sp.views[0].prims.push({ t: 'poly', pts: [[cc[0] - uu[0] * span, cc[1] - uu[1] * span], [cc[0] + uu[0] * span, cc[1] + uu[1] * span]], closed: false, cls: 'cutline' });
    sp.views[0].prims.push({ t: 'text', p: [cc[0] + uu[0] * (span + 3), cc[1] + uu[1] * (span + 3)], s: lab, size: 3.2, bold: true, color: '#d63b3b' });
  }

  // Layout views on paper (grid for A-400 typical unit plans, vertical stack for elevations/sections/plans)
  for (const sh of sheets) {
    const k = sh.views.length;
    if (!k) continue;
    if (sh.extra.unitPlans) {
      const cols = k === 1 ? 1 : (paper.name === 'A1' ? 2 : 1);
      const rows = Math.ceil(k / cols);
      const gap = 8;
      const cellW = (AREA.w - gap * (cols - 1)) / cols;
      const cellH = (AREA.h - gap * (rows - 1) - 10) / rows;
      sh.views.forEach((v, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const b = bboxOf(v.prims);
        v.bbox = b;
        v.scale = fitScale({ w: b.w, h: b.h }, cellW - 10, cellH - 14, UNIT_PLAN_SCALES);
        v.box = { x: AREA.x + col * (cellW + gap), y: AREA.y + row * (cellH + gap), w: cellW, h: cellH };
      });
    } else {
      sh.views.forEach((v, i) => {
        const b = bboxOf(v.prims, { ignoreContext: Boolean(v.floorPlan) });
        const pad = v.floorPlan ? 2.5 : 0;
        const padded = pad ? { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad, w: b.w + 2 * pad, h: b.h + 2 * pad } : b;
        const cellH = (AREA.h - 10 * k) / k;
        v.bbox = padded;
        v.scale = fitScale({ w: padded.w, h: padded.h }, AREA.w - 14, cellH - 18, PLAN_SCALES);
        v.box = { x: AREA.x, y: AREA.y + i * (cellH + 10), w: AREA.w, h: cellH };
      });
    }
  }
  for (const sh of sheets) if (sh.views.length > 1) { const s = Math.max(...sh.views.map((v) => v.scale)); sh.views.forEach((v) => (v.scale = s)); }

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
 * Lay out all text primitives for one view in paper mm, preventing overlapping labels on plan sheets
 * and suppressing illegible storey-height dimension chains when paper spacing < label height + 1 mm.
 */
function layoutViewTexts(v, PAPER) {
  const k = 1000 / v.scale;
  const b = v.bbox;
  const drawH = Math.max(20, v.box.h - VIEW_FOOTER_H);
  const ox = v.box.x + (v.box.w - b.w * k) / 2;
  const oy = v.box.y + (drawH - b.h * k) / 2 + b.h * k;
  const X = (x) => ox + (x - b.x0) * k;
  const Y = (y) => oy - (y - b.y0) * k;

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

  // Pre-collect paired unit-area texts by unitSeq
  const areaBySeq = new Map();
  for (const p of v.prims) {
    if (p.t === 'text' && p.tagKind === 'unit-area' && p.unitSeq != null) {
      areaBySeq.set(p.unitSeq, p);
    }
  }

  // Pass 1: Dimensions, grid bubbles, datums, and stair annotations (place secondary labels like CORE after stairs so stairs are never suppressed)
  const datumYs = [];
  const pass1Prims = [
    ...v.prims.filter((p) => p.t === 'text' && !p.secondaryLabel && p.tagKind !== 'unit' && p.tagKind !== 'unit-area' && p.tagKind !== 'room' && p.tagKind !== 'room-area' && p.tagKind !== 'room-tag'),
    ...v.prims.filter((p) => p.t === 'text' && p.secondaryLabel),
  ];
  for (const p of pass1Prims) {
    const fontSize = Math.max(p.tagKind || p.cls === 'dim' ? 2.5 : 1.5, p.size || 2.5);
    if (p.dimKind === 'storey-height' && p.storeySpanM != null && !storeyFits(p.storeySpanM, fontSize, p.s)) {
      skipStoreyDims.add(p.storeySpanM);
      continue;
    }
    const x = X(p.p[0]);
    const y = Y(p.p[1]) + (p.dy || 0);
    let ang = p.rot ? -p.rot * 180 / Math.PI : 0;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const anchor = p.anchor || 'middle';
    const box = textBoxPaper(x, y, p.s, fontSize, anchor, ang);

    // On elevations/sections, skip intermediate level datums that crowd within fontSize + 1 mm
    if (p.dimKind === 'datum' && p.dimValue > 0.001) {
      const isTop = v.prims.every((q) => q.dimKind !== 'datum' || (q.dimValue ?? 0) <= p.dimValue + 1e-4);
      if (!isTop && datumYs.some((dy) => Math.abs(y - dy) < fontSize + 1.0)) continue;
      datumYs.push(y);
    }
    if (p.dimKind === 'datum' && p.dimValue === 0) datumYs.push(y);

    // Avoid secondary plan text (CORE, Door, LOBBY) colliding with already placed text
    if (!p.cls && !p.dimKind && !canPlace(box, 0.3)) continue;
    addPlaced({ x, y, s: p.s, size: fontSize, anchor, color: p.color || '#222', bold: !!p.bold, ang, box, kind: p.dimKind || p.cls || 'label' });
  }

  // Pass 2: Unit tags on floor plans (2-line short tag inside unit, or numbered key + Unit Key table when tight)
  for (const p of v.prims) {
    if (p.t !== 'text' || p.tagKind !== 'unit') continue;
    const fontSize = Math.max(2.5, p.size || 2.5);
    const x = X(p.p[0]);
    const y = Y(p.p[1]);
    const areaP = p.unitSeq != null ? areaBySeq.get(p.unitSeq) : null;
    const line2Text = areaP ? areaP.s : (p.unitNia != null ? `${p.unitShortType || ''} · ${N(p.unitNia, 1)} m²` : '');

    // Check paper size of the unit polygon itself so text stays cleanly inside its unit
    const ubW = p.unitBox ? p.unitBox.w * k : Infinity;
    const ubH = p.unitBox ? p.unitBox.h * k : Infinity;

    const shortCode = p.unitSeq != null ? `U${String(p.unitSeq).padStart(2, '0')}` : p.s;
    const fullBox1 = textBoxPaper(x, y - (line2Text ? 1.4 : 0), p.s, fontSize, 'middle', 0);
    const shortBox1 = textBoxPaper(x, y - (line2Text ? 1.4 : 0), shortCode, fontSize, 'middle', 0);
    const box2 = line2Text ? textBoxPaper(x, y + 1.6, line2Text, fontSize, 'middle', 0) : null;

    const fullFits = fullBox1.w <= ubW - 1.0 && (!box2 || (box2.w <= ubW - 1.0 && (fullBox1.h + box2.h + 0.6) <= ubH - 0.8))
      && canPlace(fullBox1, 0.35) && (!box2 || canPlace(box2, 0.35));

    if (fullFits) {
      addPlaced({ x, y: y - (line2Text ? 1.4 : 0), s: p.s, size: fontSize, anchor: 'middle', color: '#111', bold: true, ang: 0, box: fullBox1, kind: 'unit' });
      if (box2) addPlaced({ x, y: y + 1.6, s: line2Text, size: fontSize, anchor: 'middle', color: '#334155', bold: false, ang: 0, box: box2, kind: 'unit-area' });
    } else if (p.unitSeq != null) {
      // Try short code + line 2 if it fits cleanly; otherwise compact key number + Unit Key table
      const shortFits = shortBox1.w <= ubW - 1.0 && (!box2 || (box2.w <= ubW - 1.0 && (shortBox1.h + box2.h + 0.6) <= ubH - 0.8))
        && canPlace(shortBox1, 0.35) && (!box2 || canPlace(box2, 0.35));
      if (shortFits) {
        addPlaced({ x, y: y - (line2Text ? 1.4 : 0), s: shortCode, size: fontSize, anchor: 'middle', color: '#111', bold: true, ang: 0, box: shortBox1, kind: 'unit' });
        if (box2) addPlaced({ x, y: y + 1.6, s: line2Text, size: fontSize, anchor: 'middle', color: '#334155', bold: false, ang: 0, box: box2, kind: 'unit-area' });
        unitKeyRows.push({ num: shortCode, unitId: p.unitId || p.s, typeLabel: p.unitTypeLabel || '', nia: p.unitNia });
      } else {
        const numLabel = String(p.unitSeq);
        const numBox = textBoxPaper(x, y, numLabel, fontSize, 'middle', 0);
        if (canPlace(numBox, 0.3)) {
          addPlaced({ x, y, s: numLabel, size: fontSize, anchor: 'middle', color: '#111', bold: true, ang: 0, box: numBox, kind: 'unit-key' });
        }
        unitKeyRows.push({ num: numLabel, unitId: p.unitId || p.s, typeLabel: p.unitTypeLabel || '', nia: p.unitNia });
      }
    } else if (canPlace(fullBox1, 0.35)) {
      addPlaced({ x, y, s: p.s, size: fontSize, anchor: 'middle', color: '#111', bold: true, ang: 0, box: fullBox1, kind: 'unit' });
    }
  }

  // Fixed-size homes: the size goes on a third line where the home is large enough, else in the Unit Key
  for (const p of v.prims) {
    if (p.t !== 'text' || p.tagKind !== 'unit' || !p.unitSizeText) continue;
    const x = X(p.p[0]), y = Y(p.p[1]) + 4.6;
    const box = textBoxPaper(x, y, p.unitSizeText, 2.5);
    const inUnit = p.unitBox && box.w <= p.unitBox.w * k - 1 && (y - Y(p.p[1])) + box.h / 2 <= (p.unitBox.h * k) / 2 && canPlace(box, 0.3);
    if (inUnit) addPlaced({ x, y, s: p.unitSizeText, size: 2.5, anchor: 'middle', color: '#334155', bold: false, ang: 0, box, kind: 'unit-size' });
    else if (!unitKeyRows.some((r) => r.unitId === p.unitId)) unitKeyRows.push({ num: `U${String(p.unitSeq).padStart(2, '0')}`, unitId: p.unitId, typeLabel: p.unitSizeText, nia: p.unitNia });
  }

  // Unit-plan room tags: name, area and any note, broken into lines and turned upright so they stay inside the room
  for (const p of v.prims) {
    if (p.t !== 'text' || p.tagKind !== 'room-tag') continue;
    const x = X(p.p[0]), y = Y(p.p[1]);
    const rw = p.roomBox.w * k, rh = p.roomBox.h * k;
    const lines = roomTagLines(p, rw, rh);
    lines.rows.forEach((row, i) => {
      const off = (i - (lines.rows.length - 1) / 2) * TAG_LEAD;
      const lx = lines.vertical ? x + off : x, ly = lines.vertical ? y : y + off;
      const ang = lines.vertical ? -90 : 0;
      addPlaced({ x: lx, y: ly, s: row.s, size: 2.5, anchor: 'middle', color: p.color, bold: row.bold, ang, box: textBoxPaper(lx, ly, row.s, 2.5, 'middle', ang), kind: row.kind, room: { x, y, w: rw, h: rh } });
    });
  }

  // Pass 3: Room name + area tags (always collision-checked so zero text boxes overlap)
  for (const p of v.prims) {
    if (p.t !== 'text' || (p.tagKind !== 'room' && p.tagKind !== 'room-area')) continue;
    if (v.scale > 250) continue;
    const fontSize = Math.max(2.5, p.size || 2.5);
    const x = X(p.p[0]);
    const y = Y(p.p[1]) + (p.dy || 0);
    const box = textBoxPaper(x, y, p.s, fontSize, p.anchor || 'middle', 0);
    if (!canPlace(box, 0.35)) continue;
    addPlaced({ x, y, s: p.s, size: fontSize, anchor: p.anchor || 'middle', color: p.color || '#475569', bold: !!p.bold, ang: 0, box, kind: p.tagKind });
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
    for (const t of placed) {
      g += `<text x="${t.x.toFixed(2)}" y="${t.y.toFixed(2)}" font-size="${t.size}" text-anchor="${t.anchor}" dominant-baseline="middle" fill="${t.color}" ${t.bold ? 'font-weight="700"' : ''} ${t.ang ? `transform="rotate(${t.ang.toFixed(1)} ${t.x.toFixed(2)} ${t.y.toFixed(2)})"` : ''}>${esc(t.s)}</text>`;
    }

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
      const kx = v.box.x + 1.5;
      const ky = v.box.y + 1.5;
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
    body += `<text x="${v.box.x}" y="${hdr.titleY.toFixed(2)}" font-size="3.2" font-weight="700" dominant-baseline="middle" fill="#111">${esc(v.title)}</text>`;
    body += `<text x="${v.box.x}" y="${hdr.scaleY.toFixed(2)}" font-size="2.5" dominant-baseline="middle" fill="#555">Scale 1:${v.scale} at ${PAPER.name}</text>`;
    if (v.plan) body += northArrow(v.box.x + v.box.w - 10, v.box.y + 10, v.north) + scaleBar(hdr.barX, hdr.scaleY + 0.4, v.scale);
  });
  if (sh.extra.cover) body += coverBody(project, D, sh.opts, AREA);
  if (sh.extra.sheetList) body += sheetListBody(sh, AREA);
  if (sh.extra.areaSchedule) body += areaScheduleBody(sh, AREA);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAPER.w} ${PAPER.h}" width="${PAPER.w}mm" height="${PAPER.h}mm" font-family="Arial, Helvetica, sans-serif">
    ${defs ? `<defs>${defs}</defs>` : ''}
    <rect x="0" y="0" width="${PAPER.w}" height="${PAPER.h}" fill="#fff"/>
    <rect x="${PAPER.margin}" y="${PAPER.margin}" width="${PAPER.w - 2 * PAPER.margin}" height="${PAPER.h - 2 * PAPER.margin}" fill="none" stroke="#111" stroke-width=".5"/>
    ${body}${titleBlock(sh)}</svg>`;
}

function northArrow(x, y, turn = 0) {
  // a plan turned by `turn` radians (anticlockwise model axes) has north that far clockwise of up on paper
  const deg = (turn * 180) / Math.PI;
  return `<g${Math.abs(deg) > 0.05 ? ` transform="rotate(${deg.toFixed(1)} ${x} ${y})"` : ''}><path d="M${x},${y - 6} L${x + 3},${y + 4} L${x},${y + 2} L${x - 3},${y + 4}Z" fill="#111"/><text x="${x}" y="${y - 8}" font-size="3" text-anchor="middle" font-weight="700">N</text></g>`;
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
    <text x="${x + pad}" y="${topY + 10}" font-size="4.6" font-weight="700">${esc(tb.projectName)}</text>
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
    <text x="${AREA.x}" y="${AREA.y + 17}" font-size="3.0" fill="#555">${esc(tb.projectName)}${tb.altName ? ` · ${esc(tb.altName)}` : ''} · Figures directly from REA Spacio model</text>`;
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

  // T-035 Room check & furniture-fit summary counts in the area schedule
  const rc = sh.extra?.roomChecks;
  if (rc && rc.byType?.length && ty + 18 < AREA.y + AREA.h) {
    const ry = ty + 10;
    s += `<text x="${AREA.x}" y="${ry}" font-size="3.1" font-weight="700" fill="#0f172a">Room-size &amp; furniture-fit check summary (DBC 2021 Part B Table B.3 · blank rules = not checked)</text>`;
    const summaryLine = rc.byType.map((b) => `${b.label}: ${b.roomsPass} pass / ${b.roomsFail} fail / ${b.roomsNotChecked} not checked${b.furnitureFail ? ` (${b.furnitureFail} fit fail)` : ''}`).join('  |  ');
    s += `<text x="${AREA.x}" y="${ry + 5.2}" font-size="2.5" fill="#334155">${esc(summaryLine)}</text>`;
  }
  return s;
}

function coverBody(project, D, opts, AREA) {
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
  const order = { fail: 0, stale: 1, unverified: 1 }, listed = D.checks.map((c, i) => [c, i]).sort((p, q) => (order[p[0].status] ?? 2) - (order[q[0].status] ?? 2) || p[1] - q[1]).map((p) => p[0]);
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
      for (const p of v.prims) {
        const [ln, col] = LAYER[p.cls] || LAYER.text;
        if (p.t === 'poly') dx.poly(p.pts.map((q) => [q[0] + sx, q[1] + sy]), p.closed, dx.layer(ln, col));
        else if (p.t === 'path') for (const r of [p.shape.outer, ...(p.shape.holes || [])]) dx.poly(r.map((q) => [q[0] + sx, q[1] + sy]), true, dx.layer(ln, col));
        else if (p.t === 'text') {
          const textLayer = p.cls === 'dim' ? LAYER.dim : LAYER.text;
          dx.text(p.p[0] + sx, p.p[1] + sy - (p.dy ? (p.dy * v.scale) / 1000 : 0), p.s, (p.size * v.scale) / 1000, dx.layer(...textLayer), p.rot ? (p.rot * 180) / Math.PI : 0, 1);
        }
      }
      ox += b.w + 30;
    }
  }
  return dx.toString();
}
