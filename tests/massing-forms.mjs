/** Designed forms: names read off the shape, real courts, stacked cores and plates, safety before value, no double options. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { buildable, plotArea, plotRegion } = await import('../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts, formName } = await import('../web/js/generate.js');
const { sameBuilding } = await import('../web/js/massing-forms.js');
const { makeOptions } = await import('../web/js/quick-options.js');
const box = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const make = (plot, far, floors, cover, shops = 0) => {
  const p = newProject('t'); p.site.plot = plot; p.site.frontEdges = [0];
  Object.assign(p.brief, { max_far: far, target_gfa: far * P.ringArea(plot), max_floors: floors, max_height: floors * 3.7, max_coverage: cover, setback_front: 5, setback_side: 4, setback_rear: 4, res_share: 100 - shops, retail_share: shops, podium_floors: 1 });
  return { p, ctx: { B: buildable(p.site, p.brief).region, plot: plotRegion(p.site), plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0 } };
};
const odd = [[0, 0], [64, 5], [72, 37], [45, 34], [39, 63], [5, 55]];
const CASES = [make(box(70, 60), 3, 10, 45), make(odd, 3, 12, 50), make(box(30, 30), 7, 25, 65), make(box(110, 80), 3.4, 25, 50, 15), make([[0, 0], [100, 0], [80, 60], [15, 60]], 3.5, 15, 50), make(box(150, 120), 2.5, 12, 40), make(box(90, 60), 6, 30, 60, 10)];
const top = (m) => m.base + m.floors * m.ftf, seen = new Set();
for (const { ctx } of CASES) for (const o of generateAll(ctx)) {
  if (!o.masses.length) { assert.ok(o.notes.length, `${o.kind}: says why it is missing`); continue; }
  seen.add(o.name);
  const homes = o.masses.filter((m) => m.use !== 'retail'), ground = o.masses.filter((m) => m.base < 0.01), high = Math.max(...o.masses.map(top));
  const gfa = o.masses.reduce((t, m) => t + P.regionArea(m.shapes) * m.floors, 0), allowed = ctx.brief.max_far * ctx.plotArea;
  assert.ok(gfa <= allowed * 1.001, `${o.name}: inside the floor area`);
  for (const m of o.masses) {
    assert.ok(P.regionArea(P.difference(m.shapes, P.offset(ctx.B, 0.05))) < 0.5, `${o.name}: inside the setbacks`);
    if (m.base > 0.01) assert.ok(o.masses.some((x) => Math.abs(top(x) - m.base) < 0.06 && P.regionArea(P.difference(m.shapes, P.offset(x.shapes, 0.05))) < 0.5), `${o.name}: every upper part stands wholly on the one below`);
  }
  const longest = Math.max(...homes.filter((m) => top(m) > high - 0.1).map((m) => P.mrr(P.regionPts(m.shapes)).w));
  if (/tower/i.test(o.name)) assert.ok(high >= 1.1 * longest, `${o.name}: is higher than it is long`);
  if (/plaza/.test(o.name)) assert.ok(P.bbox(P.regionPts(ground.flatMap((m) => m.shapes))).y0 >= 14.9, `${o.name}: has open ground on the road side`);
  if (/Parallel|Twin|Two/.test(o.name)) assert.ok(homes.length >= 2, `${o.name}: is more than one building`);
  if (/podium/i.test(o.name)) assert.ok(P.regionArea(P.unionAll(ground.map((m) => m.shapes))) > 1.15 * P.regionArea(P.unionAll(homes.map((m) => m.shapes))), `${o.name}: leaves a roof terrace on the podium`);
  if (/stepped/i.test(o.name)) assert.ok(new Set(homes.map(top)).size > 1, `${o.name}: has more than one height`);
  if (o.kind === 'courtyard') for (const m of homes) assert.ok(P.regionArea(P.offset(m.shapes[0].holes.map((h) => ({ outer: P.ccw(h), holes: [] })), -Math.max(5, 0.2 * high) + 0.1)) > 0, 'a court is a garden, not a light well');
}
for (const want of ['Podium + tower', 'Parallel slabs, stepped', 'L-block, stepped', 'Twin towers + garden building', 'U-block on a podium garden']) assert.ok(seen.has(want), `${want} is offered on one of the plots (${[...seen].join(', ')})`);
// a slab drawn as one block is not called parallel, a low cube is not called a tower
const m = (w, d, floors) => [{ use: 'residential', floors, ftf: 3.2, base: 0, shapes: P.rect(0, 0, w, d) }];
assert.equal(formName('slabs', m(60, 20, 8)), 'Single slab');
assert.equal(formName('point_tower', m(40, 32, 9)), 'Compact block');
assert.equal(formName('point_tower', m(30, 28, 25)), 'Point tower');

// the choice: safety before value, every safety failure said, no building twice, no hidden helper left on the options
const failing = (o) => o.D.checks.filter((c) => c.status === 'fail' && ['Fire & escape', 'Vertical access', 'Accessibility'].includes(c.group)).length;
for (const { p } of [CASES[0], CASES[1], CASES[2]]) {
  const o = await makeOptions(p, 'homes');
  assert.ok(o.length >= (p === CASES[2].p ? 1 : 2));      // a plot that holds one box gets one option, not the same box twice
  const bad = o.map((x) => x.fails.length * 100 + failing(x) * 1), order = o.map((x) => (x.fails.length ? 2 : failing(x) ? 1 : 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), `an option that passes comes first (${bad})`);
  for (const x of o) assert.equal(/still to solve/.test(x.reason), failing(x) > 0, x.reason);
  o.forEach((x, i) => o.slice(i + 1).forEach((y) => assert.ok(!sameBuilding(x, y), `${x.name} and ${y.name} are different buildings`)));
  structuredClone(o);
}
{ // the one with more to sell never beats a safe one
  const { ctx } = CASES[0], opt = (kind, w, nia, checks) => ({ kind, name: kind, masses: m(w, 20, 8), D: { gfa: 12600, footprint: w * 20, nia, units: 100, mix: { b1: 100 }, parking: { basements: 1, provided: 1, required: 1 }, checks } });
  const got = selectThreeConcepts([opt('slabs', 60, 12000, [{ group: 'Fire & escape', rule: 'Dead-end corridor', value: '30 m', status: 'fail' }]), opt('l_block', 50, 9000, []), opt('u_block', 40, 9900, [])], ctx);
  assert.deepEqual(got.map((o) => o.kind), ['u_block', 'l_block', 'slabs']);
}
console.log('massing-forms.mjs: ALL PASSED');
