// Floor plans changed by hand (web/js/plan-edits.js): area is kept, untouched homes stay the same, edits survive or are given up aloud.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign, designHash } = await import('../web/js/metrics.js');
const { fitColumnGrids } = await import('../web/js/column-grid.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { transformBuilding } = await import('../web/js/curves.js');
const { splitBuildingAtFloor } = await import('../web/js/building-split.js');
const E = await import('../web/js/plan-edits.js');
const R = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]], round = (v) => JSON.parse(JSON.stringify(v));
const setup = (ring, floors, { turn = 0, details = false } = {}) => {
  const p = newProject('edit'); p.site.plot = R(500, 500).map(([x, y]) => [x - 250, y - 250]);
  const m = { id: 'a', name: 'Block', use: 'residential', base: 0, floors, ftf: 3.2, shapes: [{ outer: ring.map((q) => P.rot(q, [0, 0], turn)), holes: [] }] };
  const masses = details ? [{ ...m, details: { ...DETAIL_DEFAULTS } }] : fitColumnGrids([m], p);
  const run = () => { const D = computeDesign(p, { masses }, {}); return { D, x: D.masses[0] }; };
  return { p, m: masses[0], masses, run };
};
const all = (L) => P.unionAll(L.units.map((u) => u.shape)), apart = (a, b) => P.regionArea(P.difference(a, b)) + P.regionArea(P.difference(b, a));
const overlaps = (L) => L.units.reduce((t, u, i) => t + L.units.slice(i + 1).reduce((s, v) => s + P.regionArea(P.intersect(u.shape, v.shape)), 0), 0);
/** Untouched homes: the same shape, area, type and door, to the last digit. */
const same = (was, now, touched, tag) => { for (const u of was.units) if (!touched.includes(u.id)) { const v = now.units.find((q) => q.id === u.id); assert.deepEqual(round({ ...v }), round({ ...u }), `${tag}: home ${u.id} is untouched`); } };
let tried = 0;

for (const [name, ring, floors, opt] of [['slab', R(72, 20), 8, {}], ['turned tower', R(30, 30), 20, { turn: 0.4 }], ['L', [[0, 0], [70, 0], [70, 20], [20, 20], [20, 60], [0, 60]], 8, {}], ['drawn by hand', R(40, 20), 8, { details: true }]]) {
  const s = setup(ring, floors, opt), k = 3, { D, x } = s.run(), L = x.floorData[k].layout, floorsAlike = E.sameFloors(x, k), before = round(s.masses);
  assert.ok(floorsAlike.length > 1 && (opt.details || !floorsAlike.includes(0)), `${name}: the upper floors are alike`);
  const walls = E.wallsOf(x, k); assert.ok(walls.length >= L.units.length - 4, `${name}: ${walls.length} walls to drag`);
  const acts = walls.flatMap((wall) => { const g = E.wallRange(x, k, wall, s.p); return [g.min, g.max, Math.max(g.min, Math.min(g.max, 0.7))].filter((by) => Math.abs(by) > 0.05).map((by) => ({ do: 'wall', wall, by, t: [wall.a, wall.b] })); })
    .concat(walls.slice(0, 5).map((w) => ({ do: 'merge', a: w.a, b: w.b, t: [w.a, w.b] })), L.units.map((u) => ({ do: 'split', a: u.id, t: [u.id] })), L.units.flatMap((u) => ['studio', 'b1', 'b2', 'b3'].filter((t) => t !== u.type).map((type) => ({ do: 'type', a: u.id, type, t: [u.id] }))));
  const kinds = {};
  for (const a of acts) {
    const r = E.editPlan(x, k, s.p, a, { all: true }), tag = `${name} ${a.do} ${a.t}`;
    if (!r.ok) { const text = E.reasonText(r.reason); assert.ok(text.length > 15 && !/[{}]|undefined|NaN/.test(text), `${tag}: a plain reason (${text})`); continue; }
    const now = E.applyPlanEdits(L, { ...s.m, planEdits: r.planEdits }, k, s.p).layout; tried++; kinds[a.do] = (kinds[a.do] || 0) + 1;
    assert.equal(now.units.length, L.units.length + { wall: 0, type: 0, merge: -1, split: 1 }[a.do], tag);
    same(L, now, a.t, tag);
    if (!opt.details) { assert.ok(apart(all(L), all(now)) < 0.08, `${tag}: the same floor`); assert.ok(Math.abs(now.nia - L.nia) < 0.08, `${tag}: area is kept (${now.nia - L.nia})`); }
    assert.ok(overlaps(now) < 0.08, `${tag}: no overlap`);
    assert.ok(P.regionArea(P.intersect(all(now), [...L.cores, ...L.corridor])) < 0.05, `${tag}: cores and corridor stay clear`);
    assert.equal(now.homesOffCorridor, L.homesOffCorridor, `${tag}: front doors`);
    assert.deepEqual([now.cores, now.corridor], [L.cores, L.corridor], tag);
    assert.equal(Object.values(now.mix).reduce((t, n) => t + n, 0), now.units.length);
  }
  assert.ok(kinds.wall > 3 && kinds.merge && kinds.split && kinds.type, `${name}: ${JSON.stringify(kinds)}`);
  assert.deepEqual(round(s.masses), before, `${name}: working out an edit changes nothing`);
  if (opt.details) continue;

  // through the whole design: homes, areas, parking and money follow; the ground floor does not
  const m = s.m, wide = [...L.units].sort((a, b) => b.area - a.area).map((u) => E.editPlan(x, k, s.p, { do: 'split', a: u.id }, { all: true })).find((r) => r.ok);
  E.setPlanEdits(m, wide.planEdits); const n = wide.floors.length; let y = s.run();
  assert.equal(y.D.units, D.units + n, `${name}: one more home on each of ${n} floors`);
  assert.ok(Math.abs(y.D.nia - D.nia) < 0.08 * n, `${name}: net area kept`); assert.notDeepEqual(y.D.mix, D.mix);
  const pk = s.p.parking, bays = (q) => Math.ceil(Object.entries(q.mix).reduce((t, [key, c]) => t + c * pk[key], 0) * (1 + pk.visitor_pct / 100)); assert.equal(y.D.parking.required, bays(y.D), `${name}: parking follows`); assert.equal(D.parking.required, bays(D));
  assert.equal(y.x.floorData[k].layout, y.x.floorData[k + 1].layout, 'equal floors share one layout');
  assert.ok(y.x.floorData[0].layout.units.length === x.floorData[0].layout.units.length && y.D.gfa === D.gfa);
  assert.ok(y.D.checks.find((c) => c.rule === 'Floor plans changed by hand still fit').ok === true && !D.checks.some((c) => c.rule === 'Floor plans changed by hand still fit'));
  assert.ok(JSON.stringify(m.planEdits).length < 1500, `${name}: stored compactly (${JSON.stringify(m.planEdits).length} characters)`);
  // saved and read again: the same figures
  s.masses[0] = round(m); assert.equal(s.run().D.nia, y.D.nia);
  // one floor only: it leaves the others as they are
  s.masses[0] = m; const one = E.homesOf(y.x, k).map((h) => E.editPlan(y.x, k, s.p, { do: 'split', a: h.id })).find((r) => r.ok) || E.editPlan(y.x, k, s.p, { do: 'lock', a: 1, on: true });
  const kept = { ...m, planEdits: one.planEdits }; assert.deepEqual(one.floors, [k]); assert.equal(one.planEdits.sets.length, 2);
  s.masses[0] = kept; const z = s.run(); assert.deepEqual(E.homesOf(z.x, k + 1), E.homesOf(y.x, k + 1)); assert.notDeepEqual(E.homesOf(z.x, k), E.homesOf(y.x, k)); s.masses[0] = m;
  // moved and turned with the building
  const far = structuredClone(m); transformBuilding(far, (q) => { const r = P.rot(q, [0, 0], 0.3); return [r[0] + 31, r[1] - 12]; });
  s.masses[0] = far; const v = s.run(); assert.equal(E.editIssues(v.D).length, 0, `${name}: the edits move with the building`); assert.equal(v.D.units, y.D.units); s.masses[0] = m;
  // more floors take over what the upper floors share; fewer floors keep theirs
  m.floors += 2; let h = s.run(); assert.equal(E.editIssues(h.D).length, 0, `${name}: added floors`); assert.equal(h.x.floorData.at(-1).layout.units.length, y.x.floorData[k].layout.units.length); m.floors -= 2;
  // cut at a floor: both parts keep their floors
  const cut = splitBuildingAtFloor(m, 3, 'b'); assert.deepEqual([cut.lower.planEdits.sets[0].f, cut.upper.planEdits.sets[0].f[0]], [[1, 2], 0]);
  // an outline that no longer holds the edit: that floor is automatic again, and the reason is said
  const thin = structuredClone(m); thin.shapes = [{ outer: R(26, 60), holes: [] }]; delete thin.columnGrid; s.masses[0] = thin; const t = s.run(), auto = structuredClone(thin); delete auto.planEdits;
  const issues = E.editIssues(t.D); assert.ok(issues.length && issues[0].floors.length === n, `${name}: told`); assert.ok(!/[{}]|undefined/.test(E.reasonText(issues[0].reason)), E.reasonText(issues[0].reason));
  assert.equal(t.D.checks.find((c) => c.rule === 'Floor plans changed by hand still fit').ok, false);
  s.masses[0] = auto; const w = s.run(); assert.deepEqual([w.D.units, w.D.nia], [t.D.units, t.D.nia], `${name}: exactly the automatic plan`);
}

// a locked home stays when the asked mix changes; everything around it is planned anew
{
  const s = setup(R(30, 30), 20), k = 2; let { x } = s.run(); const home = E.homesOf(x, k).find((h) => h.type === 'b2') || E.homesOf(x, k)[3];
  const lock = E.editPlan(x, k, s.p, { do: 'lock', a: home.id, on: true }, { all: true }); E.setPlanEdits(s.m, lock.planEdits);
  let y = s.run(); assert.equal(y.D.units, computeDesign(s.p, { masses: [{ ...s.m, planEdits: undefined }] }, {}).units, 'a lock alone changes no figure');
  assert.equal(E.editPlan(y.x, k, s.p, { do: 'split', a: home.id }).reason.code, 'locked');
  assert.equal(E.wallRange(y.x, k, E.wallsOf(y.x, k).find((w) => w.a === home.id || w.b === home.id), s.p).max, 0, 'its walls do not move');
  const free = E.wallsOf(y.x, k).find((w) => !w.fixed), g = E.wallRange(y.x, k, free, s.p), moved = E.editPlan(y.x, k, s.p, { do: 'wall', wall: free, by: g.max > 0.3 ? g.max : g.min }, { all: true });
  assert.ok(moved.ok); E.setPlanEdits(s.m, moved.planEdits); y = s.run();
  const again = E.editPlan(y.x, k, s.p, { do: 'again' }, { all: true }); E.setPlanEdits(s.m, again.planEdits); y = s.run();
  assert.deepEqual(E.homesOf(y.x, k).map((h) => [h.id, Math.round(h.area * 10)]), E.homesOf(x, k).map((h) => [h.id, Math.round(h.area * 10)]), 'planned again: the automatic homes are back');
  assert.ok(E.homesOf(y.x, k).find((h) => h.id === home.id).locked);
  for (const [key, v] of Object.entries(s.p.units.mix)) v.share = { studio: 10, b1: 60, b2: 20, b3: 10 }[key] || 0;
  y = s.run(); const now = E.homesOf(y.x, k).find((h) => h.locked); assert.equal(E.editIssues(y.D).length, 0, JSON.stringify(E.editIssues(y.D)));
  assert.ok(apart(now.shape, home.shape) < 0.02 && now.type === home.type, 'the locked home is where it was');
  const L = y.x.floorData[k].layout; assert.ok(overlaps(L) < 0.1 && L.units.length > E.homesOf(x, k).length && L.homesOffCorridor === 0);
  const reset = E.editPlan(y.x, k, s.p, { do: 'reset' }, { all: true }); assert.equal(reset.planEdits, null);
}
// drawings, schedules, the money and the IFC file show the floor as it was left
{
  const s = setup(R(40, 20), 6), { D, x } = s.run(), k = 2; s.p.feasibility.sale_price = 15000;
  const { toIFC } = await import('../web/js/exports.js'), { levels, areaScheduleData } = await import('../web/js/drawings.js');
  const spaces = (d) => (toIFC(s.p, d, 'A', { rooms: false }).match(/IFCSPACE\(/g) || []).length, r = E.homesOf(x, k).map((h) => E.editPlan(x, k, s.p, { do: 'split', a: h.id })).find((q) => q.ok);
  const before = [spaces(D), JSON.stringify(areaScheduleData(D))], groups = (d) => levels(d).groups.length, was = groups(D); E.setPlanEdits(s.m, r.planEdits); const y = s.run();
  assert.equal(y.D.units, D.units + 1); assert.equal(spaces(y.D), before[0] + 1, 'one more space in the IFC file'); assert.notEqual(JSON.stringify(areaScheduleData(y.D)), before[1]);
  assert.ok(groups(y.D) > was, 'the changed floor gets its own plan sheet');
  E.setPlanEdits(s.m, null); const b = s.run().x, t = E.homesOf(b, k).flatMap((h) => E.typesFor(b, k, h.id, s.p).filter((v) => !v.reason && v.type !== h.type).map((v) => ({ do: 'type', a: h.id, type: v.type })))[0];
  assert.ok(t, 'a home that can be another type'); E.setPlanEdits(s.m, E.editPlan(b, k, s.p, t).planEdits); const z = s.run(); assert.equal(z.D.units, D.units); assert.notDeepEqual(z.D.mix, D.mix); assert.ok(groups(z.D) > was, 'also when only a type changed');
}
// a design without edits keeps its figures and its signature
{
  const s = setup(R(40, 20), 6), a = designHash(s.p, { masses: s.masses }); s.m.planEdits = undefined; assert.equal(designHash(s.p, { masses: s.masses }), a);
  assert.deepEqual(E.whyNot({ m: { use: 'residential', wholeHome: true }, floorData: [{ layout: { units: [] } }] }, 0), { code: 'house' });
}
console.log(`plan-edits: ${tried} edits tried, all checks passed`);
