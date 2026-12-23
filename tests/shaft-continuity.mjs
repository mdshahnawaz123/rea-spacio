// Stairs and lifts are one shaft from the top floor to the lowest basement, every home reaches them, every floor has all its
// stairs, and the ground floor has a way in: proved by geometry on varied generated designs (web/js/shafts.js, set-out.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign, support, settleBases } = await import('../web/js/metrics.js');
const { fitColumnGrids } = await import('../web/js/column-grid.js');
const { generateAll } = await import('../web/js/generate.js');
const { buildable, plotArea, plotRegion } = await import('../web/js/sitecalc.js');
const { buildingGrid } = await import('../web/js/structure.js');
const R = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], turn = (r, a) => r.map((q) => P.rot(q, [0, 0], a));
const M = (name, use, floors, base, outer, more = {}) => ({ id: name, name, use, floors, ftf: use === 'residential' ? 3.2 : 4.5, base, shapes: [{ outer, holes: [] }], ...more });
const design = (name, masses, plot = R(120, 120, -20, -20)) => { const p = newProject(name); p.site.plot = plot; return { name, p, masses: fitColumnGrids(masses, p) }; };
const made = (name, plot, brief, kind) => {
  const p = newProject(name); p.site.plot = plot; Object.assign(p.brief, { res_share: 100, retail_share: 0, podium_floors: 1, max_coverage: 55, setback_front: 4, setback_side: 3, setback_rear: 3, ...brief }); p.brief.target_gfa = Math.round(P.ringArea(plot) * p.brief.max_far);
  const o = generateAll({ B: buildable(p.site, p.brief).region, plot: plotRegion(p.site), plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0, project: p }, [kind])[0];
  assert.ok(o.masses.length, `${name}: a design`); settleBases(o.masses);
  return { name, p, masses: fitColumnGrids(o.masses, p) };
};
const shops = { res_share: 88, retail_share: 12 }, L6 = [[0, 0], [70, 0], [70, 20], [20, 20], [20, 60], [0, 60]];
const designs = [
  design('tower', [M('tower', 'residential', 20, 0, R(30, 30))]),
  design('tower on shops', [M('shops', 'retail', 1, 0, R(44, 40)), M('tower', 'residential', 18, 4.5, R(34, 27, 4, 8))]),
  design('tower on two floors of shops, turned', [M('shops', 'retail', 2, 0, turn(R(50, 40), 0.4)), M('tower', 'residential', 14, 9, turn(R(32, 26, 9, 7), 0.4))]),
  design('tower on homes', [M('lower', 'residential', 3, 0, R(38, 34)), M('tower', 'residential', 12, 9.6, R(32, 28, 3, 3))]),
  design('slab on shops', [M('shops', 'retail', 1, 0, R(72, 20)), M('homes', 'residential', 9, 4.5, R(72, 20))]),
  design('stepped slab', [M('lower', 'residential', 5, 0, R(80, 20)), M('upper', 'residential', 3, 16, R(58, 20))]),
  design('L on shops', [M('shops', 'retail', 1, 0, L6), M('homes', 'residential', 7, 4.5, L6)]),
  design('two towers on parking', [M('cars', 'parking', 2, 0, R(80, 36)), M('t1', 'residential', 12, 9, R(28, 28, 2, 4)), M('t2', 'residential', 12, 9, R(28, 28, 50, 4))]),
  design('shop floor inside one building', [M('homes', 'residential', 10, 0, R(33.5, 26.8), { floorOverrides: { 0: { use: 'retail' } } })]),
  made('small plot', R(38, 38), { ...shops, max_far: 5, max_floors: 20, max_height: 75 }, 'point_tower'),
  made('large plot', R(80, 60), { ...shops, max_far: 4, max_floors: 25, max_height: 95 }, 'podium_towers'),
  made('odd plot', [[0, 0], [64, 5], [72, 37], [45, 34], [39, 63], [5, 55]], { max_far: 3.8, max_floors: 20, max_height: 75 }, 'l_block'),
];
const shafts = (L) => (L.corePlans || []).flatMap((c) => c.parts.filter((q) => q.kind === 'stair' || q.kind === 'lift'));
const share = (q, R0) => P.regionArea(P.intersect([q.shape], R0)) / P.shapeArea(q.shape);
/** Pieces of floor that are joined by at least a door's width. */
const joined = (L) => P.offset(P.offset(P.unionAll([L.corridor, ...L.corePlans.map((c) => c.parts.filter((q) => q.kind === 'lobby').map((q) => q.shape))]), -0.4), 0.4);
for (const { name, p, masses } of designs) {
  const D = computeDesign(p, { masses }, {}), check = (r) => D.checks.find((c) => c.rule === r), per = D.masses, honest = name === 'odd plot';
  for (const x of per) {
    // 1. follow each part down through this building, the ones below and the basement
    let y = x, k = x.floorData.length - 1; const top = shafts(x.floorData[k].layout);
    assert.ok(top.some((q) => q.kind === 'stair'), `${name}, ${x.m.name}: stairs are set out`);
    while (y) {
      for (; k >= 0; k--) { const here = shafts(y.floorData[k].layout); for (const q of top) assert.ok(here.some((r) => r.kind === q.kind && share(q, [r.shape]) > 0.98 && share(r, [q.shape]) > 0.98), `${name}: ${q.label} of ${x.m.name} is not in place on level ${k} of ${y.m.name}`); }
      const u = support(y.m, per.map((v) => v.m));
      if (!u) { const B = D.parking.layout; if (D.parking.basements > 0) for (const q of top) { assert.ok(share(q, B.cores) > 0.95, `${name}: ${q.label} reaches the basement`); assert.ok(share(q, B.ramp) < 0.02 && B.bays.every((b) => share(q, [b]) < 0.02), `${name}: ${q.label} is clear of ramp and bays`); } }
      y = u && per.find((v) => v.m === u); k = y ? y.floorData.length - 1 : 0;
    }
    for (const L of new Set(x.floorData.map((f) => f.layout))) {
      const st = shafts(L).filter((q) => q.kind === 'stair');
      // 3. never fewer stairs than the floor needs
      assert.ok(st.length >= (L.core?.stairs || 1), `${name}, ${x.m.name}: ${st.length} of ${L.core?.stairs} stairs`);
      for (const a of st) for (const b of st) if (a !== b) assert.ok(share(a, [b.shape]) < 0.02, `${name}: stairs do not overlap`);
      // 2. the door of every home, its stairs and a lift stand on one connected piece of corridor and lobby
      if (L.units.length) {
        const net = joined(L), near = (q, s) => q.door && P.regionDistance([s], P.orientedRect([q.door.p[0] + q.door.n[0] * 0.4, q.door.p[1] + q.door.n[1] * 0.4], 0.5, 0.5, 0) && [P.orientedRect([q.door.p[0] + q.door.n[0] * 0.4, q.door.p[1] + q.door.n[1] * 0.4], 0.5, 0.5, 0)]) < 0.3;
        let lost = 0; for (const u of L.units) { const on = net.filter((s) => P.regionDistance(u.shape, [s]) < 0.35); if (!on.some((s) => shafts(L).filter((q) => q.kind === 'stair' && near(q, s)).length >= 2 && shafts(L).some((q) => q.kind === 'lift' && near(q, s)))) lost++; }
        if (honest) assert.ok(!lost || D.checks.some((c) => c.group === 'Fire & escape' && c.status === 'fail'), `${name}: homes cut off are reported`);
        else assert.equal(lost, 0, `${name}, ${x.m.name}: ${lost} homes without two stairs and a lift`);
      }
      const cols = buildingGrid(x, p).grid.columns; assert.ok(cols.every((c) => !shafts(L).some((q) => P.inShape(c, q.shape) && P.ringDist(c, q.shape.outer) > 0.06)), `${name}: no column in a stair or lift`);
    }
    // 4. a way in from outside to the lifts, not counted as floor to sell
    if (x.m.base < 0.1 && !honest) {
      const L = x.floorData[0].layout, E = L.entrance; assert.ok(E && E.area > 8, `${name}: a residential lobby`);
      assert.ok(Math.min(...x.m.shapes.map((s) => P.ringDist(E.door.p, s.outer))) < 0.05, `${name}: its door is on the outside wall`);
      assert.ok(shafts(L).some((q) => q.kind === 'lift') && P.regionDistance(E.shape, [...L.corePlans.filter((c) => c.lifts).map((c) => c.shape), ...L.corridor]) < 0.1, `${name}: the lobby reaches the lifts`);
      const sum = L.nia / (x.floorData[0].use === 'parking' ? 0.85 : 1) + P.regionArea(L.cores) + P.regionArea(L.corridor); assert.ok(Math.abs(sum - L.gross) < 0.005 * L.gross, `${name}: lobby area is not sold (${sum.toFixed(0)} of ${L.gross.toFixed(0)})`);
    }
  }
  assert.equal(check('Stairs and lifts run straight through all floors').status, 'ok', name);
  assert.equal(check('Every floor has all its stairs').status, 'ok', name);
}
// shops under a tower: tower lines close together are not repeated beside it, no podium column stands in the lobby, and the sheet names the lobby and draws its door
{
  const { buildSheets } = await import('../web/js/drawings.js'), { floorKit } = await import('../web/js/plan-geometry.js'), { p, masses } = designs[1], D = computeDesign(p, { masses }, {}), low = D.masses.find((x) => x.m.use === 'retail'), g = buildingGrid(low, p).grid, L = low.floorData[0].layout;
  for (const l of [g.xs, g.ys]) assert.ok(l.every((v, i) => !i || (v - l[i - 1] > 3 && v - l[i - 1] <= 9.01)), `lines ${l}`);
  const under = P.offset(masses[1].shapes, 0.1);
  assert.ok(g.columns.every((c) => P.inRegion(c, under) || !L.entrance.shape.some((s) => P.inShape(c, s) && P.ringDist(c, s.outer) > 0.1)), 'no podium column in the lobby (the tower\'s own columns come down where they stand)');
  assert.equal(floorKit(low, 0, p).doors.filter((d) => d.way === 'Residential lobby').length, 2, 'a two-leaf street door');
  assert.ok(JSON.stringify(buildSheets(p, D, {}), (k, v) => (['D', 'project', 'x', 'm'].includes(k) ? undefined : v)).includes('Residential lobby'), 'the lobby is named');
}
// the checks measure: a stair that moves, is missing, or a home cut off is reported
{
  const { shaftReport, homesReach } = await import('../web/js/shafts.js'), { p, masses } = designs[1], D = computeDesign(p, { masses }, {}), low = D.masses.find((x) => x.m.use === 'retail');
  const moved = { ...low, floorData: low.floorData.map((f) => ({ ...f, layout: { ...f.layout, corePlans: f.layout.corePlans.map((c) => ({ ...c, parts: c.parts.map((q) => ({ ...q, shape: P.mapShape(q.shape, ([x, y]) => [x + 1.5, y]) })) })) } })) };
  assert.ok(shaftReport(D.masses.map((x) => (x === low ? moved : x)), (m) => support(m, masses), null).broken.length, 'a shifted stair is reported');
  const L = D.masses.find((x) => x.m.use === 'residential').floorData[1].layout;
  assert.equal(homesReach({ ...L, walk: [], corridor: [], units: L.units.map((u) => ({ ...u })) }, 2, true).oneStair, L.units.length, 'homes with no way to the stairs are reported');
}
console.log('shaft-continuity.mjs: ALL PASSED');
