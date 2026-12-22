import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { dominates, paretoFrontier, optimizeMassing } = await import('../web/js/massing-optimizer.js');

// 1. Pareto dominance math
const a = { id: 'a', objectives: { profit: 100, openSpace: 500, gfaFit: 0.9 } };
const b = { id: 'b', objectives: { profit: 80, openSpace: 400, gfaFit: 0.8 } };
const c = { id: 'c', objectives: { profit: 60, openSpace: 900, gfaFit: 0.7 } };
assert.equal(dominates(a, b), true, 'a dominates b');
assert.equal(dominates(b, a), false, 'b does not dominate a');
assert.equal(dominates(a, c), false, 'a and c are mutually non-dominated');
const front = paretoFrontier([a, b, c]);
assert.deepEqual(front.map((x) => x.id), ['a', 'c'], 'Pareto frontier excludes dominated b');

// 2. Full parametric sweep on default project
const p = newProject('Pareto Test');
const { region: B } = buildable(p.site, p.brief);
const ctx = { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0 };

const resProfit = optimizeMassing(p, ctx, { profitWeight: 100, openSpaceWeight: 0, gfaFitWeight: 0 });
assert.ok(resProfit.evaluatedCount >= 6, `evaluated multiple candidates (${resProfit.evaluatedCount})`);
assert.ok(resProfit.paretoCount >= 1, 'found at least 1 Pareto-optimal candidate');
assert.ok(resProfit.top.length >= 1 && resProfit.top.length <= 3, 'returns up to 3 top options');
assert.ok(resProfit.top[0].D && resProfit.top[0].D.gfa > 0, 'top option has computed D metrics');
assert.ok(resProfit.top[0].reason.includes('Pareto #1'), 'top option includes Pareto reason');

// 3. Shifting weights to Open Space changes or preserves non-dominated optimality
const resOpen = optimizeMassing(p, ctx, { profitWeight: 0, openSpaceWeight: 100, gfaFitWeight: 0 });
assert.ok(resOpen.top.length >= 1);
assert.ok(
  resOpen.top[0].objectives.openSpace >= resProfit.top[0].objectives.openSpace - 1e-3,
  'open-space weighted winner has >= open space than profit weighted winner'
);

// 4. The brief's own limits drive the sweep: designs are building-sized, and open space is square metres
const best = optimizeMassing(p, ctx, { profitWeight: 0, openSpaceWeight: 0, gfaFitWeight: 100 }).top[0];
const wanted = Math.min(p.brief.target_gfa, p.brief.max_far * ctx.plotArea);
assert.ok(best.D.gfa > 0.6 * wanted && best.D.far <= p.brief.max_far * 1.001, `GFA ${best.D.gfa} for ${wanted}`);
assert.ok(Math.abs(best.objectives.openSpace - (best.D.plotArea - best.D.footprint)) < 1e-6);
assert.ok(best.reason.includes(`${Math.round((100 * best.objectives.openSpace) / ctx.plotArea)}% open space`));

console.log('massing-optimizer tests: PASS', {
  evaluated: resProfit.evaluatedCount,
  compliant: resProfit.compliantCount,
  pareto: resProfit.paretoCount,
  topProfit: resProfit.top[0].kind,
  topOpen: resOpen.top[0].kind,
});
