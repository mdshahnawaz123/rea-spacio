// The drawn road network (real-roads.js) and heights of neighbours from OpenStreetMap: worked out by hand on simple cases.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
globalThis.self = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { roadNetwork, nearPart, heightsKnown } = await import('../web/js/real-roads.js'), P = await import('../web/js/poly.js'), { parseOSM } = await import('../web/js/geo.js'), { coordinates } = await import('../web/js/site-start.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`), plot = [{ outer: [[-30, -30], [30, -30], [30, 30], [-30, 30]], holes: [] }];
const road = (pts, more = {}) => ({ pts, width: 10, kind: 'secondary', name: '', ...more });
// a straight road 200 m long and 10 m wide: 2,000 m2, with 2.6 m of pavement on each side
let n = roadNetwork([road([[-100, -50], [100, -50]], { name: 'Main' })], plot, [0, 0]); near(P.regionArea(n.road), 2000, 2, 'road'); near(P.regionArea(n.walk), 2 * 2.6 * 200, 3, 'pavement'); assert.equal(n.path.length, 0);
assert.equal(n.dashes.length, 29); for (const d of n.dashes) near(d.p[1], -50, 1e-9, 'line in the middle'); assert.equal(n.labels.length, 1); assert.equal(n.labels[0].text, 'Main');
// a crossing: the area is counted once, no lane line inside the junction, two names
n = roadNetwork([road([[-100, -50], [100, -50]], { name: 'Main' }), road([[60, -150], [60, 50]], { name: 'Side' })], plot, [0, 0]); near(P.regionArea(n.road), 3900, 12, 'crossing once'); assert.equal(n.road.length, 1);
assert.ok(n.dashes.every((d) => !(Math.abs(d.p[0] - 60) < 6 && Math.abs(d.p[1] + 50) < 6)), 'no line in the junction'); assert.deepEqual(n.labels.map((l) => l.text).sort(), ['Main', 'Side']);
// nothing is drawn on the plot; a road drawn backwards still reads the right way up; footpaths are paths, not roads
n = roadNetwork([road([[100, 0], [-100, 0]], { name: 'Through' })], plot, [0, 0]); near(P.regionArea(P.intersect(n.road, plot)), 0, 0.01, 'on the plot'); assert.ok(Math.cos(n.labels[0].angle) > 0.99);
n = roadNetwork([road([[-100, -50], [100, -50]], { width: 2.5, kind: 'footway' })], plot, [0, 0]); assert.equal(n.road.length + n.dashes.length + n.cars.length, 0); near(P.regionArea(n.path), 500, 1, 'path');
// a street in three pieces has one name, not three; a motorway of 20 km is cut to the part near the site; right-hand traffic
n = roadNetwork([[-100, -40], [-40, 20], [20, 100]].map(([a, b]) => road([[a, -50], [b, -50]], { name: 'Main' })), plot, [0, 0]); assert.equal(n.labels.length, 1);
const part = nearPart([[-10000, -60], [10000, -60]], [0, 0], 500); assert.equal(part.length, 1); assert.ok(part[0][0][0] > -560 && part[0].at(-1)[0] < 560);
n = roadNetwork([road([[-200, -50], [200, -50]])], plot, [0, 0]); assert.ok(n.cars.length >= 6); for (const c of n.cars) near(c.y, Math.cos(c.angle) > 0 ? -52.4 : -47.6, 1e-6, 'right-hand side');
assert.deepEqual(roadNetwork([], plot, [0, 0]).road, []);
// heights: from the map, from the floors, or assumed and said so
const sq = (id, tags, x) => ({ type: 'way', id, tags: { building: 'yes', ...tags }, geometry: [[x, 0], [x + 1e-4, 0], [x + 1e-4, 1e-4], [x, 1e-4], [x, 0]].map(([lon, lat]) => ({ lat: 25 + lat, lon: 55 + lon })) });
const ctx = parseOSM({ elements: [sq(1, { height: '21.5' }, 0.001), sq(2, { 'building:levels': '5' }, 0.002), sq(3, {}, 0.003)] }, { lat: 25, lon: 55 }, null); assert.deepEqual(ctx.buildings.map((b) => [b.h, !!b.assumed]), [[21.5, false], [16, false], [10, true]]); assert.deepEqual(heightsKnown(ctx.buildings), { all: 3, known: 2, assumed: 1 });
assert.deepEqual(coordinates('25.0805, 55.1403'), { lat: 25.0805, lon: 55.1403 }); for (const t of ['Marina', '95, 55', '12 Street 5', '']) assert.equal(coordinates(t), null);
console.log('real-roads: network, names, lines, cars and heights as worked out by hand');
