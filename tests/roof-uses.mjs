// T-067 Part A unit tests: 1,000 random roof splits verifying area sum within 0.5%,
// zones stay inside roof edge & off cores, solar area only when solar zone drawn, and cost only when rate typed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
import * as P from '../web/js/poly.js';
import {
  ROOF_USE_KINDS,
  usableRoofRegion,
  clipRoofZone,
  splitRoofIntoZones,
  summarizeRoofUses,
} from '../web/js/roof-uses.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Designs without roof zones keep every figure (hasZones = false, solarArea = null, totalCost = null)
{
  const m = { id: 'm1', shapes: [{ outer: [[0, 0], [30, 0], [30, 20], [0, 20]], holes: [] }] };
  const s = summarizeRoofUses([m], []);
  assert.equal(s.hasZones, false);
  assert.equal(s.solarArea, null);
  assert.equal(s.totalCost, null);
}

// 2. Clipped zone stays inside roof edge and off stair/lift core
{
  const m = { id: 'm1', shapes: [{ outer: [[0, 0], [30, 0], [30, 20], [0, 20]], holes: [] }] };
  const core = [{ outer: [[12, 8], [18, 8], [18, 12], [12, 12]], holes: [] }]; // 24 m2 core
  const oversized = [[-10, -10], [40, -10], [40, 30], [-10, 30]];
  const clipped = clipRoofZone(oversized, m, core);
  const area = P.regionArea(clipped);
  assert.ok(Math.abs(area - (600 - 24)) < 0.1, `expected 576 m2, got ${area}`);
  assert.equal(P.regionArea(P.intersect(clipped, core)), 0, 'zone must not overlap stair/lift core');
}

// 3. 1,000 seeded random roof splits: areas add up to usable roof within 0.5% and have merge ids
{
  const rnd = mulberry32(67001);
  const kinds = Object.keys(ROOF_USE_KINDS);
  for (let i = 0; i < 1000; i++) {
    const w = 12 + rnd() * 60;
    const d = 10 + rnd() * 45;
    const m = { id: `m_${i}`, shapes: [{ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [] }] };
    const core = [{ outer: [[w * 0.4, d * 0.4], [w * 0.55, d * 0.4], [w * 0.55, d * 0.55], [w * 0.4, d * 0.55]], holes: [] }];
    const usableArea = P.regionArea(usableRoofRegion(m, core));
    const nZones = 2 + Math.floor(rnd() * 5);
    const specs = Array.from({ length: nZones }, (_, k) => ({
      kind: kinds[(i + k) % kinds.length],
      share: 10 + rnd() * 50,
      rate: k === 0 && i % 3 === 0 ? 250 : '',
    }));
    const zones = splitRoofIntoZones(m, specs, core);
    const sumA = zones.reduce((t, z) => t + z.area, 0);
    const errPct = (100 * Math.abs(sumA - usableArea)) / usableArea;
    assert.ok(errPct < 0.5, `case ${i}: roof split error ${errPct}% >= 0.5%`);
    for (const z of zones) {
      assert.ok(z.id.startsWith('ru_'), 'zone must have merge id');
      assert.equal(P.regionArea(P.intersect(z.shapes, core)), 0, 'zone must stay off core');
    }
    const summary = summarizeRoofUses([m], zones, { [m.id]: core });
    const hasSolarSpec = specs.some((s) => s.kind === 'solar');
    assert.equal(summary.solarArea != null, hasSolarSpec, 'solarArea must be present iff solar zone exists');
    if (i % 3 === 0) assert.ok(summary.totalCost > 0, 'cost computed when rate typed');
    else assert.equal(summary.totalCost, null, 'cost must be null when no rate typed');
  }
}

console.log('roof-uses.mjs PASS (empty parity, core exclusion, 1,000 random roof splits within 0.5%)');
