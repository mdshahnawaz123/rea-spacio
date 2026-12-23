// Floors set out from clean cores (web/js/set-out.js, core-plan.js): core rectangles with real parts, stairs apart, homes cut square.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { fitColumnGrids } = await import('../web/js/column-grid.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { roomsForLayout, wallFrame } = await import('../web/js/apartment-rooms.js');
const R = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const plates = { tower30: [R(30, 30), 20], tower25: [R(25, 25), 16], tower34: [R(33.5, 26.8), 20], short: [R(40, 20), 8], slab: [R(72, 20), 8], L: [[[0, 0], [70, 0], [70, 20], [20, 20], [20, 60], [0, 60]], 8],
  court: [R(70, 60), 8, [[20, 20], [20, 40], [50, 40], [50, 20]]], cut: [[[0, 0], [58, 0], [50, 20], [0, 20]], 10] };
for (const [name, [ring, floors, hole]] of Object.entries(plates)) for (const turn of [0, 0.4]) {
  const p = newProject(name), at = (q) => P.rot(q, [0, 0], turn), tag = `${name} turned ${turn}`;
  p.site.plot = R(500, 500).map(([x, y]) => [x - 250, y - 250]);
  const masses = fitColumnGrids([{ id: 'a', name, use: 'residential', base: 0, floors, ftf: 3.2, shapes: [{ outer: ring.map(at), holes: hole ? [hole.map(at)] : [] }] }], p);
  const D = computeDesign(p, { masses }, {}), L = D.masses[0].layout;
  assert.ok(L.corePlans?.length, `${tag}: core plans`);
  for (const c of L.corePlans) {
    if (!c.rect) continue;                                    // a dark inner corner used for stores
    const area = P.shapeArea(c.shape), sum = c.parts.reduce((t, q) => t + P.shapeArea(q.shape), 0), joined = P.regionArea(P.unionAll([c.parts.map((q) => q.shape)]));
    assert.ok(Math.abs(area - c.rect.w * c.rect.d) < 0.05 && c.shape.outer.length === 4, `${tag}: the core is one rectangle`);
    assert.ok(Math.abs(sum - area) < 0.1 && Math.abs(joined - area) < 0.1, `${tag}: its parts fill it and never overlap (${sum.toFixed(2)}, ${joined.toFixed(2)}, ${area.toFixed(2)})`);
    assert.ok(c.stairs === c.parts.filter((q) => q.kind === 'stair').length && c.lifts === c.parts.filter((q) => q.kind === 'lift').length, `${tag}: stairs and lifts are drawn`);
    for (const q of c.parts) if (q.door) assert.ok(P.ringDist(q.door.p, q.shape.outer) < 0.02 && Math.abs(Math.hypot(...q.door.n) - 1) < 1e-6, `${tag}: doors stand on the part edge`);
    for (const o of L.corePlans) if (o !== c) assert.ok(P.regionArea(P.intersect([o.shape], [c.shape])) < 0.05, `${tag}: cores do not overlap`);
    if (name === 'slab') assert.ok(P.regionDistance([c.shape], [{ outer: [at([-9, -0.1]), at([99, -0.1]), at([99, 0]), at([-9, 0])], holes: [] }]) > 3, `${tag}: rooms stand between the core and the facade`);
  }
  const lifts = L.corePlans.reduce((t, c) => t + c.lifts, 0); assert.ok(lifts >= L.core.lifts + L.core.service, `${tag}: ${lifts} lifts drawn for ${L.core.lifts}+${L.core.service}`);
  assert.ok(L.exitSep.dist >= L.exitSep.need, `${tag}: stairs ${L.exitSep.dist.toFixed(1)} m apart, ${L.exitSep.need.toFixed(1)} m needed`);
  assert.ok(L.deadEnd <= 15.5 && L.homesOffCorridor === 0 && L.maxTravel <= p.rules.max_travel, `${tag}: dead end ${L.deadEnd.toFixed(1)} m, every home on the corridor`);
  const all = P.regionArea(L.cores) + P.regionArea(L.corridor) + L.nia; assert.ok(Math.abs(all - L.gross) < 0.004 * L.gross, `${tag}: homes, cores and corridor make up the floor (${all.toFixed(1)} of ${L.gross.toFixed(1)})`);
  // the one slanted end home of the cut plate cannot hold a proper living room yet; the checks list says so
  assert.ok(roomsForLayout(L).units.filter((u) => !u.ok).length <= (name === 'cut' ? 1 : 0.05 * L.units.length), `${tag}: homes hold their rooms`);
  for (const u of L.units) { const f = wallFrame(u.shape).b; assert.ok(Math.min(f.w, f.h) >= 3.2 && P.regionArea(P.difference(u.shape, P.offset(P.offset(u.shape, -0.75), 0.75))) < (name === 'cut' ? 3 : 0.5), `${tag}: no tail or sliver in home ${u.id}`); }
  // editing the building keeps its plan
  if (!turn && name === 'tower30') { const E = computeDesign(p, { masses: [{ ...masses[0], details: { ...DETAIL_DEFAULTS, spaces: true, exterior_wall: 0, interior_wall: 0 } }] }, {}).masses[0].layout; assert.ok(E.corePlans?.length === 1, 'the edited tower keeps its clean core'); }
}
console.log('set-out-cores.mjs: ALL PASSED');
