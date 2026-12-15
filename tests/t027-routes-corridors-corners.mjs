// T-027: Walked accessible routes, corridor-walk dead ends, and point-tower corner homes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { layoutMass, deadEndLength } = await import('../web/js/layout.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { runChecks } = await import('../web/js/checks.js');
const { accessibleRoutes } = await import('../web/js/accessibility.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const R = (x0, y0, x1, y1) => P.rect(x0, y0, x1, y1)[0];

// ------------------------------------------------------------------ 1. Accessible route around an obstacle + no-route flag + footpaths + optional distance limit
{
  const project = newProject('T027 Access');
  project.parking.accessible_aisle = 1.2;

  // 1a. Obstacle (parked bay block) directly between accessible bay and target building entrance -> detours around it
  const aisle = R(0, 0, 1.2, 5.5);
  const D_detour = {
    plot: [R(-5, -20, 65, 30)],
    masses: [{ m: { name: 'Tower', use: 'residential', base: 0, shapes: [R(35, -5, 55, 15)] }, floorData: [] }],
    parking: {
      surfaceLots: [{ name: 'Lot A', enabled: true, layout: { accessAisles: [aisle] } }],
      surface: { bays: [R(8, -10, 22, 16)], aisles: [] },
    },
  };
  const A_detour = accessibleRoutes(project, D_detour);
  const rDetour = A_detour.routes[0];
  ok(!rDetour.noRoute && rDetour.passed, `detour route passes without crossing bays: ${rDetour.issues.join('; ')}`);
  ok(rDetour.length > rDetour.straightLength + 3, `detour walked length (${rDetour.length} m) is strictly longer than straight line (${rDetour.straightLength} m)`);
  ok(rDetour.aisleCrossings === 0, 'detour avoids driving aisles');
  ok(A_detour.distanceLimit === null && A_detour.method.includes('No distance limit is asserted'), 'no distance limit asserted when not configured in rule set');

  // 1b. Footpath from landscape-pedestrian.js avoids driving aisle when available
  const D_footpath = {
    plot: [R(-5, -20, 65, 30)],
    masses: [{ m: { name: 'Tower', use: 'residential', base: 0, shapes: [R(35, -5, 55, 15)] }, floorData: [] }],
    parking: {
      surfaceLots: [{ name: 'Lot A', enabled: true, layout: { accessAisles: [aisle] } }],
      surface: { bays: [], aisles: [R(12, -10, 20, 16)] },
    },
    landscape: {
      pedestrian: {
        routes: [{ points: [[0.6, 5.8], [0.6, 18.5], [34.2, 18.5], [34.2, 5]] }],
        sidewalks: [],
      },
    },
  };
  const A_fp = accessibleRoutes(project, D_footpath);
  const rFp = A_fp.routes[0];
  ok(!rFp.noRoute && rFp.passed && rFp.aisleCrossings === 0, `footpath route avoids driving aisle cleanly: ${rFp.issues.join('; ')}`);
  ok(rFp.length > rFp.straightLength + 2, `footpath route (${rFp.length} m) is longer than straight line (${rFp.straightLength} m)`);

  // 1c. Completely walled off (parked bays span full plot height from y=-20 to y=30) -> no route flag!
  const D_blocked = {
    plot: [R(-5, -20, 65, 30)],
    masses: [{ m: { name: 'Tower', use: 'residential', base: 0, shapes: [R(35, -5, 55, 15)] }, floorData: [] }],
    parking: {
      surfaceLots: [{ name: 'Lot A', enabled: true, layout: { accessAisles: [aisle] } }],
      surface: { bays: [R(10, -22, 20, 32)], aisles: [] },
    },
  };
  const A_blocked = accessibleRoutes(project, D_blocked);
  const rBlocked = A_blocked.routes[0];
  ok(rBlocked.noRoute === true && rBlocked.length === null && rBlocked.passed === false, 'walled-off accessible bay sets noRoute=true and passed=false');
  ok(rBlocked.issues.some((i) => i.includes('no accessible route exists')), `no-route flag text: ${rBlocked.issues.join('; ')}`);

  // 1d. Rule set distance limit respected ONLY when explicitly configured
  const pLim = JSON.parse(JSON.stringify(project));
  pLim.rules.max_accessible_route = 20;
  const A_lim = accessibleRoutes(pLim, D_detour);
  ok(A_lim.distanceLimit?.max === 20 && !A_lim.routes[0].passed && A_lim.routes[0].issues.some((i) => i.includes('exceeds 20 m limit')),
    'configured rule-set distance limit flags long route with source citation');
}

// ------------------------------------------------------------------ 2. Dead-end corridor bending 90° around an L-corner measured along path
{
  // L-shaped corridor: horizontal leg x = 0..20, y = 0; vertical dead-end arm x = 20, y = 1..20 (1 m grid)
  const pts = [];
  for (let x = 0; x <= 20; x++) pts.push([x, 0]);
  for (let y = 1; y <= 20; y++) pts.push([20, y]);

  // Two stairs along horizontal leg at (0, 0) and (10, 0).
  // Tip of L-arm is (20, 20):
  //   - straight line to nearest stair (10, 0) is hypot(10, 20) = 22.36 m (minus CORE_HALF 3.2 = 19.16 m)
  //   - walked path along 8-neighbour corridor graph (20,20) -> (20,1) -> (19,0) -> (10,0) is 19 + √2 + 9 = 29.41 m (minus CORE_HALF 3.2 = 26.21 m)!
  const walkedDead = deadEndLength(pts, [[0, 0], [10, 0]]);
  const straightApprox = Math.hypot(20 - 10, 20 - 0) - 3.2;
  ok(Math.abs(walkedDead - (19 + Math.SQRT2 + 9 - 3.2)) < 0.2, `L-corner dead end walked = ${walkedDead.toFixed(2)} m (expected 26.21 m)`);
  ok(walkedDead > straightApprox + 6, `walked L-corner dead end (${walkedDead.toFixed(1)} m) is strictly longer than straight line (${straightApprox.toFixed(1)} m)`);

  // T-junction dead-end stub: main corridor x = 0..40, y = 0 with stairs at (0,0) and (40,0);
  // bent stub branches off at (20,0) -> (20,10) -> (30,10) (8-neighbour walked stub = 19.41 m from junction).
  const tPts = [];
  for (let x = 0; x <= 40; x++) tPts.push([x, 0]);
  for (let y = 1; y <= 10; y++) tPts.push([20, y]);
  for (let x = 21; x <= 30; x++) tPts.push([x, 10]);
  const tDead = deadEndLength(tPts, [[0, 0], [40, 0]]);
  ok(Math.abs(tDead - (20 - 2 * (2 - Math.SQRT2))) < 0.2, `bent T-junction stub walked = ${tDead.toFixed(2)} m (expected 18.83 m)`);

  // Check on an actual building compared against rules.max_dead_end
  const p = newProject('T027 DeadEnd');
  p.site.plot = [[0, 0], [200, 0], [200, 200], [0, 200]];
  const lBlock = createBuilding([[20, 20], [100, 20], [100, 40], [40, 40], [40, 80], [20, 80]], { name: 'L-Block', use: 'residential', floors: 8, ftf: 3.2 });
  const D = computeDesign(p, { id: 'l1', name: 'L1', masses: [lBlock] });
  const L = D.masses[0].floorData[1].layout;
  ok(L.deadEndMethod === 'along the corridor walk', `deadEndMethod reports corridor walk (${L.deadEndMethod})`);
  const deadRow = runChecks(p, D).find((c) => c.rule === 'Dead-end corridor');
  ok(deadRow && deadRow.note.includes('walked along the corridor graph'), `checks.js dead-end note updated: ${deadRow?.note}`);
}

// ------------------------------------------------------------------ 3. Point-tower corner homes: every home gets a corridor door, or is clearly flagged
{
  const p = newProject('T027 Towers');
  p.site.plot = [[0, 0], [200, 0], [200, 200], [0, 200]];
  for (const [w, d, fl] of [[24, 24, 16], [28, 28, 20], [30, 30, 20], [34, 34, 25], [36, 28, 20], [40, 32, 25]]) {
    const tower = createBuilding([[20, 20], [20 + w, 20], [20 + w, 20 + d], [20, 20 + d]], { name: `Tower ${w}x${d}`, use: 'residential', floors: fl, ftf: 3.2 });
    const L = layoutMass(tower, p, 1);
    ok(L.units.length >= 4, `Tower ${w}x${d} generates ${L.units.length} homes`);
    ok(L.homesOffCorridor === 0, `Tower ${w}x${d}: every home has a corridor door (homesOffCorridor=${L.homesOffCorridor})`);
    ok(L.homesWithoutCorridorDoor.length === 0 && L.units.every((u) => u.corridorDoor === true && u.noCorridorDoor === false),
      `Tower ${w}x${d}: all units tagged corridorDoor=true`);
    ok(L.travelMethod === 'along the corridor', `Tower ${w}x${d}: all homes walked along corridor (${L.travelMethod})`);
  }

  // Flagging check: when a manual corePlan leaves a short dead-end corridor that cannot reach a far corner home,
  // layoutMass explicitly flags that home (noCorridorDoor=true, doorIssue set, listed in homesWithoutCorridorDoor)
  // AND runChecks fails "Every home has its door on the corridor" naming the flagged home.
  const isolated = createBuilding([[20, 20], [56, 20], [56, 56], [20, 56]], {
    name: 'ManualTower',
    use: 'residential',
    floors: 8,
    ftf: 3.2,
  });
  isolated.corePlan = {
    cores: [{ id: 'c1', from: 0, to: 7, x: 38, y: 38, width: 6, depth: 6, angle: 0, stairs: 2, lifts: 2 }],
    routes: [{ id: 'r1', from: 0, to: 7, width: 2.0, points: [[38, 35], [38, 28]] }],
  };
  const Diso = computeDesign(p, { id: 'iso', name: 'Iso', masses: [isolated] });
  const Liso = Diso.masses[0].floorData[1].layout;
  ok(Liso.homesOffCorridor > 0 && Liso.homesWithoutCorridorDoor.length === Liso.homesOffCorridor,
    `unreachable homes on constrained manual plan are flagged (${Liso.homesOffCorridor} flagged)`);
  ok(Liso.units.some((u) => u.noCorridorDoor === true && typeof u.doorIssue === 'string' && u.doorIssue.includes('No door onto corridor')),
    'flagged unit carries explicit noCorridorDoor=true and doorIssue');
  const doorCheck = runChecks(p, Diso).find((c) => c.rule === 'Every home has its door on the corridor');
  ok(doorCheck && doorCheck.status === 'fail' && doorCheck.note.includes('ManualTower #'),
    `checks.js flags unreachable homes by ID: ${doorCheck?.note}`);
}

console.log(`t027-routes-corridors-corners: ${checks} checks passed`);
