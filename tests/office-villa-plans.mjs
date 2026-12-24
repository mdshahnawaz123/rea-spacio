// Houses and offices planned on many sizes: every plan stands or says why not, rooms fill the floor without overlaps, are
// reached from the front door and look the right way; office cores, tenants and figures; saved buildings keep their figures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const V = await import('../web/js/villa-plan.js'), O = await import('../web/js/office-plan.js'), W = await import('../web/js/plan-words.js');
const { subdivideVillaMasterplan } = await import('../web/js/villa-planner.js');
const { mirrorBuilding } = await import('../web/js/building-mirror.js');
const { toIFC } = await import('../web/js/exports.js');
const { buildSheets, sheetSVG } = await import('../web/js/drawings.js');
const { floorKit } = await import('../web/js/plan-geometry.js');
const { floorPartitions } = await import('../web/js/room-choice.js');
let n = 0; const ok = (v, t) => { assert.ok(v, t); n++; };
const ring = (w, d, turn = 0, at = [30, 20]) => [{ outer: P.ccw([[0, 0], [w, 0], [w, d], [0, d]].map((p) => P.rot([at[0] + p[0], at[1] + p[1]], at, turn))), holes: [] }];
const house = (w, d, floors, wish = {}, turn = 0) => ({ id: 'h', name: 'House', use: 'residential', wholeHome: true, plotBays: 2, floors, ftf: 3.5, base: 0, shapes: ring(w, d, turn), homePlan: { v: 1, front: 0, beds: 4, maid: true, front_m: 5, rear_m: 5, pool: true, ...wish } });

// ---------------------------------------------------------------- houses
let made = 0, refused = 0;
for (const w of [6, 6.7, 7.5, 8.6, 9.5, 11.2, 12, 13.4, 14.6, 16, 18, 21, 24]) for (const d of [11, 12.5, 13, 14, 16, 18.5, 20, 23]) for (const floors of [2, 3]) for (const beds of [3, 4, 5, 6]) for (const extra of [{}, { mirror: true, party: [false, true], garage: 2, driver: true, maid: false }, { party: [true, true], garage: 1 }]) {
  const m = house(w, d, floors, { beds, ...extra }, (w * 7 + d) % 3), h = V.housePlan(m), t = `${w} × ${d}, ${floors} floors, ${beds} beds ${JSON.stringify(extra)}`;
  if (!h.ok) { refused++; assert.ok(w < 6.7 || w > 22.5 || d < 13 || d > 20, `${t}: refused though the size is one of ours: ${W.houseWhy(h)}`); assert.ok(!/\{|undefined/.test(W.houseWhy(h))); continue; }
  made++;
  assert.ok(w >= 6.7 && d >= 12.5, t); assert.equal(h.plans.length, floors);
  assert.equal(h.beds, h.all, `${t}: bedrooms drawn and counted`); assert.ok(h.all === beds || h.missing.includes('beds'), t);
  const inner = P.offset(m.shapes, -0.25), A = P.regionArea(inner), nrm = V.edgeNormal(m.shapes, 0);
  h.plans.forEach((p, k) => {
    const T = `${t}, floor ${k}`, sum = p.rooms.reduce((s, r) => s + r.area, 0);
    assert.ok(Math.abs(sum - A) < 0.05, `${T}: rooms fill the floor (${sum.toFixed(2)} of ${A.toFixed(2)})`);
    assert.ok(Math.abs(P.regionArea(P.unionAll(p.rooms.map((r) => r.shape))) - A) < 0.1, `${T}: no overlap`);
    for (const r of p.rooms) {
      if (r.kind === 'bedroom' || r.kind === 'living') { assert.ok(r.area >= 10.45 && Math.min(r.width, r.depth) >= 2.99, `${T}: ${r.label} ${r.width} × ${r.depth}`); assert.ok(r.windows.some((q) => q.side === 'front' || q.side === 'rear'), `${T}: ${r.label} looks to the garden or the road`); }
      if (r.kind === 'kitchen' && r.enclosed) assert.ok(r.area >= 5.4 && Math.min(r.width, r.depth) >= 1.8, `${T}: kitchen`);
      if (r.kind === 'staff') assert.ok(r.windows.length, `${T}: ${r.label} has a window`);
      if (r.kind === 'bath') assert.ok(Math.min(r.width, r.depth) >= 1.3 && r.area >= 1.9, `${T}: bath ${r.width} × ${r.depth}`);
    }
    // a shared wall has no window and no door
    const party = (extra.party || []).map((q, i) => (q ? (i ? 1 : -1) : 0)).filter(Boolean), along = [-nrm[1], nrm[0]], c = P.regionCentroid(m.shapes);
    for (const q of [...p.windows, ...p.doors.filter((x) => x.rooms[1] == null)]) { const mid = [(q.a[0] + q.b[0]) / 2 - c[0], (q.a[1] + q.b[1]) / 2 - c[1]], x = mid[0] * along[0] + mid[1] * along[1]; for (const s of party) assert.ok(s * x < w / 2 - 0.4, `${T}: opening in a shared wall`); }
    if (k) assert.ok(P.regionArea(P.intersect([p.stair.shape], [h.plans[0].stair.shape])) > 0.99 * P.shapeArea(p.stair.shape), `${T}: stair over stair`);
  });
  const g = h.plans[0], id = (x) => g.rooms.findIndex((r) => r.id === x), links = [...g.doors, ...g.openings].map((x) => x.rooms), joined = (a, b) => links.some((l) => l.includes(id(a)) && l.includes(id(b)));
  assert.ok(joined('hall', 'majlis'), `${t}: the majlis opens off the entrance hall`); assert.ok(!joined('living', 'majlis') && !joined('living', 'wc'), t);
  if (id('maid') >= 0) assert.ok(joined('maid', 'laundry') && !joined('maid', 'living'), `${t}: staff side`);
  if (extra.garage && !h.missing.some((q) => q.startsWith('garage'))) assert.ok(g.rooms.some((r) => r.kind === 'garage' && r.bays === extra.garage), t);
}
ok(made > 1000 && refused > 200, `${made} planned, ${refused} refused`);
ok(!V.housePlan({ ...house(12, 14, 2), shapes: [{ outer: [[0, 0], [12, 0], [12, 8], [7, 8], [7, 14], [0, 14]], holes: [] }] }).ok, 'an L-shaped house says so');
ok(V.housePlan(house(12, 14, 1)).why === 'one_floor');

// a mirrored building keeps its front on the same side; a turned one takes its plan along
{
  const m = house(12, 14, 2), q = mirrorBuilding(m, 'x'), a = V.housePlan(m).plans[0], b = V.housePlan(q).plans[0], c = P.regionCentroid(m.shapes), at = (p, x) => P.regionCentroid(p.rooms.find((r) => r.id === x).shape);
  for (const x of ['majlis', 'maid', 'living']) { const u = at(a, x), v = at(b, x); ok(Math.abs(2 * c[0] - u[0] - v[0]) < 0.02 && Math.abs(u[1] - v[1]) < 0.02, `mirrored ${x}`); }
}
// villas on a plot: figures as before without the wish, rooms with it
for (const [mode, upperStepback, turn] of [['detached', 0, 0], ['detached', 1, 0], ['twin', 0, 0.4], ['townhouse', 0, 0]]) {
  const p = newProject('Villas'); p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]].map((q) => P.rot(q, [0, 0], turn)); p.site.frontEdges = [0];
  const size = V.HOUSE_SIZES[mode][4], opts = { mode, unitWidth: size[0] + upperStepback, unitDepth: size[1] + 1.5 * upperStepback, upperStepback }, plain = subdivideVillaMasterplan(p.site, p.brief, opts), rooms = subdivideVillaMasterplan(p.site, p.brief, { ...opts, beds: 4, maid: true, pool: true });
  ok(plain.masses.every((m) => !m.homePlan) && plain.masses.length === rooms.masses.length);
  const A = computeDesign(p, { masses: plain.masses }, {}), B = computeDesign(p, { masses: rooms.masses }, {});
  for (const k of ['units', 'gfa', 'nia', 'gia', 'height']) ok(Math.abs(A[k] - B[k]) < 1e-6, `${mode}: ${k} is the same with rooms`);
  ok(!A.checks.some((c) => /house/i.test(c.rule) && c.group === 'Homes'), 'no new checks for houses without the wish');
  const bad = B.checks.filter((c) => c.group === 'Homes' && c.status === 'fail'); ok(!bad.length, `${mode} ${upperStepback}: ${JSON.stringify(bad)}`);
  ok(B.mix.b4 === B.units, 'counted as the bedrooms they have');
  // the front of every house looks to a road, and a shared wall is where the neighbour stands
  for (const x of B.masses) { const f = V.edgeNormal(x.m.shapes, x.m.homePlan.front), c = P.regionCentroid(x.m.shapes), s = x.m.shapes[0].outer, a = s[x.m.homePlan.front], b = s[(x.m.homePlan.front + 1) % 4], u = [(b[0] - a[0]), (b[1] - a[1])], l = Math.hypot(...u), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const road = [mid[0] + f[0] * 6.5, mid[1] + f[1] * 6.5]; ok(!P.inRegion(road, B.footprintRegion), 'nothing built in front'); if (x.m.homeOf) continue;
    x.m.homePlan.party.forEach((q, i) => { const side = [c[0] + (i ? 1 : -1) * (u[0] / l) * (l / 2 + 1), c[1] + (i ? 1 : -1) * (u[1] / l) * (l / 2 + 1)]; assert.equal(P.inRegion(side, B.footprintRegion), q, `${mode}: shared wall ${i}`); }); }
  for (const x of B.masses.slice(0, 2)) x.floorData.forEach((f, k) => { const kit = floorKit(x, k, p), u = f.layout.planUnits[0]; ok(kit.windows.length === u.windows.length && kit.homes[0].rooms.length === u.rooms.length, 'the floor plan has the windows of the rooms and no others'); });
  if (mode === 'twin') {
    const ifc = toIFC(p, B, 'V'); ok(/Majlis/.test(ifc) && /Master bedroom/.test(ifc) && /House stair L0 to L1/.test(ifc), 'rooms and stair in IFC');
    const sheets = buildSheets(p, B, {}), text = sheets.map(sheetSVG).join(' '); ok(/Majlis/.test(text) && /Family living|Family/.test(text) && /ground floor/.test(text), 'rooms on the drawings');
    ok(floorPartitions(B.masses[0].floorData[1].layout).some((w) => w.shapes.length > 5), 'walls in the Inside view');
  }
}

// ---------------------------------------------------------------- offices
const rules = newProject('x').rules, office = (w, d, floors, wish = {}, more = {}) => ({ id: 'o', name: 'Office', use: 'office', floors, ftf: 4, base: 0, shapes: ring(w, d, more.turn || 0), officePlan: { v: 1, ...wish }, ...more });
let planned = 0; const project = newProject('Office'); project.site.plot = [[0, 0], [140, 0], [140, 110], [0, 110]]; project.site.frontEdges = [0];
for (const [w, d] of [[18, 15], [24, 15], [30, 18], [36, 18], [45, 21], [30, 30], [36, 27], [48, 31.5], [60, 36], [66, 15], [75, 18]]) for (const floors of [3, 8, 20]) for (const tenants of [1, 2, 4]) for (const core of ['auto', 'central', 'side', 'ends']) {
  const m = office(w, d, floors, { tenants, core }, { turn: (w + floors) % 2 ? 0.35 : 0 }), D = computeDesign(project, { masses: [m] }, {}, { rooms: false }), x = D.masses[0], t = `${w} × ${d}, ${floors} floors, ${tenants} tenants, ${core}`;
  const L = x.floorData[floors - 1].layout, o = L.office; assert.ok(o, t);
  if (o.why) { assert.ok(core !== 'auto' || Math.min(w, d) < 16, `${t}: ${o.why}`); assert.ok(L.nia > 0); continue; }
  planned++;
  assert.ok(o.tenants === tenants, `${t}: ${o.tenants} tenants`);
  const net = L.planUnits.flatMap((u) => u.shape), all = P.regionArea(P.unionAll(net.map((s) => [s]))), T = L.planUnits.reduce((s, u) => s + u.area, 0);
  assert.ok(Math.abs(all - T) < 0.1 && Math.abs(T - L.nia) < 0.01, `${t}: tenants do not overlap and are the net area`);
  assert.ok(P.regionArea(P.intersect(net, L.cores)) < 0.05 && P.regionArea(P.intersect(net, L.corridor)) < 0.05, `${t}: net area is clear of core and corridor`);
  assert.ok(P.regionArea(P.difference(L.cores, m.shapes)) < 0.01, `${t}: core inside`);
  assert.ok(L.corePlans.reduce((s, c) => s + c.lifts, 0) >= L.core.lifts + L.core.service, `${t}: every lift stands in the core`);
  for (const c of L.corePlans) assert.ok(Math.abs(P.regionArea(P.unionAll(c.parts.map((q) => [q.shape]))) - P.shapeArea(c.shape)) < 0.05 && Math.abs(c.parts.reduce((s, q) => s + P.shapeArea(q.shape), 0) - P.shapeArea(c.shape)) < 0.05, `${t}: the parts fill the core`);
  assert.ok(L.corePlans.some((c) => c.parts.some((q) => /Toilets/.test(q.label))), t);
  if (o.people > 49) assert.ok(L.corePlans.reduce((s, c) => s + c.stairs, 0) >= 2, `${t}: two stairs`);
  for (const u of L.planUnits) { if (tenants > 1) assert.ok(u.exits >= 1 && u.doors.length, `${t}: ${u.label} has a door`); for (const r of u.rooms) assert.ok(P.regionArea(P.difference(r.shape, u.shape)) < 0.05, `${t}: ${r.label} inside ${u.label}`); assert.ok(u.desks <= u.people, t); for (const r of u.rooms) for (const i of r.items || []) assert.ok(P.regionArea(P.difference([{ outer: P.ccw(i.ring), holes: [] }], r.shape)) < 0.02, `${t}: ${i.kind} stands in its room`); }
  assert.ok(!x.floorData[0].layout.entrance || x.floorData[0].layout.nia < L.nia, `${t}: the lobby is not let`);
  assert.ok(x.floorData[0].layout.entrance?.door, `${t}: a way in`); assert.ok(!(D.shafts?.broken.length), `${t}: ${D.shafts?.broken}`);
  assert.ok(!D.checks.some((c) => /undefined|NaN/.test(`${c.limit}${c.value}${c.note}`)), t);
}
ok(planned > 200, `${planned} office floors planned`);
{
  const usual = O.officeFigures(computeDesign(project, { masses: [office(48, 31.5, 12)] }, {})); ok(usual.eff > 0.8 && usual.eff < 0.85, `a usual floor lets 80 to 85%: ${usual.eff}`); ok(usual.desks >= 0.95 * usual.people);
  const more = O.officeFigures(computeDesign(project, { masses: [office(48, 31.5, 12, { m2: 8 })] }, {})); ok(more.people > 1.2 * usual.people && more.nia === usual.nia, 'people follow the area per person, net area does not');
  // money follows the net area at the user's own rates
  const p = structuredClone(project); p.feasibility = { ...p.feasibility, sale_price: 10000, sale_rates: { office: { value: 20000, basis: 'per_m2' } } }; const D = computeDesign(p, { masses: [office(48, 31.5, 12)] }, {});
  ok(Math.abs(D.feasibility.revenue / D.nia - 20000) < 1 || Math.abs(D.feasibility.revenue / D.nia - 10000) < 1, `income from the net area: ${D.feasibility.revenue / D.nia}`);
  const c = (m, rule) => computeDesign(project, { masses: [m] }, {}).checks.find((q) => q.rule === rule);
  ok(c(office(48, 31.5, 12), 'Clear height in offices').status === 'ok' && c({ ...office(48, 31.5, 12), ftf: 3.5 }, 'Clear height in offices').status === 'fail');
  ok(c(office(48, 31.5, 12), 'Planning grid fits the outline').status === 'ok' && c(office(47.2, 31.5, 12), 'Planning grid fits the outline').status === 'fail');
  ok(!computeDesign(project, { masses: [{ ...office(48, 31.5, 12), officePlan: undefined }] }, {}).checks.some((q) => q.group === 'Offices'), 'offices without a plan keep their checks');
  const L = { ...office(40, 40, 6), shapes: [{ outer: [[0, 0], [40, 0], [40, 15], [15, 15], [15, 40], [0, 40]], holes: [] }] }, q = computeDesign(project, { masses: [L] }, {}); ok(q.masses[0].layout.office.why === 'outline' && q.checks.find((z) => z.rule === 'Office floors have an office plan').status === 'fail', 'an L-shaped floor says so');
  const plain = { ...L, officePlan: undefined }; ok(computeDesign(project, { masses: [plain] }, {}).nia === q.nia, 'and keeps its general figures');
  const m = O.startOffice({ use: 'office', floors: 8, ftf: 3.5, base: 0 }, { maxHeight: 34 }); ok(m.ftf === 4 && m.floorOverrides[0].height === 6); ok(!O.startOffice({ use: 'office', floors: 8, ftf: 3.5, base: 0 }, { maxHeight: 28 }).floorOverrides, 'no taller lobby over the height limit');
  const D2 = computeDesign(project, { masses: [office(48, 31.5, 8, { tenants: 4 })] }, {}), ifc = toIFC(project, D2, 'O'), text = buildSheets(project, D2, {}).map(sheetSVG).join(' '); ok(/Tenant A/.test(ifc) && /Meeting 1/.test(ifc) && /Pantry/.test(ifc)); ok(/Tenant A/.test(text) && /Pantry/.test(text));
  for (const bad of [{ v: 2 }, { v: 1, tenants: 3 }, { v: 1, core: 'x' }, { v: 1, m2: 1 }]) ok(O.officeIssue(bad)); ok(!O.officeIssue({ v: 1, core: 'side', tenants: 2, module: 1.35, m2: 12 }));
}
console.log(`office-villa-plans: ${n} groups passed, ${made} houses and ${planned} office floors planned`);
