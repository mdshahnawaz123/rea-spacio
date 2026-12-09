import assert from 'node:assert';
import * as P from '../web/js/poly.js';
import { validateAiModifications, validateNewDesignBuildings } from '../web/js/ai-action.js';

console.log('--- Testing AI Edits Target & Geometry Validation (F04 Regression) ---');

const existingMasses = [
  { id: 'bld_101', name: 'Tower East', use: 'residential', floors: 10, ftf: 3.2, base: 0 },
  { id: 'bld_102', name: 'Tower West', use: 'office', floors: 15, ftf: 3.8, base: 0 },
  { id: 'bld_103', name: 'Tower West', use: 'retail', floors: 2, ftf: 4.5, base: 0 } // Duplicate name
];

// Test 1: Unknown target ID / name must be rejected (NO fallback to first building!)
{
  const mods = [{ id_or_name: 'Nonexistent Tower', patch: { floors: 20 } }];
  const res = validateAiModifications(mods, existingMasses);
  assert.strictEqual(res.valid, false, 'Unknown target must be rejected');
  assert.ok(res.error.includes('not found'), `Expected error message about target not found: ${res.error}`);
}

// Test 2: Empty target ID / name must be rejected
{
  const mods = [{ id_or_name: '', patch: { floors: 20 } }];
  const res = validateAiModifications(mods, existingMasses);
  assert.strictEqual(res.valid, false, 'Empty target must be rejected');
  assert.ok(res.error.includes('missing target'), `Expected missing target error: ${res.error}`);
}

// Test 3: Ambiguous target name (duplicate names) must be rejected
{
  const mods = [{ id_or_name: 'Tower West', patch: { floors: 20 } }];
  const res = validateAiModifications(mods, existingMasses);
  assert.strictEqual(res.valid, false, 'Ambiguous target name must be rejected');
  assert.ok(res.error.includes('ambiguous'), `Expected ambiguous error: ${res.error}`);
}

// Test 4: Exact ID matching succeeds even with duplicate names
{
  const mods = [{ id_or_name: 'bld_102', patch: { floors: 20 } }];
  const res = validateAiModifications(mods, existingMasses);
  assert.strictEqual(res.valid, true, 'Exact ID matching must succeed');
  assert.strictEqual(res.resolved[0].target.id, 'bld_102');
  assert.strictEqual(res.resolved[0].patch.floors, 20);
}

// Test 5: Non-integer floors or non-finite values must be rejected
{
  const mods = [{ id_or_name: 'bld_101', patch: { floors: 12.5 } }];
  const res = validateAiModifications(mods, existingMasses);
  assert.strictEqual(res.valid, false, 'Fractional floors must be rejected');

  const mods2 = [{ id_or_name: 'bld_101', patch: { ftf: NaN } }];
  const res2 = validateAiModifications(mods2, existingMasses);
  assert.strictEqual(res2.valid, false, 'NaN ftf must be rejected');
}

// Test 6: New design geometry validation - Self-intersecting polygon (bowtie)
{
  const selfIntersecting = [
    { name: 'Tower A', floors: 10, ftf: 3.2, outer: [[0, 0], [20, 20], [20, 0], [0, 20]] }
  ];
  const res = validateNewDesignBuildings(selfIntersecting, P);
  assert.strictEqual(res.valid, false, 'Self-intersecting polygon must be rejected');
  assert.ok(res.error.includes('self-intersecting'), `Expected self-intersection error: ${res.error}`);
}

// Test 7: New design geometry validation - Non-finite coordinates
{
  const nonFinite = [
    { name: 'Tower A', floors: 10, ftf: 3.2, outer: [[0, 0], [NaN, 0], [20, 20], [0, 20]] }
  ];
  const res = validateNewDesignBuildings(nonFinite, P);
  assert.strictEqual(res.valid, false, 'Non-finite coordinates must be rejected');
  assert.ok(res.error.includes('non-finite'), `Expected non-finite coordinates error: ${res.error}`);
}

// Test 8: Valid new design passes
{
  const validDesign = [
    { name: 'Tower A', use: 'residential', floors: 12, ftf: 3.2, outer: [[0, 0], [30, 0], [30, 20], [0, 20]] }
  ];
  const res = validateNewDesignBuildings(validDesign, P);
  assert.strictEqual(res.valid, true, 'Valid polygon and numbers must pass');
  assert.strictEqual(res.buildings[0].floors, 12);
}

// Test 9: null building object in new_buildings does not throw TypeError
{
  const withNull = [null];
  const res = validateNewDesignBuildings(withNull, P);
  assert.strictEqual(res.valid, false, 'null building must be rejected');
  assert.ok(res.error.includes('not an object'), `Expected not an object error: ${res.error}`);
}

// Test 10: null, empty string, and boolean coordinates are rejected (not coerced to 0)
{
  const nullCoord = [
    { name: 'Tower A', use: 'office', floors: 5, ftf: 3.2, outer: [[null, 0], [20, 0], [20, 20], [0, 20]] }
  ];
  const res1 = validateNewDesignBuildings(nullCoord, P);
  assert.strictEqual(res1.valid, false, 'null coordinate must be rejected');
  assert.ok(res1.error.includes('non-finite'), `Expected non-finite error: ${res1.error}`);

  const boolCoord = [
    { name: 'Tower A', use: 'office', floors: 5, ftf: 3.2, outer: [[true, 0], [20, 0], [20, 20], [0, 20]] }
  ];
  const res2 = validateNewDesignBuildings(boolCoord, P);
  assert.strictEqual(res2.valid, false, 'boolean coordinate must be rejected');
  assert.ok(res2.error.includes('non-finite'), `Expected non-finite error: ${res2.error}`);

  const emptyCoord = [
    { name: 'Tower A', use: 'office', floors: 5, ftf: 3.2, outer: [['', 0], [20, 0], [20, 20], [0, 20]] }
  ];
  const res3 = validateNewDesignBuildings(emptyCoord, P);
  assert.strictEqual(res3.valid, false, 'empty string coordinate must be rejected');
  assert.ok(res3.error.includes('non-finite'), `Expected non-finite error: ${res3.error}`);
}

// Test 11: Unsupported use in modifications is rejected (not silently converted to residential)
{
  const warehouseMod = [{ id: 'bld_101', patch: { use: 'warehouse' } }];
  const res = validateAiModifications(warehouseMod, existingMasses);
  assert.strictEqual(res.valid, false, 'Unsupported use "warehouse" must be rejected');
  assert.ok(res.error.includes('Unsupported building use'), `Expected unsupported use error: ${res.error}`);
}

// Test 12: Unsupported use in new_buildings is rejected
{
  const unsupportedNew = [
    { name: 'Factory 1', use: 'industrial', floors: 2, ftf: 5.0, outer: [[0, 0], [30, 0], [30, 20], [0, 20]] }
  ];
  const res = validateNewDesignBuildings(unsupportedNew, P);
  assert.strictEqual(res.valid, false, 'Unsupported use "industrial" must be rejected');
  assert.ok(res.error.includes('unsupported building use'), `Expected unsupported use error: ${res.error}`);
}

// Test 13: Atomic batch validation (one invalid item rejects the whole batch)
{
  const batch = [
    { id: 'bld_101', patch: { floors: 15 } },
    { id: 'bld_102', patch: { use: 'warehouse' } } // invalid!
  ];
  const res = validateAiModifications(batch, existingMasses);
  assert.strictEqual(res.valid, false, 'Batch with one invalid item must be completely rejected');
  assert.strictEqual(res.resolved, undefined);
}

console.log('AI Edits Target & Geometry Validation tests passed successfully!');
