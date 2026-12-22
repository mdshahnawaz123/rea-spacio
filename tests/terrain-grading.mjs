// Unit tests for Interactive 3D Terrain Grading & Pad Editor:
// synthetic sloped terrain, multi-pad grading with batter slopes, cut/fill earthworks,
// balanced pad levels, and stepped building-on-terrain snapping.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const {
  makeSlopedTerrain,
  heightAt,
  applyGradingPads,
  padCutFill,
  balancedPadLevel,
  snapMassBasesToTerrain,
  cutFill,
  balancedLevel,
} = await import('../web/js/terrain.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const P = await import('../web/js/poly.js');

const plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
const plotR = [{ outer: plot, holes: [] }];

// 1. Synthetic sloped terrain: 10% grade uphill North (90°), centered at (50, 40) with baseElev = 12 m
const T = makeSlopedTerrain(plot, { baseElev: 12, slopePct: 10, directionDeg: 90, margin: 80, n: 41 });
assert.ok(Math.abs(heightAt(T, 50, 40) - 12) < 0.05, 'center elevation should be 12 m');
assert.ok(Math.abs(heightAt(T, 50, 80) - 16) < 0.1, 'north edge (dy=+40m @ 10%) should be 16 m');
assert.ok(Math.abs(heightAt(T, 50, 0) - 8) < 0.1, 'south edge (dy=-40m @ 10%) should be 8 m');

// 2. Grading pads: upper terrace (y: 45..75) at 15 m, lower terrace (y: 5..35) at 9.5 m with 1:2 batter
const upperRing = [[10, 45], [90, 45], [90, 75], [10, 75]];
const lowerRing = [[10, 5], [90, 5], [90, 35], [10, 35]];
const pads = [
  { id: 'p1', name: 'Upper Terrace', ring: upperRing, elevation: 15, batter: 2 },
  { id: 'p2', name: 'Lower Terrace', ring: lowerRing, elevation: 9.5, batter: 0 },
];
const zBefore = T.z.slice();
const Tg = applyGradingPads(T, pads);
assert.deepEqual(T.z, zBefore, 'applyGradingPads must never mutate natural terrain');
assert.equal(Tg.graded, true);
assert.ok(Math.abs(heightAt(Tg, 50, 60) - 15) < 0.05, `upper pad center should be 15 m, got ${heightAt(Tg, 50, 60)}`);
assert.ok(Math.abs(heightAt(Tg, 50, 20) - 9.5) < 0.05, `lower pad center should be 9.5 m, got ${heightAt(Tg, 50, 20)}`);

// 3. Pad cut/fill earthworks & balanced pad level
const balUpper = balancedPadLevel(T, upperRing); // y=45..75 -> mean y=60 -> elev 14 m
assert.ok(Math.abs(balUpper - 14) < 0.15, `expected balanced upper pad ~14 m, got ${balUpper}`);

const cfLow = padCutFill(T, [{ id: 'p1', name: 'Cut Pad', ring: upperRing, elevation: 12, batter: 1 }], plotR);
const cfHigh = padCutFill(T, [{ id: 'p1', name: 'Fill Pad', ring: upperRing, elevation: 16, batter: 1 }], plotR);
assert.ok(cfLow.pads[0].cut > cfLow.pads[0].fill * 3, 'lowering pad below ground must produce mostly cut');
assert.ok(cfHigh.pads[0].fill > cfHigh.pads[0].cut * 3, 'raising pad above ground must produce mostly fill');
assert.ok(cfLow.pads[0].maxWall > 2.5, 'max retaining edge delta should be computed');

// 4. Stepped buildings snap onto their graded terrace elevations
const northBldg = { id: 'bN', use: 'residential', floors: 4, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(35, 50, 65, 70) };
const southBldg = { id: 'bS', use: 'residential', floors: 4, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(35, 10, 65, 30) };
const plat = balancedLevel(T, plotR); // 12 m
const moved = snapMassBasesToTerrain([northBldg, southBldg], Tg, plat);
assert.equal(moved, 2);
assert.ok(Math.abs(northBldg.base - (15 - plat)) < 0.1, `north building base should be +3.0 m, got ${northBldg.base}`);
assert.ok(Math.abs(southBldg.base - (9.5 - plat)) < 0.1, `south building base should be -2.5 m, got ${southBldg.base}`);
assert.ok(northBldg.base > southBldg.base + 5, 'north building must step above south building');

// 5. Integration with computeDesign (zero regression when no pads; gradedTerrain exposed when pads exist)
const pNoPads = newProject('no-pads');
pNoPads.site.plot = plot;
pNoPads.site.terrain = T;
pNoPads.site.gradingPads = [];
const D0 = computeDesign(pNoPads, { masses: [] });
const directCF = cutFill(T, plotR, D0.platform);
assert.ok(Math.abs(D0.earth.cut - directCF.cut) < 0.01, 'zero-pad terrain must match legacy cutFill identically');
assert.equal(D0.earth.hasPads, false);

const pWithPads = newProject('with-pads');
pWithPads.site.plot = plot;
pWithPads.site.terrain = T;
pWithPads.site.gradingPads = pads;
const D1 = computeDesign(pWithPads, { masses: [northBldg, southBldg] });
assert.equal(D1.earth.hasPads, true);
assert.equal(D1.earth.pads.length, 2);
assert.equal(D1.gradedTerrain.graded, true);

// A pad keeps its level whatever order the pads are in: the slope of a neighbour never cuts into it
{
  const { applyGradingPads, heightAt } = await import('../web/js/terrain.js');
  const flat = { x0: -50, y0: -50, dx: 2, nx: 76, ny: 76, z: new Array(76 * 76).fill(0) };
  const low = { ring: [[0, 0], [20, 0], [20, 20], [0, 20]], elevation: -3, batter: 0 }, high = { ring: [[24, 0], [44, 0], [44, 20], [24, 20]], elevation: 4, batter: 4 };
  for (const order of [[low, high], [high, low]]) {
    const g = applyGradingPads(flat, order);
    assert.equal(heightAt(g, 16, 10), -3); assert.equal(heightAt(g, 34, 10), 4);
  }
}

console.log('terrain-grading tests: PASS', {
  balUpper,
  northBase: northBldg.base,
  southBase: southBldg.base,
  totalCut: Math.round(D1.earth.cut),
  totalFill: Math.round(D1.earth.fill),
});
