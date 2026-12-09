// Floor plans from a written prompt on an existing building outline (web/js/floor-plan-prompt.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { parsePlanPrompt, planOptions, planSvg } = await import('../web/js/floor-plan-prompt.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };

const project = newProject('Plans');            // default mix: studio 15, 1-bed 40, 2-bed 35, 3-bed 10, 4-bed 0
project.site.plot = [[0, 0], [160, 0], [160, 120], [0, 120]];
const U = project.units;
const shares = (r) => ['studio', 'b1', 'b2', 'b3', 'b4'].map((k) => r.mix[k].share);
const parse = (t) => parsePlanPrompt(t, U);

// 1. reading the prompt
{
  const r = parse('60% 2-bed, 30% 1-bed, 10% studio, about 8 apartments per floor, 2 m corridor');
  eq(shares(r), [10, 30, 60, 0, 0], 'shares as written; types not named drop out when the figures add to 100');
  eq([r.homesPerFloor, r.settings.corridor_w], [8, 2], 'homes per floor and corridor');
  eq(r.notUnderstood, [], 'nothing left over');
  // figures that do not add to 100: the rest keeps the current proportions of the other types
  const p = parse('50% 2-bed');
  near(p.mix.studio.share + p.mix.b1.share + p.mix.b3.share, 50, 0.2, 'the other half is shared');
  near(p.mix.b1.share / p.mix.studio.share, 40 / 15, 0.05, 'in the current proportions');
  eq(shares(parse('mostly 2 bedroom with some studios')), [40, 0, 60, 0, 0], 'mostly X with some Y: 60 / 40');
  eq(shares(parse('only 1-bed and 2-bed')), [0, 50, 50, 0, 0], 'only these two, equal');
  const n = parse('no studios');
  eq(n.mix.studio.share, 0, 'no studios'); near(shares(n).reduce((a, b) => a + b, 0), 100, 0.3, 'the rest rescaled to 100');
  const m2 = parse('mostly 2-bed');
  eq(m2.mix.b2.share, 60, 'mostly alone: 60%'); near(shares(m2).reduce((a, b) => a + b, 0), 100, 0.3, 'others keep the remaining 40%');
  eq(parse('3 bed 140 m2 and studios of 35 sqm').mix.b3.area, 140, 'home size'); eq(parse('3 bed 140 m2 and studios of 35 sqm').mix.studio.area, 35, 'studio size');
  ok(parse('family apartments').mix.b3.share > U.mix.b3.share && parse('family apartments').mix.studio.share < U.mix.studio.share, 'family: more large homes, fewer studios');
  ok(parse('compact affordable units').mix.studio.share > U.mix.studio.share, 'compact: more studios');
  eq(parse('maximum apartments').priority, 'homes', 'priority homes'); eq(parse('best efficiency').priority, 'efficiency', 'priority efficiency'); eq(parse('good daylight').priority, 'daylight', 'priority daylight');
  eq(parse('unit depth 8 m').settings.unit_depth, 8, 'depth');
  const junk = parse('2-bed apartments with marble lobby and sea view');
  ok(junk.notUnderstood.join(' ').includes('marble lobby') && junk.notUnderstood.join(' ').includes('sea view'), `left over is reported: ${junk.notUnderstood.join(' / ')}`);
  ok(parse('').empty && parse('make it nice').empty, 'nothing understood');
  eq(JSON.stringify(U.mix), JSON.stringify(newProject('x').units.mix), 'the project mix is not changed by reading');
}

// 2. options on a real outline: 72 × 21 m slab, 8 floors
const slab = createBuilding([[20, 20], [92, 20], [92, 41], [20, 41]], { name: 'Slab', use: 'residential', floors: 8, ftf: 3.2 });
{
  const before = JSON.stringify(slab);
  const { options, notes } = planOptions(slab, project, parse('mostly 2-bed with some 1-bed, about 12 apartments per floor'));
  eq(JSON.stringify(slab), before, 'the building is not changed');
  ok(options.length >= 2 && options.length <= 4, `${options.length} options`);
  eq(new Set(options.map((o) => o.depth)).size, options.length, 'every option is a different plan');
  eq(options[0].title, 'Closest to your brief', 'first option answers the prompt');
  const homes = options.map((o) => o.measures.homes);
  // "about 12" is a target: the first option is within a quarter of it (±3) and is the most efficient plan in that range.
  // (An earlier rule took the nearest count whatever the waste; on this slab that chose a 13-home plan ~9 points less efficient.)
  ok(Math.abs(homes[0] - 12) <= 3, `the first option is within ±3 of 12 homes (${homes.join(', ')})`);
  ok(options.every((o) => Math.abs(o.measures.homes - 12) > 3 || o.measures.score <= options[0].measures.score + 1e-6), 'and no plan in that range scores better');
  ok(options[0].measures.eff > 0.75, `first option efficiency ${(100 * options[0].measures.eff).toFixed(1)}%`);
  // every plan offered meets the escape distance and has no over-long dead end (plans with one long central core are left out)
  ok(options.every((o) => o.measures.travelOK && o.measures.deadEndOK && o.measures.deadEnd <= project.rules.max_dead_end + 0.5), `dead ends ${options.map((o) => o.measures.deadEnd.toFixed(0)).join(', ')} m, all within ${project.rules.max_dead_end} m`);
  ok(options[0].layout.cores.length >= 2, 'the first plan has its two stairs in two cores');
  // where a nearer but wasteful plan is allowed by the rules (dead-end limit relaxed here), the trade-off is explained
  const lax = planOptions(slab, { ...project, rules: { ...project.rules, max_dead_end: 40 } }, parse('mostly 2-bed with some 1-bed, about 12 apartments per floor'));
  // (2026-11-17: the nearer 13-home plan has both stairs in one central core, so it now also fails the stair-separation
  // rule and is no longer in the pool; the explanation is then only needed when such a plan passes every rule)
  const nearer = lax.notes.some((n) => n.includes('nearer the 12') && n.includes('less efficient'));
  ok(lax.options[0].measures.eff > 0.75 && (nearer || lax.options.every((o) => o.measures.exitSepOK)), 'the trade-off between count and efficiency is explained, or the nearer plan breaks a rule and is left out');
  // identical plans are never shown twice under different names
  eq(new Set(options.map((o) => `${o.measures.homes}|${o.measures.nia.toFixed(1)}`)).size, options.length, 'no two options are the same plan');
  for (const o of options) {
    ok(o.layout.units.length === o.measures.homes && o.layout.cores.length > 0, `${o.title}: homes and a core are drawn`);
    // every home lies inside the outline and homes do not overlap
    const out = o.layout.units.reduce((t, u) => t + P.regionArea(P.difference(u.shape, P.offset(slab.shapes, 0.05))), 0);
    ok(out < 0.5, `${o.title}: all homes inside the outline (${out.toFixed(2)} m² outside)`);
    const sum = o.layout.units.reduce((t, u) => t + u.area, 0);
    ok(sum <= P.regionArea(slab.shapes) + 0.01 && Math.abs(sum - o.measures.nia) < 0.01, `${o.title}: home areas add up to the net area`);
    ok(o.layout.units.every((u) => ['b1', 'b2', 'studio', 'b3', 'b4'].includes(u.type)), 'known unit types');
    ok(o.planFit.mix && o.planFit.mix.b2.share === 60 && o.planFit.unit_depth >= o.depth - 0.8 && Math.abs(o.depth - o.layout.depth) < 0.01, 'the option carries the prompt mix; its title shows the depth actually built');
  }
  // the prompt mix shows in the plan: 2-bed is the most common home in the first option
  const mixBuilt = options[0].layout.mix;
  ok((mixBuilt.b2 || 0) >= (mixBuilt.b1 || 0) && !mixBuilt.studio, `2-bed leads, no studios (${JSON.stringify(mixBuilt)})`);
  ok(Array.isArray(notes), 'notes returned');
  // a different prompt gives a different first plan
  const other = planOptions(slab, project, parse('only studios, maximum apartments')).options[0];
  // the two end homes come out larger than a studio and are honestly labelled by their real size
  ok(other.measures.homes > options[0].measures.homes && (other.layout.mix.studio || 0) / other.measures.homes >= 0.9, `studios only: ${other.measures.homes} homes, ${other.layout.mix.studio} of them studios`);
  // no prompt: still gives best-fit options with the project mix
  const plain = planOptions(slab, project, null);
  ok(plain.options.length >= 2 && plain.options[0].title === 'Best fit' && !plain.options[0].planFit.mix, 'no prompt: best fit with the project mix');
  // same input, same plans
  eq(JSON.stringify(planOptions(slab, project, parse('mostly 2-bed')).options.map((o) => [o.depth, o.measures.homes])), JSON.stringify(planOptions(slab, project, parse('mostly 2-bed')).options.map((o) => [o.depth, o.measures.homes])), 'deterministic');
}

// 3. honest refusals
{
  const shop = createBuilding([[0, 0], [30, 0], [30, 20], [0, 20]], { name: 'Shop', use: 'retail', floors: 1, ftf: 4.5 });
  const r = planOptions(shop, project, null);
  eq(r.options, [], 'no plan for a shop'); ok(r.notes[0].includes('residential'), 'and the reason');
  const hand = planOptions({ ...slab, corePlan: { cores: [], routes: [] } }, project, null);
  eq(hand.options, [], 'hand-drawn core plan kept'); ok(hand.notes[0].includes('hand-drawn'), 'reason');
  const asked = planOptions(slab, project, parse('about 60 apartments per floor'));
  ok(asked.notes.some((n) => n.includes('60') && n.includes('give')), 'an impossible count is reported, not faked');
}

// 4. the drawing
{
  const o = planOptions(slab, project, parse('mostly 2-bed with some 1-bed')).options[0];
  const svg = planSvg(slab, o, { title: 'Slab' });
  ok(svg.startsWith('<svg') && svg.includes('not for approval') && svg.includes(`${o.measures.homes} homes per floor`), 'title block with the measured figures');
  eq((svg.match(/stroke="#334155" stroke-width="1.2"/g) || []).length, o.layout.units.reduce((t, u) => t + u.shape.length, 0), 'one outline per home');
  ok(svg.includes('2 Bed ×') && svg.includes(' m</text>'), 'legend and scale bar');
  ok(!/NaN|undefined/.test(svg), 'no broken numbers');
}
console.log(`floor-plan-prompt: ${checks} checks passed`);
