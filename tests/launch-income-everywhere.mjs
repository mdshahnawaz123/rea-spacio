// With sales launches at other prices, every screen that shows sales income shows the same figure as the Money screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { computeDesign } = await import('../web/js/metrics.js');
const { appraise } = await import('../web/js/appraisal.js');
const { compareInvestmentOptions } = await import('../web/js/investment-compare.js');
const p = JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url)));
const income = (q) => { const alt = q.alternatives[0], D = computeDesign(q, alt); return { D, money: appraise(q, D).revenue, compare: compareInvestmentOptions(q, [{ alt, D }]).options?.[0]?.revenue ?? compareInvestmentOptions(q, [{ alt, D }])[0]?.revenue }; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
const before = income(p); near(before.money, before.compare); near(before.D.feasibility.revenue, before.D.feasibility.revenueToday);
p.feasibility = { ...p.feasibility, appraisal: { ...p.feasibility?.appraisal, launches: [{ share: 60, start: 7, months: 6, price: 0 }, { share: 40, start: 18, months: 6, price: 10 }] } };
const after = income(p);
near(after.money, 1.04 * before.money); near(after.compare, after.money); near(after.D.feasibility.revenue, after.money);
near(after.D.feasibility.profit - before.D.feasibility.profit, after.money - before.money);
console.log('launch-income-everywhere: ok');
