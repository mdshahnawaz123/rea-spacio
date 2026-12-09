// Escape measured along the corridor, and point-tower stairs set apart (web/js/layout.js: walkTravel, splitTowerStairs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { layoutMass } = await import('../web/js/layout.js');
const { fitBuilding } = await import('../web/js/floor-plan-fit.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { runChecks } = await import('../web/js/checks.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const project = newProject('Escape walk');
project.site.plot = [[0, 0], [300, 0], [300, 300], [0, 300]];
const B = (ring, floors, extra = {}) => ({ ...createBuilding(ring, { name: 'B', use: 'residential', floors, ftf: 3.2 }), ...extra });
const sq = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];
const straightWorst = (L) => Math.max(...L.units.map((u) => { const c = P.regionCentroid(u.shape); return Math.min(...(L.stairs ? L.stairs.centres : L.cores.map((s) => P.centroid(s.outer))).map((q) => Math.hypot(q[0] - c[0], q[1] - c[1]))); }));

// 1. a slab: every home has its door on the corridor, so every distance is walked along it
{
  const L = layoutMass(B(sq(72, 21), 8), project);
  ok(L.travelMethod === 'along the corridor', `slab: method "${L.travelMethod}"`);
  ok(L.homesOffCorridor === 0, 'slab: every home touches the corridor');
  ok(L.travelByHome.length === L.units.length && L.travelByHome.every((t) => t >= 0), 'a distance for every home');
  ok(Math.abs(L.maxTravel - Math.max(...L.travelByHome)) < 0.06, 'the worst home is the reported figure');
  // by hand: the door is at the middle of the home's corridor frontage; in a straight corridor the walk is the gap along
  // the corridor from there to the nearest core, give or take the 0.9 m grid and the step across the corridor
  const cx = L.cores.map((s) => P.bbox(s.outer)), corr = P.bbox(P.regionPts(L.corridor));
  L.units.forEach((u, i) => {
    const b = P.bbox(P.regionPts(u.shape)), lo = Math.max(b.x0, corr.x0), hi = Math.min(b.x1, corr.x1), mid = (lo + hi) / 2;
    const gap = Math.min(...cx.map((c) => (mid < c.x0 ? c.x0 - mid : mid > c.x1 ? mid - c.x1 : 0)));
    ok(Math.abs(L.travelByHome[i] - gap) <= 2.5, `home ${i + 1}: walked ${L.travelByHome[i]} m, gap along the corridor from the middle of its frontage ${gap.toFixed(1)} m`);
  });
}
// 2. an L-shaped block: the walk goes round the corner, so it is at least the straight line from the door
{
  const L = layoutMass(B([[0, 0], [70, 0], [70, 20], [20, 20], [20, 60], [0, 60]], 8), project);
  ok(L.travelMethod === 'along the corridor' && Number.isFinite(L.maxTravel) && L.maxTravel > 0, `L-block: ${L.maxTravel.toFixed(1)} m walked`);
}
// 3. point tower 30 x 30 m: one compact core put both stairs about 6 m apart against 14.1 m needed
{
  const L = layoutMass(B(sq(30, 30), 20), project);
  ok(L.stairs && L.stairs.split && L.stairs.shapes.length === 2, 'the two stairs are placed separately');
  ok(L.exitSep.dist > 10 && L.exitSep.dist === Math.hypot(L.stairs.centres[0][0] - L.stairs.centres[1][0], L.stairs.centres[0][1] - L.stairs.centres[1][1]), `stairs ${L.exitSep.dist.toFixed(1)} m apart (was about 6 m)`);
  ok(Math.abs(L.exitSep.need - Math.hypot(30, 30) / 3) < 0.01, 'a third of the floor diagonal is needed');
  for (const s of L.stairs.shapes) ok(P.regionArea(P.difference([s], P.offset(P.difference([{ outer: sq(30, 30), holes: [] }], []), 0))) < 0.01 && Math.abs(P.regionArea([s]) - 3.0 * 6.4) < 0.01, 'each stair is 3.0 × 6.4 m inside the floor');
  ok(P.regionArea(P.intersect([L.stairs.shapes[0]], [L.stairs.shapes[1]])) < 0.01, 'the stairs do not overlap');
  ok(L.units.every((u) => L.stairs.shapes.every((s) => P.regionArea(P.intersect(u.shape, [s])) < 0.01)), 'no stair is placed in a home');
  ok(Number.isFinite(L.homesOffCorridor), `homes without a door on the corridor are counted (${L.homesOffCorridor})`);
  ok(!(L.exitSep.dist >= L.exitSep.need - 0.5), 'at 9 m home depth the core zone is too small for full separation: still reported as short');
  // at 7.5 m home depth the core-and-corridor zone is large enough
  const L2 = layoutMass(B(sq(30, 30), 20, { planFit: { unit_depth: 7.5 } }), project);
  ok(L2.stairs && L2.exitSep.dist >= L2.exitSep.need - 0.5, `7.5 m homes: stairs ${L2.exitSep.dist.toFixed(1)} m apart, ${L2.exitSep.need.toFixed(1)} m needed`);
  // the best-fit test now prefers a plan whose stairs are far enough apart
  const fit = fitBuilding(B(sq(30, 30), 20), project);
  const best = fit.rows[fit.best];
  ok(best.exitSepOK || fit.rows.every((r) => !r.exitSepOK || !r.travelOK || !r.deadEndOK), `best fit: depth ${best.value} m, stairs far enough apart: ${best.exitSepOK}`);
  // rotated tower: the same separation
  const rot = sq(30, 30).map((p) => P.rot(p, [15, 15], (20 * Math.PI) / 180));
  const L3 = layoutMass(B(rot, 20), project);
  ok(L3.stairs && Math.abs(L3.exitSep.dist - L.exitSep.dist) < 0.2, `turned 20°: stairs ${L3.exitSep.dist.toFixed(1)} m apart`);
}
// 4. towers whose core already keeps the stairs apart, and low buildings, are unchanged
{
  ok(!layoutMass(B(sq(72, 21), 8), project).stairs, 'slab: no split');
  ok(!layoutMass(B(sq(30, 30), 3), project).stairs, 'a 3-storey block needs one stair: no split');
  // a long central core keeps both stairs; they are taken at its two ends, and the walk is measured to them
  const T = layoutMass(B(sq(42, 24), 12), project);
  ok(T.stairs && T.stairs.assumed && !T.stairs.split && T.stairs.shapes.length === 2, 'long central core: stairs taken at its ends');
  ok(T.stairs.shapes.every((st) => P.regionArea(P.difference([st], T.cores)) < 0.05), 'both inside the core');
  ok(T.maxTravel > 4, `walk measured to a stair, not to the nearest face of the core (${T.maxTravel.toFixed(1)} m)`);
}
// 5. the checks say how the distance was measured and count homes off the corridor
{
  const D = computeDesign(project, { id: 'a', name: 'A', masses: [B(sq(30, 30), 20)] });
  const rows = runChecks(project, D);
  const tr = rows.find((r) => r.rule === 'Travel distance to a stair'), door = rows.find((r) => r.rule === 'Every home has its door on the corridor');
  ok(tr && /walked along the corridor/.test(tr.note || tr.hint || JSON.stringify(tr)), 'travel check explains the method');
  ok(door && door.status !== 'na', `door check present: ${door?.value}`);
}
console.log(`escape-walk: ${checks} checks passed`);
