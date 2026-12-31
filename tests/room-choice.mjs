// Room layouts to choose from (room-choice.js): several different ones per home with a steady score, a choice kept small on the
// building for a home, a floor or the whole building, home types that fit within limits, and a safe way back to automatic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildSheets, sheetSVG, sheetsDXF } = await import('../web/js/drawings.js');
const { buildRevitHandoff } = await import('../web/js/revit-handoff.js');
const { roomsForUnit } = await import('../web/js/apartment-rooms.js');
const P = await import('../web/js/poly.js');
const C = await import('../web/js/room-choice.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; }, same = (a, b, m) => { assert.deepEqual(a, b, m); checks += 1; };
const at = (deg) => (p) => P.rot(p, [45, 29], (deg * Math.PI) / 180);
const block = (w = 70, d = 18.2, deg = 0, floors = 5) => Object.assign(createBuilding([[10, 20], [10 + w, 20], [10 + w, 20 + d], [10, 20 + d]].map(at(deg)), { name: 'Block', use: 'residential', floors, ftf: 3.2 }), { setOut: true, soldAsDrawn: true });
const project = newProject('Rooms'); project.site.plot = [[-20, -20], [110, -20], [110, 90], [-20, 90]];
project.units.mix = { studio: { share: 10, area: 42 }, b1: { share: 40, area: 62 }, b2: { share: 35, area: 98 }, b3: { share: 15, area: 132 } };
const design = (m, p = project) => computeDesign(p, { id: 'a', name: 'A', masses: [m] });
const plansOf = (D, k = 1) => { const L = D.masses[0].floorData[k].layout; return L.units.map((u) => [u.id, roomsForUnit(u, ...C.around(L, u)).rooms.map((r) => [r.kind, r.area])]); };
const plain = (D) => JSON.stringify([D.gfa, D.nia, D.units, D.mix, D.homeRooms, D.checks, D.feasibility, plansOf(D)]);

// ---- the options of every home
const m0 = block(), D0 = design(m0), x0 = D0.masses[0], L0 = x0.floorData[1].layout;
let three = 0, homes = 0;
for (const u of L0.units.filter(C.isHome)) {
  const list = C.layoutOptions(L0, u), auto = roomsForUnit(u, ...C.around(L0, u));
  if (!list.length) continue;
  homes += 1; if (list.length >= 3) three += 1;
  ok(list.length <= 6 && list[0].auto && list.filter((o) => o.auto).length === 1, `home ${u.id}: the automatic layout first, six at most`);
  same(list[0].plan.rooms.map((r) => [r.kind, r.area]), auto.rooms.map((r) => [r.kind, r.area]), `home ${u.id}: it is the one the drawings use`);
  for (const o of list) {
    ok(Number.isInteger(o.score) && o.score >= 0 && o.score <= 100 && o.rows.length === 5 && o.rows.every((r) => r.points >= 0 && r.points <= r.max), `home ${u.id}: score out of 100 with its reasons`);
    ok(o.fails.length || o.score === o.rows.reduce((t, r) => t + r.points, 0), 'the reasons add up to the score');
    ok(o.fails.length <= list[0].fails.length && C.validPlan(o.keep), 'no option fails more checks than the automatic layout');
    ok(o.plan.rooms.filter((r) => r.kind === 'bedroom').length >= list[0].plan.rooms.filter((r) => r.kind === 'bedroom').length, 'none loses a bedroom');
    ok(['kitchen', 'bath'].every((k) => o.plan.rooms.some((r) => r.kind === k) || !auto.rooms.some((r) => r.kind === k)), 'nor its kitchen or its only bathroom');
    ok(JSON.stringify(o.keep).length < 1500, 'a stored layout is small');
  }
  ok(new Set(list.map((o) => JSON.stringify(o.plan.rooms.map((r) => [r.kind, P.regionCentroid(r.shape).map(Math.round)])))).size === list.length, `home ${u.id}: all different`);
  const again = C.layoutOptions(L0, { ...u, seen: 1 });
  same(again.map((o) => [o.id, o.score]), list.map((o) => [o.id, o.score]), 'the same scores every time');
}
ok(three >= 0.7 * homes, `three or more layouts for most homes (${three} of ${homes})`);

// ---- without a choice nothing changes, not even the floor object
ok(C.withRoomChoices(L0, m0, 1, []).L === L0 && D0.roomChoices === null, 'no choice: the same floor, and nothing reported');
same(plain(design({ ...m0, roomPlans: [] })), plain(D0), 'an empty list changes no figure');
const idle = C.makeType(C.layoutOptions(L0, L0.units[0])[0], L0.units[0].type, 'Idle');
same(plain(design(m0, { ...project, homeTypes: [idle] })), plain(D0), 'a saved home type changes nothing until it is preferred');

// ---- a choice for a home, a floor and the building
const u = L0.units.filter((v) => C.isHome(v) && C.layoutOptions(L0, v).length >= 3).sort((p, q) => C.sameHomes(x0.floorData, 1, q, 'floor').length - C.sameHomes(x0.floorData, 1, p, 'floor').length)[0];
const pick = C.layoutOptions(L0, u)[1], twins = C.sameHomes(x0.floorData, 1, u, 'floor').length, all = C.sameHomes(x0.floorData, 1, u, 'building').length;
ok(twins >= 2 && all > twins, `home ${u.id} has identical homes (${twins} on the floor, ${all} in the building)`);
const chosen = (D) => D.masses[0].floorData.map((f) => f.layout.units.filter((v) => v.roomPlan).length);
const choose = (m, scope, option, D = design(m), k = 1) => C.chooseLayout(m, D.masses[0].floorData, k, u, scope, option);
const one = block(); choose(one, 'home', pick);
const D1 = design(JSON.parse(JSON.stringify(one)));       // as after saving and loading
same(chosen(D1), [0, 1, 0, 0, 0], 'one home');
same(plansOf(D1).find((q) => q[0] === u.id)[1], pick.plan.rooms.map((r) => [r.kind, r.area]), 'the rooms are those of the chosen layout');
same(plansOf(D1).filter((q) => q[0] !== u.id), plansOf(D0).filter((q) => q[0] !== u.id), 'the other homes keep theirs');
same([D1.gfa, D1.nia, D1.units, D1.mix], [D0.gfa, D0.nia, D0.units, D0.mix], 'areas and homes stay');
ok(L0.units.every((v) => !v.roomPlan), 'the shared floor is not changed');
const flat = block(); const got = choose(flat, 'floor', pick); same([got.homes, got.used], [twins, twins], 'floor'); same(chosen(design(flat)), [0, twins, 0, 0, 0], 'identical homes of the floor');
const tall = block(); choose(tall, 'floor', pick); choose(tall, 'building', pick);
const D2 = design(tall); same(chosen(D2).reduce((a, b) => a + b, 0), all, 'identical homes of the building'); ok(tall.roomPlans.length === 1, 'the wider choice replaces the narrower one');
ok(D2.masses[0].floorData[1].layout.units.filter((v) => v.roomPlan).every((v) => C.layoutFails(roomsForUnit(v, ...C.around(D2.masses[0].floorData[1].layout, v)), v).length === 0), 'turned and mirrored homes pass their checks');
choose(tall, 'home', null, D2); same(chosen(design(tall))[1], twins - 1, 'one home back to automatic inside a wider choice');
choose(tall, 'building', null, design(tall)); ok(tall.roomPlans === undefined, 'back to automatic leaves nothing behind');
same(plain(design(tall)), plain(D0), 'and gives the first design again');

// ---- a building that is moved, turned or mirrored keeps its choice; an outline that changes gives it up and says so
for (const [name, f] of [['turned by 33 degrees', at(33)], ['turned by 90 degrees and moved', (p) => [100 - p[1], p[0] + 7]], ['mirrored', (p) => [90 - p[0], p[1]]]]) {
  const R = (shapes) => P.mapRegion(shapes || [], f).map((s) => ({ outer: P.ccw(s.outer), holes: s.holes || [] }));
  const L = { ...L0, corridor: R(L0.corridor), cores: R(L0.cores), units: L0.units.map((v) => ({ ...v, shape: R(v.shape), ...(v.balcony ? { balcony: R(v.balcony) } : {}) })) };
  const got = C.withRoomChoices(L, flat, 1).L.units.filter((v) => v.roomPlan);
  same(got.length, twins, `${name}: the same homes keep the choice`);
}
const wide = block(66.4, 17.2); C.chooseLayout(one, D1.masses[0].floorData, 1, u, 'building', pick); wide.roomPlans = one.roomPlans;
const D3 = design(wide);
same(chosen(D3), [0, 0, 0, 0, 0], 'changed outline: automatic'); ok(D3.roomChoices.lost.length === 1 && D3.roomChoices.lost[0].why === 'outline' && D3.roomChoices.lost[0].had === all, 'and it is reported');
ok(D3.checks.some((c) => c.rule === 'Chosen room layouts' && c.status === 'fail'), 'in the check list too');
ok(chosen(design({ ...block(), roomPlans: wide.roomPlans })).reduce((a, b) => a + b, 0) === all, 'the choice returns with the outline');
for (const bad of [[null], [{ s: 'home' }], [{ s: 'building', t: u.type, o: [[0, 0], [1, 0], [1, 1]], r: { w: 'x' } }], 'text']) same(plain(design({ ...block(), roomPlans: bad })), plain(D0), 'a broken entry is ignored');

// ---- drawings, DXF, handoff and IFC read the same rooms
const text = (D) => buildSheets(project, D, { paper: 'A3' }).map(sheetSVG).join('');
ok(text(D1) !== text(D0) && (text(D1).match(/floor[s]? /gi) || []).length >= 1, 'the drawings change');
ok(sheetsDXF(buildSheets(project, D1, { paper: 'A3' })) !== sheetsDXF(buildSheets(project, D0, { paper: 'A3' })), 'the DXF changes');
const inHandoff = (D) => JSON.stringify(buildRevitHandoff(project, D, { generatedAt: 'x' })); ok(inHandoff(D1) !== inHandoff(D0), 'the Revit handoff changes');
const { toIFC } = await import('../web/js/exports.js');
const { inspectIFC } = await import('../web/js/ifc-validate.js');
const ifc0 = toIFC(project, D0, 'A'), ifc1 = toIFC(project, D1, 'A'), n = (t, w) => t.split(w).length - 1;
ok(inspectIFC(ifc1).valid, 'the IFC file is valid: ' + inspectIFC(ifc1).errors?.slice(0, 2));
// every home has its rooms in the file; the chosen home has those of the choice
const refs = (t) => { const o = {}; for (const m of t.matchAll(/'(B1-L\d+-U\d+)-R\d+'/g)) o[m[1]] = (o[m[1]] || 0) + 1; return o; }, r0 = refs(ifc0), r1 = refs(ifc1), differ = Object.keys(r1).filter((h) => r1[h] !== r0[h]);
same(Object.keys(r1).length, D1.units, 'every home has its rooms'); ok(Object.values(r1).includes(pick.plan.rooms.length) && differ.length <= 1, 'one space for each room of the chosen home'); ok(n(ifc1, "'Chosen room layout'") > 0, 'and its partitions');
same(n(ifc0, "'Chosen room layout"), 0, 'none without a choice');

// ---- my home types: stretched within limits, turned or mirrored, only where the rooms pass, and never forced
const b1 = L0.units.find((v) => v.type === 'b1' && C.layoutOptions(L0, v).length >= 2), opt = C.layoutOptions(L0, b1)[1];
const type = C.makeType(opt, 'b1', '  Our <b>one</b> bed  ', { min: [0, 0], max: [99, 99] });
ok(type.name === 'Our b one /b bed' && type.plan.min[0] >= 0.59 * opt.keep.w && type.plan.max[0] <= 1.61 * opt.keep.w, 'clean name, limits held to 60 to 160%');
ok(C.makeType(opt, 'b2', 'Wrong kind') === null && C.makeType(opt, 'b1', '  ') === null, 'kind and name must be right');
const other = design(block(63, 17.4)), LB = other.masses[0].floorData[1].layout;
const spots = LB.units.filter((v) => v.type === 'b1').map((v) => C.layoutOptions(LB, v, [type]).find((o) => o.lib)).filter(Boolean);
ok(spots.length > 0 && spots.every((o) => !o.fails.length && o.lib.name === type.name && o.score > 0), `offered with a score in ${spots.length} homes of another size`);
const tight = { ...type, plan: { ...type.plan, min: [opt.keep.w - 0.01, opt.keep.d - 0.01], max: [opt.keep.w + 0.01, opt.keep.d + 0.01] } };
ok(LB.units.filter((v) => v.type === 'b1').every((v) => !C.layoutOptions(LB, v, [tight]).some((o) => o.lib)), 'not offered outside its limits');
const pref = design(block(63, 17.4), { ...project, homeTypes: [{ ...type, on: true }] });
ok(pref.roomChoices.preferred > 0, 'preferred: used by itself in a new design');
for (const f of pref.masses[0].floorData) for (const v of f.layout.units.filter((q) => q.roomPlan)) ok(v.type === 'b1' && C.layoutFails(roomsForUnit(v, ...C.around(f.layout, v)), v).length === 0, 'only in homes of its kind that pass every room check');
ok(pref.homeRooms.review <= other.homeRooms.review && pref.homeRooms.short <= other.homeRooms.short, 'no check gets worse');
// a layout drawn to fail (a bedroom without a window) is never placed
const dark = JSON.parse(JSON.stringify(type)); dark.id = 'dark'; dark.on = true; dark.plan.rooms = dark.plan.rooms.map((r) => (r[0] === 'bath' ? ['bedroom', ...r.slice(1)] : r[0] === 'bedroom' ? ['bath', ...r.slice(1)] : r));
const none = design(block(63, 17.4), { ...project, homeTypes: [dark] }); ok(none.roomChoices.preferred === 0, 'a type whose rooms fail is not used'); same(plansOf(none), plansOf(other), 'the homes keep the automatic layout');

// ---- the file for another project
const file = C.typesFile([type]), r = C.readTypesFile(file, []);
ok(r.added === 1 && r.types[0].name === type.name && r.types[0].on === false && JSON.stringify(r.types[0].plan.rooms) === JSON.stringify(type.plan.rooms), 'out and in again');
ok(C.readTypesFile(file, r.types).same === 1 && C.readTypesFile(file, r.types).types.length === 1, 'not twice');
same([C.readTypesFile('x'.repeat(C.LIMITS.file + 1)).error, C.readTypesFile('{').error, C.readTypesFile('{"types":[]}').error, C.readTypesFile('null').error], ['size', 'json', 'kind', 'kind'], 'other files are refused');
const doc = JSON.parse(file), bend = (fn) => { const q = structuredClone(doc); fn(q.types[0]); return C.readTypesFile(JSON.stringify(q)); };
for (const fn of [(t) => { t.plan.w = 1e9; }, (t) => { t.plan.rooms[0][1] = '0'; }, (t) => { t.plan.rooms = Array(99).fill(t.plan.rooms[0]); }, (t) => { t.type = 'constructor'; }, (t) => { t.plan.max = [900, 900]; }, (t) => { t.name = ''; }, (t) => { t.plan.rooms[0][0] = '<img>'; }]) { const q = bend(fn); ok(q.added === 0 && q.bad === 1, 'a bad type is left out'); }
const extra = bend((t) => { t.plan.extra = 'x'; t.on = true; }); ok(extra.added === 1 && !('extra' in extra.types[0].plan) && !extra.types[0].on, 'only known fields are taken, and nothing is switched on');
ok(C.readTypesFile(JSON.stringify({ ...doc, types: Array.from({ length: 60 }, (_, i) => { const t = structuredClone(doc.types[0]); t.plan.rooms[0][3] += i / 100; return t; }) })).types.length === C.LIMITS.types, 'at most 40 types');
console.log(`room-choice: ${checks} checks passed`);
