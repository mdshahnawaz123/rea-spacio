// Targets and the option finder: judging, saved projects unchanged, options inside limits first, figures equal to a design's, keeping buildings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { readTargets, judge, designFigures, againstTargets, TARGET_KEYS } = await import('../web/js/targets.js');
const { findOptions, candidates, keptWithStack, roomLeft, signature, measuredOn, rankOptions } = await import('../web/js/option-finder.js');
const { sortOptions, filterOptions } = await import('../web/js/option-finder-panel.js');
const { pickCompared } = await import('../web/js/shell.js');
const { massPicture } = await import('../web/js/mass-picture.js');
const { appraise } = await import('../web/js/appraisal.js');
const { failCount } = await import('../web/js/checks.js');
const P = await import('../web/js/poly.js');

// judging
assert.equal(judge('homes', 100, 100), 'met'); assert.equal(judge('homes', 96, 100), 'close'); assert.equal(judge('homes', 94, 100), 'missed');
assert.equal(judge('height', 40, 40), 'met'); assert.equal(judge('height', 41, 40), 'close'); assert.equal(judge('height', 43, 40), 'missed');
assert.equal(judge('mix_b1', 43, 40), 'met'); assert.equal(judge('mix_b1', 33, 40), 'close'); assert.equal(judge('mix_b1', 49, 40), 'missed');
assert.equal(judge('avg_home', 82, 80), 'met'); assert.equal(judge('avg_home', 75, 80), 'close');
assert.equal(judge('parking_spare', -4, 0), 'close'); assert.equal(judge('parking_spare', 0, 0), 'met');
assert.equal(judge('irr', null, 15), 'unknown', 'a missing figure is not a miss');
assert.deepEqual(readTargets({ targets: { homes: 50, irr: 'x', height: Infinity, coverage: 400, other: 3, gfa: null } }), { homes: 50 }, 'only sound numbers count');
for (const t of [undefined, null, [], 'x']) assert.deepEqual(readTargets({ targets: t }), {});

// a project without targets is untouched, and targets never change a figure
const p = newProject('Finder');
Object.assign(p.site, { plot: [[0, 0], [90, 0], [90, 60], [0, 60]], frontEdges: [0] });
Object.assign(p.brief, { target_gfa: 13500, max_far: 2.5, max_floors: 14, max_height: 48, res_share: 100, retail_share: 0 });
assert.equal('targets' in upgrade(structuredClone(p)), false, 'nothing is added to a saved project');
const box = (id, x, w, floors, base = 0) => ({ id, name: id, use: 'residential', floors, ftf: 3.2, base, autoBase: base > 0, shapes: [{ outer: [[x, 8], [x + w, 8], [x + w, 28], [x, 28]], holes: [] }] });
const masses = [box('low', 6, 28, 3), box('high', 8, 24, 3, 9.6), box('east', 50, 30, 5)];
const plainNumbers = (D) => JSON.stringify([D.gfa, D.nia, D.units, D.parking.provided, D.feasibility, D.checks]);
const base = computeDesign(p, { masses }, {});
assert.equal(plainNumbers(computeDesign({ ...p, targets: { homes: 1, height: 5, land_value: 1 } }, { masses }, {})), plainNumbers(base));
assert.equal(upgrade(structuredClone({ ...p, targets: { homes: 80 } })).targets.homes, 80, 'targets are kept');

// the figures are the ones Money and the checks show
const f = designFigures(p, base), r = appraise(p, base);
assert.equal(f.land_value, r.residualLand); assert.equal(f.irr, r.irrPct); assert.equal(f.profit, r.profit); assert.equal(f.failed, failCount(base.checks)); assert.equal(f.sellable, base.areas.sellable);
assert.equal(f.profit_pct, null, 'no land price: the profit share would only repeat the target profit');
const bought = { ...p, feasibility: { ...p.feasibility, land_cost: 1e7 } };
assert.equal(designFigures(bought, base).profit_pct, appraise(bought, base).marginPct);
assert.equal(designFigures(p, computeDesign(p, { masses: [] }, {})).land_value, null, 'an empty design has no money figures');
for (const k of TARGET_KEYS) assert.ok(k in f, k);

// stacks stay together; the limits left are what the kept part does not use
assert.deepEqual(keptWithStack(masses, ['high']).map((m) => m.id), ['low', 'high']);
assert.deepEqual(keptWithStack(masses, ['low']).map((m) => m.id), ['low', 'high']);
const kept = keptWithStack(masses, ['high']), room = roomLeft(p, kept), before = JSON.stringify(masses);
assert.ok(Math.abs(room.brief.target_gfa - (13500 - 28 * 20 * 3 - 24 * 20 * 3)) < 1); assert.ok(room.brief.max_coverage < p.brief.max_coverage);
assert.ok(P.regionArea(P.intersect(room.B, P.offset(kept[0].shapes, p.rules.min_separation))) < 0.1, 'the free ground keeps the distance between buildings');
assert.equal(roomLeft(p, []).brief.target_gfa, p.brief.target_gfa);

// candidates: many, all different, of the types asked for
const all = candidates(p, null, []);
assert.ok(all.length >= 15, `${all.length} different shapes`); assert.equal(new Set(all.map((o) => o.sig)).size, all.length); assert.ok(new Set(all.map((o) => o.kind)).size >= 4);
assert.ok(candidates(p, ['slabs'], []).every((o) => o.kind === 'slabs'));

// a search beside a kept building: progress, order of work, figures
const steps = [], out = await findOptions({ project: p, kinds: ['slabs', 'point_tower'], keep: kept, count: 3 }, (e) => steps.push(e.step));
assert.equal(out.options.length, 3); assert.equal(steps.filter((s) => s === 'full').length, 3, 'only the options offered are set out in full'); assert.equal(steps[0], 'drawn');
for (const o of out.options) {
  const same = o.masses.filter((m) => o.keptIds.includes(m.id));
  assert.deepEqual(same.map((m) => [m.shapes, m.floors, m.base]), kept.map((m) => [m.shapes, m.floors, m.base]), 'kept buildings are exactly as they were');
  assert.ok(o.masses.length > same.length);
  const again = designFigures(p, computeDesign(JSON.parse(JSON.stringify(p)), { masses: JSON.parse(JSON.stringify(o.masses)) }, {}));
  assert.deepEqual(o.figures, again, 'the same figures once it is a saved design');
  assert.ok(o.figures.far <= p.brief.max_far + 0.01 && o.figures.coverage <= p.brief.max_coverage + 0.1, 'kept and new together stay inside the limits');
  assert.match(massPicture(p.site.plot, o.masses, o.keptIds), /^<svg.*<\/svg>$/); assert.ok(!/NaN/.test(massPicture(p.site.plot, o.masses)));
}
assert.equal(JSON.stringify(masses), before, 'the design it started from is untouched');
const seen = out.options.map((o) => o.sig), more = await findOptions({ project: p, kinds: ['slabs', 'point_tower'], keep: kept, count: 1, skip: seen });
assert.ok(more.options.every((o) => !seen.includes(o.sig)), 'nothing is set out twice');
assert.ok(seen.includes(signature(out.options[0].masses)), 'an added option is known again by its shape');
let asked = 0; const halted = await findOptions({ project: p, kinds: ['slabs'], count: 6 }, () => {}, () => ++asked > 3);
assert.ok(halted.options.length < 6, 'it can be stopped');
assert.equal((await findOptions({ project: { ...p, brief: { ...p.brief, max_coverage: 2 } }, kinds: ['slabs'], keep: kept, count: 2 })).options.length, 0, 'no room left: no option, no error');

// ranking, sorting and filtering
const opt = (id, land, blocking, met = 0) => ({ id, kind: 'slabs', figures: { land_value: land, blocking, homes: land, sellable: 1, irr: id === 'c' ? null : land }, against: { set: 2, met, close: 0 } });
const L = [opt('broken', 900, 1, 2), opt('a', 100, 0), opt('b', 50, 0, 2), opt('c', 70, 0)];
const ids = (x) => x.map((o) => o.id).join();
assert.equal(ids([...L].sort(rankOptions)), 'b,a,c,broken');
assert.equal(ids(sortOptions(L, { by: 'homes', dir: 'desc' })), 'a,c,b,broken', 'an option that breaks a limit is never first');
assert.equal(ids(sortOptions(L, { by: 'homes', dir: 'asc' })), 'b,c,a,broken');
assert.equal(ids(sortOptions(L, { by: 'irr', dir: 'asc' })), 'b,a,c,broken', 'missing figures after the others');
assert.equal(ids(filterOptions(L, { ranges: { homes: { min: 60, max: 100 } } })), 'a,c'); assert.equal(ids(filterOptions(L, { limits: true })), 'a,b,c'); assert.equal(ids(filterOptions(L, { ranges: { irr: { min: 0 } } })), 'broken,a,b');
assert.equal(againstTargets({ homes: 60 }, { homes: 70 }).met, 1);

// out of date when the plot, limits or homes change; not when a price or a target does
const key = measuredOn(p);
assert.equal(measuredOn({ ...p, targets: { homes: 3 }, feasibility: { ...p.feasibility, sale_price: 1 } }), key);
assert.notEqual(measuredOn({ ...p, brief: { ...p.brief, max_far: 2 } }), key); assert.notEqual(measuredOn({ ...p, feasibility: { ...p.feasibility, wall_pct: 9 } }), key);

// the comparison strip takes any number of designs
assert.deepEqual(pickCompared(['a', 'b', 'c', 'd', 'e'], 'e'), ['a', 'b', 'c', 'd', 'e']);
assert.deepEqual(pickCompared(['a', 'b', 'c', 'd', 'e'], 'e', ['c', 'a', 'gone']), ['a', 'c', 'e'], 'the design in view is always there');
console.log(`option-finder: ok, ${all.length} shapes for the test plot`);
