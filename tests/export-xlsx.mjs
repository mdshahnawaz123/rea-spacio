// Excel export: column widths, formats, frozen headings, and a Feasibility sheet whose formulas give the same
// figures as the Money screen, both as exported and after the inputs are changed in the sheet. The recalculation
// uses LibreOffice; without it that part is skipped.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
globalThis.self = globalThis;
for (const f of ['clipper.js', 'xlsx.full.min.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/' + f, import.meta.url), 'utf8'));
globalThis.window = globalThis;
const { computeDesign } = await import('../web/js/metrics.js');
const { toXLSX } = await import('../web/js/exports.js');
const { feasibility } = await import('../web/js/feasibility.js');
const { appraise } = await import('../web/js/appraisal.js');
const X = globalThis.XLSX;

const sample = () => JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url), 'utf8'));
const money = (p, D) => appraise(p, D, feasibility(p, D));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio-xlsx-'));
const office = spawnSync('soffice', ['--version']).status === 0;

// rows of the Feasibility sheet by their label
const rows = (ws) => new Map(X.utils.sheet_to_json(ws, { header: 'A', blankrows: true, raw: true }).map((r, i) => [r.A, i + 1]));
function recalculated(bytes, edit) {
  const wb = X.read(bytes, { type: 'array', cellNF: true, sheetStubs: true });
  edit?.(wb.Sheets.Feasibility, rows(wb.Sheets.Feasibility));
  const file = path.join(dir, 'case.xlsx'), out = path.join(dir, 'out');
  fs.writeFileSync(file, Buffer.from(X.write(wb, { bookType: 'xlsx', type: 'array' })));
  const run = spawnSync('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'xlsx', '--outdir', out, file]);
  assert.equal(run.status, 0, String(run.stderr));
  const sheet = X.read(fs.readFileSync(path.join(out, 'case.xlsx'))).Sheets.Feasibility, at = rows(sheet);
  return (label) => sheet['B' + at.get(label)]?.v;
}
function same(value, app, label) {
  const close = (a, b) => assert.ok(Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-7), `${label}: sheet ${a}, app ${b}`);
  close(value('Sales income') ?? value('Value at completion'), app.revenue);
  close(value('Construction'), app.cost.construction);
  close(value('Land'), app.cost.land);
  close(value('Interest'), app.cost.interest);
  close(value('Total cost'), app.totalCost);
  close(value('Profit'), app.profit);
  close(value('Highest land price for the target profit'), app.residualLand);
  close(value('Profit share of income'), app.marginPct);
  if (app.irrPct !== null) assert.ok(Math.abs(value('Return a year') - app.irrPct) < 1e-3, `${label}: return ${value('Return a year')} vs ${app.irrPct}`);
}

const p = sample(), alt = p.alternatives[0], D = computeDesign(p, alt), bytes = toXLSX(p, D, alt.name, {});

// 1. layout of the workbook
const zip = X.CFB.read(new Uint8Array(bytes), { type: 'array' });
const wb = X.read(bytes, { type: 'array', cellNF: true, cellStyles: true });
wb.SheetNames.forEach((name, i) => {
  const xml = new TextDecoder().decode(new Uint8Array(X.CFB.find(zip, `/xl/worksheets/sheet${i + 1}.xml`).content));
  assert.match(xml, /<pane ySplit="1"[^>]*state="frozen"\/>/, `${name}: heading row frozen`);
  assert.ok(wb.Sheets[name]['!cols']?.length, `${name}: column widths`);
});
assert.deepEqual(wb.SheetNames.slice(0, 3), ['Summary', 'Feasibility', 'Cash flow']);
const summary = wb.Sheets.Summary, at = rows(summary);
assert.equal(summary['B' + at.get('Plot area (m²)')].z, '#,##0.0 "m²"');
assert.equal(summary['B' + at.get('Sales income (AED)')].z, '"AED" #,##0');
const feas = wb.Sheets.Feasibility;
assert.equal(feas['B' + rows(feas).get('Above-ground construction')].z, '"AED" #,##0');
assert.ok(feas['B' + rows(feas).get('Profit')].f, 'profit is a formula');
assert.equal(feas.B6.v, p.feasibility.sale_price, 'sale price is an input');

if (!office) console.log('export-xlsx: layout passed (recalculation skipped: LibreOffice not found)');
else {
  // 2. as exported
  same(recalculated(bytes), money(p, D), 'sample');
  // 3. a developer changes price, build cost, land price and sales pace in the sheet
  const q = sample();
  Object.assign(q.feasibility, { sale_price: 17000, build_cost: 5600, land_cost: 25e6, appraisal: { sold_pct: 70, sell_months: 9, interest_pct: 11 } });
  const changed = recalculated(bytes, (ws, row) => {
    ws.B6.v = 17000;
    const set = (label, v) => { const cell = ws['B' + row.get(label)]; cell.v = v; };
    set('Above-ground construction', 5600);
    set('Land price asked (0 = use the highest price that meets the target)', 25e6);
    set('Homes sold by handover', 70); set('Months to sell the rest (0 to 120)', 9); set('Interest rate', 11);
  });
  same(changed, money(q, computeDesign(q, q.alternatives[0])), 'changed inputs');
  // 4. sale prices by home type, and keep-and-rent
  for (const [label, extra] of [['prices by type', { sale_rates: { studio: { rate: 900000, basis: 'per_unit' }, b1: { rate: 16000, basis: 'per_m2' }, b2: { rate: 1900000, basis: 'per_unit' } } }],
    ['rent', { appraisal: { mode: 'rent', rent_aed_m2: 1400, exit_yield_pct: 7 } }]]) {
    const r = sample(); Object.assign(r.feasibility, extra);
    const E = computeDesign(r, r.alternatives[0]);
    same(recalculated(toXLSX(r, E, 'x', {})), money(r, E), label);
  }
  // 5. no prices: nothing is made up
  const none = sample(); none.feasibility.sale_price = null;
  const value = recalculated(toXLSX(none, computeDesign(none, none.alternatives[0]), 'x', {}));
  assert.equal(value('Total cost'), 0); assert.equal(value('Profit'), 0); assert.match(value('Enough entered to work out'), /^no/);
  console.log('export-xlsx: layout and recalculated feasibility match the app (sample, changed inputs, prices by type, rent, no price)');
}
fs.rmSync(dir, { recursive: true, force: true });
