// Room layouts a person can choose: several really different ones for a home, each with a score and its reasons; the choice kept
// on the building; and "My home types", layouts saved by name that are offered wherever they fit.
//
// What is stored
//   building.roomPlans = [{ id, s: 'home' | 'floor' | 'building', k: floor, u: home id, t: type, o: outline, n: homes, f: floors, r: layout | null, name? }]
//     r: null asks for the automatic layout there. The nearest scope wins: home, then floor, then building.
//   project.homeTypes  = [{ id, name, type, on, plan: layout with min and max [w, d] }]     on: used by itself wherever it fits
// A layout (apartment-rooms.js, keepPlan) is a list of rectangles, so a choice is a few hundred bytes. It is set out again each
// time through the same room planner the drawings, checks and exports read. A choice names the outline it was made for: when a home
// no longer has that outline, or its rooms no longer pass, the home goes back to the automatic layout and the design says so.
import * as P from './poly.js';
import { roomsForUnit, wallPieces, layoutsForUnit, placeLayout, planText, trimSpurs, wallFrame } from './apartment-rooms.js';
import { checkRoom } from './furniture.js';
import { noteCopy, plainFloor } from './floor-copies.js';

const BEDS = { studio: 0, b1: 1, b2: 2, b3: 3, b4: 4 };
export const LIMITS = Object.freeze({ types: 40, plans: 200, rooms: 40, file: 200000, name: 60, stretch: [0.6, 1.6] });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
export const isHome = (u) => u?.type in BEDS && !!u.shape?.length && !u.rooms?.length;
/** What stands around a home on its floor, as the room planner takes it. */
export const around = (L, u) => [{ corridor: L.corridor || [], cores: L.cores || [] }, L.units.filter((v) => v !== u && v.id !== u.id).flatMap((v) => v.shape || [])];
const areaOf = (u) => Number(u.areas?.internal) || Number(u.area) || P.regionArea(u.shape);

// ---------------------------------------------------------------- score

/** Comfortable sizes this score works towards, m² (planning preferences of this tool, not code values). */
export const GOOD = Object.freeze({ mainBed: 17, bedroom: 13, living: 24, livingPerBed: 4, studio: 26, passage: [0.03, 0.2] });
/** What the 100 points are made of. */
export const POINTS = Object.freeze({ sizes: 25, light: 20, furniture: 20, passage: 20, baths: 15 });

/** Pieces of furniture a room is usually set out with (furniture.js): bed and wardrobe; sofa, low table and dining table... */
const PIECES = { bedroom: 2, living: 3, studio: 3, kitchen: 1, bath: 3 };
const failsKept = new WeakMap();
/** Room checks a layout does not meet: [{ room, why }]. The same checks the design's own check list counts. */
export function layoutFails(plan, unit) {
  if (failsKept.has(plan.rooms)) return failsKept.get(plan.rooms);
  const out = plan.checks.filter((c) => !c.ok).map((c) => ({ room: c.rule, why: c.value }));
  for (const x of plan.rooms) {
    const c = checkRoom(x, { unitArea: areaOf(unit) });
    if (c.status !== 'fail') continue;
    const bad = c.checks.find((q) => q.status === 'fail');
    if (!out.some((q) => q.room.startsWith(`${x.label} `))) out.push({ room: x.label, why: bad.issue || `${bad.label}: ${bad.value} (${bad.threshold})` });
  }
  failsKept.set(plan.rooms, out);
  return out;
}

/**
 * Points of one layout out of 100, the same every time: { score, rows: [{ key, points, max, v }], fails }.
 * It compares layouts of one home; it is not a code check. A layout that fails a room check never scores above 40.
 */
export function scoreLayout(plan, unit) {
  const beds = plan.rooms.filter((x) => x.kind === 'bedroom'), live = plan.rooms.filter((x) => x.kind === 'living' || x.kind === 'studio'), baths = plan.rooms.filter((x) => x.kind === 'bath').length;
  const main = beds.reduce((m, x) => (!m || x.area > m.area ? x : m), null);
  const goal = (x) => (x === main ? GOOD.mainBed : x.kind === 'bedroom' ? GOOD.bedroom : x.kind === 'studio' ? GOOD.studio : GOOD.living + GOOD.livingPerBed * Math.max(0, beds.length - 1));
  const day = [...beds, ...live], fails = layoutFails(plan, unit);
  // size: full marks at the comfortable size in a room with no nooks that is no longer than 1.5 times its width
  const size = day.reduce((t, x) => { const long = Math.max(x.width, x.depth) / Math.max(0.1, Math.min(x.width, x.depth)); return t + clamp(x.area / goal(x), 0, 1) * clamp(1.6 - 0.4 * long, 0.4, 1) * clamp(x.area / Math.max(0.1, x.width * x.depth) + 0.03, 0, 1); }, 0) / Math.max(1, day.length);
  const lit = day.filter((x) => x.windows.length).length, tested = plan.rooms.filter((x) => ['bedroom', 'living', 'studio', 'kitchen', 'bath'].includes(x.kind));
  const pieces = tested.map((x) => { const all = PIECES[x.kind]; return [Math.min(all, new Set(checkRoom(x, { unitArea: areaOf(unit) }).furniture.items.filter((i) => i.inside).map((i) => i.kind)).size), all]; });
  const placed = pieces.reduce((t, q) => t + q[0], 0), usual = pieces.reduce((t, q) => t + q[1], 0);
  const all = plan.rooms.reduce((t, x) => t + x.area, 0) + plan.unused.reduce((t, x) => t + x.area, 0);
  const walk = (plan.rooms.filter((x) => x.kind === 'hall' || x.kind === 'passage').reduce((t, x) => t + x.area, 0) + plan.unused.reduce((t, x) => t + x.area, 0)) / Math.max(1, all);
  const wantBaths = Math.max(1, beds.length), list = (xs) => xs.map((x) => r1(x.area)).join(' + ');
  const rows = [
    { key: 'sizes', part: clamp(size, 0, 1), v: { beds: list(beds) || '–', living: list(live) || '–' } },
    { key: 'light', part: day.length ? lit / day.length : 0, v: { n: lit, m: day.length } },
    { key: 'furniture', part: usual ? placed / usual : 0, v: { n: placed, m: usual } },
    { key: 'passage', part: clamp((GOOD.passage[1] - walk) / (GOOD.passage[1] - GOOD.passage[0]), 0, 1), v: { p: Math.round(100 * walk) } },
    { key: 'baths', part: clamp(baths / wantBaths, 0, 1), v: { n: baths, m: beds.length } },
  ].map((r) => ({ key: r.key, max: POINTS[r.key], points: Math.round(POINTS[r.key] * r.part), v: r.v }));
  const sum = rows.reduce((t, r) => t + r.points, 0);
  return { score: fails.length ? Math.min(40, sum) : sum, rows, fails };
}

// ---------------------------------------------------------------- layouts to choose from

const GROUP = { living: 1, studio: 1, bedroom: 2, kitchen: 3, bath: 4, hall: 5, passage: 5, dressing: 6, store: 6 }, STEP = 0.35;
/** The home as a small map of what stands where, to see how different two layouts are. */
function mapOf(plan, frame) {
  const { b, toL } = frame, nx = Math.max(1, Math.round(b.w / STEP)), ny = Math.max(1, Math.round(b.h / STEP)), map = new Uint8Array(nx * ny);
  for (const x of plan.rooms) {
    const shape = P.mapRegion(x.shape, toL), q = P.bbox(P.regionPts(shape)), at = (v, o) => Math.floor((v - o) / STEP);
    for (let j = Math.max(0, at(q.y0, b.y0)); j <= Math.min(ny - 1, at(q.y1, b.y0)); j++) for (let i = Math.max(0, at(q.x0, b.x0)); i <= Math.min(nx - 1, at(q.x1, b.x0)); i++) {
      if (P.inRegion([b.x0 + (i + 0.5) * STEP, b.y0 + (j + 0.5) * STEP], shape)) map[j * nx + i] = GROUP[x.kind] || 0;
    }
  }
  return { map, nx, ny };
}
/** Share of the floor that is used for something else, as drawn and against its mirror images. */
function difference(p, q) {
  const { nx, ny } = p;
  let n = 0, same = 0, across = 0, along = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = p.map[j * nx + i];
    if (!a) continue;
    n++;
    if (a !== q.map[j * nx + i]) same++;
    if (a !== q.map[j * nx + nx - 1 - i]) across++;
    if (a !== q.map[(ny - 1 - j) * nx + i]) along++;
  }
  return { as: same / Math.max(1, n), mirrored: Math.min(same, across, along) / Math.max(1, n) };
}

const optionsKept = new Map();
/**
 * 3 to 6 different layouts of a home, the automatic one first and the others by score:
 * [{ id, auto, plan, keep, score, rows, fails, lib: { id, name }, mirror }]. Fewer where the home takes no more.
 * types: saved home types; one that fits stands next to the others (lib). None that fails a room check is offered from them.
 */
export function layoutOptions(L, u, types = []) {
  if (!isHome(u)) return [];
  const bare = { ...u, roomPlan: null }, [access, others] = around(L, u), key = JSON.stringify([u.type, u.shape, u.balcony, access, others, types.map((t) => [t.id, t.name, t.type, planText(t.plan)])]);
  if (optionsKept.has(key)) return optionsKept.get(key);
  const frame = wallFrame(trimSpurs(u.shape)), found = layoutsForUnit(bare, access, others).map((x) => ({ ...x, rank: x.score, ...scoreLayout(x.plan, u), map: mapOf(x.plan, frame) }));
  let out = [];
  if (found.length) {
    const auto = found[0], cooks = (x) => x.plan.rooms.some((r) => r.kind === 'kitchen'), rest = found.slice(1).filter((x) => x.plan.bedsFit >= auto.plan.bedsFit && (cooks(x) || !cooks(auto)) && x.fails.length <= auto.fails.length && (x.stands || auto.fails.length > 0))
      .sort((p, q) => p.fails.length - q.fails.length || q.score - p.score || q.rank - p.rank || (planText(p.keep) < planText(q.keep) ? -1 : 1));
    out = [auto];
    // clearly different ones first; then smaller differences and mirror images, until there are three
    for (const [least, how, upTo] of [[0.3, 'mirrored', 6], [0.18, 'mirrored', 4], [0.18, 'as', 3]]) for (const x of rest) {
      if (out.length >= upTo) break;
      if (out.includes(x) || !out.every((y) => difference(x.map, y.map)[how] >= least)) continue;
      if (how === 'as') x.mirror = true;
      out.push(x);
    }
    out = [auto, ...out.slice(1).sort((p, q) => p.fails.length - q.fails.length || q.score - p.score)];
  }
  const saved = [];
  for (const t of types) {
    const r = fitType(L, u, t);
    if (r) saved.push({ ...r, lib: { id: t.id, name: t.name } });
  }
  saved.sort((p, q) => q.score - p.score);
  out = [...out, ...saved].map(({ map, stands, rank, ...x }) => ({ ...x, id: textId(planText(x.keep)) + (x.lib ? '-' + x.lib.id : '') }));
  if (optionsKept.size > 60) optionsKept.clear();
  optionsKept.set(key, out);
  return out;
}
const textId = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

// ---------------------------------------------------------------- the choice, kept on the building

/** The outline of a home in its own square frame, from [0, 0], to the centimetre. */
export function outlineOf(u) {
  const shape = trimSpurs(u.shape), f = wallFrame(shape), big = shape.reduce((m, s) => (P.shapeArea(s) > P.shapeArea(m) ? s : m), shape[0]);
  return big.outer.map((p) => { const q = f.toL(p); return [r2(q[0] - f.b.x0), r2(q[1] - f.b.y0)]; });
}
/** The same outline, turned or mirrored: walls within a few centimetres of each other. */
export function sameOutline(a, b) {
  const A = P.bbox(a), B = P.bbox(b), near = (x, y) => Math.abs(x - y) < 0.06, region = [{ outer: P.ccw(a), holes: [] }], area = P.regionArea(region);
  if (Math.abs(P.regionArea([{ outer: P.ccw(b), holes: [] }]) - area) > 0.012 * area) return false;
  for (const turn of [false, true]) {
    if (!(turn ? near(A.w, B.h) && near(A.h, B.w) : near(A.w, B.w) && near(A.h, B.h))) continue;
    for (const fx of [false, true]) for (const fy of [false, true]) {
      const q = b.map((p) => { const [x, y] = turn ? [p[1], p[0]] : p; return [fx ? A.w - x : x, fy ? A.h - y : y]; });
      if (P.regionArea(P.difference(region, [{ outer: P.ccw(q), holes: [] }])) < 0.012 * area) return true;
    }
  }
  return false;
}

const okPlan = new WeakMap(), num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b, KINDS = new Set(Object.keys(GROUP));
/** True for a well-formed layout: anything else in a file or a saved project is left alone, never drawn. */
export function validPlan(p) {
  if (!p || typeof p !== 'object') return false;
  if (okPlan.has(p)) return okPlan.get(p);
  const pair = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => num(x, 1, 200));
  const good = num(p.w, 2, 60) && num(p.d, 2, 60) && ['bottom', 'top', 'left', 'right'].includes(p.side)
    && Array.isArray(p.rooms) && p.rooms.length > 0 && p.rooms.length <= LIMITS.rooms && p.rooms.every((r) => Array.isArray(r) && (r.length === 5 || r.length === 6) && KINDS.has(r[0]) && r.slice(1, 5).every((v) => num(v, -20, 100)) && r[3] > r[1] && r[4] > r[2])
    && Array.isArray(p.has) && p.has.length > 0 && p.has.length <= LIMITS.rooms && p.has.every((h) => Array.isArray(h) && h.length === 3 && KINDS.has(h[0]) && num(h[1], 0, 2000) && (h[2] === 0 || h[2] === 1))
    && (p.min === undefined ? p.max === undefined : pair(p.min) && pair(p.max) && p.min.every((v, i) => v <= p.max[i])) && (p.open === undefined || p.open === 1);
  okPlan.set(p, good);
  return good;
}
const validEntry = (e) => !!e && ['home', 'floor', 'building'].includes(e.s) && e.t in BEDS && Array.isArray(e.o) && e.o.length >= 3 && e.o.length <= 200 && e.o.every((p) => Array.isArray(p) && num(p[0], -1, 200) && num(p[1], -1, 200)) && (e.r === null || validPlan(e.r));
const entriesOf = (m) => (Array.isArray(m?.roomPlans) ? m.roomPlans.filter(validEntry) : []);
export const typesOf = (project) => (Array.isArray(project?.homeTypes) ? project.homeTypes.filter(validType) : []);

const RANK = { home: 0, floor: 1, building: 2 };
const covers = (e, u, k, outline) => e.t === u.type && (e.s === 'building' || e.k === k) && (e.s !== 'home' || String(e.u) === String(u.id)) && sameOutline(e.o, outline);

/** Sets a stored layout out in a home. null where it does not stand there or fails a room check (or more than were accepted). */
function tryPlan(L, u, r) {
  const [access, others] = around(L, u), plan = placeLayout({ ...u, roomPlan: null }, access, others, r);
  if (!plan) return null;
  const fails = layoutFails(plan, u).length;
  return fails && (!r.open || fails > layoutFails(roomsForUnit({ ...u, roomPlan: null }, access, others), u).length) ? null : plan;
}
function fitType(L, u, t) {
  if (t.type !== u.type) return null;
  const plan = tryPlan(L, u, t.plan);
  return plan && { plan, keep: t.plan, ...scoreLayout(plan, u) };
}

const wallsKept = new WeakMap();
/** The partitions of every home on a floor, as thin shapes for the Inside view. */
export function floorPartitions(L) {
  if (!wallsKept.has(L)) wallsKept.set(L, (L.planUnits || (L.units || []).filter(isHome)).map((u) => {
    const shapes = [];
    for (const w of u.walls ? wallPieces({ walls: u.walls, doors: u.doors || [], windows: [] }) : L.planUnits ? [] : wallPieces(roomsForUnit(u, ...around(L, u)))) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      if (w.kind !== 'partition' || len < 0.05) continue;
      const n = [-(w.b[1] - w.a[1]) / len * w.t / 2, (w.b[0] - w.a[0]) / len * w.t / 2];
      shapes.push({ outer: P.ccw([[w.a[0] + n[0], w.a[1] + n[1]], [w.b[0] + n[0], w.b[1] + n[1]], [w.b[0] - n[0], w.b[1] - n[1]], [w.a[0] - n[0], w.a[1] - n[1]]]), holes: [] });
    }
    return { id: u.id, chosen: !!u.roomPlan, shapes };
  }).filter((x) => x.shapes.length));
  return wallsKept.get(L);
}

const settled = new WeakMap();
/** The floor as the layout engine made it, before any chosen room layouts. */
export { plainFloor };
/**
 * A floor with the chosen room layouts on its homes: { L, used: [{ e, homes }] }. The floor itself is never changed: equal floors share
 * it, so a floor with choices is a copy. Without choices and preferred home types the same object comes back.
 */
export function withRoomChoices(L0, m, k, types = []) {
  const L = plainFloor(L0), list = entriesOf(m).filter((e) => e.s === 'building' || e.k === k), on = types.filter((t) => t.on);
  if ((!list.length && !on.length) || !L.units?.some(isHome)) return { L, used: [], preferred: 0 };
  const key = JSON.stringify([list.map((e) => [e.id, e.s, e.u, e.t, e.o, e.r && planText(e.r)]), on.map((t) => [t.id, t.type, planText(t.plan)])]);
  if (!settled.has(L)) settled.set(L, new Map());
  const kept = settled.get(L);
  if (kept.has(key)) return kept.get(key);
  const sorted = [...list].sort((p, q) => RANK[p.s] - RANK[q.s]), used = new Map(list.map((e) => [e.id, { homes: [], failed: [] }]));
  let preferred = 0, changed = false;
  const units = L.units.map((u) => {
    if (!isHome(u)) return u;
    const outline = sorted.length ? outlineOf(u) : null, e = sorted.find((x) => covers(x, u, k, outline));
    if (e) {
      const ok = e.r === null || tryPlan(L, u, e.r);
      used.get(e.id)[ok ? 'homes' : 'failed'].push(u.id);
      if (!ok || e.r === null) return u;
      changed = true;
      return { ...u, roomPlan: e.r };
    }
    const best = on.map((t) => ({ t, fit: fitType(L, u, t) })).filter((x) => x.fit).sort((p, q) => q.fit.score - p.fit.score || (p.t.id < q.t.id ? -1 : 1))[0];
    if (!best) return u;
    preferred++; changed = true;
    return { ...u, roomPlan: best.t.plan, roomType: best.t.id };
  });
  const out = { L: changed ? { ...L, units } : L, used: [...used].map(([id, v]) => ({ id, ...v })), preferred };
  if (changed) noteCopy(out.L, L);
  if (kept.size > 200) kept.clear();
  kept.set(key, out);
  return out;
}

/** Choices of a whole design and what became of them: { chosen, preferred, lost: [{ massId, name, id, s, k, type, had, now, why }] }, or null without any. */
export function roomChoiceReport(per, results, types) {
  const out = { chosen: 0, preferred: 0, lost: [] };
  let any = types.some((t) => t.on);
  per.forEach((x, i) => {
    const res = results[i];
    out.preferred += res.reduce((t, r) => t + r.preferred, 0);
    for (const e of entriesOf(x.m)) {
      any = true;
      const mine = res.flatMap((r) => r.used.filter((q) => q.id === e.id)), now = mine.reduce((t, q) => t + q.homes.length, 0), failed = mine.reduce((t, q) => t + q.failed.length, 0);
      if (e.r === null) continue;
      out.chosen += now;
      const had = Number(e.n) || 1, floors = Number(e.f) || x.m.floors, fair = e.s === 'building' ? Math.min(1, x.m.floors / floors) : 1;
      if (now < Math.floor(had * fair + 1e-6)) out.lost.push({ massId: x.m.id, name: x.m.name || 'Building', id: e.id, s: e.s, k: e.k, type: e.t, had, now, why: failed ? 'fails' : 'outline' });
    }
  });
  return any ? out : null;
}

/** Homes a choice at this scope reaches: [{ k, u, L }], the home itself first. floors: the design's floorData of the building. */
export function sameHomes(floorData, k, u, scope) {
  if (scope === 'home') return [{ k, u, L: plainFloor(floorData[k].layout) }];
  const o = outlineOf(u), out = [], seen = new Map();
  for (const f of floorData) {
    if (f.use !== 'residential' || (scope === 'floor' && f.k !== k)) continue;
    const L = plainFloor(f.layout);
    if (!seen.has(L)) seen.set(L, L.units.filter((v) => isHome(v) && v.type === u.type && sameOutline(o, outlineOf(v))));
    for (const v of seen.get(L)) out.push({ k: f.k, u: v, L });
  }
  return out.sort((p, q) => (q.k === k && q.u.id === u.id) - (p.k === k && p.u.id === u.id));
}

/**
 * Puts a layout (or, with null, the automatic one) on a home, on the identical homes of its floor, or on those of the building.
 * Choices it replaces are taken off, so what was asked for last is what is seen. Changes m.roomPlans only.
 * Returns { homes: identical homes, used: those where the layout stands }.
 */
export function chooseLayout(m, floorData, k, u, scope, option, types = []) {
  const o = outlineOf(u), homes = sameHomes(floorData, k, u, scope), id = String(u.id);
  const inside = (e) => e.t === u.type && sameOutline(e.o, o) && (scope === 'building' || (scope === 'floor' ? e.s !== 'building' && e.k === k : e.s === 'home' && e.k === k && String(e.u) === id));
  let list = (m.roomPlans || []).filter((e) => !validEntry(e) || !inside(e));
  const r = option ? { ...structuredClone(option.keep), ...(option.fails?.length ? { open: 1 } : {}) } : null;
  const entry = { id: textId(`${Date.now()}|${list.length}|${id}|${k}|${scope}|${r ? planText(r) : ''}`), s: scope, ...(scope === 'building' ? {} : { k }), ...(scope === 'home' ? { u: u.id } : {}), t: u.type, o, ...(scope === 'building' ? { f: m.floors } : {}), r, ...(option?.lib ? { name: option.lib.name } : {}) };
  if (r) {
    if (list.length >= LIMITS.plans) return { error: 'full' };
    list = [...list, entry];
  } else {
    // automatic is what is left when nothing is chosen; a mark is only needed where a wider choice or a preferred type would come back
    const wider = list.some((e) => validEntry(e) && e.r && e.t === u.type && RANK[e.s] > RANK[scope] && (e.s === 'building' || e.k === k) && sameOutline(e.o, o));
    if (wider || types.some((t) => t.on && t.type === u.type)) list = [...list, entry];
  }
  if (list.length) m.roomPlans = list; else delete m.roomPlans;
  if (!r) return { homes: homes.length, used: homes.length };
  const used = homes.filter((h) => tryPlan(h.L, h.u, r)).length;
  entry.n = used;
  return { homes: homes.length, used };
}

/** Takes the choices that no longer apply off a building. */
export function dropChoices(m, ids) {
  const list = (m.roomPlans || []).filter((e) => !ids.includes(e?.id));
  if (list.length) m.roomPlans = list; else delete m.roomPlans;
}

// ---------------------------------------------------------------- My home types

const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
export const validType = (t) => !!t && typeof t === 'object' && typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id) && typeof t.name === 'string' && !!t.name && t.name.length <= LIMITS.name && !/[\u0000-\u001f<>]/.test(t.name) && t.type in BEDS && validPlan(t.plan) && Array.isArray(t.plan.min)
  && [t.plan.w, t.plan.d].every((v, i) => t.plan.min[i] >= LIMITS.stretch[0] * v - 0.01 && t.plan.max[i] <= LIMITS.stretch[1] * v + 0.01 && t.plan.min[i] <= v + 0.01 && t.plan.max[i] >= v - 0.01)
  && t.plan.has.filter((h) => h[0] === 'bedroom').length === BEDS[t.type];

/** A home type from a layout. size limits in metres: { min: [w, d], max: [w, d] }; kept within 60% to 160% of the size it was drawn at. */
export function makeType(option, type, name, { min, max } = {}, id = null) {
  const { open, ...p } = structuredClone(option.keep), side = [p.w, p.d], fix = (v, i, lo) => { const d = lo ? 0.9 : 1.1, x = Number(v), a = LIMITS.stretch[0] * side[i], b = LIMITS.stretch[1] * side[i]; return r2(clamp(Number.isFinite(x) && x > 0 ? x : d * side[i], lo ? a : side[i], lo ? side[i] : b)); };
  p.min = side.map((_, i) => fix(min?.[i], i, true)); p.max = side.map((_, i) => fix(max?.[i], i, false));
  const t = { id: id || `t${textId(planText(p) + name + Date.now())}`, name: cleanName(name), type, on: false, plan: p };
  return validType(t) ? t : null;
}

/** The saved types as a small file for another project. */
export const typesFile = (types) => JSON.stringify({ app: 'rea-spacio', file: 'home-types', version: 1, types: types.filter(validType).map(({ name, type, plan }) => ({ name, type, plan })) });

/** Reads such a file into the types of a project: { types, added, same, bad } or { error: 'size' | 'json' | 'kind' | 'full' }. Nothing else in it is used. */
export function readTypesFile(text, have = []) {
  if (typeof text !== 'string' || text.length > LIMITS.file) return { error: 'size' };
  let doc; try { doc = JSON.parse(text); } catch { return { error: 'json' }; }
  if (doc?.app !== 'rea-spacio' || doc.file !== 'home-types' || doc.version !== 1 || !Array.isArray(doc.types)) return { error: 'kind' };
  const types = [...have], ids = new Set(have.map((t) => t.id)), known = new Set(have.map((t) => t.type + planText(t.plan)));
  let added = 0, same = 0, bad = 0;
  for (const q of doc.types.slice(0, 500)) {
    const p = q?.plan, plan = validPlan(p) && { w: p.w, d: p.d, side: p.side, rooms: p.rooms.map((r) => r.slice(0, 6)), has: p.has, min: p.min, max: p.max };
    if (!plan) { bad++; continue; }
    let id = `t${textId(JSON.stringify([q.name, q.type]) + planText(plan))}`; while (ids.has(id)) id += 'x';
    const t = { id, name: cleanName(q.name), type: q.type, on: false, plan };
    if (!validType(t)) { bad++; continue; }
    if (known.has(t.type + planText(plan))) { same++; continue; }
    if (types.length >= LIMITS.types) return added ? { types, added, same, bad, full: true } : { error: 'full' };
    ids.add(id); known.add(t.type + planText(plan)); types.push(t); added++;
  }
  return { types, added, same, bad };
}

/** The choices of one building for its storeys start to end (not included), counted from the new ground: for splitting a building. */
export function sliceRoomPlans(m, start, end) {
  return entriesOf(m).filter((e) => e.s === 'building' || (e.k >= start && e.k < end)).map((e) => (e.s === 'building' ? { ...e } : { ...e, k: e.k - start }));
}
