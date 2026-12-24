// The facade as data: the glass share asked for is reached where it fits, rules win in order, hand changes stay on their
// window or are reported, and elevations and IFC show the same windows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const F = await import('../web/js/facade-system.js'), { buildingParts, facadeFloors } = await import('../web/js/parametric.js');
const { ifcFacades } = await import('../web/js/ifc-facades.js'), { evaluateFacadeStudy } = await import('../web/js/facade-study.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
const box = (use, floors, ftf, facade, extra = {}) => ({ id: 'a', name: 'A', use, base: 0, floors, ftf, shapes: [{ outer: [[0, 0], [36, 0], [36, 18], [0, 18]], holes: [] }], ...(facade ? { facade } : {}), ...extra });
const share = (m) => F.facadeGlass(m, facadeFloors(m));
for (const [id, s] of Object.entries(F.SYSTEMS)) {
  assert.equal(F.specIssue({ system: id, ...s.spec }, false), '', id);
  const m = box(s.uses[0] === 'villa' ? 'residential' : s.uses[0], 4, 4, { v: 1, spec: { system: id } }), g = share(m);
  if (s.kind !== 'louvres' && m.use !== 'parking') near(g.share, s.spec.glass * (s.spec.arch ? 0.95 : 1), 6, `${id}: glass share`);
  assert.ok(g.share <= s.spec.glass + 1.5, `${id}: never more glass than asked`);
  for (const r of F.facadeCells(m, facadeFloors(m))) for (const q of r.bays) { assert.ok(q.w <= q.b - q.a && q.sill + q.h <= r.storey - 0.3 + 1e-6 && q.sill >= 0, `${id}: openings stay between the slabs`); }
}
for (const glass of [10, 25, 40, 60, 75]) near(share(box('office', 6, 4, { v: 1, spec: { system: 'unitised', glass } })).share, glass, 1.5, 'curtain wall share');
// rules win in order: building, ground, direction, wall
const f = { v: 1, spec: { system: 'punched', glass: 30 }, ground: { system: 'shopfront' }, dir: { W: { glass: 15 } }, walls: [{ wall: 0, from: 2, through: 3, spec: { system: 'bands' } }] }, m = box('residential', 5, 3.4, f);
assert.equal(F.facadeIssue(f), ''); const rows = F.facadeCells(m, facadeFloors(m)), at = (w, k) => rows.find((r) => r.wall === w && r.floor === k);
assert.equal(at(0, 0).spec.system, 'shopfront'); assert.equal(at(0, 2).spec.system, 'bands'); assert.equal(at(0, 4).spec.system, 'punched'); assert.equal(rows.find((r) => r.ori === 'W' && r.floor === 3).spec.glass, 15);
near(share(m).byOri.W.share, (15 * 4 + 15) / 5, 6, 'west has little glass');
// one window changed by hand, and what happens when the bays change
const n = at(0, 4).bays.length, c = { ...m, facade: { ...f, cells: [{ wall: 0, floor: 4, bay: 1, of: n, kind: 'solid' }, { wall: 0, floor: 4, bay: 2, of: n, kind: 'door', w: 1.6, h: 2.3 }] } };
const row = F.facadeCells(c, facadeFloors(c)).find((r) => r.wall === 0 && r.floor === 4); assert.equal(row.bays[1].kind, 'solid'); assert.equal(row.bays[2].kind, 'door'); near(row.bays[2].h, 2.3, 1e-6, 'door height');
assert.equal(F.lostCells(c, F.facadeCells(c, facadeFloors(c))).length, 0); const wide = { ...c, facade: { ...c.facade, spec: { system: 'punched', bay: 5 } } }; assert.equal(F.lostCells(wide, F.facadeCells(wide, facadeFloors(wide))).length, 2);
// windows do not cross a party wall
F.setFacadeMarks(m, new Map([['0|4', [7.9, 21.3]]])); for (const q of F.facadeCells(m, facadeFloors(m)).find((r) => r.wall === 0 && r.floor === 4).bays) for (const v of [7.9, 21.3]) assert.ok(q.t + q.w / 2 <= v + 1e-6 || q.t - q.w / 2 >= v - 1e-6, 'clear of the party wall'); F.setFacadeMarks(m, null);
// the same windows for the drawings, the IFC and the glass figures
for (const use of ['residential', 'office', 'retail', 'hotel']) {
  const q = box(use, 4, 3.8); q.facade = F.defaultFacade(q); assert.equal(F.facadeIssue(q.facade), ''); const parts = buildingParts(q), g = share(q), area = parts.windows.reduce((t, w) => t + w.w * w.h, 0);
  near(area, g.glass, 0.5, `${use}: glass of the parts`); near(ifcFacades(q).reduce((t, r) => t + r.windows.length, 0), parts.windows.length, 0, `${use}: IFC windows`);
  const study = evaluateFacadeStudy(q, { units: { wwr: 40 } }, { buildingPartsFn: buildingParts }); assert.ok(study, 'the study still runs');
}
const villa = box('residential', 2, 3.6, null, { wholeHome: true }); assert.equal(F.defaultFacade(villa).spec.system, 'villa_modern'); assert.equal(F.defaultFacade(box('parking', 2, 3)).spec.system, 'louvres');
// a building on another one, or the upper part after a split: its lowest floor is an upper floor
{
  const spec = { v: 1, spec: { system: 'bands' }, ground: { system: 'lobby' } }, low = (base) => F.facadeCells(...((m) => [m, facadeFloors(m)])(box('residential', 3, 3.4, spec, { base }))).filter((r) => r.floor === 0);
  for (const base of [0, 0.3]) assert.ok(low(base).every((r) => r.spec.system === 'lobby' && r.bays.every((q) => !q.balcony)), `ground at ${base} m`);
  for (const base of [1, 4.5, 34]) { assert.ok(low(base).every((r) => r.spec.system === 'bands' && r.bays.every((q) => q.balcony === 'continuous')), `raised to ${base} m`); assert.ok(buildingParts(box('residential', 3, 3.4, spec, { base })).balconies.some((b) => b.floor === 0)); }
  assert.ok(F.defaultFacade(box('office', 3, 4)).ground); assert.ok(!F.defaultFacade(box('office', 3, 4, null, { base: 4.5 })).ground);
  const { splitBuildingAtFloor } = await import('../web/js/building-split.js'), whole = box('residential', 6, 3.4, spec), { lower, upper } = splitBuildingAtFloor(whole, 3, 'b'), first = (m) => F.facadeCells(m, facadeFloors(m)).filter((r) => r.floor === 0);
  assert.ok(upper.facade && first(lower).every((r) => r.spec.system === 'lobby') && first(upper).every((r) => r.spec.system === 'bands' && r.bays.every((q) => q.balcony)), 'split');
}
// without a facade nothing changes, and bad data is refused
assert.deepEqual(F.facadeCells(box('office', 3, 4), facadeFloors(box('office', 3, 4))), []); assert.equal(buildingParts(box('office', 3, 4)).windows.length, 0);
for (const bad of [null, {}, { v: 1, spec: {} }, { v: 1, spec: { system: 'x' } }, { v: 1, spec: { system: 'punched', bay: 0 } }, { v: 1, spec: { system: 'punched', evil: 1 } }, { v: 1, spec: { system: 'punched' }, dir: { X: {} } }, { v: 1, spec: { system: 'punched' }, cells: [{ wall: 0, floor: 0, bay: 0, of: 0, kind: 'window' }] }]) assert.ok(F.facadeIssue(bad));
console.log('facade-system: ok');
