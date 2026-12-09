// Accessible route screen (web/js/accessibility.js): accessible bay -> entrance, and lifts to the homes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { runChecks } = await import('../web/js/checks.js');
const { accessibleRoutes } = await import('../web/js/accessibility.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const sq = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const project = newProject('Access');
project.site.plot = sq(140, 90);
Object.assign(project.parking, { bay_w: 2.5, accessible_bays: 2, ev_bays: 0, accessible_width: 3.6, accessible_aisle: 1.2,
  surface_enabled: true, layout_style: 'grid', layout_angle: 0 });
const bld = { ...createBuilding(sq(30, 20, 100, 35), { name: 'Block', use: 'residential', floors: 6, ftf: 3.2 }) };
const D = computeDesign(project, { id: 'a', name: 'A', masses: [bld] });
const A = accessibleRoutes(project, D);

ok(D.parking.surface.allocation.accessible === 2, 'two accessible bays allocated');
ok(A.routes.length === D.parking.surface.accessAisles.length && A.routes.length >= 1, `${A.routes.length} routes, one per accessible side aisle`);
for (const r of A.routes) {
  ok(r.building === 'Block' && r.entrance === 'building edge', 'no doors drawn: route ends at the building edge, and says so');
  const e = P.ringDist(r.end, bld.shapes[0].outer);
  ok(e < 0.01, 'the route ends on the building outline');
  ok(Math.abs(r.length - Math.hypot(r.end[0] - r.start[0], r.end[1] - r.start[1])) < 0.11, `length ${r.length} m is the straight distance`);
  ok(r.passed === (r.issues.length === 0), 'passed means no issues');
}
ok(A.width === 1.2, 'route width is the accessible side aisle width');
// a lift: a 6-storey block of homes has at least one
ok(A.lifts.length === 1 && A.lifts[0].lifts >= 1 && A.lifts[0].ok, `lifts: ${A.lifts[0]?.lifts}`);
const rows = runChecks(project, D).filter((r) => r.group === 'Accessibility');
ok(rows.length === 2, `${rows.length} accessibility rows`);
const rr = rows.find((r) => r.rule.startsWith('Accessible bays'));
ok(rr.status === (A.routes.every((x) => x.passed) ? 'ok' : 'fail') && rr.note.includes('building edge'), `route row: ${rr.value}`);

// detection, by hand: an aisle at x 0-1.2, parked bays at x 5-20, a driving aisle at x 22-28, the building from x 40
{
  const R = (x0, y0, x1, y1) => P.rect(x0, y0, x1, y1)[0];
  const aisle = R(0, 0, 1.2, 5.5);
  const fake = (bays, aisles) => ({
    masses: [{ m: { name: 'Homes', use: 'residential', base: 0, shapes: [R(40, -10, 60, 15)] }, floorData: [] }],
    parking: { surfaceLots: [{ name: 'Lot', enabled: true, layout: { accessAisles: [aisle] } }], surface: { bays, aisles } },
  });
  const blocked = accessibleRoutes(project, fake([R(5, 0, 20, 5.5)], [R(22, -20, 28, 30)]));
  const r = blocked.routes[0];
  ok(r.issues.includes('crosses parked bays') && r.issues.some((i) => i.startsWith('crosses a driving aisle')) && !r.passed, `blocked: ${r.issues.join('; ')}`);
  ok(Math.abs(r.length - (40 - 0.6)) < 0.11, `straight distance ${r.length} m to the facade at x 40`);
  const clear = accessibleRoutes(project, fake([R(5, 10, 20, 15.5)], [])).routes[0];
  ok(clear.passed && clear.issues.length === 0, 'bays off the line, no driving aisle: clear');
}
// no accessible bays: no route row
{
  const p3 = JSON.parse(JSON.stringify(project));
  p3.parking.accessible_bays = 0;
  const D3 = computeDesign(p3, { id: 'c', name: 'C', masses: [bld] });
  ok(accessibleRoutes(p3, D3).routes.length === 0 && !runChecks(p3, D3).some((r) => r.rule.startsWith('Accessible bays')), 'no accessible bays: no route check');
}
console.log(`accessibility: ${checks} checks passed`);
