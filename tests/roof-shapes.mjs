// Roof shapes on any outline: every point of the plan is covered once, slopes are true, homes and areas do not change, and the
// roof stays with the building when it is split or mirrored. Also: pushing walls, parts of walls, and stepping back the top.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const R = await import('../web/js/roof-shapes.js'), P = await import('../web/js/poly.js');
const { newProject, massTop } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { splitBuildingAtFloor } = await import('../web/js/building-split.js');
const { mirrorBuilding } = await import('../web/js/building-mirror.js');
const { buildSheets, sheetSVG } = await import('../web/js/drawings.js');
const { toIFC, toOBJ } = await import('../web/js/exports.js');
const F = await import('../web/js/floor-range-footprint.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
const L = [[0, 0], [45, 0], [45, 16], [16, 16], [16, 40], [0, 40]], court = { outer: [[0, 0], [60, 0], [60, 50], [0, 50]], holes: [[[16, 16], [16, 34], [44, 34], [44, 16]]] };
const covers = (shapes, roof, name) => {
  const q = R.roofShape({ shapes, roof }); assert.ok(q, `${name} ${roof.kind}: a roof`);
  near(q.faces.filter((f) => !f.wall).reduce((t, f) => t + P.area2(f.pts), 0), P.regionArea(shapes), 0.02 * P.regionArea(shapes), `${name} ${roof.kind}: covers the plan once`);
  const k = Math.tan((roof.angle * Math.PI) / 180);
  for (const f of q.faces) if (!f.wall && !f.flat) {                      // the steepest line of every face has the slope asked for
    const [a, b, c] = f.pts, u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.abs(n[2]) > 0.5) near(Math.hypot(n[0], n[1]) / Math.abs(n[2]), k, 0.02 * k + 0.005, `${name} ${roof.kind}: slope`);
  }
  return q;
};
for (const kind of ['gable', 'hip', 'mansard', 'shed']) { covers([{ outer: L, holes: [] }], { kind, angle: 30 }, 'L'); covers([court], { kind, angle: 25 }, 'courtyard'); covers([{ outer: L.map((p) => P.rot(p, [3, 9], 0.7)), holes: [] }], { kind, angle: 30 }, 'turned L'); }
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let made = 0;
for (let i = 0; i < 260; i++) {
  let reg = P.rect(0, 0, 20 + rnd() * 40, 12 + rnd() * 10);
  for (let j = 0; j < 1 + Math.floor(rnd() * 3); j++) { const x = rnd() * 30, y = rnd() * 20 - 10; reg = P.union(reg, P.rect(x, y, x + 10 + rnd() * 25, y + 10 + rnd() * 25)); }
  if (reg.length !== 1) continue; made++; for (const kind of ['gable', 'hip', 'mansard', 'shed']) covers(reg, { kind, angle: 30 }, `random ${i}`);
}
assert.ok(made > 150);
// known heights
const bar = [{ outer: [[0, 0], [40, 0], [40, 16], [0, 16]], holes: [] }];
near(R.roofShape({ shapes: bar, roof: { kind: 'hip', angle: 45 } }).rise, 8, 1e-6, 'hip over 16 m at 45 degrees');
near(R.roofShape({ shapes: bar, roof: { kind: 'gable', angle: 45, turn: true } }).rise, 20, 1e-6, 'gable across the long side');
near(R.roofShape({ shapes: bar, roof: { kind: 'shed', angle: 45, low: 0 } }).rise, 16, 1e-6, 'one slope'); near(R.roofShape({ shapes: bar, roof: { kind: 'mansard', angle: 45, cap: 3 } }).rise, 3, 1e-6, 'cut hip stops at its height');
near(R.roofHeightAt({ shapes: bar, roof: { kind: 'hip', angle: 45 } }, [20, 3]), 3, 1e-6, 'height at a point'); assert.equal(R.roofHeightAt({ shapes: bar, roof: { kind: 'hip', angle: 45 } }, [90, 3]), 0);
assert.ok(R.roofIssue({ kind: 'dome' }) && R.roofIssue({ kind: 'hip', angle: 80 }) && !R.roofIssue({ kind: 'hip', angle: 30 }));

// a design: only volume and height change
const p = newProject('Roof'); p.site.plot = [[-30, -30], [90, -30], [90, 80], [-30, 80]]; p.site.frontEdges = [0];
const m = { id: 'a', name: 'A', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: L, holes: [] }] }, design = (q) => computeDesign(p, { id: 'x', name: 'X', masses: [q] });
const D0 = design(m), D1 = design({ ...m, roof: { kind: 'hip', angle: 30, color: '#884422' } });
assert.deepEqual([D1.gfa, D1.nia, D1.units, D1.parking.provided, D1.feasibility.revenue], [D0.gfa, D0.nia, D0.units, D0.parking.provided, D0.feasibility.revenue], 'homes, areas and money stay');
near(D1.masses[0].top - D0.masses[0].top, 8 * Math.tan(Math.PI / 6), 1e-6, 'the height limit sees the ridge');
assert.deepEqual(design({ ...m, roof: { kind: 'flat' } }).masses[0].top, D0.masses[0].top, 'flat is as before');
p.alternatives = [{ id: 'x', name: 'X', masses: [D1.masses[0].m] }];
assert.equal((toIFC(p, D1).match(/IFCROOF\(/g) || []).length, 1); assert.ok(!/NaN/.test(toOBJ(p, D1)));
near(Math.max(...toOBJ(p, D1).split('\n').filter((l) => l.startsWith('v ')).map((l) => +l.split(' ')[3])), D1.masses[0].top, 0.01, 'OBJ reaches the ridge');
assert.ok(buildSheets(p, D1, p.alternatives[0]).map(sheetSVG).every((s) => !/NaN|undefined/.test(typeof s === 'string' ? s : s.svg)), 'drawings');
// moves with the building
const { lower, upper } = splitBuildingAtFloor({ ...m, roof: { kind: 'hip', angle: 30 } }, 2, 'b'); assert.equal(lower.roof, undefined); assert.equal(upper.roof.kind, 'hip');
for (let low = 0; low < 6; low++) { const q = { ...m, roof: { kind: 'shed', angle: 20, low } }, r = mirrorBuilding(q, 'x', [0, 0]); for (const pt of [[5, 5], [40, 8], [8, 35]]) near(R.roofHeightAt(r, [-pt[0], pt[1]]), R.roofHeightAt(q, pt), 1e-6, `mirrored slope ${low}`); }
near(massTop(upper), massTop({ ...m, roof: { kind: 'hip', angle: 30 } }), 1e-6, 'same ridge after a split');

// walls
const box = { points: bar[0].outer, bows: [0, 0, 0, 0] }, size = (o) => P.ringArea(o.points);
near(size(F.pushWall(box, 0, 3)), 640 + 120, 1e-6, 'a whole wall'); near(size(F.pushWall(box, 0, 3, { from: 10, to: 20 })), 670, 0.01, 'a bay'); near(size(F.pushWall(box, 1, -4, { from: 0, to: 6 })), 640 - 24, 0.01, 'a corner cut out');
assert.equal(F.pushWall(box, 1, -4, { from: 0, to: 6 }).points.length, 6); assert.throws(() => F.pushWall(box, 0, -16)); assert.throws(() => F.pushWall(box, 0, -17)); assert.throws(() => F.pushWall(box, 0, -20, { from: 10, to: 20 }), /pieces/);
let n = 0; const back = F.stepBackTop({ ...m, shapes: bar }, 1, 2, () => `n${n++}`); assert.deepEqual(back.parts.map((q) => [q.floors, Math.round(P.regionArea(q.shapes))]), [[3, 640], [1, 432]]);
assert.throws(() => F.stepBackTop({ ...m, shapes: bar }, 1, 7.9, () => `n${n++}`), /Too little|Retain/);
console.log('roof-shapes: ok');
