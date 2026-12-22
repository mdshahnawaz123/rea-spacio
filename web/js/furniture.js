// T-035: Furnished unit plans & room-size / clearance checks.
// Furniture blocks are standard 2D concept dimensions (not code clauses), with dashed clearance zones.
// Room-size thresholds carry their exact Dubai Building Code (2021) clause; unverified thresholds
// remain null ("not set" -> "not checked"), never invented from memory.
import * as P from './poly.js';
import { roomsForUnit, wallFrame, largestRect, DBC_ROOMS } from './apartment-rooms.js';
import { UNIT_TYPES } from './model.js';
import { floorUse, floorLayout } from './parametric.js';

const UNIT_LABEL = Object.fromEntries(UNIT_TYPES.map((t) => [t.key, t.label]));
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/**
 * Standard 2D concept furniture block dimensions (metres) and functional clearances.
 * These are architectural planning dimensions for layout verification, not statutory code limits.
 */
export const FURNITURE_CATALOG = Object.freeze({
  double_bed: Object.freeze({ label: 'Double bed', w: 1.60, l: 2.00, clearLeft: 0.60, clearRight: 0.60, clearFoot: 0.60, clearHead: 0 }),
  single_bed: Object.freeze({ label: 'Single bed', w: 1.00, l: 2.00, clearLeft: 0.60, clearRight: 0, clearFoot: 0.60, clearHead: 0 }),
  wardrobe: Object.freeze({ label: 'Wardrobe', w: 1.50, l: 0.60, clearFront: 0.60 }),
  sofa: Object.freeze({ label: '3-seat sofa', w: 2.20, l: 0.90, clearFront: 0.50 }),
  coffee_table: Object.freeze({ label: 'Coffee table', w: 1.10, l: 0.60, clearFront: 0 }),
  dining_table: Object.freeze({ label: 'Dining table (4p)', w: 1.40, l: 0.85, clearAll: 0.60 }),
  kitchen_run: Object.freeze({ label: 'Kitchen run', w: 2.40, l: 0.60, clearFront: 1.00 }),
  wc: Object.freeze({ label: 'WC', w: 0.40, l: 0.65, clearFront: 0.60 }),
  basin: Object.freeze({ label: 'Basin', w: 0.55, l: 0.45, clearFront: 0.60 }),
  shower: Object.freeze({ label: 'Shower', w: 0.90, l: 0.90, clearFront: 0.60 }),
  bath: Object.freeze({ label: 'Bathtub', w: 1.70, l: 0.75, clearFront: 0.60 }),
});

/**
 * Dubai Building Code (2021 edition) residential room rule set.
 * Primary-read values come directly from DBC_ROOMS (apartment-rooms.js, DBC 2021 Part B).
 * Any value not verified in the official text is explicitly null ("not set" -> "not checked").
 */
export const DBC_ROOM_RULES = Object.freeze({
  living: Object.freeze({
    minArea: DBC_ROOMS.habitable.area,       // 10.5 m²
    minWidth: DBC_ROOMS.habitable.dim,       // 3.0 m
    maxDepthRatio: DBC_ROOMS.depth.ratio,    // 3× window wall width
    clearance: null,
    source: 'Dubai Building Code 2021, Part B, Table B.3 (10.5 m², 3.0 m min width) & B.6.5.2.2 (depth <= 3× width)',
  }),
  bedroom: Object.freeze({
    minArea: DBC_ROOMS.habitable.area,       // 10.5 m²
    minWidth: DBC_ROOMS.habitable.dim,       // 3.0 m
    maxDepthRatio: DBC_ROOMS.depth.ratio,    // 3× window wall width
    clearance: null,
    source: 'Dubai Building Code 2021, Part B, Table B.3 (10.5 m², 3.0 m min width) & B.6.5.2.2 (depth <= 3× width)',
  }),
  studio: Object.freeze({
    minArea: DBC_ROOMS.studio.area,          // 21.0 m² (unit total incl. kitchen & bath)
    minWidth: null,
    maxDepthRatio: null,
    clearance: null,
    source: 'Dubai Building Code 2021, Part B, Table B.3 (studio unit >= 21 m² incl. kitchen & bath); room width not set',
  }),
  kitchen: Object.freeze({
    minArea: DBC_ROOMS.kitchen.area,         // 5.4 m² (enclosed kitchen)
    minWidth: DBC_ROOMS.kitchen.dim,         // 1.8 m (enclosed kitchen)
    maxDepthRatio: null,
    clearance: null,                         // not verified in official text
    source: 'Dubai Building Code 2021, Part B, Table B.3 (enclosed kitchen >= 5.4 m², >= 1.8 m wide); fixture clearance not set',
  }),
  bath: Object.freeze({
    minArea: null,                           // not verified in official text
    minWidth: null,                          // not verified in official text
    maxDepthRatio: null,
    clearance: null,                         // not verified in official text
    source: 'not set — requires Dubai Building Code 2021 Part B Table B.3 bathroom row & sanitary clearance clauses',
  }),
  hall: Object.freeze({
    minArea: null,
    minWidth: null,
    maxDepthRatio: null,
    clearance: null,
    source: 'not set',
  }),
  store: Object.freeze({
    minArea: null,
    minWidth: null,
    maxDepthRatio: null,
    clearance: null,
    source: 'not set',
  }),
});

/** Clauses that still need official DBC 2021 text verification before thresholds can be enabled. */
export const DBC_UNVERIFIED_CLAUSES = Object.freeze([
  'Dubai Building Code 2021, Part B, Table B.3 — minimum bathroom / WC area and minimum width',
  'Dubai Building Code 2021, Part B / Part C — kitchen counter front clear floor space',
  'Dubai Building Code 2021, Part B / Part C — WC, basin, shower and bath front fixture clearances',
  'Dubai Building Code 2021, Part B, Table B.3 — minimum studio habitable zone width (beyond 21 m² total)',
]);

function rectRing(x0, y0, x1, y1, toW) {
  return [
    toW([x0, y0]),
    toW([x1, y0]),
    toW([x1, y1]),
    toW([x0, y1]),
  ];
}

function insideRoom(ring, roomShape, minRatio = 0.88) {
  if (!roomShape?.length) return true;
  const poly = [{ outer: P.ccw(ring), holes: [] }];
  const area = P.regionArea(poly);
  if (area < 1e-4) return false;
  const inter = P.regionArea(P.intersect(poly, roomShape));
  return inter >= area * minRatio;
}

/**
 * Local frame of a room, square to its walls. For a room that is not a rectangle the frame is the largest rectangle
 * inside it, so furniture is set out against real walls instead of the corners of a bounding box outside the room.
 */
function roomFrame(room) {
  if (P.regionPts(room.shape || []).length < 3) return null;
  const f = wallFrame(room.shape);
  let b = f.b;
  if (P.regionArea(room.shape) < 0.97 * b.w * b.h) b = largestRect(f.local, room.shape, f.toW, 0.9, 0.1)?.b || b;
  return { b, toL: f.toL, toW: f.toW, w: b.w, h: b.h, minDim: Math.min(b.w, b.h), maxDim: Math.max(b.w, b.h) };
}

/**
 * Place 2D furniture blocks and dashed clearance zones inside one room and test geometric fit.
 * Tests whether required furniture + clearances genuinely fit inside the room's polygon
 * (even when no area rule is set).
 */
export function furnishRoom(room, opts = {}) {
  const frame = roomFrame(room);
  if (!frame) {
    return { items: [], fitOk: false, fitIssue: 'furniture does not fit (no room geometry)' };
  }

  const { b, toW } = frame;
  // Orient working axes so U is the longer span (L) and V is the shorter span (S)
  const swap = b.h > b.w;
  const U = swap ? b.h : b.w;
  const V = swap ? b.w : b.h;
  const uv = (u, v) => (swap ? toW([b.x0 + v, b.y0 + u]) : toW([b.x0 + u, b.y0 + v]));
  const makeRect = (u0, v0, u1, v1) => [uv(u0, v0), uv(u1, v0), uv(u1, v1), uv(u0, v1)];

  const items = [];
  const pushItem = (kind, label, u0, v0, u1, v1, clr = null, detailLines = []) => {
    const rect = makeRect(u0, v0, u1, v1);
    const clearanceRect = clr ? makeRect(clr[0], clr[1], clr[2], clr[3]) : null;
    const bodyFits = insideRoom(rect, room.shape, 0.90);
    const clrFits = clearanceRect ? insideRoom(clearanceRect, room.shape, 0.85) : true;
    items.push({
      kind,
      label,
      rect,
      clearanceRect,
      details: detailLines.map((seg) => seg.map(([pu, pv]) => uv(pu, pv))),
      fits: bodyFits && clrFits,
      bodyFits,
      clrFits,
      // only a piece that is wholly inside the room is drawn, with its clearance zone cut off at the walls
      inside: insideRoom(rect, room.shape, 0.995),
      clearanceDrawn: clearanceRect && room.shape?.length ? P.intersect([{ outer: P.ccw(clearanceRect), holes: [] }], room.shape).map((sh) => sh.outer) : (clearanceRect ? [clearanceRect] : []),
    });
    return bodyFits && clrFits;
  };

  let fitOk = true;
  let fitIssue = null;
  const kind = room.kind || '';

  if (kind === 'bedroom' || kind === 'studio') {
    const bed = opts.singleBed ? FURNITURE_CATALOG.single_bed : FURNITURE_CATALOG.double_bed;
    const reqW = bed.w + bed.clearLeft + bed.clearRight; // 2.80 m for double bed
    const reqL = bed.l + bed.clearFoot + bed.clearHead;  // 2.60 m for double bed

    // Try orientation A: headboard against V=0 (needs U >= reqW, V >= reqL)
    // Try orientation B: headboard against U=0 (needs U >= reqL, V >= reqW)
    const fitsA = U + 1e-4 >= reqW && V + 1e-4 >= reqL;
    const fitsB = U + 1e-4 >= reqL && V + 1e-4 >= reqW;

    let bedPlacedOk = false;
    if (fitsB || (!fitsA && V >= U)) {
      // Headboard along u=0, bed extends along +U (length bed.l), width along V (centered)
      const vc = V / 2;
      const v0 = Math.max(0.05, vc - bed.w / 2);
      const v1 = v0 + bed.w;
      const u0 = 0.05;
      const u1 = u0 + bed.l;
      const clr = [
        Math.max(0, u0 - bed.clearHead),
        v0 - bed.clearLeft,
        u1 + bed.clearFoot,
        v1 + bed.clearRight,
      ];
      // Pillow line near headboard
      const pillow = [[u0 + 0.35, v0], [u0 + 0.35, v1]];
      bedPlacedOk = pushItem('bed', bed.label, u0, v0, u1, v1, clr, [pillow]) && fitsB;
      // Place wardrobe along opposite wall u=U if room remains
      const wd = FURNITURE_CATALOG.wardrobe;
      if (U - (u1 + bed.clearFoot) >= wd.l + 0.05 && V >= wd.w + 0.2) {
        const wu1 = U - 0.05;
        const wu0 = wu1 - wd.l;
        const wv0 = Math.max(0.1, (V - wd.w) / 2);
        pushItem('wardrobe', wd.label, wu0, wv0, wu1, wv0 + wd.w, [wu0 - wd.clearFront, wv0, wu1, wv0 + wd.w]);
      }
    } else {
      // Headboard along v=0, bed extends along +V (length bed.l), width along U (centered)
      const uc = Math.min(U / 2, Math.max(bed.clearLeft + bed.w / 2, (U - 0.8) / 2));
      const u0 = Math.max(0.05, uc - bed.w / 2);
      const u1 = u0 + bed.w;
      const v0 = 0.05;
      const v1 = v0 + bed.l;
      const clr = [
        u0 - bed.clearLeft,
        Math.max(0, v0 - bed.clearHead),
        u1 + bed.clearRight,
        v1 + bed.clearFoot,
      ];
      const pillow = [[u0, v0 + 0.35], [u1, v0 + 0.35]];
      bedPlacedOk = pushItem('bed', bed.label, u0, v0, u1, v1, clr, [pillow]) && fitsA;
      // Place wardrobe along u=U side wall if clear of bed side clearance
      const wd = FURNITURE_CATALOG.wardrobe;
      if (U - (u1 + bed.clearRight) >= wd.l + 0.05 && V >= wd.w + 0.2) {
        const wu1 = U - 0.05;
        const wu0 = wu1 - wd.l;
        const wv0 = Math.max(0.1, (V - wd.w) / 2);
        pushItem('wardrobe', wd.label, wu0, wv0, wu1, wv0 + wd.w, [wu0 - wd.clearFront, wv0, wu1, wv0 + wd.w]);
      }
    }

    if (!bedPlacedOk || (!fitsA && !fitsB)) {
      fitOk = false;
      fitIssue = `furniture does not fit (${bed.label} + clearances needs ${reqW.toFixed(1)} × ${reqL.toFixed(1)} m; room is ${r2(U)} × ${r2(V)} m)`;
    }

    // Studio also gets a compact dining/sofa seating set if length permits
    if (kind === 'studio' && U >= 4.8 && V >= 2.8) {
      const sf = FURNITURE_CATALOG.sofa;
      const su0 = U - sf.l - 0.15;
      const sv0 = Math.max(0.15, (V - sf.w) / 2);
      if (su0 > bed.l + bed.clearFoot + 0.4) {
        pushItem('sofa', sf.label, su0, sv0, su0 + sf.l, sv0 + sf.w, [su0 - sf.clearFront, sv0, su0 + sf.l, sv0 + sf.w]);
      }
    }
  } else if (kind === 'living') {
    const sf = FURNITURE_CATALOG.sofa;
    const ct = FURNITURE_CATALOG.coffee_table;
    const dt = FURNITURE_CATALOG.dining_table;
    const su0 = 0.25;
    const su1 = su0 + Math.min(sf.w, Math.max(1.5, U - 0.5));
    const sv0 = 0.12;
    const sv1 = sv0 + sf.l;
    const sofaOk = pushItem('sofa', sf.label, su0, sv0, su1, sv1, [su0, sv0, su1, sv1 + sf.clearFront]);
    // Coffee table in front of sofa
    const ctu0 = su0 + (su1 - su0 - ct.w) / 2;
    const ctv0 = sv1 + 0.45;
    if (ctv0 + ct.l <= V - 0.15 && ctu0 >= 0.1) {
      pushItem('coffee_table', ct.label, ctu0, ctv0, ctu0 + ct.w, ctv0 + ct.l);
    }
    // Dining table if room has room beside or beyond seating zone
    if (U >= sf.w + dt.w + 1.1 && V >= dt.l + 1.0) {
      const du0 = U - dt.w - 0.65;
      const dv0 = Math.max(0.55, (V - dt.l) / 2);
      pushItem('dining_table', dt.label, du0, dv0, du0 + dt.w, dv0 + dt.l, [
        du0 - dt.clearAll, dv0 - dt.clearAll, du0 + dt.w + dt.clearAll, dv0 + dt.l + dt.clearAll,
      ]);
    } else if (V >= sv1 + 0.45 + ct.l + dt.l + 0.9 && U >= dt.w + 1.0) {
      const du0 = Math.max(0.55, (U - dt.w) / 2);
      const dv0 = V - dt.l - 0.65;
      pushItem('dining_table', dt.label, du0, dv0, du0 + dt.w, dv0 + dt.l, [
        du0 - dt.clearAll, dv0 - dt.clearAll, du0 + dt.w + dt.clearAll, dv0 + dt.l + dt.clearAll,
      ]);
    }
    if (!sofaOk || V < sf.l + sf.clearFront + 0.4) {
      fitOk = false;
      fitIssue = `furniture does not fit (sofa + circulation needs ${(sf.l + sf.clearFront + 0.4).toFixed(1)} m depth; room is ${r2(U)} × ${r2(V)} m)`;
    }
  } else if (kind === 'kitchen') {
    const kr = FURNITURE_CATALOG.kitchen_run;
    const runLen = Math.max(1.2, U - 0.16);
    const u0 = 0.08;
    const u1 = u0 + runLen;
    const v0 = 0.05;
    const v1 = v0 + kr.l;
    // Sink + hob marks on counter
    const sinkBox = [[u0 + runLen * 0.2, v0 + 0.1], [u0 + runLen * 0.42, v0 + 0.1], [u0 + runLen * 0.42, v1 - 0.1], [u0 + runLen * 0.2, v1 - 0.1], [u0 + runLen * 0.2, v0 + 0.1]];
    const okRun = pushItem('kitchen_run', kr.label, u0, v0, u1, v1, [u0, v0, u1, v1 + kr.clearFront], [sinkBox]);
    if (!okRun || V + 1e-4 < kr.l + kr.clearFront) {
      fitOk = false;
      fitIssue = `furniture does not fit (kitchen run + 1.0 m work clearance needs ${(kr.l + kr.clearFront).toFixed(1)} m; room width is ${r2(V)} m)`;
    }
  } else if (kind === 'bath') {
    const wc = FURNITURE_CATALOG.wc;
    const bs = FURNITURE_CATALOG.basin;
    const sh = FURNITURE_CATALOG.shower;
    const bt = FURNITURE_CATALOG.bath;
    const useTub = U >= 2.4 && V >= 1.6;
    let bOk = true;
    if (useTub) {
      bOk = pushItem('bath', bt.label, U - bt.l - 0.05, 0.05, U - 0.05, 0.05 + bt.w, [U - bt.l - bt.clearFront, 0.05, U - 0.05, 0.05 + bt.w]) && bOk;
    } else {
      bOk = pushItem('shower', sh.label, U - sh.w - 0.05, 0.05, U - 0.05, 0.05 + sh.l, [U - sh.w - sh.clearFront, 0.05, U - 0.05, 0.05 + sh.l]) && bOk;
    }
    bOk = pushItem('wc', wc.label, 0.15, 0.05, 0.15 + wc.w, 0.05 + wc.l, [0.15, 0.05, 0.15 + wc.w, 0.05 + wc.l + wc.clearFront]) && bOk;
    bOk = pushItem('basin', bs.label, 0.72, 0.05, 0.72 + bs.w, 0.05 + bs.l, [0.72, 0.05, 0.72 + bs.w, 0.05 + bs.l + bs.clearFront]) && bOk;
    if (!bOk || V < 1.35 || U < 1.75) {
      fitOk = false;
      fitIssue = `furniture does not fit (sanitary fixtures + clearances; room is ${r2(U)} × ${r2(V)} m)`;
    }
  }

  return { items, fitOk, fitIssue, dims: { u: r2(U), v: r2(V) } };
}

/**
 * Evaluate room-size, clearance, and furniture-fit checks against the sourced rule set.
 * Blank / null thresholds return status "not checked" (never invented values).
 */
export function checkRoom(room, opts = {}) {
  const baseRule = DBC_ROOM_RULES[room.kind] || { minArea: null, minWidth: null, maxDepthRatio: null, clearance: null, source: 'not set' };
  const override = opts.ruleOverrides?.[room.kind] || {};
  const rule = {
    minArea: 'minArea' in override ? override.minArea : baseRule.minArea,
    minWidth: 'minWidth' in override ? override.minWidth : baseRule.minWidth,
    maxDepthRatio: 'maxDepthRatio' in override ? override.maxDepthRatio : baseRule.maxDepthRatio,
    clearance: 'clearance' in override ? override.clearance : baseRule.clearance,
    source: override.source || baseRule.source,
  };

  const frame = roomFrame(room);
  const area = Number.isFinite(room.area) ? room.area : (room.shape?.length ? P.regionArea(room.shape) : 0);
  const minDim = frame ? frame.minDim : Math.min(Number(room.width) || 0, Number(room.depth) || 0);
  const furn = furnishRoom(room, opts);

  const checks = [];
  // 1. Min area check
  if (rule.minArea == null || rule.minArea === '') {
    checks.push({ id: 'minArea', label: 'Min. room area', status: 'not checked', value: `${r2(area)} m²`, threshold: 'not set', source: rule.source });
  } else {
    const targetArea = room.kind === 'studio' && Number.isFinite(opts.unitArea) ? opts.unitArea : area;
    const pass = targetArea >= Number(rule.minArea) - 0.05;
    checks.push({ id: 'minArea', label: 'Min. room area', status: pass ? 'pass' : 'fail', value: `${r2(targetArea)} m²`, threshold: `>= ${rule.minArea} m²`, source: rule.source });
  }

  // 2. Min width check
  if (rule.minWidth == null || rule.minWidth === '') {
    checks.push({ id: 'minWidth', label: 'Min. room width', status: 'not checked', value: `${r2(minDim)} m`, threshold: 'not set', source: rule.source });
  } else {
    const pass = minDim >= Number(rule.minWidth) - 0.01;
    checks.push({ id: 'minWidth', label: 'Min. room width', status: pass ? 'pass' : 'fail', value: `${r2(minDim)} m`, threshold: `>= ${rule.minWidth} m`, source: rule.source });
  }

  // 3. Kitchen / bathroom clearance rule (if sourced or user-entered)
  if (room.kind === 'kitchen' || room.kind === 'bath') {
    if (rule.clearance == null || rule.clearance === '') {
      checks.push({ id: 'clearance', label: 'Fixture clearance', status: 'not checked', value: '—', threshold: 'not set', source: rule.source });
    } else {
      const clearAvail = frame ? Math.max(0, frame.minDim - (room.kind === 'kitchen' ? 0.6 : 0.65)) : 0;
      const pass = clearAvail >= Number(rule.clearance) - 0.01;
      checks.push({ id: 'clearance', label: 'Fixture clearance', status: pass ? 'pass' : 'fail', value: `${r2(clearAvail)} m`, threshold: `>= ${rule.clearance} m`, source: rule.source });
    }
  }

  // 4. Furniture fit as a geometric test (runs even when no area rule is set)
  if (['bedroom', 'studio', 'living', 'kitchen', 'bath'].includes(room.kind)) {
    checks.push({
      id: 'furnitureFit',
      label: 'Furniture fit',
      status: furn.fitOk ? 'pass' : 'fail',
      value: furn.fitOk ? 'fits' : 'furniture does not fit',
      threshold: 'standard block + clearance',
      source: 'Geometric fit check (FURNITURE_CATALOG)',
      issue: furn.fitIssue,
    });
  }

  const anyFail = checks.some((c) => c.status === 'fail');
  const anyPass = checks.some((c) => c.status === 'pass');
  const status = anyFail ? 'fail' : (anyPass ? 'pass' : 'not checked');

  return {
    kind: room.kind,
    label: room.label || room.kind,
    area: r2(area),
    minDim: r2(minDim),
    status,
    fitOk: furn.fitOk,
    fitIssue: furn.fitIssue,
    checks,
    furniture: furn,
    shape: room.shape || [],
  };
}

/**
 * Convert a furnishRoom() result into drawings.js primitives (DXF layer A-FURN).
 */
export function furniturePrims(furnResult, transformPt = null) {
  const mapPts = (pts) => (transformPt ? pts.map(transformPt) : pts);
  const out = [];
  const drawn = [];
  for (const it of furnResult?.items || []) {
    // a block that would stand through a wall or on top of another is left out; the room is already marked FIT FAIL
    // where the piece is one it needs
    const body = [{ outer: P.ccw(it.rect), holes: [] }];
    if (it.inside === false || drawn.some((d) => P.regionArea(P.intersect(body, d)) > 0.02)) continue;
    drawn.push(body);
    for (const ring of it.clearanceDrawn || (it.clearanceRect ? [it.clearanceRect] : [])) {
      out.push({ t: 'poly', pts: mapPts(ring), closed: true, cls: 'furnClr' });
    }
    out.push({ t: 'poly', pts: mapPts(it.rect), closed: true, cls: 'furn' });
    for (const seg of it.details || []) {
      out.push({ t: 'poly', pts: mapPts(seg), closed: false, cls: 'furn' });
    }
  }
  return out;
}

/**
 * Run room-size, clearance, and furniture-fit checks across every residential home in design D.
 */
export function analyzeDesignRooms(D, project, opts = {}) {
  const byType = {};
  for (const t of UNIT_TYPES) {
    byType[t.key] = {
      key: t.key,
      label: t.label,
      units: 0,
      unitsPass: 0,
      unitsFail: 0,
      rooms: 0,
      roomsPass: 0,
      roomsFail: 0,
      roomsNotChecked: 0,
      furnitureFail: 0,
    };
  }

  const units = [];
  let totalRooms = 0, totalPass = 0, totalFail = 0, totalNotChecked = 0, totalFurnFail = 0;

  for (const [bIdx, x] of (D?.masses || []).entries()) {
    const bName = x.m.name || `Building ${bIdx + 1}`;
    for (let k = 0; k < x.m.floors; k++) {
      if (floorUse(x.m, k) !== 'residential') continue;
      const L = floorLayout(x, k);
      const access = [...(L.corridor || []), ...(L.cores || [])];
      for (const [uIdx, u] of (L.units || []).entries()) {
        if (!u.shape?.length) continue;
        const others = (L.units || []).filter((v) => v !== u).flatMap((v) => v.shape || []);
        let rmRes;
        try {
          rmRes = roomsForUnit(u, access, others);
        } catch {
          rmRes = { rooms: [] };
        }
        const uArea = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : (Number(u.area) || 0);
        const roomReports = (rmRes.rooms || []).map((rm) => checkRoom(rm, { ...opts, unitArea: uArea }));
        const unitFail = roomReports.some((r) => r.status === 'fail');
        const unitFurnFail = roomReports.filter((r) => !r.fitOk).length;

        const bucket = byType[u.type];
        if (bucket) {
          bucket.units += 1;
          if (unitFail) bucket.unitsFail += 1;
          else bucket.unitsPass += 1;
        }
        for (const rr of roomReports) {
          totalRooms += 1;
          if (rr.status === 'pass') totalPass += 1;
          else if (rr.status === 'fail') totalFail += 1;
          else totalNotChecked += 1;
          if (!rr.fitOk) totalFurnFail += 1;
          if (bucket) {
            bucket.rooms += 1;
            if (rr.status === 'pass') bucket.roomsPass += 1;
            else if (rr.status === 'fail') bucket.roomsFail += 1;
            else bucket.roomsNotChecked += 1;
            if (!rr.fitOk) bucket.furnitureFail += 1;
          }
        }

        units.push({
          unitId: `B${bIdx + 1}-F${String(k + 1).padStart(2, '0')}-U${String(uIdx + 1).padStart(2, '0')}`,
          building: bName,
          floor: k + 1,
          type: u.type,
          typeLabel: UNIT_LABEL[u.type] || u.type,
          area: r2(uArea),
          status: unitFail ? 'fail' : (roomReports.length ? 'pass' : 'not checked'),
          furnitureFail: unitFurnFail,
          rooms: roomReports,
        });
      }
    }
  }

  return {
    units,
    byType: Object.values(byType).filter((b) => b.units > 0),
    totals: {
      units: units.length,
      rooms: totalRooms,
      pass: totalPass,
      fail: totalFail,
      notChecked: totalNotChecked,
      furnitureFail: totalFurnFail,
    },
    unverifiedClauses: DBC_UNVERIFIED_CLAUSES,
  };
}
