// Homes of fixed sizes fitted to the plot outline (web/js/module-fit.js) and the plan kept on the building.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const M = await import('../web/js/module-fit.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { runChecks } = await import('../web/js/checks.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const sq = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const R = (ring) => [{ outer: ring, holes: [] }];
const ctx = (B, extra = {}) => ({ B, plotArea: P.regionArea(B) * 1.3, brief: { max_floors: 12, max_height: 45, max_far: 4 }, ftf: 3.2, corridor: 1.8, separation: 15, ...extra });
const overlaps = (hs) => { let a = 0; for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) a += P.regionArea(P.intersect(R(hs[i].ring), R(hs[j].ring))); return a; };

// 1. the user's sizes: 1 bed 8.5 × 9.3, 2 bed 12.8 × 9.3, 3 bed 18.0 × 9.3 (the defaults)
ok(M.DEFAULT_MODULES.map((m) => [m.length, m.width].join('×')).join(' ') === '8.5×9.3 12.8×9.3 18×9.3', 'default sizes are the brief\'s');
assert.throws(() => M.normaliseModules([{ label: 'X', length: 2, width: 9 }]), /length/);
assert.throws(() => M.normaliseModules([]), /at least one/);

// 2. a 120 × 90 m buildable area: options, exact sizes, no overlaps, nothing in the corridor, everything inside the plate
{
  const B = R(sq(120, 90));
  const r = M.fitModules(ctx(B), { objective: 'homes' });
  ok(r.options.length >= 3, `${r.options.length} options`);
  ok(r.options.map((o) => o.kind).includes('perimeter') && r.options.map((o) => o.kind).includes('slab'), 'perimeter block and slab are offered');
  for (const o of r.options) {
    ok(o.homes.every((h) => Math.abs(P.ringArea(h.ring) - h.length * h.width) < 0.01), `${o.name}: every home keeps its exact size`);
    ok(overlaps(o.homes) < 0.01, `${o.name}: no two homes overlap`);
    ok(P.regionArea(P.intersect(o.homes.map((h) => R(h.ring)[0]), o.corridor)) < 0.01, `${o.name}: no home in the corridor`);
    ok(o.homes.every((h) => P.regionArea(P.intersect(R(h.ring), o.plate)) > 0.98 * h.length * h.width), `${o.name}: homes inside the plate`);
    ok(P.regionArea(P.difference(o.plate, B)) < 0.05, `${o.name}: plate inside the buildable area`);
    // every home's back wall is on the corridor: it touches the corridor
    ok(o.homes.every((h) => P.regionDistance(R(h.ring), o.corridor) < 0.05), `${o.name}: every home's door is on the corridor`);
    ok(Math.abs(o.nia - o.homes.reduce((t, h) => t + h.length * h.width, 0)) < 0.01 && o.homesPerFloor === o.homes.length, 'figures add up');
    ok(o.cores.length >= 2, `${o.name}: corners / ends kept for cores (${o.cores.length})`);
    ok(o.far <= 4 + 1e-6 && o.floors <= 12 && o.floors * 3.2 <= 45 + 1e-6, `${o.name}: storeys within the brief`);
  }
  ok(r.options.every((o, i) => i === 0 || r.options[i - 1].homesPerFloor >= o.homesPerFloor), 'ranked by homes on one floor (use of the boundary)');
  const rt = M.fitModules(ctx(B), { objective: 'homes', rank: 'total' });
  ok(rt.rank === 'total' && rt.options.every((o, i) => i === 0 || rt.options[i - 1].totalHomes >= o.totalHomes), 'rank by all floors: homes within the brief\'s storeys and FAR');
  // the slab by hand: plate depth 2 × 9.3 + 1.8 = 20.4 m along the long side; homes fill (length - 2 × 9.3) per side
  const slab = r.options.find((o) => o.kind === 'slab'), k = P.mrr(slab.plate[0].outer);
  ok(Math.abs(k.d - 20.4) < 0.05, `slab depth ${k.d.toFixed(2)} m`);
  const run = k.w - 2 * 9.3, perSide = slab.homesPerFloor / 2;
  ok(perSide === Math.floor(run / 8.5), `most homes on a ${run.toFixed(1)} m stretch: ${perSide} one-bedroom homes`);
}
// 3. most floor area uses the frontage at least as well; the mix objective follows the shares
{
  const B = R(sq(120, 90));
  const homes = M.fitModules(ctx(B), { objective: 'homes' }).options[0];
  const area = M.fitModules(ctx(B), { objective: 'area' }).options.find((o) => o.kind === homes.kind);
  ok(area.leftover <= homes.leftover + 1e-6, `most floor area leaves ${area.leftover.toFixed(1)} m against ${homes.leftover.toFixed(1)} m`);
  const mods = M.DEFAULT_MODULES.map((m, i) => ({ ...m, share: [30, 50, 20][i] }));
  const mix = M.fitModules(ctx(B), { objective: 'mix', modules: mods }).options[0];
  const n = mix.homesPerFloor, sh = ['m1', 'm2', 'm3'].map((k) => (100 * mix.counts[k]) / n);
  ok(Math.abs(sh[0] - 30) < 12 && Math.abs(sh[1] - 50) < 12 && Math.abs(sh[2] - 20) < 12, `mix ${sh.map((v) => v.toFixed(0)).join('/')} against 30/50/20`);
  assert.throws(() => M.fitModules(ctx(B), { objective: 'mix' }), /target shares/);
}
// 4. an irregular outline (L-shaped): the perimeter block follows it; corners lose no home into another
{
  const B = R([[0, 0], [110, 0], [110, 45], [55, 45], [55, 100], [0, 100]]);
  const per = M.fitModules(ctx(B), { objective: 'homes' }).options.find((o) => o.kind === 'perimeter');
  if (per) ok(overlaps(per.homes) < 0.01 && per.homes.length > 10, `L-shaped perimeter: ${per.homes.length} homes, none overlapping`);
  else ok(true, 'L-shape too narrow for a courtyard: no perimeter option');
  ok(M.fitModules(ctx(R(sq(14, 14))), {}).options.length === 0, 'a 14 m plot takes no double-loaded plate');
}
// 5. Create: the plan rides on the building; the engine uses it; editing the outline drops it (and Checks say so)
{
  const project = newProject('Fixed homes');
  project.site.plot = sq(140, 110);
  const B = R(sq(120, 90, 10, 10));
  const o = M.fitModules(ctx(B), { objective: 'homes' }).options.find((x) => x.kind === 'slab');
  const m = createBuilding(o.masses[0].shapes[0].outer, { name: 'Block', use: 'residential', floors: 6, ftf: 3.2 });
  m.shapes = o.masses[0].shapes.map((s) => ({ outer: P.ccw(s.outer), holes: [] }));
  delete m.details;
  m.modulePlan = M.modulePlanOf(o, m.shapes);
  const D = computeDesign(project, { id: 'a', name: 'A', masses: [m] });
  const L = D.masses[0].layout;
  ok(L.modulePlan && L.units.length === o.homesPerFloor, `layout uses the plan: ${L.units.length} homes`);
  ok(L.units.every((u) => u.module && Math.abs(u.area - u.length * u.width) < 1e-6), 'units carry the exact sizes');
  ok(D.units === o.homesPerFloor * 6, `design homes ${D.units} = ${o.homesPerFloor} × 6 storeys`);
  ok(L.travelMethod === 'along the corridor' && L.maxTravel > 0, `escape walked along the corridor: ${L.maxTravel.toFixed(1)} m`);
  const row = runChecks(project, D).find((r) => r.rule === 'Block: homes of fixed sizes');
  ok(row.status === 'ok', 'check: plan matches');
  const moved = { ...m, shapes: m.shapes.map((s) => ({ outer: s.outer.map(([x, y]) => [x + 1, y]), holes: [] })) };
  const D2 = computeDesign(project, { id: 'b', name: 'B', masses: [moved] });
  ok(!D2.masses[0].layout.modulePlan, 'moved building: plan dropped, general layout used');
  ok(runChecks(project, D2).find((r) => r.rule === 'Block: homes of fixed sizes').status === 'fail', 'check says the plan no longer matches');
}
// 6. floor plates already drawn: a 72 × 20.4 m slab takes homes on both long sides, corridor between
{
  const slab = { id: 's', name: 'Drawn slab', floors: 8, ftf: 3.2, base: 0, shapes: R(sq(72, 20.4, 10, 10)) };
  const r = M.fitModules(ctx(R(sq(120, 90)), { masses: [slab] }), { objective: 'homes' });
  const ex = r.options.at(-1);
  ok(ex.kind === 'existing' && ex.name === 'Your current buildings', `the drawn buildings are listed last (${ex.kind})`);
  const perSide = Math.floor((72 - 2 * 9.3) / 8.5);
  ok(ex.homesPerFloor === 2 * perSide, `${ex.homesPerFloor} homes per floor = 2 × ${perSide}`);
  ok(overlaps(ex.homes) < 0.01 && ex.homes.every((h) => P.regionDistance(R(h.ring), ex.corridor) < 0.05), 'no overlaps, every door on the corridor');
  ok(ex.totalHomes === ex.homesPerFloor * 8 && ex.masses[0].name === 'Drawn slab', 'keeps the building\'s own storeys and name');
}
// 7. the user's own sizes (1 bed 8.0 × 9.0, 2 bed 12.0 × 9.0, 3 bed 16.5 × 9.5) and the boundary analysis first
{
  const mods = [{ label: '1 Bedroom', length: 8.0, width: 9.0, countsAs: 'b1' }, { label: '2 Bedroom', length: 12.0, width: 9.0, countsAs: 'b2' },
    { label: '3 Bedroom', length: 16.5, width: 9.5, countsAs: 'b3' }];
  const B = R(sq(120, 90));
  const r = M.fitModules(ctx(B), { objective: 'area', modules: mods });
  const A = r.analysis;
  ok(Math.abs(A.buildableArea - 10800) < 0.5 && Math.abs(A.length - 120) < 0.01 && Math.abs(A.width - 90) < 0.01 && A.shape === 'rectangular', 'analysis: area and extent of the boundary');
  ok(Math.abs(A.plateDepth - (2 * 9.5 + 1.8)) < 1e-9 && A.homeDepth === 9.5, 'plate depth from the deepest home');
  ok(A.doubleLoaded && A.courtyard > 0 && A.maxBars === Math.floor((90 + 15) / (20.8 + 15)), `fits: double-loaded, courtyard ${A.courtyard.toFixed(0)} m², ${A.maxBars} bars`);
  ok(Math.abs(A.perimeter - 420) < 0.01 && A.corners === 4, 'facade length and corners');
  const o = r.options[0];
  ok(o.homes.every((h) => mods.some((m) => m.length === h.length && m.width === h.width) && Math.abs(P.ringArea(h.ring) - h.length * h.width) < 0.01), 'homes at the user\'s exact sizes');
  // a 9.0 m deep home in a 9.5 m strip keeps its back wall on the corridor
  ok(o.homes.every((h) => P.regionDistance(R(h.ring), o.corridor) < 0.05), 'shallower homes still open onto the corridor');
  const narrow = M.analyseBoundary(ctx(R(sq(80, 15))), M.normaliseModules(mods));
  ok(!narrow.doubleLoaded && narrow.notes.some((n) => n.includes('narrower than two homes')), 'a 15 m wide plot: told why nothing double-loaded fits');
}
// 8. an irregular outline: bars are also tried along its long edges, not only the rectangle around it
{
  const B = R([[0, 0], [130, 0], [150, 70], [20, 70]]);  // a parallelogram: its long edges are not the box's axes
  const r = M.fitModules(ctx(B), { objective: 'homes' });
  ok(r.analysis.directions.length >= 3, `directions tried: ${r.analysis.directions.join(', ')}`);
  ok(r.options.length >= 2 && r.options.every((o) => overlaps(o.homes) < 0.01 && P.regionArea(P.difference(o.plate, B)) < 0.05), 'all options valid on the irregular plot');
}
console.log(`module-fit: ${checks} checks passed`);

// ---- daylight screen across courtyards and between bars (BRE 209, 25° rule)
{
  const MF = await import('../web/js/module-fit.js');
  const d = MF.facingDaylight(30, 6, 3.2);                 // 19.2 m high, 30 m apart: atan(17.2 / 30) = 29.8°
  assert.ok(Math.abs(d.angle - Math.atan(17.2 / 30) * 180 / Math.PI) < 1e-9 && !d.ok, 'angle and over 25°');
  assert.equal(d.maxFloors, Math.floor((30 * Math.tan(25 * Math.PI / 180) + 2) / 3.2), 'storeys that keep 25°');
  assert.ok(MF.facingDaylight(30, d.maxFloors, 3.2).ok && !MF.facingDaylight(30, d.maxFloors + 1, 3.2).ok, 'limit is exact');
  assert.equal(MF.facingDaylight(0, 5, 3.2), null);
  const big = { site: { plot: [[0, 0], [140, 0], [140, 110], [0, 110]], frontEdges: [0] }, brief: { setback_front: 6, setback_side: 4, setback_rear: 6, max_floors: 10, max_height: 90, max_far: 9 } };
  const ctxD = { B: [{ outer: [[6, 6], [134, 6], [134, 104], [6, 104]], holes: [] }], plotArea: 15400, ftf: 3.2, corridor: 1.8, separation: 18, brief: big.brief };
  const rD = MF.fitModules(ctxD, { modules: MF.DEFAULT_MODULES });
  const per = rD.options.find((o) => o.kind === 'perimeter'), bars = rD.options.find((o) => o.kind === 'bars');
  assert.ok(per?.facing?.what === 'courtyard' && per.facing.width > 30 && per.facing.width < 98, `courtyard width ${per?.facing?.width}`);
  assert.ok(Math.abs(per.facing.angle - Math.atan((per.floors * 3.2 - 2) / per.facing.width) * 180 / Math.PI) < 1e-6, 'courtyard angle from its storeys');
  if (bars) { assert.equal(bars.facing.width, 18); assert.equal(bars.facing.ok, bars.floors <= bars.facing.maxFloors); }
  assert.ok(!rD.options.filter((o) => o.kind === 'slab').some((o) => o.facing), 'a single slab faces nothing');
  console.log('module-fit daylight screen: ok');
}
