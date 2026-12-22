// Unit tests for:
// 1. Per-edge plot setback overrides (including 0 m zero-lot-line / party wall)
// 2. Uniform building footprint offset, stepped upper floor, and live plot/neighbour clearances
// 3. Building path perpendicular offset (m)
// 4. Villa & Townhouse line generator (detached, twin, attached townhouse clusters)
// 5. Masterplan villa plot subdivision (double-loaded rows, internal roads, sub-plots, plot hole avoidance)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject, uid } = await import('../web/js/model.js');
const { buildable } = await import('../web/js/sitecalc.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { pathFootprint } = await import('../web/js/building-path.js');
const { offsetBuildingFootprint, createSteppedUpperMass, buildingClearances } = await import('../web/js/building-offset.js');
const { generateVillasAlongPath, subdivideVillaMasterplan, applyVillaSubdivisionToMasses } = await import('../web/js/villa-planner.js');
const { addPlotCorner, deletePlotCorner, reverseEdgeSetbacks, roadFrameAngle } = await import('../web/js/plot-edit.js');
const P = await import('../web/js/poly.js');

// 1. Per-edge setback overrides (including 0 m zero-lot-line)
{
  const p = newProject('Per-Edge Setbacks');
  p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  p.brief.setback_front = 6; p.brief.setback_side = 4; p.brief.setback_rear = 6;
  const B0 = buildable(p.site, p.brief).region;
  assert.ok(Math.abs(P.regionArea(B0) - 92 * 68) < 0.5, `default buildable should be 6256 m², got ${P.regionArea(B0)}`);

  // Override East edge (index 1) to 0 m party wall
  p.site.edgeSetbacks = { 1: 0 };
  const B1 = buildable(p.site, p.brief).region;
  assert.ok(Math.abs(P.regionArea(B1) - 96 * 68) < 0.5, `with 0 m East setback should be 6528 m², got ${P.regionArea(B1)}`);

  // Override Front edge (index 0) to 10 m
  p.site.edgeSetbacks = { 0: 10, 1: 0 };
  const B2 = buildable(p.site, p.brief).region;
  assert.ok(Math.abs(P.regionArea(B2) - 96 * 64) < 0.5, `with 10 m Front + 0 m East should be 6144 m², got ${P.regionArea(B2)}`);
}

// 2. Uniform building footprint offset, stepped upper floor, and live clearances
{
  const p = newProject('Building Offset');
  p.site.plot = [[0, 0], [40, 0], [40, 30], [0, 30]];
  p.brief.setback_front = 5; p.brief.setback_side = 3; p.brief.setback_rear = 4;
  const villa = { id: uid(), name: 'Villa 1', use: 'residential', floors: 1, ftf: 3.5, base: 0, autoBase: false, shapes: P.rect(10, 6, 30, 20) }; // 20 x 14 = 280 m²

  const shrunk = offsetBuildingFootprint(villa, -1.5);
  assert.equal(shrunk.ok, true);
  assert.ok(Math.abs(shrunk.areaAfter - 17 * 11) < 0.2, `expected 187 m², got ${shrunk.areaAfter}`);

  const grown = offsetBuildingFootprint(villa, 2);
  assert.equal(grown.ok, true);
  assert.ok(Math.abs(grown.areaAfter - 24 * 18) < 0.2, `expected 432 m², got ${grown.areaAfter}`);

  const tooMuch = offsetBuildingFootprint(villa, -8);
  assert.equal(tooMuch.ok, false, 'collapsing inward offset must fail gracefully');

  const upperRes = createSteppedUpperMass(villa, { insetM: 1.5, floors: 1, ftf: 3.5 });
  assert.equal(upperRes.ok, true);
  assert.equal(upperRes.mass.base, 3.5);
  assert.equal(upperRes.mass.autoBase, true);
  assert.equal(upperRes.mass.buildingId, villa.buildingId);
  assert.ok(Math.abs(P.regionArea(upperRes.mass.shapes) - 187) < 0.2);

  // Live clearances: Front y=6 (>=5 ok), Side x=10 (>=3 ok), Rear 30-20=10 (>=4 ok)
  const cl = buildingClearances(villa, p.site, p.brief, [villa, upperRes.mass], 6);
  assert.ok(Math.abs(cl.front.distance - 6) < 0.05 && cl.front.ok);
  assert.ok(Math.abs(cl.side.distance - 10) < 0.05 && cl.side.ok);
  assert.ok(Math.abs(cl.rear.distance - 10) < 0.05 && cl.rear.ok);
  assert.equal(cl.nearestBuilding, null, 'same-building stacked upper floor must not count as neighbour');
}

// 3. Building path perpendicular offset (trace road edge, offset +5 m back)
{
  const reg = pathFootprint({ points: [[0, 0], [40, 0]], width: 10, alignment: 'left', offset: 5 });
  const bb = P.bbox(P.regionPts(reg));
  assert.ok(Math.abs(bb.y0 - 5) < 0.05, `expected y0=5 m (offset from road line), got ${bb.y0}`);
  assert.ok(Math.abs(bb.y1 - 15) < 0.05, `expected y1=15 m, got ${bb.y1}`);
  assert.ok(Math.abs(P.regionArea(reg) - 400) < 0.5);
}

// 4. Villa & Townhouse line generator (detached, twin, attached townhouses + upper step-back)
{
  const line = [[0, 0], [100, 0]];
  const det = generateVillasAlongPath(line, { mode: 'detached', unitWidth: 12, unitDepth: 14, sideGap: 4, frontOffset: 5, rearGarden: 5, floors: 2, ftf: 3.5 });
  assert.equal(det.summary.villaCount, 6, `expected 6 detached villas on 100 m line, got ${det.summary.villaCount}`);
  const bb0 = P.bbox(P.regionPts(det.masses[0].shapes));
  assert.ok(Math.abs(bb0.y0 - 5) < 0.05, `detached villa front offset must be 5 m, got ${bb0.y0}`);
  const gap01 = P.regionDistance(det.masses[0].shapes, det.masses[1].shapes);
  assert.ok(Math.abs(gap01 - 4) < 0.05, `gap between detached villas must be 4 m, got ${gap01}`);

  const twin = generateVillasAlongPath(line, { mode: 'twin', unitWidth: 10, unitDepth: 13, sideGap: 4, frontOffset: 4, floors: 2 });
  assert.ok(twin.summary.villaCount >= 6, `expected >= 6 twin villas, got ${twin.summary.villaCount}`);
  assert.equal(twin.masses[0].buildingId, twin.masses[1].buildingId, 'twin pair must share buildingId for party wall');
  assert.ok(P.regionDistance(twin.masses[0].shapes, twin.masses[1].shapes) < 0.05, 'twin pair must touch at 0 m party wall');
  assert.ok(Math.abs(P.regionDistance(twin.masses[1].shapes, twin.masses[2].shapes) - 4) < 0.05, 'gap between twin pairs must be 4 m');

  const th = generateVillasAlongPath(line, { mode: 'townhouse', unitWidth: 7.5, unitDepth: 13, sideGap: 4, frontOffset: 4, clusterSize: 4, floors: 2, upperStepback: 1.5 });
  assert.ok(th.summary.villaCount >= 8, `expected >= 8 townhouses, got ${th.summary.villaCount}`);
  assert.equal(th.masses.length, th.summary.villaCount * 2, 'stepped G+1 townhouses must produce ground + upper mass per unit');
}

// 5. Masterplan villa plot subdivision (including plot-hole avoidance!)
{
  const p = newProject('Villa Community Masterplan');
  p.site.plot = [[0, 0], [140, 0], [140, 110], [0, 110]];
  p.site.plotHoles = [[[60, 45], [80, 45], [80, 65], [60, 65]]]; // 20 x 20 m park/substation pocket hole
  p.brief.setback_front = 5; p.brief.setback_side = 4; p.brief.setback_rear = 5;

  const mp = subdivideVillaMasterplan(p.site, p.brief, { mode: 'detached', unitWidth: 12, unitDepth: 14, sideGap: 4, frontOffset: 5, rearGarden: 5, roadWidth: 10, floors: 2 });
  assert.ok(mp.summary.villaCount >= 14, `expected >= 14 villas on 140x110 plot, got ${mp.summary.villaCount}`);
  assert.ok(mp.roads.length >= 1, 'expected internal access road strip');
  assert.equal(mp.subPlots.length, mp.summary.villaCount);

  // Zero setback encroachment & zero hole overlap!
  const D = computeDesign(p, { masses: mp.masses });
  const sbCheck = D.checks.find((c) => c.rule === 'Setbacks');
  assert.equal(sbCheck?.status, 'ok', `all subdivided villas must stay inside buildable setbacks, got ${sbCheck?.value}`);
  const holeReg = [{ outer: p.site.plotHoles[0], holes: [] }];
  const holeOverlap = P.regionArea(P.intersect(D.footprintRegion, holeReg));
  assert.ok(holeOverlap < 0.05, `subdivided villas must not overlap plot hole, got ${holeOverlap} m²`);
}

// Helpers for geometric assertions on turned & trapezoid masterplans
function segToRingDist(a, b, ring) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    if (P.segIntersect(p, q, a, b)) return 0;
    best = Math.min(best, P.segDist(p, a, b), P.segDist(q, a, b), P.segDist(a, p, q), P.segDist(b, p, q));
  }
  return best;
}

function assertMasterplanInvariants(label, plot, frontEdges, mode) {
  const p = newProject(label);
  p.site.plot = plot;
  p.site.frontEdges = frontEdges;
  p.brief.setback_front = 5; p.brief.setback_side = 4; p.brief.setback_rear = 5;

  const mp = subdivideVillaMasterplan(p.site, p.brief, { mode, roadWidth: 10 });
  assert.ok(mp.summary.villaCount >= 10, `${label} (${mode}): expected >= 10 homes, got ${mp.summary.villaCount}`);
  assert.ok(mp.roads.length >= 1, `${label} (${mode}): expected connected internal road network`);

  const roadAng = roadFrameAngle(p.site.plot, p.site.frontEdges);
  const fIdx = frontEdges[0];
  const fA = plot[fIdx], fB = plot[(fIdx + 1) % plot.length];

  // (a) Every villa edge is square (0° or 90°) to the road edge
  for (const m of mp.masses) {
    assert.equal(m.villaPlan, true, `${label}: mass must carry villaPlan: true`);
    const r = m.shapes[0].outer;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
      let diff = ((Math.atan2(b[1] - a[1], b[0] - a[0]) - roadAng) * 180) / Math.PI;
      diff = ((diff % 90) + 90) % 90;
      const err = Math.min(diff, 90 - diff);
      assert.ok(err < 1.0, `${label} (${mode}): villa edge not square to road edge (err ${err.toFixed(2)}°)`);
    }
  }

  // (b) Every internal road polygon is connected to the public road edge (via BFS adjacency)
  const touchesPublic = mp.roads.map((r) => segToRingDist(fA, fB, r) < 0.6);
  const visited = new Set();
  const queue = [];
  touchesPublic.forEach((yes, i) => { if (yes) { visited.add(i); queue.push(i); } });
  while (queue.length) {
    const cur = queue.shift();
    for (let j = 0; j < mp.roads.length; j++) {
      if (visited.has(j)) continue;
      const d = P.regionDistance([{ outer: mp.roads[cur], holes: [] }], [{ outer: mp.roads[j], holes: [] }]);
      if (d < 0.2) { visited.add(j); queue.push(j); }
    }
  }
  assert.equal(visited.size, mp.roads.length, `${label} (${mode}): every internal road must connect to the public road edge (${visited.size}/${mp.roads.length})`);

  // (c) Every sub-plot touches the public road edge or a connected internal road, and overlaps no road
  const roadRegs = mp.roads.map((r) => ({ outer: r, holes: [] }));
  for (const sp of mp.subPlots) {
    const spReg = [{ outer: sp.ring, holes: [] }];
    const dPublic = segToRingDist(fA, fB, sp.ring);
    const dRoad = roadRegs.length ? P.regionDistance(spReg, roadRegs) : Infinity;
    assert.ok(Math.min(dPublic, dRoad) < 0.35, `${label} (${mode}): ${sp.name} must front public or internal road (dPublic=${dPublic.toFixed(2)}, dRoad=${dRoad.toFixed(2)})`);
    const ovRoad = P.regionArea(P.intersect(spReg, roadRegs));
    assert.ok(ovRoad < 0.1, `${label} (${mode}): ${sp.name} must not overlap roads (${ovRoad.toFixed(2)} m²)`);
  }

  // (d) For townhouses, every buildingId cluster has >= 2 homes (no lone 1-home townhouse stubs)
  if (mode === 'townhouse') {
    const byCluster = new Map();
    for (const m of mp.masses) byCluster.set(m.buildingId, (byCluster.get(m.buildingId) || 0) + 1);
    for (const [cid, cnt] of byCluster) {
      assert.ok(cnt >= 2, `${label} (townhouse): cluster ${cid} has only ${cnt} home; minimum is 2`);
    }
  }

  // (e) Re-running subdivision does NOT duplicate villas
  const firstRun = applyVillaSubdivisionToMasses([], mp.masses);
  const secondRun = applyVillaSubdivisionToMasses(firstRun.masses, mp.masses);
  assert.equal(secondRun.masses.length, mp.masses.length, `${label}: second subdivision run must not duplicate villas`);
  assert.equal(secondRun.replacedCount, mp.masses.length);

  return mp;
}

// 6. Turned 30° rectangle (140 x 110 m) — detached & townhouse
const rad30 = (30 * Math.PI) / 180;
const rot30 = ([x, y]) => [Math.round((x * Math.cos(rad30) - y * Math.sin(rad30)) * 100) / 100, Math.round((x * Math.sin(rad30) + y * Math.cos(rad30)) * 100) / 100];
const turnedPlot = [[0, 0], [140, 0], [140, 110], [0, 110]].map(rot30);
const mpTurnDet = assertMasterplanInvariants('Turned 30° 140x110', turnedPlot, [0], 'detached');
assert.ok(mpTurnDet.summary.villaCount >= 24, `Turned 30° plot should fit >= 24 detached villas with spine road, got ${mpTurnDet.summary.villaCount}`);
const mpTurnTh = assertMasterplanInvariants('Turned 30° 140x110', turnedPlot, [0], 'townhouse');

// 7. Trapezoid [[0,0],[200,0],[160,150],[30,140]] — detached & townhouse
const trapPlot = [[0, 0], [200, 0], [160, 150], [30, 140]];
const mpTrapDet = assertMasterplanInvariants('Trapezoid 200x150', trapPlot, [0], 'detached');
const mpTrapTh = assertMasterplanInvariants('Trapezoid 200x150', trapPlot, [0], 'townhouse');

// 8. Per-edge setbacks remap accurately on corner add, corner delete, and CW->CCW reversal
{
  const rect = [[0, 0], [100, 0], [100, 80], [0, 80]];
  const sb0 = { 1: 0, 2: 8 }; // East=0m party wall, North=8m rear
  // Split edge 1 (East) -> both halves (1 and 2) keep 0 m, North shifts from 2 -> 3
  const split = addPlotCorner(rect, 1, [0], null, sb0);
  assert.equal(split.edgeSetbacks[1], 0, 'first half of split edge keeps 0 m');
  assert.equal(split.edgeSetbacks[2], 0, 'second half of split edge keeps 0 m');
  assert.equal(split.edgeSetbacks[3], 8, 'North edge setback shifts from 2 -> 3');

  // Delete corner 2 (the added midpoint on East) -> merged edge 1 keeps 0 m, North shifts back 3 -> 2
  const del = deletePlotCorner(split.ring, 2, split.frontEdges, split.edgeSetbacks);
  assert.equal(del.edgeSetbacks[1], 0, 'merged East edge keeps 0 m');
  assert.equal(del.edgeSetbacks[2], 8, 'North edge shifts back to 2');

  // CW -> CCW reversal: on 4-edge ring, CW edge 1 maps to CCW edge (4 - 2 - 1 + 4) % 4 = 1; edge 0 maps to 2
  const rev = reverseEdgeSetbacks({ 0: 10, 1: 0 }, 4);
  assert.equal(rev[2], 10);
  assert.equal(rev[1], 0);
}

// Every internal road joins the public road: round a hole in the frontage, and on a U-shaped plot
{
  const joined = (r, y0) => r.roads.every((ring) => ring.some((p) => p[1] < y0 + 1.5));
  const brief = { ...newProject('x').brief, setback_front: 5, setback_side: 3, setback_rear: 3 };
  const hole = subdivideVillaMasterplan({ plot: [[0, 0], [120, 0], [120, 140], [0, 140]], plotHoles: [[[45, 5], [45, 30], [75, 30], [75, 5]]], frontEdges: [0] }, brief, { mode: 'detached' });
  assert.ok(hole.masses.length > 5 && hole.roads.length && joined(hole, 0), 'road goes round the hole');
  const u = subdivideVillaMasterplan({ plot: [[0, 0], [60, 0], [60, 90], [100, 90], [100, 10], [160, 10], [160, 140], [0, 140]], frontEdges: [0] }, brief, { mode: 'detached' });
  assert.ok(u.masses.length > 0 && joined(u, 0), 'no road is cut off from the public road');
}

console.log('villa-and-offset tests: PASS', {
  turnedDetached: mpTurnDet.summary.villaCount,
  turnedTownhouse: mpTurnTh.summary.villaCount,
  trapezoidDetached: mpTrapDet.summary.villaCount,
  trapezoidTownhouse: mpTrapTh.summary.villaCount,
});
