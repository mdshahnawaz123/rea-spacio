import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
globalThis.self = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { villaOptions } = await import('../web/js/quick-options.js');
const { gardenOf, buildGarden } = await import('../web/js/house-garden.js');
const { limitedBy } = await import('../web/js/design-facts.js');
const { newProject } = await import('../web/js/model.js');
const P = await import('../web/js/poly.js');
const { Solids } = await import('../web/js/scene-kit.js');
const p = newProject('Villa'); p.site.plot = [[0, 0], [25, 0], [25, 35], [0, 35]]; p.site.frontEdges = [0];
const B = P.offset([{ outer: p.site.plot, holes: [] }], -3), make = (pool) => villaOptions(p, B, { modes: ['detached'], maid: true, driver: false, garage: 0, pool })[0].masses;
const list = make(true).flatMap(gardenOf), kinds = list.map((q) => q.kind);
assert.ok(kinds.includes('pool') && kinds.includes('terrace') && kinds.includes('parking'), String(kinds)); for (const q of list) for (const v of q.shape.outer) assert.ok(v[0] > -0.01 && v[0] < 25.01 && v[1] > -0.01 && v[1] < 35.01, 'inside the plot');
assert.ok(!make(false).flatMap(gardenOf).some((q) => q.kind === 'pool')); assert.deepEqual(gardenOf({ use: 'residential', base: 0, shapes: [] }), []);
const land = new Solids(), water = new Solids(); buildGarden(list, land, water); assert.ok(!land.empty && !water.empty);
// a plot that grew does not read as used up
const D = { far: 1.95, height: 10, storeys: 3, coverage: 20, masses: [1] }, q = newProject('x'); q.brief.max_far = 2;
assert.match(limitedBy(q, D).text, /FAR 1\.95 of 2/); assert.match(limitedBy(q, { ...D, far: 2 }).text, /Limited by FAR 2\b(?! of)/);
console.log('House garden: pool, terrace and bays inside the plot, none without a wish; a limit that is nearly reached shows both figures.');
