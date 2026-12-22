// Rooms inside each apartment of a generated floor plan: entry hall, kitchen and bathrooms on the corridor side
// (they need no window), living room and bedrooms on the facade side. Rooms are rectangles set out in the home's own
// frame and clipped to its real outline, so every area is measured. Room sizes are checked against the Dubai
// Building Code 2021, Table B.3 and B.6.5.2.2 (read in the official text). Concept layout: no doors, walls have no
// thickness, bathrooms are a fixed module.
import * as P from './poly.js';

/** DBC 2021 Table B.3 minimums, and the room-depth rule of B.6.5.2.2. */
export const DBC_ROOMS = {
  habitable: { area: 10.5, dim: 3.0, clause: 'DBC Table B.3: living room or bedroom at least 10.5 m² and 3 m wide' },
  studio: { area: 21, clause: 'DBC Table B.3: studio at least 21 m² including bathroom and kitchen' },
  kitchen: { area: 5.4, dim: 1.8, clause: 'DBC Table B.3: enclosed kitchen at least 5.4 m² and 1.8 m wide' },
  depth: { ratio: 3, clause: 'DBC B.6.5.2.2: room depth at most 3 × the window wall width' },
};
/** Concept modules (not code values): entry hall and bathroom widths along the corridor wall. */
export const ROOM_MODULES = { hall: 1.4, bath: 1.9 };
/** A home filling at least this share of its bounding rectangle is set out as that rectangle. */
const SQUARE_FILL = 0.97;
const BEDS = { studio: 0, b1: 1, b2: 2, b3: 3, b4: 4 };
const BATHS = { studio: 1, b1: 1, b2: 2, b3: 2, b4: 3 };
const r2 = (v) => Math.round(v * 100) / 100;

/** A home's outline without the hairline spurs (under 12 cm wide) a floor layout can leave behind: they are not
 *  floor space, but they stretch the bounding box and draw as a stray wall. */
export function trimSpurs(region) {
  const out = P.offset(P.offset(region, -0.06), 0.06);
  return out.length && P.regionArea(out) > 0.9 * P.regionArea(region) ? out : region;
}

/** The direction most of the walls run in (radians, within ±45°). Unlike the minimum-area rectangle, this does not
 *  tilt for an L-shaped or notched outline whose walls are straight and square. */
export function wallAngle(region) {
  const Q = Math.PI / 2, edges = [];
  for (const s of region) for (const ring of [s.outer, ...(s.holes || [])]) for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > 1e-6) edges.push({ len, a: Math.atan2(q[1] - p[1], q[0] - p[0]) });
  }
  const off = (x, y) => { const d = x - y; return d - Q * Math.round(d / Q); };      // difference between two directions, mod 90°
  let best = 0, bw = 0;
  for (const e of edges) {
    const w = edges.reduce((t, f) => t + (Math.abs(off(f.a, e.a)) < 0.02 ? f.len : 0), 0);
    if (w > bw + 1e-9) { bw = w; best = off(e.a, 0); }
  }
  return best;
}

/** A frame square to a shape's walls: local bounding box (b) and the transforms to and from the world. */
export function wallFrame(region) {
  const pts = P.regionPts(region), a = wallAngle(region), c = P.mrr(pts).c;
  const toL = (p) => P.rot(p, c, -a), toW = (p) => P.rot(p, c, a), local = pts.map(toL);
  return { angle: a, c, toL, toW, local, b: P.bbox(local) };
}

/** The side of the home's bounding frame nearest the corridor or core: 'bottom' | 'top' | 'left' | 'right' (local frame). */
function entrySide(local, access) {
  const b = local.b, mids = { bottom: [(b.x0 + b.x1) / 2, b.y0], top: [(b.x0 + b.x1) / 2, b.y1], left: [b.x0, (b.y0 + b.y1) / 2], right: [b.x1, (b.y0 + b.y1) / 2] };
  let best = 'bottom', bd = Infinity;
  for (const [side, p] of Object.entries(mids)) {
    const w = local.toW(p);
    let d = Infinity;
    for (const s of access) d = Math.min(d, P.inShape(w, s) ? 0 : P.ringDist(w, s.outer));
    if (d < bd - 1e-6) { bd = d; best = side; }
  }
  return best;
}

/**
 * Rooms of one home. unit: {shape (region), type, area}; access: corridor and core shapes of the floor;
 * others: the shapes of the neighbouring homes (so living rooms and bedrooms are only put on a real outside wall).
 * Returns { rooms: [{kind, label, shape, area, width, depth}], checks: [{rule, clause, ok, value}], ok, frame: {width, depth, side} }
 */
export function roomsForUnit(home, access, others = []) {
  const unit = { ...home, shape: trimSpurs(home.shape) };
  const { toL, toW, local: localPts, b } = wallFrame(unit.shape);
  const local = { b, toW };
  const near = access?.length ? entrySide(local, access) : 'bottom';
  const flagged = (fill) => ({ rooms: [], checks: [{ rule: 'Regular outline', clause: 'Rooms are set out as rectangles; this home is too irregular for a reliable room layout', ok: false, value: `${Math.round(fill * 100)}% of its bounding rectangle` }], ok: false, irregular: true, frame: { width: r2(b.w), depth: r2(b.h), side: near } });
  const fill = unit.area / Math.max(0.01, b.w * b.h);
  if (fill >= SQUARE_FILL) return roomsForRect(unit, b, toW, access, others, null, near);
  // A home that is not a rectangle (typically a corner home wrapping the end of the corridor, or one with a notch):
  // its largest rectangle is set out as the main part, so no room is cut through by the outline. Each other part
  // becomes one more room (a bedroom if it reaches the code size, else a store); a strip too narrow to be a room
  // is added to the room beside it. Where the outline only steps or chamfers, setting out the whole bounding
  // rectangle can keep more bedrooms whole; then that is used.
  const whole = () => { const r = roomsForRect(unit, b, toW, access, others, null, near); return { ...r, rooms: absorbStrips(r.rooms) }; };
  const main = largestRect(localPts, unit.shape, toW);
  if (!main || main.area < (fill < 0.8 ? 0.55 : 0.75) * unit.area) return fill < 0.8 ? flagged(fill) : whole();
  const mainShape = P.intersect([{ outer: main.ring, holes: [] }], unit.shape);
  const pieces = P.difference(unit.shape, mainShape).filter((x) => P.shapeArea(x) >= 0.05);
  const H = DBC_ROOMS.habitable, extra = [], strips = [];
  let bedsLeft = BEDS[unit.type] ?? 1;
  for (const leg of pieces) {
    if (isStrip([leg])) { strips.push(leg); continue; }
    const lb = P.bbox(leg.outer.map(toL)), area = r2(P.shapeArea(leg)), dim = Math.min(lb.w, lb.h);
    // a bedroom needs a part at least 3 m wide of at least 10.5 m² (the part of the leg that survives a 1.5 m inset and outset)
    const wide = P.regionArea(P.offset(P.offset([leg], -(H.dim / 2 - 0.02)), H.dim / 2 - 0.02));
    const isBed = bedsLeft > 0 && wide >= H.area;
    if (isBed) bedsLeft--;
    extra.push({ kind: isBed ? 'bedroom' : 'store', label: isBed ? 'Bed' : 'Store', shape: [leg], area, width: r2(Math.max(lb.w, lb.h)), depth: r2(dim), full: r2(lb.w * lb.h) });
  }
  const sub = roomsForRect({ ...unit, shape: mainShape, area: P.regionArea(mainShape) }, main.b, toW, access, others, bedsLeft, entrySide({ b: main.b, toW }, access || []));
  const rooms = [...sub.rooms, ...extra], bedsAll = rooms.filter((x) => x.kind === 'bedroom');
  attachStrips(rooms, strips);
  if (bedsAll.length > 1) bedsAll.forEach((x, i) => { x.label = `Bed ${i + 1}`; });
  const want = BEDS[unit.type] ?? 1;
  const checks = sub.checks.filter((x) => x.rule !== 'Bedrooms that fit').map((x) => ({ ...x }));
  for (const x of extra.filter((r) => r.kind === 'bedroom')) checks.push({ rule: `${x.label} size`, clause: H.clause, ok: true, value: `${x.area} m², ${x.depth} m wide` });
  if (want) checks.push({ rule: 'Bedrooms that fit', clause: H.clause, ok: bedsAll.length === want, value: `${bedsAll.length} of ${want}` });
  if (fill >= 0.8) {
    const plain = whole();
    if (plain.rooms.filter((x) => x.kind === 'bedroom' && x.area >= 0.85 * x.full).length > bedsAll.length) return plain;
  }
  return { rooms, checks, ok: checks.every((x) => x.ok), lShaped: true, frame: sub.frame };
}

/** Too narrow to be a room: less than 1 m² of it is at least 1 m wide. */
function isStrip(shape) { return P.regionArea(P.offset(P.offset(shape, -0.5), 0.5)) < 1; }

/** Adds each strip of floor to the room it shares the most wall with. */
function attachStrips(rooms, strips) {
  for (const strip of strips) {
    const grown = P.offset([strip], 0.05);
    let host = null, most = 0;
    for (const room of rooms) { const t = P.regionArea(P.intersect(grown, room.shape)); if (t > most) { most = t; host = room; } }
    if (!host) continue;
    const joined = P.union(host.shape, [strip]);
    if (joined.length === 1) { host.shape = joined; host.area = r2(P.regionArea(joined)); }
  }
}

/** Rooms cut down to a strip by the home's outline are not rooms: their floor goes to the room beside them. */
function absorbStrips(rooms) {
  const kept = rooms.filter((r) => !isStrip(r.shape));
  attachStrips(kept, rooms.filter((r) => isStrip(r.shape)).flatMap((r) => r.shape));
  return kept;
}

/** Largest rectangle (in the home's own axes) that lies inside the home. Returns { b, ring (world), area } or null. */
export function largestRect(localPts, shape, toW, minSide = 3, snap = 0.8) {
  const uniq = (vals) => { const out = []; for (const v of vals.slice().sort((p, q) => p - q)) if (!out.length || v - out[out.length - 1] > snap) out.push(v); return out; };
  const xs = uniq(localPts.map((p) => p[0])), ys = uniq(localPts.map((p) => p[1]));
  if (xs.length > 18 || ys.length > 18) return null;
  let best = null;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length; k++) for (let l = k + 1; l < ys.length; l++) {
    const w = xs[j] - xs[i], h = ys[l] - ys[k], A = w * h;
    if (w < minSide || h < minSide || (best && A <= best.area)) continue;
    const ring = [[xs[i], ys[k]], [xs[j], ys[k]], [xs[j], ys[l]], [xs[i], ys[l]]].map(toW);
    if (P.regionArea(P.intersect([{ outer: ring, holes: [] }], shape)) < 0.97 * A) continue;
    best = { area: A, ring, b: { x0: xs[i], y0: ys[k], x1: xs[j], y1: ys[l], w, h } };
  }
  return best;
}

/** Rooms of a (near-)rectangular home or main part, trying every way it can face. */
function roomsForRect(unit, b, toW, access, others, bedsWanted, near) {
  // An end or corner home has outside walls on several sides, so its rooms can face more than one way. Every way of
  // setting it out is tried (service band on each side, entry hall at either end); only those whose entry hall
  // touches the corridor or core count. The best is kept: code checks met, then most bedrooms, then the side
  // nearest the corridor.
  const touches = (room) => !access?.length || access.some((s) => P.regionDistance(room.shape, [s]) < 0.6);
  // the wall opposite the service band must be an outside wall: probe three points just beyond it
  const blocked = [...(access || []), ...others];
  const opposite = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' };
  const outside = (side) => {
    let free = 0;
    for (const t of [0.25, 0.5, 0.75]) {
      const q = side === 'top' ? [b.x0 + t * b.w, b.y1 + 0.6] : side === 'bottom' ? [b.x0 + t * b.w, b.y0 - 0.6] : side === 'left' ? [b.x0 - 0.6, b.y0 + t * b.h] : [b.x1 + 0.6, b.y0 + t * b.h];
      const w = toW(q);
      if (!blocked.some((sh) => P.inShape(w, sh))) free++;
    }
    return free >= 2;
  };
  let best = null;
  for (const side of [near, ...['bottom', 'top', 'left', 'right'].filter((x) => x !== near)]) for (const flip of [false, true]) {
    if (side !== near && !outside(opposite[side])) continue;
    const r = layoutRooms(unit, b, toW, side, flip, bedsWanted);
    const hall = r.rooms.find((x) => x.kind === 'hall');
    if (!hall || !touches(hall)) continue;
    const beds = r.rooms.filter((x) => x.kind === 'bedroom').length, score = (r.ok ? 1000 : 0) + beds * 10 - r.checks.filter((x) => !x.ok).length;
    if (!best || score > best.score) best = { ...r, score };
  }
  if (!best) best = { ...layoutRooms(unit, b, toW, near, false, bedsWanted), score: 0 };
  const { score, ...out } = best;
  return out;
}

/** One way of setting out a home: service band on `side` of its frame, entry hall at the start (or, flipped, the end) of that side. */
function layoutRooms(unit, b, toW, side, flip, bedsWanted = null) {
  const along = side === 'bottom' || side === 'top';
  const W = along ? b.w : b.h, D = along ? b.h : b.w;             // W: along the service wall, D: from it to the opposite facade
  // (u along the service wall, v from it to the facade) -> world
  const uv = (u0, v) => { const u = flip ? W - u0 : u0; return toW(side === 'bottom' ? [b.x0 + u, b.y0 + v] : side === 'top' ? [b.x1 - u, b.y1 - v] : side === 'left' ? [b.x0 + v, b.y1 - u] : [b.x1 - v, b.y0 + u]); };
  const rooms = [];
  const add = (kind, label, u0, v0, u1, v1) => {
    if (u1 - u0 < 0.3 || v1 - v0 < 0.3) return null;
    const shape = P.intersect([{ outer: [uv(u0, v0), uv(u1, v0), uv(u1, v1), uv(u0, v1)], holes: [] }], unit.shape), area = P.regionArea(shape);
    if (area < 1) return null;
    const room = { kind, label, shape, area: r2(area), width: r2(u1 - u0), depth: r2(v1 - v0), full: r2((u1 - u0) * (v1 - v0)) };
    rooms.push(room);
    return room;
  };
  const beds = bedsWanted ?? BEDS[unit.type] ?? 1, baths = BATHS[unit.type] ?? 1;
  const s = D < 5.5 ? Math.min(2.0, D * 0.4) : Math.max(2.2, Math.min(3.2, D * 0.33));   // service band depth
  const dh = D - s, H = DBC_ROOMS.habitable;
  // facade band: living room, then the bedrooms that fit at the code minimum
  const wb = Math.max(H.dim, Math.ceil((H.area / Math.max(0.1, dh)) * 20) / 20);
  const fit = beds ? Math.max(0, Math.min(beds, Math.floor((W - H.dim + 1e-6) / wb))) : 0;
  const wl = W - fit * wb;
  if (unit.type === 'studio') add('studio', 'Studio room', 0, s, W, D);
  else {
    add('living', 'Living', 0, s, wl, D);
    for (let i = 0; i < fit; i++) add('bedroom', fit > 1 ? `Bed ${i + 1}` : 'Bed', wl + i * wb, s, wl + (i + 1) * wb, D);
  }
  // corridor band: entry hall at the living room end, bathrooms at the bedroom end, kitchen between
  const nb = Math.max(1, Math.min(baths, Math.floor((W - ROOM_MODULES.hall) / ROOM_MODULES.bath)));
  const hall = Math.min(ROOM_MODULES.hall, W), bath0 = Math.max(hall, W - nb * ROOM_MODULES.bath);
  add('hall', 'Entry', 0, 0, hall, s);
  const K = DBC_ROOMS.kitchen, wk = bath0 - hall, enclosed = wk >= K.dim && s >= K.dim && wk * s >= K.area;
  const kitchen = wk > 0.6 ? add('kitchen', enclosed ? 'Kitchen' : 'Open kitchen', hall, 0, bath0, s) : null;
  if (kitchen) kitchen.enclosed = enclosed;
  for (let i = 0; i < nb; i++) add('bath', nb > 1 ? `Bath ${i + 1}` : 'Bath', bath0 + i * ROOM_MODULES.bath, 0, Math.min(W, bath0 + (i + 1) * ROOM_MODULES.bath), s);

  // checks against DBC Table B.3 (measured areas; widths from the room rectangle)
  const checks = [];
  const chk = (rule, clause, ok, value) => checks.push({ rule, clause, ok, value });
  if (unit.type === 'studio') chk('Studio size', DBC_ROOMS.studio.clause, unit.area >= DBC_ROOMS.studio.area - 1e-6, `${r2(unit.area)} m²`);
  for (const r of rooms.filter((x) => x.kind === 'living' || x.kind === 'bedroom')) {
    const dim = Math.min(r.width, r.depth);
    chk(`${r.label} size`, H.clause, r.area >= H.area - 0.05 && dim >= H.dim - 0.01, `${r.area} m², ${r2(dim)} m wide`);
    chk(`${r.label} depth`, DBC_ROOMS.depth.clause, r.depth <= DBC_ROOMS.depth.ratio * r.width + 1e-6, `${r.depth} m deep, window wall ${r.width} m`);
  }
  if (beds) chk('Bedrooms that fit', H.clause, fit === beds, `${fit} of ${beds}`);
  if (kitchen?.enclosed) chk('Kitchen size', K.clause, kitchen.area >= K.area - 0.05 && Math.min(kitchen.width, kitchen.depth) >= K.dim - 0.01, `${kitchen.area} m²`);
  return { rooms, checks, ok: checks.every((x) => x.ok), frame: { width: r2(W), depth: r2(D), side, flip, service: r2(s) } };
}


/** Rooms for every home of a floor layout. Returns { units: [{id, type, area, ...roomsForUnit}], summary }. */
export function roomsForLayout(L) {
  const access = [...(L.corridor || []), ...(L.cores || [])];
  const units = L.units.map((u) => ({ id: u.id, type: u.type, area: u.area, ...roomsForUnit(u, access, L.units.filter((o) => o !== u).flatMap((o) => o.shape)) }));
  const failed = {};
  for (const u of units) for (const k of u.checks) if (!k.ok) { const key = k.rule.replace(/ \d+/, ''); failed[key] = (failed[key] || 0) + 1; }
  return { units, summary: { homes: units.length, homesOK: units.filter((u) => u.ok).length, irregular: units.filter((u) => u.irregular).length, rooms: units.reduce((t, u) => t + u.rooms.length, 0), failed } };
}
