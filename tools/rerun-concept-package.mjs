// Re-run a Concept Package made by an older engine with this engine (identity kept, outputs and hashes produced again).
//   node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tools/rerun-concept-package.mjs <in.concept.json> <out.concept.json>
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { rerunConceptPackage, verifyConceptPackage } = await import('../web/js/concept-package.js');
const [src, dst] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: rerun-concept-package.mjs <in> <out>'); process.exit(1); }
const pkg = await rerunConceptPackage(JSON.parse(fs.readFileSync(src, 'utf8')));
const v = await verifyConceptPackage(pkg);
if (!v.ok) { console.error(JSON.stringify(v)); process.exit(2); }
fs.writeFileSync(dst, JSON.stringify(pkg));
process.stdout.write(JSON.stringify({ ok: true, engine_version: pkg.source.engine_version, rerun_from: pkg.source.rerun_from }) + '\n');
