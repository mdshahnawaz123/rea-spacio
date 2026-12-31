// Push or pull one whole wall on a range of floors (web/js/floor-range-footprint.js: pushFloorRangeFace).
// "10 floors: extend only the 5th floor and above."
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { createBuilding } = await import('../web/js/building.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { floorBase } = await import('../web/js/parametric.js');
const { pushFloorRangeFace, editFloorRangeFootprint } = await import('../web/js/floor-range-footprint.js');

let checks = 0, n = 0;
const id = () => `part${++n}`;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const block = () => createBuilding([[0, 0], [20, 0], [20, 20], [0, 20]], { name: 'Tower', use: 'residential', floors: 10, ftf: 3.2 });
const area = (m) => P.regionArea(m.shapes);
// which edge is the east wall (x = 20)?
const eastEdge = (m) => { const r = m.outline?.points || m.shapes[0].outer; return r.findIndex((a, i) => a[0] === 20 && r[(i + 1) % r.length][0] === 20); };

// 1. ten floors, pull the east wall 4 m out on floors 5–10 (0-based 4–9): two stacked volumes
{
  const m = block(), before = JSON.stringify(m), e = eastEdge(m);
  ok(e >= 0, 'east wall found');
  const { parts, editedId } = pushFloorRangeFace(m, 4, 9, e, 4, id);
  eq(JSON.stringify(m), before, 'the original building is not changed until the result is applied');
  eq(parts.map((p) => p.floors), [4, 6], 'lower 4 floors + upper 6 floors');
  near(area(parts[0]), 400, 0.01, 'floors 1–4 keep 20 × 20 m');
  near(area(parts[1]), 480, 0.01, 'floors 5–10 are 24 × 20 m');
  eq(parts[1].id, editedId, 'the edited volume is the upper one');
  near(parts[1].base, floorBase(m, 4), 0.001, 'the upper volume starts at the 5th floor level');
  const xs = parts[1].shapes[0].outer.map((p) => p[0]);
  eq([Math.min(...xs), Math.max(...xs)], [0, 24], 'only the east wall moved; the west wall stays at x = 0');
  eq(parts.map((p) => p.name), ['Tower · Floors 1 to 4', 'Tower · Floors 5 to 10'], 'named by level range');
  // through the design: GFA grows by 6 floors × 80 m² of gross area, height and storeys unchanged
  const p = newProject('Face range');
  p.site.plot = [[-20, -20], [60, -20], [60, 60], [-20, 60]];
  const D0 = computeDesign(p, { masses: [m] }), D1 = computeDesign(p, { masses: parts });
  near(D1.height, D0.height, 0.001, 'same height'); eq(D1.storeys, D0.storeys, 'same storey count');
  ok(D1.gfa > D0.gfa + 300 && D1.gfa < D0.gfa + 6 * 80 + 1, `GFA grows by up to 480 m² (${Math.round(D1.gfa - D0.gfa)})`);
}

// 2. push in (a setback): floors 8–10 step back 5 m on the east side
{
  const m = block(), { parts } = pushFloorRangeFace(m, 7, 9, eastEdge(m), -5, id);
  eq(parts.map((p) => p.floors), [7, 3], 'lower 7 + upper 3');
  near(area(parts[1]), 300, 0.01, 'the top three floors are 15 × 20 m');
}

// 3. a middle band gives three volumes; the whole building gives one (same as a normal face push)
{
  const m = block(), e = eastEdge(m);
  const mid = pushFloorRangeFace(m, 3, 5, e, 2, id).parts;
  eq(mid.map((p) => p.floors), [3, 3, 4], 'below, band, above');
  eq(mid.map((p) => Math.round(area(p))), [400, 440, 400], 'only the band changes');
  const all = pushFloorRangeFace(m, 0, 9, e, 2, id).parts;
  eq([all.length, Math.round(area(all[0]))], [1, 440], 'all floors: one volume');
}

// 4. clear refusals; the partial-edge tool still works after the refactor
{
  const m = block(), e = eastEdge(m);
  assert.throws(() => pushFloorRangeFace(m, 4, 9, e, 0.05, id), /at least 0\.1 m/); checks++;
  assert.throws(() => pushFloorRangeFace(m, 6, 3, e, 2, id), /floor range/); checks++;
  assert.throws(() => pushFloorRangeFace(m, 4, 10, e, 2, id), /floor range/); checks++;
  assert.throws(() => pushFloorRangeFace(m, 4, 9, 9, 2, id), /edge/); checks++;
  assert.throws(() => pushFloorRangeFace(m, 4, 9, e, -30, id), /cross itself|smaller than 4 m²/); checks++;
  assert.throws(() => pushFloorRangeFace(m, 4, 9, e, 25, id), /half the footprint overlap/); checks++;
  const part = editFloorRangeFootprint(m, 4, 9, e, 5, 15, 3, id).parts;
  near(area(part[1]), 430, 0.01, 'partial-edge extension still adds 10 m × 3 m');
}
console.log(`floor-range-face: ${checks} checks passed`);
