// The explanation of a figure must add up to the figure the app shows, for every design; and never fill a gap with a number.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
globalThis.self = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { computeDesign } = await import('../web/js/metrics.js'), { newProject } = await import('../web/js/model.js'), { explainFigure, assumedInputs, FIGURES } = await import('../web/js/figure-proof.js');
const newMass = (o) => ({ id: o.name, kind: 'bar', base: 0, ...o });
const sum = (l) => l.reduce((t, s) => t + s.amount, 0), near = (a, b, e, t) => assert.ok(Math.abs(a - b) <= e, `${t}: ${a} and ${b}`);
const check = (p, D, name) => {
  const g = explainFigure('gfa', p, D), f = explainFigure('far', p, D), h = explainFigure('homes', p, D), k = explainFigure('parking', p, D);
  near(sum(g.steps), D.gfa, 1e-6 * D.gfa, `${name} GFA`); near(f.steps[0].amount / f.steps[1].amount, D.far, 1e-9, `${name} FAR`); assert.equal(sum(h.steps), D.units, `${name} homes`);
  // the engine rounds the needed bays up from the same sum
  near(Math.ceil(sum(k.steps) - 1e-6), D.parking.required, 0, `${name} bays needed`);
  if (k.planned) assert.equal(sum(k.planned), D.parking.provided, `${name} bays planned`); return { g, f, h, k };
};
// the sample project, all designs, against its figures worked out here a second time
const s = JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url), 'utf8'));
for (const a of s.alternatives) { const D = computeDesign(s, a); check(s, D, a.name); assert.ok(D.units > 0); }
// a tower by hand: 30 x 20 m, 10 floors = 6,000 m2 on 110 x 80 m
const p = newProject('T'), box = (x, y, w, d) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }], tower = newMass({ name: 'Tower', use: 'residential', shapes: box(30, 30, 30, 20), floors: 10, ftf: 3.2 });
const D = computeDesign(p, { id: 'a', masses: [tower] }), one = check(p, D, 'tower');
assert.equal(one.g.value, '6,000 m²'); assert.equal(one.g.steps.length, 1); assert.equal(one.f.value, '0.68'); assert.equal(one.f.steps[1].text, '8,800 m²');
// starting values are assumed until somebody changes them
assert.ok(assumedInputs(one.f).includes('Highest FAR allowed')); assert.equal(assumedInputs(one.h).length, one.h.inputs.length); p.brief.max_far = 0.5; p.units.mix.b1.area = 70; p.parking.visitor_pct = 12;
const D2 = computeDesign(p, { id: 'a', masses: [tower] }), two = check(p, D2, 'changed'), src = (e, name) => e.inputs.find((i) => i.name.includes(name)).source;
assert.equal(src(two.f, 'Highest FAR'), 'set'); assert.match(two.f.problem, /over the FAR of 0\.5/); assert.equal(src(two.h, '1 Bed'), 'set'); assert.equal(src(two.h, 'Studio'), 'assumed'); assert.equal(src(two.k, 'Visitors'), 'set');
// two buildings are two lines
const D3 = computeDesign(p, { id: 'a', masses: [tower, newMass({ name: 'Low', use: 'office', shapes: box(75, 30, 20, 20), floors: 3, ftf: 4 })] }), three = check(p, D3, 'two buildings'); assert.deepEqual(three.g.steps.map((q) => q.label), ['Building 1', 'Building 2']); assert.ok(three.k.steps.some((q) => q.label === 'Offices'));
// no building: no number at all
for (const key of FIGURES) { const e = explainFigure(key, p, computeDesign(p, { id: 'b', masses: [] })); assert.equal(e.steps.length, 0); assert.equal(e.value, ''); assert.match(e.problem, /no building yet/); }
// parking that does not fit: the need is known, the planned bays are not
const tiny = { ...D, parking: { ...D.parking, basements: Infinity, provided: 0, perLevel: 0 } }, no = explainFigure('parking', p, tiny); assert.equal(no.planned, undefined); assert.match(no.problem, /do not fit/); assert.ok(!/Infinity|NaN/.test(JSON.stringify(no)));
assert.throws(() => explainFigure('profit', p, D));
console.log('Figures explained: the steps add up to GFA, FAR, homes and bays in the sample and in made designs; assumed values are named; gaps stay gaps.');
{ // a building of two uses: each part names its own use only
  const D4 = computeDesign(p, { id: 'a', masses: [newMass({ name: 'Podium', use: 'retail', shapes: box(20, 20, 50, 40), floors: 1, ftf: 5 }), { ...tower, base: 5 }] }), g = check(p, D4, 'podium and tower').g;
  assert.deepEqual(g.steps.map((q) => [q.label, q.note]), [['The building, part 1', '2,000 m² on 1 floor; retail'], ['The building, part 2', '600 m² on each of 10 floors; residential']]);
}
