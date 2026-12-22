import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { FloorPlanGenerator: F } = await import('../web/js/floor-plans.js');
const { ResidentialGenerator: G } = await import('../web/js/residential-generator.js');
const { toIFC, toOBJ } = await import('../web/js/exports.js');
const { buildingSchedule } = await import('../web/js/schedule.js');

console.log('=== RUNNING COMPREHENSIVE RELEASE BLOCKERS REGRESSION SUITE ===');

// --- 1. APARTMENT POLYGON NON-OVERLAP & REAL RESERVATIONS ---
console.log('1. Verifying apartment polygon non-overlap & core/corridor reservations...');
const project = newProject('Release Blocker Verification');
const mass = {
  id: 'block-30x27',
  name: 'Residential Block A',
  use: 'residential',
  layoutEngine: 'schematic',   // a residential-workflow building: schematic 2/4/6-home plan
  floors: 4,
  ftf: 3.2,
  base: 0,
  shapes: [{ outer: [[10, 20], [40, 20], [40, 47], [10, 47]], holes: [] }]
};

const D = computeDesign(project, { masses: [mass] });
const typical = D.masses[0].floorData[1];

// Assert typical floor has 4 distinct units
assert.equal(typical.layout.units.length, 4, 'Must have 4 units on typical floor');

// Assert no unit duplicates the 810 m2 footprint
for (const u of typical.layout.units) {
  const area = P.regionArea(u.shape);
  assert.ok(area < 250, `Unit ${u.id} area (${area}) must be realistic individual apartment, NOT 810`);
  assert.ok(area > 120, `Unit ${u.id} area (${area}) must be substantial apartment`);
  assert.ok(Math.abs(u.area - area) < 0.5, `Unit declared area (${u.area}) matches polygon area (${area})`);
}

// Assert zero pairwise overlap between any two units
for (let i = 0; i < typical.layout.units.length; i++) {
  for (let j = i + 1; j < typical.layout.units.length; j++) {
    const uA = typical.layout.units[i];
    const uB = typical.layout.units[j];
    const overlap = P.regionArea(P.intersect(uA.shape, uB.shape));
    assert.ok(overlap < 0.01, `Overlap between ${uA.id} and ${uB.id} must be 0, got ${overlap}`);
  }
}

// Assert units, cores and corridors fit inside floor plate
for (const u of typical.layout.units) {
  const outside = P.regionArea(P.difference(u.shape, mass.shapes));
  assert.ok(outside < 0.05, `Unit ${u.id} must be completely inside floor plate`);
}
assert.ok(P.regionArea(P.difference(typical.layout.cores, mass.shapes)) < 0.05, 'Cores must fit inside floor plate');
assert.ok(P.regionArea(P.difference(typical.layout.corridor, mass.shapes)) < 0.05, 'Corridor must fit inside floor plate');

// Assert cores and corridor are non-zero and non-overlapping
assert.ok(P.regionArea(typical.layout.cores) > 80, 'Cores must be reserved (> 80 m²)');
assert.ok(P.regionArea(typical.layout.corridor) > 30, 'Corridor must be reserved (> 30 m²)');
assert.ok(P.regionArea(P.intersect(typical.layout.cores, typical.layout.corridor)) < 0.01, 'Core and corridor must not overlap');

// --- 2. SCHEDULE & VIEWER RECONCILIATION ---
console.log('2. Verifying schedule, viewer and metrics reconciliation...');
const sched = buildingSchedule(D);
assert.equal(sched.totals.homes, 15, 'Schedule must report 15 homes');
assert.equal(D.units, 15, 'Main metrics must report 15 homes');
const viewerLayout = F.generateLayout(mass);
assert.equal(viewerLayout.reconciliation.homesPerBuilding, 15, 'Viewer reconciliation must report 15 homes');

// --- 3. IFC EXPORT USES REAL UNIT, CORE & CORRIDOR SPACES ---
console.log('3. Verifying IFC export geometry...');
const ifcContent = toIFC(project, D, 'Test Building');
assert.ok(ifcContent.includes("IFCSPACE"), 'IFC must contain IFCSPACE entities');
assert.ok(ifcContent.includes("'Core'"), 'IFC must export Core spaces');
assert.ok(ifcContent.includes("'Corridor'"), 'IFC must export Corridor spaces');

// Count distinct space entities
const homeSpaces = (ifcContent.match(/IFCSPACE\([^,]+,[^,]+,'2 Bed/g) || []).length +
                   (ifcContent.match(/IFCSPACE\([^,]+,[^,]+,'3 Bed/g) || []).length;
assert.equal(homeSpaces, 15, `IFC must contain exactly 15 apartment spaces, found ${homeSpaces}`);

// --- 4. CANONICAL UNIT TYPES & PARKING RATE SENSITIVITY ---
console.log('4. Verifying canonical unit types and parking sensitivity...');
const initialParkingReq = D.parking.required;
// (8 b2 × 1 + 7 b3 × 2) × 1.10 = 24.2. It was 29 with the app's own 1.5 bays per 2-bed; Dubai Building Code 2021 Table B.13 asks for 1.
assert.equal(initialParkingReq, 25, `Initial parking required should be 25, got ${initialParkingReq}`);

// Alter b2 and b3 rates:
project.parking.b2 = 9;
project.parking.b3 = 12;
const DChanged = computeDesign(project, { masses: [mass] });
assert.equal(DChanged.parking.required, 172, '15 homes (8 b2, 7 b3) at rates 9 and 12 + 10% visitor must equal 172');

// Legitimate zero rate:
project.parking.b2 = 0;
project.parking.b3 = 10;
const DZero = computeDesign(project, { masses: [mass] });
assert.equal(DZero.parking.required, 77, 'Zero rate on b2 must compute (8*0 + 7*10)*1.10 = 77');

// --- 5. PARKING REVALIDATION AFTER EDITS ---
console.log('5. Verifying parking revalidation after geometry edits...');
const input = JSON.parse(fs.readFileSync(new URL('../output/parcel-review/concept-input.json', import.meta.url)));
const generated = G.generate(input.plot, { targetHomes: 10, maxFloors: 6, exclusions: [{ plot: input.utility }] });
const opt = generated.options[0];
const initialBays = opt.parkingLayout.bays;
assert.ok(initialBays > 0, 'Generated option must have initial surface bays');
assert.equal(opt.parkingLayout.status, 'geometrically_placed');

const projGen = newProject('Parking Revalidation Test');
projGen.site.plot = input.plot;
projGen.site.exclusions = [{ plot: input.utility }];
const DGen1 = computeDesign(projGen, opt);
assert.equal(DGen1.parking.surfaceBays, initialBays, 'Initial computeDesign reflects generated surface bays');

// Now simulate an edit: place a new building directly over half the parking stalls
const parkingPts = opt.parkingLayout.stalls.flatMap(s => P.regionPts(s.poly || s));
const pBox = P.bbox(parkingPts);
const encroachingBuilding = {
  id: 'encroach',
  name: 'Encroaching Building',
  use: 'office',
  floors: 2,
  ftf: 3.5,
  base: 0,
  shapes: [{
    outer: [
      [(pBox.x0 + pBox.x1) / 2, pBox.y0 - 5],
      [pBox.x1 + 10, pBox.y0 - 5],
      [pBox.x1 + 10, pBox.y1 + 5],
      [(pBox.x0 + pBox.x1) / 2, pBox.y1 + 5]
    ],
    holes: []
  }]
};

const editedAlt = structuredClone(opt);
editedAlt.masses.push(encroachingBuilding);

const DGen2 = computeDesign(projGen, editedAlt);
console.log(`Surviving bays after encroaching building placed on parking: ${DGen2.parking.surfaceBays} (was ${initialBays})`);
assert.ok(DGen2.parking.surfaceBays < initialBays, 'Surface bays must be reduced when building encroaches on stalls');
assert.equal(DGen2.parking.surfaceStatus, 'edited_revalidated', 'Parking status must be marked edited_revalidated');
// the saved stalls must survive: computing figures never deletes design data
assert.equal(editedAlt.parkingLayout.stalls.length, opt.parkingLayout.stalls.length, 'Saved stalls must not be deleted by a figures calculation');
editedAlt.masses.pop();
const DGen3 = computeDesign(projGen, editedAlt);
assert.equal(DGen3.parking.surfaceBays, initialBays, 'Moving the building away again must bring every stall back');

// Test unverified cached counts (without stalls geometry) are rejected:
const fakeCachedAlt = {
  ...opt,
  parkingLayout: { bays: 999 } // No stalls geometry!
};
const DFake = computeDesign(projGen, fakeCachedAlt);
assert.equal(DFake.parking.surfaceBays, 0, 'Cached parking bays without stall geometry must be rejected (0 bays)');
assert.equal(DFake.parking.surfaceStatus, 'estimated_unverified', 'Cached counts without geometry must be marked estimated_unverified');

// --- 6. UNSUPPORTED FOOTPRINTS ---
console.log('6. Verifying unsupported footprints produce 0 units...');
const notchedFootprint = [[0,0],[30,0],[30,22],[25,22],[25,27],[0,27]];
const notchedMass = {
  id: 'notched',
  name: 'Notched Block',
  use: 'residential',
  floors: 4,
  ftf: 3.2,
  base: 0,
  shapes: [{ outer: notchedFootprint, holes: [] }]
};
// the schematic rectangle generator must refuse it rather than draw a rectangle over the notch ...
assert.equal(F.generateLayout(notchedMass).supported, false, 'Schematic generator must refuse a notched footprint');
// ... and the figures then come from the general engine: real homes inside the notched plate, no fake polygons
const DNotched = computeDesign(project, { masses: [{ ...notchedMass, layoutEngine: 'schematic' }] });
const nl = DNotched.masses[0].floorData[1].layout;
assert.ok(DNotched.units > 0 && nl.units.length > 0, 'Notched footprint must still get real homes from the general engine');
for (const u of nl.units) assert.ok(P.regionArea(P.difference(u.shape, notchedMass.shapes)) < 0.05, 'Homes must stay inside the notched plate');


// --- 7. PARKING MARKUP CANNOT CREATE PAGE ELEMENTS ---
console.log('7. Verifying parking markup injection protection...');
import { spawnSync } from 'node:child_process';
const serverCheck = spawnSync('python', ['-c', `from server import _validate_project_document
err = _validate_project_document({"parking": {"layout_angle": "<img src=x onerror=alert(1)>"}})
assert err is not None and "finite number" in err
err2 = _validate_project_document({"parking": {"layout_style": "<script>alert(1)</script>"}})
assert err2 is not None and "invalid characters" in err2
print("SERVER_VALIDATION_PASSED")
`]);
assert.ok(serverCheck.stdout.toString().includes('SERVER_VALIDATION_PASSED'), 'Backend validator must reject hostile parking markup');

// --- 8. SAVE -> REOPEN -> EDIT -> EXPORT WORKFLOW ---
console.log('8. Verifying save -> reopen -> edit -> export round trip...');
projGen.alternatives = [opt];
const saveDoc = JSON.parse(JSON.stringify(projGen));
const reopened = upgrade(saveDoc);
const DReopened = computeDesign(reopened, opt);
assert.equal(DReopened.units, DGen1.units, 'Reopened project must retain exact home counts');
assert.equal(DReopened.parking.surfaceBays, DGen1.parking.surfaceBays, 'Reopened project must retain exact surface bays');

// Edit: add 1 storey to first mass
reopened.alternatives[0].masses[0].floors += 1;
const DEdited = computeDesign(reopened, reopened.alternatives[0]);
assert.ok(DEdited.units > DReopened.units, 'Adding storey must increase home count');
const exportedIFC = toIFC(reopened, DEdited, 'Reopened');
assert.ok(exportedIFC.includes('IFCBUILDINGSTOREY'), 'Exported IFC must contain valid storeys');
assert.ok(exportedIFC.includes('IFCSPACE'), 'Exported IFC must contain valid apartment spaces');

console.log('=== ALL COMPREHENSIVE RELEASE BLOCKERS REGRESSIONS PASSED! ===');
