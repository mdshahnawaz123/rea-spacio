// Validation against approved projects (web/js/validation.js, tools/validate-approved.mjs). Synthetic project only:
// real approved figures live in data/validation/ on the owner's PC and are never committed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const V = await import('../web/js/validation.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const p = newProject('Validation check');
p.alternatives = [{ id: 'a1', name: 'Option A', masses: [createBuilding([[10, 10], [70, 10], [70, 30], [10, 30]], { use: 'residential', floors: 8, ftf: 3.2 })] }];
p.activeAlt = 'a1';
const D = computeDesign(p, p.alternatives[0]);

// identical figures: everything within, every metric compared
const exact = { plot_area: D.plotArea, gfa: D.gfa, gia: D.gia, nia: D.nia, units: D.units, parking_required: D.parking.required, parking_provided: D.parking.provided,
  storeys: D.storeys, height: D.height, coverage_pct: D.coverage, far: D.far, efficiency_pct: 100 * D.efficiency, units_by_type: { ...D.mix } };
let r = V.compareToApproved(D, exact);
ok(r.total === V.METRICS.length + Object.keys(D.mix).length && r.within === r.total && !r.skipped.length, `all within (${r.within}/${r.total})`);
ok(r.rows.every((x) => Math.abs(x.diff) < 1e-9), 'zero differences');

// approved GFA 5% higher than the app: −4.8%, outside ±3%; units 2% lower: inside ±5%; storeys off by one: outside ±0
r = V.compareToApproved(D, { gfa: D.gfa * 1.05, units: Math.round(D.units / 0.98), storeys: D.storeys + 1, coverage_pct: D.coverage + 1.5 });
const g = r.rows.find((x) => x.key === 'gfa'), u = r.rows.find((x) => x.key === 'units'), s = r.rows.find((x) => x.key === 'storeys'), c = r.rows.find((x) => x.key === 'coverage_pct');
ok(Math.abs(g.pct - (100 / 1.05 - 100)) < 1e-6 && !g.within, `GFA ${g.pct.toFixed(2)}% outside`);
ok(u.within && Math.abs(u.pct) < 5, 'homes within'); ok(!s.within && s.diff === -1, 'storeys outside'); ok(c.within && Math.abs(c.diff + 1.5) < 1e-9, 'coverage in points, within ±2');
ok(r.skipped.includes('nia') && !r.rows.some((x) => x.key === 'nia'), 'missing approved figure skipped, not compared with zero');
// own tolerance per case
r = V.compareToApproved(D, { gfa: D.gfa * 1.05 }, { gfa: { pct: 6 } }); ok(r.rows[0].within, 'case tolerance used');
// unknown names listed; a type the design does not have counts as 0
r = V.compareToApproved(D, { gfa_typo: 1, units_by_type: { b4: 10 } });
ok(r.unknown.includes('gfa_typo') && r.rows[0].app === 0 && !r.rows[0].within, 'unknown listed; missing type is 0');
ok(V.compareToApproved(D, { gfa: 'n/a' }).total === 0, 'non-numeric approved figure not compared');

// summary across cases
const cases = [{ name: 'A', result: V.compareToApproved(D, { gfa: D.gfa * 1.02, units: D.units }) }, { name: 'B', result: V.compareToApproved(D, { gfa: D.gfa * 0.9 }) }, { name: 'C', error: 'no design' }];
const sm = V.summarise(cases), sg = sm.find((x) => x.key === 'gfa');
ok(sg.cases === 2 && sg.within === 1 && Math.abs(sg.maxAbsPct - (100 / 0.9 - 100)) < 1e-6, 'summary per figure');
const md = V.reportMarkdown(cases, '2026-12-08'), csv = V.reportCSV(cases);
ok(md.includes('| GFA | 2 | 1 |') && md.includes('Not compared: no design') && md.includes('**outside**'), 'markdown report');
ok(csv.split('\n')[0].startsWith('case,design,figure') && csv.trim().split('\n').length === 4, 'CSV report');

// the command-line tool on a temporary cases file
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-val-'));
fs.writeFileSync(path.join(dir, 'proj.json'), JSON.stringify({ id: 'x', version: 1, project: p }));
fs.writeFileSync(path.join(dir, 'cases.json'), JSON.stringify([
  { name: 'Synthetic tower', source: 'test', project: 'proj.json', design: 'Option A', approved: { gfa: D.gfa, units: D.units + 20 } },
  { name: 'Missing design', project: 'proj.json', design: 'Option Z', approved: { gfa: 1 } }]));
const outDir = path.join(dir, 'out');
const log = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', 'tools/validate-approved.mjs', path.join(dir, 'cases.json'), '--out', outDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
ok(/Synthetic tower \(Option A\): 1\/2 figures within tolerance/.test(log) && /Missing design: not compared \(design "Option Z" not found/.test(log), 'tool output: ' + log);
for (const f of ['report.md', 'report.csv', 'report.json']) ok(fs.existsSync(path.join(outDir, f)), f);
ok(JSON.parse(fs.readFileSync(path.join(outDir, 'report.json'), 'utf8')).summary.length === 2, 'json summary');
fs.rmSync(dir, { recursive: true, force: true });
console.log(`validation: ${n} checks passed`);
