// Planting figures (web/js/landscape-planting.js): species schedule, native share, irrigation demand. Hand-checked
// numbers on a small fixture; missing rates are reported, never guessed.
import assert from 'node:assert/strict';
const PL = await import('../web/js/landscape-planting.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} ≈ ${b}`); checks++; };

const data = {
  PLANTS: [
    { id: 'ghaf', common: 'Ghaf', form: 'tree', origin: 'native', water: 'very_low', canopy_m: 10 },
    { id: 'neem', common: 'Neem', form: 'tree', origin: 'adapted', water: 'medium', canopy_m: 9 },
    { id: 'arta', common: 'Arta', form: 'shrub', origin: 'native', water: 'very_low', canopy_m: 2 },
    { id: 'dodo', common: 'Dodonaea', form: 'shrub', origin: 'native', water: 'low', canopy_m: 2 },
    { id: 'thumam', common: 'Thumam', form: 'grass', origin: 'native', water: 'very_low', canopy_m: 1 },
  ],
  WATER_CLASSES: {
    very_low: { label: 'Very low', lpd_tree: 20, lpm2d: 2 }, low: { label: 'Low', lpd_tree: 40, lpm2d: 4 },
    medium: { label: 'Medium', lpd_tree: 80, lpm2d: null }, high: { label: 'High', lpd_tree: null, lpm2d: null },
  },
  LAWN_LPM2D: { value: 10 },
  MIXES: { desert_garden: { trees: [['ghaf', 1]], shrubs: [['arta', 0.7], ['dodo', 0.3]], ground: [['thumam', 1]] } },
};
const LF = {
  treeList: [{ species: 'ghaf' }, { species: 'ghaf' }, { species: 'ghaf' }, { species: 'neem' }],
  zones: [{ kind: 'lawn', area: 100 }, { kind: 'planting', area: 200, mix: 'desert_garden' }, { kind: 'planting', area: 50 }, { kind: 'paving', area: 300 }, { kind: 'gravel', area: 400 }],
};

// 1. schedule and native share
{
  const PF = PL.plantingFigures(LF, data, null);
  eq(PF.schedule.map((r) => [r.id, r.count]), [['ghaf', 3], ['neem', 1]], 'species counted, most common first');
  eq([PF.trees, PF.treesWithSpecies, PF.unspecified, PF.nativeTrees], [4, 4, 0, 3], 'totals');
  near(PF.nativePct, 75, 'native share');
}

// 2. irrigation by hand: trees 3×20 + 1×80 = 140; lawn 100×10 = 1000; desert bed is "very low" (shares 1.7 vs 0.3): 200×2 = 400;
//    the plain bed is "low": 50×4 = 200. Paving and gravel: none. Total 1,740 L/day = 1.74 m³/day.
{
  const PF = PL.plantingFigures(LF, data, null);
  eq(PL.bedClass('desert_garden', data), 'very_low', 'bed class from the mix');
  eq(PL.bedClass(undefined, data), 'low', 'hand-drawn bed class');
  const ir = PF.irrigation;
  near(ir.treeLpd, 140, 'trees'); near(ir.lawnLpd, 1000, 'lawn'); near(ir.bedLpd, 600, 'beds'); near(ir.lpd, 1740, 'total'); near(ir.m3d, 1.74, 'm³/day');
  ok(ir.complete && ir.missing.length === 0 && ir.anyDefault, 'complete, using sourced defaults');
  near(ir.irrigatedArea, 350, 'irrigated area excludes paving and gravel');
}

// 3. the user's own figures replace the defaults
{
  const PF = PL.plantingFigures(LF, data, { lawn_lpm2d: 6, tree_lpd: { very_low: 10 }, bed_lpm2d: { low: 0 } });
  near(PF.irrigation.lpd, 3 * 10 + 80 + 100 * 6 + 200 * 2 + 0, 'own rates used');
  ok(PF.rates.lawn.own && PF.rates.tree.very_low.own && !PF.rates.tree.medium.own, 'own figures marked');
  eq(PL.waterSettings({ lawn_lpm2d: -1, tree_lpd: { low: 'x' } }).lawn_lpm2d, null, 'bad saved values ignored');
}

// 4. a missing rate is reported, not guessed; a tree without a species is reported too
{
  const LF2 = { treeList: [{ species: 'ghaf' }, {}, { species: 'unknown-id' }], zones: [{ kind: 'planting', area: 10, mix: 'nope' }] };
  const d2 = { ...data, PLANTS: [...data.PLANTS, { id: 'thirsty', common: 'Thirsty', form: 'tree', origin: 'adapted', water: 'high' }] };
  const PF = PL.plantingFigures({ ...LF2, treeList: [...LF2.treeList, { species: 'thirsty' }] }, d2, null);
  eq(PF.unspecified, 2, 'two trees have no known species');
  ok(!PF.irrigation.complete && PF.irrigation.missing.join().includes('trees, high'), 'missing tree rate named');
  near(PF.irrigation.lpd, 20 + 10 * 4, 'only what is known is added');
  near(PF.nativePct, 50, 'native share among trees with a species');
  const none = PL.plantingFigures({ treeList: [{}], zones: [] }, data, null);
  eq(none.nativePct, null, 'no species: no native share');
  // with no data at all nothing is invented
  const blank = PL.plantingFigures(LF, { PLANTS: data.PLANTS, WATER_CLASSES: {}, LAWN_LPM2D: { value: null }, MIXES: {} }, null);
  ok(!blank.irrigation.complete && blank.irrigation.lpd === 0 && blank.irrigation.missing.length >= 3, 'no sourced rates: nothing counted, all listed');
}

// 5. checks against the user's own targets
{
  const PF = PL.plantingFigures(LF, data, null);
  eq(PL.plantingChecks(PF, {}), [], 'no targets, no rows');
  const rows = PL.plantingChecks(PF, { min_native_pct: 80, max_irrigation_m3d: 2 });
  eq(rows.map((r) => r[3]), [false, true], '75% < 80% fails; 1.74 ≤ 2 passes');
  const bad = PL.plantingChecks(PL.plantingFigures({ treeList: [{}], zones: [] }, data, null), { min_native_pct: 50, max_irrigation_m3d: 1 });
  eq(bad.map((r) => r[3]), [false, false], 'unknown species cannot pass');
}
console.log(`landscape-planting: ${checks} checks passed`);
