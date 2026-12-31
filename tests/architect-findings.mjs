/** Faults found by the test architects of 31 December 2026 (plots in Dubai and in the United States), so that they do not come back. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject, RULE_PRESETS } = await import('../web/js/model.js'), { makeOptions } = await import('../web/js/quick-options.js'), { computeDesign } = await import('../web/js/metrics.js');
const P = await import('../web/js/poly.js'), { limitedBy, sizesOff, sizesOffText } = await import('../web/js/design-facts.js'), { buildClientBoardData } = await import('../web/js/client-board-html.js');
const { appraise } = await import('../web/js/appraisal.js'), { toIFC } = await import('../web/js/exports.js'), { parkingShares } = await import('../web/js/code-rules.js');
let n = 0; const ok = (v, m) => { n++; assert.ok(v, m); };
const FT = 0.3048, plots = {
  dubai: { plot: [[0, 0], [40, 0], [40, 51], [31, 60], [0, 60]], preset: 'dbc', brief: { max_far: 4, max_floors: 15, max_height: 58, max_coverage: 60, setback_front: 6, setback_side: 3, setback_rear: 4.5, res_share: 88, retail_share: 12 }, mix: { studio: [20, 40], b1: [40, 70], b2: [30, 105], b3: [10, 145], b4: [0, 170] } },
  us: { plot: [[0, 0], [150 * FT, 0], [150 * FT, 200 * FT], [0, 200 * FT]], preset: 'ibc', brief: { max_far: 5.5, max_floors: 7, max_height: 75 * FT, max_coverage: 100, setback_front: 0, setback_side: 0, setback_rear: 10 * FT, res_share: 85, retail_share: 15 } },
};
const made = {};
for (const [name, q] of Object.entries(plots)) {
  const p = newProject(name); p.site.plot = q.plot; p.site.frontEdges = [0]; Object.assign(p.rules, RULE_PRESETS[q.preset], { preset: q.preset }); Object.assign(p.brief, q.brief); p.brief.target_gfa = Math.round(q.brief.max_far * P.ringArea(q.plot));
  for (const [k, [share, area]] of Object.entries(q.mix || {})) p.units.mix[k] = { share, area };
  Object.assign(p.feasibility, { sale_price: 17000, build_cost: 5500 });
  const options = await makeOptions(p, 'homes'); made[name] = { p, options };
  ok(options.length >= 2, `${name}: options are made`);
  for (const o of options) {
    const pk = o.D.parking, row = (r) => o.D.checks.find((c) => c.rule === r);
    ok(Number.isFinite(pk.basements) && pk.provided >= pk.required, `${name}, ${o.name}: the cars fit (${pk.provided} of ${pk.required})`);
    ok(pk.layout.rampWhole !== false && pk.layout.rampJoined !== false && P.regionArea(pk.layout.ramp) > 215, `${name}, ${o.name}: the whole ramp stands on the plot and ends at an aisle`);
    // every bay opens onto the one connected floor that the ramp reaches
    ok(P.regionArea(P.intersect(pk.layout.ramp, P.region ? P.region(pk.layout.bays) : pk.layout.bays)) < 0.1, `${name}, ${o.name}: no bay on the ramp`);
    ok(row('Bays for accessible parking')?.status === 'unverified', `${name}, ${o.name}: accessible bays are asked for`);
    ok((row('Construction type, allowable height and area')?.status === 'unverified') === (q.preset === 'ibc'), `${name}: chapter 5 is named as not checked under the IBC only`);
    if (q.preset === 'ibc') ok(!/Dubai/.test(row('Authority and plot conditions review').note), 'no Dubai words under the IBC');
  }
}
// a floor more would break the height: then the height is the limit, also when some metres are left
{ const D = { masses: [{ m: { ftf: 3.2 }, top: 20.5 }], far: 3.6, height: 20.5, storeys: 6, coverage: 60 }, p = { brief: { max_far: 5.5, max_height: 22.86, max_floors: 7, max_coverage: 100, typical_ftf: 3.2 } };
  ok(limitedBy(p, D).key === 'max_height' && /no further floor/.test(limitedBy(p, D).text), 'limited by the height'); ok(limitedBy({ brief: { ...p.brief, max_height: 40 } }, D).key === null, 'nothing reached'); }
// sizes that differ from what was asked are said
{ const D = { masses: [{ m: {}, floorData: [{ use: 'residential', layout: { units: [{ type: 'studio', area: 30 }, { type: 'b1', area: 69 }] } }] }] }, p = { units: { mix: { studio: { area: 40 }, b1: { area: 70 } } } };
  ok(sizesOff(p, D).length === 1 && /studio 30 m² instead of 40 m²/.test(sizesOffText(p, D)), 'the studio is named, the 1 bed is not'); ok(sizesOffText({ units: { mix: { studio: { area: 31 }, b1: { area: 70 } } } }, D) === '', 'nothing to say'); }
// one set of money figures
{ const { p, options } = made.dubai, o = options[0], a = appraise(p, o.D), b = buildClientBoardData(p, [{ alt: { id: 'x', name: o.name }, D: o.D }]).options[0];
  ok(b.totalCost === Math.round(a.totalCost) && b.profit === Math.round(a.profit), 'the options page has the figures of the Money screen'); }
// levels and shops in the IFC of a tower on shops
{ const { p, options } = made.dubai, o = options.find((q) => q.D.masses.some((x) => x.m.base > 1) && q.D.gfaByUse?.retail), ifc = toIFC(p, o.D, o.name), storeys = [...ifc.matchAll(/IFCBUILDINGSTOREY\('[^']*',#\d+,'(Level \d+)'/g)].map((m) => m[1]);
  ok(storeys.filter((s) => s === 'Level 0').length === o.D.masses.filter((x) => x.m.base < 0.1).length, `one ground floor: ${storeys.join()}`); ok(/IFCSPACE\([^;]*'Shops'/.test(ifc), 'the shops are a space'); }
ok(parkingShares('ibc', 96).accessible === 2 && parkingShares('ibc', 10).accessible === 1 && parkingShares('dbc', 129).accessible === 3 && parkingShares('dbc', 20) === null && parkingShares('custom', 90) === null, 'accessible shares');
// stairs by homes and people, the way to an only stair, exact limits, ramps and setbacks of the two codes
{ const { stairsNeeded } = await import('../web/js/exits.js'), need = (p, q) => stairsNeeded(p, q)?.need, home = (homes, floors, area = 400, height = floors * 3.2) => ({ use: 'residential', homes, floors, area, height });
  ok(need('ibc', home(4, 3)) === 1 && need('ibc', home(5, 3)) === 2 && need('ibc', home(4, 4)) === 2, 'IBC: one stair up to 3 storeys and 4 homes');
  ok(need('dbc', home(4, 4)) === 1 && need('dbc', home(19, 3, 1800)) === 2 && need('dbc', home(4, 5)) === 2 && need('dbc', home(4, 3, 505)) === 2, 'Dubai: up to 15 m, 500 m2 and 4 homes');
  ok(need('ibc', { use: 'office', area: 7786 }) === 3 && need('ibc', { use: 'retail', area: 10764 }) === 4 && stairsNeeded('uk', home(9, 3)) === null, 'people on a floor'); }
{ const R = (x, y, w, d) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];
  const run = (preset, m, brief = {}) => { const p = newProject('t'); p.site.plot = [[0, 0], [140, 0], [140, 80], [0, 80]]; Object.assign(p.rules, RULE_PRESETS[preset], { preset }); Object.assign(p.brief, brief); return computeDesign(p, { id: 'a', name: 'A', masses: m }).checks; };
  const at = (c, r) => c.find((q) => q.rule === r), M = (id, floors, shapes, more = {}) => ({ id, name: id, use: 'residential', floors, ftf: 3.2, base: 0, setOut: true, shapes, ...more });
  for (const preset of ['dbc', 'ibc']) for (const [w, d] of [[30, 20], [45, 20], [38, 22]]) for (const fl of [3, 8]) { const c = run(preset, [M('A', fl, R(20, 20, w, d))]);
    ok(!c.some((q) => q.group === 'Fire & escape' && q.status === 'fail'), `${preset} ${w}x${d}, ${fl} floors: a good building does not fail: ${c.filter((q) => q.status === 'fail').map((q) => q.rule)}`); ok(at(c, 'Stairs for the homes and people on a floor').value.startsWith('2'), 'with two stairs'); }
  // drawn with the building tool: stairs are assumed at the ends of a core strip, so nothing is called met
  const { createBuilding } = await import('../web/js/building.js'), drawn = createBuilding([[20, 20], [58, 20], [58, 42], [20, 42]], { use: 'residential', floors: 8, ftf: 3.2 }), D = run('ibc', [drawn]);
  ok(['Travel distance to a stair', 'Dead-end corridor', 'Distance between stairs'].every((r) => at(D, r).status !== 'ok'), `assumed stairs: no pass (${['Travel distance to a stair', 'Dead-end corridor', 'Distance between stairs'].map((r) => at(D, r).status)})`);
  const two = (gap) => at(run('dbc', [M('A', 4, R(20, 20, 30, 18)), M('B', 4, R(50 + gap, 20, 30, 18))]), 'Distance between buildings').status; ok(two(6) === 'ok' && two(5.9) === 'fail', 'Table B.1: 6 m between two G+3 blocks');
  const side = (x) => at(run('dbc', [M('A', 4, R(x, 20, 30, 18))], { setback_side: 10, setback_front: 6, setback_rear: 6 }), 'Setbacks').status; ok(side(9.97) === 'ok' && side(9.9) === 'fail', 'setbacks: centimetres count, not the area'); }
// visitor bays are the user's choice: nothing is added before the answer, and an older project keeps its 10%
{ const { upgrade } = await import('../web/js/model.js'), { setVisitors, visitorsOpen } = await import('../web/js/visitor-parking.js'), QS = await import('../web/js/quick-start.js');
  const { p, options } = made.dubai, need = (yes) => { const q = structuredClone(p); if (yes !== null) setVisitors(q, yes); const D = computeDesign(q, { id: 'a', name: 'a', masses: options[0].masses }); return [D.parking.required, D.checks.some((c) => c.rule === 'Visitor parking for homes' && c.status === 'unverified'), visitorsOpen(q, D)]; };
  const open = need(null), no = need(false), yes = need(true);
  ok(open[1] && open[2] && !no[1] && !yes[1] && !no[2] && !yes[2], 'the open question is said until it is answered'); ok(open[0] === no[0] && yes[0] > no[0] && yes[0] <= Math.ceil(no[0] * 1.1) + 1, `none, then 10% more: ${open[0]}, ${no[0]}, ${yes[0]}`);
  ok(upgrade({ name: 'old', parking: { visitor_pct: 15 } }).parking.visitor_pct === 15 && upgrade({ name: 'old' }).parking.visitor_pct === 10 && upgrade({ name: 'old' }).parking.visitor_asked === true && upgrade(newProject('n')).parking.visitor_asked === false, 'projects from before keep their figure');
  const form = (v) => QS.quickStartToProject(newProject('q'), { ...QS.openingInput(newProject('q')), width: '40', depth: '50', visitors: v }).project.parking;
  ok(form('yes').visitor_pct === 10 && form('no').visitor_pct === 0 && form('no').visitor_asked === true && form('').visitor_asked === false, 'the answer of Quick start is kept'); }
console.log(`architect-findings: ${n} checks passed`);
