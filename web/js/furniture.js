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
  kitchen_run: Object.freeze({ label: 'Kitchen run', w: 2.40, l: 0.60, clearFront: 1.20 }),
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

const OPEN_KITCHEN = Object.freeze({ minArea: null, minWidth: null, maxDepthRatio: null, clearance: null, source: 'not set: Dubai Building Code 2021, Table B.3 sets a minimum for enclosed kitchens only' });

/** Clauses that still need official DBC 2021 text verification before thresholds can be enabled. */
export const DBC_UNVERIFIED_CLAUSES = Object.freeze([
  'Dubai Building Code 2021, Part B, Table B.3 — minimum bathroom / WC area and minimum width',
  'Dubai Building Code 2021, Part B / Part C — kitchen counter front clear floor space',
  'Dubai Building Code 2021, Part B / Part C — WC, basin, shower and bath front fixture clearances',
  'Dubai Building Code 2021, Part B, Table B.3 — minimum studio habitable zone width (beyond 21 m² total)',
]);

function insideRoom(ring, roomShape, minRatio = 0.88) {
  if (!roomShape?.length) return true;
  const poly = [{ outer: P.ccw(ring), holes: [] }];
  const area = P.regionArea(poly);
  if (area < 1e-4) return false;
  return P.covers(roomShape, poly[0].outer, area * minRatio);
}

/**
 * Local frame of a room, square to its walls. For a room that is not a rectangle the frame is the largest rectangle
 * inside it, so furniture is set out against real walls instead of the corners of a bounding box outside the room.
 */
function roomFrame(room) {
  if (!room?.keep) return findFrame(room);
  if (!frames.has(room)) frames.set(room, findFrame(room));
  return frames.get(room);
}
const frames = new WeakMap();      // rooms from apartment-rooms.js are shared between equal homes and never changed

function findFrame(room) {
  if (P.regionPts(room.shape || []).length < 3) return null;
  const f = wallFrame(room.shape);
  let b = f.b;
  if (P.regionArea(room.shape) < 0.97 * b.w * b.h) b = largestRect(f.local, room.shape, f.toW, 0.9, 0.1)?.b || b;
  return { b, toL: f.toL, toW: f.toW, w: b.w, h: b.h, minDim: Math.min(b.w, b.h), maxDim: Math.max(b.w, b.h) };
}

/** The four walls a piece can stand against, in the room's own frame: 'S' v = 0, 'N' v = V, 'W' u = 0, 'E' u = U. */
const WALL_SIDES = ['S', 'N', 'W', 'E'];
const hit = (p, q, by = 0.02) => Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > by && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > by;

/**
 * Place 2D furniture blocks and dashed clearance zones inside one room and test geometric fit.
 * Every piece stands against a wall (the dining table free in the room), clear of door swings (room.keep, from
 * apartment-rooms.js) and with its own clearance zone free of other pieces. fitOk is false where a piece the room needs
 * has no such place, even when no area rule is set.
 */
export function furnishRoom(room, opts = {}) {
  // equal homes on other floors share their room objects, so each room is furnished once
  if (!room?.keep || opts.singleBed) return placeFurniture(room, opts);
  let out = furnished.get(room);
  if (!out) furnished.set(room, out = placeFurniture(room, opts));
  return out;
}
const furnished = new WeakMap();

function placeFurniture(room, opts) {
  const frame = roomFrame(room);
  if (!frame) return { items: [], fitOk: false, fitIssue: 'furniture does not fit (no room geometry)' };
  const { b, toW, toL } = frame, U = b.w, V = b.h, kind = room.kind || '';
  const G = 0.05;                                                      // gap between a piece and its wall
  const local = (pts) => { const q = P.bbox(pts.map(toL)); return [q.x0 - b.x0, q.y0 - b.y0, q.x1 - b.x0, q.y1 - b.y0]; };
  const keep = (room.keep || []).map(local);
  const sideOfWindow = new Set((room.windows || []).map((w) => {
    const q = local([w.a, w.b]);
    return q[2] - q[0] > q[3] - q[1] ? (q[1] < V / 2 ? 'S' : 'N') : (q[0] < U / 2 ? 'W' : 'E');
  }));
  const uv = ([u, v]) => toW([b.x0 + u, b.y0 + v]);
  const ring = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(uv);
  /** Rectangle standing on a wall: from t to t + w along it, and from d0 to d1 into the room. */
  const on = (side, t, w, d0, d1) => (side === 'S' ? [t, d0, t + w, d1] : side === 'N' ? [t, V - d1, t + w, V - d0] : side === 'W' ? [d0, t, d1, t + w] : [U - d1, t, U - d0, t + w]);
  const lengthOf = (side) => (side === 'S' || side === 'N' ? U : V);
  const within = (r) => r[0] >= -0.011 && r[1] >= -0.011 && r[2] <= U + 0.011 && r[3] <= V + 0.011;

  const spots = (L, w, step = 0.15) => {                                // middle first, then outwards
    const lo = G, hi = L - w - G, out = [];
    if (hi < lo - 0.011) return out;
    const m = Math.max(lo, (L - w) / 2);
    out.push(m, lo, hi);
    for (let d = step; d < m - lo; d += step) out.push(m - d, m + d);
    return out;
  };
  /** Places for a piece w along the wall and l deep, with clearances beside it and in front, clear of what is placed. */
  function* places(piece, w, l, { side = 0, front = 0, sides = WALL_SIDES, placed = [], step } = {}) {
    for (const wall of sides) for (const t of spots(lengthOf(wall), w, step)) {
      if (t - side < -0.011 || t + w + side > lengthOf(wall) + 0.011) continue;
      const body = on(wall, t, w, G, G + l), clear = on(wall, t - side, w + 2 * side, 0, G + l + front);
      if (!within(clear) || keep.some((k) => hit(k, body))) continue;
      if (placed.some((p) => hit(p.body, clear) || hit(p.clear, body))) continue;
      yield { ...piece, wall, t, w, l, body, clear };
    }
  }
  const items = [];
  const push = (x, details = []) => {
    const rect = ring(x.body), clearanceRect = x.noClear ? null : ring(x.clear);
    const bodyFits = insideRoom(rect, room.shape, 0.9), clrFits = clearanceRect ? insideRoom(clearanceRect, room.shape, 0.85) : true;
    items.push({
      kind: x.kind, label: x.label, rect, clearanceRect, details: details.map((seg) => seg.map(uv)), fits: bodyFits && clrFits, bodyFits, clrFits,
      // only a piece that is wholly inside the room is drawn, with its clearance zone cut off at the walls
      inside: insideRoom(rect, room.shape, 0.995),
      clearanceDrawn: clearanceRect && room.shape?.length ? P.intersect([{ outer: P.ccw(clearanceRect), holes: [] }], room.shape).map((sh) => sh.outer) : (clearanceRect ? [clearanceRect] : []),
    });
  };
  const C = FURNITURE_CATALOG, size = `${r2(Math.max(U, V))} × ${r2(Math.min(U, V))} m`;
  let fitOk = true, fitIssue = null;
  const fail = (text) => { fitOk = false; fitIssue = `furniture does not fit (${text}; room is ${size})`; };
  const line = (x, d) => { const r = on(x.wall, x.t, x.w, d, d); return [[r[0], r[1]], [r[2], r[3]]]; };
  const make = (key, extra) => ({ kind: key, label: C[key].label, ...extra });

  if (kind === 'bedroom' || kind === 'studio') {
    const bed = opts.singleBed ? C.single_bed : C.double_bed, wd = C.wardrobe, sf = C.sofa;
    // headboard on a solid wall if there is one, never under the window unless nothing else works
    const walls = [...WALL_SIDES].sort((p, q) => sideOfWindow.has(p) - sideOfWindow.has(q));
    let best = null, tries = 0;
    for (const p of places({ kind: 'bed', label: bed.label }, bed.w, bed.l, { side: bed.clearLeft, front: bed.clearFoot, sides: walls })) {
      const w = places(make('wardrobe'), wd.w, wd.l, { front: wd.clearFront, placed: [p] }).next().value;
      let s = null;
      if (w && kind === 'studio') s = places(make('sofa'), sf.w, sf.l, { front: sf.clearFront, placed: [p, w] }).next().value;
      const score = (w ? 4 : 0) + (s ? 2 : 0) - (sideOfWindow.has(p.wall) ? 1 : 0) - 0.4 * Math.abs(p.t + p.w / 2 - lengthOf(p.wall) / 2) / lengthOf(p.wall);
      if (!best || score > best.score) best = { score, p, w, s };
      if ((w && (s || kind !== 'studio') && !sideOfWindow.has(p.wall)) || ++tries > 60) break;
    }
    if (best) {
      push(best.p, [line(best.p, 0.4)]);
      if (best.w) push(best.w);
      if (best.s) push(best.s);
    } else fail(`${bed.label} + clearances needs ${(bed.w + bed.clearLeft + bed.clearRight).toFixed(1)} × ${(bed.l + bed.clearFoot).toFixed(1)} m clear of the doors`);
  } else if (kind === 'living') {
    const sf = C.sofa, ct = C.coffee_table, dt = C.dining_table, front = 0.35 + ct.l + 0.3;
    const walls = [...WALL_SIDES].sort((p, q) => sideOfWindow.has(p) - sideOfWindow.has(q));
    const table = (placed) => {
      const a = dt.clearAll;
      for (const [w, l] of U >= V ? [[dt.w, dt.l], [dt.l, dt.w]] : [[dt.l, dt.w], [dt.w, dt.l]]) {
        let far = null;
        for (let u = a; u + w + a <= U + 0.01; u += 0.25) for (let v = a; v + l + a <= V + 0.01; v += 0.25) {
          const body = [u, v, u + w, v + l], clear = [u - a, v - a, u + w + a, v + l + a];
          if (keep.some((k) => hit(k, body)) || placed.some((p) => hit(p.body, clear) || hit(p.clear, body))) continue;
          const d = Math.min(...placed.map((p) => Math.hypot((p.body[0] + p.body[2]) / 2 - u - w / 2, (p.body[1] + p.body[3]) / 2 - v - l / 2)));
          if (!far || d > far.d) far = { ...make('dining_table'), body, clear, d };
        }
        if (far) return far;
      }
      return null;
    };
    let best = null, tries = 0;
    for (const deep of [front, sf.clearFront]) {
      for (const p of places(make('sofa'), sf.w, sf.l, { front: deep, sides: walls, step: 0.4 })) {
        const t = table([p]), score = (t ? 4 : 0) + (sideOfWindow.has(p.wall) ? 0 : 1);
        if (!best || score > best.score) best = { score, p, t, deep };
        if (score === 5 || ++tries > 24) break;
      }
      if (best) break;
    }
    if (best) {
      const p = { ...best.p, clear: on(best.p.wall, best.p.t, sf.w, 0, G + sf.l + sf.clearFront) };
      push(p);
      if (best.deep === front) push({ ...make('coffee_table'), noClear: true, body: on(p.wall, p.t + (sf.w - ct.w) / 2, ct.w, G + sf.l + 0.35, G + sf.l + 0.35 + ct.l) });
      if (best.t) push(best.t);
    } else fail(`sofa + circulation needs ${sf.w.toFixed(1)} × ${(sf.l + sf.clearFront).toFixed(1)} m clear of the doors`);
  } else if (kind === 'kitchen') {
    const kr = C.kitchen_run, minRun = 1.5;
    // the longest stretch of wall that no door needs, up to 4.2 m of counter
    let best = null;
    for (const wall of WALL_SIDES) {
      const L = lengthOf(wall), cuts = [G, L - G];
      if ((wall === 'S' || wall === 'N' ? V : U) < G + kr.l + kr.clearFront - 0.06) continue;
      const block = keep.filter((k) => hit(k, on(wall, 0, L, 0, G + kr.l))).map((k) => (wall === 'S' || wall === 'N' ? [k[0], k[2]] : [k[1], k[3]]));
      for (const k of block) cuts.push(...k);
      for (const p of cuts) for (const q of cuts) {
        const len = Math.min(q - p, 4.2);
        if (len < minRun || p < G - 1e-6 || q > L - G + 1e-6 || block.some((k) => Math.min(k[1], q) - Math.max(k[0], p) > 0.02)) continue;
        const score = len - (sideOfWindow.has(wall) ? 0.1 : 0);
        if (!best || score > best.score) best = { ...make('kitchen_run'), score, wall, t: p, w: len, l: kr.l, body: on(wall, p, len, G, G + kr.l), clear: on(wall, p, len, 0, G + kr.l + kr.clearFront) };
      }
    }
    if (best) {
      const box = (s0, s1) => { const r = on(best.wall, best.t + best.w * s0, best.w * (s1 - s0), G + 0.1, G + kr.l - 0.1); return [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]], [r[0], r[1]]]; };
      push(best, [box(0.15, 0.4), box(0.62, 0.87)]);
    } else fail(`a counter of ${minRun.toFixed(1)} m with ${kr.clearFront.toFixed(1)} m clear in front needs ${(kr.l + kr.clearFront).toFixed(1)} m of width`);
  } else if (kind === 'bath') {
    const key = Math.max(U, V) >= 2.4 && Math.min(U, V) >= 1.6 ? ['bath', 'shower'] : ['shower'];
    let best = null;
    search: for (const k of key) {
      const f = C[k]; let n = 0;
      for (const p of places(make(k), f.w, f.l, { front: f.clearFront })) {
        // a shower or bathtub stands in a corner
        const L = lengthOf(p.wall);
        if (p.t > G + 0.01 && p.t < L - p.w - G - 0.01) continue;
        for (const q of places(make('wc'), C.wc.w, C.wc.l, { front: C.wc.clearFront, placed: [p], step: 0.1 })) {
          const s = places(make('basin'), C.basin.w, C.basin.l, { front: C.basin.clearFront, placed: [p, q], step: 0.1 }).next().value;
          if (s) { best = [p, q, s]; break search; }
          if (++n > 80) break;
        }
      }
    }
    // clearances of WC and basin may overlap (one person uses the room); try that before giving up
    if (!best) out: for (const p of places(make('shower'), C.shower.w, C.shower.l, { front: 0.6 })) for (const q of places(make('wc'), C.wc.w, C.wc.l, { front: C.wc.clearFront, step: 0.1 })) {
      if (hit(p.body, q.body) || hit(p.body, q.clear)) continue;
      for (const s of places(make('basin'), C.basin.w, C.basin.l, { front: C.basin.clearFront, step: 0.1 })) if (![p, q].some((x) => hit(x.body, s.body) || hit(x.body, s.clear)) && !hit(q.clear, s.body)) { best = [p, q, s]; break out; }
    }
    if (best) best.forEach((x) => push(x)); else fail('shower, WC and basin with their clearances');
  }
  return { items, fitOk, fitIssue, dims: { u: r2(Math.max(U, V)), v: r2(Math.min(U, V)) } };
}

/**
 * Evaluate room-size, clearance, and furniture-fit checks against the sourced rule set.
 * Blank / null thresholds return status "not checked" (never invented values).
 */
export function checkRoom(room, opts = {}) {
  // the kitchen minimums of Table B.3 are for an enclosed kitchen, not for one open to the living room
  const baseRule = (room.kind === 'kitchen' && room.enclosed === false ? OPEN_KITCHEN : DBC_ROOM_RULES[room.kind]) || { minArea: null, minWidth: null, maxDepthRatio: null, clearance: null, source: 'not set' };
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
      const access = { corridor: L.corridor || [], cores: L.cores || [] };
      for (const [uIdx, u] of (L.planUnits || L.units || []).entries()) {       // a planned house has its rooms on every floor
        if (!u.shape?.length || u.noRooms) continue;
        const others = (L.units || []).filter((v) => v !== u).flatMap((v) => v.shape || []);
        let rmRes;
        try {
          rmRes = L.planUnits ? { rooms: u.rooms } : roomsForUnit(u, access, others);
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
