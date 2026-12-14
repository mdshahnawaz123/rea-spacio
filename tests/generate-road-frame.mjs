/**
 * Generated options square to the road, U and L blocks cut from the plot outline, the residential
 * generator along the road edge.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { generateAll, buildTypology, sweepRegion } = await import('../web/js/generate.js');
const { roadFrameAngle, plotFromDimensions } = await import('../web/js/plot-edit.js');
const { buildable } = await import('../web/js/sitecalc.js');
const { newProject } = await import('../web/js/model.js');
const { ResidentialGenerator } = await import('../web/js/residential-generator.js');

const near = (a, b, t) => Math.abs(a - b) <= t;
const brief = newProject().brief;
const turn = (ring, deg) => ring.map((p) => P.rot(p, [0, 0], (deg * Math.PI) / 180));
const edgeDirs = (R) => R.flatMap((s) => s.outer.map((a, i) => { const b = s.outer[(i + 1) % s.outer.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]) > 3 ? Math.atan2(b[1] - a[1], b[0] - a[0]) : null; }).filter((x) => x !== null));
// every long edge is parallel or perpendicular to angle a
const squareTo = (R, a) => edgeDirs(R).every((d) => { const x = ((d - a) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2); return x < 0.01 || x > Math.PI / 2 - 0.01; });
const inside = (R, B) => P.regionArea(P.difference(R, B)) < 0.5;

// 1. sweepRegion: a 10 m square swept 20 m makes a 10 × 30 m strip
{
  const sq = P.rect(0, 0, 10, 10);
  assert.ok(near(P.regionArea(sweepRegion(sq, [0, 20])), 300, 1e-6));
  assert.ok(near(P.regionArea(sweepRegion(sq, [20, 20])), 100 + 10 * 20 + 10 * 20, 1e-6), 'diagonal sweep: 500 m²');
  assert.deepEqual(sweepRegion([], [1, 1]), []);
}

// 2. roadFrameAngle: unreduced direction of the road edge, plot above it
{
  const rect = [[0, 0], [110, 0], [110, 80], [0, 80]];
  assert.equal(roadFrameAngle(rect, [0]), 0);
  assert.ok(near(roadFrameAngle(rect, [1]), Math.PI / 2, 1e-12));
  assert.ok(near(roadFrameAngle(rect, [2]), Math.PI, 1e-12));
  assert.ok(near(roadFrameAngle([...rect].reverse(), [2]), 0, 1e-12), 'clockwise storage maps to the same road edge');
  assert.equal(roadFrameAngle([], [0]), null);
}

// 3. On a trapezoid plot turned 25°, towers and slabs are square to the road (not to the plot's minimum rectangle)
{
  const plot = turn(plotFromDimensions('trapezoid', { w: 140, w2: 90, d: 100 }), 25);
  const site = { plot, frontEdges: [0] };
  const B = buildable(site, brief), plotArea = P.ringArea(plot);
  const a = roadFrameAngle(plot, [0]);
  assert.ok(near(a, (25 * Math.PI) / 180, 1e-9));
  const withRoad = generateAll({ B, plotArea, brief, roadAngle: a }, ['point_tower', 'podium_towers', 'slabs']);
  for (const o of withRoad) {
    const towers = o.kind === 'slabs' ? [] : o.masses.filter((m) => m.base > 0);
    for (const t of towers) assert.ok(squareTo(t.shapes, a), `${o.kind} tower square to the road`);
    for (const m of o.masses) assert.ok(inside(m.shapes, B), `${o.kind} inside the buildable area`);
  }
  const slabs = withRoad.find((o) => o.kind === 'slabs');
  assert.ok(slabs.masses.length >= 2, 'several slabs');
  // each slab's two long sides run along the road
  for (const m of slabs.masses) {
    const dirs = edgeDirs(m.shapes);
    assert.ok(dirs.some((d) => near(Math.abs(Math.sin(d - a)), 0, 0.01)), 'a slab side runs along the road');
  }
}

// 4. U and L blocks: the courtyard opens away from the road, arms follow the plot outline
{
  const plot = plotFromDimensions('trapezoid', { w: 150, w2: 100, d: 110 });
  const site = { plot, frontEdges: [0] };
  const B = buildable(site, brief), plotArea = P.ringArea(plot);
  const ctx = { B, plotArea, brief: { ...brief, target_gfa: 60000, max_far: 6 }, roadAngle: roadFrameAngle(plot, [0]) };
  const court = buildTypology('courtyard', ctx).masses.find((m) => m.base === 0 || m.use !== 'retail') || buildTypology('courtyard', ctx).masses[0];
  const u = buildTypology('u_block', ctx).masses.at(-1), l = buildTypology('l_block', ctx).masses.at(-1);
  for (const [name, m] of [['U', u], ['L', l], ['courtyard', court]]) {
    assert.ok(m && P.regionArea(m.shapes) > 500, `${name} block exists`);
    assert.ok(inside(m.shapes, B), `${name} inside the buildable area`);
  }
  const bb = P.bbox(P.regionPts(u.shapes));
  const cx = (bb.x0 + bb.x1) / 2;
  assert.ok(P.inRegion([cx, bb.y0 + 2], u.shapes), 'U: the base runs along the road');
  assert.ok(!P.inRegion([cx, bb.y1 - 2], u.shapes), 'U: open at the rear');
  // on the trapezoid the U's side arms are slanted like the plot's sides (not cut square)
  const slanted = edgeDirs(u.shapes).some((d) => { const s = Math.abs(Math.sin(d)), c = Math.abs(Math.cos(d)); return s > 0.2 && c > 0.2; });
  assert.ok(slanted, 'U arms follow the slanted plot sides');
  const lb = P.bbox(P.regionPts(l.shapes));
  assert.ok(P.inRegion([(lb.x0 + lb.x1) / 2, lb.y0 + 2], l.shapes), 'L: one wing along the road');
  assert.ok(!P.inRegion([lb.x1 - 3, lb.y1 - 3], l.shapes), 'L: open towards the far corner');
  assert.ok(P.regionArea(l.shapes) < P.regionArea(u.shapes) + 1, 'L is the U less one arm or so');
}

// 5. Residential generator: frame along the road edge when given, else the longest edge
{
  const ring = [[0, 0], [60, 0], [60, 140], [0, 140]];          // longest edge is a side
  const def = ResidentialGenerator.computeOrientationFrame(ring);
  const road = ResidentialGenerator.computeOrientationFrame(ring, [0]);
  assert.ok(near(Math.abs(def.u[1]), 1, 1e-9), 'without a road edge: along the longest side');
  assert.deepEqual(road.u, [1, 0]);
  assert.ok(road.v[1] > 0, 'the frame points into the plot from the road');
  const bad = ResidentialGenerator.computeOrientationFrame(ring, [9]);
  assert.ok(near(Math.abs(bad.u[1]), 1, 1e-9), 'an unknown road edge falls back to the longest edge');
}

console.log('generate-road-frame.mjs: ALL PASSED');
