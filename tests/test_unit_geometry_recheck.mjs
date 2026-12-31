import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { FloorPlanGenerator: F } = await import('../web/js/floor-plans.js');

console.log('--- TEST: Unit Geometry & Real Spatial Layout Verification ---');

// 30x27 m / 4-storey residential mass fixture
const project = newProject('Unit geometry recheck'); Object.assign(project.parking, { visitor_pct: 10, visitor_asked: true });      // the person said yes to visitor bays
const mass = {
  id: 'fixture-30x27',
  name: 'Standard Residential Block',
  use: 'residential',
  layoutEngine: 'schematic',   // a residential-workflow building: schematic 2/4/6-home plan
  floors: 4,
  ftf: 3.2,
  base: 0,
  shapes: [{ outer: [[10, 20], [40, 20], [40, 47], [10, 47]], holes: [] }]
};

const D = computeDesign(project, { masses: [mass] });
const x = D.masses[0];

// 1. Verify Footprint Area
const footprintArea = P.regionArea(mass.shapes);
assert.equal(footprintArea, 810, 'Footprint area must be 810 m²');

// 2. Typical Floor units
const typicalFloor = x.floorData[1];
assert.equal(typicalFloor.layout.units.length, 4, 'Typical floor must have 4 units');

// 3. Each unit has real polygon geometry (not 810 m²)
for (const u of typicalFloor.layout.units) {
  const uArea = P.regionArea(u.shape);
  assert.ok(uArea > 120 && uArea < 220, `Unit ${u.id} area ${uArea} should be around 140-170 m², NOT 810`);
  assert.ok(Math.abs(u.area - uArea) < 1.0, `Declared area ${u.area} must match polygon area ${uArea}`);
  // Verify unit lies inside floor plate
  const outside = P.regionArea(P.difference(u.shape, mass.shapes));
  assert.ok(outside < 0.05, `Unit ${u.id} must lie inside floor plate`);
}

// 4. Zero overlap between first two units
const u1 = typicalFloor.layout.units[0];
const u2 = typicalFloor.layout.units[1];
const overlapU1U2 = P.regionArea(P.intersect(u1.shape, u2.shape));
assert.ok(overlapU1U2 < 0.01, `First two units overlap must be 0, got ${overlapU1U2}`);

// 5. Real core and corridor reservations
const coreArea = P.regionArea(typicalFloor.layout.cores);
const corridorArea = P.regionArea(typicalFloor.layout.corridor);
assert.ok(coreArea > 80, `Core area must be reserved (> 80 m²), got ${coreArea}`);
assert.ok(corridorArea > 30, `Corridor area must be reserved (> 30 m²), got ${corridorArea}`);

// Units must not overlap cores or corridors
for (const u of typicalFloor.layout.units) {
  const overlapCore = P.regionArea(P.intersect(u.shape, typicalFloor.layout.cores));
  assert.ok(overlapCore < 0.01, `Unit ${u.id} must not overlap cores`);
  const overlapCorr = P.regionArea(P.intersect(u.shape, typicalFloor.layout.corridor));
  assert.ok(overlapCorr < 0.01, `Unit ${u.id} must not overlap corridor`);
}

// 6. Stair check passes
const stairCheck = D.checks.find(c => c.rule === 'Every building has a stair core');
assert.ok(stairCheck, 'Stair check must exist');
assert.equal(stairCheck.ok, true, `Every building has a stair core must pass, got: ${stairCheck.value}`);

// 7. Canonical Unit Types & Mix
const allFloors = x.floorData;
const totalMix = {};
let totalUnits = 0;
for (const f of allFloors) {
  totalUnits += f.units;
  for (const [k, n] of Object.entries(f.layout.mix)) {
    totalMix[k] = (totalMix[k] || 0) + n;
  }
}
assert.equal(totalUnits, 15, 'Total homes across 4 floors must be 15 (3 ground + 3x4 typical)');
assert.ok('b2' in totalMix && 'b3' in totalMix, `Mix must use canonical b2 and b3 keys: ${JSON.stringify(totalMix)}`);
assert.equal(totalMix['2b'], undefined, '2b key must NOT exist');
assert.equal(totalMix['3b'], undefined, '3b key must NOT exist');

// 8. Parking rate sensitivity
const parkingBefore = D.parking.required;
console.log('Parking required before changing rates:', parkingBefore);

// Change b2 and b3 rates
project.parking.b2 = 9;
project.parking.b3 = 12;
const DAfter = computeDesign(project, { masses: [mass] });
const parkingAfter = DAfter.parking.required;
console.log('Parking required after setting b2=9, b3=12:', parkingAfter);
assert.notEqual(parkingBefore, parkingAfter, 'Changing b2/b3 parking rates MUST change required parking');
assert.equal(parkingAfter, 172, '15 homes (8 b2, 7 b3) at rates 9 & 12 + 10% visitor must equal 172 bays');

// 9. Legitimate zero rate
project.parking.b2 = 0;
project.parking.b3 = 10;
const DZero = computeDesign(project, { masses: [mass] });
const expectedZero = Math.ceil((8 * 0 + 7 * 10) * 1.10); // 77
assert.equal(DZero.parking.required, expectedZero, `Zero parking rate for b2 must be preserved (expected ${expectedZero}, got ${DZero.parking.required})`);

// 10. A notched footprint is not a schematic rectangle: it falls back to the general layout engine,
//     which must still give real, separate apartments with cores (never 0 homes, never fake polygons).
const notchedFootprint = [[0,0],[30,0],[30,22],[25,22],[25,27],[0,27]];
const generalChecks = (label, m) => {
  const Dg = computeDesign(newProject('general'), { masses: [m] });
  const lay = Dg.masses[0].floorData[1].layout;
  assert.ok(lay.units.length > 0, `${label}: general engine must place homes`);
  assert.ok(P.regionArea(lay.cores) > 20, `${label}: cores must be reserved`);
  for (const u of lay.units) {
    const a = P.regionArea(u.shape);
    assert.ok(Math.abs(u.area - a) < 1, `${label}: declared area must match polygon`);
    assert.ok(P.regionArea(P.difference(u.shape, m.shapes)) < 0.05, `${label}: home inside the plate`);
    assert.ok(P.regionArea(P.intersect(u.shape, lay.cores)) < 0.05, `${label}: home must not overlap a core`);
    assert.ok(['studio','b1','b2','b3','b4'].includes(u.type), `${label}: canonical type key, got ${u.type}`);
  }
  for (let i = 0; i < lay.units.length; i++) for (let j = i + 1; j < lay.units.length; j++)
    assert.ok(P.regionArea(P.intersect(lay.units[i].shape, lay.units[j].shape)) < 0.05, `${label}: homes must not overlap`);
  return Dg;
};
generalChecks('notched', { id: 'notched-mass', name: 'Notched Block', use: 'residential', floors: 4, ftf: 3.2, base: 0, shapes: [{ outer: notchedFootprint, holes: [] }] });
generalChecks('schematic edited to a notch', { ...mass, id: 'edited', shapes: [{ outer: notchedFootprint, holes: [] }] });
const slab = generalChecks('100 m slab', { id: 'slab', name: 'Slab', use: 'residential', floors: 6, ftf: 3.2, base: 0, shapes: [{ outer: [[0,0],[100,0],[100,20],[0,20]], holes: [] }] });
assert.ok(slab.masses[0].floorData[1].layout.units.length >= 12, 'A 100 × 20 m slab must hold far more than 6 homes per floor');
const ring = generalChecks('courtyard', { id: 'court', name: 'Court', use: 'residential', floors: 6, ftf: 3.2, base: 0, shapes: [{ outer: [[0,0],[60,0],[60,60],[0,60]], holes: [[[20,20],[20,40],[40,40],[40,20]]] }] });
assert.ok(ring.units > 0, 'Courtyard building must have homes');

console.log('PASS: All unit geometry, core reservation and parking sensitivity assertions verified!');
