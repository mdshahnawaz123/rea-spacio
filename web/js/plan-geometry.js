// What a floor plan, section and elevation are drawn from: walls with thickness, doors, windows, stairs, lifts, risers
// and furniture of one floor. Everything stands on the floor layout the figures use (outline, homes, corridor, cores and
// rooms). Doors, windows, stairs and lifts that the design itself holds are used as they are; where it holds none they
// are placed here. Nothing here is counted or stored: sizes are concept assumptions for the drawing (DRAWN below).
import { hasFacadeSystem } from './facade-system.js';
import * as P from './poly.js';
import { roomsForUnit, wallFrame, largestRect } from './apartment-rooms.js';
import { FURNITURE_CATALOG as FC } from './furniture.js';
import { detailsOf, floorUse, floorLayout, storeyHeight, floorBase, buildingParts } from './parametric.js';

/** Concept assumptions for the drawing only, in metres (not code values, not in any figure). */
export const DRAWN = Object.freeze({
  external: 0.3, party: 0.2, partition: 0.1, core: 0.2, slab: 0.25, parapet: 1.2, retaining: 0.3, raft: 0.6,
  entranceDoor: 1.0, roomDoor: 0.9, bathDoor: 0.8, coreDoor: 1.0, doorHead: 2.1,
  riser: 0.175, going: 0.28, flight: 1.2, landing: 1.2, liftW: 2.0, liftD: 2.2, liftOverrun: 1.5,
});
/** Window modules by use, the same as the indicative windows of the 3D concept view. Width follows the glazing ratio. */
const FACADE = {
  residential: { bay: 3.6, sill: 0.35, head: 0.55 }, hotel: { bay: 3.8, sill: 0.4, head: 0.6 },
  office: { bay: 1.8, sill: 0.75, head: 0.45 }, retail: { bay: 5, sill: 0.15, head: 0.9 },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a, b) => { const l = len(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const ringsOf = (R) => R.flatMap((s) => [s.outer, ...(s.holes || [])]);
const edgesOf = (R) => ringsOf(R).flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]])).filter(([a, b]) => len(a, b) > 0.02);
const quad = (a, b, n, t0, t1) => [add(a, n, t0), add(b, n, t0), add(b, n, t1), add(a, n, t1)];
const shp = (ring) => ({ outer: P.ccw(ring), holes: [] });
const band = (R, t) => P.difference(R, P.offset(R, -t));

/** Stretches of A's outline that run along B's outline (at most `tol` apart), longest first, joined where they continue. */
export function sharedWalls(A, B, tol = 0.3) {
  const out = [], eb = edgesOf(B);
  for (const [a, b] of edgesOf(A)) {
    const L = len(a, b), d = unit(a, b);
    const runs = [];
    for (const [p, q] of eb) {
      const e = unit(p, q);
      if (Math.abs(d[0] * e[1] - d[1] * e[0]) > 0.08) continue;
      const tp = sub(p, a)[0] * d[0] + sub(p, a)[1] * d[1], tq = sub(q, a)[0] * d[0] + sub(q, a)[1] * d[1];
      const t0 = Math.max(0, Math.min(tp, tq)), t1 = Math.min(L, Math.max(tp, tq));
      if (t1 - t0 < 0.05 || P.segDist(add(a, d, (t0 + t1) / 2), p, q) > tol) continue;
      runs.push([t0, t1]);
    }
    runs.sort((x, y) => x[0] - y[0]);
    const joined = [];
    for (const r of runs) { const g = joined.at(-1); if (g && r[0] <= g[1] + 0.05) g[1] = Math.max(g[1], r[1]); else joined.push([...r]); }
    for (const [t0, t1] of joined) out.push({ a: add(a, d, t0), b: add(a, d, t1), d, len: t1 - t0 });
  }
  return out.sort((x, y) => y.len - x.len);
}

/** A hinged door in the wall a-b: opening, leaf and quarter-circle swing into the shape `into`. */
function doorAt(seg, centre, width, into, kind) {
  const { d } = seg, w = Math.min(width, seg.len - 0.1);
  if (w < 0.6) return null;
  const t = Math.max(w / 2 + 0.05, Math.min(seg.len - w / 2 - 0.05, centre));
  const p = add(seg.a, d, t - w / 2), q = add(seg.a, d, t + w / 2), m = mid(p, q);
  let n = [-d[1], d[0]];
  if (!P.inRegion(add(m, n, 0.4), into)) n = [-n[0], -n[1]];
  // the leaf opens against the nearer cross wall
  const hinge = t < seg.len / 2 ? p : q, free = hinge === p ? q : p;
  return { ...swing(hinge, free, n), a: p, b: q, n, w, kind };
}
export function swing(hinge, free, n) {
  const w = len(hinge, free), u = unit(hinge, free), arc = [];
  for (let i = 0; i <= 8; i++) { const a = (i * Math.PI) / 16; arc.push([hinge[0] + (u[0] * Math.cos(a) + n[0] * Math.sin(a)) * w, hinge[1] + (u[1] * Math.cos(a) + n[1] * Math.sin(a)) * w]); }
  return { hinge, leaf: [hinge, add(hinge, n, w)], arc };
}

// which room a door leads from, best first
const FROM = {
  living: ['hall', 'kitchen', 'studio'], studio: ['hall', 'kitchen'], kitchen: ['hall', 'living', 'studio'], dining: ['living', 'hall', 'kitchen'],
  bedroom: ['hall', 'living', 'kitchen', 'bedroom'], bath: ['hall', 'bedroom', 'studio', 'living', 'kitchen'], store: ['hall', 'kitchen', 'living', 'bedroom', 'studio'],
};
/** Doors inside a home, when the room data has none: every room is reached once, from the best room that touches it. */
function roomDoors(rooms, F) {
  const start = rooms.find((r) => r.kind === 'hall') || rooms.find((r) => r.kind === 'living' || r.kind === 'studio') || rooms[0];
  if (!start) return { doors: [], open: [] };
  const done = new Set([start]), doors = [], open = [], walls = new Map();
  const shared = (r, s) => { const key = `${rooms.indexOf(r)}|${rooms.indexOf(s)}`; if (!walls.has(key)) walls.set(key, sharedWalls(r.shape, s.shape, 0.35)[0] || null); return walls.get(key); };
  for (let guard = 0; guard < rooms.length; guard++) {
    let best = null;
    for (const r of rooms) if (!done.has(r)) for (const s of done) {
      const rank = (FROM[r.kind] || FROM.store).indexOf(s.kind), g = shared(r, s);
      if (!g || g.len < 0.75) continue;
      const score = (rank < 0 ? 9 : rank) + (g.len < 0.95 ? 0.5 : 0);
      if (!best || score < best.score) best = { r, s, g, score };
    }
    if (!best) break;
    const { r, s, g } = best;
    done.add(r);
    const kinds = [r.kind, s.kind], openPlan = kinds.includes('kitchen') && (r.kind === 'kitchen' ? r : s).enclosed === false && kinds.some((k) => k === 'living' || k === 'studio' || k === 'hall');
    if (openPlan) { open.push({ a: g.a, b: g.b }); continue; }
    const w = r.kind === 'bath' || r.kind === 'store' ? DRAWN.bathDoor : DRAWN.roomDoor;
    // at the end of the wall away from the windows, so the leaf does not stand across them
    const out = (p) => Math.min(...ringsOf(F).map((q) => P.ringDist(p, q)));
    const door = doorAt(g, out(g.a) >= out(g.b) - 0.05 ? w / 2 + 0.12 : g.len - w / 2 - 0.12, w, r.shape, 'room');
    if (door) doors.push(door);
  }
  // an open kitchen is open to the living room as well, whichever way it was reached
  for (const k of rooms.filter((r) => r.kind === 'kitchen' && r.enclosed === false)) for (const l of rooms.filter((r) => r.kind === 'living' || r.kind === 'studio')) {
    const g = shared(k, l); if (g && g.len > 0.8 && !open.some((o) => len(mid(o.a, o.b), mid(g.a, g.b)) < 0.1)) open.push({ a: g.a, b: g.b });
  }
  return { doors, open };
}

/** A door as apartment-rooms.js gives it: a is the hinge jamb, with its open leaf and swing. */
function givenDoor(o) {
  if (!Array.isArray(o?.a) || !Array.isArray(o?.b)) return null;
  const w = len(o.a, o.b), n = o.leaf ? unit(o.leaf[0], o.leaf[1]) : (() => { const d = unit(o.a, o.b); return [-d[1], d[0]]; })();
  return { ...(o.leaf && o.arc ? { hinge: o.a, leaf: o.leaf, arc: o.arc } : swing(o.a, o.b, n)), a: o.a, b: o.b, n, w, kind: o.kind === 'entry' ? 'entrance' : 'room', ...(o.open ? { open: true } : {}) };
}

/** Windows of one room on the outside wall. */
function roomWindows(room, F, use, fh, wwr) {
  if (!['living', 'bedroom', 'studio', 'kitchen', 'dining'].includes(room.kind)) return [];
  const f = FACADE[use] || FACADE.residential, out = [];
  for (const g of sharedWalls(room.shape, F, 0.35)) if (g.len >= 1.1) out.push(...windowsOn(g, F, f, fh, wwr).filter((w) => P.inRegion(add(mid(w.a, w.b), w.n, -1.2), room.shape)).map((w) => ({ ...w, a: onFacade(w.a, F), b: onFacade(w.b, F) })));
  return out;
}
function windowsOn(g, F, f, fh, wwr) {
  const h = fh - f.sill - f.head, out = [];
  if (h < 0.6) return out;
  const n = Math.max(1, Math.round(g.len / f.bay)), bay = g.len / n, w = Math.max(0.5, Math.min(bay - 0.5, (wwr * bay * fh) / h));
  if (w < 0.45) return out;
  let nn = [g.d[1], -g.d[0]];
  if (P.inRegion(add(mid(g.a, g.b), nn, 0.2), F)) nn = [-nn[0], -nn[1]];
  for (let i = 0; i < n; i++) { const t = (i + 0.5) * bay; out.push({ a: add(g.a, g.d, t - w / 2), b: add(g.a, g.d, t + w / 2), n: nn, sill: f.sill, head: fh - f.head }); }
  return out;
}

/** Rooms of a home: the design's own, else the shared room planner. Also passes on its doors and windows. */
export function homeRooms(u, L) {
  if (Array.isArray(u.rooms) && u.rooms.length) return { rooms: u.rooms.filter((r) => r.shape?.length), doors: u.doors || null, windows: u.windows || null, openings: u.openings, own: true };
  if (u.noRooms) return { rooms: [] };      // a house whose outline takes no room plan: said in the checks, not drawn
  if (!u.shape?.length) return { rooms: [] };
  try {
    const res = roomsForUnit(u, { corridor: L.corridor || [], cores: L.cores || [] }, (L.units || []).filter((v) => v !== u).flatMap((v) => v.shape || []));
    return { ...res, rooms: (res?.rooms || []).filter((r) => r.shape?.length) };
  } catch { return { rooms: [] }; }
}

// ------------------------------------------------------------------ cores: stairs, lifts and risers inside the reserved core
/** Flights, treads, landings and the way up of a two-flight stair standing in the ring (p0 at the door landing). */
export function stairIn(o, uAxis, vAxis, w, l, rise) {
  const n = 2 * Math.ceil(rise / (2 * DRAWN.riser)), half = n / 2, run = (half - 1) * DRAWN.going, fw = Math.min(DRAWN.flight, (w - 0.1) / 2);
  const land = Math.max(0.9, (l - run) / 2), at = (u, v) => add(add(o, uAxis, u), vAxis, v), treads = [];
  for (const s of [0, w - fw]) for (let i = 0; i < half; i++) { const v = land + i * DRAWN.going; if (v < l - 0.2) treads.push([at(s, v), at(s + fw, v)]); }
  const vEnd = Math.min(l - 0.45, land + run + land / 2), x1 = fw / 2, x2 = w - fw / 2;
  return { ring: [at(0, 0), at(w, 0), at(w, l), at(0, l)], treads, path: [at(x1, land - 0.25), at(x1, vEnd), at(x2, vEnd), at(x2, land + 0.1)], well: [at(w / 2, land), at(w / 2, land + run)],
    o, u: uAxis, v: vAxis, w, l, land, run, half, risers: n, riser: rise / n, fw };
}
const stairSize = (rise) => ({ w: 2 * DRAWN.flight + 0.15, l: (Math.ceil(rise / (2 * DRAWN.riser)) - 1) * DRAWN.going + 2 * DRAWN.landing });

/** Places the floor's stairs and lifts inside its core outlines. Whatever does not fit is reported, never squeezed in. */
function layoutCores(L, rise, corridorAll, entrances = []) {
  const cores = (L.cores || []).filter((s) => P.shapeArea(s) > 3), need = { stairs: L.core?.stairs || 0, lifts: (L.core?.lifts || 0) + (L.core?.service || 0) + (L.core?.fire || 0) };
  const S = stairSize(rise), out = cores.map((shape) => ({ shape, stairs: [], lifts: [], risers: [], doors: [], f: P.mrr(shape.outer) }));
  if (!out.length || (!need.stairs && !need.lifts)) return { cores: out, need, placed: { stairs: 0, lifts: 0 } };
  const packs = out.map((c) => packer(c, corridorAll, entrances));
  // stairs go to separate cores first (two ways out), then a second one into the largest
  const order = out.map((c, i) => i).sort((i, j) => (Math.abs(P.shapeArea(out[i].shape) - 19.2) < 3 ? -1 : 0) - (Math.abs(P.shapeArea(out[j].shape) - 19.2) < 3 ? -1 : 0) || P.shapeArea(out[j].shape) - P.shapeArea(out[i].shape));
  let left = need.stairs;
  for (let round = 0; round < 3 && left > 0; round++) for (const i of order) if (left > 0 && packs[i].stair(S, rise)) left--;
  let lifts = need.lifts, stuck = 0;
  const byRoom = [...order].sort((i, j) => packs[j].free() - packs[i].free());
  // lifts stand together: fill the cores evenly
  const share = Math.ceil(need.lifts / Math.max(1, byRoom.filter((i) => packs[i].free() > 9).length || 1));
  for (const cap of [share, 99]) for (const i of byRoom) while (lifts > 0 && out[i].lifts.length < cap && stuck < 40) { if (packs[i].lift()) lifts--; else break; stuck++; }
  packs.forEach((p) => p.riser());
  packs.forEach((p) => p.opening());
  return { cores: out, need, placed: { stairs: need.stairs - left, lifts: need.lifts - lifts } };
}
function packer(c, corridor, entrances) {
  const { f, shape } = c, ux = [Math.cos(f.angle), Math.sin(f.angle)], uy = [-ux[1], ux[0]], t = DRAWN.core;
  const net = P.offset([shape], -t), W = f.w - 2 * t, D = f.d - 2 * t, o = add(add(f.c, ux, -W / 2), uy, -D / 2);
  const at = (x, y) => add(add(o, ux, x), uy, y), taken = [], gap = 0.15;
  const near = P.unionAll([net, P.offset(corridor, t + 0.05)]);       // standing space in front of a lift: in the core or the corridor
  const inside = (r, R) => { const [x0, y0, x1, y1] = r, e = 0.02; for (const x of [x0 + e, (x0 + x1) / 2, x1 - e]) for (const y of [y0 + e, (y0 + y1) / 2, y1 - e]) if (!P.inRegion(at(x, y), R)) return false; return true; };
  const hits = (r, list) => list.some((q) => r[0] < q[2] + gap - 0.01 && r[2] > q[0] - gap + 0.01 && r[1] < q[3] + gap - 0.01 && r[3] > q[1] - gap + 0.01);
  const toCorridor = (p) => (corridor.length ? Math.min(...corridor.map((s) => (P.inShape(p, s) ? 0 : P.ringDist(p, s.outer)))) : 0);
  // floor kept free inside a front door that opens straight off the core
  const toLocal = (p) => { const q = sub(p, o); return [q[0] * ux[0] + q[1] * ux[1], q[0] * uy[0] + q[1] * uy[1]]; };
  const fronts = entrances.filter((d) => P.ringDist(mid(d.a, d.b), shape.outer) < 0.5).map((d) => { const q = P.bbox([d.a, d.b, add(d.a, d.n, -1.5), add(d.b, d.n, -1.5)].map(toLocal)); return [q.x0, q.y0, q.x1, q.y1]; });
  const steps = (span, size) => { const m = span - size, out = []; if (m < -0.02) return out; for (let v = 0; v < m; v += 0.35) out.push(v); out.push(Math.max(0, m)); return out; };
  /** side: which side of the rectangle is its front: 0 bottom, 1 right, 2 top, 3 left */
  const search = (w, l, zone, score) => {
    let best = null;
    for (const side of [0, 2, 1, 3]) {
      const wx = side % 2 ? l : w, wy = side % 2 ? w : l;
      for (const x of steps(W, wx)) for (const y of steps(D, wy)) {
        const r = [x, y, x + wx, y + wy];
        const z = side === 0 ? [x, y - zone, x + wx, y] : side === 2 ? [x, y + wy, x + wx, y + wy + zone] : side === 1 ? [x + wx, y, x + wx + zone, y + wy] : [x - zone, y, x, y + wy];
        if (hits(r, taken) || !inside(r, net)) continue;
        if (zone && (taken.some((q) => z[0] < q[2] - 0.02 && z[2] > q[0] + 0.02 && z[1] < q[3] - 0.02 && z[3] > q[1] + 0.02) || !inside(z, near))) continue;
        if (fronts.some((q) => r[0] < q[2] - 0.02 && r[2] > q[0] + 0.02 && r[1] < q[3] - 0.02 && r[3] > q[1] + 0.02)) continue;
        const s = score(r, side, z);
        if (!best || s < best.s - 1e-6) best = { r, side, z, s };
      }
    }
    return best;
  };
  const corner = (r) => Math.min(r[0], W - r[2]) + Math.min(r[1], D - r[3]);
  return {
    free: () => P.regionArea(net) - taken.reduce((s, q) => s + (q[2] - q[0]) * (q[3] - q[1]), 0),
    stair(S, rise) {
      const frontMid = (r, side) => (side === 0 ? at((r[0] + r[2]) / 2, r[1]) : side === 2 ? at((r[0] + r[2]) / 2, r[3]) : side === 1 ? at(r[2], (r[1] + r[3]) / 2) : at(r[0], (r[1] + r[3]) / 2));
      const b = search(S.w, S.l, 0, (r, side) => 3 * corner(r) + Math.min(toCorridor(frontMid(r, side)), 3) + (taken.length ? -0.2 * Math.hypot((r[0] + r[2] - taken[0][0] - taken[0][2]) / 2, (r[1] + r[3] - taken[0][1] - taken[0][3]) / 2) : 0));
      if (!b) return false;
      taken.push(b.r);
      // the door landing is at the front side; stair axes run from it
      const [x0, y0, x1, y1] = b.r, neg = (v) => [-v[0], -v[1]];
      const [org, u, v, w, l] = b.side === 0 ? [at(x0, y0), ux, uy, x1 - x0, y1 - y0] : b.side === 2 ? [at(x1, y1), neg(ux), neg(uy), x1 - x0, y1 - y0] : b.side === 1 ? [at(x1, y0), uy, neg(ux), y1 - y0, x1 - x0] : [at(x0, y1), neg(uy), ux, y1 - y0, x1 - x0];
      const st = stairIn(org, u, v, w, l, rise);
      // door: on the front, or on either side of the door landing, whichever meets the corridor
      const land = Math.min(st.land, 1.3), p = (a, q) => add(add(org, u, a), v, q);
      const options = [[p(0, 0), p(w, 0)], [p(0, 0), p(0, land)], [p(w, 0), p(w, land)]].map(([a, q]) => ({ a, b: q, d: unit(a, q), len: len(a, q), c: toCorridor(mid(a, q)) })).sort((a, q) => a.c - q.c || q.len - a.len);
      const door = doorAt(options[0], options[0].len / 2, DRAWN.coreDoor, [shp(st.ring)], 'core');
      if (door) c.doors.push(door);
      c.stairs.push({ ...st, reach: options[0].c });
      return true;
    },
    lift() {
      const prev = c.lifts.at(-1);
      const b = search(DRAWN.liftW, DRAWN.liftD, 1.5, (r, side, z) => corner(r) + Math.min(4, toCorridor(at((z[0] + z[2]) / 2, (z[1] + z[3]) / 2))) + (prev ? (prev.side === side ? 0 : 3) + 0.6 * Math.hypot(r[0] - prev.r[0], r[1] - prev.r[1]) : 0));
      if (!b) return false;
      taken.push(b.r); fronts.push(b.z);
      const [x0, y0, x1, y1] = b.r, g = 0.45, e = b.side === 0 ? [at(x0 + g, y0), at(x1 - g, y0)] : b.side === 2 ? [at(x0 + g, y1), at(x1 - g, y1)] : b.side === 1 ? [at(x1, y0 + g), at(x1, y1 - g)] : [at(x0, y0 + g), at(x0, y1 - g)];
      c.lifts.push({ ring: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], door: e, r: b.r, side: b.side, front: at((b.z[0] + b.z[2]) / 2, (b.z[1] + b.z[3]) / 2) });
      return true;
    },
    riser() {
      for (const [w, l] of [[1.4, 0.7], [1.0, 0.6]]) {
        if (c.risers.length > 1) break;
        const b = search(w, l, 0, (r) => corner(r));
        if (!b) continue;
        taken.push(b.r);
        const [x0, y0, x1, y1] = b.r;
        c.risers.push({ ring: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)] });
      }
    },
    /** The lift lobby is open to the corridor: the widest stretch of shared wall with no stair or shaft behind it. */
    opening() {
      if (!c.lifts.length || !corridor.length) return;
      const walls = sharedWalls([shape], corridor, 0.35);
      let best = null;
      for (const g of walls) {
        const n = Math.max(2, Math.floor(g.len / 0.2));
        let run = 0;
        for (let i = 0; i <= n; i++) {
          const p = lerp(g.a, g.b, i / n), nn = [-g.d[1], g.d[0]], q = [add(p, nn, t + 0.3), add(p, nn, -t - 0.3)].find((z) => P.inRegion(z, net));
          let ok = !!q;
          if (q) { const lx = (q[0] - o[0]) * ux[0] + (q[1] - o[1]) * ux[1], ly = (q[0] - o[0]) * uy[0] + (q[1] - o[1]) * uy[1]; ok = !hits([lx, ly, lx, ly], taken); }
          if (ok) { run++; if (!best || run > best.run) best = { run, a: lerp(g.a, g.b, (i - run + 1) / n), b: p }; } else run = 0;
        }
      }
      if (best && len(best.a, best.b) >= 0.9) { const m = mid(best.a, best.b), w = Math.min(2.4, len(best.a, best.b)), d = unit(best.a, best.b); c.lobbyOpening = { a: add(m, d, -w / 2), b: add(m, d, w / 2) }; }
    },
  };
}

/** Stairs, lifts, lobbies and risers as core-plan.js sets them out (layout.corePlans); null when the floor has none. */
function givenCores(L, rise) {
  const plans = (L.corePlans || []).filter((c) => c?.parts?.length);
  if (!plans.length) return null;
  const cores = (L.cores || []).map((shape) => ({ shape, stairs: [], lifts: [], risers: [], lobbies: [], doors: [], cuts: [], walls: [], f: P.mrr(shape.outer) }));
  for (const plan of plans) {
    const mid0 = P.centroid(plan.shape.outer), c = cores.find((q) => P.inShape(mid0, q.shape)) || (cores.push({ shape: plan.shape, stairs: [], lifts: [], risers: [], lobbies: [], doors: [], cuts: [], walls: [], f: P.mrr(plan.shape.outer) }), cores.at(-1));
    for (const q of plan.parts) {
      const d = q.door, along = d && [-d.n[1], d.n[0]], jambs = d && [add(d.p, along, -d.w / 2), add(d.p, along, d.w / 2)], net = P.offset([q.shape], -0.1)[0];
      if (!net) continue;
      if (q.kind !== 'lobby') c.walls.push([q.shape]);
      if (jambs) c.cuts.push({ a: jambs[0], b: jambs[1], n: d.n });
      if (q.kind === 'stair' && q.rect) {
        // flights run along `run`; the first tread is at the end where the door is
        const { c: m, w, d: dd, angle } = q.rect, run = Number.isFinite(q.run) ? q.run : angle + (dd >= w ? Math.PI / 2 : 0), across = Math.abs(Math.cos(run - angle)) > 0.7;
        const l = (across ? w : dd) - 0.2, wd = (across ? dd : w) - 0.2;
        let v = [Math.cos(run), Math.sin(run)];
        if (d && (d.p[0] - m[0]) * v[0] + (d.p[1] - m[1]) * v[1] > 0.1) v = [-v[0], -v[1]];
        const u = [v[1], -v[0]], st = stairIn(add(add(m, v, -l / 2), u, -wd / 2), u, v, wd, l, rise);
        c.stairs.push({ ...st, label: q.label });
        // the escape door swings into the stair landing, clear of the first tread
        if (d) c.doors.push({ ...swing(jambs[0], jambs[1], [-d.n[0], -d.n[1]]), a: jambs[0], b: jambs[1], n: [-d.n[0], -d.n[1]], w: d.w, kind: 'core' });
      } else if (q.kind === 'lift') c.lifts.push({ ring: net.outer, door: jambs, label: q.label });
      else if (q.kind === 'lobby') c.lobbies.push({ shape: q.shape, label: q.label });
      else c.risers.push({ ring: net.outer, label: q.label, store: q.kind === 'store' });
    }
  }
  return { cores, given: true };
}

// ------------------------------------------------------------------ furniture, kept clear of doors and windows
const SETS = {
  bedroom: [['double_bed', 'l'], ['wardrobe', 'w']], studio: [['double_bed', 'l'], ['wardrobe', 'w'], ['sofa', 'w'], ['dining_table', 'free']],
  living: [['sofa', 'w'], ['dining_table', 'free']], dining: [['dining_table', 'free']], kitchen: [['kitchen_run', 'run']], bath: [['wc', 'l'], ['basin', 'w'], ['shower', 'w']],
};
function furnish(room, doors, windows) {
  const list = SETS[room.kind];
  if (!list) return [];
  const net = P.offset(room.shape, -DRAWN.partition);
  if (!net.length) return [];
  const f = wallFrame(net);
  let b = f.b;
  if (P.regionArea(net) < 0.97 * b.w * b.h) b = largestRect(f.local, net, f.toW, 0.9, 0.1)?.b || b;
  if (b.w < 1 || b.h < 1) return [];
  const hit = (r, q, e = 0.01) => r[0] < q[2] - e && r[2] > q[0] + e && r[1] < q[3] - e && r[3] > q[1] + e;
  const box = (pts) => { const q = P.bbox(pts.map(f.toL)); return [q.x0, q.y0, q.x1, q.y1]; };
  // the floor a door swings over, and a step in front of it on this side
  const keep = [...(room.keep || []).map(box), ...doors.map((d) => box([...d.arc, d.hinge, add(d.a, d.n, 0.8), add(d.b, d.n, 0.8), add(d.a, d.n, -0.8), add(d.b, d.n, -0.8)]))];
  const glass = windows.map((w) => box([add(w.a, w.n, -0.5), add(w.b, w.n, -0.5), w.a, w.b]));
  const placed = [], out = [];
  const back = (s) => (s === 0 ? [0, 1] : s === 1 ? [-1, 0] : s === 2 ? [0, -1] : [1, 0]);        // into the room from wall s (0 bottom, 1 right, 2 top, 3 left)
  for (const [key, how] of list) {
    const it = FC[key];
    let best = null;
    const sides = [0, 1, 2, 3];
    for (const s of how === 'free' ? [0, 1] : sides) {
      const span = s % 2 ? b.h : b.w, deep = s % 2 ? b.w : b.h;
      let along = it.w, out1 = it.l;
      if (how === 'run') { along = Math.min(span, 3.6); if (along < 1.2) continue; }
      if (along > span + 1e-6 || out1 > deep + 1e-6) continue;
      const clear = how === 'l' && key === 'double_bed' ? 0.5 : how === 'run' ? 0.9 : how === 'free' ? 0.55 : 0.5;
      const depths = how === 'free' ? [0.6, (deep - out1) / 2, deep - out1 - 0.6].filter((v) => v >= 0.5 && v <= deep - out1 - 0.5 + 1e-6) : [0];
      for (const v of depths) for (let i = 0; i <= 10; i++) {
        const t = ((span - along) * i) / 10;
        const rect = (t0, t1, v0, v1) => (s === 0 ? [b.x0 + t0, b.y0 + v0, b.x0 + t1, b.y0 + v1] : s === 2 ? [b.x0 + t0, b.y1 - v1, b.x0 + t1, b.y1 - v0] : s === 1 ? [b.x1 - v1, b.y0 + t0, b.x1 - v0, b.y0 + t1] : [b.x0 + v0, b.y0 + t0, b.x0 + v1, b.y0 + t1]);
        const r = rect(t, t + along, v, v + out1);
        if (keep.some((q) => hit(r, q)) || placed.some((q) => hit(r, q.use) || hit(q.r, rect(t, t + along, v, v + out1 + clear)))) continue;
        const front = rect(t - (how === 'free' ? clear : 0), t + along + (how === 'free' ? clear : 0), v - (how === 'free' ? clear : 0), Math.min(deep, v + out1 + clear));
        const window = glass.some((q) => hit(r, q));
        // beds centred on a solid wall; long pieces in corners; tables near the window; a run on the longest wall
        const mid0 = Math.abs(t - (span - along) / 2), cost = (window ? (key === 'wardrobe' ? 6 : how === 'free' ? -0.5 : 2) : 0) + (key === 'double_bed' || key === 'sofa' ? 0.6 * mid0 : how === 'run' ? 3 - along : 0.4 * Math.min(t, span - along - t))
          + (deep - out1 < clear ? 4 : 0) + (how === 'free' && !glass.length ? 0 : how === 'free' ? 0.3 * Math.min(...glass.map((q) => Math.hypot((r[0] + r[2] - q[0] - q[2]) / 2, (r[1] + r[3] - q[1] - q[3]) / 2))) : 0);
        if (!best || cost < best.cost - 1e-6) best = { r, use: front, s, cost, rect, t, along, v, out1 };
      }
    }
    if (!best) continue;
    placed.push({ r: best.r, use: best.use });
    const { rect, t, along, v, out1 } = best, R4 = (q) => [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]].map(f.toW), R0 = (a, q, c, d) => R4(rect(t + a, t + q, v + c, v + d));
    const lines = [];
    if (key === 'double_bed') lines.push({ pts: R0(0.12, along / 2 - 0.08, 0.1, 0.5), closed: true }, { pts: R0(along / 2 + 0.08, along - 0.12, 0.1, 0.5), closed: true }, { pts: R0(0, along, 0.62, 0.62).slice(0, 3), closed: false });
    if (key === 'sofa') lines.push({ pts: R0(0.18, along - 0.18, 0.24, out1), closed: true }, ...(best.use && !keep.some((q) => hit(rect(t + 0.55, t + along - 0.55, out1 + 0.4, out1 + 1), q)) && P.regionArea(P.difference([shp(R0(0.55, along - 0.55, out1 + 0.4, out1 + 1))], net)) < 0.01 && !placed.slice(0, -1).some((q) => hit(rect(t + 0.55, t + along - 0.55, out1 + 0.4, out1 + 1), q.use)) ? [{ pts: R0(0.55, along - 0.55, out1 + 0.4, out1 + 1), closed: true, piece: true }] : []));
    if (key === 'wardrobe') lines.push({ pts: R0(0, along, out1 / 2, out1 / 2).slice(0, 3), closed: false });
    if (key === 'kitchen_run') { const m = along / 2; lines.push({ pts: R0(m - 0.95, m - 0.35, 0.12, 0.5), closed: true }, ...[0.35, 0.65].flatMap((a) => [0.12, 0.36].map((c) => ({ pts: R0(m + a, m + a + 0.18, c, c + 0.18), closed: true })))); }
    if (key === 'basin') lines.push({ pts: R0(0.1, along - 0.1, 0.1, out1 - 0.08), closed: true });
    if (key === 'shower') lines.push({ pts: [R0(0, along, 0, out1)[0], R0(0, along, 0, out1)[2]], closed: false });
    if (key === 'wc') lines.push({ pts: R0(0, along, 0, 0.18), closed: true });
    if (key === 'dining_table') for (const a of [0.18, along - 0.6]) for (const c of [[-0.42, -0.04], [out1 + 0.04, out1 + 0.42]]) lines.push({ pts: R0(a, a + 0.42, c[0], c[1]), closed: true, piece: true });
    const rounded = key === 'wc' ? null : R4(best.r);
    // the working space in front of a bed, wardrobe, run or fitting, cut off at the walls
    const zone = how === 'free' ? null : P.intersect([shp(R0(0, along, out1, out1 + (key === 'kitchen_run' ? 1 : 0.6)))], net)[0]?.outer || null;
    out.push({ kind: key, ring: rounded || R4(best.r), lines, zone, inside: P.regionArea(P.difference([shp(R4(best.r))], net)) < 0.02 });
  }
  return out.filter((o) => o.inside);
}

// ------------------------------------------------------------------ one floor
const kits = new WeakMap();
/**
 * Geometry of floor k of building x. Cached on the floor layout, so floors that share a layout are worked out once.
 * { F, walls: {external, party, core, partition}, doors, windows, homes: [{u, rooms, items}], cores, open }
 */
export function floorKit(x, k, project = null) {
  const L = floorLayout(x, k), use = floorUse(x.m, k), fh = storeyHeight(x.m, k), wwr = Math.max(0.05, Math.min(0.95, (Number(project?.units?.wwr) || 40) / 100));
  // windows of a detailed facade differ floor by floor; everything else follows the layout
  const own = facadeOf(x, project), key = `${use}|${fh}|${wwr}|${own ? k : ''}|${hasFacadeSystem(x.m) ? JSON.stringify(x.m.facade) : ''}`;
  let per = kits.get(L); if (!per) kits.set(L, per = new Map());
  if (per.has(key) && per.get(key).m === x.m) return per.get(key);
  const F = x.m.shapes, tExt = x.m.details ? Math.max(0.1, detailsOf(x.m).wall) : DRAWN.external;
  // a leftover strip between a core and the outside wall is not a corridor
  const wide = (L.corridor || []).length ? P.intersect(P.offset(P.offset(L.corridor, -0.45), 0.5), L.corridor) : [];
  const homes = [], doors = [], open = [], corridor = [...wide, ...(L.lobby || [])], access = [...corridor, ...(L.cores || [])];
  let windows = own ? own.windows.filter((w) => w.floor === k).map((w) => { const a = [Math.cos(w.angle), Math.sin(w.angle)], n = [a[1], -a[0]], c = onFacade([w.x, w.y], F), z = w.z - floorBase(x.m, k); return { a: add(c, a, -w.w / 2), b: add(c, a, w.w / 2), n, sill: z - w.h / 2, head: z + w.h / 2, ...(w.opens ? { opens: true } : {}), ...(w.back ? { back: w.back } : {}), ...(w.arch ? { arch: true } : {}) }; }) : [];
  const facadeDoors = own ? own.doors.filter((w) => w.floor === k).map((w) => { const a = [Math.cos(w.angle), Math.sin(w.angle)], n = [-a[1], a[0]], c = onFacade([w.x, w.y], F); const p = add(c, a, -w.w / 2), q = add(c, a, w.w / 2); return { ...swing(p, q, n), a: p, b: q, n, w: w.w, kind: 'facade' }; }) : [];
  for (const [i, d] of [...facadeDoors].entries()) if (own.doors.filter((w) => w.floor === k)[i]?.entry && d.w >= 1.8) { const c = mid(d.a, d.b), one = { n: d.n, w: d.w / 2, kind: 'facade' }; facadeDoors[facadeDoors.indexOf(d)] = { ...swing(d.a, c, d.n), a: d.a, b: c, ...one }; facadeDoors.push({ ...swing(d.b, c, d.n), a: c, b: d.b, ...one }); }
  // balconies of a facade system: those that stand out, and those cut back into the building, whose window is at the back
  const balconies = [], system = own && hasFacadeSystem(x.m), at4 = (b, w, t0, t1) => { const a = [Math.cos(b.angle), Math.sin(b.angle)], n = [a[1], -a[0]], c = b.recessed ? onFacade([b.x, b.y], F) : [b.x, b.y]; return { a: add(c, a, -w / 2), b: add(c, a, w / 2), n, t0, t1 }; };
  if (system) {
    for (const b of own.balconies.filter((v) => v.floor === k)) balconies.push(at4(b, b.w, -b.d / 2, b.d / 2));
    for (const r of own.rails.filter((v) => v.floor === k && v.recessed)) { const d = own.windows.find((w) => w.floor === k && w.facade === r.facade && w.back && Math.abs(w.x - r.x) + Math.abs(w.y - r.y) < 0.8)?.back; if (d) balconies.push({ ...at4(r, r.w, -d, 0), recessed: true }); }
    for (const b of balconies) b.ring = P.ccw(quad(b.a, b.b, b.n, b.t0, b.t1));
    windows = windows.map((w) => (w.back ? { ...w, a: add(w.a, w.n, -w.back), b: add(w.b, w.n, -w.back) } : w));
  }
  const niches = balconies.filter((b) => b.recessed).map((b) => shp(b.ring));
  // the residential lobby and the exit passages of the ground floor: doors in the outside wall, the lobby with two leaves
  if (!own) for (const way of [L.entrance, ...(L.exits || [])]) if (way?.door) {
    const c = onFacade(way.door.p, F), n = [-way.door.n[0], -way.door.n[1]], t = [-n[1], n[0]], w = way.door.w, p = add(c, t, -w / 2), q = add(c, t, w / 2), one = { n, kind: 'facade', way: way.label };
    if (w >= 1.8) facadeDoors.push({ ...swing(p, c, n), a: p, b: c, w: w / 2, ...one }, { ...swing(q, c, n), a: c, b: q, w: w / 2, ...one }); else facadeDoors.push({ ...swing(p, q, n), a: p, b: q, w, ...one });
  }
  doors.push(...facadeDoors);
  const planned = L.planUnits || L.units || [];      // tenants of an office, and every floor of a planned house
  for (const u of planned) {
    if (!u.shape?.length) { homes.push({ u, rooms: [], items: [] }); continue; }
    const res = homeRooms(u, L), rooms = res.rooms, mine = [], myOpen = [];
    const given = (res.doors || []).map(givenDoor).filter(Boolean);
    if (given.length || res.openings) { mine.push(...given); myOpen.push(...(res.openings || []).map((g) => ({ a: g.a, b: g.b }))); }
    else if (rooms.length) { const r = roomDoors(rooms, F); mine.push(...r.doors); myOpen.push(...r.open); }
    if (!mine.some((d) => d.kind === 'entrance')) {
      const hall = rooms.find((r) => r.kind === 'hall'), from = hall?.shape || u.shape;
      let walls = sharedWalls(from, corridor.length ? corridor : access, 0.45);
      if (!walls.length || walls[0].len < 0.9) walls = sharedWalls(from, access, 0.45);
      if ((!walls.length || walls[0].len < 0.8) && hall) walls = sharedWalls(u.shape, corridor.length ? corridor : access, 0.45);
      const q = u.doorPoint, onIt = q && walls.find((g) => g.len >= 0.95 && P.segDist(q, g.a, g.b) < 0.7), g = onIt || walls[0];
      if (g) { const t = onIt && !hall ? (q[0] - g.a[0]) * g.d[0] + (q[1] - g.a[1]) * g.d[1] : g.len / 2, d = doorAt(g, t, DRAWN.entranceDoor, u.shape, 'entrance'); if (d) mine.push(d); }
    }
    // the front and service doors of a planned house are already in the outside wall
    if (own && L.house) for (let i = mine.length - 1; i >= 0; i--) if (mine[i].kind === 'entrance' && facadeDoors.some((d) => len(mid(d.a, d.b), mid(mine[i].a, mine[i].b)) < 1.2)) mine.splice(i, 1);
    let glass = [];
    if (own) glass = windows;
    else {
      const f = FACADE[use] || FACADE.residential;
      // the planner's own windows (on the outside wall), at the sill and head of the 3D concept view
      const have = (res.windows || []).map((w) => { const q = [onFacade(w.a, F), onFacade(w.b, F)]; if (len(...q) < 0.3) return null; let n = unit(...q); n = [n[1], -n[0]]; if (P.inRegion(add(mid(...q), n, 0.5), F)) n = [-n[0], -n[1]]; return { a: q[0], b: q[1], n, sill: w.balcony ? 0.05 : w.high ? Math.min(1.7, fh - f.head - 0.6) : f.sill, head: fh - f.head }; }).filter(Boolean);
      glass = res.windows ? have : rooms.flatMap((r) => roomWindows(r, F, use, fh, wwr));
      windows.push(...glass);
    }
    const items = rooms.flatMap((r) => { if (r.items) return r.items; const rb = P.offset(r.shape, 0.2); return furnish(r, mine.filter((d) => P.inRegion(mid(d.a, d.b), rb)), glass.filter((w) => P.inRegion(mid(w.a, w.b), P.offset(r.shape, 0.5)))); });
    doors.push(...mine); open.push(...myOpen);
    homes.push({ u, rooms, items });
  }
  if (!own && !(L.units || []).length && !L.house && FACADE[use]) for (const [a, b] of edgesOf(F)) { const l = len(a, b); if (l > 1.4) windows.push(...windowsOn({ a: lerp(a, b, 0.35 / l), b: lerp(a, b, 1 - 0.35 / l), d: unit(a, b), len: l - 0.7 }, F, FACADE[use], fh, wwr)); }
  if (facadeDoors.some((d) => d.way)) windows = windows.filter((w) => !facadeDoors.some((d) => d.way && P.segDist(mid(d.a, d.b), w.a, w.b) < 0.4 + 0.5 * d.w || d.way && P.segDist(mid(w.a, w.b), d.a, d.b) < 0.4));
  const valid = (x.stairs || []).filter((s) => s.floor === k && s.valid);
  const C = L.house && L.planUnits ? { cores: L.planUnits.flatMap((u) => (u.stair ? givenCores({ cores: [], corePlans: [{ shape: u.stair.shape, parts: [u.stair] }] }, fh).cores.map((c) => ({ ...c, open: true, walls: [], stairs: c.stairs.map((s) => (u.stair.last ? { ...s, down: true, path: [...s.path].reverse() } : s)) })) : [])), given: true } : valid.length ? { cores: (L.cores || []).map((shape) => ({ shape, stairs: [], lifts: [], risers: [], doors: [], f: P.mrr(shape.outer) })), given: true } : givenCores(L, fh) || layoutCores(L, fh, corridor, doors.filter((d) => d.kind === 'entrance' && !corridor.some((s) => P.inShape(mid(d.a, d.b), s) || P.ringDist(mid(d.a, d.b), s.outer) < 0.45)));
  // --- walls, with every opening cut out of them
  const cut = (o, t) => shp(quad(o.a, o.b, o.n || [-unit(o.a, o.b)[1], unit(o.a, o.b)[0]], -t, t));
  const coreDoors = C.cores.flatMap((c) => c.doors), lobbies = C.cores.filter((c) => c.lobbyOpening).map((c) => c.lobbyOpening);
  const holes = P.unionAll([[...doors, ...coreDoors, ...lobbies, ...C.cores.flatMap((c) => c.cuts || [])].map((d) => cut(d, 0.36)), open.map((o) => { const d = unit(o.a, o.b); return cut({ a: add(o.a, d, 0.05), b: add(o.b, d, -0.05) }, 0.12); })].flat().map((s) => [s]));
  const glassCut = P.unionAll(windows.map((w) => [shp(quad(w.a, w.b, w.n, -tExt - 0.03, 0.05))]));
  const shell = niches.length ? P.unionAll([P.difference(band(F, tExt), P.unionAll(niches.map((s) => [s]))), P.difference(P.intersect(P.offset(niches, 0.2), F), P.unionAll(niches.map((s) => [s])))]) : band(F, tExt);
  const external = P.difference(shell, P.unionAll([glassCut, P.unionAll(facadeDoors.map((d) => [cut(d, tExt + 0.1)]))]));
  const cores = C.cores.filter((c) => !c.open).map((c) => c.shape), homeRegions = planned.map((u) => u.shape || []).filter((s) => s.length);
  const shafts = C.cores.flatMap((c) => c.walls ? c.walls.map((s) => band(s, 0.1)) : [...c.stairs, ...c.lifts, ...c.risers].map((s) => P.difference(P.offset([shp(s.ring)], 0.15), [shp(s.ring)])));
  const coreWalls = P.difference(P.intersect(P.unionAll([...cores.map((s) => band([s], DRAWN.core)), ...shafts]), cores.length ? P.unionAll(cores.map((s) => [s])) : []), P.unionAll([holes, ...C.cores.flatMap((c) => c.lifts.filter((l) => l.door).map((l) => [cut({ a: l.door[0], b: l.door[1] }, 0.3)]))]));
  const homesUnion = P.unionAll(homeRegions);
  const partyRaw = P.unionAll([...homeRegions.map((s) => band(s, DRAWN.party / 2)), homeRegions.length && corridor.length ? P.intersect(corridor, P.offset(homesUnion, DRAWN.party / 2)) : []]);
  const party = P.difference(P.difference(partyRaw, P.unionAll([band(F, tExt), ...cores.map((s) => [s])])), holes);
  const partRaw = P.unionAll(homes.flatMap((h) => h.rooms.map((r) => P.difference(r.shape, P.offset(r.shape, -DRAWN.partition / 2)))));
  const partition = P.difference(P.difference(partRaw, P.unionAll([band(F, tExt), partyRaw, ...cores.map((s) => [s])])), holes);
  if (niches.length) for (const h of homes) h.items = h.items.filter((i) => P.regionArea(P.intersect([shp(i.ring)], niches)) < 0.05);
  const inner = (R) => (niches.length ? P.difference(R, P.unionAll(niches.map((s) => [s]))) : R);
  const kit = { m: x.m, F, L, use, fh, tExt, balconies, walls: { external, party: inner(party), core: coreWalls, partition: inner(partition) }, doors, windows, open, homes, cores: C.cores, coreGiven: !!C.given, need: C.need, placed: C.placed };
  per.set(key, kit);
  return kit;
}
const facades = new WeakMap();
/** Windows and doors of a building whose facade is designed (a detailed building or a facade study). */
export function facadeOf(x, project = null) {
  if (!x.m.details && !hasFacadeSystem(x.m) && !(x.m.facadeStudy && Object.keys(x.m.facadeStudy).length)) return null;
  if (!facades.has(x)) facades.set(x, buildingParts(x.m, project));
  return facades.get(x);
}
function onFacade(p, F) {
  let best = p, bd = Infinity;
  for (const [a, b] of edgesOf(F)) { const d = P.segDist(p, a, b); if (d < bd) { bd = d; const l = len(a, b), u = unit(a, b), t = Math.max(0, Math.min(l, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1])); best = add(a, u, t); } }
  return bd < 1 ? best : p;
}

/** Lengths of the line through c (direction a) inside a region, as positions along a. */
export function cutSpans(R, c, a) {
  const v = [-a[1], a[0]], out = [];
  for (const s of R) {
    const ts = [];
    for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], dp = (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1], dq = (q[0] - c[0]) * v[0] + (q[1] - c[1]) * v[1];
      if ((dp > 0) === (dq > 0)) continue;
      const t = dp / (dp - dq);
      ts.push((p[0] + (q[0] - p[0]) * t) * a[0] + (p[1] + (q[1] - p[1]) * t) * a[1]);
    }
    ts.sort((x, y) => x - y);
    for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 0.005) out.push([ts[i], ts[i + 1]]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}
