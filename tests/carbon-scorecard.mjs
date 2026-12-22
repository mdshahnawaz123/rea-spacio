import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { computeCarbonScorecard, carbonScorecardCSV, CARBON_FACTORS_DEFAULT } = await import('../web/js/carbon-scorecard.js');

const p = newProject('T-052 Carbon Test');
const mass = {
  id: uid(),
  use: 'residential',
  floors: 10,
  ftf: 3.4,
  base: 0,
  shapes: [{ outer: [[10, 10], [40, 10], [40, 30], [10, 30]], holes: [] }],
};
const D = computeDesign(p, { masses: [mass] });

// 1. Without Energy / UTCI run: embodied is computed, operational & UTCI are explicitly "not run"
const c1 = computeCarbonScorecard(p, D, null);
assert.ok(c1.geometry.gfa > 5000, `GFA computed (${c1.geometry.gfa})`);
assert.ok(c1.embodied.totalTco2 > 1000, `embodied carbon computed (${c1.embodied.totalTco2} tCO2e)`);
assert.ok(c1.embodied.intensityKgM2 > 200, `embodied intensity realistic (${c1.embodied.intensityKgM2} kg/m2)`);
assert.equal(c1.operational.status, 'not run');
assert.equal(c1.operational.annualTco2, null);
assert.equal(c1.wholeLife.totalTco2, null);
assert.equal(c1.utci.status, 'not run');
assert.ok(c1.alSafat && Array.isArray(c1.alSafat.items) && c1.alSafat.items.length === 5);

// 2. With Energy + UTCI run: operational & whole-life are computed from real numbers
const c2 = computeCarbonScorecard(p, D, {
  energy: { cooling: 120, heating: 10, stale: false },
  utci: { comfortableShare: 64, shadedShare: 48, meanUtci: 24.5, shadeCooling: 3.1, stale: false },
});
assert.equal(c2.operational.status, 'computed');
// 130 kWh/m² is heat to move; the plant needs a third of that in electricity at COP 3
assert.equal(CARBON_FACTORS_DEFAULT.hvacCop, 3);
const expectedAnnualT = (c2.geometry.gfa * (130 / 3) * CARBON_FACTORS_DEFAULT.gridKgCo2PerKwh) / 1000;
assert.ok(Math.abs(c2.operational.annualTco2 - expectedAnnualT) < 0.1, 'annual operational carbon matches EUI * GFA * grid factor');
assert.ok(Math.abs(c2.wholeLife.totalTco2 - (c2.embodied.totalTco2 + c2.operational.lifeTco2)) < 0.1);
assert.equal(c2.utci.status, 'computed');
assert.equal(c2.utci.comfortableShare, 64);

// 3. CSV says "not run" for unrun studies and names the factors as assumptions (they are not read from a database)
const csv1 = carbonScorecardCSV(c1);
assert.ok(csv1.includes('Assumption (210 kg/m2)') && !csv1.includes('ICE v3.0'), 'CSV names the factors as assumptions');
assert.ok(csv1.includes('not run'), 'CSV explicitly marks unrun operational/UTCI studies');

console.log('carbon-scorecard tests: PASS', {
  gfa: Math.round(c1.geometry.gfa),
  embodiedT: Math.round(c1.embodied.totalTco2),
  intensity: Math.round(c1.embodied.intensityKgM2),
  wholeLife50T: Math.round(c2.wholeLife.totalTco2),
});
