import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildClientBoardData, buildInteractiveOptionBoardHTML } = await import('../web/js/client-board-html.js');

const p = newProject('T-054 Client Board Test');
const m1 = { id: uid(), name: 'Tower 1', use: 'residential', floors: 12, ftf: 3.4, base: 0, shapes: [{ outer: [[10,10],[35,10],[35,35],[10,35]], holes: [] }] };
const m2 = { id: uid(), name: 'Courtyard', use: 'residential', floors: 7, ftf: 3.4, base: 0, shapes: [{ outer: [[8,8],[50,8],[50,40],[8,40]], holes: [] }] };
const rows = [
  { alt: { id: 'a1', name: 'Option A — Tower', kind: 'point_tower', masses: [m1] }, D: computeDesign(p, { masses: [m1] }) },
  { alt: { id: 'a2', name: 'Option B — Courtyard', kind: 'courtyard', masses: [m2] }, D: computeDesign(p, { masses: [m2] }) },
];

// 1. Standard board includes both options and financials
const d1 = buildClientBoardData(p, rows, { hideFinancials: false });
assert.equal(d1.options.length, 2);
assert.equal(d1.hideFinancials, false);
assert.ok('profit' in d1.options[0]);
assert.ok(d1.options[0].embodiedTco2e > 0);

const html1 = buildInteractiveOptionBoardHTML(p, rows, { hideFinancials: false });
assert.ok(html1.startsWith('<!DOCTYPE html>'));
assert.ok(html1.includes('Option A — Tower') && html1.includes('Option B — Courtyard'));
assert.ok(html1.includes('Estimated Surplus'));
assert.ok(html1.includes('window.__CLIENT_BOARD__'));

// 2. Confidential board strictly omits all financial figures
const d2 = buildClientBoardData(p, rows, { hideFinancials: true });
assert.equal(d2.hideFinancials, true);
assert.equal('profit' in d2.options[0], false);
assert.equal('revenue' in d2.options[0], false);
assert.equal('totalCost' in d2.options[0], false);

const html2 = buildInteractiveOptionBoardHTML(p, rows, { hideFinancials: true });
assert.equal(html2.includes('Estimated Surplus'), false, 'no surplus row in confidential HTML');
assert.equal(html2.includes('Development Cost'), false, 'no cost row in confidential HTML');
assert.ok(html2.includes('Confidentiality mode enabled'), 'explicit confidentiality notice');

// Open space is square metres, and money nobody priced is "not set", never 0
{
  const D = { ...computeDesign(newProject('x'), { masses: [] }), plotArea: 8000, footprint: 1440, openSpace: 82, masses: [] };
  D.feasibility = { totalCost: 5e6, revenue: null, profit: null };
  const rows = [{ alt: { id: 'a', name: 'A' }, D }], d = buildClientBoardData(newProject('x'), rows).options[0];
  assert.equal(d.openSpaceM2, 6560); assert.equal(d.revenue, null);
  assert.ok(buildInteractiveOptionBoardHTML(newProject('x'), rows).includes('not set'));
}

console.log('client-board-html tests: PASS', { options: d1.options.length, htmlBytes: html1.length });
