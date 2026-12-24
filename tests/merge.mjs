// Two people change one project: changes to different things are both kept, the same thing is reported, nothing else moves.
import assert from 'node:assert/strict';
import { mergeProjects, tidyMerged, same } from '../web/js/merge.js';
const box = (id, x = 0, more = {}) => ({ id, name: id, use: 'residential', floors: 5, ftf: 3.3, base: 0, shapes: [{ outer: [[x, 0], [x + 10, 0], [x + 10, 8], [x, 8]], holes: [] }], ...more });
const base = { name: 'P', brief: { gfa: 100, far: 2 }, site: { plot: [[0, 0], [50, 0], [50, 40], [0, 40]], frontEdges: [0] }, units: { mix: { b1: 40, b2: 60 } }, alternatives: [{ id: 'a', name: 'A', masses: [box('t1'), box('t2', 20)], landscape: { zones: [], trees: [] } }, { id: 'b', name: 'B', masses: [] }], activeAlt: 'a' };
const edit = (fn) => { const p = structuredClone(base); fn(p); return p; }, frozen = JSON.stringify(base);
const join = (f, g) => { const m = edit(f), t = edit(g), M = JSON.stringify(m), T = JSON.stringify(t), r = mergeProjects(base, m, t); assert.equal(JSON.stringify(m), M); assert.equal(JSON.stringify(t), T); assert.equal(JSON.stringify(base), frozen, 'inputs untouched'); return r; };
let r = join((p) => { p.alternatives[0].masses[0].floors = 9; p.brief.far = 3; }, (p) => { p.alternatives[0].masses[1].use = 'office'; p.units.mix.b1 = 50; p.alternatives[0].masses.push(box('t3', 35)); });
let a = r.value.alternatives[0]; assert.deepEqual([a.masses[0].floors, a.masses[1].use, a.masses.length, r.value.brief.far, r.value.units.mix.b1], [9, 'office', 3, 3, 50]); assert.deepEqual(r.clashes, []);
// two fields of the same building; the same field of the same building
r = join((p) => { p.alternatives[0].masses[0].floors = 9; }, (p) => { p.alternatives[0].masses[0].use = 'office'; }); assert.deepEqual([r.value.alternatives[0].masses[0].floors, r.value.alternatives[0].masses[0].use, r.clashes.length], [9, 'office', 0]);
r = join((p) => { p.alternatives[0].masses[0].floors = 9; }, (p) => { p.alternatives[0].masses[0].floors = 12; }); assert.equal(r.value.alternatives[0].masses[0].floors, 9); assert.equal(r.clashes[0].name, 't1');
// an outline is one thing: never half of each
const wide = [{ outer: [[0, 0], [14, 0], [14, 8], [0, 8]], holes: [] }], bent = { points: [[0, 0], [10, 0], [10, 9], [0, 9]], bows: [0, 1, 0, 0] };
r = join((p) => { p.alternatives[0].masses[0].shapes = wide; }, (p) => { const m = p.alternatives[0].masses[0]; m.outline = bent; m.shapes = [{ outer: bent.points, holes: [] }]; }); assert.deepEqual(r.value.alternatives[0].masses[0].shapes, wide); assert.equal(r.value.alternatives[0].masses[0].outline, undefined); assert.equal(r.clashes.length, 1);
r = join(() => {}, (p) => { const m = p.alternatives[0].masses[0]; m.outline = bent; }); assert.deepEqual(r.value.alternatives[0].masses[0].outline, bent);
// removed by one: gone, unless the other was working on it
assert.equal(join(() => {}, (p) => { p.alternatives[0].masses.shift(); }).value.alternatives[0].masses.length, 1); assert.equal(join((p) => { p.alternatives[0].masses.shift(); }, () => {}).value.alternatives[0].masses.length, 1);
r = join((p) => { p.alternatives[0].masses[0].floors = 9; }, (p) => { p.alternatives[0].masses.shift(); }); assert.equal(r.value.alternatives[0].masses[0].floors, 9); assert.equal(r.clashes.length, 1);
assert.equal(join((p) => { p.alternatives.pop(); }, (p) => { p.alternatives.push({ id: 'c', name: 'C', masses: [] }); }).value.alternatives.map((x) => x.id).join(), 'a,c');
assert.equal(join((p) => { p.alternatives[0].streets = [{ id: 's1', points: [] }]; }, (p) => { p.alternatives[0].streets = [{ id: 's2', points: [] }]; }).value.alternatives[0].streets.length, 2, 'both new lists are kept');
assert.deepEqual(join((p) => { p.site.plot[1][0] = 60; }, () => {}).value.site.plot[1], [60, 0]);
// things that point at a removed building are put right
const t = tidyMerged({ activeAlt: 'x', alternatives: [{ id: 'a', masses: [box('t1', 0, { homeOf: 'gone' })], buildingGroups: [{ id: 'g', members: ['t1', 'gone'] }], buildingArrays: [{ sourceId: 'gone' }] }] }); assert.deepEqual([t.activeAlt, t.alternatives[0].masses[0].homeOf, t.alternatives[0].buildingGroups.length, t.alternatives[0].buildingArrays.length], ['a', undefined, 0, 0]);
// many random pairs: both screens end with the same project, and every change to a thing only one touched survives
let seed = 7; const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
for (let i = 0; i < 400; i++) {
  const steps = (who) => (p) => { for (let k = 0; k < 4; k++) { const L = p.alternatives[0].masses, m = L[rnd(Math.max(1, L.length))]; const q = rnd(6); if (q === 0) L.push(box(`${who}${k}`, 30 + k)); else if (q === 1 && L.length) L.splice(rnd(L.length), 1); else if (q === 2) p.brief.gfa = rnd(900); else if (m && q === 3) m.floors = 1 + rnd(40); else if (m && q === 4) m.shapes = [{ outer: [[0, 0], [rnd(20) + 3, 0], [9, 9]], holes: [] }]; else if (m) m.name = `${who}-${rnd(99)}`; } };
  const x = edit(steps('x')), y = edit(steps('y')), X = mergeProjects(base, x, y).value, again = mergeProjects(y, X, X).value, Y = mergeProjects(y, y, X).value; assert.ok(same(X, Y), 'the other screen takes the joined project'); assert.ok(same(X, again));
  for (const m of [...x.alternatives[0].masses, ...y.alternatives[0].masses]) if (!base.alternatives[0].masses.some((b) => b.id === m.id)) assert.ok(X.alternatives[0].masses.some((b) => b.id === m.id), 'a new building is never lost');
}
assert.ok(same(mergeProjects(base, base, base).value, base));
console.log('merge: ok');
