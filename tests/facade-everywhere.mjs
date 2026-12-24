// The facade system carried through the whole tool: generated designs start with one, no window crosses a party wall or a
// partition, every living room and bedroom at the outside has a window, and 3D view, drawings, DXF and IFC show the same.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis; globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js'), { computeDesign, designHash, settleBases } = await import('../web/js/metrics.js'), { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts } = await import('../web/js/generate.js'), F = await import('../web/js/facade-system.js'), { startFacades, changeUse, adoptMarks } = await import('../web/js/facade-marks.js');
const { buildingParts, facadeFloors, DETAIL_DEFAULTS } = await import('../web/js/parametric.js'), { facadePaths } = await import('../web/js/curves.js'), { floorKit } = await import('../web/js/plan-geometry.js');
const { buildSheets, sheetsDXF } = await import('../web/js/drawings.js'), { toIFC } = await import('../web/js/exports.js'), { generateVillasAlongPath } = await import('../web/js/villa-planner.js'), { facadeMeshes } = await import('../web/js/facade-view.js'), P = await import('../web/js/poly.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
const plots = [['square', [[0, 0], [60, 0], [60, 55], [0, 55]], { max_far: 2.6, max_height: 40, target_gfa: 8000 }], ['odd', [[0, 0], [64, 5], [72, 37], [45, 34], [39, 63], [5, 55]], { max_far: 2.6, max_height: 40, target_gfa: 8000 }], ['small tower', [[0, 0], [34, 0], [34, 34], [0, 34]], { max_far: 6, max_height: 60, max_coverage: 70, target_gfa: 6000 }]];
let walls = 0, rooms = 0, designs = 0;
for (const [name, plot, brief] of plots) {
  const p = newProject(name); p.site.plot = plot; Object.assign(p.brief, brief); const ctx = { B: buildable(p.site, p.brief).region, plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0, project: p };
  const made = selectThreeConcepts(generateAll({ ...ctx, project: undefined }), ctx); assert.ok(made.length);
  for (const o of made) {
    designs++; assert.ok(o.masses.every((m) => F.hasFacadeSystem(m)), `${name} ${o.name}: every building starts with a facade`);
    const D = computeDesign(p, { id: 'a', masses: o.masses });
    for (const x of D.masses.filter((v) => v.m.use === 'residential')) {
      const rows = F.facadeCells(x.m, facadeFloors(x.m)), paths = facadePaths(x.m);
      for (const k of new Set([0, 1, x.m.floors - 1].filter((v) => v < x.m.floors))) {
        const marks = x.facadeMarks, L = marks.layouts[marks.floors[k]], ground = k === 0 && marks.entry;
        for (const r of rows.filter((v) => v.floor === k)) {
          for (const v of L.stops[r.wall] || []) { walls++; for (const q of r.bays) if (q.w) assert.ok(q.t + q.w / 2 <= v + 0.001 || q.t - q.w / 2 >= v - 0.001, `${name} ${o.name}: window ${r.wall}/${k}/${q.i} crosses a wall at ${v}`); }
          for (const [a, b, kind] of L.kinds[r.wall] || []) if (['living', 'bedroom'].includes(kind) && b - a > 1.2 && !(x.facadeMarks.shut[`${r.wall}|${k}`]) && !(ground && marks.entry.wall === r.wall && a < marks.entry.t + marks.entry.w && b > marks.entry.t - marks.entry.w) && !(k === 0 && marks.exits.some((d) => d.wall === r.wall && d.t > a - 1 && d.t < b + 1))) { rooms++; assert.ok(r.bays.some((q) => q.w > 0.4 && q.t > a && q.t < b), `${name} ${o.name}: ${kind} on wall ${r.wall} floor ${k} from ${a} to ${b} has a window`); }
          for (const q of r.bays) if (q.balcony) assert.ok(!['bath', 'core', 'shut'].includes(q.room), 'no balcony at a bathroom or a core');
        }
      }
      // the floor plan holds the same windows as the 3D view
      const parts = buildingParts(x.m), kit = floorKit(x, 1, p); assert.equal(kit.windows.length, parts.windows.filter((w) => w.floor === 1).length, 'plan and 3D: same number of windows'); near(kit.windows.reduce((t, w) => t + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 0), parts.windows.filter((w) => w.floor === 1).reduce((t, w) => t + w.w, 0), 0.5, 'plan and 3D: same widths');
      assert.equal(kit.balconies.length, parts.balconies.filter((b) => b.floor === 1).length);
      const glass = facadeMeshes(x.m, { exported: true }).find((o) => o.name === 'glass'); assert.ok(glass.count >= parts.windows.length && glass.count <= parts.windows.length + 1, 'one pane in 3D for each window of the drawings'); assert.equal(glass.userData.cells.length, glass.count * 3);
    }
    if (o === made[0]) {
      const ifc = toIFC(p, D), windows = D.masses.reduce((t, x) => t + buildingParts(x.m).windows.length, 0), balconies = D.masses.reduce((t, x) => t + buildingParts(x.m).balconies.length, 0);
      assert.equal((ifc.match(/IFCWINDOW\(/g) || []).length, windows, 'IFC: every window'); assert.equal((ifc.match(/'Balcony L\d+ F/g) || []).length, balconies, 'IFC: every balcony'); assert.ok(ifc.includes('REA_FacadeSystem') && ifc.includes('French windows and balconies'));
      const sheets = buildSheets(p, D, { altName: 'x', paper: 'A3' }), dxf = sheetsDXF(sheets); assert.ok(sheets.some((s) => s.views.some((v) => v.prims.some((q) => q.cls === 'elevRail')))); assert.ok(JSON.stringify(dxf).length > 1000);
    }
    // a copy made in the background keeps the same bays once the marks are handed over
    const D2 = structuredClone(D), a = F.facadeGlass(D.masses[0].m, facadeFloors(D.masses[0].m)).glass; adoptMarks(D2); near(F.facadeGlass(D2.masses[0].m, facadeFloors(D2.masses[0].m)).glass, a, 1e-6, 'marks handed over');
  }
}
// recessed balconies are cut into the plan, and the window stands at the back
{
  const p = newProject('r'); p.site.plot = [[0, 0], [60, 0], [60, 50], [0, 50]]; const m = { id: 'a', name: 'A', use: 'residential', base: 0, floors: 4, ftf: 3.4, shapes: [{ outer: [[10, 15], [46, 15], [46, 33], [10, 33]], holes: [] }], facade: { v: 1, spec: { system: 'loggia' } } };
  // the lobby front leaves the rooms beside it their windows
  const h = { id: 'h', name: 'H', use: 'residential', base: 0, floors: 6, ftf: 3.4, shapes: [{ outer: [[6, 10], [54, 10], [54, 28], [6, 28]], holes: [] }], facade: { v: 1, spec: { system: 'french' } } }; computeDesign(p, { masses: [h] });
  assert.ok(F.facadeCells(h, facadeFloors(h)).filter((r) => r.floor === 0).every((r) => r.bays.every((q) => !q.entry || !['living', 'bedroom', 'kitchen'].includes(q.room))), 'lobby front inside the lobby');
  const D = computeDesign(p, { masses: [m] }), kit = floorKit(D.masses[0], 1, p), rec = kit.balconies.filter((b) => b.recessed); assert.ok(rec.length > 3);
  assert.ok(rec.every((b) => P.inRegion([(b.ring[0][0] + b.ring[2][0]) / 2, (b.ring[0][1] + b.ring[2][1]) / 2], m.shapes)), 'inside the outline'); assert.ok(kit.windows.some((w) => w.back === 1.8 && P.inRegion(w.a, P.offset(m.shapes, -1.7))));
  assert.equal(P.regionArea(P.intersect(kit.walls.external, rec.map((b) => ({ outer: b.ring, holes: [] })))) < 0.01, true, 'no wall across a balcony'); assert.equal(D.areas.balconies, 0, 'a recessed balcony adds no floor area');
}
// villas: one of a kind windows, not the same one repeated, and a big one to the garden
{
  const v = startFacades(generateVillasAlongPath([[0, 0], [60, 0]], { mode: 'detached', floors: 2 }).masses); assert.ok(v.length && v.every((m) => m.facade.spec.system === 'villa_modern'));
  const p = newProject('v'); p.site.plot = [[-10, -40], [80, -40], [80, 40], [-10, 40]]; const D = computeDesign(p, { masses: v }), w = buildingParts(D.masses[0].m).windows.map((q) => q.w * q.h); assert.ok(new Set(w.map((q) => q.toFixed(1))).size >= 4, 'several sizes'); assert.ok(Math.max(...w) > 5, 'a large garden opening'); assert.ok(buildingParts(D.masses[0].m).doors.some((d) => d.entry));
}
// saved projects without a facade: same figures, same drawings, same picture source, same signature
{
  const p = JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url), 'utf8')), alt = p.alternatives[0]; assert.ok(alt.masses.every((m) => !m.facade));
  const before = JSON.stringify(alt), D = computeDesign(p, alt); assert.equal(JSON.stringify(alt), before, 'nothing written into the project'); assert.ok(D.masses.every((x) => !x.facadeMarks && !Object.hasOwn(x, 'facadeMarks'))); assert.equal(D.areas.balconies, 0); assert.equal(designHash(p, alt), designHash(p, { ...alt, masses: alt.masses.map((m) => ({ ...m })) }));
  assert.equal(buildingParts(alt.masses[0]).windows.length, 0); assert.equal(facadeMeshes(alt.masses[0]).length, 0);
}
// the default follows a change of use while nobody has touched it; hand-set windows are not overridden
{
  const m = { use: 'residential', base: 0, floors: 3, ftf: 3.4, shapes: [] }; startFacades([m]); changeUse(m, 'office'); assert.equal(m.facade.spec.system, 'unitised'); m.facade.spec.glass = 50; changeUse(m, 'retail'); assert.equal(m.facade.spec.system, 'unitised');
  const own = { use: 'residential', details: { ...DETAIL_DEFAULTS, window_w: 2.2 } }; startFacades([own]); assert.ok(!own.facade);
}
// the real glass feeds the study, the carbon card, the glass table, the cost plan and the energy model
{
  const S = await import('../web/js/al-safat.js'), { computeCarbonScorecard } = await import('../web/js/carbon-scorecard.js'), { costPlan } = await import('../web/js/submission.js'), { simulate } = await import('../web/js/sim/energy.js'), { evaluateFacadeStudy } = await import('../web/js/facade-study.js');
  const p = newProject('g'); p.site.plot = [[0, 0], [60, 0], [60, 50], [0, 50]]; const make = (facade) => ({ id: 'a', name: 'A', use: 'office', base: 0, floors: 5, ftf: 4, shapes: [{ outer: [[10, 15], [46, 15], [46, 33], [10, 33]], holes: [] }], ...(facade ? { facade } : {}) });
  const m = make({ v: 1, spec: { system: 'unitised', glass: 65 }, dir: { W: { glass: 20, fin_d: 0.5 }, S: { shade_d: 0.6 } } }), D = computeDesign(p, { masses: [m] }), g = F.facadeGlass(m, facadeFloors(m)), row = S.glassTable(p, D)[0], study = evaluateFacadeStudy(m, p, { buildingPartsFn: buildingParts });
  near(row.share, g.share, 0.1, 'overall share'); for (const o of ['N', 'E', 'S', 'W']) near(row.byOri[o], g.byOri[o].share, 0.1, o); assert.ok(study.byOrientation.W.solarDeltaPct < -5 && study.byOrientation.S.solarDeltaPct < -5 && study.byOrientation.N.solarDeltaPct === 0, 'fins and shades count in the study');
  for (const [share, u, sc] of [[39.9, 2.1, 0.4], [40, 1.9, 0.32], [60, 1.9, 0.32], [60.1, 1.9, 0.25]]) { const b = S.glassNeeded(share); assert.equal(b.silver.u, u); assert.equal(b.silver.sc, sc); } assert.match(S.GLASS_RULE.edition, /2020/); assert.equal(S.GLASS_RULE.clause, '501.01');
  near(costPlan(p, D).wwr, g.share, 1, 'cost plan'); near(computeCarbonScorecard(p, D).geometry.wwrPct, g.share, 0.2, 'carbon card');
  const hours = 48, clim = { t: Array(hours).fill(34), time: Array.from({ length: hours }, (_, i) => `2025-07-0${1 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`), ghi: Array(hours).fill(400), dni: Array(hours).fill(500), dhi: Array(hours).fill(100), utc_offset_s: 14400, lon: 55 };
  const cool = (f) => simulate([{ m: make(f) }], clim, p, 25); assert.equal(cool({ v: 1, spec: { system: 'unitised', glass: 65 } }).buildings[0].wwr > 55, true); assert.ok(cool({ v: 1, spec: { system: 'punched', glass: 20 } }).cooling < cool({ v: 1, spec: { system: 'unitised', glass: 80 } }).cooling, 'less glass, less cooling'); assert.equal(cool(null).buildings[0].wwr, p.units.wwr);
}
assert.ok(walls > 100 && rooms > 200, `${walls} walls, ${rooms} rooms`);
console.log(`facade-everywhere: ok, ${designs} designs, ${walls} wall ends, ${rooms} rooms`);
