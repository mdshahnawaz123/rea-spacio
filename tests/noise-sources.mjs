// T-062 unit tests: +3.0 dB equal sources, -6.0 dB per doubling on open ground,
// 1,000 seeded random noise-wall positions (never louder behind wall), and before/after comparison.
import assert from 'node:assert/strict';
import {
  NOISE_FORMULAS,
  energySumDb,
  pointSourceDb,
  lineSourceDb,
  wallAttenuationDb,
  makeNoiseSource,
  makeNoiseWall,
  compareNoiseRuns,
} from '../web/js/noise-sources.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Named formulas are present
assert.ok(NOISE_FORMULAS.road && NOISE_FORMULAS.point && NOISE_FORMULAS.line && NOISE_FORMULAS.barrier);

// 2. Two equal sources give +3.0 dB
{
  const sum = energySumDb([70, 70]);
  assert.ok(Math.abs(sum - 73.0103) < 0.01, `expected ~73.01 dB, got ${sum}`);
  const sum2 = energySumDb([58.5, 58.5]);
  assert.ok(Math.abs(sum2 - 61.5103) < 0.01, `expected ~61.51 dB, got ${sum2}`);
}

// 3. Point source falls exact 6.0 dB per doubling of distance on open ground
{
  const src = makeNoiseSource({ kind: 'point', name: 'Chiller', levelDb: 100, pts: [[0, 0]], height: 1.5 });
  const d10 = pointSourceDb(src, [10, 1.5, 0]);
  const d20 = pointSourceDb(src, [20, 1.5, 0]);
  const d40 = pointSourceDb(src, [40, 1.5, 0]);
  const d80 = pointSourceDb(src, [80, 1.5, 0]);
  assert.ok(Math.abs((d10 - d20) - 6.0206) < 0.03, `expected ~6.02 dB drop 10->20m, got ${d10 - d20}`);
  assert.ok(Math.abs((d20 - d40) - 6.0206) < 0.03, `expected ~6.02 dB drop 20->40m, got ${d20 - d40}`);
  assert.ok(Math.abs((d40 - d80) - 6.0206) < 0.03, `expected ~6.02 dB drop 40->80m, got ${d40 - d80}`);
}

// 4. 1,000 seeded random positions: a noise wall NEVER makes noise louder behind it
{
  const rnd = mulberry32(62001);
  const wall = makeNoiseWall({ name: 'Barrier', pts: [[-50, 0], [50, 0]], height: 4.5 });
  const srcPt = makeNoiseSource({ kind: 'point', name: 'Plant', levelDb: 102, pts: [[0, -20]], height: 1.5 });
  const srcLine = makeNoiseSource({ kind: 'line', name: 'Rail', levelDb: 74, pts: [[-40, -25], [40, -25]], height: 0.8 });

  let screenedCount = 0;
  for (let i = 0; i < 1000; i++) {
    const rx = (rnd() - 0.5) * 90;
    const ry = 1 + rnd() * 60; // behind wall (y > 0)
    const rh = 1 + rnd() * 12;
    const rec3 = [rx, rh, -ry];

    const att = wallAttenuationDb([0, 1.5, 20], rec3, [wall]);
    assert.ok(att >= 0 && att <= 20, `wall attenuation out of bounds: ${att}`);

    const ptNoWall = pointSourceDb(srcPt, rec3, []);
    const ptWithWall = pointSourceDb(srcPt, rec3, [wall]);
    assert.ok(ptWithWall <= ptNoWall + 1e-9, `point source louder behind wall at case ${i}: ${ptWithWall} > ${ptNoWall}`);
    if (ptWithWall < ptNoWall - 0.5) screenedCount++;

    const lnNoWall = lineSourceDb(srcLine, rec3, []).db;
    const lnWithWall = lineSourceDb(srcLine, rec3, [wall]).db;
    assert.ok(lnWithWall <= lnNoWall + 1e-9, `line source louder behind wall at case ${i}: ${lnWithWall} > ${lnNoWall}`);
  }
  assert.ok(screenedCount > 200, `expected >200 screened positions out of 1000, got ${screenedCount}`);
}

// 5. Validation & merge IDs
{
  const s = makeNoiseSource({ kind: 'point', levelDb: 90, pts: [[1, 2]] });
  const w = makeNoiseWall({ pts: [[0, 0], [10, 0]], height: 3 });
  assert.ok(s.id.startsWith('ns_'));
  assert.ok(w.id.startsWith('nw_'));
  assert.throws(() => makeNoiseSource({ kind: 'point', levelDb: '', pts: [[1, 2]] }));
  assert.throws(() => makeNoiseWall({ pts: [[0, 0]], height: 3 }));
}

// 6. Before and after comparison
{
  const before = [
    { mass: 'A', floor: 1, unit: 1, level: 68.0 },
    { mass: 'A', floor: 1, unit: 2, level: 62.0 },
    { mass: 'A', floor: 2, unit: 1, level: 55.0 },
  ];
  const after = [
    { mass: 'A', floor: 1, unit: 1, level: 63.5 }, // -4.5 -> better
    { mass: 'A', floor: 1, unit: 2, level: 62.4 }, // +0.4 -> same
    { mass: 'A', floor: 2, unit: 1, level: 58.2 }, // +3.2 -> worse
  ];
  const cmp = compareNoiseRuns(before, after, 65);
  assert.equal(cmp.better, 1);
  assert.equal(cmp.same, 1);
  assert.equal(cmp.worse, 1);
  assert.equal(cmp.beforeAbove, 1);
  assert.equal(cmp.afterAbove, 0);
}

console.log('noise-sources.mjs PASS (+3 dB, -6 dB/doubling, 1,000 random wall cases, before/after)');
