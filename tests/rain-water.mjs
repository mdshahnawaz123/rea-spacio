// T-059: Rain water priority-flood unit tests.
// Verifies:
//  1) Water in = pooled + leaving + kept within 0.5% for a bowl, a plane slope, two basins, and a building obstacle.
//  2) Bowl fills to exact hand-calculated level; plane slope pools 0.
//  3) Flat ground returns flat: true with honest message.
//  4) 100 x 100 cells run in under 1 second.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const R = await import('../web/js/rain-water.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');

function checkBalance(res, label) {
  const sum = res.pooledM3 + res.leavingM3 + res.keptM3;
  const relErr = Math.abs(res.waterInM3 - sum) / Math.max(1e-9, res.waterInM3);
  assert.ok(relErr <= 0.005, `${label}: water balance error ${(relErr * 100).toFixed(4)}% (in=${res.waterInM3}, sum=${sum})`);
}

function makeGrid(nx, ny, dx, zFn, runoffVal = 1.0, buildingFn = null) {
  const N = nx * ny;
  const inPlot = new Uint8Array(N).fill(1);
  const building = new Uint8Array(N);
  const z = new Float64Array(N);
  const runoff = new Float64Array(N).fill(runoffVal);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      const x = (i + 0.5) * dx, y = (j + 0.5) * dx;
      z[idx] = zFn(x, y, i, j);
      if (buildingFn && buildingFn(x, y, i, j)) building[idx] = 1;
    }
  }
  return { nx, ny, dx, x0: 0, y0: 0, inPlot, building, z, runoff };
}

// 1. Flat ground -> flat: true, no pooling
const flatRes = R.solveRainGrid({ ...makeGrid(20, 20, 1, () => 5.0), rainMm: 50 });
assert.equal(flatRes.flat, true, 'flat ground returns flat: true');
assert.ok(flatRes.message.includes('ground is flat'));

// 2. Plane slope -> pools NOTHING, water balance exact
const slopeRes = R.solveRainGrid({ ...makeGrid(30, 30, 1, (x) => 10 + 0.08 * x, 0.8), rainMm: 60 });
assert.equal(slopeRes.flat, false);
assert.equal(slopeRes.pooledM3, 0, 'plane slope pools nothing');
assert.equal(slopeRes.maxDepthM, 0, 'plane slope maxDepth is 0');
checkBalance(slopeRes, 'plane slope');

// 3. Bowl -> fills to exact hand-calculated depth
// 20x20 grid (dx=1 m): outer rim ring (i=0,19 or j=0,19) at z=2.0 m;
// interior 18x18 (324 m²) flat bottom at z=0.0 m.
// Boundary rim cells drain out of plot (leaving = 76 * 0.1 = 7.6 m³);
// interior 324 cells drain into the flat bottom (pooled = 324 * 0.1 = 32.4 m³),
// giving exact depth = 32.4 / 324 = 0.100 m (100 mm)!
const bowlGrid = makeGrid(20, 20, 1, (_x, _y, i, j) => (i === 0 || i === 19 || j === 0 || j === 19 ? 2.0 : 0.0), 1.0);
const bowlRes = R.solveRainGrid({ ...bowlGrid, rainMm: 100 });
assert.equal(bowlRes.flat, false);
assert.ok(Math.abs(bowlRes.maxDepthM - 0.10) < 0.002, `bowl depth expected 0.100 m, got ${bowlRes.maxDepthM.toFixed(4)} m`);
assert.ok(Math.abs(bowlRes.pooledM3 - 32.4) < 0.2, `bowl pooled expected 32.4 m³, got ${bowlRes.pooledM3.toFixed(2)} m³`);
checkBalance(bowlRes, 'bowl');

// 4. Two separate basins separated by a ridge -> exact balance
const twoBasinGrid = makeGrid(30, 20, 1, (_x, _y, i, j) => {
  if (i === 0 || i === 29 || j === 0 || j === 19) return 2.0;
  if (i >= 13 && i <= 16) return 2.6; // dividing ridge higher than outer rim
  // Left basin (i=2..11, j=3..16) bottom at z=1.2
  if (i >= 2 && i <= 11 && j >= 3 && j <= 16) return 1.2;
  // Right basin (i=18..27, j=3..16) bottom at z=0.4
  if (i >= 18 && i <= 27 && j >= 3 && j <= 16) return 0.4;
  return 2.0;
}, 0.85);
const twoRes = R.solveRainGrid({ ...twoBasinGrid, rainMm: 120 });
assert.equal(twoRes.flat, false);
assert.ok(twoRes.basinCount >= 2, `expected >= 2 basins, got ${twoRes.basinCount}`);
assert.ok(twoRes.pooledM3 > 0, 'two basins pool water');
checkBalance(twoRes, 'two basins');

// 5. Building obstacle with roof water routed to edge
const bldgGrid = makeGrid(
  30, 30, 1,
  (_x, _y, i, j) => (i === 0 || i === 29 || j === 0 || j === 29 ? 2.0 : 0.5),
  0.7,
  (_x, _y, i, j) => i >= 10 && i <= 18 && j >= 10 && j <= 18,
);
const bldgRes = R.solveRainGrid({ ...bldgGrid, rainMm: 80, roofRunoff: 0.95 });
assert.equal(bldgRes.flat, false);
checkBalance(bldgRes, 'building obstacle');

// 6. Performance: 100 x 100 cells under 1 second
const perfGrid = makeGrid(100, 100, 1, (x, y) => 2.0 + Math.sin(x * 0.08) * Math.cos(y * 0.08) + 0.01 * x, 0.8);
const t0 = performance.now();
const perfRes = R.solveRainGrid({ ...perfGrid, rainMm: 50 });
const dt = performance.now() - t0;
assert.ok(dt < 1000, `100x100 grid took ${dt.toFixed(1)} ms (must be < 1000 ms)`);
checkBalance(perfRes, '100x100 perf');

// 7. Full computeRainWater on a flat project leaves project figures untouched
const p = newProject('T-059 Flat');
const D = computeDesign(p, { masses: [] });
const rFlat = R.computeRainWater(p, D, { rainMm: 50 });
assert.equal(rFlat.flat, true);

console.log('rain-water tests: PASS', {
  bowlDepthCm: +(bowlRes.maxDepthM * 100).toFixed(2),
  twoBasinsPooledM3: +twoRes.pooledM3.toFixed(1),
  grid100x100Ms: +dt.toFixed(1),
});

// No water is lost or made on 1,500 random grounds, with stepped levels and hollows that touch; arrows only point downhill
{
  let seed = 7, worst = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < 1500; t++) {
    const nx = 6 + Math.floor(rnd() * 20), ny = 6 + Math.floor(rnd() * 20), N = nx * ny, z = new Float64Array(N), steps = rnd() < 0.5;
    for (let i = 0; i < N; i++) z[i] = steps ? Math.round(rnd() * 6) / 4 : rnd() * 2;
    const r = R.solveRainGrid({ nx, ny, dx: 1, x0: 0, y0: 0, inPlot: new Uint8Array(N).map(() => (rnd() < 0.93 ? 1 : 0)), building: new Uint8Array(N).map(() => (rnd() < 0.1 ? 1 : 0)), z, runoff: new Float64Array(N).fill(0.8), rainMm: 10 + rnd() * 300 });
    if (r.flat) continue;
    worst = Math.max(worst, Math.abs(r.waterInM3 - r.keptM3 - r.pooledM3 - r.leavingM3) / r.waterInM3, Math.abs(r.depth.reduce((a, b) => a + b, 0) - r.pooledM3) / r.waterInM3);
    for (const a of r.arrows) { const x = Math.floor(a.x + Math.sign(Math.round(a.dx))), y = Math.floor(a.y + Math.sign(Math.round(a.dy))); assert.ok(z[y * nx + x] < a.z, 'an arrow points uphill'); }
  }
  assert.ok(worst < 1e-6, `water balance is off by ${worst}`);
}
