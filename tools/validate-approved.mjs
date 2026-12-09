// Compare REA Spacio designs with approved projects.
//
//   node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tools/validate-approved.mjs [cases.json] [--out dir]
//
// cases.json (default data/validation/cases.json; data/ is never committed, so approved figures stay on this PC):
//   [{ "name": "Plot 123 tower", "source": "Approved DM drawings rev C",
//      "project": "data/projects/0123456789ab.json", "design": "Option A",
//      "approved": { "plot_area": 6450, "gfa": 22575, "nia": 17600, "units": 212, "units_by_type": { "b1": 120, "b2": 80, "b3": 12 },
//                    "parking_required": 250, "parking_provided": 262, "storeys": 22, "height": 78.5, "coverage_pct": 48, "far": 3.5, "efficiency_pct": 78 },
//      "tolerance": { "gfa": { "pct": 2 } } }]
// Writes report.md, report.csv and report.json to output/validation/<date>/ (also never committed).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
globalThis.self = globalThis;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'web/vendor/clipper.js'), 'utf8'));
const { upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const V = await import('../web/js/validation.js');

const args = process.argv.slice(2), outAt = args.indexOf('--out');
const outDir = outAt >= 0 ? args[outAt + 1] : path.join(root, 'output', 'validation', new Date().toISOString().slice(0, 10));
const file = args.find((a, i) => !a.startsWith('--') && i !== outAt + 1) || path.join(root, 'data', 'validation', 'cases.json');
if (!fs.existsSync(file)) {
  console.error(`No cases file at ${file}. Create it (see the top of tools/validate-approved.mjs or docs/VALIDATION.md).`);
  process.exit(2);
}
const cases = JSON.parse(fs.readFileSync(file, 'utf8'));
const out = [];
for (const c of Array.isArray(cases) ? cases : [cases]) {
  const rec = { name: c.name || 'Unnamed case', source: c.source || '', design: c.design || '' };
  try {
    const pf = path.isAbsolute(c.project) ? c.project : path.resolve(path.dirname(file), c.project);
    const pr = fs.existsSync(pf) ? pf : path.resolve(root, c.project);
    const doc = JSON.parse(fs.readFileSync(pr, 'utf8'));
    const project = upgrade(doc.project || doc);
    const alts = project.alternatives || [];
    const alt = c.design ? alts.find((a) => a.name === c.design || a.id === c.design) : alts.find((a) => a.id === project.activeAlt) || alts[0];
    if (!alt) throw new Error(c.design ? `design "${c.design}" not found in the project` : 'the project has no design option');
    rec.design = alt.name || alt.id;
    rec.result = V.compareToApproved(computeDesign(project, alt), c.approved || {}, c.tolerance || {});
  } catch (e) { rec.error = e.message; }
  out.push(rec);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'report.md'), V.reportMarkdown(out));
fs.writeFileSync(path.join(outDir, 'report.csv'), V.reportCSV(out));
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ cases: out, summary: V.summarise(out) }, null, 1));
for (const r of out) console.log(r.error ? `${r.name}: not compared (${r.error})` : `${r.name} (${r.design}): ${r.result.within}/${r.result.total} figures within tolerance`);
console.log(`Report: ${path.join(outDir, 'report.md')}`);
