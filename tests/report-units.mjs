/** The report in sq ft shows the same areas and prices as in m², converted, with no m² left over. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildReport } = await import('../web/js/client-report.js');
const p = newProject('Units'), alt = { id: 'a', name: 'A', masses: [{ id: 'm', name: 'Block', use: 'residential', base: 0, floors: 6, ftf: 3.2, shapes: [{ outer: [[15, 15], [87, 15], [87, 35], [15, 35]], holes: [] }] }] };
const rows = [{ alt, D: computeDesign(p, alt, {}) }], text = () => buildReport(p, rows).pages.join('').replace(/<[^>]+>/g, '|');
const m = text(); assert.ok(m.includes('8,640 m²') && !m.includes('sq ft'));
p.display.area_unit = 'sqft'; const f = text();
assert.ok(!f.includes('m²'), f.match(/.{30}m².{10}/)?.[0]);
assert.ok(f.includes('93,000 sq ft') && f.includes('AED 1,115 per sq ft'), 'GFA 8,640 m² and AED 12,000 per m² converted');
assert.ok(!/NaN|undefined/.test(f));
console.log('report-units.mjs: ALL PASSED');
