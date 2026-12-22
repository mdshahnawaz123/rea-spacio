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
// 9. Sales pace. Defaults change nothing; unsold homes are paid in equal parts after handover
assert.deepEqual(cashFlow(x, { ...af, sold_pct: 100, sell_months: 0 }), cashFlow(x, af));
assert.deepEqual(cashFlow(x, { ...af, sold_pct: 100, sell_months: 12 }), cashFlow(x, af), 'nothing left to sell, so no extra months');
const slow = cashFlow(x, { ...a0, sold_pct: 60, sell_months: 8 });
assert.equal(slow.durationMonths, 38); near(slow.profit, 28.2);
near(slow.months.reduce((t, r) => t + r.revenue, 0), 100, 1e-9);
near(slow.months[30].revenue, 100 * 0.6 * 0.5 + (100 * 0.6 * 0.5) / 24); near(slow.months[31].revenue, 40 / 8);
near(slow.months[38].selling, 5 * 0.05, 1e-9); near(slow.months[38].soft, 0);
// interest by hand: 104 owed, nothing sold by handover (month 1), then 100 in month 2 and 100 in month 3, all borrowed at 1% a month
const late = cashFlow({ revenue: 200, construction: 0, softPct: 0, contingencyPct: 0, land: 100 }, { ...a0, pre_months: 0, build_months: 1, selling_pct: 0, debt_pct: 100, interest_pct: 12, sold_pct: 0, sell_months: 2 });
near(late.cost.interest, 1.04 + 1.0504 + (104 * 1.01 * 1.01 - 100) * 0.01);

// 10. Keep and rent: closed form, no finance
const { rentalIncome, rentAssumptions } = await import('../web/js/appraisal.js');
const inc = rentalIncome(10000, { rent_aed_m2: 1000, vacancy_pct: 5, opex_pct: 15, exit_yield_pct: 7 });
near(inc.gross, 10e6); near(inc.net, 8.075e6, 1e-4); near(inc.value, 8.075e6 / 0.07, 1e-4);
assert.equal(rentAssumptions({}).v.rent_aed_m2, null); assert.equal(rentAssumptions({}).v.exit_yield_pct, null);
assert.deepEqual(rentAssumptions({}).starting, ['Vacancy', 'Running costs']);
const RD = { plotArea: 1000, gfa: 12000, nia: 10000, feasibility: { revenue: null, construction: 40e6, missingRates: ['2 Bed'] } };
const rentP = (o = {}, feas = {}) => P({ ...feas, appraisal: { mode: 'rent', rent_aed_m2: 1000, exit_yield_pct: 7, debt_pct: 0, ...o } });
const kept = appraise(rentP(), RD), V = 8.075e6 / 0.07, build = 40e6 * 1.15;
assert.equal(kept.status, 'ready'); assert.equal(kept.verdict, 'max_price'); near(kept.revenue, V, 1e-4);
near(kept.residualLand, (V * 0.8 - build) / 1.04, 1e-3); near(kept.marginPct, 20, 1e-6);
near(kept.cost.selling, 0); near(kept.totalCost, V * 0.8, 1e-3); near(kept.yieldOnCostPct, (100 * 8.075e6) / (V * 0.8), 1e-6);
near(kept.months.at(-1).revenue, V, 1e-4); assert.ok(kept.months.slice(0, -1).every((m) => m.revenue === 0));
assert.match(verdictText(kept, 'A'), /This assumes you keep and rent it/);
assert.deepEqual(kept.startingRates.slice(-2), ['vacancy', 'running costs']);
near(appraise(rentP({}, { land_cost: 20e6 }), RD).profit, V - build - 20.8e6, 1e-3);
for (const [o, want] of [[{ rent_aed_m2: '' }, /^Rent not set\. Add the rent to/], [{ rent_aed_m2: 0 }, /Rent not set/], [{ exit_yield_pct: '' }, /Add the exit yield/], [{ vacancy_pct: 100 }, /rent above/]]) {
  const q = appraise(rentP(o), RD); assert.equal(q.status, 'needs_rates'); assert.match(verdictText(q), want);
}
assert.equal(appraise(rentP({ exit_yield_pct: '' }), RD).rent.net, 8.075e6 * 1);

// 11. Construction delay: without finance only the timing changes; with finance the land is worth less
assert.deepEqual(max.delays.map((d) => d.buildMonths), [24, 30, 36]);
near(max.delays[0].marginPct, max.marginPct, 1e-9); near(max.delays[0].irrPct, max.irrPct, 1e-9); near(max.delays[0].residualLand, max.residualLand, 1e-6);
assert.ok(max.delays[2].residualLand < max.delays[1].residualLand && max.delays[1].residualLand < max.residualLand);
assert.ok(max.delays[2].irrPct < max.delays[1].irrPct && max.delays[1].irrPct < max.irrPct);
assert.ok(kept.delays.every((d) => Math.abs(d.residualLand - kept.residualLand) < 1e-3 && Math.abs(d.marginPct - 20) < 1e-6) && kept.delays[2].irrPct < kept.delays[0].irrPct);

// 12. Cover logo: only a real PNG or JPEG of at most 300 KB
const { logoInfo, buildReport } = await import('../web/js/client-report.js');
const url = (type, bytes) => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAC0lEQVR4nGNgQAcAABIAAeRvtdkAAAAASUVORK5CYII=', 'base64');
assert.deepEqual(logoInfo(url('png', png)), { type: 'png', bytes: png.length, w: 2, h: 1 });
const jpg = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 60, 1, 1, 0x11, 0, 0xff, 0xd9];
assert.deepEqual(logoInfo(url('jpeg', jpg)), { type: 'jpeg', bytes: jpg.length, w: 60, h: 20 });
for (const bad of [null, '', 'https://example.com/a.png', url('gif', png), url('jpeg', png), url('png', jpg), url('png', Buffer.concat([png, Buffer.alloc(300 * 1024)])), `${url('png', png)}"<script>`]) assert.equal(logoInfo(bad), null);

// 13. Report: money left out means no money, rent or yield figure on any page; user text is escaped
const full = { ...RD, height: 30, storeys: 8, units: 100, keys: 0, far: 3, coverage: 40, efficiency: 0.8, footprint: 400, openSpace: 60, parking: { provided: 10, required: 10, basements: 1 }, mix: {}, masses: [], checks: [] };
const rp = { name: 'P', branding: { company: 'A & <B> Studio', logo: url('png', png) }, ...rentP({ rent_aed_m2: 1234, exit_yield_pct: 7.25, vacancy_pct: 6.5 }, { land_cost: 7654321 }), site: { plot: [] } };
const words = (r) => r.pages.join('').replace(/data:[^"]+/g, '').replace(/<[^>]*>/g, ' ');
const rows = [{ alt: { id: 'a', name: 'A' }, D: full }];
const open = buildReport(rp, rows, { hideFinance: true });
assert.ok(!/AED|rent|yield|income|profit|1,234|7\.25|6\.5|7\.7 M/i.test(words(open).replace(/Current/g, '')), words(open));
const shown = buildReport(rp, rows, {});
assert.match(words(shown), /Yield on cost/); assert.match(words(shown), /Yearly rent AED 1,234/); assert.match(words(shown), /12 months longer/);
assert.ok(shown.pages[0].includes('A &amp; &lt;B&gt; Studio') && !shown.pages[0].includes('<B>') && shown.pages[0].includes(png.toString('base64')));
console.log('appraisal.mjs: ALL PASSED');
