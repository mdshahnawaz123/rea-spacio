// Feature 3: 2D CAD (DXF) export for T-030 Drawing Sets (plans, dims, grids, room tags, sheet register & area schedule).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildSheets, sheetsDXF } = await import('../web/js/drawings.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

const project = newProject('T042 Drawing DXF');
project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
const b = createBuilding([[15, 15], [55, 15], [55, 35], [15, 35]], { name: 'Tower DXF', use: 'residential', floors: 4, ftf: 3.2 });
const D = computeDesign(project, { id: 'o1', name: 'Option DXF', masses: [b] });

const sheets = buildSheets(project, D, { altName: 'Option DXF', paper: 'A3' });
const dxf = sheetsDXF(sheets);

ok(dxf.startsWith('0\nSECTION\n2\nHEADER\n') && dxf.trim().endsWith('EOF'), 'valid R12 ASCII DXF structure');
ok(dxf.includes('$INSUNITS\n70\n6'), 'model units set to metres ($INSUNITS=6)');
for (const layer of ['A-WALL', 'S-GRID', 'A-DIMS', 'A-TEXT', 'A-TITLE', 'A-SCHEDULE']) {
  ok(dxf.includes(`\n${layer}\n`), `DXF contains CAD layer ${layer}`);
}
ok(dxf.includes('A-010 DRAWING REGISTER'), 'DXF includes Sheet Register (A-010)');
ok(dxf.includes('A-020 AREA & ACCOMMODATION SCHEDULE'), 'DXF includes Area Schedule (A-020)');
ok(dxf.includes('TOTAL'), 'Area Schedule includes TOTAL row');
ok(dxf.includes('A-100') && dxf.includes('A-110') && dxf.includes('A-200') && dxf.includes('A-300'), 'DXF includes site, floor plan, elevation & section views');
ok((dxf.match(/\nPOLYLINE\n/g) || []).length > 40, 'DXF contains rich CAD polyline geometry');
ok((dxf.match(/\nTEXT\n/g) || []).length > 30, 'DXF contains dimension, room tag, and schedule text entities');

console.log(`t042-drawing-set-dxf: ${checks} checks passed`);
