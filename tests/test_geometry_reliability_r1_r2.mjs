// Independent regression tests for the 28 Oct 2026 release-geometry recheck:
//   R1 — the apartment viewer, main figures, schedules, drawings and IFC use ONE measured floor model;
//   R2 — saved surface parking is revalidated as a network (stalls + aisles + entry), not stall by stall.
//
// Tolerances (and why):
//   AREA_TOL 0.05 m² per home — the polygon engine works on a 1 mm integer grid; each boolean/offset rounds
//     vertices by ≤ 0.5 mm, i.e. ≤ perimeter × 0.0005 m ≈ 0.03 m² for a 60 m home perimeter.
//   SVG_TOL 0.2 % — the viewer writes coordinates rounded to 0.01 px at ~25 px/m (≤ 0.4 mm).
//   DXF_TOL 0.05 m² — DXF coordinates are written with 4 decimals after the sheet offset.
// None of the earlier assertions in other suites were relaxed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject, upgrade } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { FloorPlanGenerator: F } = await import('../web/js/floor-plans.js');
const { buildingSchedule } = await import('../web/js/schedule.js');
const { buildSheets, sheetsDXF } = await import('../web/js/drawings.js');
const { toIFC } = await import('../web/js/exports.js');
const { runChecks } = await import('../web/js/checks.js');

const AREA_TOL = 0.05, SVG_TOL = 0.002, DXF_TOL = 0.05;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const ringArea = (r) => Math.abs(r.reduce((t, p, i) => t + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2);
const rot = (deg, c = [0, 0]) => { const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a); return ([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs]; };

// ============================================================ R1: one floor model
console.log('R1. schematic floor model reconciliation');
const block = (outer, extra = {}) => ({ id: 'blk', name: 'Residential Block A', use: 'residential', layoutEngine: 'schematic', typology: 'mixed', floors: 4, ftf: 3.2, base: 0, shapes: [{ outer, holes: [] }], ...extra });
const rect30x27 = [[10, 20], [40, 20], [40, 47], [10, 47]];
const project = newProject('R1');
const mass = block(rect30x27);
const D = computeDesign(project, { masses: [mass] });
const typ = D.masses[0].floorData[1].layout, gnd = D.masses[0].floorData[0].layout;
assert.equal(typ.engine, 'schematic', 'the schematic floor model drives the figures');
assert.equal(typ.units.length, 4);
assert.equal(gnd.units.length, 3, 'ground floor trades one home for the lobby');
assert.ok(P.regionArea(gnd.lobby) > 50, 'ground-floor lobby is an explicit region');

function checkFloor(L, plate, label) {
  // units do not overlap each other, cores or corridors and stay in the plate
  for (const u of L.units) {
    assert.ok(P.regionArea(P.difference(u.shape, plate)) < AREA_TOL, `${label}: home inside the plate`);
    assert.ok(P.regionArea(P.intersect(u.shape, L.cores)) < AREA_TOL, `${label}: home clear of cores`);
    assert.ok(P.regionArea(P.intersect(u.shape, L.corridor)) < AREA_TOL, `${label}: home clear of the corridor`);
  }
  for (let i = 0; i < L.units.length; i++) for (let j = i + 1; j < L.units.length; j++)
    assert.ok(P.regionArea(P.intersect(L.units[i].shape, L.units[j].shape)) < AREA_TOL, `${label}: homes must not overlap`);
  // the floor plate is fully explained
  const parts = L.units.reduce((t, u) => t + P.regionArea(u.shape), 0) + P.regionArea(L.cores) + P.regionArea(L.corridor) + P.regionArea(L.lobby || []);
  near(parts, P.regionArea(plate), 0.2, `${label}: plate = homes + cores + corridor (+ lobby)`);
  for (const u of L.units) {
    const a = u.areas;
    // declared gross is the polygon
    near(u.area, P.regionArea(u.shape), AREA_TOL, `${label}: declared gross = polygon`);
    near(a.gross, P.regionArea(u.shape), AREA_TOL, `${label}: areas.gross = polygon`);
    // reconciliation: gross = walls + balcony + partitions + rooms + unallocated
    near(a.gross, a.walls + a.balcony + a.partitions + a.rooms + a.unallocated, AREA_TOL, `${label}: area categories reconcile`);
    near(a.internal, a.gross - a.walls - a.balcony, AREA_TOL, `${label}: internal = gross − walls − balcony`);
    near(a.net, a.rooms + a.unallocated, AREA_TOL, `${label}: net = rooms + unallocated`);
    near(a.rooms, u.rooms.reduce((t, r) => t + P.regionArea(r.shape), 0), AREA_TOL, `${label}: room areas are their polygons`);
    // documented measurement rule, recomputed independently from the unit polygon:
    // walls = 300 mm facade band + 100 mm inset elsewhere, excluding the balcony
    const facade = P.difference(plate, P.offset(plate, -0.3));
    const walls = P.difference(P.union(P.difference(u.shape, P.offset(u.shape, -0.1)), P.intersect(u.shape, facade)), u.balcony);
    near(a.walls, P.regionArea(walls), AREA_TOL, `${label}: wall allowance follows the 300 / 100 mm rule`);
    near(a.balcony, P.regionArea(u.balcony), AREA_TOL, `${label}: balcony area is its polygon`);
    // rooms and balcony are inside the home's internal / gross area and do not overlap
    for (const r of u.rooms) assert.ok(P.regionArea(P.difference(r.shape, u.internalShape)) < AREA_TOL, `${label}: room ${r.name} inside the internal area`);
    for (let i = 0; i < u.rooms.length; i++) for (let j = i + 1; j < u.rooms.length; j++) assert.ok(P.regionArea(P.intersect(u.rooms[i].shape, u.rooms[j].shape)) < AREA_TOL, `${label}: rooms do not overlap`);
    assert.ok(P.regionArea(P.intersect(u.balcony, u.internalShape)) < AREA_TOL, `${label}: balcony is not internal area`);
  }
  // the figures' NIA is the sum of internal areas
  near(L.nia, L.units.reduce((t, u) => t + u.areas.internal, 0), AREA_TOL * L.units.length, `${label}: floor NIA = Σ internal`);
}
const plate = mass.shapes;
checkFloor(typ, plate, 'typical');
checkFloor(gnd, plate, 'ground');

// homes do not all have the same size: the viewer must show each one
const grossSet = new Set(typ.units.map((u) => u.area.toFixed(1)));
assert.ok(grossSet.size > 1, 'fixture has different home sizes (corner homes lose area to the stairs)');

// --- viewer draws the same polygons and labels each home with its own measured areas
const layout = F.generateLayout(mass);
const svg = F.renderSVG(layout, 'typical');
const unitTags = [...svg.matchAll(/<path d="([^"]+)" fill-rule="evenodd" [^>]*data-kind="unit" data-home="(\d+)" data-gross="([\d.]+)" data-internal="([\d.]+)" data-balcony="([\d.]+)" data-net="([\d.]+)"/g)];
assert.equal(unitTags.length, 4, 'viewer draws 4 home polygons on the typical floor');
const footTag = svg.match(/<path d="([^"]+)" fill-rule="evenodd" [^>]*data-kind="footprint"/);
const pathRings = (d) => d.split('Z').filter(Boolean).map((r) => r.replace(/^M/, '').split('L').map((q) => q.split(',').map(Number)));
const footPx = pathRings(footTag[1]).reduce((t, r) => t + ringArea(r), 0), scale2 = footPx / P.regionArea(plate);
for (const [, d, home, g, i, b, n] of unitTags) {
  const u = typ.units.find((x) => x.id.endsWith(`-u${home}`));
  assert.ok(u, `viewer home ${home} exists in the main model`);
  near(+g, u.areas.gross, 0.01, `viewer gross label of home ${home}`);
  near(+i, u.areas.internal, 0.01, `viewer internal label of home ${home}`);
  near(+b, u.areas.balcony, 0.01, `viewer balcony label of home ${home}`);
  near(+n, u.areas.net, 0.01, `viewer net label of home ${home}`);
  // boundary check: the drawn polygon has the model polygon's area (independent of label text)
  const px = pathRings(d).reduce((t, r) => t + ringArea(r), 0) / scale2;
  near(px, u.area, u.area * SVG_TOL, `viewer polygon area of home ${home}`);
  assert.ok(svg.includes(`HOME ${home} · `) && svg.includes(`${u.areas.internal.toLocaleString('en-US', { maximumFractionDigits: 1 })} m² internal`), `home ${home} label shows its own internal area`);
}
assert.ok(!/138\.6 m² Net/.test(svg), 'the old template estimate is gone');
const rooms = [...svg.matchAll(/data-kind="room" data-home="(\d)" data-room="(\w+)" data-area="([\d.]+)"/g)];
for (const u of typ.units) {
  const home = u.id.split('-u')[1], drawn = rooms.filter((r) => r[1] === home).reduce((t, r) => t + +r[3], 0);
  near(drawn, u.areas.rooms, 0.05, `viewer rooms of home ${home} add up to the model's room area`);
}
assert.equal([...F.renderSVG(layout, 'ground').matchAll(/data-kind="unit"/g)].length, 3, 'viewer ground floor: 3 homes + lobby');

// --- schedules, drawings and IFC use the same numbers
const sched = buildingSchedule(D);
near(sched.totals.nia, D.nia, 0.01, 'schedule NIA = figures NIA');
assert.equal(sched.totals.homes, 15);
const sheets = buildSheets(project, D);
const plan = sheets.find((s) => s.title.startsWith('Floor plan') && s.views[0].prims.some((p) => p.t === 'path' && p.cls === 'room'));
assert.ok(plan, 'the floor-plan sheet draws rooms from the floor model');
assert.ok(plan.views[0].prims.some((p) => p.t === 'text' && /m² int\./.test(p.s)), 'sheet labels homes with internal areas');
const ifc = toIFC(project, D, 'R1');
const grossInIfc = [...ifc.matchAll(/IFCPROPERTYSINGLEVALUE\('GrossArea',\$,IFCREAL\(([\d.]+)\)/g)].map((m) => +m[1]);
const internalInIfc = [...ifc.matchAll(/IFCPROPERTYSINGLEVALUE\('InternalArea',\$,IFCREAL\(([\d.]+)\)/g)].map((m) => +m[1]);
assert.equal(grossInIfc.length, 15, 'IFC carries a measured area set for each of the 15 homes');
near(internalInIfc.reduce((a, b) => a + b, 0), D.nia, 0.2, 'IFC Σ InternalArea = figures NIA (2-decimal rounding of 15 values)');
assert.equal((ifc.match(/IFCSPACE\([^)]*'Balcony',\.ELEMENT\.,\.EXTERNAL\./g) || []).length, 15, 'one external balcony space per home');

// --- rotated building: same homes, same areas, geometry rotated with the building
const turn = rot(37, [25, 33]);
const massR = block(rect30x27.map(turn), { id: 'rot' });
const DR = computeDesign(newProject('R1 rotated'), { masses: [massR] });
const typR = DR.masses[0].floorData[1].layout;
checkFloor(typR, massR.shapes, 'rotated typical');
assert.equal(typR.units.length, typ.units.length);
for (const u of typ.units) {
  const c = turn(P.regionCentroid(u.shape));
  const v = typR.units.reduce((best, x) => { const q = P.regionCentroid(x.shape), d = Math.hypot(q[0] - c[0], q[1] - c[1]); return d < best.d ? { d, x } : best; }, { d: Infinity }).x;
  assert.ok(Math.hypot(...P.regionCentroid(v.shape).map((q, k) => q - c[k])) < 0.05, 'rotated home sits where the building rotation puts it');
  for (const k of ['gross', 'walls', 'balcony', 'internal', 'rooms', 'net']) near(v.areas[k], u.areas[k], AREA_TOL, `rotated home keeps its ${k} area`);
}
const dxfR = sheetsDXF(buildSheets(newProject('R1 rotated'), DR));
// DXF reader: group-code / value pairs; POLYLINE ... VERTEX(10,20) ... SEQEND
function dxfPolylines(text) {
  const L = text.split(/\r?\n/).map((x) => x.trim()), out = [];
  let cur = null, inVertex = false, vx = null;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = L[i], val = L[i + 1];
    if (code === '0') {
      if (inVertex && vx && cur) cur.pts.push(vx);
      inVertex = false; vx = null;
      if (val === 'POLYLINE') { cur = { layer: null, pts: [] }; out.push(cur); }
      else if (val === 'VERTEX') { inVertex = true; vx = [NaN, NaN]; }
      else if (val === 'SEQEND') cur = null;
      continue;
    }
    if (cur && !inVertex && code === '8' && cur.layer == null) cur.layer = val;
    if (inVertex && code === '10') vx[0] = +val;
    if (inVertex && code === '20') vx[1] = +val;
  }
  return out;
}
const unitPolys = dxfPolylines(dxfR).filter((p) => p.layer === 'A-AREA-UNITS' && p.pts.length >= 3).map((p) => ringArea(p.pts));
assert.ok(unitPolys.length >= typR.units.length, 'rotated DXF has the home polygons on A-AREA-UNITS');
const want = typR.units.map((u) => u.area).sort((a, b) => a - b);
for (const a of want) assert.ok(unitPolys.some((b) => Math.abs(a - b) <= DXF_TOL), `rotated DXF contains a home polygon of ${a.toFixed(2)} m²`);
const ifcR = toIFC(newProject('R1 rotated'), DR, 'rot');
const grossR = [...ifcR.matchAll(/'GrossArea',\$,IFCREAL\(([\d.]+)\)/g)].map((m) => +m[1]).sort((a, b) => a - b);
const grossA = grossInIfc.slice().sort((a, b) => a - b);
grossA.forEach((g, i) => near(grossR[i], g, 0.02, 'rotated IFC keeps the measured areas'));

// unsupported layouts are reported, not drawn as rectangles
const notched = block([[0, 0], [30, 0], [30, 22], [25, 22], [25, 27], [0, 27]]);
const nl = F.generateLayout(notched);
assert.equal(nl.supported, false);
assert.ok(/UNSUPPORTED FOOTPRINT/.test(F.renderSVG(nl, 'typical')) && !/data-kind="unit"/.test(F.renderSVG(nl, 'typical')), 'viewer reports the unsupported plate honestly');
// a plate too big for the 2/4/6-home template (here 76 × 34 m: six 400 m² homes) is not drawn as such
const huge = block([[0, 0], [76, 0], [76, 34], [0, 34]]);
const hl = F.generateLayout(huge);
assert.equal(hl.supported, false, 'oversized plate is refused by the schematic template');
assert.ok(/general layout engine/.test(hl.reason));
const Dh = computeDesign(newProject('huge'), { masses: [huge] });
assert.notEqual(Dh.masses[0].floorData[1].layout.engine, 'schematic', 'figures fall back to the general engine');
assert.ok(Dh.masses[0].floorData[1].layout.units.every((u) => u.area < 320), 'no 400 m² homes in the figures');
console.log('   R1 passed');

// ============================================================ R2: parking access
console.log('R2. saved surface parking: stalls + aisles + entry');
// plot 60 x 40; entry on the south boundary at x 24..30 runs north into an east-west aisle
// (aisle: x 10..40, y 10..16 — 180 m², and a 72 m² stub x 24..30, y 0..10 is the entry driveway).
// Two branches: west stalls (x 10..20) and east stalls (x 30..40) north of the aisle.
const plotRing = [[0, 0], [60, 0], [60, 40], [0, 40]];
const R = (x0, y0, x1, y1) => [{ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] }];
const stall = (x) => R(x, 16, x + 2.6, 21.5);
const westStalls = [10, 12.6, 15.2].map(stall), eastStalls = [31, 33.6, 36.2].map(stall);
const baseLayout = () => ({
  stalls: [...westStalls, ...eastStalls].map((s) => structuredClone(s)),
  aisles: [R(10, 10, 40, 16), R(24, 0, 30, 10)],
  entry: [[27, 0], [27, 12]], entrySource: 'designer', bays: 6, status: 'geometrically_placed'
});
const office = (shape, id = 'obs') => ({ id, name: 'Obstruction', use: 'office', floors: 2, ftf: 3.5, base: 0, shapes: shape });
const pp = () => { const p = newProject('R2'); p.site.plot = plotRing; p.parking.b2 = 1; p.parking.visitor_pct = 0; return p; };
const res = (extra = [], layout = baseLayout(), p = pp()) => {
  const alt = { masses: [block([[45, 25], [59.9, 25], [59.9, 39.9], [45, 39.9]], { floors: 2, typology: 'compact' }), ...extra], parkingLayout: layout };
  const DD = computeDesign(p, alt);
  return { D: DD, alt, p, checks: runChecks ? runChecks(p, DD) : DD.checks };
};
const r0 = res();
assert.equal(r0.D.parking.surfaceAccess.entryStatus, 'recorded');
assert.equal(r0.D.parking.surfaceBays, 6, 'all six bays reachable from the recorded entry');
// 1. block the whole 180 m² aisle: every bay loses access
const r1 = res([office(R(9.5, 9.8, 40.5, 16))]);
assert.equal(r1.D.parking.surfaceBays, 0, 'a building over the whole aisle removes every bay');
assert.ok(r1.D.parking.surfaceAccess.blockedAisleArea > 170, 'blocked aisle area is reported');
assert.equal(r1.D.checks.find((c) => c.rule === 'Surface layout access').status, 'fail');
// the audit reproduction: two stalls served by a 72 m² aisle, building over the entire aisle
// (no basements allowed, as in the audit: provision must come from the surface layout)
// (no basements allowed, as in the audit: provision must come from the surface layout; demand = 2 bays from a
//  100 m² office at 50 m²/bay, homes rated 0)
const p1b = pp(); p1b.rules.max_basements = 0;
for (const k of ['studio', 'b1', 'b2', 'b3', 'b4']) p1b.parking[k] = 0;
p1b.parking.office_m2_per_bay = 50; p1b.parking.retail_m2_per_bay = 1e9;
const demand = office(R(1, 30, 11, 35), 'demand');
const audit = { stalls: [stall(24), stall(26.6)], aisles: [R(24, 10, 36, 16)], entry: [[33, 0], [33, 13]], entrySource: 'designer', bays: 2 };
const r1a = res([demand], structuredClone(audit), p1b);
assert.equal(r1a.D.parking.required, 2, 'audit fixture: 2 bays required');
assert.equal(r1a.D.checks.find((c) => c.rule === 'Parking provided').status, 'ok', 'before the edit the two reachable bays satisfy the requirement');
assert.equal(r1a.D.parking.surfaceBays, 2, 'audit fixture: both bays reachable before the edit');
const r1b = res([demand, office(R(24, 10, 36, 16), 'onAisle')], structuredClone(audit), p1b);   // exactly the 72 m² aisle, stalls untouched
p1b.parking.office_m2_per_bay = 50;
assert.equal(r1b.D.parking.surfaceBays, 0, 'audit reproduction: blocked 72 m² aisle → 0 bays');
assert.notEqual(r1b.D.checks.find((c) => c.rule === 'Parking provided').status, 'ok', 'Parking provided is no longer OK');
// 2. block only the entry driveway
const r2 = res([office(R(23.5, 2, 30.5, 8))]);
assert.equal(r2.D.parking.surfaceBays, 0, 'blocking the entry removes the bays behind it');
assert.equal(r2.D.parking.surfaceAccess.entryStatus, 'recorded_blocked');
// 3. an exclusion over the aisle west of the entry: only the west bays lose access
const p3 = pp(); p3.site.exclusions = [{ plot: [[19.5, 9], [23.5, 9], [23.5, 17], [19.5, 17]] }];
const r3 = res([], baseLayout(), p3);
assert.equal(r3.D.parking.surfaceBays, 3, 'exclusion cuts off the west branch; the 3 east bays still count');
assert.ok(r3.D.parking.surfaceAccess.stalls.filter((s) => s.status === 'not_connected_to_entry').length === 3);
// 4. narrow the aisle to 5 m under the east branch: east bays lose access, west bays stay
const r4 = res([office(R(31, 10, 40, 11))]);
assert.equal(r4.D.parking.surfaceBays, 3, 'aisle narrowed below the minimum: the 3 east bays are not counted');
assert.ok(r4.D.parking.surfaceAccess.stalls.some((s) => s.status === 'aisle_too_narrow' || s.status === 'not_connected_to_entry'));
// raising the minimum aisle width in the parking settings invalidates the 6 m layout
const p4 = pp(); p4.parking.aisle_w = 6.5;
assert.equal(res([], baseLayout(), p4).D.parking.surfaceBays, 0, 'a 6.5 m minimum aisle invalidates 6 m aisles');
// 5. moving the obstruction away restores capacity; the saved layout is never modified
const moved = res([office(R(9.5, 25, 40.5, 30))]);
assert.equal(moved.D.parking.surfaceBays, 6, 'obstruction moved off the aisle: all bays back');
assert.equal(r1.alt.parkingLayout.stalls.length, 6, 'figures never delete saved stalls');
// 6. no recorded entry: bays reach the frontage through an assumed driveway and are flagged unverified
const noEntry = baseLayout(); delete noEntry.entry; delete noEntry.entrySource;
const r6 = res([], noEntry);
assert.equal(r6.D.parking.surfaceAccess.entryStatus, 'assumed');
assert.equal(r6.D.parking.surfaceBays, 6);
const prov6 = r6.D.checks.find((c) => c.rule === 'Parking provided');
assert.equal(prov6.status, 'unverified', 'capacity relying on an assumed entry is not reported as verified');
assert.ok(r6.D.checks.some((c) => c.rule === 'Surface entry verification' && c.status === 'unverified'));
// 7. drawings show counted and not-counted bays
const sh = buildSheets(r3.p, r3.D).find((s) => s.title.startsWith('Surface parking'));
assert.ok(sh && /3\/6 bays reachable/.test(sh.title), 'surface parking sheet states the revalidated count');
assert.equal(sh.views[0].prims.filter((p) => p.cls === 'bayLost').length, 3, 'not-counted bays are drawn on their own layer');
assert.ok(/A-PARK-BAYS-NOT-COUNTED/.test(sheetsDXF([sh])), 'DXF carries the not-counted bays layer');
console.log('   R2 passed');

// ============================================================ save -> reopen -> edit -> export
console.log('Round trip: save → reopen → edit → export');
const proj = pp();
const altSaved = { id: 'a1', name: 'Saved', masses: [block([[45, 25], [59.9, 25], [59.9, 39.9], [45, 39.9]], { floors: 4 }), block(rect30x27.map(rot(0)).map(([x, y]) => [x - 10, y - 20 + 0]), { id: 'blk2', floors: 1, use: 'residential' })].slice(0, 1), parkingLayout: baseLayout() };
proj.alternatives = [altSaved];
const reopened = upgrade(JSON.parse(JSON.stringify(proj)));
const a2 = reopened.alternatives[0];
const Dre = computeDesign(reopened, a2), Dor = computeDesign(proj, altSaved);
assert.equal(Dre.units, Dor.units); near(Dre.nia, Dor.nia, 0.01, 'reopened NIA'); assert.equal(Dre.parking.surfaceBays, Dor.parking.surfaceBays);
assert.deepEqual(Dre.masses[0].floorData[1].layout.units.map((u) => u.areas.internal.toFixed(2)), Dor.masses[0].floorData[1].layout.units.map((u) => u.areas.internal.toFixed(2)));
a2.masses.push(office(R(9.5, 9.8, 40.5, 16)));
const Ded = computeDesign(reopened, a2);
assert.equal(Ded.parking.surfaceBays, 0, 'edit after reopening invalidates access');
assert.equal(a2.parkingLayout.stalls.length, 6, 'saved stalls survive');
const ifcRe = toIFC(reopened, Ded, 'reopened');
assert.ok(/'InternalArea'/.test(ifcRe) && /'Siteform_Balcony'/.test(ifcRe), 'export after reopen keeps the measured unit areas');
assert.ok(/A-PARK-BAYS-NOT-COUNTED/.test(sheetsDXF(buildSheets(reopened, Ded))), 'export after the edit shows the bays that no longer count');
a2.masses.pop();
assert.equal(computeDesign(reopened, a2).parking.surfaceBays, 6, 'undoing the edit restores access');
console.log('PASS: R1 floor model and R2 parking access regressions');
