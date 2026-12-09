// Concept Package v0: build, verify with the same engine, catch tampering, deterministic hashes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const LS = await import('../web/js/landscape.js');
const C = await import('../web/js/concept-package.js');

const project = newProject('Marina Tower');
project.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
project.site.context = { buildings: [{ big: 'x'.repeat(1000) }], roads: [], greens: [], waters: [] };
project.site.underlay = { image: 'data:image/png;base64,AAAA' };
const tower = createBuilding([[20, 20], [62, 20], [62, 44], [20, 44]], { name: 'Tower A', use: 'residential', floors: 12, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4.5 } });
const alt = { id: 'altB', name: 'Option B', masses: [tower], landscape: LS.emptyLandscape(), decisions: [{ at: 't', summary: 'Removing 6 floors' }] };
alt.landscape.zones.push(LS.makeZone('lawn', [[70, 10], [110, 10], [110, 40], [70, 40]]));
alt.landscape.trees.push(...LS.makeTrees([[70, 60], [110, 60]], { spacing: 8 }));
project.landscape = { rates: { lawn: 100, tree: 2000 } };

const pkg = await C.buildConceptPackage(project, alt, { createdBy: 'mohd', appVersion: 'test' });
const D = computeDesign(project, alt);

// 1. contents
assert.equal(pkg.schema, 'concept-package/0');
assert.match(pkg.package_id, /^[0-9a-f-]{36}$/);
assert.deepEqual(pkg.project, { name: 'Marina Tower', alternative_id: 'altB', alternative_name: 'Option B' });
assert.equal(pkg.inputs.project.site.context, undefined, 'map context is not in the package');
assert.equal(pkg.inputs.project.site.underlay, undefined, 'background images are not in the package');
assert.equal(pkg.outputs.totals.units, D.units);
assert.equal(pkg.outputs.totals.gfa, Math.round(D.gfa * 100) / 100);
assert.equal(pkg.outputs.parking.required, D.parking.required);
const b = pkg.outputs.buildings[0];
assert.equal(b.tag, 'B1'); assert.equal(b.storeys.length, 12); assert.equal(b.unit_list.length, D.units);
assert.match(b.unit_list[0].unit_id, /^B1-L\d{2}-U\d{3}$/);
assert.equal(new Set(b.unit_list.map((u) => u.unit_id)).size, b.unit_list.length, 'unit ids are unique');
for (const s of b.storeys.filter((x) => x.use === 'residential')) {
  const sum = b.unit_list.filter((u) => u.floor === s.index).reduce((t, u) => t + u.nia, 0);
  assert.ok(Math.abs(sum - s.nia) < 0.5, `floor ${s.index}: units ${sum} vs floor ${s.nia}`);
}
assert.ok(pkg.validation.invariants.every((i) => i.ok), JSON.stringify(pkg.validation.invariants));
assert.equal(pkg.outputs.landscape.zones[0].kind, 'lawn');
assert.equal(pkg.outputs.landscape.tree_list.length, 6);
assert.equal(pkg.finance.confidential, true);
assert.equal(pkg.finance.landscape_cost, Math.round(D.feasibility.landscapeCost));
assert.equal(pkg.decisions[0].summary, 'Removing 6 floors');
assert.match(pkg.hashes.inputs, /^[0-9a-f]{64}$/); assert.match(pkg.hashes.outputs, /^[0-9a-f]{64}$/);

// 2. round trip through JSON text: the same engine agrees
const text = JSON.stringify(pkg);
const v = await C.verifyConceptPackage(JSON.parse(text));
assert.equal(v.ok, true, JSON.stringify(v));

// 3. tampering is caught: edited figures, edited inputs
const t1 = JSON.parse(text); t1.outputs.totals.gfa += 100;
const v1 = await C.verifyConceptPackage(t1);
assert.equal(v1.ok, false); assert.equal(v1.inputs_hash_ok, true); assert.equal(v1.outputs_match, false);
const t2 = JSON.parse(text); t2.inputs.alt.masses[0].floors = 20;
const v2 = await C.verifyConceptPackage(t2);
assert.equal(v2.inputs_hash_ok, false); assert.equal(v2.ok, false);
const t3 = JSON.parse(text); t3.finance.revenue = 1;
assert.equal((await C.verifyConceptPackage(t3)).outputs_match, false, 'finance is covered by the outputs hash');
assert.equal((await C.verifyConceptPackage({ schema: 'other' })).ok, false);

// 4. deterministic: the same design gives the same hashes (ids and times differ)
const pkg2 = await C.buildConceptPackage(project, alt, { createdBy: 'someone else' });
assert.deepEqual(pkg2.hashes, pkg.hashes);
assert.notEqual(pkg2.package_id, pkg.package_id);
// canonical text ignores key order
assert.equal(C.canonical({ b: 1, a: [2, { d: 1, c: 2 }] }), C.canonical({ a: [2, { c: 2, d: 1 }], b: 1 }));

// 5. a design option without buildings cannot be sent
await assert.rejects(() => C.buildConceptPackage(project, { id: 'e', name: 'Empty', masses: [] }), /no buildings/);

// 5c. engine 3: structure, accessibility and cost-plan quantities travel with the package; amounts stay in finance
{
  const { structureScreen } = await import('../web/js/structure.js');
  const { costPlan } = await import('../web/js/submission.js');
  const St = pkg.outputs.structure, scr = structureScreen(D, project);
  assert.equal(St.buildings.length, scr.buildings.length);
  assert.deepEqual(St.buildings[0].bays, [scr.buildings[0].grid.nx, scr.buildings[0].grid.ny]);
  assert.equal(St.buildings[0].columns_in_homes, scr.buildings[0].columnsInHomes);
  assert.ok(St.source.includes('Concrete Centre'));
  assert.ok(Array.isArray(pkg.outputs.accessibility.routes) && Array.isArray(pkg.outputs.accessibility.lifts));
  const cpq = pkg.outputs.cost_plan, cp = costPlan(project, D);
  assert.equal(cpq.elements.length, 8);
  assert.equal(cpq.elements.find((e) => e.key === 'frame').quantity, cp.rows.find((r) => r.key === 'frame').quantity);
  assert.ok(!('amount' in cpq.elements[0]) && !('rate' in cpq.elements[0]), 'no money in outputs');
  assert.equal(pkg.finance.confidential, true);
  assert.equal(pkg.finance.cost_plan.of, 8);
}

// 5b. escape results and landscape performance travel with the package (engine 2), each with its method
{
  assert.equal(C.ENGINE_VERSION, 'spacio-engine/3');
  const E = pkg.outputs.escape;
  assert.equal(E.buildings.length, 1);
  const b = E.buildings[0], L = D.masses[0].floorData.filter((f) => f.use === 'residential').map((f) => f.layout);
  assert.equal(b.tag, 'B1');
  assert.equal(b.travel_m, Math.round(Math.max(...L.map((l) => l.maxTravel)) * 100) / 100, 'travel is the worst floor, as measured');
  assert.match(b.travel_method, /corridor|straight/);
  assert.equal(b.travel_ok, b.travel_m <= project.rules.max_travel + 1e-6);
  assert.equal(E.limits.max_travel_m, project.rules.max_travel);
  assert.match(E.method, /Not a fire-engineering assessment/);
  const LP = pkg.outputs.landscape.performance;
  assert.equal(LP.green_space_factor.value, Math.round(D.landscape.community.gsf * 100) / 100, 'GSF as measured');
  assert.ok(LP.green_space_factor.value > 0 && /Malm/.test(LP.green_space_factor.method));
  // trees were placed without a species: no native share is invented
  assert.equal(LP.native_trees.pct, null);
  assert.match(LP.native_trees.reason, /no tree has a species/);
  assert.equal(LP.irrigation.complete, D.landscape.planting.irrigation.complete);
  if (!LP.irrigation.complete) assert.equal(LP.irrigation.m3_per_day, null, 'no total when a rate is missing');
  assert.equal(LP.pedestrian, null, 'no pavement designed: no shade figure');
}

// 6. IFC and Excel export parity with Concept Package (buildings, unit_ids, GPS precision)
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/xlsx.full.min.js', import.meta.url), 'utf8'));
const { toIFC, toXLSX } = await import('../web/js/exports.js');
project.site.origin = { lat: 24.960882, lon: 55.150691 };
const ifc = toIFC(project, D, alt.name);
assert.ok(ifc.includes("'Tower A','B1'"), 'IFC building carries building name and canonical tag B1');
assert.ok(ifc.includes("'B1-L00-U001'"), 'IFC carries canonical unit_id B1-L00-U001');
assert.ok(ifc.includes("'Pset_SpaceCommon'"), 'IFC spaces carry Pset_SpaceCommon');
assert.match(ifc, /\(24,57,39,\d+\),\(55,9,2,\d+\)/, 'IFCSITE carries 4-part microsecond DMS coordinates');
const wb = globalThis.XLSX.read(toXLSX(project, D, alt.name, {}), { type: 'array' });
assert.ok(wb.SheetNames.includes('Units'), 'Excel export includes Masterplan Twin Units sheet');
const unitSheet = globalThis.XLSX.utils.sheet_to_json(wb.Sheets.Units);
assert.equal(unitSheet.length, D.units, 'Units sheet row count matches D.units');
assert.equal(unitSheet[0].unit_key, 'B1-L00-U001');
assert.equal(unitSheet[0].building, 'Tower A');

if (process.env.CONCEPT_SAMPLE_OUT) fs.writeFileSync(process.env.CONCEPT_SAMPLE_OUT, text); // fixture for Masterplan Twin's tests
console.log('concept-package: all tests passed');
