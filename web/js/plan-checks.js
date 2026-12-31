// Checks of planned houses (villa-plan.js) and offices (office-plan.js). Only for buildings that have such a plan, so other
// projects keep the list of checks they had.
import * as P from './poly.js';
import { floorUse, storeyHeight, buildingParts } from './parametric.js';
import { SYSTEMS, hasFacadeSystem } from './facade-system.js';
import { clearHeight, OFFICE_RANGE, ASSUMED, officeOptions } from './office-plan.js';
import { houseWhy, houseMissing, officeWhy } from './plan-words.js';

export const HOUSE_RULE = 'Houses have a room plan', HOUSE_BEDS = 'Houses have the bedrooms asked for', OFFICE_RULE = 'Office floors have an office plan';
const f1 = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
const some = (list, n = 4) => `${list.slice(0, n).join('; ')}${list.length > n ? `; and ${list.length - n} more` : ''}`;

/** Glass of a room as a share of its floor, with the indicative window heights of the floor plans. */
const glassShare = (r, fh) => (100 * (r.windows || []).reduce((t, w) => t + w.w * Math.max(0.5, fh - 0.55 - (w.balcony ? 0.05 : w.high ? 1.7 : 0.35)), 0)) / Math.max(1, r.area);

/** Balconies of a facade system that stand out over the plot line; said only when there are some. A building well inside its plot needs no measuring. */
export function balconyCheck(D, add) {
  const depth = (m) => { const f = m.facade, all = [f.spec, f.ground, ...Object.values(f.dir || {}), ...(f.walls || []).map((w) => w.spec)].filter(Boolean), type = (s) => s.balcony ?? SYSTEMS[s.system]?.spec.balcony; return all.some((s) => ['projecting', 'continuous'].includes(type(s))) ? Math.max(...all.map((s) => s.balcony_d ?? SYSTEMS[s.system]?.spec.balcony_d ?? 1.6)) : 0; };
  const list = D.masses.filter((x) => hasFacadeSystem(x.m)).map((x) => ({ x, d: depth(x.m) })).filter((q) => q.d > 0); if (!list.length) return;
  let over = 0, most = 0; const names = new Set(), beyond = (x, d, region) => P.regionArea(P.difference(P.offset(x.m.shapes, d), region)) > 0.05;
  for (const { x, d } of list) if (beyond(x, d, D.plot)) for (const b of buildingParts(x.m).balconies) {
    const a = [Math.cos(b.angle), Math.sin(b.angle)], n = [a[1], -a[0]], out = [-1, 1].map((s) => [b.x + a[0] * s * b.w / 2 + n[0] * b.d / 2, b.y + a[1] * s * b.w / 2 + n[1] * b.d / 2]).filter((p) => !P.inRegion(p, D.plot)); if (!out.length) continue;
    const far = Math.max(...out.map((p) => Math.min(...D.plot.flatMap((s) => s.outer.map((q, i) => P.segDist(p, q, s.outer[(i + 1) % s.outer.length])))))); if (far < 0.02) continue;
    over++; most = Math.max(most, far); names.add(x.m.name || 'Building');
  }
  if (over) add('Homes', 'Balconies stay inside the plot', 'none over the plot line', `${over} stand up to ${f1(most)} m over it`, false, `${some([...names])}. Push the wall in, or set that wall to no balconies or recessed ones.`);
}

export function planChecks(project, D, add) {
  const houses = D.masses.filter((x) => x.m.homePlan && x.m.wholeHome && x.layout.housePlan), first = houses.filter((x) => !x.m.homeOf);
  if (houses.length) {
    const bad = houses.filter((x) => !x.layout.housePlan?.ok), good = houses.filter((x) => x.layout.housePlan?.ok), name = (x) => x.m.name || 'House';
    add('Homes', HOUSE_RULE, 'every house', bad.length ? `${bad.length} of ${houses.length} without` : `${first.length} house${first.length === 1 ? '' : 's'} planned`, !bad.length, some(bad.map((x) => `${name(x)}: ${houseWhy(x.layout.housePlan)}`)));
    if (good.length) {
      const short = good.filter((x) => !x.m.homeOf && x.layout.housePlan.all < x.layout.housePlan.asked), notes = [...new Set(good.flatMap((x) => houseMissing(x.layout.housePlan)))];
      add('Homes', HOUSE_BEDS, 'every house', short.length ? `${short.length} of ${first.length} short of a bedroom` : `${good.filter((x) => !x.m.homeOf).length} houses checked`, !short.length, notes.join(' '));
      // a house in parts (floors set back or changed on their own): the stair has to stand in one place all the way up
      const parts = good.filter((x) => x.m.homeOf), stairOf = (x, k) => x.layout.housePlan.plans.at(k).stair.shape, off = parts.filter((x) => { const y = good.filter((q) => (q.m.id === x.m.homeOf || q.m.homeOf === x.m.homeOf) && q.top < x.m.base + 0.06 && q.top > x.m.base - 0.06)[0]; return y && P.regionArea(P.intersect([stairOf(x, 0)], [stairOf(y, -1)])) < 0.9 * P.regionArea([stairOf(x, 0)]); });
      if (parts.length) add('Homes', 'Stair of a house in one place on every floor', 'every house in parts', off.length ? `${off.length} of ${parts.length} out of line` : `${parts.length} checked`, !off.length, off.length ? `${some(off.map(name))}. The upper floors are planned from their own outline. Set all sides back evenly, or push the wall on all floors.` : '');
      const main = good.flatMap((x) => x.layout.housePlan.plans.flatMap((p, k) => p.rooms.filter((r) => ['bedroom', 'living', 'dining', 'lounge'].includes(r.kind)).map((r) => ({ x, r, fh: storeyHeight(x.m, k) }))));
      const lit = main.filter(({ r }) => r.kind === 'bedroom' || (r.kind === 'living')), side = lit.filter(({ r }) => !r.windows.some((w) => w.side === 'front' || w.side === 'rear')), dark = lit.filter(({ r, fh }) => glassShare(r, fh) < 10);
      add('Homes', 'Rooms of a house look to its garden or the road', 'every living room and bedroom', side.length ? `${side.length} of ${lit.length} rooms do not` : `${lit.length} rooms checked`, !side.length, 'Windows towards the neighbours are small, high ones of kitchens, baths and staff rooms.');
      add('Homes', 'Window size in the rooms of a house', 'glass at least 10% of the floor of the room', dark.length ? `${dark.length} of ${lit.length} rooms below` : `${lit.length} rooms checked`, !dark.length, 'Dubai Building Code 2021, B.6.5.2.1, for living rooms and bedrooms; windows as drawn on the floor plan, their height is an assumption.');
    }
  }
  const all = D.masses.filter((x) => x.m.officePlan).flatMap((x) => x.floorData.filter((f) => f.use === 'office' && f.layout.office).map((f) => ({ x, f, o: f.layout.office })));
  if (!all.length) return;
  const name = (x) => x.m.name || 'Building', plain = all.filter((q) => q.o.why), done = all.filter((q) => !q.o.why), each = (list, word) => some([...new Set(list.map(word))]);
  add('Offices', OFFICE_RULE, 'core, tenants and ways out on every floor', plain.length ? `${plain.length} of ${all.length} floors without` : `${all.length} floors planned`, !plain.length, each(plain, (q) => `${name(q.x)}: ${officeWhy(q.o.why)}`));
  const clear = all.map((q) => ({ ...q, h: clearHeight(q.x.m, storeyHeight(q.x.m, q.f.k)) })), low = clear.reduce((t, q) => (q.h < t.h ? q : t));
  add('Offices', 'Clear height in offices', `≥ ${OFFICE_RANGE.clear} m`, `${f1(low.h, 2)} m`, low.h >= OFFICE_RANGE.clear - 1e-6, `${project.rules?.preset === 'ibc' ? 'This app\'s own minimum, above the 7 ft 6 in of IBC 1208.2' : 'Dubai Building Code 2021, Table B.4'}. Floor to floor less ${f1(officeOptions(low.x.m).build_up, 2)} m for slab, services, ceiling and raised floor, which is an assumption you can change.`);
  if (!done.length) return;
  const lim = (o) => (o.core === 'central' ? OFFICE_RANGE.toGlass : OFFICE_RANGE.sideToGlass), deep = done.filter((q) => Math.min(...q.o.toGlass) < lim(q.o)[0] - 0.05 - (q.o.core === 'central' ? 0 : 1.5) || Math.max(...q.o.toGlass) > lim(q.o)[1] + 0.05), glass = done.flatMap((q) => q.o.toGlass);
  add('Offices', 'Depth from the core to the glass', `${OFFICE_RANGE.toGlass[0]} to ${OFFICE_RANGE.toGlass[1]} m (${OFFICE_RANGE.sideToGlass[1]} m with a side or end core)`, `${f1(Math.min(...glass))} to ${f1(Math.max(...glass))} m`, !deep.length, 'British Council for Offices 2019 (UK): window to core 6 to 13.5 m in a deep plan. Deeper floor has too little daylight, shallower floor is hard to let.');
  const exits = done.flatMap((q) => q.o.exits.map((e) => ({ ...e, q }))), few = exits.filter((e) => e.people > ASSUMED.twoDoorsOver && (e.doors < 2 || (e.apart != null && e.apart < e.need - 0.5)));
  add('Offices', 'Two ways out for every office tenant', `two doors a third of its diagonal apart where over ${ASSUMED.twoDoorsOver} people work`, few.length ? `${few.length} of ${exits.length} tenants short` : `${exits.length} tenants checked`, !few.length, `${each(few, (e) => `${name(e.q.x)}, ${e.label}: ${e.doors < 2 ? 'one door' : `doors ${f1(e.apart)} m apart, ${f1(e.need)} m needed`}`)}${few.length ? '. ' : ''}IBC 1006 and 1007.1.1, as an assumption until the UAE Fire and Life Safety Code is checked. A tenant with a whole floor opens straight onto both stairs.`);
  const upper = done.filter((q) => q.f.k > 0 || q.x.m.floors === 1), net = upper.reduce((t, q) => t + q.o.nia, 0), gross = upper.reduce((t, q) => t + q.o.gross, 0), pct = (100 * net) / Math.max(1, gross);
  if (upper.length) add('Offices', 'Net to gross of office floors', `${OFFICE_RANGE.efficiency[0]} to ${OFFICE_RANGE.efficiency[1]}%`, `${f1(pct)}%`, pct >= OFFICE_RANGE.efficiency[0] - 0.05 && pct <= OFFICE_RANGE.efficiency[1] + 0.05, 'Typical floors, without the ground floor. 80 to 85% is usual in the UK up to 9 storeys (British Council for Offices 2019); several tenants on a floor share a corridor, which takes some 5% more. Toilets, plant, stairs, lifts and outside walls are not net area.');
  const off = done.filter((q) => q.o.module.over.some((v) => v)), size = (q) => q.o.module.size0.map((v) => f1(Math.round(v / q.o.module.size) * q.o.module.size, 2)).join(' × ');
  add('Offices', 'Planning grid fits the outline', `both sides a multiple of ${f1(done[0].o.module.size, 2)} m`, off.length ? `${new Set(off.map((q) => q.x.m.id)).size} building(s) off the grid` : 'fits', !off.length, off.length ? each(off, (q) => `${name(q.x)}: ${q.o.module.size0.map((v) => f1(v, 2)).join(' × ')} m, nearest ${size(q)} m`) : 'Windows, ceilings and partitions then meet on one grid.');
  const D2 = done.filter((q) => q.o.desks < q.o.people), seats = done.reduce((t, q) => t + q.o.desks, 0), people = done.reduce((t, q) => t + q.o.people, 0);
  add('Offices', 'Desks for the people counted', 'a desk each', `${seats.toLocaleString('en-US')} desks for ${people.toLocaleString('en-US')} people`, !D2.length || seats >= 0.95 * people, 'Open-plan desks of 1.6 × 0.8 m beside meeting rooms and a pantry: an indication of how the floor can be used, not a fit-out.');
}
