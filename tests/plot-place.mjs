// Typed lengths, doubtful plots, a plot of a known size put on its place, copies of a design and parts of a cut building.
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
globalThis.self = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { lengthOf, typedPoint, squared, cleanCorners, plotDoubt, areaText, sizeText } = await import('../web/js/measure.js');
const { originFor, middleOf, plotForDesigns, turnProject } = await import('../web/js/plot-place.js');
const { toLocal, toLatLon } = await import('../web/js/geo.js'), P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { createBuilding } = await import('../web/js/building.js');
const { carryOver, copyName, freeName } = await import('../web/js/design-copy.js'), { floorNames, partsOf } = await import('../web/js/building-parts.js');
const { pushWallOnFloors } = await import('../web/js/floor-range-footprint.js'), { saveBuildingGroup } = await import('../web/js/building-groups.js'), { arrowStep } = await import('../web/js/move-bar.js');
const near = (a, b, t = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= t, `${m} ${a} is not ${b}`), pts = (a, b, t, m) => a.forEach((p, i) => p.forEach((v, k) => near(v, b[i][k], t, m)));
let n = 0; const ok = (t) => { n++; console.log('  ok', t); };

assert.deepEqual(['40', '12,5', '12.5 m', '٤٠', '.5', 'x', '', '-3', '0'].map(lengthOf), [40, 12.5, 12.5, 40, 0.5, null, null, null, null]);
assert.deepEqual(typedPoint([[0, 0]], [3, 4], 10), [[0, 0], [6, 8]]); assert.deepEqual(typedPoint([[0, 0], [5, 0]], null, 60), [[0, 0], [60, 0]]); assert.equal(typedPoint([[0, 0]], null, 5), null); ok('a typed length goes the way of the pointer, or fixes the last side');
pts([squared([[0, 0], [10, 0]], [10.5, 20])], [[10, 20]], 1e-9); pts([squared([[0, 0], [10, 0]], [20, 9])], [[20, 9]], 1e-9); assert.equal(cleanCorners([[0, 0], [9, 0], [9, 0.1], [9, 9], [0.1, 0]]).length, 3); ok('right angles, and a double-click is one corner');
const sq = (s) => [[0, 0], [s, 0], [s, s], [0, s]];
assert.equal(plotDoubt(sq(55)), null); assert.equal(plotDoubt(sq(1000)), null); assert.equal(plotDoubt(sq(1001)).kind, 'huge'); assert.equal(plotDoubt(sq(7)).kind, 'tiny'); assert.equal(plotDoubt([[0, 0], [50, 50], [50, 0], [0, 50]]).kind, 'crossed');
assert.deepEqual([areaText(123635653), areaText(3000), areaText(1200000), sizeText([[0, 0], [60, 0], [60, 50], [0, 50]]), sizeText([[0, 0], [60, 0], [70, 50], [0, 50]])], ['124 km²', '3,000 m²', '1.2 km²', '60 x 50 m', '3,250 m²']); ok('a plot above 100 ha, under 50 m² or with crossing sides is questioned');

const ring = [[0, 0], [60, 0], [60, 50], [0, 50]], o = originFor(ring, 25.08, 55.14), mid = middleOf({ origin: o, plot: ring }); near(mid.lat, 25.08, 1e-9); near(mid.lon, 55.14, 1e-9); ok('a plot of a known size stands with its middle on the address');
const drawn = [[-40, -30], [40, -30], [40, 30], [-40, 30]].map(([x, y]) => toLatLon({ lat: 25.081, lon: 55.141 }, x, y));
const a = plotForDesigns(drawn, { origin: null, plot: ring }); pts([P.centroid(a.plot)], [[30, 25]], 0.02, 'middle');
const b = plotForDesigns(drawn, { origin: o, plot: ring }); assert.deepEqual(b.origin, o); pts(b.plot, drawn.map((q) => toLocal(o, ...q)), 0.006, 'same ground'); ok('drawn again, the designs keep their place on the ground, or in the middle of the plot');

const p = newProject('T'); Object.assign(p.site, { plot: ring, origin: o });
const m = createBuilding([[10, 10], [50, 10], [50, 28], [10, 28]], { name: 'Tower', use: 'residential', floors: 10, ftf: 3.2 }); m.id = 'm1';
p.alternatives = [{ id: 'd1', name: 'Design 1', masses: [m], streets: [{ id: 's', points: [[0, 5], [60, 5]] }], landscape: { zones: [{ id: 'z', ring: [[1, 1], [5, 1], [5, 5]] }], trees: [{ x: 2, y: 3 }] }, phases: { n: 2, of: { m1: 2 } } }];
const before = computeDesign(p, p.alternatives[0]), q = turnProject(structuredClone(p), 30), after = computeDesign(q, q.alternatives[0]);
near(after.gfa, before.gfa, 0.01); near(P.ringArea(q.site.plot), 3000, 1e-6); assert.equal(after.units, before.units); near(P.regionArea(after.buildable), P.regionArea(before.buildable), 0.5);
const c = P.centroid(ring); pts([q.site.plot[1], q.alternatives[0].streets[0].points[1], [q.alternatives[0].landscape.trees[0].x, q.alternatives[0].landscape.trees[0].y]], [[60, 0], [60, 5], [2, 3]].map((v) => P.rot(v, c, Math.PI / 6)), 1e-9, 'turned'); ok('a turned plot takes buildings, streets and landscape along; the figures stay');

const cut = pushWallOnFloors(m, 7, 9, 1, -3, null, () => 'up'); assert.deepEqual(cut.parts.map((v) => v.name), ['Tower · Floors 1 to 7', 'Tower · Floors 8 to 10']);
assert.deepEqual(floorNames('Tower · Floors 8 to 10', [2, 1]), ['Tower · Floors 8 to 9', 'Tower · Floor 10']); assert.deepEqual(floorNames('Tower · L7–9', [1, 2]), ['Tower · Floor 8', 'Tower · Floors 9 to 10']); ok('floors are counted from the ground floor as 1, also when a part is cut again');
let d = saveBuildingGroup({ ...p.alternatives[0], masses: [...cut.parts, { ...structuredClone(m), id: 'far', shapes: P.mapRegion(m.shapes, (v) => [v[0] + 200, v[1]]) }] }, 'g', 'G', [...cut.parts.map((v) => v.id), 'far']);
assert.deepEqual(partsOf(d, cut.parts[1]).map((v) => v.id), cut.parts.map((v) => v.id)); assert.equal(partsOf(d, d.masses[2]).length, 1); ok('the parts of one building, without the other buildings of its group');
const to = { id: 'd2', name: 'Copy', masses: d.masses.map((v, i) => ({ ...structuredClone(v), id: 'n' + i })) }; carryOver(d, to);
assert.deepEqual(to.buildingGroups[0].members, ['n0', 'n1', 'n2']); assert.deepEqual(to.phases.of, { [d.masses[0].id === 'm1' ? 'n0' : 'n1']: 2 }); assert.deepEqual(to.landscape, d.landscape); assert.deepEqual(to.streets, d.streets); assert.equal(to.id, 'd2'); assert.equal(to.name, 'Copy'); ok('a copy keeps landscape, streets, phases and groups');
assert.equal(copyName('Design 1', ['Design 1']), 'Design 1 copy'); assert.equal(copyName('Design 1', ['Design 1 copy']), 'Design 1 copy 2'); assert.equal(copyName('Design 1 copy', ['Design 1 copy', 'Design 1 copy 2']), 'Design 1 copy 3'); assert.equal(freeName(['Design 2']), 'Design 3'); ok('no two copies with one name');
assert.deepEqual([arrowStep('arrowright', 0), arrowStep('arrowup', 0), arrowStep('arrowright', Math.PI / 2), arrowStep('x', 0)], [[1, 0], [0, 1], [0, 1], null]); ok('arrow keys follow the view');
console.log(`plot-place: ${n} checks passed`);
