/**
 * Area, FAR, number of homes and money: do they come out right, and the same as before?
 *
 * A. Worked out a second time here, with this file's own arithmetic (no function of the app): areas from corner points,
 *    gross area, FAR, coverage, height, count of homes, net area, bays, cost, profit, land value and IRR.
 * B. Compared with tests/fixtures/reference-results.json, for six fixed sample designs.
 *
 * When a change is MEANT to give other figures: check the new ones by hand, write the file again and say why in the commit:
 *   WRITE_REFERENCE=1 node --no-warnings --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/reference-results.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { appraise, annualIrr } = await import('../web/js/appraisal.js');
const file = new URL('./fixtures/reference-results.json', import.meta.url);

const box = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const shape = (outer, ...holes) => [{ outer, holes }];
const MIX = { studio: 20, b1: 35, b2: 30, b3: 15 };
// name, plot, [use, floors, floor height, base, shape], money
const SAMPLES = [
  ['Bar of homes', box(0, 0, 80, 50), [['residential', 8, 3.2, 0, shape(box(10, 15, 60, 20))]]],
  ['Courtyard', box(0, 0, 90, 90), [['residential', 6, 3.3, 0, shape(box(15, 15, 60, 60), box(33, 33, 24, 24))]]],
  ['Shops and tower', box(0, 0, 70, 60), [['retail', 1, 5, 0, shape(box(8, 8, 54, 44))], ['residential', 18, 3.4, 5, shape(box(20, 16, 30, 28))]]],
  ['Offices', box(0, 0, 60, 60), [['office', 9, 4, 0, shape(box(12, 14, 36, 32))]]],
  ['Hotel on a parking floor', box(0, 0, 80, 60), [['parking', 1, 3.6, 0, shape(box(6, 6, 68, 48))], ['hotel', 7, 3.6, 3.6, shape(box(10, 20, 60, 18))]]],
  ['L on a crooked plot', [[0, 0], [84, 6], [92, 60], [40, 78], [-4, 66]], [['residential', 7, 3.2, 0, shape([[12, 14], [70, 14], [70, 32], [30, 32], [30, 58], [12, 58]])]]],
];
function make([name, plot, parts]) {
  const p = newProject(name); Object.assign(p.parking, { visitor_pct: 10, visitor_asked: true });     // recorded with 10% visitor bays
  p.site.plot = plot; p.site.frontEdges = [0]; p.units.mix = { ...p.units.mix, ...Object.fromEntries(Object.keys(MIX).filter((k) => p.units.mix[k] && typeof p.units.mix[k] === 'object').map((k) => [k, { ...p.units.mix[k], pct: MIX[k] }])) };
  p.feasibility = { ...p.feasibility, build_cost: 4500, land_cost: 15e6, sale_price: 14000, sale_rates: { retail: { basis: 'per_m2', rate: 20000 }, office: { basis: 'per_m2', rate: 13000 }, hotel: { basis: 'per_unit', rate: 900000 } }, entered: { build_cost: true, sale_price: true } };
  const masses = parts.map(([use, floors, ftf, base, shapes], i) => ({ ...createBuilding(shapes[0].outer, { use, floors, ftf }), id: `m${i}`, name: `${name} ${i + 1}`, base, shapes }));
  p.alternatives = [{ id: 'a', name: 'A', masses }]; p.activeAlt = 'a';
  return p;
}
// this file's own arithmetic
const shoelace = (r) => Math.abs(r.reduce((t, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return t + x * v - u * y; }, 0)) / 2;
const areaOf = (S) => S.reduce((t, s) => t + shoelace(s.outer) - (s.holes || []).reduce((q, h) => q + shoelace(h), 0), 0);
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${what}: the app says ${a}, worked out here ${b}`);
const rel = (v) => Math.max(1e-6, Math.abs(v) * 1e-6);
const r3 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v ?? null);

const made = {};
for (const S of SAMPLES) {
  const [name, plot, parts] = S, p = make(S), D = computeDesign(p, p.alternatives[0], null), M = appraise(p, D), f = p.feasibility, say = (t) => `${name}, ${t}`;

  // areas
  const plotA = shoelace(plot), above = parts.reduce((t, [, floors, , , s]) => t + floors * areaOf(s), 0), ground = areaOf(parts[0][4]);
  near(D.plotArea, plotA, 1e-3, say('plot area')); near(D.gfa, above, 0.05, say('gross floor area')); near(D.far, above / plotA, 1e-4, say('FAR'));
  near(D.footprint, ground, 0.05, say('footprint')); near(D.coverage, (100 * ground) / plotA, 1e-3, say('coverage'));
  near(D.height, Math.max(...parts.map(([, n, h, base]) => base + n * h)), 1e-6, say('height')); assert.equal(D.storeys, parts.reduce((t, q) => t + q[1], 0), say('floors'));
  for (const u of new Set(parts.map((q) => q[0]))) near(D.gfaByUse[u], parts.filter((q) => q[0] === u).reduce((t, [, n, , , s]) => t + n * areaOf(s), 0), 0.05, say(`gross area of ${u}`));

  // homes: counted from the drawn plans, and their areas from their own corner points
  let homes = 0, net = 0; const types = {};
  for (const x of D.masses) {
    for (const fl of x.floorData) {
      const all = fl.layout.units, drawn = all.reduce((t, u) => t + areaOf(u.shape), 0);
      if (fl.use === 'residential') { homes += all.length; net += drawn; for (const u of all) types[u.type] = (types[u.type] || 0) + 1; near(fl.nia, drawn, 0.5, say(`net area of floor ${fl.k + 1}`)); }
      // no home lies outside its floor: together with cores and corridor it cannot be more than the floor
      const all3 = drawn + areaOf(fl.layout.cores || []) + areaOf(fl.layout.corridor || []);
      assert.ok(all3 <= x.area + 0.5, say(`floor ${fl.k + 1}: homes, cores and corridor (${all3.toFixed(1)}) are more than the floor (${x.area.toFixed(1)})`));
    }
  }
  assert.equal(D.units, homes, say('number of homes')); assert.equal(Object.values(D.mix).reduce((t, v) => t + v, 0), homes, say('homes by type')); for (const [k, v] of Object.entries(types)) assert.equal(D.mix[k], v, say(k));
  if (parts.every((q) => q[0] === 'residential')) near(D.nia, net, 1, say('net area'));
  assert.ok(D.nia < D.gfa, say('net area is less than gross'));

  // money, from the areas above
  assert.equal(M.status, 'ready', say(`money: ${M.missing}`));
  const build = D.feasibility.construction, soft = build * f.soft_pct / 100, spare = build * f.contingency_pct / 100;
  const base = above * f.build_cost; assert.ok(build >= base - 1, say(`construction ${build} is less than area × rate ${base}`));
  near(M.cost.construction, build, rel(build), say('construction')); near(M.cost.soft, soft, rel(soft), say('soft costs')); near(M.cost.contingency, spare, rel(spare), say('contingency'));
  if (parts.every((q) => q[0] === 'residential')) near(M.revenue, net * f.sale_price, net * f.sale_price * 1e-4, say('sales'));
  const paid = M.months.reduce((t, r) => t + r.land + r.build + r.soft + r.selling + r.interest, 0), got = M.months.reduce((t, r) => t + r.revenue, 0);
  near(M.totalCost, paid, rel(paid), say('total cost is what the months pay')); near(M.revenue, got, rel(got), say('sales are what the months receive')); near(M.profit, got - paid, rel(paid), say('profit'));
  if (M.irrPct !== null) {      // at the IRR the monthly flows are worth nothing today; a point more or less they are not
    const worth = (pct) => M.months.reduce((t, r) => t + (r.revenue - r.land - r.build - r.soft - r.selling) / (1 + pct / 100) ** (r.m / 12), 0), scale = paid * 1e-6;
    assert.ok(Math.abs(worth(M.irrPct)) < scale, say(`IRR ${M.irrPct}: the flows are worth ${worth(M.irrPct)} at that rate`)); assert.ok(worth(M.irrPct - 1) > scale && worth(M.irrPct + 1) < -scale, say('IRR is where the value changes sign'));
  }
  if (M.reachable) {      // paying exactly the land value gives exactly the target profit
    const q = appraise({ ...p, feasibility: { ...f, land_cost: M.residualLand } }, D); near(q.marginPct, M.a.target_margin_pct, 1e-4, say('profit at the land value'));
  }
  made[name] = { plotArea: D.plotArea, gfa: D.gfa, far: D.far, gia: D.gia, nia: D.nia, coverage: D.coverage, height: D.height, floors: D.storeys, homes: D.units, mix: D.mix, hotelRooms: D.keys, baysNeeded: D.parking.required, bays: D.parking.provided, basements: D.parking.basements,
    construction: build, revenue: M.revenue, totalCost: M.totalCost, profit: M.profit, marginPct: M.marginPct, irrPct: M.irrPct, landValue: M.residualLand, peakFunding: M.peakFunding, checks: D.checks.map((c) => `${c.rule}: ${c.status}`) };
}
// IRR of flows anyone can check: 100 out, 110 back after a year; 100 out, 12 yearly rates of a doubling in two years
near(annualIrr([-100, ...Array(11).fill(0), 110]), 10, 1e-6, 'IRR of 100 out and 110 back after 12 months'); near(annualIrr([-100, ...Array(23).fill(0), 200]), 100 * (Math.SQRT2 - 1), 1e-6, 'IRR of doubling in 24 months'); assert.equal(annualIrr([-5, -5]), null);

const clean = JSON.parse(JSON.stringify(made, (k, v) => r3(v)));
if (process.env.WRITE_REFERENCE) { fs.writeFileSync(file, `${JSON.stringify(clean, null, 1)}\n`); console.log('written'); process.exit(0); }
const want = JSON.parse(fs.readFileSync(file, 'utf8')), wrong = [];
for (const [n, w] of Object.entries(want)) for (const [k, v] of Object.entries(w)) {
  const g = clean[n]?.[k], same = typeof v === 'number' ? Math.abs(g - v) <= Math.max(0.002, Math.abs(v) * 1e-6) : JSON.stringify(g) === JSON.stringify(v);
  if (!same) wrong.push(`${n}, ${k}: was ${JSON.stringify(v)}, is now ${JSON.stringify(g)}`);
}
assert.deepEqual(Object.keys(clean), Object.keys(want)); assert.equal(wrong.length, 0, `figures changed:\n  ${wrong.join('\n  ')}`);
console.log(`reference-results: ${SAMPLES.length} sample designs, ${Object.values(want).reduce((t, w) => t + Object.keys(w).length, 0)} figures the same; areas, homes and money agree with a second calculation`);
