// Landscape layer: zones, roof gardens, trees, canopy, cost, checks and What-if lines (web/js/landscape.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const LS = await import('../web/js/landscape.js');
const L = await import('../web/js/impact-ledger.js');

const near = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);
function scenario() {
  const project = newProject('Landscape test');
  project.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  const tower = createBuilding([[40, 30], [60, 30], [60, 50], [40, 50]], { name: 'Tower', use: 'residential', floors: 10, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4 } });
  return { project, alt: { id: 'a1', name: 'Option', masses: [tower], landscape: LS.emptyLandscape() }, tower };
}

// 1. No landscape: figures are zero and feasibility is exactly as before (construction formula unchanged)
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  assert.equal(D.landscape.empty, true);
  assert.equal(D.landscape.cost, 0);
  near(D.landscape.openArea, 8000 - 400, 0.01);
  const f = { build_cost: 4500, basement_cost: 2200, surface_parking_cost: 250, ...project.feasibility };
  near(D.feasibility.construction, D.gross * f.build_cost + D.feasibility.basementArea * f.basement_cost + D.feasibility.surfaceParkingCost, 0.5);
  assert.equal(D.feasibility.landscapeCost, 0);
  assert.equal(D.checks.filter((c) => c.group === 'Landscape').length, 0, 'no landscape rows without targets');
}

// 2. Zones: exact areas, the part under the building is not counted, a later zone sits on top of an earlier one
{
  const { project, alt } = scenario();
  alt.landscape.zones.push(LS.makeZone('lawn', [[0, 0], [50, 0], [50, 40], [0, 40]]));      // 2000 m², 100 m² under the tower
  alt.landscape.zones.push(LS.makeZone('paving', [[0, 0], [20, 0], [20, 10], [0, 10]]));    // 200 m² on top of the lawn
  alt.landscape.zones.push(LS.makeZone('water', [[70, 60], [80, 60], [80, 70], [70, 70]])); // 100 m²
  const D = computeDesign(project, alt), F = D.landscape;
  near(F.byKind.paving, 200);
  near(F.byKind.lawn, 2000 - 100 - 200);
  near(F.byKind.water, 100);
  near(F.groundSoft, 1700); near(F.hard, 200); near(F.water, 100);
  near(F.unassigned, 7600 - 2000);
  near(F.greenPct, 100 * 1700 / 8000);
  assert.ok(F.issues.some((i) => /Lawn: 100 m² outside the open plot/.test(i)), F.issues.join(' | '));
  assert.deepEqual(F.zones.map((z) => z.kind), ['lawn', 'paving', 'water'], 'zones keep their drawing order');
}

// 3. Roof garden: roof minus setback, counted as green; skipped (with a message) if the building goes
{
  const { project, alt, tower } = scenario();
  alt.landscape.zones.push(LS.makeRoofGarden(tower, 'planting', 1.5));
  let F = computeDesign(project, alt).landscape;
  near(F.roofSoft, 17 * 17, 0.5);
  near(F.green, F.roofSoft);
  assert.equal(F.zones[0].level, 'roof');
  near(F.zones[0].top, computeDesign(project, alt).masses[0].top, 0.01);
  alt.masses = [];
  F = computeDesign(project, alt).landscape;
  assert.equal(F.roofSoft, 0);
  assert.ok(F.issues.some((i) => /no longer exists/.test(i)));
  assert.throws(() => LS.makeRoofGarden(tower, 'paving'), /lawn or planting/);
  assert.throws(() => LS.makeRoofGarden(null), /Select a building/);
}

// 4. Trees: those inside the building or outside the plot are not counted; canopy is clipped and overlaps count once
{
  const { project, alt } = scenario();
  alt.landscape.trees.push(...LS.makeTrees([[10, 60], [13, 60]], { canopy: 6 }));   // two overlapping crowns
  alt.landscape.trees.push(...LS.makeTrees([[50, 40], [150, 40]], { canopy: 6 }));  // one in the tower, one off the plot
  const F = computeDesign(project, alt).landscape;
  assert.equal(F.trees, 2);
  assert.equal(F.treesBlocked, 2);
  assert.ok(F.issues.some((i) => /2 trees inside a building or outside the plot are not counted/.test(i)));
  const one = Math.PI * 9 * 0.98;  // a 20-sided circle is ~1.6% smaller than the true circle
  assert.ok(F.canopyArea > one && F.canopyArea < 2 * one, `overlap counted once: ${F.canopyArea}`);
  near(F.canopyPct, 100 * F.canopyArea / F.openArea, 1e-9);
}

// 5. Tree rows: a tree every `spacing` metres along the whole line, starting at the first point
{
  assert.equal(LS.makeTrees([[0, 0], [40, 0]], { spacing: 8 }).length, 6);           // 0, 8, … 40
  const bent = LS.makeTrees([[0, 0], [20, 0], [20, 20]], { spacing: 10 });            // 40 m along the line
  assert.deepEqual(bent.map((t) => [t.x, t.y]), [[0, 0], [10, 0], [20, 0], [20, 10], [20, 20]]);
  assert.throws(() => LS.makeTrees([[0, 0], [10, 0]], { spacing: 1 }), /2–100 m/);
  assert.throws(() => LS.makeTrees([[0, 0]], { canopy: 0.5 }), /1–30 m/);
  assert.throws(() => LS.makeTrees([]), /Click where/);
  assert.throws(() => LS.makeZone('lawn', [[0, 0], [1, 0]]), /simple outline/);
  assert.throws(() => LS.makeZone('helipad', [[0, 0], [10, 0], [10, 10]]), /landscape type/);
  assert.throws(() => LS.makeZone('lawn', [[0, 0], [10, 10], [10, 0], [0, 10]]), /simple outline/); // self-crossing
}

// 6. Cost on the user's rates, added to construction exactly once; checks only for targets that are set
{
  const { project, alt, tower } = scenario();
  alt.landscape.zones.push(LS.makeZone('lawn', [[0, 0], [30, 0], [30, 20], [0, 20]]));  // 600 m²
  alt.landscape.zones.push(LS.makeRoofGarden(tower, 'lawn', 1.5));                     // 289 m²
  alt.landscape.trees.push(...LS.makeTrees([[5, 70], [15, 70], [25, 70]], { canopy: 6 }));
  const base = computeDesign(project, alt);
  project.landscape = { rates: { lawn: 100, tree: 2000, roof_extra: 50 }, targets: { min_green_pct: 20, min_canopy_pct: 1, bays_per_tree: 10 } };
  const D = computeDesign(project, alt), F = D.landscape;
  near(F.cost, 600 * 100 + 289 * 150 + 3 * 2000, 1);
  near(D.feasibility.landscapeCost, F.cost, 1e-6);
  near(D.feasibility.construction - base.feasibility.construction, F.cost, 1e-3);
  const rows = D.checks.filter((c) => c.group === 'Landscape');
  assert.deepEqual(rows.map((r) => r.rule), ['Green area (ground + roof)', 'Tree canopy', 'Trees for surface parking']);
  assert.equal(rows[0].status, 'fail');  // (600 + 289) / 8000 = 11% < 20%
  assert.equal(rows[1].status, 'ok');
  assert.equal(rows[2].status, 'ok');    // no surface bays → 0 trees needed
}

// 7. What-if: landscape rates are settable and flow through cost and profit; floors keep the roof garden
{
  const { project, alt, tower } = scenario();
  alt.landscape.zones.push(LS.makeZone('lawn', [[0, 0], [30, 0], [30, 20], [0, 20]]));
  alt.landscape.zones.push(LS.makeRoofGarden(tower));
  const r = L.validateChange(project, alt, { op: 'set', path: 'landscape.rates.lawn', value: 200 });
  assert.equal(r.ok, true, r.errors.join('; '));
  const keys = r.ledger.map((l) => l.key);
  for (const k of ['landscape_cost', 'construction', 'total_cost', 'profit']) assert.ok(keys.includes(k), `${k} in ${keys}`);
  near(r.ledger.find((l) => l.key === 'landscape_cost').delta, 600 * 200, 1);
  const up = L.validateChange(project, alt, { op: 'floors', massId: tower.id, delta: 2 });
  assert.equal(up.ok, true);
  assert.equal(up.D.landscape.zones.find((z) => z.level === 'roof').top > computeDesign(project, alt).landscape.zones.find((z) => z.level === 'roof').top, true, 'the roof garden rises with the roof');
  assert.ok(!up.ledger.some((l) => l.key === 'green_pct'), 'green area unchanged by floors');
  assert.equal(L.validateChange(project, alt, { op: 'set', path: 'landscape.targets.min_green_pct', value: 150 }).ok, false);
  // determinism
  assert.equal(JSON.stringify(computeDesign(project, alt).landscape.byKind), JSON.stringify(computeDesign(project, alt).landscape.byKind));
}

// 8. Review 2026-11-09: a saved zone of an unknown type (hand-edited or newer file) is skipped and reported, not counted
{
  const { project, alt, tower } = scenario();
  alt.landscape.zones.push({ ...LS.makeZone('lawn', [[0, 0], [30, 0], [30, 20], [0, 20]]), kind: 'moonrock' });
  alt.landscape.zones.push({ ...LS.makeRoofGarden(tower), kind: 'moonrock' });
  const LF = computeDesign(project, alt).landscape;
  assert.equal(LF.roofSoft, 0, 'unknown roof zone not counted as green');
  assert.ok(LF.issues.some((i) => /unknown type/.test(i)), LF.issues.join('; '));
  assert.ok(LF.zones.every((z) => z.kind !== 'moonrock'), 'unknown zones not listed');
}

console.log('landscape: all tests passed');
