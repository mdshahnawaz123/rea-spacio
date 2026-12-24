// Streets as data: strips add up to the width, curves do not fold into holes, crossings keep the traffic lanes on top, a split keeps
// the line, figures follow the open plot, and a design without streets is exactly as before.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const S = await import('../web/js/streets.js'), P = await import('../web/js/poly.js'), { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`), area = P.regionArea;
for (const type of Object.keys(S.STREET_TYPES)) { const s = S.makeStreet([[0, 0], [80, 0]], type), G = S.streetShape(s); assert.equal(S.streetIssue(s), ''); near(G.length, 80, 1e-6, 'length'); near(G.bands.reduce((t, b) => t + area(b.region), 0), 80 * S.streetWidth(s), 0.5, `${type}: the strips fill the width`); }
// a curve passes through its points, and a tight bend keeps every strip in one piece
const bend = S.makeStreet([[0, 0], [40, 5], [60, 40], [40, 80]], 'homes'), line = S.streetLine(bend); for (const p of bend.points) assert.ok(Math.min(...line.map((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]))) < 0.01, 'through the point');
for (const pts of [[[0, 0], [14, 0], [14, 14]], [[0, 0], [20, 0], [3, 6]], [[0, 0], [30, 0], [30, 30], [0, 30], [0, 6]]]) for (const curved of [true, false]) for (const b of S.streetShape({ ...S.makeStreet(pts, 'collector'), curved }).bands) assert.ok(area(b.region) > 0 && b.region.every((q) => q.outer.length > 2), 'a sharp bend still gives a surface');
// a split keeps line and strips
const [one, two] = S.splitStreet(bend, 50); near(S.streetLength(one) + S.streetLength(two), S.streetLength(bend), 0.6, 'length kept'); assert.notEqual(one.id, two.id); near(Math.max(...S.streetLine(one).map((q) => S.nearestOn(bend, q.p).off)), 0, 0.8, 'on the old line'); assert.throws(() => S.splitStreet(bend, 1));
assert.deepEqual(S.flipStreet(S.flipStreet(bend)), bend);
// in a design
const p = newProject('Streets'); p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]]; const m = { id: 'm', name: 'M', use: 'residential', base: 0, floors: 3, ftf: 3.3, shapes: [{ outer: [[80, 60], [110, 60], [110, 80], [80, 80]], holes: [] }] };
const design = (streets) => { p.alternatives = [{ id: 'a', name: 'A', masses: [m], ...(streets ? { streets } : {}) }]; return computeDesign(p, p.alternatives[0]); }, bare = design(), A = S.makeStreet([[10, 30], [110, 30]], 'villa'), B = S.makeStreet([[50, 5], [50, 85]], 'homes'), D = design([A, B]), L = D.landscape;
assert.equal(bare.landscape.streets, undefined); assert.equal(D.gfa, bare.gfa); assert.deepEqual(design([]).landscape, bare.landscape, 'no streets: the same figures');
const lanes = L.zones.filter((z) => z.band === 'lane').flatMap((z) => z.region); near(area(P.unionAll(lanes)), area(P.unionAll([A, B].flatMap((s) => S.streetShape(s).bands.filter((b) => b.kind === 'lane').flatMap((b) => b.region)))), 0.5, 'lanes run through the crossing');
for (const q of ['walk', 'plant', 'parking']) for (const z of L.zones.filter((v) => v.band === q)) near(area(P.intersect(z.region, lanes)), 0, 0.1, `${q} stops at the lanes`);
for (const t of L.treeList) assert.ok(!P.inRegion([t.x, t.y], lanes), 'no tree in a lane'); assert.ok(L.trees > 10 && L.streets.every((f) => f.bays > 3 && f.building < 0.1));
near(L.hard + L.groundSoft, area(P.unionAll([A, B].flatMap((s) => S.streetShape(s).bands.flatMap((b) => b.region)))), 2, 'surfaces are counted once');
const out = design([S.makeStreet([[-40, 40], [60, 40]], 'villa')]).landscape; assert.match(out.issues.join(), /outside the open plot/); near(out.streets[0].area / out.streets[0].whole, 0.6, 0.02, 'only what is on the plot'); assert.ok(design([S.makeStreet([[60, 70], [115, 70]], 'villa')]).landscape.streets[0].building > 50, 'through a building');
for (const bad of [null, {}, { points: [[0, 0]], bands: [{ kind: 'lane', w: 3 }] }, { ...A, bands: [] }, { ...A, bands: [{ kind: 'x', w: 3 }] }, { ...A, bands: [{ kind: 'lane', w: 0.1 }] }, { ...A, points: [[0, 0], [0, NaN]] }]) assert.ok(S.streetIssue(bad));
assert.ok(design([{ id: 'x', points: [[0, 0]], bands: [] }]).landscape.zones.length === 0, 'a broken street is left out');
const t0 = performance.now(); for (let i = 0; i < 12; i++) S.streetShape(S.makeStreet(Array.from({ length: 12 }, (_, k) => [k * 25, 30 * Math.sin(k + i)]), 'collector')); assert.ok(performance.now() - t0 < 4000, 'fast enough');
console.log('streets: ok');
