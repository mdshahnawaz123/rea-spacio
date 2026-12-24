// A planned house: the front and service doors of the facade stand where the plan has them, once, and every living room and
// bedroom has a window of the facade.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { defaultFacade } = await import('../web/js/facade-system.js'), { floorKit } = await import('../web/js/plan-geometry.js'), P = await import('../web/js/poly.js');
const mid = (o) => [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); let houses = 0;
for (const [w, d] of [[14, 16], [12, 16], [16, 14], [11, 18]]) for (const beds of [3, 4, 5]) for (const mirror of [false, true]) for (const front of [0, 2]) {
  const p = newProject('v'); p.site.plot = [[0, 0], [40, 0], [40, 45], [0, 45]]; p.site.frontEdges = [front];
  const m = { id: 'v', name: 'V', use: 'residential', base: 0, floors: 2, ftf: 3.6, wholeHome: true, homePlan: { beds, front, mirror }, shapes: [{ outer: [[8, 8], [8 + w, 8], [8 + w, 8 + d], [8, 8 + d]], holes: [] }] }; m.facade = defaultFacade(m);
  p.alternatives = [{ id: 'a', name: 'A', masses: [m] }]; p.activeAlt = 'a'; const x = computeDesign(p, p.alternatives[0]).masses[0]; if (!x.layout.housePlan.ok) continue; houses++;
  const at = `${w} x ${d}, ${beds} bedrooms, mirror ${mirror}, front ${front}`;
  for (const k of [0, 1]) {
    const u = x.floorData[k].layout.planUnits[0], kit = floorKit(x, k, p), outside = kit.doors.filter((v) => v.kind === 'facade' || v.kind === 'entrance'), asked = u.doors.filter((v) => v.kind === 'entry');
    assert.equal(outside.length, asked.length, `${at}: each outside door once on floor ${k}`);
    for (const v of asked) assert.ok(outside.some((o) => far(mid(o), mid(v)) < 0.7), `${at}: door where the plan has it`);
    for (const r of u.rooms) if (['living', 'bedroom', 'majlis', 'family'].includes(r.kind)) { const near = P.offset(r.shape, 0.5); assert.ok(kit.windows.some((v) => P.inRegion(mid(v), near)), `${at}: ${r.label} on floor ${k} has a window`); }
  }
}
assert.ok(houses >= 20, `enough houses planned: ${houses}`);
console.log('house-facade: ok,', houses, 'houses');
