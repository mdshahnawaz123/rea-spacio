// Planning data sheet and elemental cost plan (web/js/submission.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const S = await import('../web/js/submission.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const sq = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const project = newProject('Data sheet');
project.site.plot = sq(120, 80);
const bld = createBuilding(sq(60, 20, 20, 20), { name: 'Block A', use: 'residential', floors: 8, ftf: 3.2 });
const D = computeDesign(project, { id: 'a', name: 'Option 1', masses: [bld] });

// data sheet: values are the engine's, the brief's, or "not set"; nothing else
{
  const rows = S.projectDataSheet(project, D, 'Option 1');
  const get = (item) => rows.find((r) => r.item === item);
  ok(get('Plot area').value === Math.round(D.plotArea * 10) / 10 && get('Plot area').source.startsWith('ArchiTwin Concept'), 'plot area from the engine');
  ok(get('Gross floor area (GFA), proposed').value === Math.round(D.gfa * 10) / 10, 'GFA');
  ok(get('FAR, permitted').value === project.brief.max_far && get('FAR, permitted').source.startsWith('Brief'), 'permitted FAR from the brief');
  ok(Math.abs(get('GFA, permitted (max FAR × plot area)').value - project.brief.max_far * D.plotArea) < 0.1, 'permitted GFA = FAR × plot');
  ok(get('Address').value === 'not set' && get('Authority / approval reference').value === 'not set', 'missing values stay "not set"');
  ok(get('Homes, total').value === D.units, 'homes total');
  ok(rows.some((r) => r.section === 'Buildings' && r.item.startsWith('Block A')), 'a row per building');
  const csv = S.dataSheetCSV(rows);
  ok(csv.split('\r\n')[0] === 'Section,Item,Value,Unit,Source' && csv.split('\r\n').length === rows.length + 1, 'CSV: header plus a line per row');
}
// cost plan: quantities by element; unpriced until rates are entered; never split from the single rate
{
  const cp = S.costPlan(project, D);
  const q = Object.fromEntries(cp.rows.map((r) => [r.key, r]));
  ok(Math.abs(q.frame.quantity - D.gfa) < 0.1 && Math.abs(q.finishes.quantity - D.nia) < 0.1, 'frame = GFA, finishes = NIA');
  const facade = (2 * (60 + 20)) * (8 * 3.2);
  ok(Math.abs(cp.facadeArea - facade) < 0.5, `facade ${cp.facadeArea} m² = perimeter × height`);
  ok(Math.abs(q.windows.quantity + q.external_walls.quantity - facade) < 0.5, 'walls + glazing = facade');
  ok(Math.abs(q.windows.quantity / facade - project.units.wwr / 100) < 0.01, 'glazing share = window-to-wall ratio');
  ok(Math.abs(q.roof.quantity - 1200) < 0.1 && Math.abs(q.substructure.quantity - 1200 - (D.feasibility.basementArea || 0)) < 0.1, 'roof and substructure from the footprint');
  ok(cp.priced === 0 && cp.elementalTotal === null && cp.rows.filter((r) => r.key !== 'external_works').every((r) => r.amount === null), 'no rates: nothing priced');
  ok(q.frame.mt.join() === '02,03,04' && q.services.mt.includes('17'), 'Masterplan Twin BOQ sections attached');
  const p2 = { ...project, feasibility: { ...project.feasibility } };
  for (const [k] of S.ELEMENT_RATE_FIELDS) p2.feasibility[k] = 100;
  const cp2 = S.costPlan(p2, D);
  const expect = cp2.rows.filter((r) => r.key !== 'external_works').reduce((t, r) => t + r.quantity * 100, 0);
  ok(cp2.priced === cp2.of && Math.abs(cp2.elementalTotal - expect) < 10, `all rates 100 AED: total ${cp2.elementalTotal}`);
  ok(cp2.difference === Math.round(cp2.elementalTotal - cp2.singleRateTotal), 'difference against the single-rate figure');
  ok(Math.abs(cp2.singleRateTotal - D.gross * 4500) < 1, 'single rate = gross × build cost');
  const csv = S.costPlanCSV(cp);
  ok(csv.includes('not priced') && csv.includes('not all elements priced (0/8)'), 'CSV says what is not priced');
}
console.log(`submission: ${checks} checks passed`);
