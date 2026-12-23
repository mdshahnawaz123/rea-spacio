// Makes web/sample/project.json, the sample every new visitor opens: the app's own generator on an invented plot.
// Run after a change to the generator:  node --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/tools/make_sample.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
const root = new URL('../../', import.meta.url);
vm.runInThisContext(fs.readFileSync(new URL('web/vendor/clipper.js', root), 'utf8'));
const { newProject } = await import('../../web/js/model.js');
const { computeDesign } = await import('../../web/js/metrics.js');
const { buildable, plotArea, plotRegion } = await import('../../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts } = await import('../../web/js/generate.js');
const { generateConcept } = await import('../../web/js/landscape-organic.js');
const plantsUae = await import('../../web/js/plants-uae.js');

// Invented plots, tried in this order: the first one whose three designs meet every check becomes the sample.
const PLOTS = [[100, 80, 3.2, 45, 8], [105, 75, 3.6, 50, 12], [90, 75, 3.8, 50, 10], [95, 75, 3.4, 50, 10]];
const FAMILY = { podium_towers: 'tower', point_tower: 'tower', slabs: 'bars' };
let p, W, picks;
for (const [w, d, far, cover, shops] of PLOTS) {
  W = w; p = newProject('Sample project, sample figures');
  Object.assign(p, { is_demo: true, sample_notice: 'Sample project, sample figures' });
  p.site.address = 'Invented plot, Dubai';
  p.site.plot = [[0, 0], [w, 0], [w, d], [0, d]]; p.site.frontEdges = [0];
  p.site.origin = { lat: 25.2048, lon: 55.2708 };
  Object.assign(p.brief, { target_gfa: w * d * far, max_far: far, max_floors: 26, max_height: 95, max_coverage: cover, setback_front: 6, setback_side: 4, setback_rear: 4, res_share: 100 - shops, office_share: 0, retail_share: shops, podium_floors: 1 });
  for (const [k, v] of Object.entries({ studio: 15, b1: 40, b2: 35, b3: 10, b4: 0 })) p.units.mix[k].share = v;
  const { region: B } = buildable(p.site, p.brief), ctx = { B, plot: plotRegion(p.site), plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0, project: p };
  picks = selectThreeConcepts(generateAll(ctx), ctx);
  const passes = picks.length === 3 && new Set(picks.map((o) => FAMILY[o.kind] || 'garden')).size === 3 && picks.every((o) => !o.D.checks.some((c) => c.status === 'fail'));
  if (passes) break;
  console.log(`plot ${w} x ${d}: not used,`, picks.map((o) => `${o.name}: ${o.D.checks.filter((c) => c.status === 'fail').map((c) => c.rule).join(', ') || 'ok'}`).join(' | '));
  picks = null;
}
assert.ok(picks, 'one of the invented plots gives three different designs that meet every check');
// invented prices for the sample, as its name says; never market data
Object.assign(p.feasibility, { sale_price: 15500, build_cost: 4800 });
const short = (m) => JSON.parse(JSON.stringify(m, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
p.alternatives = picks.map((o, i) => {
  const a = { id: `sample_${'abc'[i]}`, name: o.name, created: 0, masses: short(o.masses), from: o.kind };
  a.masses.forEach((m, j) => { m.id = `${a.id}_${j + 1}`; });
  const D = computeDesign(p, a, {}), land = generateConcept(D, { theme: 'desert_garden', pattern: 'garden', seed: 3, mixes: plantsUae.MIXES, plants: plantsUae.PLANTS, streetPoint: [W / 2, 0] });
  a.landscape = short({ zones: land.zones, trees: land.trees });
  a.landscape.zones.forEach((z, j) => { z.id = `z${j + 1}`; }); a.landscape.trees.forEach((t, j) => { t.id = `t${j + 1}`; });
  const E = computeDesign(p, a, {}), fails = E.checks.filter((c) => c.status === 'fail').map((c) => c.rule);
  console.log(a.name, 'homes', E.units, 'GFA', Math.round(E.gfa), 'storeys', E.storeys, 'parking', E.parking.provided, '/', E.parking.required, 'not met:', fails.join('; ') || 'none');
  assert.deepEqual(fails, [], `${a.name} meets every check`);
  return a;
});
p.landscape = structuredClone(p.alternatives[0].landscape);        // older readers look here
p.activeAlt = p.alternatives[0].id;
fs.mkdirSync(new URL('web/sample/', root), { recursive: true });
fs.writeFileSync(new URL('web/sample/project.json', root), JSON.stringify(p));
