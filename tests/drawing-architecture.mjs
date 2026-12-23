// The drawing set reads as architecture: walls with thickness and openings, stairs, lifts, grid bubbles, sections with
// slabs and flights instead of solid blocks, numbered bays, no failure stamps on sheets, a north-up report plan, and DXF
// text that reads right. Works with and without the door, window, stair and lift data of the room and core planners.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis; globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildable, plotArea } = await import('../web/js/sitecalc.js');
const { generateAll } = await import('../web/js/generate.js');
const { buildSheets, sheetSVG, sheetsDXF, measureSheetTextBoxes, roomCheckRow } = await import('../web/js/drawings.js');
const { floorKit, cutSpans } = await import('../web/js/plan-geometry.js');
const { dxfText } = await import('../web/js/dxf.js');
const { buildReport } = await import('../web/js/client-report.js');
const P = await import('../web/js/poly.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n += 1; };

const make = (name, plot, brief, kind) => {
  const p = newProject(name); p.site.plot = plot; Object.assign(p.brief, brief);
  const o = generateAll({ B: buildable(p.site, p.brief).region, plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0 }, [kind])[0], alt = { id: 'a', name: o.name, masses: o.masses };
  p.alternatives = [alt]; p.activeAlt = 'a';
  return { p, alt, D: computeDesign(p, alt) };
};
const cases = [
  make('Odd plot', [[0, 0], [64, 5], [72, 37], [45, 34], [39, 63], [5, 55]], { max_far: 2.6, max_height: 40, target_gfa: 8000 }, 'slabs'),
  make('Small tower', [[0, 0], [30, 0], [30, 30], [0, 30]], { max_far: 6, max_height: 60, max_coverage: 70, target_gfa: 5000 }, 'point_tower'),
];
for (const { p, alt, D } of cases) {
  const sheets = buildSheets(p, D, { altName: alt.name, paper: 'A3' }), svg = sheets.map(sheetSVG), num = (q) => sheets.filter((s) => s.num.startsWith(q)), at = (s) => svg[sheets.indexOf(s)];
  ok(!svg.join('').includes('FIT FAIL') && !sheets.some((s) => s.views.some((v) => v.prims.some((q) => q.cls === 'roomFail'))), `${p.name}: no failure stamped on a sheet`);
  ok(at(sheets[0]).includes('Room sizes and furniture') || roomCheckRow(D, sheets[0].extra.roomChecks)?.status !== 'fail', `${p.name}: the room result is in the checks list instead`);
  ok(new Set(sheets.map((s) => s.num)).size === sheets.length, `${p.name}: every sheet number once`);

  // floor plans
  const plan = num('A-11').at(-1), v = plan.views[0], has = (c) => v.prims.filter((q) => q.cls === c);
  for (const c of ['wallExt', 'wallParty', 'wallInt', 'wallCore', 'door', 'doorArc', 'win', 'stair', 'stairArrow', 'lift', 'riser', 'furn', 'column', 'gridBubble']) ok(has(c).length > 0, `${p.name}: floor plan has ${c}`);
  const letters = v.prims.filter((q) => q.dimKind === 'grid-label'); ok(letters.length === has('gridBubble').length, `${p.name}: every bubble is lettered`);
  const box = v.bbox, inBox = (q) => q[0] >= box.x0 - 1e-6 && q[0] <= box.x1 + 1e-6 && q[1] >= box.y0 - 1e-6 && q[1] <= box.y1 + 1e-6;
  ok(v.prims.filter((q) => q.cls === 'plot' || q.cls === 'setback').every((q) => q.pts.every(inBox)), `${p.name}: plot and setback lines stay in the frame`);
  for (const s of sheets) for (const r of measureSheetTextBoxes(s)) ok(!/^A-(11|40)/.test(s.num) || r.overlaps.length === 0, `${p.name} ${s.num}: no overlapping labels ${JSON.stringify(r.overlaps)}`);

  // geometry behind it: walls stand inside the building, every home can be entered, windows are on the outside wall
  const x = [...D.masses].sort((a, b) => b.units - a.units)[0], kit = floorKit(x, 0, p), F = x.m.shapes;
  for (const k of Object.keys(kit.walls)) ok(P.regionArea(P.difference(kit.walls[k], P.offset(F, 0.01))) < 0.05, `${p.name}: ${k} walls inside the outline`);
  ok(kit.doors.filter((d) => d.kind === 'entrance').length === kit.homes.length, `${p.name}: one front door per home`);
  ok(kit.windows.every((w) => Math.min(...F.map((s) => P.ringDist([(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], s.outer))) < 0.05), `${p.name}: windows on the outside wall`);
  ok(kit.cores.reduce((t, c) => t + c.stairs.length, 0) >= 2, `${p.name}: two stairs drawn`);
  for (const c of kit.cores) for (const q of [...c.stairs, ...c.lifts]) ok(P.regionArea(P.difference([{ outer: P.ccw(q.ring), holes: [] }], [c.shape])) < 0.05, `${p.name}: stairs and lifts inside their core`);

  // sections: thin cut material, no solid block, slabs, basement, level names
  for (const s of num('A-3')) for (const w of s.views) {
    const cut = w.prims.filter((q) => q.cls === 'cut' && q.t === 'poly'), body = w.prims.filter((q) => q.cls === 'sectRoom');
    ok(body.length > 0 && cut.length > 20 && cut.every((q) => { const b = P.bbox(q.pts); return Math.min(b.w, b.h) < 2.2 || P.ringArea(q.pts) < 0.5 * b.w * b.h; }), `${p.name}: ${w.title} is cut through walls and slabs, not a block ${JSON.stringify(cut.map((q) => P.bbox(q.pts)).filter((b) => Math.min(b.w, b.h) >= 2.2).slice(0, 3))}`);
    ok(cut.reduce((t, q) => t + P.ringArea(q.pts), 0) < 0.35 * body.reduce((t, q) => t + P.ringArea(q.pts), 0), `${p.name}: ${w.title} is mostly open rooms`);
    ok(w.prims.some((q) => q.cls === 'sectSeen' || q.cls === 'sectLine'), `${p.name}: ${w.title} shows the stair or shaft`);
    const names = w.prims.filter((q) => q.dimKind === 'datum').map((q) => q.s); ok(names.some((q) => q.startsWith('Roof')) && names.some((q) => q.startsWith('Level 1')) && (!Number.isFinite(D.parking.basements) || !D.parking.basements || names.some((q) => q.startsWith('B1'))), `${p.name}: levels are named ${names}`);
  }
  // elevations: ground, outline in the heaviest line, windows
  for (const s of num('A-2')) for (const w of s.views) ok(['ground', 'elevOut', 'win', 'plotLine'].every((c) => w.prims.some((q) => q.cls === c)), `${p.name}: ${w.title} has ground, outline and windows`);
  // basement: every counted bay numbered, aisles measured, the way down shown
  const park = sheets.find((s) => s.num === 'A-101');
  if (park) { const q = park.views[0].prims, bays = q.filter((t) => t.tagKind === 'bay'); ok(!bays.length || bays.length === D.parking.layout.bays.length, `${p.name}: every bay numbered`); ok(q.some((t) => t.dimKind === 'aisle') && q.some((t) => t.dimKind === 'ramp' && /^RAMP DOWN/.test(t.s)) && q.some((t) => t.cls === 'gridBubble'), `${p.name}: aisle widths, ramp direction and grid`); }

  // DXF: plain ASCII file, no mis-read letters, text styled
  const dxf = sheetsDXF(sheets);
  ok(/^[\x00-\x7f]*$/.test(dxf) && dxf.includes('\\U+00B2') && dxf.includes('\n3\narial.ttf\n'), `${p.name}: DXF text is plain with CAD escapes`);

  // report: north up, same way round as the drawings, rooms named
  const page = buildReport(p, [{ alt, D }], { hideFinance: true }).pages.find((q) => q.includes('Typical floor'));
  ok(/>N<\/text>/.test(page) && page.includes('scale 1:') && />Living</.test(page) && />Bed/.test(page), `${p.name}: report plan has north, scale and rooms`);
}
ok(dxfText('96.7 m² · Café 2.5 × 5 ±0') === '96.7 m\\U+00B2 - Caf\\U+00E9 2.5 x 5 %%p0', 'DXF text for square metres, dots and accents');
const spans = cutSpans([{ outer: [[0, 0], [10, 0], [10, 4], [0, 4]], holes: [[[4, 1], [4, 3], [6, 3], [6, 1]]] }], [5, 2], [1, 0]);
ok(spans.length === 2 && Math.abs(spans[0][1] - 4) < 1e-9 && Math.abs(spans[1][0] - 6) < 1e-9, 'a cut stops at a hole');
console.log(`drawing-architecture: ${n} checks passed`);
