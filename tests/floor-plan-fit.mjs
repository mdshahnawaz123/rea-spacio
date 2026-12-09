// Best-fit test for typical floor plans (web/js/floor-plan-fit.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { fitBuilding, fitDesign, applyFit, measureLayout, FIT_DEPTHS, FIT_WEIGHTS } = await import('../web/js/floor-plan-fit.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };

const project = newProject('Fit');
project.site.plot = [[0, 0], [160, 0], [160, 120], [0, 120]];
const slab = createBuilding([[20, 20], [92, 20], [92, 41], [20, 41]], { name: 'Slab', use: 'residential', floors: 8, ftf: 3.2 });
const tower = createBuilding([[100, 60], [130, 60], [130, 90], [100, 90]], { name: 'Tower', use: 'residential', floors: 20, ftf: 3.2 });
const office = createBuilding([[20, 70], [70, 70], [70, 100], [20, 100]], { name: 'Office', use: 'office', floors: 6, ftf: 3.8 });
const shop = createBuilding([[100, 20], [130, 20], [130, 40], [100, 40]], { name: 'Shop', use: 'retail', floors: 1, ftf: 4.5 });

// 1. the score, by hand: 80 m² of homes on a 100 m² plate, mix 50/50 wanted, 3 of 4 homes are type A (75/25),
//    one home outside its size range: 80 − 0.5 × 25 − 0.2 × 25 = 62.5
{
  const mix = { a: { share: 50, area: 20 }, b: { share: 50, area: 20 } };
  const unit = (type, area) => ({ type, area });
  const L = { units: [unit('a', 20), unit('a', 20), unit('a', 20), unit('b', 40)], gross: 100, nia: 80, maxTravel: 20, cores: [{}], core: { stairs: 2, lifts: 1, service: 0 }, mix: { a: 3, b: 1 }, depth: 9 };
  const r = measureLayout(L, mix, { max_travel: 30 }, 'residential');
  near(r.eff, 0.8, 1e-9, 'efficiency'); near(r.mixDev, 25, 1e-9, 'mix deviation'); eq(r.outside, 1, 'one home outside its size range (40 m² > 27 m²)');
  near(r.score, 80 - FIT_WEIGHTS.mix * 25 - FIT_WEIGHTS.size * 25, 1e-9, 'score');
  ok(r.travelOK && r.works, 'escape distance met');
  ok(!measureLayout({ ...L, maxTravel: 31 }, mix, { max_travel: 30 }, 'residential').travelOK, '31 m > 30 m fails');
  ok(!measureLayout({ ...L, cores: [], maxTravel: Infinity }, mix, { max_travel: 30 }, 'residential').works, 'no core: the plan does not work');
}

// 2. one building: every depth is really generated and measured; the best is the top of the stated order
{
  const before = JSON.stringify(slab);
  const f = fitBuilding(slab, project);
  eq(JSON.stringify(slab), before, 'the building is not changed by testing');
  eq(f.key, 'unit_depth', 'homes: depth is the variable');
  ok(FIT_DEPTHS.residential.every((d) => f.rows.some((r) => r.value === d)) && f.rows.some((r) => r.value === project.units.unit_depth), 'all depths and the current one tested');
  ok(f.rows.filter((r) => r.works).length >= 3, 'several depths give a working plan');
  ok(new Set(f.rows.map((r) => `${r.homes}|${r.eff.toFixed(3)}`)).size >= 3, 'depths give different plans');
  const best = f.rows[f.best];
  ok(best.works && f.rows.every((r) => !(r.works && r.travelOK) || !best.travelOK || r.score <= best.score + 1e-6), `best score ${best.score.toFixed(1)} at ${best.value} m`);
  ok(f.rows.every((r) => r.eff > 0 ? r.eff < 1 : true) && best.eff > 0.6, `efficiency ${(100 * best.eff).toFixed(0)}% is a real ratio`);
  ok(best.score >= f.rows[f.currentRow].score - 1e-6, 'never worse than the current setting');
  eq(f.order[0], f.best, 'order starts with the best');
  // a plan that misses the escape distance is ranked below one that meets it, whatever its score
  const strict = { ...project, rules: { ...project.rules, max_travel: Math.min(...f.rows.filter((r) => r.works).map((r) => r.travel)) + 0.01 } };
  const fs2 = fitBuilding(slab, strict);
  const firstFail = fs2.order.findIndex((i) => !fs2.rows[i].travelOK), lastPass = fs2.order.map((i) => fs2.rows[i].travelOK).lastIndexOf(true);
  ok(firstFail === -1 || lastPass < firstFail, 'escape distance outranks score');
}

// 3. the whole design: offices use office depth, shops and hand-drawn core plans are skipped with the reason
{
  const masses = [slab, tower, office, shop];
  const fit = fitDesign(masses, project);
  eq(fit.buildings.map((b) => [b.name, b.key]), [['Slab', 'unit_depth'], ['Tower', 'unit_depth'], ['Office', 'office_depth']], 'three buildings tested');
  eq(fit.skipped.map((s) => s.name), ['Shop'], 'shop skipped'); ok(fit.skipped[0].why.includes('retail'), 'with the reason');
  ok(fit.best.nia >= fit.now.nia * 0.98 && fit.best.homes > 0, `homes now ${fit.now.homes}, best ${fit.best.homes}`);
  eq(fitBuilding({ ...slab, corePlan: { cores: [], routes: [] } }, project), null, 'a hand-drawn core plan is never overridden');

  // 4. apply: each building keeps its own depth; the design figures then match the tested rows
  const alt = { id: 'a', name: 'A', masses: JSON.parse(JSON.stringify(masses)) };
  const n = applyFit(alt.masses, fit);
  eq(n, 3, 'three buildings updated');
  const s2 = alt.masses.find((m) => m.name === 'Slab'), t2 = alt.masses.find((m) => m.name === 'Tower');
  eq(s2.planFit.unit_depth, fit.buildings[0].rows[fit.buildings[0].best].value, 'slab depth stored on the slab');
  eq(t2.planFit.unit_depth, fit.buildings[1].rows[fit.buildings[1].best].value, 'tower depth stored on the tower');
  ok(s2.details.spaces && t2.details.spaces, 'plans switched on');
  eq(alt.masses.find((m) => m.name === 'Shop').planFit, undefined, 'shop untouched');
  eq(project.units.unit_depth, 9, 'the project default is not changed');
  const D = computeDesign(project, alt);
  const dm = D.masses.find((x) => x.m.name === 'Slab');
  const typ = (dm.floorData ? dm.floorData[1].layout : dm.layout);
  eq(typ.units.length, fit.buildings[0].rows[fit.buildings[0].best].homes, 'the design shows the same number of homes per floor as the test');
  // the user's own choice wins over the best
  const alt2 = { masses: JSON.parse(JSON.stringify(masses)) };
  applyFit(alt2.masses, fit, { [slab.id]: 7.5 });
  eq(alt2.masses[0].planFit.unit_depth, 7.5, 'chosen depth used');
  // same input, same answer
  eq(JSON.stringify(fitDesign(masses, project)), JSON.stringify(fit), 'deterministic');
}
console.log(`floor-plan-fit: ${checks} checks passed`);
