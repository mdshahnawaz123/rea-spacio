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
const { buildable, plotArea } = await import('../../web/js/sitecalc.js');
const { generateAll, selectThreeConcepts } = await import('../../web/js/generate.js');
const { generateConcept } = await import('../../web/js/landscape-organic.js');
const plantsUae = await import('../../web/js/plants-uae.js');

const W = 70, D0 = 60, FAR = 3, p = newProject('Sample project, sample figures');
Object.assign(p, { is_demo: true, sample_notice: 'Sample project, sample figures' });
p.site.address = 'Invented plot, Dubai';
p.site.plot = [[0, 0], [W, 0], [W, D0], [0, D0]]; p.site.frontEdges = [0];
p.site.origin = { lat: 25.2048, lon: 55.2708 };
Object.assign(p.brief, { target_gfa: W * D0 * FAR, max_far: FAR, max_floors: 10, max_height: 40, max_coverage: 45, setback_front: 6, setback_side: 4, setback_rear: 4, res_share: 100, office_share: 0, retail_share: 0 });
for (const [k, v] of Object.entries({ studio: 15, b1: 40, b2: 35, b3: 10, b4: 0 })) p.units.mix[k].share = v;
// invented prices for the sample, as its name says; never market data
Object.assign(p.feasibility, { sale_price: 15500, build_cost: 4800 });
const { region: B } = buildable(p.site, p.brief), ctx = { B, plotArea: plotArea(p.site), brief: p.brief, roadAngle: 0, project: p };
const all = generateAll(ctx), short = (m) => JSON.parse(JSON.stringify(m, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
p.alternatives = [['l_block', 'Corner block'], ['slabs', 'Two bars'], ['u_block', 'Garden block']].map(([kind, name], i) => {
  const [o] = selectThreeConcepts(all.filter((x) => x.kind === kind), ctx), a = { id: `sample_${'abc'[i]}`, name, created: 0, masses: short(o.masses), from: kind };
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
