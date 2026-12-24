import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { computeDesign } = await import('../web/js/metrics.js'), { climateOf, nearNeighbours } = await import('../web/js/design-climate.js');
const box = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], project = JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url)));
const lat = 25.2, alt = project.alternatives[0], D = computeDesign(project, alt), masses = alt.masses, b = masses.flatMap((m) => m.shapes.flatMap((s) => s.outer)), y1 = Math.max(...b.map((p) => p[1])), x0 = Math.min(...b.map((p) => p[0])), x1 = Math.max(...b.map((p) => p[0]));
const north = { outer: box((x0 + x1) / 2 - 10, y1 + 12, 20, 15), h: 12 }, south = { outer: box(0, Math.min(...b.map((p) => p[1])) - 60, 30, 20), h: 12 }, away = { outer: box(5000, 5000, 20, 20), h: 12 };

const c = await climateOf({ project, D, masses, context: [north, south, away], lat });
assert.equal(c.homes, D.units); for (const k of ['daylight', 'winterSun']) assert.ok(c[k] >= 0 && c[k] <= 100, k); assert.ok(c.summerSun > 0 && c.summerSun < 14);
assert.equal(c.neighbours.checked, 2, 'a building 5 km away is not checked');
// the winter noon sun stands in the south in Dubai: the house behind the design loses sun, the one in front keeps it
const [n, s] = ['n0', 'n1'].map((id) => c.neighbours.rows.find((r) => r.id === id)); assert.ok(n.lost > 40, `north ${n.lost}`); assert.ok(s.lost < 5, `south ${s.lost}`); assert.equal(c.neighbours.shaded, 1);
// a lower design takes less from the neighbour and gives the same answer when asked twice
const low = structuredClone(masses).filter((m) => !(m.base > 0)).map((m) => ({ ...m, floors: 1 })), lowAlt = { ...alt, masses: low }, L = await climateOf({ project, D: computeDesign(project, lowAlt), masses: low, context: [north, south, away], lat });
assert.ok(L.neighbours.lost < c.neighbours.lost); assert.deepEqual(await climateOf({ project, D, masses, context: [north, south, away], lat }), c);
// no neighbours: no figure, not zero. A block under the design is what it replaces, not a neighbour
assert.equal((await climateOf({ project, D, masses, context: [], lat })).neighbours, null);
assert.equal(nearNeighbours(masses, [{ outer: masses[0].shapes[0].outer, h: 8 }]).length, 0);
console.log('design-climate: ok');
