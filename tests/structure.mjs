// Structural column-grid screen (web/js/structure.js) and its check rows.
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
const S = await import('../web/js/structure.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const project = newProject('Structure');
project.site.plot = [[0, 0], [300, 0], [300, 300], [0, 300]];
const B = (ring, floors, extra = {}) => ({ ...createBuilding(ring, { name: extra.name || 'B', use: extra.use || 'residential', floors, ftf: 3.2 }), ...extra });
const sq = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];

// 1. plate grid by hand: 72 x 21 m with a 9 m limit -> 8 bays of 9.0 m by 3 bays of 7.0 m, 9 x 4 columns
{
  const g = S.plateGrid([{ outer: sq(72, 21), holes: [] }], 9);
  ok(g.nx === 8 && g.ny === 3, `bays ${g.nx} x ${g.ny}`);
  ok(Math.abs(g.spans[0] - 9) < 1e-6 && Math.abs(g.spans[1] - 7) < 1e-6, `spans ${g.spans}`);
  ok(g.columns.length === 36 && g.dropped === 0 && !g.irregular, `${g.columns.length} columns, regular`);
  const pt = S.plateGrid([{ outer: sq(72, 21), holes: [] }], 13);
  ok(pt.nx === 6 && pt.ny === 2 && Math.max(...pt.spans) <= 13, 'a 13 m (post-tensioned) limit needs fewer bays');
  // rotation does not change the grid
  const a = 0.35, rot = sq(72, 21).map((p) => P.rot(p, [36, 10.5], a));
  const gr = S.plateGrid([{ outer: rot, holes: [] }], 9);
  ok(gr.nx === 8 && gr.ny === 3 && gr.columns.length === 36, 'rotated plate: same grid');
}
// 2. an L-shaped plate: grid points outside the plate are dropped and the plate is flagged irregular
{
  const Lr = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 50], [0, 50]], LF = [{ outer: Lr, holes: [] }];
  const g = S.plateGrid(LF, 9);
  ok(g.irregular && g.dropped > 0, `L plate: ${g.dropped} grid points outside, irregular`);
  ok(g.columns.every((c) => P.inRegion(c, LF) || P.ringDist(c, Lr) < 0.3), 'columns kept are inside the plate or on its edge');
}
// 3. in a design: rows present, values match the screen; the rule set's max_span changes the grid
{
  const D = computeDesign(project, { id: 'a', name: 'A', masses: [B(sq(72, 21), 8, { name: 'Slab' })] });
  const scr = S.structureScreen(D, project);
  ok(scr.buildings.length === 1 && scr.buildings[0].maxSpan === 9, 'default limit 9 m (RC flat slab)');
  const rows = runChecks(project, D).filter((r) => r.group === 'Structure');
  ok(rows.length === 4, `${rows.length} structure rows`);
  const span = rows.find((r) => r.rule === 'Column grid within the span limit');
  ok(span.status === 'ok' && span.note.includes('Concrete Centre'), 'span row passes and names its source');
  const inHomes = rows.find((r) => r.rule === 'Columns clear of the homes');
  ok(inHomes.status !== 'na' && /inside homes|none/.test(inHomes.value), `columns in homes: ${inHomes.value}`);
  ok(scr.buildings[0].columnsInHomes === (inHomes.value === 'none' ? 0 : parseInt(inHomes.value, 10)), 'row matches the screen');
  const p2 = { ...project, rules: { ...project.rules, max_span: 13 } };
  const s13 = S.structureScreen(computeDesign(p2, { id: 'a', name: 'A', masses: [B(sq(72, 21), 8, { name: 'Slab' })] }), p2);
  ok(s13.buildings[0].grid.nx < scr.buildings[0].grid.nx, 'max_span 13 m: fewer bays');
}
// 4. a tower on a podium: the tower's own grid does not land on the podium grid -> transfer flagged
{
  const pod = B(sq(64, 40), 2, { name: 'Podium', use: 'retail' });
  const top = pod.base + pod.floors * pod.ftf;
  const tower = B(sq(27, 27, 18.5, 6.5), 20, { name: 'Tower', base: top });
  const D = computeDesign(project, { id: 'a', name: 'A', masses: [pod, tower] });
  const scr = S.structureScreen(D, project);
  const t = scr.buildings.find((b) => b.name === 'Tower');
  ok(t && t.transfer && t.transfer.below === 'Podium', 'tower stands on the podium');
  ok(t.transfer.columns > 0 && t.transfer.notLanding > 0, `${t.transfer.notLanding}/${t.transfer.columns} tower columns miss the podium grid`);
  const row = runChecks(project, D).find((r) => r.rule === 'Tower columns land on the building below');
  ok(row.status === 'fail' && row.value.includes('Podium'), `row: ${row.value}`);
  // the same footprint stacked exactly: every column lands
  const pod2 = B(sq(27, 27, 18.5, 6.5), 2, { name: 'Base' });
  const tower2 = B(sq(27, 27, 18.5, 6.5), 10, { name: 'Upper', base: pod2.base + pod2.floors * pod2.ftf });
  const s2 = S.structureScreen(computeDesign(project, { id: 'b', name: 'B', masses: [pod2, tower2] }), project);
  const u = s2.buildings.find((b) => b.name === 'Upper');
  ok(u.transfer && u.transfer.notLanding === 0, 'stacked on the same footprint: no transfer');
}
console.log(`structure: ${checks} checks passed`);
