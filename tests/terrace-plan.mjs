// What the Terrace tool says while a wall moves is what the edit then gives: areas, parts, and plain reasons when it cannot.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { terracePlan } = await import('../web/js/terrace-tool.js'), { pushWallOnFloors } = await import('../web/js/floor-range-footprint.js'), P = await import('../web/js/poly.js');
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m}: ${a} vs ${b}`), gfa = (l) => l.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0);
const block = (more = {}) => ({ id: 'a', name: 'A', use: 'office', base: 0, floors: 6, ftf: 4, shapes: [{ outer: [[0, 0], [46, 0], [46, 30], [0, 30]], holes: [] }], ...more }), m = block(), same = JSON.stringify(m);
const one = terracePlan(m, 0, 5, -6.5); near(one.terrace, 46 * 6.5, 'terrace'); near(one.gfa, -46 * 6.5, 'one floor less'); assert.equal(one.overhang, 0); assert.deepEqual(one.parts.map((p) => [p.base, p.floors]), [[0, 5], [20, 1]]);
const two = terracePlan(m, 0, 4, -3); near(two.terrace, 138, 'the terrace is one level'); near(two.gfa, -276, 'on two floors'); near(gfa(two.parts), gfa(pushWallOnFloors(m, 4, 5, 0, -3, null, (() => { let n = 0; return () => 'x' + ++n; })()).parts), 'as the edit gives');
const out = terracePlan(m, 1, 3, 2); near(out.overhang, 60, 'overhang'); near(out.gfa, 180, 'three floors more'); assert.equal(out.terrace, 0);
const all = terracePlan(m, 0, 0, -2); near(all.gfa, -46 * 2 * 6, 'whole wall'); assert.equal(all.terrace, 0); assert.equal(all.parts.length, 1);
// the upper building of a stack makes its terrace on the roof below, and only there
const low = block({ id: 'b', floors: 2, shapes: [{ outer: [[0, 0], [46, 0], [46, 20], [0, 20]], holes: [] }] }), top = block({ id: 'c', base: 8, floors: 3 }); near(terracePlan(top, 0, 0, -4, [low, top]).terrace, 184, 'on the roof below'); near(terracePlan(top, 2, 0, -4, [low, top]).terrace, 0, 'not in the air');
assert.equal(terracePlan(m, 0, 5, 0).gfa, 0); assert.match(terracePlan(m, 0, 5, 40).error, /half/); assert.ok(terracePlan(m, 0, 5, -40).error); assert.ok(terracePlan(block({ shapes: [{ outer: m.shapes[0].outer, holes: [[[10, 10], [10, 20], [20, 20], [20, 10]]] }] }), 0, 5, -3).error);
assert.equal(JSON.stringify(m), same, 'the building itself is untouched');
console.log('terrace-plan: ok');
