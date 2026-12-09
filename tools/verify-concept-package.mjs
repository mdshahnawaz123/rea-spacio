// Verify a Concept Package with REA Spacio's own engine (used by Masterplan Twin on import).
//   node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tools/verify-concept-package.mjs <file.concept.json>
// Prints one JSON line: { ok, schema_ok, inputs_hash_ok, outputs_match, engine_version, differences }.
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { verifyConceptPackage } = await import('../web/js/concept-package.js');
const file = process.argv[2];
let res;
try { res = await verifyConceptPackage(JSON.parse(fs.readFileSync(file, 'utf8'))); }
catch (e) { res = { ok: false, error: String(e && e.message || e) }; }
process.stdout.write(JSON.stringify(res) + '\n');
process.exit(res.ok ? 0 : 2);
