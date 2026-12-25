// T-061: Rain storage, before/after comparison, door/basement flood status, and "what could help".
// Includes 1,000 seeded random grounds checking water balance for BOTH before (bare) and after (design).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const RS = await import('../web/js/rain-storage.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);

function checkBalance(res, label) {
  const sum = res.pooledM3 + res.leavingM3 + res.keptM3;
  const relErr = Math.abs(res.waterInM3 - sum) / Math.max(1e-9, res.waterInM3);
  assert.ok(relErr <= 0.005, `${label}: balance err ${(relErr * 100).toFixed(4)}%`);
}

// 1. Hand-worked plain slope with one building -> exact storage & tank area
const pSlope = newProject('T-061 Slope');
pSlope.site.plot = [[0, 0], [40, 0], [40, 30], [0, 30]]; // 1200 m²
const nx = 9, ny = 7, dx = 6, z = [];
for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z.push(10 + 0.1 * i * dx);
pSlope.site.terrain = { x0: -2, y0: -2, dx, nx, ny, z, source: 'slope' };
const m1 = { id: 'b1', name: 'Block 1', use: 'residential', base: 0, floors: 3, ftf: 3.4, shapes: [{ outer: [[10, 10], [30, 10], [30, 20], [10, 20]], holes: [] }] }; // 200 m²
pSlope.alternatives = [{ id: 'a1', name: 'A', masses: [m1] }];
pSlope.activeAlt = 'a1';
const DSlope = computeDesign(pSlope, pSlope.alternatives[0]);

const stSlope = RS.computeRainStorageStudy(pSlope, DSlope, {
  rainMm: 100,
  runoff: { roof: 0.95, gravel: 0.50, paving: 0.90, planting: 0.20, road: 0.90, lawn: 0.25 },
  bareRunoff: 0.25,
  allowedLeavingM3: 30,
  tankDepthM: 2,
  maxCells: 80,
});
assert.equal(stSlope.flat, false);
near(stSlope.after.pooledM3, 0, 0.01, 'plain slope pools 0');
// Hand sum: (200 * 0.95 + 1000 * 0.50) * 0.1 = 69.0 m³ leaving; storage = 69 - 30 = 39 m³; tank area = 19.5 m²
near(stSlope.after.leavingM3, 69.0, 1.0, 'plain slope leaving matches hand sum');
near(stSlope.storage.storageM3, 39.0, 1.0, 'storage matches hand sum');
near(stSlope.storage.tankAreaM2, 19.5, 0.5, 'tank area matches hand sum');
// Never below zero when allowed > leaving
assert.equal(RS.computeStorageSize(69, 100, 2).storageM3, 0, 'storage never below zero');
// Blank allowed limit returns null (no built-in authority limit)
assert.equal(RS.computeStorageSize(69, '', 2).storageM3, null, 'blank allowed limit gives null');

// 2. Flat ground: flat === true for pooling, BUT before/after & storage still work!
const pFlat = newProject('T-061 Flat');
pFlat.site.plot = [[0, 0], [40, 0], [40, 30], [0, 30]];
pFlat.alternatives = [{ id: 'a1', name: 'A', masses: [m1] }];
const DFlat = computeDesign(pFlat, pFlat.alternatives[0]);
const stFlat = RS.computeRainStorageStudy(pFlat, DFlat, {
  rainMm: 100,
  runoff: { roof: 0.95, gravel: 0.50, paving: 0.90, planting: 0.20 },
  bareRunoff: 0.25,
  allowedLeavingM3: 30,
  tankDepthM: 2,
});
assert.equal(stFlat.flat, true, 'flat ground still reports flat for pooling');
near(stFlat.before.leavingM3, 30.0, 0.1, 'flat bare ground leaving = 1200 * 0.25 * 0.1 = 30 m³');
near(stFlat.after.leavingM3, 69.0, 0.1, 'flat design leaving = 69 m³');
near(stFlat.storage.storageM3, 39.0, 0.1, 'flat storage = 39 m³');
checkBalance(stFlat.before, 'flat before');
checkBalance(stFlat.after, 'flat after');

// 3. Door flood statuses: dry / at_door / comes_in
const fakeRes = { flat: false, nx: 10, ny: 10, dx: 4, x0: 0, y0: 0, depth: new Float32Array(100).fill(0.20) };
const d0 = RS.evaluateDoorFloodRisk(pSlope, DSlope, fakeRes, {}, 0);
assert.equal(d0[0].status, 'comes_in', '20 cm water vs 0 cm threshold -> water comes in');
const d25 = RS.evaluateDoorFloodRisk(pSlope, DSlope, fakeRes, { [d0[0].id]: 0.25 }, 0);
assert.equal(d25[0].status, 'at_door', '20 cm water vs 25 cm threshold -> water at the door');
const dryRes = { flat: false, nx: 10, ny: 10, dx: 4, x0: 0, y0: 0, depth: new Float32Array(100).fill(0) };
const dDry = RS.evaluateDoorFloodRisk(pSlope, DSlope, dryRes, {}, 0);
assert.equal(dDry[0].status, 'dry', '0 cm water -> dry');

// 4. 1,000 seeded random grounds: water balance holds for BOTH before (bare) and after (design)
let seed = 61202612;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (let k = 0; k < 1000; k++) {
  const gnx = 12, gny = 12, N = gnx * gny;
  const inPlot = new Uint8Array(N).fill(1);
  const building = new Uint8Array(N);
  const gz = new Float64Array(N);
  const runArr = new Float64Array(N);
  const bx0 = 3 + Math.floor(rand() * 4), by0 = 3 + Math.floor(rand() * 4);
  for (let j = 0; j < gny; j++) {
    for (let i = 0; i < gnx; i++) {
      const idx = j * gnx + i;
      gz[idx] = rand() * 3.0;
      if (i >= bx0 && i <= bx0 + 2 && j >= by0 && j <= by0 + 2) building[idx] = 1;
      runArr[idx] = 0.2 + rand() * 0.75;
    }
  }
  const solved = RS.solveBeforeAfterGrids({
    nx: gnx, ny: gny, dx: 2, x0: 0, y0: 0,
    inPlot, building, z: gz, runoff: runArr,
    rainMm: 10 + rand() * 150, roofRunoff: 0.95,
  }, 0.15 + rand() * 0.4);
  assert.equal(solved.flat, false);
  checkBalance(solved.before, `rand[${k}] before`);
  checkBalance(solved.after, `rand[${k}] after`);
}

console.log('rain-storage tests: PASS (hand-worked slope, flat ground storage, door statuses, 1000 random before/after grounds)');
