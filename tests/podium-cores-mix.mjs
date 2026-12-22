/** Findings of the blind test against built Dubai blocks: cores through a podium, concept ranking, real courtyards, unit mix, parking rates. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts } = await import('../web/js/generate.js');
const layout = await import('../web/js/layout.js');
const { fitDesign } = await import('../web/js/floor-plan-fit.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const R = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const mass = (id, use, floors, base, outer, more = {}) => ({ id, name: id, use, floors, ftf: 3.5, base, shapes: [{ outer, holes: [] }], ...more });
const project = (plot = R(-20, -20, 100, 100)) => { const p = newProject('t'); p.site.plot = plot; return p; };
const check = (D, rule) => D.checks.find((c) => c.rule === rule);
const missing = (above, below) => P.regionArea(P.difference(above, below));

// 1 + 2. the tower's cores stand at the same place in the podium, whatever its use, and in the basement
const podium = R(0, 0, 40, 40), tower = R(5, 6, 30, 28);
for (const use of ['retail', 'office', 'residential', 'parking']) {
  const D = computeDesign(project(), { masses: [mass('podium', use, 2, 0, podium), mass('tower', 'residential', 10, 7, tower)] }, {});
  const [a, b] = D.masses, cores = b.layout.cores;
  assert.ok(P.regionArea(cores) > 40, `${use}: the tower has a core`);
  for (const f of a.floorData) assert.ok(missing(cores, f.layout.cores) < 0.1, `${use} podium: the tower core runs through (${missing(cores, f.layout.cores).toFixed(1)} m² missing)`);
  assert.equal(check(D, 'Cores run through to the ground')?.status, 'ok', use);
  assert.ok(D.checks.filter((c) => c.rule === 'Basement core reservation').every((c) => c.status === 'ok'), `${use}: basement core reservation`);
  assert.ok(D.parking.layout.bays.length && D.parking.layout.bays.every((b) => P.regionArea(P.intersect([b], cores)) < 0.05), `${use}: no basement bay stands in the core`);
  if (use === 'residential') {
    const L = a.layout;
    assert.equal(L.homesWithoutCorridorDoor.length, 0, 'podium homes open off the corridor');
    assert.ok(P.regionArea(P.intersect(P.unionAll(L.units.map((u) => u.shape)), cores)) < 0.1, 'podium homes keep clear of the tower core');
  }
}
// three on top of each other: the chain is followed to the ground; two towers on one podium: both cores come down
{
  const D = computeDesign(project(), { masses: [mass('car park', 'parking', 2, 0, podium), mass('shops', 'retail', 1, 7, podium), mass('tower', 'residential', 8, 10.5, tower)] }, {});
  assert.ok(missing(D.masses[2].layout.cores, D.masses[0].layout.cores) < 0.1, 'car park below the shops carries the tower core');
  const T = computeDesign(project(), { masses: [mass('podium', 'retail', 1, 0, R(0, 0, 70, 30)), mass('t1', 'residential', 8, 3.5, R(0, 0, 28, 28)), mass('t2', 'residential', 8, 3.5, R(42, 0, 28, 28))] }, {});
  for (const k of [1, 2]) assert.ok(missing(T.masses[k].layout.cores, T.masses[0].layout.cores) < 0.1, `tower ${k} of two`);
}
// a podium drawn by hand without that core stays as drawn, and the check says so
{
  const D = computeDesign(project(), { masses: [mass('podium', 'retail', 1, 0, podium, { details: { ...DETAIL_DEFAULTS, ground_height: 3.5, cores: false } }), mass('tower', 'residential', 8, 3.5, tower)] }, {});
  assert.equal(check(D, 'Cores run through to the ground')?.status, 'fail', 'a missing core below is reported');
  assert.equal(D.checks.filter((c) => c.rule === 'Basement core reservation' && c.status === 'fail').length, 2);
}
// a tower on the ground alone is as before: nothing about stacked cores
assert.equal(check(computeDesign(project(), { masses: [mass('tower', 'residential', 8, 0, tower)] }, {}), 'Cores run through to the ground'), undefined);
// the best-fit test measures the podium with the tower's core in it
{
  const p = project(), masses = [mass('podium', 'residential', 2, 0, podium), mass('tower', 'residential', 10, 7, tower)];
  const row = fitDesign(masses, p).buildings[0], D = computeDesign(p, { masses: [{ ...masses[0], planFit: { unit_depth: 9 }, details: { ...DETAIL_DEFAULTS, ground_height: 3.5, spaces: true } }, masses[1]] }, {});
  assert.ok(Math.abs(row.rows[row.currentRow].nia - D.masses[0].floorData[1].nia) < 0.5, 'same plan in the test and in the design');
}

// 3 + 4. concepts
const concepts = (plot, brief, rules = {}) => {
  const p = project(plot); Object.assign(p.brief, brief); Object.assign(p.rules, rules);
  const { region: B } = buildable(p.site, p.brief), ctx = { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0 }, all = generateAll(ctx);
  return { p, all, picks: selectThreeConcepts(all, { ...ctx, project: p }) };
};
const LIMITS = (D) => D.checks.filter((c) => c.status === 'fail' && ((c.group === 'Planning' && c.rule !== 'Target GFA') || c.group === 'Site' || c.rule === 'Parking provided'));
{
  const { p, picks, all } = concepts(R(0, 0, 55, 55), { target_gfa: 36000, max_far: 12, max_floors: 35, max_height: 140, res_share: 100, retail_share: 0 });
  const broken = picks.map((o) => LIMITS(computeDesign(p, { masses: o.masses }, {})).length);
  assert.deepEqual(broken, [...broken].sort((a, b) => a - b), `options inside the limits come first (${broken})`);
  const compliant = all.filter((o) => o.masses.length && !LIMITS(computeDesign(p, { masses: o.masses }, {})).length);
  assert.ok(compliant.length && !broken[0], 'the first concept meets the limits when one can');
  picks.forEach((o, i) => assert.equal(/breaks/.test(o.reason), broken[i] > 0, `the reason names a broken limit: ${o.reason}`));
}
{
  const { picks } = concepts(R(0, 0, 55, 55), { target_gfa: 36000, max_far: 12, max_floors: 35, max_height: 140, res_share: 100, retail_share: 0 }, { max_basements: 0 });
  assert.ok(picks.every((o) => /no option meets every limit/.test(o.reason) && /basement level/.test(o.reason)), 'said plainly when none meets the limits');
}
for (const side of [34, 37, 48, 55, 60, 70, 110]) {
  const { all } = concepts(R(0, 0, side, side), { target_gfa: side * side * 3, max_far: 4, max_floors: 20 });
  const c = all.find((o) => o.kind === 'courtyard');
  for (const m of c.masses) assert.ok(m.shapes.some((s) => (s.holes || []).some((h) => P.regionArea(P.offset([{ outer: P.ccw(h), holes: [] }], -2.9)) > 0)), `${side} m plot: a courtyard has an open court`);
  if (!c.masses.length) assert.match(c.notes.join(' '), /No courtyard/);
}

// 5. unit mix: the built homes follow the asked shares
const target = { studio: 15, b1: 40, b2: 35, b3: 10 };
const plates = { slab: [72, 20], short: [40, 20], bar: [46, 20], block: [40, 28], t30: [30, 30], t33: [33.5, 26.8], t42: [42, 24], t36: [35.7, 28.5], t25: [25, 25], t39: [38.8, 38.8] };
let sum = 0;
for (const [name, [w, h]] of Object.entries(plates)) {
  const D = computeDesign(project(R(-50, -50, 300, 300)), { masses: [mass(name, 'residential', 10, 0, R(0, 0, w, h))] }, {});
  const dev = Object.entries(target).reduce((t, [k, v]) => t + Math.abs(100 * (D.mix[k] || 0) / D.units - v), 0) / 2;
  sum += dev;
  assert.ok(dev <= 20, `${name}: mix ${dev.toFixed(1)} points from the asked one`);
  assert.equal(D.masses[0].layout.homesWithoutCorridorDoor.length, 0, `${name}: every home opens off the corridor`);
}
assert.ok(sum / Object.keys(plates).length < 9, `mean mix deviation ${(sum / Object.keys(plates).length).toFixed(1)} points`);
{
  const mix = newProject('m').units.mix, homes = [40, 55, 60, 62, 78, 100, 102, 104, 106, 130].map((area) => ({ area })), t = layout.assignTypes(homes, mix);
  assert.equal(t.filter((k) => k === 'b3').length, 1); assert.ok(t.filter((k) => k === 'b2').length <= 4);
  assert.equal(layout.assignTypes([{ area: 300 }], mix)[0], 'b3', 'a home outside every size range gets the nearest type');
  for (const [i, k] of t.entries()) assert.ok(homes[i].area >= 0.75 * mix[k].area && homes[i].area <= 1.35 * mix[k].area, 'inside the size range of its type');
}

// 6. parking: Dubai Building Code 2021 Table B.13; saved projects keep their own rates; the visitor share is added once
{
  const p = project(), { studio, b1, b2, b3, b4, office_m2_per_bay, retail_m2_per_bay } = p.parking;
  assert.deepEqual([studio, b1, b2, b3, b4, office_m2_per_bay, retail_m2_per_bay], [1, 1, 1, 2, 2, 50, 70]);
  const D = computeDesign(p, { masses: [mass('t', 'residential', 10, 0, tower)] }, {});
  assert.equal(D.parking.required, Math.ceil((D.units + (D.mix.b3 || 0)) * 1.1));
  const old = upgrade({ name: 'old', parking: { studio: 0.5, b2: 1.5, b4: 2.5 } });
  assert.deepEqual([old.parking.studio, old.parking.b2, old.parking.b4], [0.5, 1.5, 2.5]);
}
// A tower of a few homes that meets the limits does not come before real buildings that miss one
{
  const { selectThreeConcepts: pick } = await import('../web/js/generate.js');
  const box = (w, floors) => [{ id: 'm' + w, use: 'residential', floors, ftf: 3.2, base: 0, shapes: [{ outer: [[0, 0], [w, 0], [w, 20], [0, 20]], holes: [] }] }];
  const got = pick([{ kind: 'point_tower', name: 'T', masses: box(8, 4) }, { kind: 'slabs', name: 'S', masses: box(32, 12) }], { plotArea: 1200, brief: { max_coverage: 50, max_far: 6 } });
  assert.equal(got[0].kind, 'slabs'); assert.match(got[0].reason, /site coverage/); assert.ok(!/no option/.test(got[1]?.reason || ''));
}
console.log('podium-cores-mix.mjs: ALL PASSED');
