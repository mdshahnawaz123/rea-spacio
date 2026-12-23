// Faults found where features meet: room layouts with hand editing, view prices and splitting; Excel and Compare with the
// Money screen when construction is priced by elements or the building is kept and rented.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis; globalThis.window = globalThis;
for (const f of ['clipper.js', 'xlsx.full.min.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/' + f, import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { splitBuildingAtFloor } = await import('../web/js/building-split.js');
const { keepViews, viewsState, copyViews } = await import('../web/js/price-premium.js');
const { appraise } = await import('../web/js/appraisal.js');
const { feasibility } = await import('../web/js/feasibility.js');
const { ELEMENT_RATE_FIELDS } = await import('../web/js/submission.js');
const { compareInvestmentOptions } = await import('../web/js/investment-compare.js');
const { toXLSX } = await import('../web/js/exports.js');
const C = await import('../web/js/room-choice.js'), E = await import('../web/js/plan-edits.js');
const X = globalThis.XLSX, near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.5, `${m}: ${a} vs ${b}`);

const make = (details) => {
  const p = newProject('Together'); p.site.plot = [[0, 0], [100, 0], [100, 70], [0, 70]]; p.site.frontEdges = [0];
  const m = createBuilding([[15, 20], [85, 20], [85, 38.2], [15, 38.2]], { name: 'Block', use: 'residential', floors: 5, ftf: 3.2, ...(details ? { details: { ...DETAIL_DEFAULTS } } : {}) });
  p.alternatives = [{ id: 'a', name: 'A', masses: [m] }]; p.activeAlt = 'a'; p.feasibility = { ...p.feasibility, sale_price: 15000 };
  return { p, m, D: () => computeDesign(p, p.alternatives[0]) };
};
const choose = (q, scope, k = 1) => {
  const x = q.D().masses[0], L = x.floorData[k].layout;
  for (const u of L.units.filter(C.isHome)) { const o = C.layoutOptions(L, u).find((v) => !v.auto); if (o) { const r = C.chooseLayout(q.m, x.floorData, k, u, scope, o); q.m.roomPlans = Array.isArray(r) ? r : r.roomPlans || q.m.roomPlans; return u.id; } }
  throw new Error('no second layout');
};

// a chosen layout leaves the floor editable, and locking a home changes no figure
for (const details of [true, false]) {
  const q = make(details), x0 = q.D().masses[0], walls = E.wallsOf(x0, 1, E.homesOf(x0, 1)[2]?.id)?.length;
  choose(q, 'building');
  const D1 = q.D(), x1 = D1.masses[0];
  assert.ok(x1.floorData[1].layout.units.some((u) => u.roomPlan), 'the layout is in use');
  assert.deepEqual(E.homesOf(x1, 1).map((h) => h.shape), E.homesOf(x0, 1).map((h) => h.shape), 'the editor sees the same homes, wall to wall');
  assert.equal(E.wallsOf(x1, 1, E.homesOf(x1, 1)[2]?.id)?.length, walls, 'and the same walls');
  const r = E.editPlan(x1, 1, q.p, { do: 'lock', a: E.homesOf(x1, 1)[2].id, on: true });
  assert.ok(r.ok, JSON.stringify(r.reason)); q.m.planEdits = r.planEdits;
  const D2 = q.D(), used = (D) => D.masses[0].floorData[1].layout.units.filter((u) => u.roomPlan).length;
  near(D2.nia, D1.nia, 'net area after a lock'); assert.equal(D2.units, D1.units); assert.equal(used(D2), used(D1), 'the layouts stay after a lock');
  assert.ok(E.isEdited(D2.masses[0].floorData[1].layout), 'back to automatic is offered on an edited floor');
}

// view prices stay when only rooms or names change, and go with a copy of the design
{
  const q = make(true), alt = q.p.alternatives[0], D = q.D(), homes = D.masses[0].floorData.flatMap((f) => f.layout.units.map((u) => ({ key: `${q.m.id}|${f.k}|${u.id}`, open: 80, green: 0, water: 0 })));
  q.p.feasibility.premium = { floor_pct: 0, views: [{ kind: 'open', min: 50, pct: 10 }] };
  keepViews(q.p, alt, { homes });
  const income = (a) => computeDesign(q.p, a).feasibility.revenue, with10 = income(alt);
  choose(q, 'home'); q.m.name = 'Another name';
  assert.equal(viewsState(q.p, alt), 'ready'); near(income(alt), with10, 'income after a room layout');
  const copy = { id: 'b', name: 'B', masses: structuredClone(alt.masses) }; copy.masses[0].id = 'copy1';
  copyViews(q.p, alt, copy, new Map([[q.m.id, 'copy1']])); q.p.alternatives.push(copy);
  near(income(copy), with10, 'income of the copy');
  q.m.shapes = structuredClone(q.m.shapes); q.m.shapes[0].outer[0][0] -= 2;
  assert.equal(viewsState(q.p, alt), 'old', 'a changed outline still needs new views');
}

// splitting a building keeps layouts on their storeys
{
  const q = make(true); choose(q, 'floor', 2);
  const { lower, upper } = splitBuildingAtFloor(q.m, 2, 'up');
  assert.equal(lower.roomPlans, undefined); assert.deepEqual(upper.roomPlans.map((r) => r.k), [0]);
}

const cellAfter = (wb, text) => { for (const n of wb.SheetNames) for (const r of X.utils.sheet_to_json(wb.Sheets[n], { header: 1 })) if (typeof r[0] === 'string' && r[0].startsWith(text)) return r[1]; return undefined; };
const book = async (q) => { const D = q.D(), out = await toXLSX(q.p, D, q.p.alternatives[0].name); return X.read(out instanceof Blob ? new Uint8Array(await out.arrayBuffer()) : out, { type: 'array' }); };
// construction priced by elements is the same in Excel
{
  const q = make(true); for (const [k] of ELEMENT_RATE_FIELDS) q.p.feasibility[k] = 700;
  const f = feasibility(q.p, q.D()); assert.ok(f.costMethod.startsWith('elemental'), f.costMethod);
  near(cellAfter(await book(q), 'Construction from the element rates'), f.construction, 'element rates in Excel');
}
// kept and rented: parking floors pay no rent in Excel, and Compare shows the value when let
{
  const q = make(true);
  q.p.alternatives[0].masses.push(createBuilding([[15, 45], [55, 45], [55, 62], [15, 62]], { name: 'Parking', use: 'parking', floors: 2, ftf: 3.2 }));
  q.p.feasibility.appraisal = { mode: 'rent', rent_aed_m2: 1100, exit_yield_pct: 7 };
  const D = q.D(), money = appraise(q.p, D);
  assert.ok(D.nia > D.areas.inside + 1, 'the parking building has net area of its own');
  near(cellAfter(await book(q), 'Net area rented'), D.areas.inside, 'net area rented in Excel');
  const got = compareInvestmentOptions(q.p, [{ alt: q.p.alternatives[0], D }]), o = (got.options || got)[0];
  near(o.revenue, money.revenue, 'value in Compare'); assert.match(o.revenueMethod, /when let/);
}
console.log('features-together: ok');
