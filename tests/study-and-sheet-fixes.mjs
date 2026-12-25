// Review of T-060 to T-067: each check uses a design worked out by the app itself, not made-up data with the expected names.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const load = (m) => import(`../web/js/${m}`);
const P = await load('poly.js'), { newProject } = await load('model.js'), { createBuilding } = await load('building.js');
const { computeDesign, designHash, studyKey } = await load('metrics.js'), { makeStreet, streetTrees } = await load('streets.js');
const { buildStreetPlanView, buildStreetSection, streetSectionSVG, streetCrown } = await load('street-section.js');
const { buildAccessDiagram } = await load('access-diagram.js'), { buildSheets } = await load('drawings.js'), { heightAt } = await load('terrain.js');
const { mainEntrance, rampTop, entryDoor } = await load('door-access.js'), RS = await load('rain-storage.js'), RW = await load('rain-water.js');
const RU = await load('roof-uses.js'), NS = await load('noise-sources.js'), EI = await load('energy-ideas.js'), { defaultFacade } = await load('facade-system.js');
const { planOutline } = await load('model-import-outline.js'), { parseReferenceModel } = await load('model-import.js');
const { normalizeWindFilter } = await load('wind-filters.js');

const sq = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const block = (id, x, y, floors = 10, use = 'residential') => ({ ...createBuilding(sq(x, y, 50, 20), { name: id, use, floors, ftf: 3.2 }), id });
function design({ masses, streets = [], zones = [], terrain = null }) {
  const p = newProject('Fixes');
  p.site.plot = sq(0, 0, 160, 120); p.site.frontEdges = [0];
  if (terrain) { const nx = 20, ny = 16, dx = 10, z = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z.push(terrain(i * dx - 15, j * dx - 15)); p.site.terrain = { x0: -15, y0: -15, dx, nx, ny, z, source: 'test' }; }
  p.alternatives = [{ id: 'a', name: 'A', masses, streets, landscape: { zones, trees: [] } }]; p.activeAlt = 'a';
  return { p, a: p.alternatives[0], D: computeDesign(p, p.alternatives[0]) };
}
const crosses = (pts, ring) => { let n = 0; for (let k = 1; k < pts.length; k++) for (let t = 0.02; t < 1; t += 0.02) if (P.inRing([pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t], ring)) n++; return n; };

// 1. a street name is text, never code
{
  const s = makeStreet([[0, 0], [60, 0]], 'homes', '<img src=x onerror=alert(1)>');
  const svg = streetSectionSVG(buildStreetSection(s, 30, []));
  assert.ok(!svg.includes('<img') && svg.includes('&lt;img'), 'the street name is written as text');
}
// 2. height lines on the street plan are at one height each, and match the terrain
{
  const { p, a, D } = design({ masses: [block('B', 20, 20)], streets: [makeStreet([[90, 10], [90, 110]], 'homes', 'Main')], terrain: (x, y) => 5 + 0.05 * x + 0.02 * y });
  const v = buildStreetPlanView(p, D, a);
  assert.ok(v.contours.length >= 5, 'sloping ground has height lines');
  for (const c of v.contours) for (const seg of c.segs) for (const q of seg) assert.ok(Math.abs(heightAt(p.site.terrain, q[0], q[1]) - c.level) < 0.02, `line ${c.level} runs at its own height`);
  const flat = design({ masses: [block('B', 20, 20)], streets: a.streets });
  assert.equal(buildStreetPlanView(flat.p, flat.D, flat.a).hasTerrain, false, 'no terrain: no height lines and no legend for them');
  for (const t of streetTrees(a, streetCrown)) assert.ok(t.canopy > 0 && t.canopy <= 7);
}
// 3. the access sheet shows what the design has
{
  const back = block('Back', 20, 85), front = block('Front', 20, 30);
  const { p, D } = design({ masses: [front, back], zones: [{ id: 'z', kind: 'planting', ring: sq(110, 60, 30, 30) }] });
  const d = buildAccessDiagram(p, D);
  assert.equal(d.cores.length, D.masses.reduce((t, x) => t + x.floorData[0].layout.cores.length, 0)); assert.ok(d.cores.length >= 2, 'cores are on the sheet');
  assert.ok(Math.abs(P.regionArea(d.planted) - D.landscape.zones.filter((z) => z.kind === 'planting').reduce((t, z) => t + z.area, 0)) < 0.5 && d.planted.length, 'planted areas are on the sheet');
  assert.ok(D.parking.basements > 0 && d.hasRamp && P.regionArea(d.ramp) > 20, 'basement ramp is on the sheet');
  assert.equal(d.walkRoutes.length, 2); assert.equal(d.noRoute.length, 0);
  for (const r of d.walkRoutes) {
    for (const x of D.masses) assert.equal(crosses(r.pts, x.m.shapes[0].outer), 0, `${r.massId}: the walk goes round ${x.m.id}`);
    for (const q of P.difference(d.ramp, D.masses.flatMap((x) => x.m.shapes))) assert.equal(crosses(r.pts, q.outer), 0, `${r.massId}: the walk does not cross the open car ramp`);
    assert.ok(Math.abs(r.pts[0][1]) < 1e-6, `${r.massId}: the walk starts on the road edge`);
  }
  assert.ok(d.entrances.every((e) => e.assumed), 'no door chosen: the entrance is called assumed');
  const sheet = buildSheets(p, D).find((s) => s.num === 'A-105'), text = JSON.stringify(sheet);
  assert.ok(text.includes('BASEMENT RAMP') && text.includes('assumed') && text.includes(`cores (${d.cores.length})`));
}
// 3b. 300 random layouts: a route never runs through a building
{
  let seed = 67; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, { entranceRoutes } = await load('access-diagram.js');
  let found = 0;
  for (let i = 0; i < 300; i++) {
    const plot = [{ outer: sq(0, 0, 60 + rnd() * 80, 60 + rnd() * 80), holes: [] }], bb = P.bbox(plot[0].outer), rings = [];
    for (let k = 0; k < 4; k++) { const r = sq(4 + rnd() * (bb.w - 30), 4 + rnd() * (bb.h - 26), 14 + rnd() * 8, 10 + rnd() * 8); if (rings.every((o) => !P.regionArea(P.intersect([{ outer: r, holes: [] }], P.offset([{ outer: o, holes: [] }], 2.5))))) rings.push(r); }
    const ent = rings.map((r) => [(r[2][0] + r[3][0]) / 2, r[2][1]]);
    entranceRoutes({ plot: plot[0].outer, frontEdges: [0] }, plot, rings.map((r) => ({ outer: r, holes: [] })), ent).forEach((r, k) => { if (!r) return; found++; for (const o of rings) assert.equal(crosses(r, o.map((q) => { const c = P.centroid(o); return [c[0] + (q[0] - c[0]) * 0.99, c[1] + (q[1] - c[1]) * 0.99]; })), 0, `layout ${i}, entrance ${k}`); });
  }
  assert.ok(found > 500, `routes found: ${found}`);
}
// 4. the chosen entrance door is used, on whichever side it is
{
  const m = block('Door', 20, 30); m.doorPlan = { source: 'custom', facadeCount: 4, doors: [{ id: 'd1', facade: 2, floor: 0, distance: 25, width: 1.2, height: 2.2 }] }; m.entryDoorId = 'd1';
  const { p, D } = design({ masses: [m], terrain: (x, y) => 6 - 0.02 * y + (Math.hypot(x - 45, y - 56) < 14 ? -0.6 : 0) }), door = entryDoor(m);
  assert.ok(!door.error); const w = mainEntrance(D.masses[0], p.site);
  assert.ok(!w.assumed && Math.hypot(w.point[0] - door.point[0], w.point[1] - door.point[1]) < 1 && w.point[1] >= 50, 'the door on the far side');
  const risk = RS.evaluateDoorFloodRisk(p, D, { flat: true }).find((e) => e.kind === 'entrance');
  assert.deepEqual(risk.point, w.point, 'flood check looks at that door');
  const st = RS.computeRainStorageStudy(p, D, { rainMm: 120, runoff: {}, allowedLeavingM3: null });
  if (!st.flat && st.after.pooledM3 > 1) assert.ok(st.doors.find((e) => e.kind === 'entrance').depthM > 0.05, 'water in the hollow at the chosen door is found');
  if (D.parking.basements > 0) { const t = rampTop(D); assert.ok(t && Math.min(...D.parking.layout.ramp.map((s) => P.ringDist(t, s.outer))) < 1e-6); assert.ok(RS.evaluateDoorFloodRisk(p, D, { flat: true }).some((e) => e.kind === 'ramp')); }
  assert.ok(Array.isArray(RW.findWetAccessPoints(p, D, { flat: false, depth: null })));
}
// 5. roof areas keep off stairs, lifts and parts standing on the roof, and follow the building
{
  const low = block('Low', 20, 30, 4), top = { ...createBuilding(sq(20, 30, 20, 20), { name: 'Top', use: 'residential', floors: 3, ftf: 3.2 }), id: 'Top', base: 12.8 };
  const { p, a, D } = design({ masses: [low, top] }), x = D.masses.find((q) => q.m.id === 'Low'), blocked = RU.roofObstacles(x, D.masses);
  const cores = x.floorData.at(-1).layout.cores; assert.ok(P.regionArea(cores) > 10);
  const zones = RU.splitRoofIntoZones(x.m, [{ kind: 'pool', share: 50 }, { kind: 'garden', share: 50 }], blocked);
  for (const z of zones) { assert.ok(P.regionArea(P.intersect(z.shapes, cores)) < 0.05, 'off the cores'); assert.ok(P.regionArea(P.intersect(z.shapes, top.shapes)) < 0.05, 'not under the part on top'); }
  a.masses[0] = { ...low, shapes: P.mapRegion(low.shapes, (q) => [q[0] + 60, q[1]]) }; a.masses.pop();
  const D2 = computeDesign(p, a), live = RU.liveRoofZones(zones, D2.masses);
  assert.deepEqual(live.map((z) => z.id), zones.map((z) => z.id)); assert.ok(live.every((z) => P.regionArea(P.difference(z.shapes, a.masses[0].shapes)) < 0.05), 'areas move with the building');
  assert.equal(RU.liveRoofZones(zones, []).length, 0, 'no building, no areas');
}
// 6. a noise result is out of date after any change of sources or walls, and right again after an undo
{
  const { p, a } = design({ masses: [block('N', 20, 30)] }), h = designHash(p, a), k0 = studyKey('noise', h, p); assert.equal(k0, h, 'nothing added: as before');
  const src = [{ id: 's', kind: 'point', levelDb: 110, pts: [[5, 5]], height: 1.5 }], k1 = studyKey('noise', h, { ...p, noiseSources: src });
  assert.notEqual(k1, k0); assert.notEqual(studyKey('noise', h, { ...p, noiseWalls: [{ id: 'w', height: 3, pts: [[0, 0], [9, 0]] }] }), k0);
  assert.equal(studyKey('noise', h, { ...p, noiseSources: structuredClone(src) }), k1); assert.equal(studyKey('daylight', h, { ...p, noiseSources: src }), h, 'other studies stay valid');
  assert.equal(designHash({ ...p, site: { ...p.site, zeroPoint: { x: 1, y: 2, easting: 5, northing: 6, height: 0 } } }, a), h, 'a zero point for export files leaves the studies valid');
  const c = NS.compareNoiseRuns([{ mass: 'a', floor: 0, unit: 0, level: 50 }], [{ mass: 'a', floor: 0, unit: 0, level: 50 }, { mass: 'b', floor: 0, unit: 0, level: 80 }]);
  assert.deepEqual([c.same, c.added], [1, 1], 'a new home is not called "same"');
}
// 7. "less window" is not offered where the facade design sets the windows
{
  const plain = block('P', 20, 30), own = { ...block('F', 90, 30), facade: defaultFacade('residential') }, idea = EI.ENERGY_IDEAS.find((i) => i.id === 'less_window'), glass = EI.ENERGY_IDEAS[0];
  assert.deepEqual([EI.ideaApplies(idea, [{ m: own }]), EI.ideaApplies(idea, [{ m: plain }, { m: own }]), EI.ideaApplies(glass, [{ m: own }])], [false, true, true]);
}
// 8. an L-shaped model keeps its L
{
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]]; let t = '';
  for (const z of [0, 12]) for (const q of L) t += `v ${q[0]} ${q[1]} ${z}\n`;
  t += 'f 1 2 3 4\nf 1 4 5 6\nf 7 8 9 10\nf 7 10 11 12\n'; for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; t += `f ${i + 1} ${j + 1} ${j + 7} ${i + 7}\n`; }
  const r = parseReferenceModel({ fileName: 'l.obj', text: t, byteLength: t.length, unit: 'm', upAxis: 'z' }); assert.ok(r.ok);
  assert.ok(Math.abs(P.ringArea(planOutline(r.positions)) - 500) < 1, 'outline 500 m2, not the 700 m2 of the hull');
  const two = new Float32Array([0, 0, 0, 5, 0, 0, 0, 5, 0, 50, 50, 0, 55, 50, 0, 50, 55, 0]); assert.equal(planOutline(two), null, 'two separate parts: the caller keeps the hull and says so');
}
// 9. an own comfort speed is kept without any other filter
assert.equal(normalizeWindFilter({ comfortSpeed: 5 })?.comfortSpeed, 5); assert.equal(normalizeWindFilter({ comfortSpeed: 4 }), null);
console.log('study-and-sheet-fixes.mjs PASS');
