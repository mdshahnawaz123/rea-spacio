// A planned house that is cut, stepped back, given another use or copied: it stays one home with one plan, and figures never fail.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), P = await import('../web/js/poly.js');
const { splitBuildingAtFloor } = await import('../web/js/building-split.js'), { splitBuildingInPlan } = await import('../web/js/building-plan-split.js'), { stepBackTop, pushWallOnFloors } = await import('../web/js/floor-range-footprint.js');
const { startFacades } = await import('../web/js/facade-marks.js'), { freeUpperParts } = await import('../web/js/villa-plan.js');
const p = newProject('House parts'); p.site.plot = [[0, 0], [60, 0], [60, 40], [0, 40]]; p.site.frontEdges = [0];
const house = (w = 15, d = 15) => startFacades([{ id: 'h', name: 'Villa', use: 'residential', wholeHome: true, plotBays: 3, floors: 3, ftf: 3.6, base: 0, autoBase: false, homePlan: { v: 1, front: 0, beds: 5, maid: true, pool: true, of: 3, front_m: 6, rear_m: 6 }, shapes: [{ outer: [[10, 10], [10 + w, 10], [10 + w, 10 + d], [10, 10 + d]], holes: [] }] }])[0];
let n = 0; const id = () => `n${++n}`, D = (masses) => computeDesign(p, { id: 'a', masses }), rule = (d, text) => d.checks.find((c) => c.rule.startsWith(text)), STAIR = 'Stair of a house';
const whole = D([house()]); assert.equal(whole.units, 1); assert.ok(whole.masses[0].layout.housePlan.ok); assert.equal(rule(whole, STAIR), undefined, 'a house in one piece has no such check');
{ // cut at each floor: still one home, the same bedrooms, the same rooms on the same floors
  for (const at of [1, 2]) {
    const { lower, upper } = splitBuildingAtFloor(house(), at, id()), d = D([lower, upper]), plans = d.masses.flatMap((x) => x.floorData.map((f) => f.layout.planUnits[0].rooms.map((r) => r.label).join()));
    assert.equal(d.units, 1, `cut at floor ${at}: one home`); assert.equal(d.parking.required, whole.parking.required); assert.equal(upper.homeOf, 'h'); assert.equal(upper.plotBays, undefined);
    assert.deepEqual(plans, whole.masses[0].floorData.map((f) => f.layout.planUnits[0].rooms.map((r) => r.label).join()), 'the same rooms as before the cut'); assert.ok(rule(d, STAIR).ok);
  }
  const a = splitBuildingAtFloor(house(), 1, id()), b = splitBuildingAtFloor(a.upper, 1, id()); assert.equal(b.upper.homeOf, 'h'); assert.equal(b.upper.homePlan.level, 2); assert.equal(D([a.lower, b.lower, b.upper]).units, 1, 'three parts are one home');
}
{ // the top floor stands back on every side: one plan, one stair; pushed in on one side only, the check says so
  const back = D(stepBackTop(house(18, 16), 1, 1, id).parts); assert.equal(back.units, 1); assert.ok(back.masses.every((x) => x.layout.housePlan.ok)); assert.ok(rule(back, STAIR).ok, 'stair in line after an even step');
  const small = D(stepBackTop(house(15, 15), 1, 1.5, id).parts); assert.equal(small.units, 1); assert.ok(small.masses[0].layout.housePlan.ok, 'a house too small for one stepped plan keeps the rooms of its lower floors');
  const side = D(pushWallOnFloors(house(18, 18), 2, 2, 0, -2.5, null, id).parts); assert.equal(side.units, 1); assert.equal(rule(side, STAIR).ok, false, 'a stair out of line is reported');
}
{ // cut in plan: two houses, each with its own front and a shared wall
  const { first, second } = splitBuildingInPlan(house(20, 14), [20, 0], [20, 40], id()), d = D([first, second]); assert.equal(d.units, 2);
  for (const m of [first, second]) { const r = m.shapes[0].outer, i = m.homePlan.front, a = r[i], b = r[(i + 1) % 4]; assert.ok(Math.abs(a[1] - 10) < 0.02 && Math.abs(b[1] - 10) < 0.02, 'the front stays at the road'); assert.equal(m.homePlan.party.filter(Boolean).length, 1, 'one shared wall'); }
}
{ // a house turned into an office or shop: figures are worked out, and an upper part left alone is a home again
  for (const use of ['office', 'retail']) { const m = house(); m.use = use; const d = D([m]); assert.equal(d.units, 0); assert.ok(d.gfa > 0); }
  const { lower, upper } = splitBuildingAtFloor(house(), 1, id()); lower.use = 'retail'; const all = [lower, upper]; freeUpperParts(all, lower.id); assert.equal(D(all).units, 1, 'a home over a shop is counted');
  const s = splitBuildingAtFloor(house(), 1, id()), both = [s.lower, s.upper]; freeUpperParts(both, 'h'); assert.equal(s.upper.homeOf, 'h', 'nothing changes while the ground part is there');
}
{ // an outline made again starts at another corner: the rule of one wall, a window changed by hand and the front of the house stay on their walls
  const { offsetBuildingFootprint } = await import('../web/js/building-offset.js'), { keepWalls } = await import('../web/js/facade-rules.js'), { facadePaths } = await import('../web/js/curves.js');
  const south = (m, i) => { const p = facadePaths(m)[i]; return Math.abs(p.a[1] - p.b[1]) < 0.02 && p.at(p.length / 2).n[1] < -0.9; };
  const was = house(20, 16), wall = facadePaths(was).findIndex((_, i) => south(was, i)); was.facade.walls = [{ wall, spec: { glass: 12 } }]; was.facade.cells = [{ wall, floor: 1, bay: 0, of: 5, kind: 'solid' }];
  for (const make of [(m) => { m.shapes = offsetBuildingFootprint(m, -0.6).shapes; }, (m) => { const o = m.shapes[0].outer; m.shapes = [{ outer: [...o.slice(2), ...o.slice(0, 2)], holes: [] }]; }]) {
    const m = structuredClone(was); make(m); keepWalls(was, m); assert.ok(south(m, m.facade.walls[0].wall), 'the rule stays on the south wall'); assert.ok(south(m, m.facade.cells[0].wall), 'so does the window');
    const r = m.shapes[0].outer, i = m.homePlan.front; assert.ok(Math.abs(r[i][1] - r[(i + 1) % 4][1]) < 0.02 && r[i][1] < 12, 'and the front door side');
  }
}
console.log('house-parts: ok');
