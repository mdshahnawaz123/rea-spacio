// What the facade panel does to the data: systems offered per building type, only the settings that matter, where a change
// goes, single windows and copies, the window a click meets, and rules that follow their wall when a building is changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const F = await import('../web/js/facade-system.js'), R = await import('../web/js/facade-rules.js'), { facadeFloors } = await import('../web/js/parametric.js');
const { splitBuildingAtFloor } = await import('../web/js/building-split.js'), { mirrorBuilding } = await import('../web/js/building-mirror.js'), { pushWallOnFloors, pushWall } = await import('../web/js/floor-range-footprint.js');
const { facadePaths, editableOutline } = await import('../web/js/curves.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
const box = (use, floors = 5, facade = null, more = {}) => ({ id: 'a', name: 'A', use, base: 0, floors, ftf: 3.6, shapes: [{ outer: [[0, 0], [36, 0], [36, 18], [0, 18]], holes: [] }], ...(facade ? { facade } : {}), ...more });
const rows = (m) => F.facadeCells(m, facadeFloors(m)), at = (m, wall, floor) => rows(m).find((r) => r.wall === wall && r.floor === floor);

// systems of the building's own type first, every system offered once, and a picture for each
for (const [m, first, own] of [[box('office'), 'unitised', 'ribbon'], [box('residential'), 'french', 'loggia'], [box('residential', 2, null, { wholeHome: true }), 'villa_modern', 'villa_arabic'], [box('retail'), 'shopfront', 'stick'], [box('parking'), 'louvres', 'solid']]) {
  const s = R.systemsFor(m); assert.equal(s.own[0], first); assert.ok(s.own.includes(own)); assert.deepEqual([...s.own, ...s.more].sort(), Object.keys(F.SYSTEMS).sort());
}
const en = JSON.parse(fs.readFileSync(new URL('../web/locales/en.json', import.meta.url), 'utf8'));
for (const id of Object.keys(F.SYSTEMS)) { assert.equal(en[`fe.sys_${id}`], F.SYSTEMS[id].label, `${id} has its name in the dictionaries`); const p = R.facadePicture(id); assert.ok(p.startsWith('<svg') && !/NaN|undefined/.test(p), id); }
// only the settings that matter
const fields = (id, more = {}, o = {}) => R.fieldsFor({ ...F.SYSTEMS[id].spec, system: id, ...more }, o);
assert.deepEqual(fields('solid'), ['wall']); assert.ok(!fields('unitised').includes('sill') && !fields('unitised').includes('balcony')); assert.ok(fields('ribbon').includes('sill'));
assert.ok(!fields('unitised').includes('fin_n') && fields('unitised', { fin_d: 0.4 }).includes('fin_n')); assert.ok(fields('french', {}, { use: 'residential' }).includes('balcony_every') && !fields('bands', {}, { use: 'residential' }).includes('balcony_every')); assert.ok(!fields('french', {}, { use: 'residential', where: 'ground' }).includes('balcony'));

// where a change goes
let f = R.startFacade(box('residential'), 'punched'); assert.deepEqual(f, { v: 1, spec: { system: 'punched' } });
f = R.setSpec(f, { where: 'all' }, { wall: '#aabbcc', glass: 40 }); f = R.setSpec(f, { where: 'all' }, { system: 'ribbon' }); assert.deepEqual(f.spec, { wall: '#aabbcc', system: 'ribbon' }, 'another system: its own numbers, the same colours');
f = R.setSpec(f, { where: 'W' }, { glass: 15 }); f = R.setSpec(f, { where: 'ground' }, { system: 'shopfront' });
f = R.setSpec(f, { where: 'floors', wall: 0, from: 2, through: 3 }, { system: 'bands' }); f = R.setSpec(f, { where: 'wall', wall: 0 }, { glass: 60 });
assert.equal(F.facadeIssue(f), ''); let m = box('residential', 5, f);
assert.equal(at(m, 0, 2).spec.system, 'bands', 'floors set on their own keep their system when the wall changes'); assert.equal(at(m, 0, 4).spec.glass, 60); assert.equal(at(m, 0, 0).spec.system, 'shopfront');
f = R.setSpec(f, { where: 'wall', wall: 0 }, { glass: 55 }); assert.equal(f.walls.length, 2, 'one rule per place'); assert.equal(R.placesOf(f).length, 4);
for (const t of R.placesOf(f)) f = R.clearSpec(f, t); assert.deepEqual(Object.keys(f).sort(), ['spec', 'v'], 'removing every place leaves the building alone');
m = box('office', 5, R.startFacade(box('office'))); assert.ok(m.facade.ground && m.facade.dir.W); assert.equal(R.startFacade(box('office', 5, null, { base: 9 })).ground, undefined, 'no lobby on top of a podium');
near(R.glassReached(rows(m)), F.facadeGlass(m, facadeFloors(m)).share, 1e-9, 'whole share'); near(R.glassReached(rows(m), { where: 'W' }), F.facadeGlass(m, facadeFloors(m)).byOri.W.share, 1e-9, 'share of the west');
// earlier settings are named before they are replaced
assert.deepEqual(R.earlierFacade(box('residential')), []); assert.deepEqual(R.earlierFacade(box('residential', 5, null, { details: { windows: true, balconies: true, cornices: false }, facadeStudy: { W: { wwr: 20 } } })).map((v) => v[0]), ['windows', 'balconies', 'study']);
assert.equal(R.startFacade(box('residential', 5, null, { details: { color: '#112233' } })).spec.wall, '#112233');

// one window, copied up the building and along its row, and back to automatic
m = box('residential', 5, { v: 1, spec: { system: 'punched' }, ground: { system: 'shopfront', bay: 6 } }); const n = at(m, 0, 2).bays.length, here = { wall: 0, floor: 2, bay: 3 };
m.facade = R.putCells(m.facade, [{ ...here, of: n, kind: 'door', w: 1.5 }]); assert.equal(at(m, 0, 2).bays[3].kind, 'door');
let c = R.copyCell(m.facade, rows(m), here, 'floors'); assert.deepEqual([c.done, c.missed], [4, 1], 'the shop floor has no window there'); m.facade = c.facade; for (const k of [1, 2, 3, 4]) assert.equal(at(m, 0, k).bays[3].kind, 'door');
c = R.copyCell(m.facade, rows(m), here, 'row'); m.facade = c.facade; assert.ok(at(m, 0, 2).bays.every((q) => q.kind === 'door')); assert.equal(F.facadeIssue(m.facade), '');
m.facade = R.putCells(m.facade, [{ ...here, of: n, kind: null }]); assert.equal(at(m, 0, 2).bays[3].kind, 'glass'); c = R.copyCell(m.facade, rows(m), here, 'floors'); assert.ok(!c.facade.cells.some((v) => v.bay === 3), 'copying an automatic window clears the others');
assert.throws(() => R.putCells(m.facade, Array.from({ length: 900 }, (_, i) => ({ wall: 0, floor: 1, bay: i, of: 900, kind: 'solid' }))), /Too many/);

// the window a click meets, from outside, on the wall in front
m = box('residential', 5, { v: 1, spec: { system: 'french' } }); const q = at(m, 0, 2).bays[5], z = at(m, 0, 2).base + 1.5, eye = [q.t - 20, -60, 40], hit = R.cellOnRay(rows(m), eye, [q.t - eye[0], -eye[1], z - eye[2]]);
assert.deepEqual([hit.wall, hit.floor, hit.bay], [0, 2, 5]); assert.equal(R.cellOnRay(rows(m), eye, [0, -1, 0]), null); assert.equal(R.cellOnRay(rows(m), [18, 9, 5], [0, -1, 0]), null, 'not from inside');

// rules follow their walls
const set = { v: 1, spec: { system: 'french' }, ground: { system: 'shopfront' }, walls: [{ wall: 1, spec: { system: 'solid' } }, { wall: 0, from: 3, through: 4, spec: { system: 'bands' } }] };
m = box('residential', 5, set); const cut = splitBuildingAtFloor(m, 2, 'b'); assert.ok(cut.lower.facade.ground && !cut.upper.facade.ground); assert.deepEqual(cut.upper.facade.walls[1], { wall: 0, from: 1, through: 2, spec: { system: 'bands' } }); assert.equal(cut.lower.facade.walls.length, 1);
const east = (v) => { const p = facadePaths(v); return v.facade.walls.filter((r) => r.spec.system === 'solid').map((r) => p[r.wall].at(p[r.wall].length / 2).n.map(Math.round).join()); };
assert.deepEqual(east(m), ['1,0']); const flipped = mirrorBuilding(m, 'x'); assert.deepEqual(east(flipped), ['-1,0'], 'mirrored left to right, the solid wall is on the other side');
const cells = { ...m, facade: { ...set, cells: [{ wall: 0, floor: 2, bay: 1, of: 11, kind: 'solid' }] } }, mc = mirrorBuilding(cells, 'x').facade.cells[0]; assert.equal(mc.bay, 9, 'a window changed by hand is mirrored with its wall');
const out = { ...m, shapes: [{ outer: pushWall(editableOutline(m), 0, 3, { from: 10, to: 20 }).points, holes: [] }] }; out.facade = R.carryFacade(m, out, { edge: 0 }); assert.deepEqual(east(out), ['1,0'], 'the east wall is still the solid one');
assert.equal(out.facade.walls.filter((r) => r.spec.system === 'bands').length, 3, 'the wall left, the wall right and the part that stands out keep the setting of the wall');
let id = 0; const floors = pushWallOnFloors(m, 3, 4, 1, 2, null, () => `n${id++}`).parts; assert.ok(floors.every((p) => east(p).join() === '1,0' && F.facadeIssue(p.facade) === ''));
assert.equal(splitBuildingAtFloor(box('office'), 2, 'b').upper.facade, undefined, 'without a facade nothing is added');
console.log('facade-edit: ok');
