// T-030: Submission-standard drawing set — unit tests.
// Covers: exact 1 mm dimension accuracy (plot, overall building, grid bays, level datums & heights) in SVG & DXF A-DIMS,
// unit/room tags >= 2.5 mm, A1/A3 ISO 216 frames, blank title block fields staying blank + revision table,
// A-010 sheet list, A-020 area schedule parity with metrics.js, A-400 typical unit plans at 1:50/1:100,
// and multi-page PDF exact page count === sheets.length using vendored jsPDF.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/jspdf.umd.min.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildSheets, sheetSVG, sheetsDXF, paperConfig, resolveTitleBlock, areaScheduleData, measureSheetTextBoxes } = await import('../web/js/drawings.js');
const { exportSheetsPDF } = await import('../web/js/drawings-pdf.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: got ${a}, expected ${b}`); checks += 1; };

const project = newProject('T030 Synthetic Residence');
project.site.plot = [[0, 0], [100, 0], [100, 70], [0, 70]];
const bld = createBuilding([[15, 15], [57.5, 15], [57.5, 35.4], [15, 35.4]], {
  name: 'Block North',
  use: 'residential',
  floors: 6,
  ftf: 3.2,
});
const D = computeDesign(project, { id: 'opt1', name: 'Option 1', masses: [bld] });

const sheetsA3 = buildSheets(project, D, { altName: 'Option 1', paper: 'A3' });
const sheetsA1 = buildSheets(project, D, { altName: 'Option 1', paper: 'A1' });

// 1. Paper sizes A3 (420×297) and A1 (841×594)
{
  const p3 = paperConfig('A3'), p1 = paperConfig('A1');
  ok(p3.w === 420 && p3.h === 297, 'A3 is 420 × 297 mm');
  ok(p1.w === 841 && p1.h === 594, 'A1 is 841 × 594 mm');
  const svg3 = sheetSVG(sheetsA3[0]);
  const svg1 = sheetSVG(sheetsA1[0]);
  ok(svg3.includes('viewBox="0 0 420 297"') && svg3.includes('width="420mm" height="297mm"'), 'A3 SVG frame');
  ok(svg1.includes('viewBox="0 0 841 594"') && svg1.includes('width="841mm" height="594mm"'), 'A1 SVG frame');
}

// 2. Dimensions equal model geometry to 1 mm (plot, overall building, grid bays, elevations/sections) + DXF A-DIMS
{
  const site = sheetsA3.find((s) => s.num === 'A-100');
  const plotDims = site.views[0].prims.filter((p) => p.t === 'text' && p.dimKind === 'plot').map((p) => p.dimValue).sort((a, b) => a - b);
  ok(plotDims.length === 4, `site plan has 4 plot dimensions (got ${plotDims.length})`);
  near(plotDims[0], 70, 0.001, 'plot short edge 70.000 m');
  near(plotDims[2], 100, 0.001, 'plot long edge 100.000 m');

  const fp = sheetsA3.find((s) => s.num === 'A-110');
  const overallDims = fp.views[0].prims.filter((p) => p.t === 'text' && p.dimKind === 'building-overall').map((p) => p.dimValue).sort((a, b) => a - b);
  ok(overallDims.length === 2, `floor plan has 2 overall building dimensions (got ${overallDims.length})`);
  near(overallDims[0], 20.4, 0.001, 'building depth 20.400 m to 1 mm');
  near(overallDims[1], 42.5, 0.001, 'building width 42.500 m to 1 mm');

  const gridDims = fp.views[0].prims.filter((p) => p.t === 'text' && p.dimKind === 'grid-bay').map((p) => p.dimValue);
  ok(gridDims.length >= 4, `floor plan has grid bay dimensions (${gridDims.length})`);
  near(gridDims.reduce((t, v) => t + v, 0), 42.5 + 20.4, 0.01, 'grid bay dimensions sum to overall width + depth');

  const elev = sheetsA3.find((s) => s.num === 'A-200');
  const elevHeight = elev.views[0].prims.find((p) => p.t === 'text' && p.dimKind === 'overall-height');
  const elevStorey = elev.views[0].prims.find((p) => p.t === 'text' && p.dimKind === 'storey-height');
  const elevDatums = elev.views[0].prims.filter((p) => p.t === 'text' && p.dimKind === 'datum').map((p) => p.dimValue);
  ok(elevHeight && elevStorey, 'elevation has overall height and storey height dimensions');
  near(elevHeight.dimValue, 6 * 3.2, 0.001, 'elevation overall height = 19.200 m to 1 mm');
  near(elevStorey.dimValue, 3.2, 0.001, 'elevation storey height = 3.200 m to 1 mm');
  ok(elevDatums.includes(0) && elevDatums.some((h) => Math.abs(h - 19.2) < 0.001), 'elevation datums include 0 and +19.20 m');

  const sect = sheetsA3.find((s) => s.num === 'A-300');
  const sectHeight = sect.views[0].prims.find((p) => p.t === 'text' && p.dimKind === 'overall-height');
  near(sectHeight.dimValue, 19.2, 0.001, 'section overall height = 19.200 m to 1 mm');

  const dxf = sheetsDXF(sheetsA3);
  ok(dxf.includes('A-DIMS') && dxf.includes('42.50 m') && dxf.includes('20.40 m') && dxf.includes('19.20 m'), 'DXF writes real dimensions in metres on A-DIMS layer');
}

// 3. Unit and room tags readable (>= 2.5 mm on paper)
{
  const fp = sheetsA3.find((s) => s.num === 'A-110');
  const fpSvg = sheetSVG(fp);
  const unitTags = fp.views[0].prims.filter((p) => p.tagKind === 'unit');
  ok(unitTags.length > 0 && unitTags.every((t) => /^B1-L\d\d-U\d\d\d/.test(t.s) && t.size >= 2.5), 'unit ID tags present and >= 2.5 mm');
  const roomTags = fp.views[0].prims.filter((p) => p.tagKind === 'room');
  ok(roomTags.length > 0 && roomTags.every((t) => t.size >= 2.5), `room name/area tags present (${roomTags.length}) and >= 2.5 mm`);
  ok(fpSvg.includes('B1-L00-U001'), 'floor plan SVG renders unit code B1-L00-U001');
}

// 4. Title block & revision table: blank fields stay blank, never invented
{
  const tbDefault = resolveTitleBlock(sheetsA3[0]);
  ok(tbDefault.projectName === 'T030 Synthetic Residence', 'project name populated');
  ok(tbDefault.revision === '' && tbDefault.drawnBy === '' && tbDefault.checkedBy === '' && tbDefault.client === '',
    'unfilled title block fields stay blank, never invented');
  ok(tbDefault.status === 'Concept, not for construction', 'default status clearly states Concept, not for construction');
  const svgDefault = sheetSVG(sheetsA3[0]);
  ok(svgDefault.includes('REVISIONS') && svgDefault.includes('Drawing No.'), 'title block includes revision table and Drawing No.');

  const pCustom = JSON.parse(JSON.stringify(project));
  pCustom.titleBlock = {
    revision: 'P02',
    drawnBy: 'M. Architect',
    status: 'Pre-submission review',
    revisions: [{ rev: 'P01', date: '2026-12-01', desc: 'Initial concept', by: 'MA' }],
  };
  const shCustom = buildSheets(pCustom, D, { altName: 'Option 1', paper: 'A3' });
  const svgCustom = sheetSVG(shCustom[0]);
  ok(svgCustom.includes('P02') && svgCustom.includes('M. Architect') && svgCustom.includes('Initial concept'), 'filled title block & revision rows render verbatim');
}

// 5. New sheets: A-010 sheet list, A-020 area schedule (totals === metrics.js), A-400 typical unit plans (1:50 or 1:100)
{
  const sl = sheetsA3.find((s) => s.num === 'A-010');
  ok(sl && sl.extra.sheetListRows.length === sheetsA3.length, `A-010 lists all ${sheetsA3.length} sheets`);
  ok(sheetSVG(sl).includes('A-020') && sheetSVG(sl).includes('A-400'), 'A-010 SVG includes A-020 and A-400');

  const as = sheetsA3.find((s) => s.num === 'A-020');
  ok(!!as, 'A-020 area schedule sheet exists');
  const sched = areaScheduleData(D);
  near(sched.totals.gfa, D.gfa, 0.01, 'A-020 total GFA === metrics.js D.gfa');
  near(sched.totals.gia, D.gia, 0.01, 'A-020 total GIA === metrics.js D.gia');
  near(sched.totals.nia, D.nia, 0.01, 'A-020 total NIA === metrics.js D.nia');
  ok(sched.totals.units === D.units, `A-020 total homes (${sched.totals.units}) === D.units (${D.units})`);
  const rowGfaSum = sched.rows.reduce((t, r) => t + r.gfa, 0);
  const rowUnitsSum = sched.rows.reduce((t, r) => t + r.units, 0);
  near(rowGfaSum, D.gfa, 0.05, 'A-020 per-level GFA sums to D.gfa');
  ok(rowUnitsSum === D.units, `A-020 per-level homes sum (${rowUnitsSum}) === D.units (${D.units})`);
  ok(sheetSVG(as).includes('AREA &amp; ACCOMMODATION SCHEDULE') && sheetSVG(as).includes('TOTAL'), 'A-020 SVG renders schedule and TOTAL row');

  const a400 = sheetsA3.find((s) => s.num === 'A-400');
  ok(!!a400 && a400.views.length >= 1, `A-400 typical unit plans created (${a400?.views.length} unit types)`);
  ok(a400.views.every((v) => v.scale === 50 || v.scale === 100), `A-400 typical unit plans scaled at 1:50 or 1:100 (got ${a400.views.map((v) => v.scale)})`);
  const a400Svg = sheetSVG(a400);
  ok(a400Svg.includes('Typical '), 'A-400 SVG renders typical unit plan titles');
}

// 6. Multi-page PDF has exact 1 page per sheet (parse /Type /Page count)
{
  const countPdfPages = (bytes) => {
    const str = Buffer.from(bytes).toString('latin1');
    const matches = str.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? matches.length : 0;
  };
  const pdfA3 = await exportSheetsPDF(sheetsA3, { jsPDF: globalThis.jspdf.jsPDF });
  const pdfA1 = await exportSheetsPDF(sheetsA1, { jsPDF: globalThis.jspdf.jsPDF });
  ok(Buffer.from(pdfA3.slice(0, 5)).toString('ascii') === '%PDF-', 'A3 output has valid %PDF- header');
  ok(countPdfPages(pdfA3) === sheetsA3.length, `A3 PDF page count (${countPdfPages(pdfA3)}) === sheets.length (${sheetsA3.length})`);
  ok(countPdfPages(pdfA1) === sheetsA1.length, `A1 PDF page count (${countPdfPages(pdfA1)}) === sheets.length (${sheetsA1.length})`);
}

// 7. T-030 review layout legibility checks (floor-plan scale, zero text overlaps, title vs scale-bar clearance, elevation storey-dim suppression)
{
  // (a) Floor plan A-110 fits the 42.5 × 20.4 m building on A3 at 1:200 (not 1:500 for the whole 100 × 70 m plot)
  const fp = sheetsA3.find((s) => s.num === 'A-110');
  ok(fp.views[0].scale <= 200, `A-110 floor plan scales to 1:200 or larger (got 1:${fp.views[0].scale})`);

  // (b) No two text boxes overlap on any floor plan or typical unit plan sheet, and title never overlaps scale bar
  for (const sh of sheetsA3) {
    if (!sh.views.length) continue;
    const reports = measureSheetTextBoxes(sh);
    for (const r of reports) {
      ok(r.titleScaleOverlap === false, `${sh.num} (${r.title}): view title and scale bar do not overlap`);
      if (sh.num.startsWith('A-11') || sh.num.startsWith('A-40')) {
        ok(r.overlaps.length === 0, `${sh.num} (${r.title}): zero overlapping text boxes (found ${JSON.stringify(r.overlaps)})`);
      }
    }
  }

  // (c) Elevation at 1:500 suppresses crowded 3.20 m storey labels while keeping overall height & datums
  const elev = sheetsA3.find((s) => s.num === 'A-200');
  const elevSvg = sheetSVG(elev);
  if (elev.views[0].scale >= 500) {
    ok(!elevSvg.includes('>3.20 m<'), `A-200 at 1:${elev.views[0].scale} omits crowded 3.20 m storey labels`);
  }
  ok(elevSvg.includes('19.20 m') && elevSvg.includes('±0.00'), 'A-200 keeps overall height (19.20 m) and level datums');
}

console.log(`t030-drawing-set: ${checks} checks passed`);
