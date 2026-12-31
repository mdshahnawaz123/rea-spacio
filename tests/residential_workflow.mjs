// Comprehensive tests for Boundary-Driven Residential Design Workflow in REA Spacio
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { detectDXFPlots } = await import('../web/js/geo.js');
const { ResidentialGenerator } = await import('../web/js/residential-generator.js');
const { FloorPlanGenerator } = await import('../web/js/floor-plans.js');
const { ResidentialWorkflow } = await import('../web/js/residential-workflow.js');

const close = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, `${a} not close to ${b} (tol: ${tol})`);

console.log('--- TEST 1: DXF Curved Arc Bulge Expansion on SAMPLE-PLOT & Exclusions ---');
const ehDxfText = fs.readFileSync(new URL('../output/parcel-review/SAMPLE-PLOT-boundary.dxf', import.meta.url), 'utf8');

// Default allowCurved: false should skip curved polylines and throw if none remain
assert.throws(() => {
  const curvedPolyDxf = '0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\nPLOT\n70\n1\n10\n0\n20\n0\n42\n0.414\n10\n10\n20\n0\n10\n10\n20\n10\n10\n0\n20\n10\n0\nENDSEC\n0\nEOF\n';
  detectDXFPlots(curvedPolyDxf);
}, /curved/);

// With allowCurved: true, it successfully parses SAMPLE-PLOT and its UTILITY_CORRIDOR
const parsedEH = detectDXFPlots(ehDxfText, null, { allowCurved: true });
assert.equal(parsedEH.candidates.length, 1, 'Only one buildable parcel candidate expected');
assert.equal(parsedEH.exclusions.length, 1, 'One utility corridor exclusion expected');
assert.equal(parsedEH.units, 'm', 'Auto-detected units must be meters');

const parcelEH = parsedEH.candidates[0];
assert.equal(parcelEH.layer, 'PLOT_EH_12_M_01');
assert.equal(parcelEH.handle, '27B348', 'Preserves genuine CAD handle');
close(parcelEH.area, 37710.62, 1.0);
assert.ok(parcelEH.perimeter > 700, 'Perimeter should be > 700m');
assert.ok(parcelEH.dimensions.width > 280, 'Width should be ~292m');
assert.ok(parcelEH.dimensions.depth > 240, 'Depth should be ~253m');
assert.ok(parcelEH.validity.valid, 'Boundary must be valid');
assert.ok(parcelEH.validity.simple, 'Boundary must be simple');
assert.equal(parcelEH.validity.issues.length, 0);

// Verify attached exclusion
assert.equal(parcelEH.exclusions.length, 1);
const utilEx = parcelEH.exclusions[0];
assert.equal(utilEx.layer, 'UTILITY_CORRIDOR');
assert.equal(utilEx.handle, '27B349');
close(utilEx.area, 3777.59, 2.0);

console.log('--- TEST 2: Residential Generator on SAMPLE-PLOT with Real Utility Exclusion (R1) ---');
const genEH = ResidentialGenerator.generate(parcelEH.plot, {
  targetHomes: 60,
  maxFloors: 4,
  groundHeight: 4.0,
  typicalHeight: 3.3,
  setback: 3.0,
  exclusions: parcelEH.exclusions
});

assert.equal(genEH.options.length, 3, 'Must produce 3 genuine options');
assert.ok(genEH.utilityKnown, 'Utility corridor must be marked known');
close(P.regionArea(genEH.utility), 3777.59, 2.0);

const [optCourt, optPav, optPark] = genEH.options;

// Verify Courtyard Option
assert.equal(optCourt.id, '01-courtyard');
assert.equal(optCourt.name, 'Courtyard Living');
assert.ok(optCourt.feasible, 'Courtyard option must be feasible');
assert.ok(optCourt.counts.buildingFootprint > 1000);
assert.ok(optCourt.counts.residentialGfa > 4000);
assert.ok(optCourt.counts.homes >= 15);
assert.ok(optCourt.checks.outsideBoundary <= 0.05, 'Must stay within boundary');
assert.ok(optCourt.checks.outsideEnvelope <= 0.05, 'Must stay within setbacks');
assert.equal(optCourt.checks.utilityOverlap, 0, 'Zero overlap with real 3,778 m² utility corridor');
assert.equal(optCourt.checks.utilityStatus, 'pass');
assert.ok(optCourt.masses.length >= 1, 'Produces valid Spacio massing objects');

// Verify Garden Pavilions Option
assert.equal(optPav.id, '02-pavilions');
assert.equal(optPav.name, 'Garden Pavilions');
assert.ok(optPav.feasible, 'Pavilions option must be feasible');
assert.ok(optPav.counts.buildingFootprint > 2000);
assert.ok(optPav.counts.residentialGfa > 8000);
assert.ok(optPav.counts.homes >= 30);
assert.ok(optPav.checks.minimumBuildingSeparation >= 12.0, `Separation ${optPav.checks.minimumBuildingSeparation}m >= 12m`);
assert.ok(optPav.checks.outsideBoundary <= 0.05);
assert.ok(optPav.checks.outsideEnvelope <= 0.05);
assert.equal(optPav.checks.utilityOverlap, 0, 'Zero overlap with real utility corridor');
assert.equal(optPav.checks.utilityStatus, 'pass');
assert.ok(optPav.masses.length >= 3, 'Must have at least 3 pavilion massing blocks');

// Verify Perimeter / Parking Priority Option
assert.equal(optPark.id, '03-parking');
assert.equal(optPark.name, 'Perimeter / Parking Priority');
assert.ok(optPark.feasible, 'Perimeter option must be feasible');
assert.ok(optPark.counts.parkingBays > 100, 'Maximized surface parking');
assert.ok(optPark.counts.residentialGfa > 6000);
assert.ok(optPark.checks.outsideBoundary <= 0.05);
assert.ok(optPark.checks.outsideEnvelope <= 0.05);
assert.equal(optPark.checks.utilityOverlap, 0, 'Zero overlap with real utility corridor');
assert.equal(optPark.checks.utilityStatus, 'pass');

console.log('--- TEST 3: Small Site (55 × 25 m) & Truthful Parking Capacity (R4) ---');
const smallPlotRing = [[0, 0], [55, 0], [55, 25], [0, 25]];
const genSmall = ResidentialGenerator.generate(smallPlotRing, {
  targetHomes: 10,
  maxFloors: 4,
  setback: 2.0
});

for (const o of genSmall.options) {
  // On a 55x25m (1375 m²) site, parking bays must never falsely claim 60 bays!
  assert.ok(o.counts.parkingBays <= 25, `Small site parking (${o.counts.parkingBays}) must be realistic (<= 25 bays)`);
  assert.ok(o.counts.accessibleBays + o.counts.evBays <= o.counts.parkingBays, 'Accessible + EV bays cannot exceed total bays');
  assert.ok(o.checks.outsideBoundary <= 0.05, 'Must not place amenities outside site');
  assert.ok(o.checks.outsideEnvelope <= 0.05, 'Must not place amenities outside envelope');
}

console.log('--- TEST 4: Dynamic Floor Plan Layout Fitted to Buildings (R2, R3) ---');
// 1. Pavilion Block (30m × 27m, 4 storeys): 3 ground + 3×4 upper = 15 homes
const layout4 = FloorPlanGenerator.generateLayout({ width: 30, depth: 27, floors: 4, name: 'Pavilion 1' });
assert.ok(layout4.supported, '30x27m block must be supported');
assert.equal(layout4.dimensions.width, 30);
assert.equal(layout4.dimensions.depth, 27);
assert.equal(layout4.floors, 4);
assert.equal(layout4.reconciliation.homesGround, 3);
assert.equal(layout4.reconciliation.homesTypical, 4);
assert.equal(layout4.reconciliation.homesPerBuilding, 15);

// 2. Six-storey brief on same block: 3 ground + 5×4 upper = 23 homes (NOT hard-coded 15)
const layout6 = FloorPlanGenerator.generateLayout({ width: 30, depth: 27, floors: 6, name: 'Pavilion 1' });
assert.equal(layout6.reconciliation.homesTypical, 4);
assert.equal(layout6.reconciliation.homesPerBuilding, 23, 'Must dynamically scale with storeys (23 homes for 6 floors)');

// 3. Narrow unsupported shape (< 14m × 10m) must be rejected cleanly
const layoutNarrow = FloorPlanGenerator.generateLayout({ width: 10, depth: 8, floors: 4 });
assert.equal(layoutNarrow.supported, false, 'Narrow building must be rejected');
assert.ok(layoutNarrow.reason.includes('too narrow'), 'Must state why footprint is unsupported');

// 4. Verify no false civil defense verification claims
const svgTypical = FloorPlanGenerator.renderSVG(layout4, 'typical');
assert.ok(!svgTypical.includes('Escape travel distances verified against civil defense code'), 'Must NOT claim code verification');
assert.ok(svgTypical.includes('civil'), 'Must note civil defense review is required');
assert.ok(layout4.connectivity.maxTravelDistanceM > 0, 'Measured travel distance must be positive');

console.log('--- TEST 5: Direct Launch & Application State Synchronization (R6, R7) ---');
let switchedId = null;
let undoPushed = false;
let committed = false;

const dummyProject = {
  site: { plot: parcelEH.plot[0].outer, cadReference: { layer: 'PLOT_EH_12_M_01' } },
  alternatives: [{ id: 'alt_orig', name: 'Original Design', masses: [] }]
};

const wf = new ResidentialWorkflow({
  project: dummyProject,
  activeAltId: 'alt_orig',
  switchAlt: (id) => { switchedId = id; dummyProject.activeAlt = id; },
  pushUndo: () => { undoPushed = true; },
  commit: () => { committed = true; },
  toast: () => {},
  markDirty: () => {},
  refresh: () => {}
});

// Launch direct
wf.start(parcelEH);
wf.generateOptions({ targetHomes: 60, maxFloors: 4, setback: 3.0 });

// Verify state preservation and non-destructive alternative addition
assert.ok(undoPushed, 'Must push undo snapshot before project mutation');
assert.ok(dummyProject.alternatives.some(a => a.id === 'alt_orig'), 'Original alternatives must be preserved');
assert.ok(dummyProject.alternatives.length >= 4, 'Must have appended 3 new alternatives');
assert.ok(dummyProject.residentialWorkflow, 'Must persist residentialWorkflow metadata');
assert.equal(dummyProject.residentialWorkflow.parcel.handle, '27B348');
assert.ok(switchedId, 'Must call switchAlt to synchronize active alternative');
assert.equal(dummyProject.activeAlt, switchedId);

console.log('ALL RESIDENTIAL WORKFLOW COMPREHENSIVE TESTS PASSED SUCCESSFULLY!');
