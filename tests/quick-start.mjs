/** Quick start: what is typed on the short form becomes the right project settings, and the right answer when nothing fits. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject, upgrade } = await import('../web/js/model.js');
const { appraise } = await import('../web/js/appraisal.js');
const Q = await import('../web/js/quick-start.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} is not ${b}`);
const form = (more = {}) => ({ ...Q.openingInput(newProject()), ...more });
const to = (more) => Q.quickStartToProject(newProject(), form(more));

// numbers as people type them
assert.deepEqual([Q.num('1,250.5'), Q.num(' 12 000 '), Q.num(''), Q.num('٣٠٠'), Q.num('-4')], [1250.5, 12000, null, 300, -4]);
assert.ok(Number.isNaN(Q.num('12m')) && Number.isNaN(Q.num('1.2.3')));

// width and depth, metres and feet
let r = to({ width: '40', depth: '50', far: '3', floors: '10', sale: '20000', cost: '5000', land: '9,000,000' });
assert.deepEqual([r.errors.length, r.area, r.project.brief.max_far, r.project.brief.target_gfa, r.project.brief.max_floors], [0, 2000, 3, 6000, 10]);
assert.deepEqual([r.project.feasibility.sale_price, r.project.feasibility.build_cost, r.project.feasibility.land_cost, r.priced], [20000, 5000, 9e6, true]);
near(to({ width: '60', depth: '100', len_unit: 'ft' }).area, 6000 * 0.09290304, 0.5, '60 x 100 ft plot');

// the same plot typed in sq ft gives the same project
const m2 = to({ plot_mode: 'area', area: '2500', gfa: '7500', sale: '21527.82', cost: '4843.76' });
const ft = to({ area_unit: 'sqft', plot_mode: 'area', area: '26909.78', gfa: '80729.3', sale: '2000', cost: '450' });
near(ft.area, m2.area, 1, 'plot area'); near(ft.project.brief.target_gfa, 7500, 1, 'GFA'); near(ft.project.brief.max_far, 3, 0.001, 'FAR from the GFA');
near(ft.project.feasibility.sale_price, 21527.82, 0.02, 'sale price'); near(ft.project.feasibility.build_cost, 4843.76, 0.02, 'building cost');
assert.equal(ft.project.display.area_unit, 'sqft', 'the report uses the same unit');
const sq = ft.project.site.plot; near(sq[1][0], sq[2][1], 1e-9, 'area alone is a square');
// the unit switch keeps the meaning
const sw = Q.switchUnit(form({ plot_mode: 'area', area: '2500', sale: '20000', mix: 'own', own: { b1: { share: '100', area: '60' } } }), 'sqft');
assert.deepEqual([sw.area, sw.sale, sw.own.b1.area], ['26910', '1858', '646']);
near(Q.quickStartToProject(newProject(), sw).project.units.mix.b1.area, 60, 0.05, 'home size after the switch');

// limits: the lower of FAR and GFA counts; what is not typed is a starting value and is listed as one
r = to({ width: '50', depth: '50', far: '4', gfa: '7500' });
assert.deepEqual([r.allowed, r.project.brief.max_far], [7500, 3]);
r = to({ width: '50', depth: '50', far: '3', floors: '40' });
assert.equal(r.project.brief.max_height, Math.ceil(4.5 + 39 * 3.2), 'an unknown height never cuts the floors that were typed');
assert.equal(to({ width: '50', depth: '50', height: '20' }).project.brief.max_floors, 5, 'floors follow a typed height');
const names = Q.startingLimits(r.limits, 'm2').map(([n]) => n);
assert.deepEqual(names, ['height', 'ground covered', 'front setback', 'side setback', 'rear setback']);

// what to build
r = to({ width: '50', depth: '50' });
assert.deepEqual([r.project.brief.retail_share, r.project.units.mix.b1.share], [0, 40]);
assert.equal(to({ width: '50', depth: '50', build: 'shops' }).project.brief.retail_share, 15);
for (const m of Object.values(Q.MIXES)) assert.equal(Object.values(m).reduce((a, b) => a + b, 0), 100);
r = to({ width: '50', depth: '50', mix: 'own', own: { b1: { share: '60', area: '70' }, b2: { share: '30' } } });
assert.match(r.errors[0].text, /90%/); assert.match(r.errors[0].field, /^own/);

// wrong or missing input is said at the field
assert.deepEqual(to({}).errors.map((e) => e.field), ['width', 'depth']);
assert.deepEqual(to({ width: '50', depth: 'abc', floors: '3.5', coverage: '140' }).errors.map((e) => e.field), ['depth', 'floors', 'coverage']);

// no price typed: none invented, not even after the project is saved and opened again
r = to({ width: '50', depth: '50', far: '2', floors: '6' });
const saved = upgrade(JSON.parse(JSON.stringify(r.project)));
assert.deepEqual([saved.feasibility.sale_price, saved.feasibility.build_cost], [null, null]);

// affection plan
const text = 'Plot No: JVC12-04\nPlot Area: 26,909.78 sq ft\nLand Use: Residential\nHeight: G+3P+8\nMax GFA: 80,729 sq ft\nMax Coverage: 55%\nFront Setback: 5 m\nSide Setback: 3 m\nRear Setback: 3 m';
let f = Q.readPapers(form({ area_unit: 'sqft' }), text, 'plan.pdf');
assert.deepEqual([f.plot_mode, f.area, f.gfa, f.floors, f.coverage, f.front], ['area', '26910', '80729', '12', '55', '5']);
assert.deepEqual([Q.sourceOf(f, 'coverage'), Q.sourceOf(f, 'far'), Q.sourceOf({ ...f, coverage: '40' }, 'coverage')], ['papers', 'start', 'typed']);
r = Q.quickStartToProject(newProject(), f);
near(r.area, 2500, 0.2, 'plot area from the papers'); near(r.allowed, 7500, 0.2, 'GFA from the papers');
assert.equal(r.project.compliance.reference, 'Affection Plan JVC12-04');
assert.equal(Q.sourceOf(Q.switchUnit(f, 'm2'), 'gfa'), 'papers', 'still from the papers after the unit switch');

// only new empty projects start with the form
const p = newProject(); assert.ok(Q.isNewEmpty(p));
assert.ok(!Q.isNewEmpty({ ...p, alternatives: [{ masses: [] }] }) && !Q.isNewEmpty({ ...p, is_demo: true }));
assert.ok(!Q.isNewEmpty({ ...p, site: { ...p.site, plot: [[0, 0], [9, 0], [9, 9]] } }));

// a small plot: real options through the app's own generator, within its limits, and an answer once prices are there
r = to({ width: '30', depth: '40', far: '2.5', floors: '7', front: '3', side: '3', rear: '3', sale: '18000', cost: '4500' });
let o = await Q.makeOptions(r.project, 'homes');
assert.ok(o.length >= 2 && o.some((x) => !x.fails.length));
assert.ok(o.every((x) => x.D.gfa <= r.allowed * 1.001 && x.D.units > 0));
assert.equal(appraise(r.project, o[0].D).status, 'ready');
for (const [k, missing] of [['build_cost', 'construction cost'], ['sale_price', /sale rate/]]) {
  const { feasibility } = await import('../web/js/feasibility.js');
  const q = { ...r.project, feasibility: { ...r.project.feasibility, [k]: null } }, a = appraise(q, { ...o[0].D, feasibility: feasibility(q, o[0].D) });
  assert.equal(a.status, 'needs_rates'); typeof missing === 'string' ? assert.deepEqual(a.missing, [missing]) : assert.match(a.missing[0], missing);
}
// one villa plot of 60 x 100 ft holds one house
r = to({ width: '60', depth: '100', len_unit: 'ft', build: 'villas', front: '3', side: '3', rear: '3' });
o = await Q.makeOptions(r.project, 'villas');
assert.deepEqual([o.length, o[0]?.D.units, o[0]?.fails.length], [1, 1, 0]);

// nothing fits: the limit that stops it, and a figure that works
r = to({ width: '20', depth: '30', far: '2', front: '13', rear: '13' });
assert.equal((await Q.makeOptions(r.project, 'homes')).length, 0);
let free = await Q.whatStops(r.project, 'homes');
assert.deepEqual(free.map((x) => x.limit), ['setbacks']);
assert.ok(free[0].brief.setback_front < 13 && r.project.brief.setback_front === 13, 'the project itself is not changed');
r = to({ width: '25', depth: '30', far: '8', floors: '30' });
o = await Q.makeOptions(r.project, 'homes');
// too many cars for the plot at the height asked: the option is lowered until its cars fit, and never says less than that
const small = r.project.brief.max_far * 25 * 30;
assert.ok(o.length && o.every((x) => x.fails.some((c) => c.rule === 'Parking provided') || (x.D.gfa < 0.6 * small && x.D.parking.provided >= x.D.parking.required)), 'too many cars for the plot');
// a design that stays short of bays (as one kept at full height would): both ways out are offered
free = await Q.whatStops(r.project, 'homes', [{ fails: [{ rule: 'Parking provided' }] }]);
assert.ok(free.some((x) => x.limit === 'far' && x.brief.max_far < 8) && free.some((x) => x.limit === 'basements'), 'less floor area or more parking levels');
console.log('quick-start: ok');
