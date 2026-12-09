// Regression test suite for Independent Residential Workflow Master Recheck findings
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { detectDXFPlots } = await import('../web/js/geo.js');
const { FloorPlanGenerator } = await import('../web/js/floor-plans.js');
const { ResidentialGenerator } = await import('../web/js/residential-generator.js');
const { ResidentialWorkflow } = await import('../web/js/residential-workflow.js');

console.log('--- TEST 1: Original Unmodified Masterplan CAD Ingestion ---');
const dxfText = fs.readFileSync(new URL('../output/parcel-review/cad-output/masterplan.dxf', import.meta.url), 'utf8');
const cadResult = detectDXFPlots(dxfText, null, { allowCurved: true });
const parcel = cadResult.candidates.find(c => c.handle === '27B348');
assert.ok(parcel, 'Candidate 27B348 must be found');
assert.equal(parcel.layer, 'MP_MSCP');
assert.ok(Math.abs(parcel.area - 37710.62) < 2.0, 'Parcel area ~37,710.62 m²');

const hatchEx = cadResult.exclusions.find(e => e.handle === '26117A');
assert.ok(hatchEx, 'HATCH 26117A exclusion must be extracted');
assert.equal(hatchEx.layer, 'MP_Utility Corridor');
assert.ok(parcel.exclusions.some(e => e.handle === '26117A'), 'HATCH exclusion attached to parcel');
console.log('PASS: Original CAD ingestion verified.');

console.log('--- TEST 2: Floor Geometry Fidelity (L-shape & Rotated) ---');
// 1. Non-convex L-shape
const lShape = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
const lLayout = FloorPlanGenerator.generateLayout({ shapes: [{ outer: lShape }] });
assert.equal(lLayout.dimensions.grossArea, 500, 'L-shape area must be reported as 500 m², not bounding box 900 m²');
assert.equal(lLayout.supported, false, 'Non-convex L-shape must reject single-spine layout');

// 2. Rotated 30m × 27m rectangle
const ang = Math.PI / 4, c = Math.cos(ang), s = Math.sin(ang);
const rotShape = [[0, 0], [30 * c, 30 * s], [30 * c - 27 * s, 30 * s + 27 * c], [-27 * s, 27 * c]];
const rotLayout = FloorPlanGenerator.generateLayout({ shapes: [{ outer: rotShape }] });
assert.equal(rotLayout.dimensions.grossArea, 810, 'Rotated rect area must be 810 m², not axis-aligned bbox 1624.1 m²');
assert.equal(rotLayout.supported, true, 'Rotated rectangular block must be supported');
assert.equal(rotLayout.dimensions.width, 30);
assert.equal(rotLayout.dimensions.depth, 27);
console.log('PASS: Floor geometry fidelity verified.');

console.log('--- TEST 3: Dynamic Unit Counts & Core Clearance ---');
for (const [w, expectedUnits] of [[18, 2], [30, 4], [70, 6]]) {
  const l = FloorPlanGenerator.generateLayout({ width: w, depth: 27, floors: 4 });
  assert.equal(l.reconciliation.homesTypical, expectedUnits);
  const svg = FloorPlanGenerator.renderSVG(l, 'typical');
  const labels = [...svg.matchAll(/HOME (\d+)/g)].map(m => m[0]);
  assert.equal(labels.length, expectedUnits, `Width ${w} must render exactly ${expectedUnits} HOME labels`);
  
  // Core clearance check
  const cY0 = (27 - l.core.corridorWidth) / 2;
  const cY1 = (27 + l.core.corridorWidth) / 2;
  assert.ok(l.core.lift1.y >= cY1 || l.core.lift1.y + l.core.lift1.h <= cY0, 'Lift1 must not block central corridor');
  assert.ok(l.core.lift2.y >= cY1 || l.core.lift2.y + l.core.lift2.h <= cY0, 'Lift2 must not block central corridor');
  assert.ok(l.core.risers.y >= cY1 || l.core.risers.y + l.core.risers.h <= cY0, 'Risers must not block central corridor');
  assert.equal(l.core.corridorObstructed, false);
}
console.log('PASS: Dynamic unit rendering and core clearance verified.');

console.log('--- TEST 4: Home Count & Floor Plan Reconciliation ---');
const genEH = ResidentialGenerator.generate(parcel.plot, {
  targetHomes: 60,
  maxFloors: 6,
  exclusions: parcel.exclusions
});
for (const opt of genEH.options) {
  let fpHomes = 0;
  for (const m of opt.masses) {
    const l = FloorPlanGenerator.generateLayout(m);
    assert.ok(l.supported, `Mass ${m.name} in ${opt.id} must be supported`);
    fpHomes += l.reconciliation.homesPerBuilding;
  }
  assert.equal(opt.counts.homes, fpHomes, `Reported homes (${opt.counts.homes}) must match floor plan sum (${fpHomes})`);
  assert.equal(opt.checks.utilityOverlap, 0, 'Utility overlap must be zero');
  assert.equal(opt.counts.parkingStatus, 'geometrically_placed', 'Parking must be geometrically placed');
}
console.log('PASS: Home count & floor plan reconciliation verified.');

console.log('--- TEST 5: Non-destructive Regeneration ---');
const dummyProject = {
  site: { plot: parcel.plot, frontEdges: [0] },
  alternatives: [
    { id: 'manual-01', name: 'Manual Scheme', masses: [] },
    { id: '02-pavilions', name: 'User Edited Pavilions', masses: [], editedByUser: true }
  ]
};
const workflow = new ResidentialWorkflow({ project: dummyProject });
workflow.currentParcel = parcel;
workflow.populateSpacioProject(genEH, false);

assert.equal(dummyProject.alternatives.find(a => a.id === 'manual-01')?.name, 'Manual Scheme', 'Manual option preserved');
assert.equal(dummyProject.alternatives.find(a => a.id === '02-pavilions')?.editedByUser, true, 'User edits preserved');
assert.ok(dummyProject.alternatives.some(a => a.id.startsWith('02-pavilions-v')), 'New generated alternative gets versioned ID');
assert.ok(dummyProject.alternatives.length > 2, 'Alternatives appended non-destructively');
console.log('PASS: Non-destructive regeneration verified.');

console.log('ALL INDEPENDENT RESIDENTIAL RECHECK TESTS PASSED SUCCESSFULLY!');
