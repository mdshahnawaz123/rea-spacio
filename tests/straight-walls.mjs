/** Flats have square corners: no wedges, no stepped walls, no slivers, on every common plate shape and turned plates. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const R = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const plates = {
  slab: [R(0, 0, 72, 20)], short: [R(0, 0, 40, 20)], L: [[[0, 0], [70, 0], [70, 20], [20, 20], [20, 60], [0, 60]]],
  U: [[[0, 0], [70, 0], [70, 50], [50, 50], [50, 20], [20, 20], [20, 50], [0, 50]]], T: [[[0, 40], [0, 20], [25, 20], [25, 0], [45, 0], [45, 20], [70, 20], [70, 40]]],
  block: [R(0, 0, 40, 28)], court: [R(0, 0, 70, 60), R(20, 20, 30, 20)],
};
for (const [name, [outer, hole]] of Object.entries(plates)) for (const turn of [0, 0.5]) {
  const p = newProject(name), rot = (r) => r.map((q) => P.rot(q, [0, 0], turn));
  p.site.plot = R(-150, -150, 500, 500);
  const D = computeDesign(p, { masses: [{ id: 'a', name, use: 'residential', base: 0, floors: 8, ftf: 3.2, shapes: [{ outer: rot(outer), holes: hole ? [rot(hole).reverse()] : [] }] }] }, {}), L = D.masses[0].layout;
  const tag = `${name} turned ${turn}`;
  let straight = 0, all = 0;
  for (const u of L.units) {
    assert.ok(u.area > 30, `${tag}: a home of ${u.area.toFixed(0)} m²`);
    { const parts = u.shape.map((s) => P.shapeArea(s)).sort((a, b) => b - a); assert.ok(parts.slice(1).every((a) => a < 0.05), `${tag}: a home is one piece (${parts.map((a) => a.toFixed(3))})`); }
    for (const { outer: o } of u.shape) o.forEach((a, i) => {
      const b = o[(i + 1) % o.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) return;
      const off = Math.abs(((Math.atan2(b[1] - a[1], b[0] - a[0]) - turn) / (Math.PI / 2) % 1 + 1.5) % 1 - 0.5) * 90;
      all += len; if (off < 1.5) straight += len;
    });
  }
  assert.ok(straight / all > 0.975, `${tag}: ${(100 * straight / all).toFixed(1)}% of the walls are square`);
  assert.equal(L.homesWithoutCorridorDoor.length, 0, `${tag}: every home opens off the corridor`);
  const sum = L.units.reduce((t, u) => t + u.area, 0), joined = P.regionArea(P.unionAll(L.units.map((u) => u.shape)));
  assert.ok(Math.abs(sum - joined) < 0.5, `${tag}: homes do not overlap`);
}
console.log('straight-walls.mjs: ALL PASSED');
