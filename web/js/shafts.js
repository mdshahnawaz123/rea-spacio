// Stairs and lifts from floor to floor: which cores a lower floor adds to the ones that come down through it, the way in from
// the street, what every home can reach from its front door, and whether each stair and lift stands in one place on all floors.
// Widths and distances are concept assumptions unless a source is named.
import * as P from './poly.js';
import { CORE, sideCore, sideCoreWidth, stairDepth, stairsOf } from './core-plan.js';

/** Clear width of the residential lobby on the ground floor, and of the passage from a stair to the outside (m). */
const LOBBY_W = 3, EXIT_W = 1.8;
/** Narrowest way that counts as one (m). */
const PASS = 0.95;
const poly = (pts) => [{ outer: P.ccw(pts), holes: [] }];
const add = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const span = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Floor people walk on: corridors, and the lift lobbies and passages inside the cores. */
export const walkOf = (corridor, plans) => [...corridor, ...plans.flatMap((c) => c.parts.filter((q) => q.kind === 'lobby').map((q) => q.shape))];

/**
 * Core rectangles beside the corridor zone `zone`, each with a stair, until there are enough stairs, far enough apart and with no
 * long dead end. `have`: core plans already standing here. Returns the added plans, or null when the stairs needed do not fit.
 * `dead(centres, shapes)` measures the longest dead end.
 */
export function addSideCores(zone, F, { need, d, ftf, dead, limit, have = [], keep = [] }) {
  const lifts = have.length ? 0 : need.lifts + need.service, sl = stairDepth(ftf), fr = P.mrr(P.regionPts(F)), sepNeed = need.stairs > 1 ? Math.hypot(fr.w, fr.d) / 3 + 0.05 : 0;
  if (d < sl) return null;
  const mainLifts = Math.min(4, lifts), spots = (w) => {
    const out = [];
    for (const s of zone) for (const [ri, ring] of [P.ccw(s.outer), ...(s.holes || []).map(P.cw)].entries()) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], len = span(a, b); if (len < 1.5) continue;
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [u[1], -u[0]], m = Math.max(1, Math.ceil(len / (ri || len < 30 ? 2 : 3)));
      for (let k = 0; k <= m; k++) for (const dd of d > sl + 0.05 ? [d, sl] : [sl]) {
        const s0 = -w / 2 + (len * k) / m, at = ([x, y]) => add(add(a, u, s0 + x), n, y), rect = poly([at([0, 0.01]), at([w, 0.01]), at([w, dd]), at([0, dd])]);
        if (s0 < -1 && s0 + 1.5 < 0 && s0 + CORE.stairW / 2 < 0.4) continue;                 // the stair door must stand on the corridor
        if (s0 + (w > 4 ? CORE.stairW + CORE.lobby + (mainLifts > 2 ? CORE.liftD : 0) : CORE.stairW / 2 + 0.5) > len + 0.05) continue;
        if (P.regionArea(P.difference(rect, F)) > 0.02 || P.regionArea(P.intersect(rect, zone)) > 0.05 || keep.some((q) => P.regionDistance([q], rect) < 0.3)) continue;
        out.push({ at, w, dd, rect, c: at([CORE.stairW / 2, Math.min(dd, CORE.stairL) / 2]) }); break;
      }
    }
    return out;
  };
  const fixed = have.flatMap((c) => c.parts.filter((q) => q.kind === 'stair').map((q) => ({ c: q.rect.c, shape: q.shape })));
  const stairSpots = spots(sideCoreWidth(0)), mains = lifts ? spots(sideCoreWidth(mainLifts)) : [];
  const b = P.bbox(P.regionPts(F)), pts = [], step = Math.max(2, Math.max(b.w, b.h) / 16);
  for (let x = b.x0 + step / 2; x < b.x1; x += step) for (let y = b.y0 + step / 2; y < b.y1; y += step) if (P.inRegion([x, y], F)) pts.push([x, y]);
  const cost = (cs) => { let sep = 0, far = 0; for (const p of cs) for (const q of cs) sep = Math.max(sep, span(p, q)); for (const p of pts) far = Math.max(far, Math.min(...cs.map((q) => span(p, q)))); return 12 * Math.max(0, sepNeed - sep) + far; };
  // the same cost for a pair of places, given up as soon as it reaches `most`; the distances of a place are worked out once
  const away = new Map(), awayOf = (p) => { let v = away.get(p); if (!v) away.set(p, v = Float64Array.from(pts, (q) => span(q, p.c))); return v; };
  const pairCost = (p, q, most) => {
    const own = 12 * Math.max(0, sepNeed - Math.max(0, span(p.c, q.c))); if (own >= most) return Infinity;
    const a = awayOf(p), b = awayOf(q); let far = 0;
    for (let i = 0; i < a.length; i++) { const v = a[i] < b[i] ? a[i] : b[i]; if (v > far) { far = v; if (own + far >= most) return Infinity; } }
    return own + far;
  };
  const clash = (p, set) => set.some((q) => P.regionDistance(p.rect, q.rect) < 0.3);
  let set = [];
  if (!have.length) {
    let best = null;
    for (const p of lifts ? mains : stairSpots) {
      if (need.stairs < 2) { const v = cost([p.c]); if (!best || v < best.v) best = { v, set: [p] }; continue; }
      for (const q of stairSpots) { if (span(p.c, q.c) < 6) continue; const v = pairCost(p, q, best ? best.v : Infinity); if (v < (best ? best.v : Infinity) && !clash(q, [p])) best = { v, set: [p, q] }; }
    }
    if (!best) return null;
    set = best.set;
  }
  // more stairs while they stand too close together or a corridor end is too far from two of them
  for (let i = 0; i < 3; i++) {
    const cs = [...fixed.map((q) => q.c), ...set.map((q) => q.c)], plans = [...fixed.map((q) => q.shape), ...set.map((q) => q.rect[0])];
    const v = cost(cs), sepBad = need.stairs > 1 && !cs.some((p) => cs.some((q) => span(p, q) >= sepNeed));
    if (cs.length >= need.stairs && !sepBad && dead(cs, plans) <= limit + 0.4) break;
    let best = null;
    for (const p of stairSpots) { if (cs.some((q) => span(p.c, q) < 6)) continue; const k = cost([...cs, p.c]); if ((!best || k < best.k) && !clash(p, set)) best = { k, p }; }
    if (!best || (best.k > v - 0.5 && cs.length >= need.stairs)) break;
    set.push(best.p);
  }
  let left = lifts, no = fixed.length;
  return set.map((p) => { const main = p.w > sideCoreWidth(0) + 0.01, k = main ? mainLifts : 0; left -= k; return sideCore({ w: p.w, d: p.dd, lifts: Math.max(0, k - (k > 1 ? need.service : 0)), service: k > 1 ? need.service : 0, fire: main ? need.fire : 0, no: ++no }, p.at); });
}

/** First outside wall met from p in direction v: { p, dist } or null. */
function facadeAlong(p, v, F) {
  let best = null;
  for (const s of F) for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], e = [b[0] - a[0], b[1] - a[1]], den = v[0] * e[1] - v[1] * e[0]; if (Math.abs(den) < 1e-9) continue;
    const q = [a[0] - p[0], a[1] - p[1]], t = (q[0] * e[1] - q[1] * e[0]) / den, k = (q[0] * v[1] - q[1] * v[0]) / den;
    if (t > -0.01 && k >= 0 && k <= 1 && (!best || t < best.dist)) best = { dist: t, p: add(p, v, t), hole: r !== s.outer };
  }
  return best;
}
/**
 * Ways out of the cores across an open ground floor (shops, parking): a lobby from the lift core to the street and a passage
 * from every other stair to the outside. Returns { entrance, exits } with shapes and doors; their floor is not for sale.
 */
function groundWays(plans, cores, F, streets) {
  let entrance = null; const exits = [];
  const order = [...plans].filter((c) => c.stairs || c.lifts).sort((a, b) => b.lifts - a.lifts);
  for (const c of order) {
    const doors = c.parts.filter((q) => q.door && ['stair', 'lobby'].includes(q.kind) && P.ringDist(q.door.p, c.shape.outer) < 0.05), faces = [];
    for (const q of doors) { const f = faces.find((g) => dot(g.n, q.door.n) > 0.9); if (f) f.doors.push(q); else faces.push({ n: q.door.n, doors: [q] }); }
    faces.sort((f, g) => Math.max(-1, ...streets.map((v) => dot(v, g.n))) - Math.max(-1, ...streets.map((v) => dot(v, f.n))));
    for (const f of faces) {
      const main = !entrance && f.doors.some((q) => q.kind === 'lobby'), w = main ? LOBBY_W : EXIT_W, t = [-f.n[1], f.n[0]], o = f.doors[0].door.p, s = f.doors.map((q) => dot([q.door.p[0] - o[0], q.door.p[1] - o[1]], t)), half = f.doors.map((q) => q.door.w / 2 + 0.3);
      // in front of the core the passage is as wide as the corridor above, so the tower's columns stand beside it
      const s0 = Math.min(...s.map((v, i) => v - half[i])), s1 = Math.max(...s.map((v, i) => v + half[i])), at = (x, y) => add(add(o, t, x), f.n, y);
      const front = P.intersect(poly([at(s0, 0), at(s1, 0), at(s1, EXIT_W), at(s0, EXIT_W)]), F), tries = [];
      const lobby = f.doors.findIndex((q) => q.kind === 'lobby'), centres = [...new Set([lobby >= 0 ? s[lobby] : (s0 + s1) / 2, s0 + w / 2, s1 - w / 2])];
      for (const x of centres) tries.push({ v: f.n, p: at(x, 0), u: t });
      tries.push({ v: t, p: at(s1, w / 2), u: f.n }, { v: [-t[0], -t[1]], p: at(s0, w / 2), u: f.n });
      let best = null;
      for (const q of tries) {
        const hit = facadeAlong(q.p, q.v, F); if (!hit || hit.hole) continue;
        const strip = P.intersect(poly([add(q.p, q.u, -w / 2), add(q.p, q.u, w / 2), add(add(q.p, q.u, w / 2), q.v, hit.dist + 2), add(add(q.p, q.u, -w / 2), q.v, hit.dist + 2)]), F);
        if (P.regionArea(P.intersect(strip, cores)) > 0.1) continue;
        const cost = hit.dist - (main && streets.some((v) => dot(v, q.v) > 0.7) ? 14 : 0);
        if (!best || cost < best.cost - 1e-6) best = { cost, strip, door: { p: hit.p, n: q.v, w: main ? 2 : 1.2 } };
      }
      if (!best) continue;
      const shape = P.difference(P.union(front, best.strip), cores).filter((q) => P.shapeArea(q) > 0.3);
      const way = { shape, door: best.door, area: P.regionArea(shape), label: main ? 'Residential lobby' : 'Exit passage' };
      if (main) entrance = way; else exits.push(way);
    }
  }
  return { entrance, exits };
}
/** One floor of shops, offices or parking under a building with homes: the cores above come straight down through it. */
export function openFloor(m, kind, F, { above, rules, ground, streets, core }) {
  const gross = P.regionArea(F), plans = above.corePlans.map((c) => c), through = P.intersect(above.cores, F), loose = P.difference(through, plans.map((c) => c.shape)).filter((s) => P.shapeArea(s) > 0.5);
  // shops far from every stair get one of their own, against the outside wall
  const stairs = plans.flatMap((c) => c.parts.filter((q) => q.kind === 'stair').map((q) => q.rect.c)), b = P.bbox(P.regionPts(F)), pts = [];
  if (kind !== 'parking') for (let x = b.x0 + 1; x < b.x1; x += 4) for (let y = b.y0 + 1; y < b.y1; y += 4) if (P.inRegion([x, y], F)) pts.push([x, y]);
  const farthest = () => pts.reduce((t, p) => { const d = Math.min(...stairs.map((q) => span(p, q))); return d > t.d ? { d, p } : t; }, { d: 0, p: null });
  let far = stairs.length ? farthest() : { d: 0 };
  for (let i = 0; i < 4 && far.d > rules.max_travel; i++) {
    let best = null; const w = sideCoreWidth(0), d = stairDepth(m.ftf);
    for (const s of F) { const r = P.ccw(s.outer); for (let k = 0; k < r.length; k++) { const a = r[k], e = r[(k + 1) % r.length], len = span(a, e); if (len < w) continue; const u = [(e[0] - a[0]) / len, (e[1] - a[1]) / len], n = [-u[1], u[0]];
      for (let x = 0; x + w <= len; x += 2) { const at = ([p, q]) => add(add(a, u, x + p), n, d - q), c = at([1.5, d / 2]), v = span(c, far.p); if (best && v >= best.v) continue; const rect = poly([at([0, 0]), at([w, 0]), at([w, d]), at([0, d])]); if (P.regionArea(P.difference(rect, F)) < 0.05 && P.regionDistance(rect, plans.map((q) => q.shape)) > 1.5) best = { v, at, c }; } } }
    if (!best) break;
    plans.push(sideCore({ w, d, no: stairs.length + 1 }, best.at)); stairs.push(best.c); far = farthest();
  }
  const cores = [...plans.map((c) => c.shape), ...loose], ways = ground ? groundWays(above.corePlans, cores, F, streets) : { entrance: null, exits: [] };
  const corridor = P.unionAll([ways.entrance?.shape || [], ...ways.exits.map((q) => q.shape)]), usable = Math.max(0, gross - P.regionArea(cores) - P.regionArea(corridor)), parking = kind === 'parking', nia = parking ? usable * 0.85 : usable;
  return { kind, gross, units: [], cores, corridor, corePlans: plans, stairs: stairsOf(plans), walk: walkOf(corridor, plans), nia, eff: nia / gross, mix: {}, maxTravel: far.d, core, depth: 0, setOut: 'open',
    ...(parking ? { bays: Math.floor(nia / 30) } : {}), ...(ground ? ways : {}) };
}
/** The ground floor of a building of homes: the home that suits best gives its place to the residential lobby. */
export function homeLobby(L, streets, unfit = null) {
  if (L.units.length < 3 || !L.corePlans?.length) return L;
  const lifts = L.corePlans.filter((c) => c.lifts), main = P.centroid((lifts[0] || L.corePlans[0]).shape.outer);
  const list = [];
  for (const u of L.units) {
    if (!u.facade || u.noCorridorDoor || u.area < 20) continue;
    const c = P.regionCentroid(u.shape), cost = u.area + 1.5 * span(c, main) - (streets.some((v) => dot(v, u.facade.n) > 0.7) ? 45 : 0);
    list.push({ u, cost });
  }
  if (!list.length) return L;
  list.sort((a, b) => a.cost - b.cost);
  // the homes that stay must keep their room plans beside the lobby
  let first = null; const before = unfit ? unfit(L) : 0;
  for (const { u } of list.slice(0, unfit ? 4 : 1)) { const q = lobbyIn(L, u); first ||= q; if (!unfit || unfit(q) <= before) return q; }
  return first;
}
function lobbyIn(L, u) {
  const units = L.units.filter((q) => q !== u).map((q, i) => ({ ...q, id: i + 1 })), entrance = { shape: u.shape, area: u.area, label: 'Residential lobby', door: { p: u.facade.p, n: u.facade.n, w: 2 } };
  const nia = units.reduce((t, q) => t + q.area, 0), mix = {}; for (const q of units) mix[q.type] = (mix[q.type] || 0) + 1;
  const corridor = P.unionAll([L.corridor, P.offset(u.shape, 0.005)]);
  return { ...L, units, mix, nia, eff: nia / L.gross, corridor: P.difference(corridor, [...L.cores, ...units.flatMap((q) => q.shape)]), walk: [...(L.walk || L.corridor), ...u.shape], entrance, exits: [] };
}

/**
 * What each home reaches from its front door over the connected corridors: stairs (at their doors) and a lift.
 * Returns { homes, oneStair, noLift } (counts), or null for a floor whose stairs are not set out.
 */
export function homesReach(L, stairsNeeded, liftNeeded) {
  if (!L.units?.length || !L.corePlans?.length) return null;
  // pieces of floor joined by at least a metre of width; a narrower neck is not a way out
  const net = P.offset(P.offset(P.unionAll([P.offset(L.walk || L.corridor, 0.03)]), -PASS / 2 - 0.03), PASS / 2);      // rooms that share a wall line are one floor, also on a turned plan
  const got = net.map(() => ({ stairs: 0, lifts: 0 }));
  for (const c of L.corePlans) for (const q of c.parts) if ((q.kind === 'stair' || q.kind === 'lift') && q.door) {
    const p = add(q.door.p, q.door.n, 0.4);
    net.forEach((s, k) => { if (P.inShape(p, s) || P.ringDist(p, s.outer) < 0.25) got[k][q.kind === 'stair' ? 'stairs' : 'lifts']++; });
  }
  let oneStair = 0, noLift = 0;
  for (const u of L.units) {
    const best = got.filter((_, k) => P.regionDistance(u.shape, [net[k]]) < 0.3);
    u.reachStairs = Math.max(0, ...best.map((q) => q.stairs)); u.reachLift = best.some((q) => q.lifts > 0);
    if (u.reachStairs < stairsNeeded) oneStair++; if (liftNeeded && !u.reachLift) noLift++;
  }
  return { homes: L.units.length, oneStair, noLift, stairsNeeded };
}

/**
 * Follows every stair and lift down from the top: on each floor below, in the building it stands on and in the basement, the
 * same part must stand in the same place. `below(m)` gives the building under m. Returns { buildings, broken: [text] }.
 */
export function shaftReport(per, below, basement) {
  const broken = []; let buildings = 0;
  const partsOf = (L) => (L.corePlans || []).flatMap((c) => c.parts.filter((q) => q.kind === 'stair' || q.kind === 'lift'));
  const same = (q, list) => { const A = P.shapeArea(q.shape); return list.some((o) => o.shape === q.shape || (o.kind === q.kind && P.regionArea(P.intersect([o.shape], [q.shape])) > 0.97 * A)); };
  const checked = new Map(), pair = (U, V) => {
    let m = checked.get(U); if (!m) checked.set(U, m = new Map());
    if (!m.has(V)) { const a = partsOf(U), b = partsOf(V); m.set(V, a.length ? a.filter((q) => !same(q, b)).length : 0.02 * P.regionArea(U.cores) + 0.5 < P.regionArea(P.difference(U.cores, V.cores)) ? 1 : 0); }
    return m.get(V);
  };
  for (const x of per) {
    if (x.m.wholeHome || !x.floorData.some((f) => f.layout.cores?.length)) continue;
    buildings++;
    const name = x.m.name || 'Building', say = (n, where) => { if (n) broken.push(`${name}: ${n} not carried down to ${where}`); };
    for (let k = x.floorData.length - 1; k > 0; k--) if (x.floorData[k].layout !== x.floorData[k - 1].layout) say(pair(x.floorData[k].layout, x.floorData[k - 1].layout), `its level ${k - 1}`);
    const under = below(x.m), y = under && per.find((q) => q.m === under), first = x.floorData[0].layout;
    if (y) say(pair(first, y.floorData.at(-1).layout), y.m.name || 'the building below');
    else if (x.m.base < 0.1 && basement?.levels > 0) {
      const parts = partsOf(first).map((q) => [q.shape]);
      say(parts.filter((s) => P.regionArea(P.difference(s, basement.cores)) > 0.05 * P.regionArea(s)).length, 'the basement');
      say(parts.filter((s) => P.regionArea(P.intersect(s, basement.ramp || [])) > 0.3).length, 'the basement, where the ramp is in the way');
    }
  }
  return { buildings, broken: [...new Set(broken)] };
}
