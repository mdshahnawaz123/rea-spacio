// Rooms inside each apartment of a generated floor plan: living room and bedrooms on the window walls; entry hall,
// kitchen and bathrooms towards the corridor. The arrangement comes from room-planner.js; this file cuts it to the
// home's real outline, places doors, windows and walls, and measures every room.
// Room sizes are checked against the Dubai Building Code 2021, Table B.3 and B.6.5.2.2 (read in the official text).
// Concept layout: rooms are measured to wall centre lines, and window sizes are indicative.
//
// ---- What roomsForUnit() returns (all points are [x, y] in world metres, the same as the home's outline) ----
// {
//   rooms: [{
//     kind      'living' | 'studio' | 'bedroom' | 'hall' | 'kitchen' | 'bath' | 'passage' | 'dressing' | 'store'
//     label     text for the drawing, e.g. 'Bed 1'
//     shape     region: [{ outer: [[x, y]...], holes: [] }]
//     area      m²; width: along the window wall (or longer side); depth: the other way
//     ensuite   on a bathroom entered from a bedroom: that bedroom's label
//     enclosed  on a kitchen: true when it has walls all round, false when open to the living room
//     keep      [ring...] floor to leave clear of furniture: door swings and the way through each door
//     windows   [{ a, b }] windows of this room (the same as in the list below), so a bed is not set against one
//   }],
//   unused: [{ shape, area }]    floor of the home too narrow for any room (normally none); not a room, never counted as one
//   walls: [{            one straight piece, along the wall's centre line, as if it had no doors or windows in it
//     a, b      its two ends
//     kind      'external' (open air outside) | 'party' (another home, the corridor or a core) | 'partition' (inside)
//     to        'outside' | 'home' | 'corridor' | 'core' | 'room'
//     rooms     [i] or [i, j]: indexes in rooms of the room(s) it bounds (rooms.length + n: unused[n])
//     t         thickness to draw it with, metres (concept assumption: WALLS)
//   }],
//   openings: [{ a, b, rooms: [i, j] }]     where two rooms run into each other with no wall (hall to living room...)
//   doors: [{
//     kind      'entry' | 'internal' | 'bath'
//     a, b      the two jambs, on the wall's centre line; a is the hinge side; w: clear width, metres
//     rooms     [into, from]: index of the room it swings into, index of the room it is reached from (null: the corridor)
//     wall      index in walls
//     leaf      [hinge, tip] of the open door; arc: [[x, y]...] the swing from the tip to the other jamb
//   }],
//   windows: [{ a, b, w, room, wall, balcony }]     on external walls; balcony: true where a balcony is outside
//   bedsWanted, bedsFit, reason      bedrooms the home's type asks for, bedrooms that stand (code size, daylight and a
//                                    door that does not lead through another bedroom), and why some are missing (or null)
//   checks: [{ rule, clause, ok, value }], ok, frame: { width, depth, side }, irregular (true: no layout was made)
// }
// wallPieces(plan) gives the walls again with the doors and windows cut out, ready to draw.
import * as P from './poly.js';
import { planCandidates, PLAN_SIZES } from './room-planner.js';

/** DBC 2021 Table B.3 minimums, and the room-depth rule of B.6.5.2.2. */
export const DBC_ROOMS = {
  habitable: { area: 10.5, dim: 3.0, clause: 'DBC Table B.3: living room or bedroom at least 10.5 m² and 3 m wide' },
  studio: { area: 21, clause: 'DBC Table B.3: studio at least 21 m² including bathroom and kitchen' },
  kitchen: { area: 5.4, dim: 1.8, clause: 'DBC Table B.3: enclosed kitchen at least 5.4 m² and 1.8 m wide' },
  depth: { ratio: 3, clause: 'DBC B.6.5.2.2: room depth at most 3 × the window wall width' },
};
/** Concept sizes (not code values): widths of the entry hall and of a bathroom. */
export const ROOM_MODULES = { hall: 1.5, bath: 2.2 };
/** Wall thicknesses to draw with and clear door widths, metres (concept assumptions). */
export const WALLS = { external: 0.25, party: 0.2, partition: 0.1 };
export const DOORS = { entry: 1.0, internal: 0.9, bath: 0.8 };
const BEDS = { studio: 0, b1: 1, b2: 2, b3: 3, b4: 4 };
const BATHS = { studio: 1, b1: 1, b2: 2, b3: 2, b4: 3 };
const r2 = (v) => Math.round(v * 100) / 100;

/** A home's outline without the hairline spurs (under 12 cm wide) a floor layout can leave behind: they are not
 *  floor space, but they stretch the bounding box and draw as a stray wall. */
export function trimSpurs(region) {
  let out = trimmed.get(region);
  if (!out) { out = P.offset(P.offset(region, -0.06), 0.06); if (!(out.length && P.regionArea(out) > 0.9 * P.regionArea(region))) out = region; trimmed.set(region, out); }
  return out;
}
const trimmed = new WeakMap();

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
    // measured the quick way; only a rectangle right on the limit needs the exact cut
    const got = P.areaWithin(shape, P.ccw(ring)), slack = 0.02 + 0.004 * (w + h);
    if (got < 0.97 * A - slack || (got < 0.97 * A + slack && P.regionArea(P.intersect([{ outer: ring, holes: [] }], shape)) < 0.97 * A)) continue;
    best = { area: A, ring, b: { x0: xs[i], y0: ys[k], x1: xs[j], y1: ys[l], w, h } };
  }
  return best;
}

// ---------------------------------------------------------------- cutting the arrangement to the outline

const ORDER = ['living', 'studio', 'bedroom', 'hall', 'kitchen', 'bath', 'passage', 'dressing', 'store', 'void'];
const LABEL = { living: 'Living', studio: 'Studio room', bedroom: 'Bed', hall: 'Entry', kitchen: 'Kitchen', bath: 'Bath', passage: 'Passage', dressing: 'Dressing', store: 'Store' };
const CIRC = new Set(['hall', 'passage', 'living', 'studio']);
const SUNNY = new Set(['bedroom', 'living', 'studio']);
const box = (r) => [{ outer: [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], holes: [] }];
/** The part of a region that is at least d wide everywhere. */
const opened = (R, d) => P.offset(P.offset(R, -d / 2), d / 2);
/** The area of that part; a plain rectangle needs no geometry library to answer. */
function openedArea(R, d) {
  const r = R.length === 1 && !R[0].holes?.length && R[0].outer;
  if (r && r.length === 4) {
    const flat = (a, b) => a[1] === b[1], up = (a, b) => a[0] === b[0];
    if ((flat(r[0], r[1]) && up(r[1], r[2]) && flat(r[2], r[3]) && up(r[3], r[0])) || (up(r[0], r[1]) && flat(r[1], r[2]) && up(r[2], r[3]) && flat(r[3], r[0]))) {
      const least = Math.min(Math.abs(r[0][0] - r[2][0]), Math.abs(r[0][1] - r[2][1]));
      if (least > d + 0.01) return P.ringArea(r); if (least < d - 0.01) return 0;
    }
  }
  return P.regionArea(opened(R, d));
}
const biggest = (R) => R.reduce((m, s) => (P.shapeArea(s) > P.shapeArea(m) ? s : m), R[0]);

function edgesOf(region) {
  const out = [];
  for (const s of region) for (const ring of [s.outer, ...(s.holes || [])]) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 1e-4) out.push({ a, b, len, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
  }
  return out;
}

/** The stretches of edge e that lie against edges of the other list, as [from, to] along e. */
function against(e, others, tol = 0.03) {
  const out = [];
  for (const f of others) {
    if (Math.abs(e.d[0] * f.d[1] - e.d[1] * f.d[0]) > 0.02) continue;
    const at = (p) => [(p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1], (p[1] - e.a[1]) * e.d[0] - (p[0] - e.a[0]) * e.d[1]];
    const p = at(f.a), q = at(f.b);
    if (Math.abs(p[1]) > tol || Math.abs(q[1]) > tol) continue;
    const s0 = Math.max(0, Math.min(p[0], q[0])), s1 = Math.min(e.len, Math.max(p[0], q[0]));
    if (s1 - s0 > 0.02) out.push([s0, s1]);
  }
  return out;
}
const touching = (A, B) => { const f = edgesOf(B); return edgesOf(A).reduce((t, e) => t + against(e, f).reduce((x, [p, q]) => x + q - p, 0), 0); };

/** Rooms of one arrangement cut to the outline; every bit of floor belongs to one room. */
function cutRooms(c) {
  let rest = c.full;
  const rooms = [], loose = [];
  for (const { kind, r, more } of c.rooms) {
    let want = box(r);
    for (const m of more || []) want = P.union(want, box(m));
    const got = P.intersect(want, rest);
    if (!got.length) continue;
    rest = P.difference(rest, want);
    const main = biggest(got);
    for (const s of got) if (s !== main) loose.push(s);
    rooms.push({ kind, shape: [main] });
  }
  loose.push(...rest);
  // passages in one line are one passage
  for (let i = 0; i < rooms.length; i++) for (let j = rooms.length - 1; j > i; j--) if (rooms[i].kind === 'passage' && rooms[j].kind === 'passage') {
    const u = P.union(rooms[i].shape, rooms[j].shape);
    if (u.length === 1) { rooms[i].shape = u; rooms.splice(j, 1); j = rooms.length; }
  }
  // rooms too small to be what they were meant to be go to their neighbours
  for (const room of rooms.slice()) {
    const area = P.regionArea(room.shape), min = { bath: 2.6, kitchen: 2.8, store: 1.2, dressing: 1.8, hall: 1, passage: 0.8 }[room.kind] || 1;
    const wide = { bath: 1.3, kitchen: 1.3, store: 0.8, dressing: 1.2 }[room.kind];
    if (area >= min && (!wide || openedArea(room.shape, wide) > 0.5 * area)) continue;
    if (room.kind === 'living' || room.kind === 'studio') continue;
    rooms.splice(rooms.indexOf(room), 1); loose.push(...room.shape);
  }
  const LIKE = { living: 1.6, studio: 1.6, bedroom: 1.4, hall: 1.3, passage: 0.9, store: 1.1, kitchen: 1, dressing: 1, bath: 0.8 };
  loose.sort((p, q) => P.shapeArea(q) - P.shapeArea(p));
  for (let turn = 0; turn < 2; turn++) for (const s of loose.splice(0)) {
    if (P.shapeArea(s) < 0.005) continue;
    const ranked = rooms.map((room) => ({ room, t: touching([s], room.shape) * (P.shapeArea(s) > 5 && room.kind === 'bedroom' ? 0.4 : LIKE[room.kind] || 1) })).filter((x) => x.t > 0.05).sort((p, q) => q.t - p.t);
    let done = false;
    for (const { room } of ranked) { const u = P.union(room.shape, [s]); if (u.length === 1) { room.shape = u; done = true; break; } }
    if (!done) loose.push(s);
  }
  // a tail too narrow to stand in is not part of a room
  for (const room of rooms.slice()) {
    const area = P.regionArea(room.shape); if (openedArea(room.shape, 0.75) === P.ringArea(room.shape[0].outer) && area > 0) continue;       // a plain rectangle wide enough
    const body = opened(room.shape, 0.75);
    if (!body.length || area - P.regionArea(body) < 0.5) continue;
    const main = P.intersect(P.offset([biggest(body)], 0.02), room.shape);
    for (const s of P.difference(room.shape, main)) {
      const A = P.shapeArea(s);
      if (A < 0.5 || P.regionArea(opened([s], 0.75)) > 0.4 * A) continue;
      const left = P.difference(room.shape, [s]);
      if (left.length !== 1) continue;
      room.shape = left; rooms.push({ kind: 'void', shape: [s] });
    }
  }
  return rooms;
}

// ---------------------------------------------------------------- walls, doors, windows

/** What lies beyond a point of the home's outline. */
function beyond(p, nrm, around) {
  const at = (d) => { const q = [p[0] + nrm[0] * d, p[1] + nrm[1] * d]; for (const [shapes, code] of around) for (const s of shapes) if (P.inShape(q, s)) return code; return 0; };
  const close = at(0.3);
  if (close) return close === 2 ? 'home' : close === 3 ? 'corridor' : 'core';
  return at(1.0) ? 'home' : 'outside';          // a gap under a metre to the next building part gives no daylight
}

function wallsOf(rooms, around) {
  const edges = rooms.map((x) => edgesOf(x.shape)), walls = [], shared = [];
  const at = (e, s) => [e.a[0] + e.d[0] * s, e.a[1] + e.d[1] * s];
  for (let i = 0; i < rooms.length; i++) for (const e of edges[i]) {
    const cover = [];
    for (let j = 0; j < rooms.length; j++) if (j !== i) for (const [s0, s1] of against(e, edges[j])) {
      cover.push([s0, s1]);
      if (j > i) shared.push({ a: at(e, s0), b: at(e, s1), len: s1 - s0, rooms: [i, j] });
    }
    cover.sort((p, q) => p[0] - q[0]);
    const bare = []; let s = 0;
    for (const [p, q] of cover) { if (p - s > 0.03) bare.push([s, p]); s = Math.max(s, q); }
    if (e.len - s > 0.03) bare.push([s, e.len]);
    const nrm = [e.d[1], -e.d[0]];
    for (const [p, q] of bare) {
      const cuts = [p, q];
      for (const [shapes] of around) for (const sh of shapes) for (const v of sh.outer) {
        const t = (v[0] - e.a[0]) * e.d[0] + (v[1] - e.a[1]) * e.d[1], off = Math.abs((v[1] - e.a[1]) * e.d[0] - (v[0] - e.a[0]) * e.d[1]);
        if (off < 1.1 && t > p + 0.05 && t < q - 0.05) cuts.push(t);
      }
      cuts.sort((x, y) => x - y);
      let last = null;
      for (let k = 0; k + 1 < cuts.length; k++) {
        if (cuts[k + 1] - cuts[k] < 0.02) continue;
        const to = beyond(at(e, (cuts[k] + cuts[k + 1]) / 2), nrm, around);
        if (last && last.to === to) { last.b = at(e, cuts[k + 1]); last.len = cuts[k + 1] - last.s; continue; }
        last = { a: at(e, last ? last.s + last.len : cuts[k]), b: at(e, cuts[k + 1]), kind: to === 'outside' ? 'external' : 'party', to, rooms: [i], s: cuts[k], len: cuts[k + 1] - cuts[k] };
        walls.push(last);
      }
    }
  }
  return { walls, shared };
}

/** A door in a stretch of wall: near one end, hinged at the corner, opening into room `into`. */
function doorIn(piece, w, into, rooms, zones, toward) {
  const d = [(piece.b[0] - piece.a[0]) / piece.len, (piece.b[1] - piece.a[1]) / piece.len], shape = rooms[into].shape;
  const mid = [(piece.a[0] + piece.b[0]) / 2, (piece.a[1] + piece.b[1]) / 2];
  let nrm = [-d[1], d[0]];
  if (!P.inRegion([mid[0] + nrm[0] * 0.05, mid[1] + nrm[1] * 0.05], shape)) nrm = [-nrm[0], -nrm[1]];
  let best = null;
  const spare = piece.len - w, spots = [...new Set([Math.min(0.1, spare / 2), spare / 2, Math.max(spare - 0.1, spare / 2)])];
  for (const s of spots) for (const flip of [false, true]) {
    const at = (t, out = 0) => [piece.a[0] + d[0] * t + nrm[0] * out, piece.a[1] + d[1] * t + nrm[1] * out];
    const h = flip ? s + w : s, o = flip ? s : s + w;
    const swing = [at(s), at(s + w), at(s + w, w), at(s, w)], way = [at(s), at(s + w), at(s + w, -0.7), at(s, -0.7)];
    const corner = flip ? piece.len - s - w : s, away = toward ? 0.35 * Math.hypot(at(s + w / 2)[0] - toward[0], at(s + w / 2)[1] - toward[1]) : 0;       // corner: from the hinge to the end of the wall
    if (best && 10 * ((w + 0.002) / w) ** 2 - 1.5 * Math.min(corner, 1) - away <= best.score) continue;       // not even a swing free of everything would do (sizes are rounded to 1 mm)
    const reg = [{ outer: P.ccw(swing), holes: [] }];
    const inside = P.regionArea(P.intersect(reg, shape)) / (w * w);
    const hits = zones.reduce((t, z) => t + P.regionArea(P.intersect(reg, [{ outer: P.ccw(z), holes: [] }])), 0);
    const score = inside * 10 - hits * 8 - 1.5 * Math.min(corner, 1) - away;
    if (best && score <= best.score) continue;
    const arc = [];
    for (let q = 0; q <= 8; q++) { const t = (Math.PI / 2) * (q / 8), along = Math.sin(t) * w * (flip ? -1 : 1); arc.push(at(h + along, Math.cos(t) * w)); }
    best = { score, a: at(h), b: at(o), w, leaf: [at(h), at(h, w)], arc, swing, way };
  }
  return best;
}

/** Openings and doors, starting at the front door. Returns which rooms can be reached without crossing a bedroom. */
function connect(rooms, walls, shared) {
  const doors = [], openings = [], keep = rooms.map(() => []), reached = new Set(), n = rooms.length;
  const kind = (i) => rooms[i].kind, between = (i, j) => shared.filter((s) => (s.rooms[0] === i && s.rooms[1] === j) || (s.rooms[0] === j && s.rooms[1] === i));
  const longest = (list) => list.reduce((m, s) => (!m || s.len > m.len ? s : m), null);
  const hall = rooms.findIndex((x) => x.kind === 'hall');
  const middle = hall >= 0 ? P.regionCentroid(rooms[hall].shape) : null;
  const put = (piece, type, into, from) => {
    const w = Math.min(DOORS[type], piece.len - 0.04), d = doorIn(piece, w, into, rooms, keep[into], from != null && hall >= 0 ? middle : null);
    keep[into].push(d.swing); if (from != null) keep[from].push(d.way);
    doors.push({ kind: type, a: d.a, b: d.b, w: r2(w), rooms: [into, from], leaf: d.leaf, arc: d.arc, piece });
  };
  const isOpen = new Set();
  const join = (i, j) => {
    for (const s of between(i, j)) if (s.len >= 0.3) {
      openings.push({ a: s.a, b: s.b, rooms: [i, j] }); isOpen.add(s);
      const d = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len], q = (p, o) => [p[0] - d[1] * o, p[1] + d[0] * o];
      const strip = [q(s.a, -0.6), q(s.b, -0.6), q(s.b, 0.6), q(s.a, 0.6)];
      for (const k of [i, j]) if (kind(k) !== 'kitchen') keep[k].push(strip);
    }
  };
  // front door: to the corridor, else to the core
  let front = false;
  if (hall >= 0) {
    const own = walls.filter((w) => w.rooms[0] === hall);
    const p = longest(own.filter((w) => w.to === 'corridor' && w.len >= 0.95)) || longest(own.filter((w) => w.to === 'core' && w.len >= 0.95));
    if (p) { put(p, 'entry', hall, null); front = p.to; }
    reached.add(hall);
  }
  // hall, passage and living room run into each other
  const queue = [...reached];
  while (queue.length) {
    const i = queue.shift();
    for (let j = 0; j < n; j++) if (!reached.has(j) && CIRC.has(kind(j)) && (longest(between(i, j))?.len || 0) >= 0.85) { reached.add(j); queue.push(j); }
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (reached.has(i) && reached.has(j) && (longest(between(i, j))?.len || 0) >= 0.85) join(i, j);
  const circ = [...reached];
  const RANK = { passage: 3, hall: 2, living: 1, studio: 1, kitchen: 0 };
  /** Best room to enter i from, among those allowed. */
  const from = (i, list, need) => list.map((j) => ({ j, s: longest(between(i, j).filter((s) => !isOpen.has(s))) })).filter((x) => x.s && x.s.len >= need).sort((p, q) => (RANK[kind(q.j)] ?? 0) - (RANK[kind(p.j)] ?? 0) || q.s.len - p.s.len)[0];
  const enter = (i, type, list) => { const x = from(i, list, DOORS[type] + 0.05); if (!x) return false; put(x.s, type, i, x.j); reached.add(i); return x.j; };
  const each = (k) => rooms.map((x, i) => i).filter((i) => kind(i) === k);
  for (const i of each('bedroom')) enter(i, 'internal', circ);
  for (const i of each('kitchen')) {
    const x = from(i, circ, 0.85);
    if (!x) continue;
    const live = circ.filter((j) => kind(j) === 'living' || kind(j) === 'studio').map((j) => ({ j, len: longest(between(i, j))?.len || 0 })).sort((p, q) => q.len - p.len)[0];
    if (!rooms[i].enclosed && live?.len >= 0.85) { join(i, live.j); reached.add(i); } else enter(i, 'internal', live?.len >= 0.95 ? [live.j] : circ);
  }
  const beds = each('bedroom'), served = new Set();
  for (const i of each('dressing')) { const b = beds.map((j) => ({ j, s: longest(between(i, j)) })).filter((x) => x.s?.len >= 0.9).sort((p, q) => q.s.len - p.s.len)[0]; if (b) { put(b.s, 'internal', i, b.j); reached.add(i); rooms[i].of = b.j; } }
  // bathrooms: the first off the hall or passage; the others off a bedroom that has none yet, if one is next to them
  let shareds = 0;
  const baths = each('bath'), offCirc = (i) => { const x = from(i, circ, DOORS.bath + 0.05); return x ? RANK[kind(x.j)] : -1; };
  baths.sort((p, q) => offCirc(q) - offCirc(p));
  
  for (const i of baths) {
    const own = beds.filter((j) => !served.has(j) && (longest(between(i, j))?.len || 0) >= 0.85);
    const dress = each('dressing').filter((j) => rooms[j].of != null && !served.has(rooms[j].of) && (longest(between(i, j))?.len || 0) >= 0.85);
    if (shareds && (own.length || dress.length)) {
      const j = enter(i, 'bath', own.length ? own : dress);
      if (j !== false) { const bed = kind(j) === 'dressing' ? rooms[j].of : j; served.add(bed); rooms[i].bed = bed; continue; }
    }
    const j = enter(i, 'bath', circ);
    if (j !== false) { shareds++; continue; }
    const k = own.length || dress.length ? enter(i, 'bath', own.length ? own : dress) : false;
    if (k !== false) { const bed = kind(k) === 'dressing' ? rooms[k].of : k; served.add(bed); rooms[i].bed = bed; }
  }
  for (const i of each('store')) if (enter(i, 'bath', circ) === false) { const x = enter(i, 'bath', each('kitchen').filter((j) => reached.has(j))); if (x === false) enter(i, 'bath', beds.filter((j) => reached.has(j))); }
  return { doors, openings, keep, reached, front, isOpen, shareds };
}

function windowsOf(rooms, walls, balcony) {
  const out = [];
  rooms.forEach((room, i) => {
    const own = walls.map((w, k) => ({ w, k })).filter((x) => x.w.rooms[0] === i && x.w.rooms.length === 1 && x.w.kind === 'external').sort((p, q) => q.w.len - p.w.len);
    const sunny = SUNNY.has(room.kind), small = { bath: 0.6, kitchen: 1.2 }[room.kind];
    if (!sunny && !small) return;
    for (const { w, k } of own.slice(0, sunny && room.kind !== 'bedroom' ? 2 : 1)) {
      if (w.len < (sunny ? 1.2 : 1)) continue;
      const len = sunny ? Math.min(w.len - 0.5, room.kind === 'bedroom' ? 2.4 : 3.6) : Math.min(small, w.len - 0.4), s = (w.len - len) / 2;
      const at = (t) => [w.a[0] + ((w.b[0] - w.a[0]) * t) / w.len, w.a[1] + ((w.b[1] - w.a[1]) * t) / w.len], a = at(s), b = at(s + len), m = at(w.len / 2);
      out.push({ a, b, w: r2(len), room: i, wall: k, balcony: sunny && balcony.some((sh) => P.inShape(m, sh) || P.ringDist(m, sh.outer) < 0.4) });
    }
  });
  return out;
}

// ---------------------------------------------------------------- one home

/** Clear size of a room: its sides if it is close to a rectangle, else those of the largest rectangle inside it. */
function sizeOf(room, windows) {
  const b = P.bbox(P.regionPts(room.shape)), A = P.regionArea(room.shape);
  let w = b.w, h = b.h, dim = Math.min(w, h);
  if (A < 0.96 * w * h) { const q = largestRect(P.regionPts(room.shape), room.shape, (p) => p, 0.6, 0.35)?.b; if (q) dim = Math.min(q.w, q.h); else dim = Math.min(dim, A / Math.max(w, h)); }
  const win = windows[0], flat = win ? Math.abs(win.b[0] - win.a[0]) >= Math.abs(win.b[1] - win.a[1]) : w >= h;
  return { width: flat ? w : h, depth: flat ? h : w, dim };
}

/** Everything about one arrangement: rooms, doors, walls, windows, checks, and a score to choose by. */
function finish(c, unit, around, balcony) {
  const rooms = cutRooms(c).map((x) => ({ ...x, area: P.regionArea(x.shape) }));
  rooms.sort((p, q) => ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind) || P.regionCentroid(p.shape)[0] - P.regionCentroid(q.shape)[0]);
  for (const x of rooms) if (x.kind === 'kitchen') { const b = P.bbox(P.regionPts(x.shape)); x.enclosed = x.area >= DBC_ROOMS.kitchen.area && Math.min(b.w, b.h) >= DBC_ROOMS.kitchen.dim - 0.01; }
  const { walls, shared } = wallsOf(rooms, around);
  const net = connect(rooms, walls, shared), windows = windowsOf(rooms, walls, balcony);
  // partitions: every shared stretch that is not an opening
  for (const s of shared) if (!net.isOpen.has(s)) { s.index = walls.length; walls.push({ a: s.a, b: s.b, kind: 'partition', to: 'room', rooms: s.rooms, len: s.len }); }
  for (const d of net.doors) d.wall = d.piece.index ?? walls.indexOf(d.piece);
  const wantBeds = BEDS[unit.type] ?? 1, H = DBC_ROOMS.habitable, checks = [];
  const chk = (rule, clause, ok, value) => checks.push({ rule, clause, ok, value });
  const count = (k) => rooms.filter((x) => x.kind === k).length, seq = {};
  let score = net.front === 'corridor' ? 400 : net.front ? 250 : 0, bedsFit = 0;
  rooms.forEach((x, i) => {
    const wins = windows.filter((w) => w.room === i);
    Object.assign(x, sizeOf(x, wins), { i });
    x.label = x.kind === 'kitchen' && !x.enclosed ? 'Open kitchen' : LABEL[x.kind] || '';
    if (count(x.kind) > 1 && x.kind !== 'void') { seq[x.kind] = (seq[x.kind] || 0) + 1; x.label += ` ${seq[x.kind]}`; }
    const long = Math.max(x.width, x.depth) / Math.max(0.1, Math.min(x.width, x.depth)), loss = 1 - x.area / Math.max(0.1, x.width * x.depth);
    if (x.kind === 'bedroom' || x.kind === 'living') {
      const sized = x.area >= H.area - 0.05 && x.dim >= H.dim - 0.02 && (loss < 0.03 || openedArea(x.shape, H.dim - 0.06) >= H.area - 0.2), wall = walls.filter((w) => w.kind === 'external' && w.rooms[0] === i).reduce((m, w) => Math.max(m, w.len), 0);
      chk(`${x.label} size`, H.clause, sized, `${r2(x.area)} m², ${r2(x.dim)} m wide`);
      const deep = x.depth <= DBC_ROOMS.depth.ratio * wall + 0.05;
      if (wins.length) chk(`${x.label} depth`, DBC_ROOMS.depth.clause, deep, `${r2(x.depth)} m deep, window wall ${r2(wall)} m`);
      else chk(`${x.label} daylight`, 'A living room or bedroom needs a window in an outside wall', false, 'no outside wall');
      const good = sized && wins.length > 0 && net.reached.has(i);
      if (x.kind === 'bedroom') { if (good) { bedsFit++; score += 1000; } else score -= 150; score -= 40 * Math.max(0, long - 1.6) + 6 * Math.max(0, x.area - 20) + 9 * Math.max(0, 14 - x.area) + 70 * loss + (deep ? 0 : 100); }
      else score += (good ? 700 : 0) - (deep ? 0 : 150) - 30 * Math.max(0, long - 2) - 90 * loss - 3 * Math.max(0, x.area - 40);
    } else if (x.kind === 'studio') score += (wins.length && x.dim >= 2.7 ? 700 : 0) - 30 * Math.max(0, long - 2) - 90 * loss;
    else if (x.kind === 'bath') score -= (net.reached.has(i) ? 0 : 250) + 12 * Math.max(0, x.area - 7) + (x.dim < 1.6 ? 90 : 0) + (x.area < 3.2 ? 60 : 0) + 70 * loss;
    else if (x.kind === 'kitchen') score += (net.reached.has(i) ? 150 : -100) + (x.enclosed ? 25 : 0) - 5 * Math.max(0, x.area - 13) - (x.dim < 1.75 ? 90 : 0) - 70 * loss;
    else if (x.kind === 'store') score -= 8 + (net.reached.has(i) ? 0 : 60) + 30 * Math.max(0, x.area - 5) + 20 * Math.max(0, long - 2.5);
    else if (x.kind === 'dressing') score -= 30 + (net.reached.has(i) ? 0 : 60) + 10 * Math.max(0, x.area - 7);
    else if (x.kind === 'void') score -= 40 + 20 * x.area;
    else if (x.kind === 'hall') score -= 12 * Math.max(0, x.area - 6) + 40 * loss;
    else if (x.kind === 'passage') score -= 4 * x.area;
    const thin = x.kind === 'void' ? 0 : x.area - openedArea(x.shape, 0.9);
    if (thin > 0.4) score -= 25 * thin;
  });
  if (net.shareds) score += 200;
  for (const x of rooms) if (x.bed != null) { x.ensuite = rooms[x.bed].label; score += 5; }
  if (unit.type === 'studio') checks.unshift({ rule: 'Studio size', clause: DBC_ROOMS.studio.clause, ok: unit.area >= DBC_ROOMS.studio.area - 1e-6, value: `${r2(unit.area)} m²` });
  if (wantBeds) chk('Bedrooms that fit', H.clause, bedsFit >= wantBeds, `${bedsFit} of ${wantBeds}`);
  for (const x of rooms) if (x.kind === 'kitchen' && x.enclosed) chk('Kitchen size', DBC_ROOMS.kitchen.clause, x.area >= DBC_ROOMS.kitchen.area - 0.05 && x.dim >= DBC_ROOMS.kitchen.dim - 0.02, `${r2(x.area)} m²`);
  return { c, rooms, walls, windows, net, checks, bedsFit, score };
}

/** Why a home holds fewer bedrooms than its type asks for. */
function shortfall(f, want) {
  if (f.bedsFit >= want) return null;
  const light = f.walls.filter((w) => w.kind === 'external' && w.len >= 1.2).reduce((t, w) => t + w.len, 0), need = r2(DBC_ROOMS.habitable.dim * want + PLAN_SIZES.bay);
  const said = `Room for ${f.bedsFit} of ${want} bedroom${want === 1 ? '' : 's'}`;
  return light < need - 0.05 ? `${said}: the home has ${r2(light)} m of outside wall; a living room and ${want} bedroom${want === 1 ? '' : 's'} side by side need at least ${need} m` : `${said}: its outline does not hold them at the code size with daylight and their own door`;
}

/** The home in its own square frame, with what stands around it; { fail } where no rooms can be set out in it. */
function readHome(unit, access, others) {
  // strips too narrow for any room are left out of the planning (they go to the room beside them, or are shown as unused)
  const body = opened(unit.shape, 0.9), whole = P.regionArea(unit.shape), main0 = body.length ? [biggest(body)] : unit.shape;
  const { toL, toW, local, b, angle } = wallFrame(P.regionArea(main0) > 0.7 * whole ? main0 : unit.shape), want = BEDS[unit.type] ?? 1;
  const none = (rule, clause, value) => ({ rooms: [], unused: [], walls: [], openings: [], doors: [], windows: [], bedsWanted: want, bedsFit: 0, reason: `No room layout: ${value}`, checks: [{ rule, clause, ok: false, value }], ok: false, irregular: true, frame: { width: r2(b.w), depth: r2(b.h), side: 'bottom' } });
  const area = whole, fill = P.regionArea(main0) / Math.max(0.01, b.w * b.h);
  if (fill < 0.65) {
    // walls running every way and no rectangle worth the name inside: no rooms are made up
    let square = 0, all = 0;
    for (const e of edgesOf(unit.shape)) { const t = Math.atan2(e.d[1], e.d[0]) - angle, off = Math.abs(t - (Math.PI / 2) * Math.round(t / (Math.PI / 2))); all += e.len; if (off < 0.12) square += e.len; }
    const main = square < 0.7 * all ? largestRect(local, unit.shape, toW) : null;
    if (square < 0.7 * all && (!main || main.area < 0.55 * area)) return { fail: none('Regular outline', 'Rooms are set out square to the walls; this home is too irregular for a reliable room layout', `${Math.round(fill * 100)}% of its bounding rectangle`) };
  }
  // only what stands around the home matters
  const near = (list) => (list || []).filter((s) => { const q = P.bbox(s.outer.map(toL)); return q.x1 > b.x0 - 1.6 && q.x0 < b.x1 + 1.6 && q.y1 > b.y0 - 1.6 && q.y0 < b.y1 + 1.6; });
  const cores = access.cores, codes = [[near(others), 2], [near(access.corridor), 3], [near(cores), 4]].map(([s, c]) => [P.mapRegion(s, toL), c]);
  const home = P.mapRegion(unit.shape, toL).map(P.norm);
  return { unit, area, fill, want, b, toL, toW, codes, home, none, main: P.regionArea(main0) > 0.7 * whole ? P.mapRegion(main0, toL).map(P.norm) : home, studio: unit.type === 'studio' };
}

/** One arrangement cut to the home, with its doors, windows, checks and score. */
function setOut(c, H) {
  const { unit, area, b, toL, toW, codes, home } = H, back = c.back, toView = viewOf(c.side, b);
  const f = finish({ ...c, full: P.mapRegion(home, toView) }, { ...unit, area }, codes.map(([s, k]) => [P.mapRegion(s, toView), k]), P.mapRegion(unit.balcony || [], (p) => toView(toL(p))));
  f.world = (p) => toW(back(p));
  return f;
}

function planHome(unit, access, others) {
  const H = readHome(unit, access, others);
  if (H.fail) return H.fail;
  const list = planCandidates(H.main, H.codes, H.b, { beds: H.want, baths: BATHS[unit.type] ?? 1, studio: H.studio });
  if (!list.length) return H.none('Outside wall', 'A living room or bedroom needs a window in an outside wall', 'no outside wall wide enough for a room');
  let best = null;
  for (const c of list) { const f = setOut(c, H); if (!best || f.score > best.score) best = f; }
  return describe(best, H);
}

/** An arrangement as roomsForUnit() returns it, in world metres. */
function describe(best, { want, fill }) {
  const W = best.world, seg = (x) => ({ a: W(x.a), b: W(x.b) }), { rooms, walls, windows, net, checks } = best;
  const out = {
    unused: rooms.filter((x) => x.kind === 'void').map((x) => ({ shape: P.mapRegion(x.shape, W), area: r2(x.area) })),
    rooms: rooms.filter((x) => x.kind !== 'void').map((x, i) => ({
      kind: x.kind, label: x.label, shape: P.mapRegion(x.shape, W), area: r2(x.area), width: r2(x.width), depth: r2(x.depth), full: r2(x.width * x.depth),
      ...(x.ensuite ? { ensuite: x.ensuite } : {}), ...(x.kind === 'kitchen' ? { enclosed: x.enclosed } : {}),
      keep: net.keep[i].map((ring) => ring.map(W)), windows: windows.filter((w) => w.room === i).map(seg),
    })),
    walls: walls.map((w) => ({ ...seg(w), kind: w.kind, to: w.to, rooms: w.rooms, t: WALLS[w.kind] })),
    openings: net.openings.map((x) => ({ ...seg(x), rooms: x.rooms })),
    doors: net.doors.map((d) => ({ kind: d.kind, ...seg(d), w: d.w, rooms: d.rooms, wall: d.wall, leaf: d.leaf.map(W), arc: d.arc.map(W) })),
    windows: windows.map((w) => ({ ...seg(w), w: w.w, room: w.room, wall: w.wall, balcony: w.balcony })),
    bedsWanted: want, bedsFit: Math.min(want, best.bedsFit), reason: shortfall(best, want),
    checks, ok: checks.every((x) => x.ok), frame: { width: r2(best.c.W), depth: r2(best.c.D), side: best.c.side },
  };
  if (fill < 0.97) out.lShaped = true;
  return out;
}

/** From the home's own frame to the view with the entry side at the bottom (the inverse of the planner's `back`). */
const viewOf = (side, b) => (side === 'bottom' ? (p) => [p[0] - b.x0, p[1] - b.y0] : side === 'top' ? (p) => [b.x1 - p[0], b.y1 - p[1]]
  : side === 'left' ? (p) => [b.y1 - p[1], p[0] - b.x0] : (p) => [p[1] - b.y0, b.x1 - p[0]]);

// ---------------------------------------------------------------- layouts to choose from, and a chosen one (room-choice.js)
// A layout is kept as { w, d, side, rooms: [[kind, u0, v0, u1, v1, wing?]...], has: [[kind, area, window]...] }: the rectangles of
// the planner seen from the entry side of a home w wide and d deep (metres). Cut to a home's outline it gives the same rooms again.

const texts = new WeakMap();
/** A layout as text: equal layouts have equal texts. */
export function planText(plan) {
  if (!texts.has(plan)) texts.set(plan, JSON.stringify([plan.w, plan.d, plan.side, plan.rooms, plan.has, plan.min, plan.max, plan.open]));
  return texts.get(plan);
}
const SIDES = ['bottom', 'top', 'left', 'right'], mm = (v) => Math.round(v * 1000) / 1000;
const has = (rooms, windows) => rooms.filter((x) => x.kind !== 'void').map((x) => [x.kind, Math.round(x.area * 10) / 10, windows.some((w) => w.room === (x.i ?? rooms.indexOf(x))) ? 1 : 0]);
function keepPlan(c, f) {
  const rooms = c.rooms.flatMap((x) => [[x.kind, ...x.r.map(mm)], ...(x.more || []).map((r) => [x.kind, ...r.map(mm), 1])]);
  return { w: mm(c.W), d: mm(c.D), side: c.side, rooms, has: has(f.rooms, f.windows) };
}

/** What sort of arrangement a list of rooms is: which rooms stand along the window wall, in which order, and what is behind them. */
function sortOf(list, V) {
  const sunny = list.filter((x) => SUNNY.has(x.kind)).sort((p, q) => p.r[0] - q.r[0] || p.r[1] - q.r[1]).map((x) => x.kind[0] + (x.r[1] < 0 ? '' : '^')).join('');
  const n = (k) => list.filter((x) => x.kind === k).length, k = list.find((x) => x.kind === 'kitchen'), h = list.find((x) => x.kind === 'hall');
  const live = list.find((x) => x.kind === 'living' || x.kind === 'studio');
  return [V.side, sunny, n('bath'), n('passage') ? 'p' : live?.more ? 'o' : '-', n('store') + n('dressing'), k ? (k.r[1] < 0 ? 'k' : 'K') + (h && k.r[0] < h.r[0] ? 'l' : 'r') : ''].join('|');
}

/**
 * Room layouts of one home to choose from, not yet compared: [{ plan (as roomsForUnit gives it), keep (the layout to store),
 * score, auto (the one used without a choice; always first), stands (every room there, with its door, and all room checks met) }].
 * More and fewer bathrooms than usual for the type are tried too.
 */
export function layoutsForUnit(home, access, others = []) {
  const unit = { ...home, shape: trimSpurs(home.shape) }, H = readHome(unit, Array.isArray(access) ? { corridor: access, cores: [] } : { corridor: access?.corridor || [], cores: access?.cores || [] }, others);
  if (H.fail) return [];
  const usual = BATHS[unit.type] ?? 1, out = [], seen = new Set(), ask = (baths, ...how) => planCandidates(H.main, H.codes, H.b, { beds: H.want, baths, studio: H.studio }, ...how);
  const add = (c, f, auto) => {
    const keep = keepPlan(c, f), key = planText(keep);
    if (seen.has(key)) return;
    seen.add(key); out.push({ plan: describe(f, H), keep, score: f.score, auto, stands: stands(f, H.want, keep) });
  };
  // the automatic layout first, the same way planHome() finds it
  let best = null;
  for (const c of ask(usual)) { const f = setOut(c, H); if (!best || f.score > best.f.score) best = { c, f }; }
  if (best) add(best.c, best.f, true);
  for (const baths of [usual, usual + 1, usual - 1]) if (baths > 0) for (const c of ask(baths, 14, sortOf)) add(c, setOut(c, H), false);
  return out;
}

/** Places along one side of a layout stretched to another length: rooms with fixed fittings keep their size, the others take the change. */
function stretch(rooms, axis, from, to, soft) {
  if (Math.abs(from - to) < 0.02) return (v) => (v >= from - 0.0005 ? v + to - from : v);
  const at = [...new Set([0, from, ...rooms.flatMap((r) => [r[1 + axis], r[3 + axis]])].filter((v) => v >= 0 && v <= from).map(mm))].sort((a, b) => a - b);
  const FIXED = new Set(['hall', 'passage', 'bath', 'store']), len = at.slice(1).map((v, i) => v - at[i]);
  const free = len.map((l, i) => (soft && rooms.some((r) => FIXED.has(r[0]) && Math.max(0, r[1 + axis]) <= at[i] + 1e-6 && Math.min(from, r[3 + axis]) >= at[i + 1] - 1e-6 && Math.min(from, r[3 + axis]) - Math.max(0, r[1 + axis]) <= 2.7) ? 0 : l));
  const sum = free.reduce((a, b) => a + b, 0);
  if (sum < 0.3 * from) return (v) => (v <= 0 ? v : v >= from ? v + to - from : (v * to) / from);
  const place = [0]; len.forEach((l, i) => place.push(place[i] + l + ((to - from) * free[i]) / sum));
  return (v) => { if (v <= 0) return v; if (v >= from) return v + to - from; let i = 0; while (i + 2 < at.length && v > at[i + 1]) i++; return place[i] + ((v - at[i]) / Math.max(1e-9, at[i + 1] - at[i])) * (place[i + 1] - place[i]); };
}

/** True where rooms set out from a stored layout stand as they should: all rooms and doors there, and every room check met. */
const stands = (f, want, plan) => f.bedsFit >= want && f.net.front && f.checks.every((x) => x.ok) && f.rooms.every((x, i) => x.kind === 'void' || f.net.reached.has(i))
  && plan.has.every(([k]) => f.rooms.filter((x) => x.kind === k).length === plan.has.filter((y) => y[0] === k).length);

/**
 * A stored layout set out in a home: turned or mirrored as needed, and stretched within plan.min and plan.max ([w, d], metres;
 * without them only a home of the same size takes it). plan.open: also where its room checks are not all met.
 * Returns the plan as roomsForUnit gives it (with `turned`: how it was placed), or null where it does not stand.
 */
export function placeLayout(home, access, others, plan) {
  const unit = { ...home, shape: trimSpurs(home.shape) }, A = Array.isArray(access) ? { corridor: access, cores: [] } : { corridor: access?.corridor || [], cores: access?.cores || [] };
  return chosenPlan(unit, A, others, plan);
}
function chosenPlan(unit, access, others, plan) {
  const strict = !plan.open;
  const H = readHome(unit, access, others);
  if (H.fail) return null;
  const { b } = H, lo = plan.min || [plan.w - 0.05, plan.d - 0.05], hi = plan.max || [plan.w + 0.05, plan.d + 0.05], tries = [];
  for (const side of SIDES) {
    const along = side === 'bottom' || side === 'top', W = along ? b.w : b.h, D = along ? b.h : b.w;
    if (W < lo[0] - 1e-6 || W > hi[0] + 1e-6 || D < lo[1] - 1e-6 || D > hi[1] + 1e-6) continue;
    const back = side === 'bottom' ? (q) => [b.x0 + q[0], b.y0 + q[1]] : side === 'top' ? (q) => [b.x1 - q[0], b.y1 - q[1]] : side === 'left' ? (q) => [b.x0 + q[1], b.y1 - q[0]] : (q) => [b.x1 - q[1], b.y0 + q[0]];
    const same = Math.abs(W - plan.w) < 0.06 && Math.abs(D - plan.d) < 0.06;
    for (const flip of [false, true]) for (const soft of same ? [true] : [true, false]) {
      const fu = stretch(plan.rooms, 0, plan.w, W, soft), fv = stretch(plan.rooms, 1, plan.d, D, soft), rooms = [];
      for (const [kind, u0, v0, u1, v1, wing] of plan.rooms) {
        const p = fu(u0), q = fu(u1), r = flip ? [W - q, fv(v0), W - p, fv(v1)] : [p, fv(v0), q, fv(v1)];
        if (wing && rooms.length) { const o = rooms.findLast((x) => x.kind === kind); if (o) { (o.more ||= []).push(r); continue; } }
        rooms.push({ kind, r });
      }
      const f = setOut({ side, W, D, back, rooms }, H);
      if (!f.rooms.length || (strict ? !stands(f, H.want, plan) : !f.net.front)) continue;
      // how far the rooms are from those of the layout: a turned L-shape or another window wall shows here
      const now = has(f.rooms, f.windows), scale = (W * D) / (plan.w * plan.d), sizes = (list, k, m) => list.filter((x) => x[0] === k).map((x) => x[1] * m).sort((p, q) => q - p);
      let off = 0;
      for (const k of new Set([...now, ...plan.has].map((x) => x[0]))) { const p = sizes(now, k, 1), q = sizes(plan.has, k, scale); for (let i = 0; i < Math.max(p.length, q.length); i++) off += Math.abs((p[i] || 0) - (q[i] || 0)); }
      off += 2 * Math.abs(now.reduce((t, x) => t + x[2], 0) - plan.has.reduce((t, x) => t + x[2], 0));
      tries.push({ f, off: Math.round(off * 2) / 2, turn: (flip ? 2 : 0) + (side === plan.side ? 0 : 1), side, flip });
    }
  }
  // as it was drawn if that stands, else turned, else mirrored; between equals the better rooms
  tries.sort((p, q) => p.off - q.off || p.turn - q.turn || q.f.score - p.f.score);
  return tries.length ? { ...describe(tries[0].f, H), turned: { side: tries[0].side, flip: tries[0].flip } } : null;
}

const done = new Map();       // the same home on the next floor, or drawn on another sheet, is not planned twice
const DONE_MAX = 400;

/**
 * Rooms of one home. home: {shape (region), type, area, balcony?}; access: corridor and core shapes of the floor, as one
 * list, or { corridor, cores } so that the front door is put on the corridor; others: the shapes of the neighbouring
 * homes (living rooms and bedrooms are only put on a real outside wall). The result is described at the top of this file;
 * it is shared between equal homes, so treat it as read-only.
 */
export function roomsForUnit(home, access, others = []) {
  const unit = { ...home, shape: trimSpurs(home.shape) };
  const A = Array.isArray(access) ? { corridor: access, cores: [] } : { corridor: access?.corridor || [], cores: access?.cores || [] };
  const b = P.bbox(P.regionPts(unit.shape)), key = [unit.type];
  const add = (list, c) => { for (const s of list || []) { let near = false; const q = P.bbox(s.outer); near = q.x1 > b.x0 - 1.6 && q.x0 < b.x1 + 1.6 && q.y1 > b.y0 - 1.6 && q.y0 < b.y1 + 1.6; if (near) { key.push(c); for (const r of [s.outer, ...(s.holes || [])]) for (const p of r) key.push(Math.round(p[0] * 1000), Math.round(p[1] * 1000)); } } };
  add(unit.shape, 'h'); add(A.corridor, 'c'); add(A.cores, 'k'); add(others, 'o'); add(unit.balcony, 'b');
  if (home.roomPlan) key.push('r', planText(home.roomPlan));
  const id = key.join();
  let plan = done.get(id);
  if (plan) done.delete(id);
  else plan = (home.roomPlan && chosenPlan(unit, A, others, home.roomPlan)) || planHome(unit, A, others);
  done.set(id, plan);
  if (done.size > DONE_MAX) done.delete(done.keys().next().value);
  return { ...plan };
}

/** The walls of a plan with its doors and windows cut out: [{ a, b, kind, t, wall }]. */
export function wallPieces(plan) {
  const out = [];
  (plan.walls || []).forEach((w, i) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (len < 1e-6) return;
    const d = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len], pos = (p) => (p[0] - w.a[0]) * d[0] + (p[1] - w.a[1]) * d[1], at = (s) => [w.a[0] + d[0] * s, w.a[1] + d[1] * s];
    const gaps = [...plan.doors, ...plan.windows].filter((x) => x.wall === i).map((x) => [pos(x.a), pos(x.b)].sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
    let s = 0;
    for (const [p, q] of [...gaps, [len, len]]) { if (p - s > 0.01) out.push({ a: at(s), b: at(p), kind: w.kind, t: w.t, wall: i }); s = Math.max(s, q); }
  });
  return out;
}


/** Looks at the homes of a floor one by one: `next(ok)` is told whether each one's rooms meet their checks and says whether to go on. */
export function roomsOK(L, next) {
  const access = { corridor: L.corridor || [], cores: L.cores || [] };
  for (const u of L.units) if (!next(roomsForUnit(u, access, L.units.filter((o) => o !== u).flatMap((o) => o.shape)).ok)) return;
}
/** Rooms for every home of a floor layout. Returns { units: [{id, type, area, ...roomsForUnit}], summary }. */
export function roomsForLayout(L) {
  const access = { corridor: L.corridor || [], cores: L.cores || [] };
  const units = L.units.map((u) => ({ id: u.id, type: u.type, area: u.area, ...roomsForUnit(u, access, L.units.filter((o) => o !== u).flatMap((o) => o.shape)) }));
  const failed = {};
  for (const u of units) for (const k of u.checks) if (!k.ok) { const key = k.rule.replace(/ \d+/, ''); failed[key] = (failed[key] || 0) + 1; }
  return { units, summary: { homes: units.length, homesOK: units.filter((u) => u.ok).length, irregular: units.filter((u) => u.irregular).length, rooms: units.reduce((t, u) => t + u.rooms.length, 0), failed } };
}
