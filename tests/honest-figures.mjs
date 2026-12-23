/** One construction cost, failed checks in plain words, bedrooms as sold, the area ledger and built-up area as input. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign, designHash } = await import('../web/js/metrics.js');
const { feasibility, elementRates } = await import('../web/js/feasibility.js');
const { ELEMENT_RATE_FIELDS, costPlan } = await import('../web/js/submission.js');
const { appraise, appraiseOptions, startingRates } = await import('../web/js/appraisal.js');
const { compareInvestmentOptions, investmentComparisonSheets } = await import('../web/js/investment-compare.js');
const { failedInWords, BEDROOM_RULE } = await import('../web/js/check-words.js');
const { homeBedrooms, floorBedrooms } = await import('../web/js/home-rooms.js');
const { roomsForLayout } = await import('../web/js/apartment-rooms.js');
const { DETAIL_DEFAULTS, buildingParts } = await import('../web/js/parametric.js');
const { failCount } = await import('../web/js/checks.js');
const Q = await import('../web/js/quick-start.js');
const near = (a, b, t, m = '') => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} is not ${b}`);
const sample = upgrade(JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url), 'utf8'))), alt = sample.alternatives[0];

// 1. all element rates entered: the design, a price typed on the Money screen and the comparison give one cost
const priced = structuredClone(sample);
for (const [k] of ELEMENT_RATE_FIELDS) priced.feasibility[k] = 1000;
const D = computeDesign(priced, alt), again = feasibility(priced, D), cp = costPlan(priced, D);
assert.ok(elementRates(priced).used); assert.match(D.feasibility.costMethod, /elemental/);
near(D.feasibility.construction, cp.elementalTotal + D.feasibility.surfaceParkingCost + D.feasibility.landscapeCost, 1, 'elements plus external works');
assert.equal(again.construction, D.feasibility.construction); assert.equal(again.totalCost, D.feasibility.totalCost);
assert.equal(appraise(priced, D, again).cost.construction, D.feasibility.construction, 'the land value rests on the same cost');
assert.equal(compareInvestmentOptions(priced, [{ alt, D, scorecard: { unitPremiumMap: new Map() } }]).options[0].construction, D.feasibility.construction, 'also with view premiums');
assert.ok(!startingRates({ feasibility: priced.feasibility }).includes('construction cost'));
delete priced.feasibility.rate_roof;
assert.match(feasibility(priced, D).costMethod, /incomplete: 7\/8/); assert.equal(feasibility(priced, D).construction, feasibility(sample, D).construction, 'an unfinished list is not used');

// 2. best never breaks a planning or escape limit; every failed check is said, and never "none" beside a red dot
const c = (group, rule, limit, value, more = {}) => ({ group, rule, limit, value, status: 'fail', ok: false, ...more });
const stairs = c('Fire & escape', 'Distance between stairs', '≥ 1/3 of the floor diagonal', '8.6 m (needs 17 m)'), cols = c('Structure', 'Columns clear of the homes', 'none standing inside a home', '7 columns inside homes');
const beds = c('Homes', BEDROOM_RULE, 'every home', '24 of 104 homes short of a bedroom');
const row = (id, revenue, checks) => ({ alt: { id, name: id }, D: { plotArea: 1000, gfa: 3000, nia: 2500, checks, feasibility: { revenue, construction: 40e6, totalCost: 60e6, profit: revenue - 60e6, revenueStatus: 'set', missingRates: [] } } });
const p0 = { feasibility: { sale_price: 1, build_cost: 1 } };
let a = appraiseOptions(p0, [row('rich', 150e6, [stairs, cols]), row('safe', 100e6, [cols])]);
assert.deepEqual([a.best.id, a.bestMeetsLimits, a.options[0].blocking.length, a.options[0].fails.length], ['safe', true, 1, 0]);
assert.deepEqual(a.options[0].notMet.map((x) => [x.blocking, x.text]), [[true, 'Stairs too close together: 8.6 m apart, 17 m needed'], [false, 'Columns standing inside homes: 7']]);
a = appraiseOptions(p0, [row('rich', 150e6, [stairs])]); assert.equal(a.bestMeetsLimits, false, 'a design with unsafe stairs is never "best"');
assert.equal(appraiseOptions(p0, [row('sold wrong', 150e6, [beds]), row('true', 100e6, [])]).best.id, 'true', 'income from bedrooms that are not there does not win');
const cmp = compareInvestmentOptions(newProject(), [row('rich', 150e6, [stairs, cols])]);
assert.deepEqual(cmp.options[0].limitsNotMet, ['Distance between stairs']);
assert.match(investmentComparisonSheets(cmp).summary.at(-1).at(-1), /Stairs too close.*Columns standing/);
for (const [checks, text] of [[c('Parking', 'Parking provided', '56 bays required', '65 bays (5 basement levels)', { facts: { levels: 5, max: 3, provided: 65, required: 56 } }), 'Parking needs 5 basement levels, 3 at most'],
  [c('Fire & escape', 'Dead-end corridor', '≤ 15 m', '23.5 m'), 'Dead-end corridor too long: 23.5 m, 15 m at most'], [c('Planning', 'Building height', '≤ 1,040 m', '1,050.5 m'), 'Too high: 1,050.5 m, 1,040 m at most'],
  [c('X', 'constructor', 'yes', 'no'), 'constructor: no. Needed: yes']]) assert.equal(failedInWords({ checks: [checks] })[0].text, text);

a = appraiseOptions(p0, [row('sold wrong', 150e6, [beds])]); assert.deepEqual([a.bestMeetsLimits, a.bestSound], [true, false], 'and is not called best');

// 3. bedrooms: the quick count is the room planner's own answer, home by home, and is one of the checks
for (const o of sample.alternatives) {
  const d = computeDesign(sample, o), L = d.masses.find((x) => x.m.use === 'residential' && x.floorData.length > 1).floorData[1].layout, full = roomsForLayout(L).units;
  assert.deepEqual(floorBedrooms(L).map((h) => [h.id, h.drawn]), full.map((u) => [u.id, u.rooms.filter((r) => r.kind === 'bedroom').length]), o.name);
  const line = d.checks.find((k) => k.rule === BEDROOM_RULE), H = homeBedrooms(d);
  assert.equal(H.homes, d.units); assert.equal(line.status, H.short ? 'fail' : 'ok'); assert.equal(failedInWords(d).length, failCount(d.checks));
}
const sliver = (type) => ({ units: [{ id: 1, type, shape: [{ outer: [[0, 0], [6, 0], [6, 8], [0, 8]], holes: [] }], area: 48 }], corridor: [{ outer: [[-9, -2], [9, -2], [9, 0], [-9, 0]], holes: [] }], cores: [] });
const one = homeBedrooms({ masses: [{ m: {}, floorData: [{ use: 'residential', layout: sliver('b3') }] }] });
assert.deepEqual([one.homes, one.short], [1, 1], 'a 48 m² home sold as 3 bed is caught');
assert.equal(homeBedrooms({ masses: [{ m: {}, floorData: [{ use: 'residential', layout: sliver('studio') }] }] }).short, 0);

// 4. area ledger by hand: 20 x 10 m, 1 parking floor + 3 floors of homes with drawn balconies
const box = { id: 'x', use: 'residential', floors: 4, ftf: 3.2, base: 0, shapes: [{ outer: [[10, 10], [30, 10], [30, 20], [10, 20]], holes: [] }], floorOverrides: { 0: { use: 'parking' } }, details: { ...DETAIL_DEFAULTS, ground_height: 3.2 } };
const p1 = newProject(); let E = computeDesign(p1, { masses: [box] }), A = E.areas;
const drawn = buildingParts(box).balconies.reduce((t, b) => t + b.w * b.d, 0);
near(A.gfa, 600, 0.01, 'GFA without the parking floor'); near(A.parking, 200, 0.01, 'parking floor'); assert.ok(drawn > 0); near(A.balconies, drawn, 1e-6, 'balconies');
near(A.bua, 800 + drawn + A.basement, 0.01, 'built-up area'); const inside = E.masses[0].floorData.slice(1).reduce((t, f) => t + f.nia, 0); near(A.sellable, inside + A.homeBalconies, 0.01, 'sellable');
{ const kept = { ...p1, feasibility: { ...p1.feasibility, appraisal: { mode: 'rent', rent_aed_m2: 1000, exit_yield_pct: 7 } } }; near(appraise(kept, E).rent.gross, 1000 * inside, 0.1, 'no rent from the parking floor'); } assert.ok(A.sellable < A.gfa + drawn);
near(A.counted, E.gfa, 1e-9, 'what the brief counts');
box.details.balconies = false; A = computeDesign(p1, { masses: [box] }).areas; assert.equal(A.balconies, 0); assert.match(A.notes.join(), /No balconies/);

// 5. a built-up area is turned into GFA; GFA stays the default
const form = (more) => ({ ...Q.openingInput(newProject()), width: '50', depth: '50', ...more }), to = (more) => Q.quickStartToProject(newProject(), form(more));
assert.equal(to({ gfa: '10000' }).project.brief.target_gfa, 10000);
const b = to({ gfa: '10000', area_kind: 'bua' }), share = b.limits.gfa.share;
assert.ok(share > 0.5 && share < 0.85, `share ${share}`); near(b.project.brief.target_gfa, 10000 * share, 1, 'GFA'); assert.equal(b.limits.gfa.bua, 10000);
near(to({ gfa: '10000', area_kind: 'bua', bua_share: '60' }).project.brief.target_gfa, 6000, 0.1, 'own share');
near(to({ gfa: '10000', area_kind: 'bua', build: 'villas' }).limits.gfa.share, 1 / 1.08, 1e-9, 'villas: balconies only');
assert.deepEqual(to({ gfa: '10000', area_kind: 'bua', bua_share: '200' }).errors.map((e) => e.field), ['bua_share']);
near(to({ area_unit: 'sqft', width: '50', gfa: String(10000 / Q.SQFT), area_kind: 'bua' }).project.brief.target_gfa, 10000 * share, 2, 'same in sq ft');
// by hand: every home 100 m² with 1 bay, no visitors: 0.85/100 x 32 = 0.272 parking, 0.08 balconies
const hand = newProject(); Object.assign(hand.parking, { b1: 1, visitor_pct: 0 });
near(Q.builtUpShare(hand, form({ mix: 'own', own: { b1: { share: '100', area: '100' } } })), 1 / 1.352, 1e-9, 'share by hand');
assert.equal(Q.readPapers(form({ area_kind: 'bua' }), 'Max GFA: 5,000 m2', 'x').area_kind, 'gfa', 'papers give GFA');

// 6. hiding the inner walls in 3D changes no home, no area and no analysis state
const m = structuredClone(alt.masses); for (const k of m) k.details = { ...DETAIL_DEFAULTS, ground_height: k.ftf, ...k.details, spaces: true };
const on = computeDesign(sample, { masses: m }), h1 = designHash(sample, { masses: m }); for (const k of m) k.details.spaces = false;
const off = computeDesign(sample, { masses: m });
assert.ok(on.units > 0); assert.deepEqual([off.units, off.nia, off.gfa, off.mix], [on.units, on.nia, on.gfa, on.mix]); assert.equal(designHash(sample, { masses: m }), h1);
console.log('honest-figures.mjs: ALL PASSED');
