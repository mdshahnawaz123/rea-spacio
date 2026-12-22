// A-400 typical unit plans on turned plots: square to the sheet, north arrow turned with the plan, furniture inside
// the walls, every room named with its area, and no tag wider than its room or on top of another.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildSheets, sheetSVG, measureSheetTextBoxes } = await import('../web/js/drawings.js');
const { roomsForUnit } = await import('../web/js/apartment-rooms.js');
const P = await import('../web/js/poly.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

const SHAPES = {
  slab: [[10, 20], [70, 20], [70, 38], [10, 38]],
  L: [[10, 10], [70, 10], [70, 28], [28, 28], [28, 60], [10, 60]],
  U: [[10, 10], [74, 10], [74, 60], [56, 60], [56, 28], [28, 28], [28, 60], [10, 60]],
  tower: [[20, 20], [50, 20], [50, 50], [20, 50]],
};
const area = (ring) => P.regionArea([{ outer: P.ccw(ring), holes: [] }]);

for (const [name, ring] of Object.entries(SHAPES)) for (const deg of [0, 30, 57]) {
  const tag = `${name} at ${deg}°`;
  const turned = (p) => P.rot(p, [40, 40], (deg * Math.PI) / 180);
  const project = newProject(tag);
  project.site.plot = [[0, 0], [84, 0], [84, 70], [0, 70]].map(turned);
  project.units.mix = { studio: { share: 10, area: 40 }, b1: { share: 30, area: 68 }, b2: { share: 35, area: 108 }, b3: { share: 15, area: 135 }, b4: { share: 10, area: 170 } };
  const D = computeDesign(project, { id: 'o', name: 'S', masses: [createBuilding(ring.map(turned), { name: 'Block', use: 'residential', floors: name === 'tower' ? 12 : 3, ftf: 3.2 })] });
  const sheets = buildSheets(project, D, { paper: 'A3' }).filter((s) => s.extra.unitPlans);
  ok(sheets.length > 0, `${tag}: has unit plan sheets`);
  for (const sh of sheets) {
    const measured = measureSheetTextBoxes(sh);
    sh.views.forEach((v, i) => {
      const where = `${tag}, ${v.title.split(' (')[0]}`;
      ok(measured[i].overlaps.length === 0, `${where}: no overlapping text ${JSON.stringify(measured[i].overlaps)}`);
      ok((measured[i].tagsOutsideRoom || []).length === 0, `${where}: room tags inside their rooms ${measured[i].tagsOutsideRoom}`);
      // every room has both its name and its area on the sheet
      const rooms = v.prims.filter((p) => p.tagKind === 'room-tag' || p.tagKind === 'room');
      const svg = sheetSVG({ ...sh, views: [v] });
      ok(rooms.length > 0, `${where}: has rooms`);
      for (const r of rooms) ok(r.s.split(' ').every((w) => svg.includes(w)), `${where}: ${r.s} is named on the sheet`);
      const areas = (svg.match(/>[\d,.]+ m²</g) || []).length;
      ok(areas >= rooms.length, `${where}: every room has its area (${areas} of ${rooms.length})`);
      const outline = v.prims.filter((p) => p.cls === 'outline').map((p) => ({ outer: P.ccw(p.pts), holes: [] }));
      for (const f of v.prims.filter((p) => (p.cls === 'furn' || p.cls === 'furnClr') && p.closed)) {
        ok(P.regionArea(P.intersect([{ outer: P.ccw(f.pts), holes: [] }], outline)) >= 0.98 * area(f.pts), `${where}: ${f.cls} inside the home`);
      }
      // square to the sheet: most of the outline's length runs across or up the page
      let square = 0, total = 0;
      for (const s of outline) s.outer.forEach((p, k) => {
        const q = s.outer[(k + 1) % s.outer.length], dx = Math.abs(q[0] - p[0]), dy = Math.abs(q[1] - p[1]), len = Math.hypot(dx, dy);
        total += len; if (Math.min(dx, dy) < 0.02 * len) square += len;
      });
      ok(square > 0.6 * total, `${where}: drawn square to the sheet (${Math.round((100 * square) / total)}%)`);
      // the north arrow is turned by what the plan was turned
      const arrow = svg.match(/<g( transform="rotate\(([-\d.]+) [^"]*\)")?><path d="M[^"]*" fill="#111"\/><text[^>]*>N</);
      const shown = arrow?.[2] ? Number(arrow[2]) : 0, off = ((shown - (v.north * 180) / Math.PI) % 360);
      ok(arrow && Math.abs(off) < 0.1, `${where}: north arrow matches the plan`);
    });
  }
}

// A home with a shallow notch is not set out across its bounding rectangle: no room is left as a sliver.
const notched = { type: 'b3', area: 0, shape: [{ outer: [[0, 0], [16, 0], [16, 7.5], [3, 7.5], [3, 0.5], [0, 0.5]], holes: [] }] };
notched.area = P.regionArea(notched.shape);
const out = roomsForUnit(notched, [{ outer: [[0, -2], [19, -2], [19, 0], [0, 0]], holes: [] }]);
ok(out.rooms.length >= 6 && out.rooms.every((r) => P.regionArea(P.offset(P.offset(r.shape, -0.5), 0.5)) >= 1), 'notched home: every room is at least 1 m wide');

console.log(`unit-plan-rooms: ${checks} checks passed`);
