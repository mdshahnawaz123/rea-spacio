// Build a Concept Package from a saved REA Spacio project JSON file (used for 1-click Live Sync with Masterplan Twin).
//   node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tools/build-concept-package.mjs <project.json> [altId]
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { upgrade } = await import('../web/js/model.js');
const { buildConceptPackage } = await import('../web/js/concept-package.js');
const file = process.argv[2];
const wantAlt = process.argv[3] || '';
try {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const doc = raw.project ? raw : { project: raw };
  const p = upgrade(doc.project);
  const alts = (p.alternatives || []).filter((a) => (a.masses || []).length > 0);
  if (!alts.length) throw new Error('The project in REA Spacio has no design option with buildings yet.');
  const alt = (wantAlt && alts.find((a) => a.id === wantAlt || a.name === wantAlt)) || alts[0];
  const pkg = await buildConceptPackage(p, alt, { createdBy: String(doc.by || 'REA Spacio'), appVersion: 'live-sync' });
  process.stdout.write(JSON.stringify(pkg) + '\n');
  process.exit(0);
} catch (e) {
  process.stdout.write(JSON.stringify({ error: String((e && e.message) || e) }) + '\n');
  process.exit(2);
}
