/** Development appraisal: hand-checked totals, IRR, residual land value, sensitivity and wording. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { cashFlow, annualIrr, residualLand, appraise, appraisalAssumptions, spendShare, verdictText, appraiseOptions, APPRAISAL_DEFAULTS } = await import('../web/js/appraisal.js');
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) <= t, `${a} vs ${b}`);

// 1. Spend curve sums to 1
for (const n of [1, 7, 24]) near(Array.from({ length: n }, (_, i) => spendShare(i, n)).reduce((t, v) => t + v, 0), 1, 1e-12);

// 2. Totals by hand, no finance: 100 revenue, 40 build, 10% soft, 5% contingency, land 20 + 4%, selling 5%
const a0 = { ...APPRAISAL_DEFAULTS, debt_pct: 0 };
const x = { revenue: 100, construction: 40, softPct: 10, contingencyPct: 5, land: 20 };
const cf = cashFlow(x, a0);
near(cf.totalCost, 20 + 0.8 + 40 + 2 + 4 + 5); near(cf.profit, 28.2);
near(cf.months.reduce((t, r) => t + r.net, 0), 28.2, 1e-9);
near(cf.months.at(-1).balance, 28.2, 1e-9);
assert.equal(cf.months.length, 31); assert.equal(cf.durationMonths, 30);

// 3. Interest by hand: land 100 only, one build month, no pre-months: a shortfall of 104 for one month, half borrowed at 12%
const b = cashFlow({ revenue: 200, construction: 0, softPct: 0, contingencyPct: 0, land: 100 }, { ...a0, pre_months: 0, build_months: 1, selling_pct: 0, debt_pct: 50, interest_pct: 12 });
near(b.cost.interest, 104 * 0.5 * 0.01); near(b.peakFunding, 104);

// 4. IRR: 100 out, 112 back a year later is 12% a year; no sign change gives null
near(annualIrr([-100, ...Array(11).fill(0), 112]), 12, 1e-6);
assert.equal(annualIrr([-1, -2]), null); assert.equal(annualIrr([1, 2]), null);

// 5. Residual land: closed form without finance = (rev(1 - target - selling) - build(1 + soft + cont)) / (1 + fee)
const r0 = residualLand(x, a0);
near(r0.land, (100 * (1 - 0.2 - 0.05) - 40 * 1.15) / 1.04, 1e-6);
// with finance the land is worth less, and buying at it hits the target exactly
const af = { ...a0, debt_pct: 60, interest_pct: 9 }, rf = residualLand(x, af);
assert.ok(rf.land < r0.land); near(cashFlow({ ...x, land: rf.land }, af).profit, 20, 1e-6);
// even free land misses the target
const bad = residualLand({ ...x, construction: 90 }, a0); assert.equal(bad.reachable, false); near(bad.shortfall, 90 * 1.15 + 5 + 20 - 100, 1e-9);

// 6. appraise(): verdicts, headroom, units and sensitivity direction
const D = { plotArea: 1000, gfa: 3000, feasibility: { revenue: 100e6, construction: 40e6, missingRates: [] } };
const P = (feas) => ({ feasibility: { soft_pct: 10, contingency_pct: 5, sale_price: 15000, ...feas } });
const max = appraise(P({}), D); assert.equal(max.verdict, 'max_price'); near(max.marginPct, 20, 1e-4);
near(max.residualPerPlotM2, max.residualLand / 1000); near(max.residualPerGfaSqft, max.residualLand / (3000 * 10.7639));
const cheap = appraise(P({ land_cost: 10e6 }), D); assert.equal(cheap.verdict, 'meets_target'); assert.ok(cheap.headroom > 0 && cheap.marginPct > 20);
const dear = appraise(P({ land_cost: 40e6 }), D); assert.equal(dear.verdict, 'below_target'); assert.ok(dear.headroom < 0);
assert.equal(appraise(P({ land_cost: 90e6 }), D).verdict, 'loss');
near(max.residualLand, dear.residualLand, 1, 'the residual does not depend on the asking price');
const s = max.sensitivity, base = s[2][1]; near(base.marginPct, max.marginPct, 1e-9); near(base.residualLand, max.residualLand, 1);
assert.ok(s[0][1].marginPct < base.marginPct && s[2][3].marginPct < base.marginPct);

// 7. Missing rates never become zero, and starting values are declared
const none = appraise(P({}), { ...D, feasibility: { revenue: null, construction: 1, missingRates: ['2 Bed'] } });
assert.equal(none.status, 'needs_rates'); assert.match(verdictText(none), /sale rate for 2 Bed/);
assert.equal(appraisalAssumptions({}).untouched.length, 8);
assert.equal(appraisalAssumptions({ feasibility: { appraisal: { interest_pct: 0, pre_months: '' } } }).a.interest_pct, 0);
assert.equal(appraisalAssumptions({ feasibility: { appraisal: { build_months: -5 } } }).a.build_months, 1);

// 8. Best option = highest land price it can support
const best = appraiseOptions(P({}), [{ alt: { id: 'a', name: 'A' }, D }, { alt: { id: 'b', name: 'B' }, D: { ...D, feasibility: { revenue: 120e6, construction: 45e6, missingRates: [] } } }]);
assert.equal(best.best.id, 'b'); assert.equal(best.bestMeetsLimits, true);
// an option that breaks a planning limit is not recommended over one that meets them; missing only the target GFA is allowed
const dear2 = { ...D, feasibility: { revenue: 120e6, construction: 45e6, missingRates: [] } };
const pick = (checks) => appraiseOptions(P({}), [{ alt: { id: 'a' }, D }, { alt: { id: 'b' }, D: { ...dear2, checks } }]);
assert.equal(pick([{ group: 'Planning', rule: 'Building height', status: 'fail' }]).best.id, 'a');
assert.equal(pick([{ group: 'Planning', rule: 'Target GFA', status: 'fail' }]).best.id, 'b');
const { startingRates } = await import('../web/js/appraisal.js');
assert.deepEqual(startingRates({ feasibility: { sale_price: 12000, build_cost: 4500 } }), ['sale price', 'construction cost']);
assert.deepEqual(startingRates({ feasibility: { sale_price: null, build_cost: 5000 } }), []);
for (const r of [max, cheap, dear, appraise(P({ land_cost: 90e6 }), D)]) assert.ok(!/undefined|NaN|null/.test(verdictText(r, 'Option A')));
console.log('appraisal.mjs: ALL PASSED');
