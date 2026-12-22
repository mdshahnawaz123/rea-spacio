/** Office settings carry an office's own numbers and nothing about the plot; a cleared sale price stays cleared after reload. */
import assert from 'node:assert/strict';
const { officeSettings, applyOfficeSettings } = await import('../web/js/project-tools.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const a = newProject('A'), b = newProject('B');
Object.assign(a.feasibility, { sale_price: 19000, land_cost: 5e6, appraisal: { interest_pct: 6 } }); a.brief.setback_front = 9; a.brief.max_far = 7; a.parking.b2 = 1; a.units.mix.b1.area = 70;
b.feasibility.land_cost = 111;
const s = JSON.parse(JSON.stringify(officeSettings(a)));
assert.ok(!JSON.stringify(s).includes('land_cost') && !('max_far' in s.brief));
applyOfficeSettings(b, s);
assert.deepEqual([b.feasibility.sale_price, b.feasibility.land_cost, b.feasibility.appraisal.interest_pct, b.brief.setback_front, b.brief.max_far, b.parking.b2, b.units.mix.b1.area], [19000, 111, 6, 9, 4.5, 1, 70]);
assert.deepEqual(b.site, newProject('B').site);
b.feasibility.appraisal.interest_pct = 1; assert.equal(s.feasibility.appraisal.interest_pct, 6, 'a copy, not a shared object');
assert.throws(() => applyOfficeSettings(newProject('C'), null), /No office settings/);
const c = newProject('C'); c.feasibility.sale_price = null;
assert.equal(upgrade(JSON.parse(JSON.stringify(c))).feasibility.sale_price, null);
console.log('project-tools.mjs: ALL PASSED');
