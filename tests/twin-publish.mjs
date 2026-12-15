import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const {
  TWIN_PUBLISH_SCHEMA,
  buildTwinPublishBundle,
  validateTwinEndpoint,
  publishBundleToTwin,
} = await import('../web/js/twin-publish.js');

const p = newProject('T-053 Twin Publish Test');
const mass = {
  id: uid(),
  name: 'Tower A',
  use: 'residential',
  floors: 12,
  ftf: 3.4,
  base: 0,
  shapes: [{ outer: [[10, 10], [35, 10], [35, 35], [10, 35]], holes: [] }],
};
const alt = { id: 'alt1', name: 'Option A', kind: 'point_tower', masses: [mass] };
const D = computeDesign(p, { masses: [mass] });

// 1. Standard bundle includes KPIs, buildings, carbon, feasibility
const b1 = buildTwinPublishBundle(p, D, alt, null, { confidential: false });
assert.equal(b1.schema, TWIN_PUBLISH_SCHEMA);
assert.equal(b1.confidential, false);
assert.equal(b1.buildings.length, 1);
assert.equal(b1.buildings[0].name, 'Tower A');
assert.ok(b1.kpis.gfa_m2 > 7000);
assert.ok(b1.carbon_scorecard.embodied_tco2e > 1000);
assert.ok(b1.feasibility !== null && 'profit' in b1.feasibility);

// 2. Confidential bundle strictly strips financials
const b2 = buildTwinPublishBundle(p, D, alt, null, { confidential: true });
assert.equal(b2.confidential, true);
assert.equal(b2.feasibility, null);

// 3. Endpoint validation
assert.equal(validateTwinEndpoint('').ok, false);
assert.equal(validateTwinEndpoint('ftp://127.0.0.1:8810').ok, false);
assert.equal(validateTwinEndpoint('http://127.0.0.1:8810/api/concepts/import').ok, true);

// 4. Mock HTTP push success & error
let capturedBody = null;
const mockOk = async (url, init) => {
  capturedBody = JSON.parse(init.body);
  return { ok: true, status: 200, json: async () => ({ message: 'Imported into Twin' }) };
};
const r1 = await publishBundleToTwin('http://127.0.0.1:8810/api/concepts/import', b1, mockOk);
assert.equal(r1.ok, true);
assert.equal(r1.status, 200);
assert.equal(capturedBody.schema, TWIN_PUBLISH_SCHEMA);

const mockFail = async () => ({ ok: false, status: 500, json: async () => ({ detail: 'DB locked' }) });
const r2 = await publishBundleToTwin('http://127.0.0.1:8810/api/concepts/import', b1, mockFail);
assert.equal(r2.ok, false);
assert.equal(r2.status, 500);
assert.equal(r2.message, 'DB locked');

console.log('twin-publish tests: PASS', { gfa: b1.kpis.gfa_m2, buildings: b1.buildings.length });
