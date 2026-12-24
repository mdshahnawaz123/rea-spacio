// Roof cost on the slopes, eaves and roof windows: flat roofs keep their figures; a shaped roof is measured on its slopes,
// eaves hang below the wall top without moving the ridge or any floor area, roof windows stay clear of ridges and edges.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const R = await import('../web/js/roof-shapes.js'), P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { costPlan, costPlanCSV, projectDataSheet } = await import('../web/js/submission.js');
const { computeCarbonScorecard } = await import('../web/js/carbon-scorecard.js');
const { buildingParts } = await import('../web/js/parametric.js');
const { buildSheets, sheetSVG } = await import('../web/js/drawings.js');
const { toIFC, toOBJ } = await import('../web/js/exports.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
const bar = [{ outer: [[0, 0], [20, 0], [20, 10], [0, 10]], holes: [] }], L = [{ outer: [[0, 0], [30, 0], [30, 10], [10, 10], [10, 24], [0, 24]], holes: [] }];
const c = Math.cos(Math.PI / 6), at = (shapes, roof) => ({ shapes, roof });
// area on the slopes = plan area of the roof / cos(slope), eaves included
for (const kind of ['hip', 'gable', 'shed']) {
  near(R.roofSurfaceArea(at(bar, { kind, angle: 30 })), 200 / c, 0.05, `${kind} area`);
  const wide = { hip: 21 * 11, gable: 21 * 11, shed: 21 * 11 }[kind];
  near(R.roofSurfaceArea(at(bar, { kind, angle: 30, eaves: 0.5 })), wide / c, 0.3, `${kind} area with eaves`);
}
near(R.roofSurfaceArea(at(bar, { kind: 'mansard', angle: 45, cap: 2 })), 16 * 6 + (200 - 96) / Math.cos(Math.PI / 4), 0.05, 'cut hip: flat top and slopes');
assert.equal(R.roofSurfaceArea({ shapes: bar }), null); assert.equal(R.roofSurfaceArea(at(bar, { kind: 'flat' })), null);
// eaves: same surface over the building, hanging below the wall top outside it
for (const shapes of [bar, L]) for (const kind of ['hip', 'gable', 'mansard', 'shed']) {
  const plain = at(shapes, { kind, angle: 30 }), over = at(shapes, { kind, angle: 30, eaves: 0.8 });
  assert.ok(R.roofShape(over), `${kind} with eaves`);
  for (const p of [[2, 2], [5, 5], [8, 8], [15, 4]]) near(R.roofHeightAt(over, p), R.roofHeightAt(plain, p), 0.02, `${kind}: unchanged over the building at ${p}`);
  if (kind !== 'shed') near(R.roofShape(over).rise, R.roofShape(plain).rise, 0.02, `${kind}: the ridge stays`);
  const low = Math.min(...R.roofShape(over).faces.flatMap((f) => f.pts.map((q) => q[2])));
  near(low, -0.8 * Math.tan(Math.PI / 6), 0.02, `${kind}: the eaves hang below the wall top`);
}
// a gable's end wall stays on the building; its slopes pass it
const g = R.roofShape(at(bar, { kind: 'gable', angle: 30, eaves: 0.6 }));
for (const f of g.faces.filter((q) => q.wall)) for (const p of f.pts) assert.ok(Math.abs(p[0]) < 0.02 || Math.abs(p[0] - 20) < 0.02, `end wall on the wall: ${p}`);
near(Math.min(...g.faces.filter((q) => !q.wall).flatMap((f) => f.pts.map((p) => p[0]))), -0.6, 0.02, 'verge');
// roof windows: the number asked, on the slopes, clear of every edge; fewer when they do not fit
for (const kind of ['gable', 'hip', 'mansard', 'shed']) {
  const q = R.roofShape(at(L, { kind, angle: 35, cap: 3, sky: { n: 6, w: 0.8, l: 1.2 } }));
  assert.equal(q.lights.length, 6, `${kind}: six windows`);
  for (const s of q.lights) {
    for (const [x, y, h] of s.pts) { assert.ok(P.inRing([x, y], L[0].outer), `${kind}: over the building`); near(h, R.roofHeightAt(at(L, { kind, angle: 35, cap: 3 }), [x, y]) + 0.06, 0.02, `${kind}: lies on the roof`); }
    near(Math.hypot(...s.pts[3].map((v, i) => v - s.pts[0][i])), 1.2, 0.02, 'length up the slope');
  }
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) assert.ok(Math.hypot(...[0, 1].map((k) => (q.lights[i].pts[0][k] + q.lights[i].pts[2][k] - q.lights[j].pts[0][k] - q.lights[j].pts[2][k]) / 2)) > 0.8, `${kind}: windows apart`);
}
const many = R.roofShape(at(bar, { kind: 'hip', angle: 30, sky: { n: 60, w: 2, l: 2.5 } })); assert.ok(many.lights.length > 0 && many.lights.length < 20, `only what fits: ${many.lights.length}`);
assert.equal(R.roofShape(at(bar, { kind: 'hip', angle: 30, sky: { n: 4, w: 2, l: 2.5 } })).faces.length, R.roofShape(at(bar, { kind: 'hip', angle: 30 })).faces.length);
assert.ok(R.roofIssue({ kind: 'hip', eaves: 2 }) && R.roofIssue({ kind: 'hip', sky: { n: 1.5, w: 1, l: 1 } }) && !R.roofIssue({ kind: 'hip', eaves: 0, sky: { n: 0, w: 0.8, l: 1.2 } }));

// a design: cost, carbon, data sheet, drawings and exports
const p = newProject('Roof extras'); p.site.plot = [[-30, -30], [60, -30], [60, 60], [-30, 60]]; p.site.frontEdges = [0];
p.feasibility = { ...p.feasibility, rate_roof: 800, rate_windows: 900 };
const base = { id: 'a', name: 'A', use: 'residential', base: 0, floors: 2, ftf: 3.2, shapes: bar }, design = (roof) => computeDesign(p, { id: 'x', name: 'X', masses: [roof ? { ...base, roof } : structuredClone(base)] });
const D0 = design(null), DF = design({ kind: 'flat', eaves: 1, sky: { n: 4, w: 1, l: 1 } }), D1 = design({ kind: 'hip', angle: 30, eaves: 0.5, sky: { n: 4, w: 0.8, l: 1.2 } });
const row = (D, k) => costPlan(p, D).rows.find((r) => r.key === k);
assert.equal(costPlanCSV(costPlan(p, DF)), costPlanCSV(costPlan(p, D0)), 'a flat roof prices to the cent as before');
assert.equal(row(D0, 'roof').amount, 160000); assert.equal(row(D0, 'roof').quantity, 200);
near(row(D1, 'roof').quantity, 21 * 11 / c, 0.3, 'sloped roof area'); near(row(D1, 'roof').amount, 800 * 21 * 11 / c, 250, 'priced on the slopes');
near(row(D1, 'windows').quantity - row(D0, 'windows').quantity, 4 * 0.96, 0.11, 'roof glass is added'); assert.equal(row(D1, 'external_walls').quantity, row(D0, 'external_walls').quantity, 'walls stay');
assert.deepEqual([D1.gfa, D1.nia, D1.units], [D0.gfa, D0.nia, D0.units], 'floor areas stay');
assert.equal(projectDataSheet(p, D0).filter((r) => /Roof/.test(r.item)).length, 0); assert.equal(projectDataSheet(p, D1).filter((r) => /Roof/.test(r.item)).length, 2);
const k0 = computeCarbonScorecard(p, D0), k1 = computeCarbonScorecard(p, D1);
assert.ok(k1.embodied.glazingTco2 > k0.embodied.glazingTco2 && k1.geometry.totalGlazedArea === k0.geometry.totalGlazedArea && k0.geometry.roofGlazedArea === undefined);
assert.equal(buildingParts(D1.masses[0].m).roofLights.length, 4);
p.alternatives = [{ id: 'x', name: 'X', masses: [D1.masses[0].m] }];
const ifc = toIFC(p, D1); assert.equal((ifc.match(/IFCWINDOW\('[^']*',[^,]*,'Roof light/g) || []).length, 4); assert.equal((ifc.match(/\.SKYLIGHT\./g) || []).length, 4); assert.match(ifc, /Qto_RoofBaseQuantities/);
for (const [n, t] of [["obj", toOBJ(p, D1)], ["ifc", ifc]]) assert.ok(!/[(, =]-?NaN[,)\s]/.test(t), `no NaN numbers in ${n}`);
const sheets = buildSheets(p, D1, p.alternatives[0]).map(sheetSVG).map((s) => (typeof s === 'string' ? s : s.svg)); assert.ok(sheets.every((s) => !/NaN|undefined/.test(s)), 'drawings');
console.log('roof-extras: ok');
