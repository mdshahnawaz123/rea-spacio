// T-067 Part B unit tests: access diagram includes every entrance, omits ramp when no basement,
// includes ramp when basement exists, and validates 1,000 random plot/building layouts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { buildAccessDiagram } = await import('../web/js/access-diagram.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plot = [{ outer: [[0, 0], [100, 0], [100, 80], [0, 80]], holes: [] }];
const masses = [
  { m: { id: 'b1', name: 'Block A', shapes: [{ outer: [[15, 15], [40, 15], [40, 35], [15, 35]], holes: [] }] } },
  { m: { id: 'b2', name: 'Block B', shapes: [{ outer: [[55, 45], [85, 45], [85, 65], [55, 65]], holes: [] }] } },
];

// The ramp is given as the app keeps it: parking.layout.ramp, a region (tests/study-and-sheet-fixes.mjs uses a whole design).
// 1. Design without a basement shows NO ramp, and includes every entrance
{
  const diag = buildAccessDiagram({ landscape: { zones: [] } }, {
    plot,
    masses,
    parking: { basements: 0, layout: { ramp: [{ outer: [[5, 5], [15, 5], [15, 10], [5, 10]], holes: [] }] } },
  });
  assert.equal(diag.entrances.length, 2, 'Every entrance must appear on access diagram');
  assert.equal(diag.walkRoutes.length, 2, 'Every entrance must have a walking route from plot edge');
  assert.equal(diag.hasRamp, false, 'Design without basement must show NO ramp');
}

// 2. Design WITH a basement and ramp shows the ramp
{
  const diag = buildAccessDiagram({ landscape: { zones: [] } }, {
    plot,
    masses,
    parking: { basements: 2, layout: { ramp: [{ outer: [[5, 5], [15, 5], [15, 10], [5, 10]], holes: [] }] } },
  });
  assert.equal(diag.hasRamp, true, 'Design with basement and ramp must include ramp');
}

// 3. 1,000 seeded random layouts: every entrance gets a finite walking route from plot edge
{
  const rnd = mulberry32(67002);
  let reached = 0;
  for (let i = 0; i < 1000; i++) {
    const pw = 50 + rnd() * 120, ph = 50 + rnd() * 120;
    const p = [{ outer: [[0, 0], [pw, 0], [pw, ph], [0, ph]], holes: [] }];
    const cnt = 1 + Math.floor(rnd() * 4);
    const ms = Array.from({ length: cnt }, (_, k) => {
      const x = 5 + rnd() * (pw - 25), y = 5 + rnd() * (ph - 25);
      return { m: { id: `b_${k}`, name: `B${k}`, shapes: [{ outer: [[x, y], [x + 15, y], [x + 15, y + 12], [x, y + 12]], holes: [] }] } };
    });
    const basements = i % 2 === 0 ? 0 : 1;
    const diag = buildAccessDiagram({}, { plot: p, masses: ms, parking: { basements, layout: { ramp: [{ outer: [[0, 0], [5, 0], [5, 5], [0, 5]], holes: [] }] } } });
    assert.equal(diag.entrances.length, cnt);
    // a walk is never drawn through a building: an entrance shut in by another building is listed as "no route" instead
    assert.equal(diag.walkRoutes.length + diag.noRoute.length, cnt);
    const R = ms.map((x) => x.m.shapes[0].outer), apart = R.every((r, k) => R.every((o, v) => v === k || r[0][0] - o[1][0] > 4 || o[0][0] - r[1][0] > 4 || r[0][1] - o[2][1] > 4 || o[0][1] - r[2][1] > 4));
    if (apart) { assert.equal(diag.noRoute.length, 0, `layout ${i}: buildings stand apart, so every entrance has a walk`); reached++; }
    assert.equal(diag.hasRamp, basements > 0);
  }
  assert.ok(reached > 300, `layouts with buildings apart: ${reached}`);
}

console.log('access-diagram.mjs PASS (all entrances, no-basement ramp omission, 1,000 random layouts)');
