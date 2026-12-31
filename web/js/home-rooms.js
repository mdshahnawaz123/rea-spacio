// Does a home sold with N bedrooms have N bedrooms? Read from the room planner (apartment-rooms.js), the same one the
// drawings use. The planner is slow for a whole tower, so each home is planned once: equal homes in equal surroundings
// share the answer, and a floor layout that has not changed is not looked at again.
import { roomsForUnit, planText } from './apartment-rooms.js';
import { checkRoom } from './furniture.js';

/** Bedrooms a type is sold with; null when the type says nothing about it (hotel keys, custom types). */
export const bedroomsSold = (type) => (type === 'studio' ? 0 : /^b[1-9]$/.test(type || '') ? Number(type[1]) : null);

const byHome = new Map(), byLayout = new WeakMap();
const NEAR = 3; // m: neighbours further away than this cannot touch the home, so they cannot change its rooms
const box = (shapes) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const s of shapes) for (const [x, y] of s.outer) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
const close = (p, q) => p[0] <= q[2] + NEAR && q[0] <= p[2] + NEAR && p[1] <= q[3] + NEAR && q[1] <= p[3] + NEAR;

/** Bedrooms the planner draws in every home of one floor: [{ id, type, sold, drawn, planned }]. planned: rooms could be set out. */
export function floorBedrooms(L) {
  let out = byLayout.get(L);
  if (out) return out;
  const access = [...(L.corridor || []).map((s) => [s, box([s]), 1]), ...(L.cores || []).map((s) => [s, box([s]), 0])];
  const homes = (L.units || []).map((u) => [u, box(u.shape || [])]);
  out = [];
  for (const [u, b] of homes) {
    const sold = bedroomsSold(u.type);
    if (sold === null || !u.shape?.length) continue;
    if (u.rooms?.length) { out.push({ id: u.id, type: u.type, sold, drawn: u.rooms.filter((r) => r.kind === 'bedroom').length, planned: true, fits: true }); continue; }
    const near = access.filter(([, q]) => close(b, q)), others = homes.filter(([o, q]) => o !== u && close(b, q)).flatMap(([o]) => o.shape || []);
    // with nothing near, the planner would assume an entrance; keep the true (distant) corridor then
    const from = near.length ? near : access, way = { corridor: from.filter((a) => a[2]).map(([s]) => s), cores: from.filter((a) => !a[2]).map(([s]) => s) };
    const area = Number(u.areas?.internal) || Number(u.area) || 0, key = JSON.stringify([area, u.type, u.shape, way, others, ...(u.roomPlan ? [planText(u.roomPlan)] : [])]);
    let r = byHome.get(key);
    if (!r) {
      try { const plan = roomsForUnit(u, way, others); r = { rooms: plan.rooms.map((x) => ({ kind: x.kind, shape: x.shape })), drawn: plan.rooms.filter((x) => x.kind === 'bedroom').length, planned: plan.rooms.length > 0 || sold === 0, fits: !plan.rooms.some((x) => checkRoom(x, { unitArea: area }).status === 'fail') }; } catch { r = { drawn: 0, planned: sold === 0, fits: true }; }
      if (byHome.size > 4000) byHome.clear();
      byHome.set(key, r);
    }
    out.push({ id: u.id, type: u.type, sold, ...r });
  }
  byLayout.set(L, out);
  return out;
}

/**
 * A home is sold as the type its rooms make: one planned with two bedrooms where three were asked is a two-bedroom home.
 * Only where the smaller type is in the project's mix and its own room plan holds. Floor cut off in a shape that takes no
 * rooms at all is no home: it is not counted or sold, and stays in L.leftover ([{ id, shape, area }]) for the drawings and
 * the checks. Only for designs made since this rule (mass.soldAsDrawn), so saved projects keep their figures.
 */
export function sellAsDrawn(L, mix) {
  if (L.leftover) return 0;
  const homes = floorBedrooms(L), none = new Set(homes.filter((h) => !h.planned).map((h) => h.id));
  L.leftover = L.units.filter((u) => none.has(u.id) && !u.rooms?.length).map((u) => ({ id: u.id, shape: u.shape, area: u.area }));
  if (L.leftover.length) {
    const gross = L.eff ? L.nia / L.eff : 0;
    L.units = L.units.filter((u) => !none.has(u.id) || u.rooms?.length);
    L.nia = L.units.reduce((t, u) => t + u.area, 0); if (gross) L.eff = L.nia / gross;
    L.mix = L.units.reduce((t, u) => { t[u.type] = (t[u.type] || 0) + 1; return t; }, {});
  }
  byLayout.delete(L);
  const short = floorBedrooms(L).filter((h) => h.planned && h.drawn < h.sold);
  if (!short.length) return 0;
  const byId = new Map(L.units.map((u) => [u.id, u])), was = new Map();
  for (const h of short) {
    const u = byId.get(h.id), type = h.drawn ? `b${h.drawn}` : 'studio';
    if (u && !u.rooms?.length && mix?.[type]) { was.set(u, u.type); u.type = type; }
  }
  byLayout.delete(L);
  const now = new Map(floorBedrooms(L).map((h) => [h.id, h]));
  let changed = 0;
  for (const [u, type] of was) { const h = now.get(u.id); if (h?.planned && h.drawn === h.sold) changed++; else u.type = type; }
  byLayout.delete(L);
  if (changed) L.mix = L.units.reduce((t, u) => { t[u.type] = (t[u.type] || 0) + 1; return t; }, {});
  return changed;
}

/**
 * All homes of a design: { homes, short, unplanned, types: { b2: { homes, short, unplanned } } }.
 * short: fewer bedrooms than sold (unplanned among them: the shape takes no rooms at all). Villas are one home over all
 * their floors and get no room plan here, so they are left out and counted in `villas`.
 */
export function homeBedrooms(D) {
  const out = { homes: 0, review: 0, short: 0, unplanned: 0, villas: 0, types: {} };
  for (const x of D.masses || []) {
    if (x.m?.wholeHome) { out.villas += x.units || 0; if (x.layout?.housePlan?.ok) out.planned = (out.planned || 0) + (x.units || 0); continue; }
    for (const f of x.floorData || []) {
      if (f.use !== 'residential') continue;
      for (const h of floorBedrooms(f.layout)) {
        const t = (out.types[h.type] ||= { homes: 0, short: 0, unplanned: 0 });
        out.homes++;
        t.homes++;
        if (h.fits === false) out.review++;
        if (h.drawn >= h.sold) continue;
        out.short++; t.short++; (out.shortIn ||= []).includes(x.m?.id) || out.shortIn.push(x.m?.id);
        if (!h.planned) { out.unplanned++; t.unplanned++; }
      }
    }
  }
  return out;
}
