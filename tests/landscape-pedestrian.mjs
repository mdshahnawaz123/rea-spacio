// Pedestrian pavement from the 3D model (web/js/landscape-pedestrian.js): entrances from the modelled doors, routes
// around the buildings to the street, shortcuts, the car park, shade, and the stale check when a building moves.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { DETAIL_DEFAULTS } = await import('../web/js/parametric.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { doorSource } = await import('../web/js/doors.js');
const LS = await import('../web/js/landscape.js');
const PED = await import('../web/js/landscape-pedestrian.js');
const DATA = await import('../web/js/plants-uae.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const details = { ...DETAIL_DEFAULTS, ground_height: 4 };
// Plot 120 × 90, street along the bottom edge (y = 0). Building A sits near the street with a modelled door on its
// north facade (facing away from the street, so people must walk around it). Building B is behind, with no door.
function scenario() {
  const project = newProject('Pedestrian test');
  project.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
  project.site.frontEdges = [0];
  const a = createBuilding([[40, 15], [70, 15], [70, 35], [40, 35]], { name: 'Block A', use: 'residential', floors: 6, ftf: 3.2, details });
  // facades run counter-clockwise from the first corner: 0 south, 1 east, 2 north, 3 west
  a.doorPlan = { source: doorSource(a), facadeCount: 4, doors: [{ id: 'north', floor: 0, facade: 2, distance: 15, width: 1.6, height: 2.4 }, { id: 'east', floor: 0, facade: 1, distance: 10, width: 1.2, height: 2.2 }] };
  a.entryDoorId = 'north';
  const b = createBuilding([[20, 55], [50, 55], [50, 75], [20, 75]], { name: 'Block B', use: 'residential', floors: 6, ftf: 3.2, details });
  return { project, alt: { id: 'a1', name: 'Option', masses: [a, b], landscape: LS.emptyLandscape() } };
}
const inFootprint = (D, p) => P.inRegion(p, P.offset(D.footprintRegion, -0.3));

// 1. entrances come from the model: A's two ground-floor doors (north is the main one), B gets an assumed entrance
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  const e = PED.entrances(D, [60, 1.7]);
  eq(e.map((x) => [x.building, x.label, x.main, x.assumed]), [['Block A', 'Door 1', true, false], ['Block A', 'Door 2', false, false], ['Block B', 'Entrance (assumed)', true, true]], 'entrances');
  const north = e[0];
  near(north.at[0], 55, 0.05, 'north door x (15 m along the north facade from its east end)'); near(north.at[1], 35, 0.05, 'north door on the facade line');
  eq(north.out.map((v) => Math.round(v) + 0), [0, 1], 'north door faces north');
  eq(e[1].out.map((v) => Math.round(v) + 0), [1, 0], 'east door faces east');
  eq(e[2].out.map((v) => Math.round(v) + 0), [0, -1], 'assumed entrance of B faces the street');
}

// 2. the design: sidewalk, a route from every entrance to the street that goes around the buildings, aprons
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  const des = PED.designPavement(project, D, { main: 3, secondary: 1.8, style: 'direct' });
  eq([des.entrances, des.connected, des.blocked.length], [3, 3, 0], 'all three entrances connected');
  const street = des.routes.filter((r) => r.kind === 'street');
  eq(street.map((r) => [r.building, r.door, r.width]), [['Block A', 'Door 1', 3], ['Block A', 'Door 2', 1.8], ['Block B', 'Entrance (assumed)', 3]], 'main entrances get the main width');
  for (const r of des.routes) {
    ok(PED.samples(r.points, 0.5).slice(3).every((p) => !inFootprint(D, p)), `${r.building} ${r.door} (${r.kind}): never through a building`);
    ok(r.points.every((p) => P.inRegion(p, D.plot)), 'stays on the plot');
    ok(r.length >= r.straight - 0.01, 'a route is never shorter than the straight line');
  }
  // the north door is 35 m from the street in a straight line, but the walk goes round the block: clearly longer
  const north = street[0];
  ok(north.length > 45 && north.length < 75, `north door walk ${north.length} m goes round Block A`);
  const end = north.points.at(-1);
  near(end[1], 1.7, 0.01, 'ends on the sidewalk centre line (main/2 + 0.2 inside the plot)');
  // the east door: straight down to the street, about 24 m + the step out
  ok(street[1].length < 32, `east door walk ${street[1].length} m is direct`);
  eq(des.sidewalks.length, 1, 'one street side, one sidewalk');
  near(des.sidewalks[0].length, 118, 0.01, 'sidewalk runs along the 120 m frontage, 1 m short at each end');
  const roles = des.zones.map((z) => z.role);
  eq([roles.filter((r) => r === 'sidewalk').length, roles.filter((r) => r === 'apron').length], [1, 3], 'one sidewalk zone, three door aprons');
  ok(des.zones.every((z) => z.kind === 'paving' && z.ped && P.isSimple(z.ring) && P.ringArea(z.ring) >= 1), 'every zone is a usable paving outline');
  ok(des.issues.some((i) => i.includes('no ground-floor door')), 'the assumed entrance is reported');
  // through the normal landscape figures
  PED.applyPavement(alt.landscape, des);
  const LF = computeDesign(project, alt).landscape;
  ok(LF.byKind.paving > 118 * 3 && LF.byKind.paving < 1400, `paved area ${Math.round(LF.byKind.paving)} m², no double counting where paths overlap`);
  const PF = LF.pedestrian;
  eq([PF.entrances, PF.connected, PF.stale], [3, 3, false], 'figures: all connected, not stale');
  near(PF.worstWalk, Math.max(...street.map((r) => r.length)), 0.001, 'longest walk to the street');
  eq(PF.shadedPct, 0, 'no trees yet: no shade');
  near(PF.length, des.routes.reduce((t, r) => t + r.length, 0) + 118, 0.5, 'total length = routes + sidewalk');
}

// 3. soft style gives curved routes that still avoid the buildings; same seedless result every time
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  const soft = PED.designPavement(project, D, { style: 'soft' }), again = PED.designPavement(project, D, { style: 'soft' });
  const strip = (d) => d.routes.map(({ id, ...r }) => r);
  eq(strip(soft), strip(again), 'deterministic');
  const direct = PED.designPavement(project, D, { style: 'direct' });
  ok(soft.routes[0].points.length > direct.routes[0].points.length, 'soft route has more points (curved corners)');
  ok(soft.routes.every((r) => PED.samples(r.points, 0.5).slice(3).every((p) => !inFootprint(D, p))), 'curved routes still avoid the buildings');
}

// 4. shade trees beside the routes raise the shaded share; they keep off the paving; redesign replaces only pavement
{
  const { project, alt } = scenario();
  let D = computeDesign(project, alt);
  alt.landscape.zones.push(LS.makeZone('lawn', [[90, 50], [110, 50], [110, 80], [90, 80]]));
  alt.landscape.trees.push(...LS.makeTrees([[100, 65]], { canopy: 6, species: 'ghaf' }));
  PED.applyPavement(alt.landscape, PED.designPavement(project, D, {}));
  D = computeDesign(project, alt);
  const trees = PED.shadeTrees(alt.landscape, D, { species: 'sidr', spacing: 8, plants: DATA.PLANTS });
  ok(trees.length >= 8 && trees.every((t) => t.ped && t.species === 'sidr'), `${trees.length} sidr shade trees`);
  const paved = alt.landscape.zones.filter((z) => z.kind === 'paving').map((z) => [{ outer: z.ring, holes: [] }]);
  ok(trees.every((t) => !paved.some((k) => P.inRegion([t.x, t.y], k)) && !inFootprint(D, [t.x, t.y])), 'no tree on the pavement or in a building');
  alt.landscape.trees.push(...trees);
  const LF = computeDesign(project, alt).landscape;
  ok(LF.pedestrian.shadedPct > 15, `shaded ${LF.pedestrian.shadedPct.toFixed(0)}% of the walking length`);
  eq(LF.treesBlocked, 0, 'every shade tree stands on open ground');
  // design again: lawn and the hand-placed ghaf stay, old pavement is replaced
  PED.applyPavement(alt.landscape, PED.designPavement(project, computeDesign(project, alt), { main: 4, secondary: 2 }));
  eq(alt.landscape.zones.filter((z) => z.kind === 'lawn').length, 1, 'lawn kept');
  eq(alt.landscape.zones.filter((z) => z.role === 'sidewalk').length, 1, 'one sidewalk, not two');
  eq(alt.landscape.pedestrian.settings.main, 4, 'new widths stored');
  PED.clearPavement(alt.landscape);
  eq([alt.landscape.zones.length, alt.landscape.trees.length, alt.landscape.pedestrian], [1, 1, undefined], 'clear removes pavement and its shade trees only');
  assert.throws(() => PED.shadeTrees(alt.landscape, D, { species: 'sidr', plants: DATA.PLANTS }), /pavement first/); checks++;
}

// 5. the model changes: a building moved onto a route is reported; your own targets become checks
{
  const { project, alt } = scenario();
  PED.applyPavement(alt.landscape, PED.designPavement(project, computeDesign(project, alt), {}));
  project.landscape = { targets: { max_walk_m: 40, min_path_shade_pct: 30 } };
  const rows = LS.landscapeChecks(computeDesign(project, alt).landscape);
  eq(rows.map((r) => [r[0], r[3]]), [['Longest walk from an entrance to the street', false], ['Shade on pedestrian routes', false]], 'north door walk is over 40 m; no shade yet');
  // a new block dropped on the east door's route
  alt.masses.push(createBuilding([[66, 4], [86, 4], [86, 12], [66, 12]], { name: 'Kiosk', use: 'retail', floors: 1, ftf: 4, details }));
  const PF = computeDesign(project, alt).landscape.pedestrian;
  ok(PF.stale && PF.issues.some((i) => i.includes('design the pavement again')), 'stale pavement reported after the model changed');
}

// 6. clear messages and edge cases
{
  const { project, alt } = scenario();
  const D = computeDesign(project, alt);
  assert.throws(() => PED.designPavement(project, D, { main: 1 }), /1\.2–12/); checks++;
  assert.throws(() => PED.designPavement(project, D, { main: 2, secondary: 3 }), /secondary/); checks++;
  const none = { ...alt, masses: [] };
  assert.throws(() => PED.designPavement(project, computeDesign(project, none), {}), /at least one building/); checks++;
  project.site.frontEdges = [];
  ok(PED.designPavement(project, D, {}).issues.some((i) => i.includes('No street side')), 'no street side set: first edge used and said so');
  // an entrance jammed against the boundary cannot be reached
  const tight = scenario();
  tight.alt.masses = [createBuilding([[30, 60], [60, 60], [60, 89.5], [30, 89.5]], { name: 'Edge block', use: 'residential', floors: 3, ftf: 3.2, details })];
  tight.alt.masses[0].doorPlan = { source: doorSource(tight.alt.masses[0]), facadeCount: 4, doors: [{ id: 'n', floor: 0, facade: 2, distance: 10, width: 1.2, height: 2.2 }] };
  const des = PED.designPavement(tight.project, computeDesign(tight.project, tight.alt), {});
  eq([des.connected, des.blocked.length], [0, 1], 'door 0.5 m from the boundary: reported as blocked, not routed through the wall');
}
console.log(`landscape-pedestrian: ${checks} checks passed`);
