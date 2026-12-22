/** A villa counts as one home with its own parking; concepts stay inside the floor area ratio; an option over a limit is marked. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { subdivideVillaMasterplan } = await import('../web/js/villa-planner.js');
const { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { generateAll } = await import('../web/js/generate.js');
const { compareInvestmentOptions } = await import('../web/js/investment-compare.js');

for (const upperStepback of [0, 1]) {
  const p = newProject('Villas'); p.site.plot = [[0, 0], [120, 0], [120, 70], [0, 70]]; p.site.frontEdges = [0];
  const v = subdivideVillaMasterplan(p.site, p.brief, { mode: 'detached', upperStepback }), D = computeDesign(p, { masses: v.masses }, {});
  assert.ok(v.summary.villaCount > 3);
  assert.equal(D.units, v.summary.villaCount, 'one home per villa, on two floors');
  assert.equal(D.parking.basements, 0, 'no shared basement under houses');
  assert.ok(D.parking.provided >= v.summary.villaCount);
  assert.ok(D.nia > 0.85 * D.gfa && D.nia < D.gfa);
  assert.ok(!D.checks.some((c) => /undefined|NaN/.test(`${c.limit}${c.value}${c.note}`)));
}

for (const turn of [0, 0.5236]) for (const max_far of [2, 4.5]) {
  const p = newProject('FAR'); p.site.plot = [[0, 0], [90, 0], [90, 60], [0, 60]].map((q) => P.rot(q, [0, 0], turn));
  Object.assign(p.brief, { max_far, target_gfa: 60000, max_height: 200, max_floors: 60 });
  const { region: B } = buildable(p.site, p.brief), A = plotArea(p.site);
  for (const o of generateAll({ B, plotArea: A, brief: p.brief, roadAngle: turn })) if (o.masses.length) {
    const D = computeDesign(p, { masses: o.masses }, {});
    assert.ok(D.far <= max_far * 1.001, `${o.kind} at ${D.far} for ${max_far}`);
    assert.ok(D.far > 0.3 * max_far, `${o.kind} still uses the plot (${D.far})`);
  }
}

const row = (id, profit, checks = []) => ({ alt: { id, name: id }, D: { gfa: 1, checks, feasibility: { revenue: 100, totalCost: 100 - profit, profit, revenueStatus: 'set' } } });
const r = compareInvestmentOptions(newProject('c'), [row('over', 50, [{ group: 'Planning', rule: 'Floor area ratio', status: 'fail' }]), row('legal', 20)]);
const { renderInvestmentComparisonHTML } = await import('../web/js/investment-compare.js');
assert.ok(renderInvestmentComparisonHTML(r).includes('not allowed yet'), 'the best figure is not called best when it breaks a limit');
assert.deepEqual(r.options[0].limitsNotMet, ['Floor area ratio']);
console.log('villa-homes.mjs: ALL PASSED');
