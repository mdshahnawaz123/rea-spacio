// Describe for houses: what a sentence says, in English and Arabic, and the house that comes from it on a plot of 25 x 35 m.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { parseVilla, villaFromWords } = await import('../web/js/villa-words.js'), { placeNote, otherEmirate } = await import('../web/js/rule-place.js');
const say = (t) => parseVilla(t).villa;
let v = say('Villa ground plus 1, 4 bedrooms, majlis 30 m2, swimming pool, 3 cars'); assert.deepEqual([v.mode, v.floors, v.beds, v.majlis, v.pool, v.cars, v.garage], ['detached', 2, 4, 30, true, 3, 0]);
v = say('Villa ground plus 1, make the majlis bigger, 30 m2'); assert.equal(v.majlis, 30); assert.deepEqual(parseVilla('Villa ground plus 1, make the majlis bigger, 30 m2').notUnderstood, []);
v = say('five bedroom villa G+2 with a 2 car garage, driver room, no maid room, without pool'); assert.deepEqual([v.beds, v.floors, v.garage, v.driver, v.maid, v.pool], [5, 3, 2, true, false, false]);
v = say('فيلا أرضي + 1، ٤ غرف نوم، مجلس ٣٠ م²، مسبح، 3 سيارات'); assert.deepEqual([v.floors, v.beds, v.majlis, v.pool, v.cars], [2, 4, 30, true, 3]);
v = say('10 townhouses, 3 bedrooms, 2 floors'); assert.deepEqual([v.mode, v.count, v.beds, v.floors], ['townhouse', 10, 3, 2]);
assert.equal(parseVilla('20 floor residential tower with a 2 storey retail podium'), null); assert.equal(parseVilla('Courtyard apartments, 8 floors'), null); assert.equal(parseVilla('250 warehouses'), null);
assert.deepEqual(parseVilla('Villa with a cinema, 4 bedrooms').notUnderstood, ['cinema']); assert.ok(parseVilla('Villa with 9 bedrooms').assumptions.some((t) => /3 to 6 bedrooms/.test(t)));

const p = newProject('Villa'); p.site.plot = [[0, 0], [25, 0], [25, 35], [0, 35]]; p.site.frontEdges = [0]; Object.assign(p.brief, { setback_front: 5, setback_side: 3, setback_rear: 3, max_floors: 3, max_far: 1, max_coverage: 60 });
const make = (t) => villaFromWords(parseVilla(t), p); let r = make('Villa, ground plus 1, 4 bedrooms, majlis 30 m2, pool, 3 cars'); assert.ok(r.ok, r.notes.join()); assert.deepEqual(r.notes, []);
const D = computeDesign(p, { id: 'a', name: 'A', masses: r.masses }), plan = D.masses[0].layout.housePlan; assert.equal(D.units, 1); assert.equal(plan.beds, 4); assert.ok(Math.abs(plan.plans[0].rooms.find((q) => q.id === 'majlis').area - 30) < 0.05); assert.equal(D.parking.provided, 3); assert.ok(plan.outside.some((q) => q.kind === 'pool')); assert.ok(Math.abs(r.gfa - D.gfa) < 0.1); assert.equal(r.villaSite.villaSubPlots.length, 1);
r = make('Villa, G+1, 4 bedrooms, majlis 90 m2, 6 cars'); assert.ok(r.notes.some((t) => /majlis of 90 m² does not fit/.test(t)) && r.notes.some((t) => /6 cars were asked for; 3/.test(t)), r.notes.join());
assert.equal(JSON.stringify(p.site.villaSubPlots || []), '[]', 'the project is not touched by a preview');

assert.equal(otherEmirate('Al Khan, Sharjah').key, 'sharjah'); assert.equal(otherEmirate('Sharjah Street, Dubai'), null); assert.equal(otherEmirate('Marina'), null); assert.match(placeNote({ site: { address: 'Sharjah, UAE' } }), /are Dubai’s/); assert.equal(placeNote({ site: { address: 'Dubai, UAE' } }), '');
console.log('villa words: passed');
