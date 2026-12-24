// The figures of a facade are the same wherever they are shown: glass share in the facade study, the Al Sa'fat table, carbon
// and the cost plan; balconies in the area table, the schedule and Excel, never in GFA or in the area prices apply to.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis; globalThis.window = globalThis; for (const f of ['clipper.js', 'xlsx.full.min.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/' + f, import.meta.url), 'utf8'));
const X = globalThis.XLSX, { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { startFacades } = await import('../web/js/facade-marks.js'), { glassOf, buildingParts } = await import('../web/js/parametric.js');
const { glassTable } = await import('../web/js/al-safat.js'), { computeCarbonScorecard } = await import('../web/js/carbon-scorecard.js'), { costPlan } = await import('../web/js/submission.js'), { buildingSchedule } = await import('../web/js/schedule.js'), { toXLSX } = await import('../web/js/exports.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} and ${b}`), box = (x, y, w, d) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];
const p = newProject('Facade figures'); p.site.plot = [[0, 0], [120, 0], [120, 70], [0, 70]]; p.site.frontEdges = [0];
const make = (system) => startFacades([{ id: 'homes', name: 'Homes', use: 'residential', floors: 6, ftf: 3.4, base: 0, shapes: box(10, 12, 48, 18) }, { id: 'work', name: 'Work', use: 'office', officePlan: { v: 1 }, floors: 7, ftf: 4, base: 0, shapes: box(74, 12, 36, 27) }]).map((m) => (m.id === 'homes' && system ? { ...m, facade: { v: 1, spec: { system } } } : m));
const none = computeDesign(p, { id: 'n', masses: make('punched') });
for (const system of ['french', 'bands', 'loggia', 'punched']) {
  const D = computeDesign(p, { id: 'a', masses: make(system) }), g = D.masses.map((x) => glassOf(x.m)), glass = g.reduce((t, q) => t + q.glass, 0), wall = g.reduce((t, q) => t + q.area, 0), c = computeCarbonScorecard(p, D).geometry, cost = costPlan(p, D);
  glassTable(p, D).forEach((r, i) => near(r.share, g[i].share, 0.2, `${system}: Al Sa'fat and the panel`));
  near(c.totalGlazedArea, glass, 1, `${system}: glass in the carbon figures`); near(c.totalFacadeArea, wall, 1, 'facade in the carbon figures'); near(cost.rows.find((r) => r.key === 'windows').quantity, glass, 1, 'glass in the cost plan'); near(cost.facadeArea, wall, 1, 'facade in the cost plan');
  // balconies: not in GFA or in the priced area, and said where they are
  near(D.gfa, none.gfa, 1e-6, 'GFA does not change with balconies'); near(D.nia, none.nia, 1e-6, 'nor does the area inside'); near(D.areas.gfa, D.gfa, 1e-6, 'one GFA');
  const parts = buildingParts(D.masses[0].m), out = parts.balconies.reduce((t, b) => t + b.w * b.d, 0); near(D.areas.balconies, out, 1e-6, 'balconies outside the walls'); near(D.areas.bua, none.areas.bua + out, 1e-6, 'built-up area holds them'); near(D.areas.sellable, D.areas.inside + out, 1e-6, 'sellable area holds them');
  if (system === 'loggia') { assert.equal(out, 0); assert.ok(D.areas.recessed > 50); assert.ok(D.areas.notes.some((n) => /cut into the building/.test(n))); assert.ok(!D.areas.notes.some((n) => /No balconies/.test(n)), 'recessed balconies are part of the design'); } else assert.equal(D.areas.recessed, undefined);
  const row = buildingSchedule(D).rows.find((r) => r.id === 'homes'); assert.equal(row.windows, parts.windows.length, 'windows in the schedule'); assert.equal(row.balconies, parts.balconies.length, 'balconies in the schedule');
  const file = await toXLSX(p, D, 'A'), wb = X.read(file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : file, { type: 'array' }), units = X.utils.sheet_to_json(wb.Sheets.Units, { header: 1 }).slice(1), sum = (i) => units.reduce((t, r) => t + (Number(r[i]) || 0), 0);
  near(sum(5), out, 0.02 * out + 0.5, `${system}: balconies of the homes in Excel`); near(sum(4), D.masses[0].nia, 1, 'homes in Excel');
}
// a balcony over the neighbour's land is reported; walls without one, or well inside, are not
{
  const q = structuredClone(p); q.brief = { ...q.brief, setback_front: 0, setback_side: 0, setback_rear: 0 }; const m = make('french')[0], rule = (D) => D.checks.find((c) => c.rule === 'Balconies stay inside the plot');
  assert.equal(rule(computeDesign(q, { id: 'i', masses: [m] })), undefined); m.shapes = box(0, 12, 48, 18); const D = computeDesign(q, { id: 'o', masses: [m] }); assert.equal(rule(D).ok, false); assert.match(rule(D).value, /1\.8 m/);
  m.facade = { v: 1, spec: { system: 'french' }, dir: { W: { balcony: 'none' } } }; assert.equal(rule(computeDesign(q, { id: 'w', masses: [m] })), undefined, 'the wall at the plot line has none'); m.facade = { v: 1, spec: { system: 'loggia' } }; assert.equal(rule(computeDesign(q, { id: 'l', masses: [m] })), undefined);
}
console.log('facade-figures: ok');
