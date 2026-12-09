import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
import { runChecks } from '../web/js/checks.js';

console.log('--- Testing Building Separation & Touching Buildings (F05 Regression) ---');

const project = {
  brief: { max_far: 4.0, max_coverage: 50, max_height: 50, max_floors: 15, target_gfa: 10000 },
  rules: { min_separation: 12.0, min_open_space: 20, min_corridor: 1.5, max_basements: 3, min_bay_w: 2.5, min_bay_l: 5.0, min_aisle_w: 6.0 },
  parking: { bay_w: 2.5, bay_l: 5.0, aisle_w: 6.0 },
  units: { mix: {}, corridor_w: 1.8 }
};

// Case 1: Two independent buildings touching side-by-side
// Building 1: [0, 0] to [20, 20]
// Building 2: [20, 0] to [40, 20] (touching along x = 20)
const b1 = {
  id: 'b1',
  name: 'Tower 1',
  base: 0,
  floors: 8,
  shapes: [{ outer: [[0, 0], [20, 0], [20, 20], [0, 20]], holes: [] }]
};
const b2 = {
  id: 'b2',
  name: 'Tower 2',
  base: 0,
  floors: 8,
  shapes: [{ outer: [[20, 0], [40, 0], [40, 20], [20, 20]], holes: [] }]
};

const D_touching = {
  far: 1.0, coverage: 30, height: 25.6, storeys: 8, gfa: 6400, gia: 6000, nia: 5000,
  openSpace: 70, footprintRegion: [], buildable: [],
  masses: [
    { m: b1, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ],
  parking: { basements: 1, required: 50, provided: 60, perLevel: 60, surface: { vehicle: {} }, layout: { vehicle: {} } }
};

const checks = runChecks(project, D_touching);
const sepCheck = checks.find(c => c.rule === 'Distance between buildings');

console.log('Distance check result for touching independent buildings:', sepCheck);

// F05 requires that independent touching buildings do NOT pass positive separation!
assert.strictEqual(
  sepCheck.ok,
  false,
  `Touching independent buildings must fail a positive min_separation (12m), but got ok=${sepCheck.ok} (${sepCheck.value})`
);
assert.notStrictEqual(
  sepCheck.value,
  'no separate buildings',
  'Touching independent buildings should report measured gap of ~0 m, not "no separate buildings"'
);

// Case 2: Intentionally connected components of one building (e.g. sharing buildingId or connectedTo)
const b1_conn = { ...b1, buildingId: 'complex_1' };
const b2_conn = { ...b2, buildingId: 'complex_1' };

const D_connected = {
  ...D_touching,
  masses: [
    { m: b1_conn, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2_conn, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ]
};

const connChecks = runChecks(project, D_connected);
const connSepCheck = connChecks.find(c => c.rule === 'Distance between buildings');
console.log('Distance check result for intentionally connected components:', connSepCheck);

assert.strictEqual(
  connSepCheck.ok,
  true,
  'Intentionally connected components of one building should not fail separation check'
);
assert.strictEqual(
  connSepCheck.value,
  'no separate buildings',
  'Intentionally connected components of one building should be treated as one single building'
);

// Case 3: Generic editor group (groupId) must NOT bypass separation checks
const b1_grp = { ...b1, groupId: 'group_A' };
const b2_grp = {
  id: 'b2_grp',
  name: 'Tower 2 Grp',
  base: 0,
  floors: 8,
  groupId: 'group_A',
  shapes: [{ outer: [[22, 0], [42, 0], [42, 20], [22, 20]], holes: [] }] // 2 m apart
};

const D_group = {
  ...D_touching,
  masses: [
    { m: b1_grp, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2_grp, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ]
};

const groupChecks = runChecks(project, D_group);
const groupSepCheck = groupChecks.find(c => c.rule === 'Distance between buildings');
console.log('Distance check result for grouped buildings (2m apart):', groupSepCheck);
assert.strictEqual(
  groupSepCheck.ok,
  false,
  'Grouped buildings closer than min_separation (12m) must FAIL separation check'
);
assert.strictEqual(
  groupSepCheck.value,
  '2 m',
  'Grouped buildings must report actual measured distance'
);

// Case 4: Touching buildings with groupId must NOT bypass separation
const b2_grp_touch = { ...b2, groupId: 'group_A' };
const D_group_touch = {
  ...D_touching,
  masses: [
    { m: b1_grp, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2_grp_touch, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ]
};
const groupTouchChecks = runChecks(project, D_group_touch);
const groupTouchSepCheck = groupTouchChecks.find(c => c.rule === 'Distance between buildings');
assert.strictEqual(
  groupTouchSepCheck.ok,
  false,
  'Touching buildings in an editing group must fail separation'
);

// Case 5: Overlapping volumes at the same elevation
const b2_overlap = {
  id: 'b2_ovl',
  name: 'Tower Overlap',
  base: 0,
  floors: 8,
  shapes: [{ outer: [[10, 0], [30, 0], [30, 20], [10, 20]], holes: [] }] // 10m x 20m overlap = 200 m²
};
const D_overlap = {
  ...D_touching,
  masses: [
    { m: b1, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2_overlap, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ]
};
const overlapChecks = runChecks(project, D_overlap);
const overlapCheck = overlapChecks.find(c => c.rule === 'Overlapping volumes');
console.log('Overlap check result for overlapping volumes:', overlapCheck);
assert.strictEqual(
  overlapCheck.ok,
  false,
  'Overlapping volumes at same elevation must FAIL overlap check'
);
assert.strictEqual(overlapCheck.value, '200 m²');

// Case 6: Interpenetrating volumes sharing buildingId must also fail overlap check
const b1_conn_ovl = { ...b1, buildingId: 'complex_1' };
const b2_conn_ovl = { ...b2_overlap, buildingId: 'complex_1' };
const D_conn_overlap = {
  ...D_touching,
  masses: [
    { m: b1_conn_ovl, top: 25.6, layout: { cores: [], units: [] }, floorData: [] },
    { m: b2_conn_ovl, top: 25.6, layout: { cores: [], units: [] }, floorData: [] }
  ]
};
const connOverlapChecks = runChecks(project, D_conn_overlap);
const connOverlapCheck = connOverlapChecks.find(c => c.rule === 'Overlapping volumes');
assert.strictEqual(
  connOverlapCheck.ok,
  false,
  'Interpenetrating volumes sharing buildingId must FAIL overlap check'
);

console.log('All separation and connected component tests passed successfully!');
