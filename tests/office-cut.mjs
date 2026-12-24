// An office cut at a floor does not gain net area by the cut, and the glass share leaves out walls against another building.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { pushWallOnFloors } = await import('../web/js/floor-range-footprint.js'), { OFFICE_DEFAULTS } = await import('../web/js/office-plan.js'), { defaultFacade, facadeGlass } = await import('../web/js/facade-system.js'), { facadeFloors } = await import('../web/js/parametric.js');
const p = newProject('v'); p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]]; p.site.frontEdges = [0];
const block = (id, x0, x1) => { const m = { id, name: id, use: 'office', base: 0, floors: 14, ftf: 4, officePlan: { ...OFFICE_DEFAULTS }, shapes: [{ outer: [[x0, 20], [x1, 20], [x1, 50], [x0, 50]], holes: [] }] }; m.facade = defaultFacade(m); return m; };
const design = (masses) => { p.alternatives = [{ id: 'a', name: 'A', masses }]; p.activeAlt = 'a'; return computeDesign(p, p.alternatives[0]); };
const share = (m) => facadeGlass(m, facadeFloors(m)).share, m = block('v', 20, 72), whole = design([m]), eff = whole.nia / whole.gfa, alone = share(m);
for (const depth of [-6, -2, 2]) for (const [from, through] of [[13, 13], [7, 13], [0, 3]]) {
  const D = design(pushWallOnFloors(m, from, through, 0, depth, null, () => 'w').parts); assert.ok(D.nia / D.gfa < eff + 0.03, `pushed ${depth} m on floors ${from} to ${through}: ${D.nia / D.gfa} of the floor is net, ${eff} before`);
}
const two = [block('l', 20, 46), block('r', 46, 72)]; design(two); for (const q of two) assert.ok(Math.abs(share(q) - alone) < 4, `two offices side by side keep their glass share: ${share(q)} and ${alone}`);
console.log('office-cut: ok');
