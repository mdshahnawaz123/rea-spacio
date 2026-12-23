// Hand edits of a floor plan: move the wall between two homes, merge two homes, split one, change a type, lock homes.
//
// A building keeps its edits in m.planEdits = { sets: [{ f, n, p, h }] }:
//   f  the floors that share these homes        n  how many floors the building had then
//   p  three corners of the outline, so the homes follow a building that is moved, turned or mirrored
//   h  only the homes set by hand: { i id, t type, r [x, y, x, y, …], e 1 = changed, l 1 = locked, s 1 = type chosen by hand }
// The automatic plan is always worked out first. The homes set by hand are then laid over it, every other home stays the
// very same object the automatic plan made, and floor left between them is given to a neighbour. When the plan has changed
// so much that a home set by hand no longer stands on home floor with its door and window, the floor stays automatic and
// the reason is reported; the edit is kept aside until it fits again or is removed.
// The rooms of a home are never stored: the room planner (apartment-rooms.js) plans them from the home's shape and type.
import * as P from './poly.js';
import { sharedWalls } from './plan-geometry.js';
import { roomsForUnit, wallAngle } from './apartment-rooms.js';
import { checkRoom } from './furniture.js';
import { bedroomsSold } from './home-rooms.js';
import { unitBounds } from './unit-program.js';
import { innerRegion, floorUse } from './parametric.js';
import { measureEdited } from './layout.js';
import { tr } from './i18n.js';
import { plainFloor } from './floor-copies.js';

/** Limits of a home changed by hand (m). Window side: one room, at least 3 m wide (Dubai Building Code 2021, Table B.3). */
export const LIMITS = Object.freeze({ door: 1, window: 3, step: 0.1, snap: 0.25, wall: 1.2 });
const LOOSE = { door: 0.8, window: 1.2 };              // an edit already made is only given up when a home really lost its door or window

// ---------------------------------------------------------------- words
const WORDS = {
  locked: 'Home {n} is locked. Unlock it first.',
  small: 'Home {n} would be {a} m². The smallest home in your mix is at least {min} m².',
  door: 'Home {n} would have no front door on the corridor.',
  window: 'Home {n} would have less than {min} m of outside wall for windows.',
  pieces: 'Home {n} would be cut into separate pieces.',
  rooms: 'No room layout fits home {n} in this shape.',
  far: 'These two homes do not share a wall.',
  split: 'Home {n} cannot be split: no cut gives both parts a front door, {min} m of outside wall and room for a home.',
  split_small: 'Home {n} is {a} m²: too small for two homes of at least {min} m² each.',
  type_small: '{t}: at least {min} m² in your mix. Home {n} has {a} m². Make it larger first.',
  type_beds: 'Only {b} of {want} bedrooms fit in home {n} with a window and their own door. Make it wider first.',
  type_rooms: 'As {t}, home {n} would have a room below the minimum size.',
  type_none: 'This type is not in the project’s mix.',
  core: 'a stair, lift or corridor now stands where home {n} was',
  outline: 'home {n} no longer lies inside the floor',
  lost_door: 'home {n} has no front door on the corridor any more',
  lost_window: 'home {n} has no outside wall any more',
  gap: 'the floor left around the edited homes is too small for a home',
  fixed: 'This building uses a fixed set of homes per floor.',
  house: 'A villa or townhouse is one home. There are no walls between homes to move.',
  use: 'Only floors with homes can be edited.',
  nothing: 'Nothing to change.',
};
/** A reason in plain words. r: { code, n, a, min, … } */
export const reasonText = (r) => tr(`planedit.r_${r.code}`, WORDS[r.code], Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'code').map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v])));

// ---------------------------------------------------------------- geometry
const raws = new WeakMap(), bases = new WeakMap(), made = new WeakMap();
/** Layouts whose homes are drawn inside wall thickness t: remembers the homes as planned, wall to wall. */
export const noteRaw = (L, units, t) => raws.set(L, { units, t });
const rawOf = (L) => { const F = plainFloor(L); return raws.get(F) || { units: F.units, t: 0 }; };
const longest = (R, to) => (to?.length ? sharedWalls(R, to, 0.3)[0]?.len || 0 : 0);
const around = (R) => R.flatMap((s) => [s.outer, ...(s.holes || [])]).reduce((t, r) => t + r.reduce((u, p, i) => u + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0), 0);
const whole = (R) => R.length === 1 && !R[0].holes?.length;
const heal = (R) => P.offset(P.offset(R, 0.01), -0.01);
const flat = (R) => R[0].outer.flatMap((p) => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]);
const ringOf = (r) => { const out = []; for (let i = 0; i + 1 < r.length; i += 2) out.push([r[i], r[i + 1]]); return out; };

/** What the homes of a floor stand against. */
function placeOf(L, m, project) {
  const { units, t } = rawOf(L), corridor = [...(L.corridor || []), ...(L.lobby || [])], F = m.details ? innerRegion(m) : m.shapes;
  const mix = project.units?.mix || {}, types = Object.entries(mix).filter(([k, v]) => v.area > 0 && bedroomsSold(k) !== null).map(([k, v]) => ({ k, share: v.share, ...unitBounds(v) }));
  const asked = types.filter((v) => v.share > 0), least = Math.min(...(asked.length ? asked : types).map((v) => v.minArea));
  const inside = (R) => (t ? P.offset(R, -t / 2) : R);
  return { L, F, t, units, corridor, cores: L.cores || [], access: corridor.length && !L.access?.automatic ? corridor : [...corridor, ...(L.cores || [])], types, asked, least: Number.isFinite(least) ? least : 20, inside, area: (R) => P.regionArea(inside(R)) };
}
/** Why a home cannot stand like this (null: it can). `was`: the home before; a home short of a limit may stay so. */
function limits(C, n, shape, was = null, lim = LIMITS) {
  if (!shape.length || !whole(shape)) return { code: 'pieces', n };
  const a = C.area(shape), min = Math.min(C.least, was ? C.area(was) : Infinity);
  if (a < min - 0.05) return { code: 'small', n, a, min: C.least };
  if (longest(shape, C.access) < Math.min(lim.door, was ? longest(was, C.access) : Infinity) - 0.02) return { code: 'door', n };
  if (longest(shape, C.F) < Math.min(lim.window, was ? longest(was, C.F) : Infinity) - 0.02) return { code: 'window', n, min: LIMITS.window };
  return null;
}
/** What the room planner makes of a home of this type: bedrooms drawn, and whether every room has its least size. */
function planned(C, shape, type, others) {
  const own = C.inside(shape), area = P.regionArea(own), sold = bedroomsSold(type) ?? 1;
  try {
    const plan = roomsForUnit({ type, shape: own, area }, { corridor: C.corridor, cores: C.cores }, others.flatMap(C.inside));
    const drawn = plan.rooms.filter((r) => r.kind === 'bedroom').length;
    return { sold, drawn, any: plan.rooms.length > 0, ok: plan.rooms.length > 0 && drawn >= sold && !plan.rooms.some((r) => checkRoom(r, { unitArea: area }).status === 'fail') };
  } catch { return { sold, drawn: 0, any: false, ok: false }; }
}
/** The type of a home of this shape: the nearest in size whose rooms fit, else the nearest that has all its bedrooms. */
function typeFor(C, shape, others, keep = null) {
  const a = C.area(shape), out = (v) => (a < v.minArea ? v.minArea - a : a > v.maxArea ? a - v.maxArea : 0);
  const list = [...(C.asked.length ? C.asked : C.types)].sort((p, q) => out(p) - out(q) || Math.abs(p.area - a) - Math.abs(q.area - a));
  if (keep) { const k = C.types.find((v) => v.k === keep); if (k) list.unshift(k); }
  let some = null;
  for (const v of list) {
    if (a < v.minArea * 0.9 && v.k !== list[0].k) continue;
    const r = planned(C, shape, v.k, others);
    if (r.ok) return { type: v.k, ok: true };
    if (!some && r.any && r.drawn >= r.sold) some = { type: v.k, ok: false };
  }
  return some;
}

// ---------------------------------------------------------------- laying the edits over the automatic plan
/** The edits that hold on floor k. Floors added on top of a building take over what its top floors shared. */
function setFor(m, k) {
  const S = m.planEdits?.sets; if (!Array.isArray(S)) return null;
  const own = S.find((s) => s.f?.includes(k)); if (own) return { set: own, given: false };
  const top = S.find((s) => k >= s.n && s.f?.length > 1 && s.f.includes(s.n - 1));
  return top ? { set: top, given: true } : null;
}
export const hasEdits = (m, k) => !!setFor(m, k);

const threeOf = (ring) => { const n = ring.length; return [0, Math.floor(n / 3), Math.floor((2 * n) / 3)].map((i) => ring[i]); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Ways the outline may have moved since the edit: as it was, then moved, turned or mirrored so that p falls on its corners. */
function movesOf(p, ring) {
  const out = [], n = ring.length, step = [Math.floor(n / 3), Math.floor((2 * n) / 3)], near = (a, b) => dist(a, b) < 0.02;
  if (!Array.isArray(p) || p.length !== 3) return [(q) => q];
  if (threeOf(ring).every((q, i) => near(q, p[i])) || !(n >= 3)) return [(q) => q];
  const want = [dist(p[0], p[1]), dist(p[0], p[2]), dist(p[1], p[2])], ux = [(p[1][0] - p[0][0]) / want[0], (p[1][1] - p[0][1]) / want[0]];
  for (const way of [1, -1]) for (let i = 0; i < n && out.length < 8; i++) {
    const at = (s) => ring[(((i + way * s) % n) + n) % n], q = [ring[i], at(step[0]), at(step[1])];
    if (Math.abs(dist(q[0], q[1]) - want[0]) > 0.02 || Math.abs(dist(q[0], q[2]) - want[1]) > 0.02 || Math.abs(dist(q[1], q[2]) - want[2]) > 0.02) continue;
    const vx = [(q[1][0] - q[0][0]) / want[0], (q[1][1] - q[0][1]) / want[0]], side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), flip = side(...p) * side(...q) < 0 ? -1 : 1;
    out.push(([x, y]) => { const dx = x - p[0][0], dy = y - p[0][1], s = dx * ux[0] + dy * ux[1], t = (-dx * ux[1] + dy * ux[0]) * flip; return [q[0][0] + vx[0] * s - vx[1] * t, q[0][1] + vx[1] * s + vx[0] * t]; });
  }
  out.push((q) => q);                                                                  // the outline was changed: the homes stay where they stood
  return out;
}
/** Homes set by hand laid over the plan. Returns { units, left } or { issue }; left: floor that had to be shared out again (m²). */
function lay(C, homes) {
  const all = P.unionAll(C.units.map((u) => u.shape)), K = P.unionAll(homes.map((h) => h.shape));
  for (const h of homes) {
    const twin = C.units.some((u) => Math.abs(u.area - P.regionArea(h.shape)) < 0.2 && P.regionArea(P.difference(h.shape, u.shape)) < 0.1);
    const over = P.difference(h.shape, all);
    if (P.regionArea(P.offset(over, -0.02)) > 0.05) return { issue: { code: P.regionArea(P.intersect(over, [...C.cores, ...C.corridor])) > 0.05 ? 'core' : 'outline', n: h.i } };
    if (twin) continue;
    // a home that was already short of a door or window in the automatic plan may stay so
    const from = C.units.map((u) => ({ u, a: P.regionArea(P.intersect(u.shape, h.shape)) })).sort((a, b) => b.a - a.a)[0]?.u;
    if (longest(h.shape, C.access) < Math.min(LOOSE.door, from ? longest(from.shape, C.access) - 0.02 : LOOSE.door)) return { issue: { code: 'lost_door', n: h.i } };
    if (longest(h.shape, C.F) < LOOSE.window) return { issue: { code: 'lost_window', n: h.i } };
  }
  const units = homes.map((h) => ({ id: h.i, type: h.t, planned: h.t, shape: h.shape, hand: 1, ...(h.e ? { edited: true } : {}), ...(h.l ? { locked: true } : {}), ...(h.s ? { typeSet: true } : {}) }));
  const same = [], parts = [], used = new Set(homes.map((h) => h.i)); let left = 0;
  for (const u of C.units) {
    if (P.regionArea(P.intersect(u.shape, K)) < 0.2) { same.push(u); continue; }
    for (const s of heal(P.difference(u.shape, K))) if (P.shapeArea(s) > 0.3 && P.regionArea(P.offset([s], -0.05)) > 0.05) { parts.push({ id: u.id, shape: [s] }); left += P.shapeArea(s); }
  }
  let next = Math.max(0, ...C.units.map((u) => u.id), ...homes.map((h) => h.i));
  const name = (id) => { const v = used.has(id) ? ++next : id; used.add(v); return v; };
  const fixed = same.map((u) => { if (!used.has(u.id)) { used.add(u.id); return u; } return { ...u, id: name(u.id), was: u.id }; });
  const fresh = [];
  parts.sort((a, b) => P.regionArea(b.shape) - P.regionArea(a.shape));
  for (const q of parts) {
    const others = [...units, ...fixed, ...fresh].map((u) => u.shape);
    if (C.area(q.shape) >= C.least && !limits(C, q.id, q.shape)) { const t = typeFor(C, q.shape, others); if (t) { fresh.push({ id: name(q.id), type: t.type, planned: t.type, shape: q.shape, hand: 1 }); continue; } }
    // too small for a home of its own: it joins the neighbour it has the longest wall with
    const near = [...fixed, ...fresh, ...units.filter((u) => !u.locked)].map((u) => ({ u, len: longest(q.shape, u.shape) })).filter((v) => v.len > 0.3).sort((a, b) => b.len - a.len);
    let done = false;
    for (const { u } of near) {
      const shape = heal(P.union(u.shape, q.shape)); if (!whole(shape)) continue;
      const t = u.typeSet ? { type: u.type } : typeFor(C, shape, others.filter((o) => o !== u.shape)) || { type: u.type }, grown = { ...u, shape, type: t.type, planned: t.type, hand: 1 };
      for (const list of [fixed, fresh, units]) { const i = list.indexOf(u); if (i >= 0) { list.splice(i, 1); (list === fixed ? fresh : list).push(grown); } }
      done = true; break;
    }
    if (!done) return { issue: { code: 'gap' } };
  }
  return { units: [...units, ...fixed, ...fresh].sort((a, b) => a.id - b.id), left };
}
/** The floor with its edits: { layout, issue }. `layout` is L itself where the floor has none or they do not fit. */
export function applyPlanEdits(L, m, k, project) {
  const got = m.planEdits && setFor(m, k);
  if (!got || L.kind !== 'residential' || !L.units.length || L.house || L.engine === 'schematic') return { layout: L };
  const ring = m.shapes?.[0]?.outer || [], key = JSON.stringify([got.set.h, got.set.p, ring, m.shapes.length, m.floors, !!m.details, project.units?.mix, L.units.length]);
  let per = made.get(L); if (!per) made.set(L, per = new Map());
  if (!per.has(key)) { if (per.size > 40) per.clear(); per.set(key, build(L, m, project, got.set, ring)); }
  const r = per.get(key);
  return r.issue && got.given ? { layout: L } : r;
}
function build(L, m, project, set, ring) {
  const C = placeOf(L, m, project); let best = null, issue = null;
  for (const f of movesOf(set.p, ring)) {
    const homes = set.h.map((h) => ({ ...h, shape: [{ outer: P.ccw(ringOf(h.r).map(f)), holes: [] }] })), r = lay(C, homes);
    if (r.issue) { issue ||= r.issue; continue; }
    if (!best || r.left < best.left - 0.5) best = r;
    if (best.left < 0.5) break;
  }
  if (!best) return { layout: L, issue };
  // doors and walks are measured wall to wall, as in the automatic plan; the homes are then drawn inside their walls
  const out = measureEdited({ ...L, units: best.units.map((u) => ({ ...u, area: P.regionArea(u.shape), ...(u.hand ? { facade: null } : {}) })) }, L, m, project), auto = new Map(L.units.map((u) => [u.id, u]));
  out.units = out.units.map((u, i) => { const was = best.units[i]; if (!was.hand) return { ...(auto.get(was.was ?? was.id) || u), id: u.id }; const shape = C.inside(u.shape); return { ...u, shape, area: P.regionArea(shape) }; });
  out.nia = out.units.reduce((t, u) => t + u.area, 0); out.eff = L.nia ? L.eff * out.nia / L.nia : out.eff;
  raws.set(out, { t: C.t, units: best.units.map((u) => ({ ...u, area: P.regionArea(u.shape) })) });
  bases.set(out, L);
  return { layout: out };
}
/** True for a floor that shows homes set by hand. */
export const isEdited = (L) => bases.has(plainFloor(L));

// ---------------------------------------------------------------- the edits
/** Why the homes of floor k cannot be edited; null when they can. */
export function whyNot(x, k) {
  const L = x?.floorData?.[k]?.layout;
  if (!L || floorUse(x.m, k) !== 'residential') return { code: 'use' };
  if (x.m.wholeHome || L.house) return { code: 'house' };
  if (L.engine === 'schematic') return { code: 'fixed' };
  return L.units.length ? null : { code: 'use' };
}
const sigs = new WeakMap();
const sigOf = (L) => { if (!sigs.has(L)) sigs.set(L, JSON.stringify([L.units.map((u) => [u.id, u.type, !!u.locked, flat(u.shape).map((v) => Math.round(v * 100))]), (L.cores || []).map((s) => Math.round(P.shapeArea(s) * 10))])); return sigs.get(L); };
/** Floors whose homes are the same as those of floor k (k among them). */
export const sameFloors = (x, k) => x.floorData.filter((f) => f.k === k || (f.use === 'residential' && f.layout.units.length && sigOf(f.layout) === sigOf(x.floorData[k].layout))).map((f) => f.k);
/** The homes of a floor, wall to wall, with the area the figures use. */
export function homesOf(x, k) {
  const L = x.floorData[k].layout, area = new Map(L.units.map((u) => [u.id, u.area]));
  return rawOf(L).units.map((u) => ({ id: u.id, type: u.type, shape: u.shape, area: area.get(u.id) ?? u.area, edited: !!u.edited, locked: !!u.locked, typeSet: !!u.typeSet }));
}
/** Straight pieces of wall between two homes that can be dragged: { a, b, p, q, n, len }; n points from home a into home b. */
export function wallsOf(x, k) {
  const H = homesOf(x, k), box = H.map((h) => P.bbox(P.regionPts(h.shape))), out = [];
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
    if (box[i].x0 > box[j].x1 + 0.1 || box[j].x0 > box[i].x1 + 0.1 || box[i].y0 > box[j].y1 + 0.1 || box[j].y0 > box[i].y1 + 0.1) continue;
    for (const s of sharedWalls(H[i].shape, H[j].shape, 0.05)) if (s.len >= LIMITS.wall) out.push({ a: H[i].id, b: H[j].id, p: s.a, q: s.b, n: [s.d[1], -s.d[0]], len: s.len, fixed: H[i].locked || H[j].locked });
  }
  return out;
}
/** The two homes with the wall moved `by` metres along n; null when one of them would fall apart. */
function moved(A, B, w, by) {
  if (Math.abs(by) < 1e-6) return { a: A, b: B };
  const W = heal(P.union(A, B)), from = by > 0 ? B : A, d = [-w.n[1], w.n[0]], at = (p, s, t) => [p[0] + d[0] * s + w.n[0] * t, p[1] + d[1] * s + w.n[1] * t], sg = (w.q[0] - w.p[0]) * d[0] + (w.q[1] - w.p[1]) * d[1] > 0 ? 1 : -1;
  const quad = (more) => [{ outer: P.ccw([at(w.p, -sg * more, 0), at(w.q, sg * more, 0), at(w.q, sg * more, by), at(w.p, -sg * more, by)]), holes: [] }], c = at([(w.p[0] + w.q[0]) / 2, (w.p[1] + w.q[1]) / 2], 0, by / 2);
  let best = null;
  for (const more of [0.02, 60]) {
    const part = P.intersect(from, quad(more)), strip = part.length > 1 ? part.filter((s) => P.inShape(c, s)) : part; if (!strip.length) continue;
    const to = P.clean(P.intersect(heal(P.union(by > 0 ? A : B, strip)), W), 0.004), rest = P.clean(P.offset(P.offset(P.difference(W, to), -0.02), 0.02), 0.004);
    if (!whole(to) || !whole(rest)) continue;
    const cost = around(to) + around(rest);
    if (!best || cost < best.cost - 0.05) best = { a: by > 0 ? to : rest, b: by > 0 ? rest : to, cost };
  }
  return best;
}
/** How far a wall can go, with the places it snaps to. at(by) gives both homes: { by, a: {shape, area, type}, b: … }. */
export function wallRange(x, k, w, project) {
  const C = placeOf(x.floorData[k].layout, x.m, project), A = C.units.find((u) => u.id === w.a), B = C.units.find((u) => u.id === w.b);
  if (!A || !B) return null;
  if (A.locked || B.locked) return { min: 0, max: 0, why: { min: { code: 'locked', n: A.locked ? A.id : B.id }, max: { code: 'locked', n: A.locked ? A.id : B.id } }, snaps: [], at: () => null };
  const bySize = (a, u) => (u.typeSet ? u.type : [...(C.asked.length ? C.asked : C.types)].sort((p, q) => Math.abs(p.area - a) - Math.abs(q.area - a))[0]?.k || u.type);
  const at = (by) => { const r = moved(A.shape, B.shape, w, by); if (!r) return null; const a = C.area(r.a), b = C.area(r.b); return { by, a: { id: A.id, shape: r.a, area: a, type: bySize(a, A) }, b: { id: B.id, shape: r.b, area: b, type: bySize(b, B) } }; };
  const why = {}, table = [], first = at(0); table.push([0, first.a.area, first.b.area]);
  const go = (sg) => { let last = 0; for (let i = 1; i <= 200; i++) { const by = Math.round(sg * i * LIMITS.step * 100) / 100, r = at(by), no = !r ? { code: 'pieces', n: sg > 0 ? B.id : A.id } : limits(C, A.id, r.a.shape, A.shape) || limits(C, B.id, r.b.shape, B.shape); if (no) { why[sg > 0 ? 'max' : 'min'] = no; break; } if (Math.abs(r.a.area - table.at(-1)[1]) < 1e-3) break; last = by; table.push([by, r.a.area, r.b.area]); } return last; };
  const max = go(1); table.push(table[0]); const min = go(-1), snaps = [];
  // in line with another wall between homes
  for (const o of wallsOf(x, k)) if ((o.a !== w.a || o.b !== w.b) && Math.abs(o.n[0] * w.n[1] - o.n[1] * w.n[0]) < 0.01) { const t = (o.p[0] - w.p[0]) * w.n[0] + (o.p[1] - w.p[1]) * w.n[1]; if (Math.abs(t) > 0.02 && t >= min && t <= max && !snaps.some((s) => Math.abs(s.by - t) < 0.02)) snaps.push({ by: t, kind: 'wall' }); }
  // one of the homes gets the size asked for its type
  table.sort((p, q) => p[0] - q[0]);
  for (const v of C.asked) for (const [c, id] of [[1, w.a], [2, w.b]]) for (let i = 0; i + 1 < table.length; i++) { const p = table[i][c], q = table[i + 1][c]; if ((p - v.area) * (q - v.area) < 0) snaps.push({ by: table[i][0] + (table[i + 1][0] - table[i][0]) * (v.area - p) / (q - p), kind: 'size', type: v.k, id }); }
  return { min, max, why, snaps, at };
}
/** A wanted offset put on the nearest snap, else on whole decimetres; kept inside the range. */
export function snapWall(range, by, free = false) {
  const hit = free ? null : range.snaps.map((s) => ({ s, d: Math.abs(s.by - by) - (s.kind === 'wall' ? 0.05 : 0) })).filter((v) => v.d < LIMITS.snap / (v.s.kind === 'wall' ? 1 : 2)).sort((a, b) => a.d - b.d)[0]?.s;
  const t = hit ? hit.by : Math.round(by / LIMITS.step) * LIMITS.step, v = Math.max(range.min, Math.min(range.max, t));
  return { by: v, snap: hit && v === hit.by ? hit : null, stop: v !== t ? (t > range.max ? range.why.max : range.why.min) : null };
}
/**
 * Works out one edit of floor k. Nothing is changed: { ok, planEdits, floors, homes } to store, or { ok: false, reason }.
 * action: { do: 'wall', wall, by } · { do: 'merge', a, b } · { do: 'split', a } · { do: 'type', a, type } · { do: 'lock', a, on }
 *         { do: 'again' } plan the unlocked homes again · { do: 'reset' } back to the automatic plan
 */
export function editPlan(x, k, project, action, { all = false } = {}) {
  const no = (reason) => ({ ok: false, reason }), bar = whyNot(x, k); if (bar && action.do !== 'reset') return no(bar);
  const m = x.m, L = x.floorData[k].layout, floors = all ? sameFloors(x, k) : [k], C = placeOf(L, m, project), home = (id) => C.units.find((u) => u.id === id);
  let homes = C.units.filter((u) => u.hand), gone = [], put = [];
  const rest = (...ids) => C.units.filter((u) => !ids.includes(u.id)).map((u) => u.shape), hand = (id, shape, t, more = {}) => ({ id, shape, type: t, edited: true, hand: 1, ...more });
  const locked = (...ids) => { const u = ids.map(home).find((v) => v?.locked); return u ? { code: 'locked', n: u.id } : null; };
  // each changed home in its new surroundings: a type whose rooms fit
  const settle = (list) => { for (const h of list) { const others = [...rest(...list.map((v) => v.id), ...gone), ...list.filter((v) => v !== h).map((v) => v.shape)], t = typeFor(C, h.shape, others, h.typeSet ? h.type : null); if (!t) return { code: 'rooms', n: h.id }; if (t.type !== h.type) delete h.typeSet; h.type = t.type; } return null; };
  if (action.do === 'wall') {
    const w = action.wall, A = home(w.a), B = home(w.b); if (!A || !B) return no({ code: 'far' });
    const bad = locked(w.a, w.b); if (bad) return no(bad);
    if (Math.abs(action.by) < 0.005) return no({ code: 'nothing' });
    const r = moved(A.shape, B.shape, w, action.by); if (!r) return no({ code: 'pieces', n: action.by > 0 ? B.id : A.id });
    const lim = limits(C, A.id, r.a, A.shape) || limits(C, B.id, r.b, B.shape); if (lim) return no(lim);
    put = [hand(A.id, r.a, A.type, A.typeSet ? { typeSet: true } : {}), hand(B.id, r.b, B.type, B.typeSet ? { typeSet: true } : {})];
    const f = settle(put); if (f) return no(f);
  } else if (action.do === 'merge') {
    const A = home(action.a), B = home(action.b), bad = locked(action.a, action.b); if (bad) return no(bad);
    if (!A || !B || A === B || longest(A.shape, B.shape) < 1) return no({ code: 'far' });
    const shape = P.clean(heal(P.union(A.shape, B.shape)), 0.004), id = Math.min(A.id, B.id), lim = limits(C, id, shape, A.shape); if (lim) return no(lim);
    gone = [Math.max(A.id, B.id)]; put = [hand(id, shape, A.type)];
    const f = settle(put); if (f) return no(f);
  } else if (action.do === 'split') {
    const A = home(action.a), bad = locked(action.a); if (bad) return no(bad); if (!A) return no({ code: 'far' });
    const cut = splitHome(C, A, rest(A.id), Math.max(...C.units.map((u) => u.id)) + 1); if (cut.reason) return no(cut.reason);
    put = cut.homes;
  } else if (action.do === 'type') {
    const A = home(action.a), v = C.types.find((t) => t.k === action.type), bad = locked(action.a); if (bad) return no(bad); if (!A || !v) return no({ code: 'type_none' });
    if (A.type === v.k) return no({ code: 'nothing' });
    const why = typeProblem(C, A, v, rest(A.id)); if (why) return no(why);
    put = [hand(A.id, A.shape, v.k, { typeSet: true })];
  } else if (action.do === 'lock') {
    const A = home(action.a); if (!A) return no({ code: 'far' });
    const u = { ...A, hand: 1, locked: !!action.on }; put = u.locked || u.edited ? [u] : []; if (!put.length) homes = homes.filter((h) => h.id !== A.id);
  } else if (action.do === 'again') {
    homes = homes.filter((u) => u.locked);
    if (!C.units.some((u) => u.edited && !u.locked)) return no({ code: 'nothing' });
  } else if (action.do === 'reset') homes = [];
  const ids = new Set([...gone, ...put.map((h) => h.id)]);
  homes = [...homes.filter((h) => !ids.has(h.id)), ...put].sort((a, b) => a.id - b.id);
  const planEdits = store(m, floors, homes.map((h) => ({ i: h.id, t: h.type, r: flat(h.shape), ...(h.edited || !h.locked ? { e: 1 } : {}), ...(h.locked ? { l: 1 } : {}), ...(h.typeSet ? { s: 1 } : {}) })));
  // the stored edit is laid over the automatic plan at once, so an edit that would not hold is never stored
  for (const f of floors) { const now = plainFloor(x.floorData[f].layout), r = applyPlanEdits(bases.get(now) || now, { ...m, planEdits }, f, project); if (r.issue) return no(r.issue); }
  return { ok: true, planEdits, floors, homes: put.map((h) => ({ id: h.id, type: h.type, area: C.area(h.shape) })) };
}
/** Why a home cannot be of this type; null when it can. */
function typeProblem(C, A, v, others) {
  const a = C.area(A.shape); if (a < v.minArea - 0.05) return { code: 'type_small', n: A.id, a, min: v.minArea, t: v.k };
  const r = planned(C, A.shape, v.k, others); if (!r.any) return { code: 'rooms', n: A.id };
  if (r.drawn < r.sold) return { code: 'type_beds', n: A.id, b: r.drawn, want: r.sold };
  return r.ok ? null : { code: 'type_rooms', n: A.id, t: v.k };
}
/** Every type of the mix for one home: [{ type, reason }]; reason null: it can be that type. */
export function typesFor(x, k, id, project) {
  const C = placeOf(x.floorData[k].layout, x.m, project), A = C.units.find((u) => u.id === id); if (!A) return [];
  const others = C.units.filter((u) => u !== A).map((u) => u.shape);
  return C.types.map((v) => ({ type: v.k, reason: v.k === A.type ? null : typeProblem(C, A, v, others) }));
}
/** One home cut in two, square to its walls, as near to halves as doors, windows and rooms allow. */
function splitHome(C, A, others, nextId) {
  const a = C.area(A.shape); if (a < 2 * C.least) return { reason: { code: 'split_small', n: A.id, a, min: C.least } };
  const ang = wallAngle(A.shape), total = P.regionArea(A.shape); let spare = null;
  for (const share of [0.5, 0.46, 0.54, 0.42, 0.58, 0.38, 0.62, 0.34, 0.66, 0.3, 0.7]) for (const turn of [0, Math.PI / 2]) {
    const u = [Math.cos(ang + turn), Math.sin(ang + turn)], n = [-u[1], u[0]], ss = A.shape[0].outer.map((p) => p[0] * u[0] + p[1] * u[1]);
    const half = (s) => P.intersect(A.shape, [{ outer: P.ccw([[u[0] * (s - 300) - n[0] * 1e4, u[1] * (s - 300) - n[1] * 1e4], [u[0] * s - n[0] * 1e4, u[1] * s - n[1] * 1e4], [u[0] * s + n[0] * 1e4, u[1] * s + n[1] * 1e4], [u[0] * (s - 300) + n[0] * 1e4, u[1] * (s - 300) + n[1] * 1e4]]), holes: [] }]);
    let lo = Math.min(...ss), hi = Math.max(...ss); for (let i = 0; i < 18; i++) { const s = (lo + hi) / 2; if (P.regionArea(half(s)) < share * total) lo = s; else hi = s; }
    const one = half((lo + hi) / 2), two = P.difference(A.shape, one);
    if (limits(C, A.id, one) || limits(C, nextId, two)) continue;
    const t1 = typeFor(C, one, [...others, two]), t2 = t1 && typeFor(C, two, [...others, one]); if (!t2) continue;
    const homes = [[A.id, one, t1], [nextId, two, t2]].map(([id, shape, t]) => ({ id, shape, type: t.type, edited: true, hand: 1 }));
    if (t1.ok && t2.ok) return { homes };
    spare ||= { homes };
  }
  return spare || { reason: { code: 'split', n: A.id, min: LIMITS.window } };
}
/** The building's edits with `h` on these floors. Floors with equal homes share one set. */
function store(m, floors, h) {
  const N = m.floors, sets = [], p = threeOf(m.shapes[0].outer).map((q) => q.map((v) => Math.round(v * 1e4) / 1e4)), now = JSON.stringify([h, p]);
  const old = Array.from({ length: N }, (_, k) => setFor(m, k)?.set || null);
  for (const s of m.planEdits?.sets || []) { const f = old.flatMap((o, k) => (o === s && !floors.includes(k) ? [k] : [])); if (f.length) sets.push({ f, n: N, p: s.p, h: s.h }); }
  if (h.length) { const twin = sets.find((s) => JSON.stringify([s.h, s.p]) === now); if (twin) twin.f = [...twin.f, ...floors].sort((a, b) => a - b); else sets.push({ f: [...floors].sort((a, b) => a - b), n: N, p, h }); }
  return sets.length ? { sets } : null;
}
/** Stores (or clears) the edits worked out by editPlan. */
export function setPlanEdits(m, planEdits) { if (planEdits) m.planEdits = planEdits; else delete m.planEdits; }
/** The edits of floors start … end − 1, for a building cut at a floor. */
export function sliceEdits(m, start, end) {
  if (!m.planEdits) return null;
  const sets = m.planEdits.sets.map((s) => ({ ...structuredClone(s), f: s.f.filter((k) => k >= start && k < end).map((k) => k - start), n: end - start })).filter((s) => s.f.length);
  return sets.length ? { sets } : null;
}
/** Floors whose edits do not fit now: [{ massId, name, floors, reason }]. */
export function editIssues(D) {
  const out = [];
  for (const x of D?.masses || []) for (const f of x.floorData || []) if (f.editIssue) {
    const same = out.find((o) => o.massId === x.m.id && o.reason.code === f.editIssue.code && o.reason.n === f.editIssue.n);
    if (same) same.floors.push(f.k); else out.push({ massId: x.m.id, name: x.m.name || 'Building', floors: [f.k], reason: f.editIssue });
  }
  return out;
}
