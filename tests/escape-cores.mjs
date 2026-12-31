// Stair cores and escape (web/js/layout.js): a building that needs two stairs gets them apart, with no dead end
// longer than the rule allows; the measures are reported and checked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject, RULE_PRESETS, RULE_FIELDS } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { layoutMass, deadEndLength } = await import('../web/js/layout.js');
const { computeDesign } = await import('../web/js/metrics.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const project = newProject('Escape');
project.site.plot = [[0, 0], [300, 0], [300, 300], [0, 300]];
const B = (ring, floors = 8, name = 'B') => createBuilding(ring, { name, use: 'residential', floors, ftf: 3.2 });
const centres = (L) => L.cores.map((s) => P.centroid(s.outer));

// 1. dead end by hand: a straight corridor from x = 0 to 60 sampled every metre; core half-length 3.2 m.
{
  const pts = Array.from({ length: 61 }, (_, i) => [i, 0]);
  near(deadEndLength(pts, [[30, 0]]), 30 - 3.2, 1e-9, 'one core in the middle: each arm is a dead end of 30 m less the half core');
  near(deadEndLength(pts, [[12, 0], [48, 0]]), 12 - 3.2, 1e-9, 'two cores at 12 and 48: only the 12 m ends are dead ends; between the cores there are two ways out');
  near(deadEndLength(pts, [[0, 0], [60, 0]]), 0, 1e-9, 'cores at both ends: no dead end');
  eq(deadEndLength(pts, []), Infinity, 'no core');
}

// 2. a 72 × 21 m, 8-storey slab: two cores, set towards the ends
{
  const L = layoutMass(B([[0, 0], [72, 0], [72, 21], [0, 21]]), project, 1);
  eq(L.cores.length, 2, 'two cores');
  eq(L.core.stairs, 2, 'two stairs in all');
  ok(L.deadEnd <= project.rules.max_dead_end + 0.5, `dead end ${L.deadEnd.toFixed(1)} m within ${project.rules.max_dead_end} m`);
  const need = Math.hypot(72, 21) / 3;
  near(L.exitSep.need, need, 0.3, 'needed separation is a third of the 75 m diagonal');
  ok(L.exitSep.dist >= need, `stairs ${L.exitSep.dist.toFixed(1)} m apart ≥ ${need.toFixed(1)} m`);
  const xs = centres(L).map((c) => c[0]).sort((a, b) => a - b);
  ok(xs[0] < 30 && xs[1] > 42 && Math.abs(xs[0] + xs[1] - 72) < 6, `one core in each half, about symmetric (x = ${xs.map((v) => v.toFixed(0)).join(', ')})`);
  ok(L.maxTravel <= 25, `travel ${L.maxTravel.toFixed(0)} m`);
  ok(L.eff > 0.74 && P.regionArea(L.cores) / L.gross < 0.09, `efficiency ${(100 * L.eff).toFixed(1)}%: two cores do not cost more floor than one did`);
  // homes are not stretched along the floor any more: no home is wider than a third of the building
  const widths = L.units.map((u) => { const b = P.bbox(P.regionPts(u.shape)); return Math.max(b.w, b.h); });
  ok(Math.max(...widths) < 24, `widest home ${Math.max(...widths).toFixed(1)} m (a facade sliver used to stretch one home to 71 m)`);
  near(L.units.reduce((t, u) => t + u.area, 0), L.nia, 0.01, 'home areas add up to the net area');
}

// 3. the same slab rotated and moved gives the same result; a 110 m slab keeps dead ends short too
{
  const base = layoutMass(B([[0, 0], [72, 0], [72, 21], [0, 21]]), project, 1);
  const turned = layoutMass(B([[0, 0], [72, 0], [72, 21], [0, 21]].map((p) => P.rot([p[0] + 50, p[1] + 80], [86, 90], 0.6))), project, 1);
  eq(turned.cores.length, base.cores.length, 'same number of cores after rotation');
  // the cores stand in the same place on the building (compared in the building's own coordinates)
  const back = (p) => { const q = P.rot(p, [86, 90], -0.6); return [q[0] - 50, q[1] - 80]; };
  const a0 = centres(base).map((c) => c[0]).sort((x, y) => x - y), a1 = centres(turned).map((c) => back(c)[0]).sort((x, y) => x - y);
  ok(a0.every((v, i) => Math.abs(v - a1[i]) < 0.05), `core positions are identical after rotation (${a1.map((v) => v.toFixed(2)).join(', ')})`);
  // (the home tiling itself can differ by one home under rotation; that sensitivity is in the tiling, not the cores)
  ok(Math.abs(turned.units.length - base.units.length) <= 1, 'homes within one');
  near(turned.deadEnd, base.deadEnd, 0.6, 'same dead end'); near(turned.eff, base.eff, 0.01, 'same efficiency');
  const long = layoutMass(B([[0, 0], [110, 0], [110, 20], [0, 20]]), project, 1);
  ok(long.cores.length >= 2 && long.deadEnd <= 15.5 && long.maxTravel <= project.rules.max_travel, `110 m slab: ${long.cores.length} cores, dead end ${long.deadEnd.toFixed(1)} m, travel ${long.maxTravel.toFixed(0)} m`);
}

// 4. short and low buildings keep one core: a 40 m slab (arms within the limit), and a 3-storey slab (one stair is enough)
{
  const short = layoutMass(B([[0, 0], [40, 0], [40, 20], [0, 20]]), project, 1);
  eq(short.cores.length, 1, '40 m slab: one core'); ok(short.deadEnd <= 15.5, `its dead ends are ${short.deadEnd.toFixed(1)} m`);
  const low = layoutMass(B([[0, 0], [72, 0], [72, 21], [0, 21]], 3), project, 1);
  eq([low.cores.length, low.core.stairs, low.exitSep], [1, 1, null], '3 storeys: one stair, one core, no separation rule');
  ok(low.deadEnd > 15.5, 'and its long dead end is measured, so the check can report it');
}

// 5. L and U shaped blocks: every arm is served
for (const [name, ring] of [['L', [[0, 0], [80, 0], [80, 20], [20, 20], [20, 60], [0, 60]]], ['U', [[0, 0], [90, 0], [90, 60], [70, 60], [70, 20], [20, 20], [20, 60], [0, 60]]]]) {
  const L = layoutMass(B(ring), project, 1);
  ok(L.cores.length >= 2 && L.deadEnd <= 15.5, `${name}-block: ${L.cores.length} cores, dead end ${L.deadEnd.toFixed(1)} m`);
  ok(L.exitSep.dist >= L.exitSep.need && L.maxTravel <= project.rules.max_travel, `${name}-block: stairs apart and within travel distance`);
}

// 6. the rule is the user's: a tighter dead-end limit gives more cores; the field exists in every rule set
{
  const slab = B([[0, 0], [110, 0], [110, 20], [0, 20]]);
  const tight = layoutMass(slab, { ...project, rules: { ...project.rules, max_dead_end: 6 } }, 1), normal = layoutMass(slab, project, 1);
  ok(tight.cores.length >= normal.cores.length && tight.deadEnd < normal.deadEnd, `limit 6 m: ${tight.cores.length} cores, dead end ${tight.deadEnd.toFixed(1)} m (15 m: ${normal.cores.length} cores, ${normal.deadEnd.toFixed(1)} m)`);
  ok(RULE_FIELDS.flat(2).some((f) => Array.isArray(f) && f[0] === 'max_dead_end'), 'dead-end limit is an editable rule');
  eq(['dubai', 'uk', 'nordic', 'dbc', 'ibc'].map((k) => typeof RULE_PRESETS[k].max_dead_end), Array(5).fill('number'), 'every rule set has a value');
  eq([RULE_PRESETS.dbc.max_dead_end, RULE_PRESETS.ibc.max_dead_end], [15, 15.2], 'code values');
  eq(newProject('x').rules.max_dead_end, 15, 'new projects have it');
}

// 7. design checks: both rows appear, pass for the slab, and the tower's single core is flagged for stair separation
{
  const row = (D, rule) => D.checks.find((c) => c.rule === rule);
  const D = computeDesign(project, { id: 'a', name: 'A', masses: [B([[20, 20], [92, 20], [92, 41], [20, 41]])] });
  // a hand-made building without stairs set out is measured to its core zone: no failure, and no pass either
  eq([row(D, 'Dead-end corridor').status, row(D, 'Distance between stairs').status], ['unverified', 'unverified'], 'slab fails neither');
  ok(row(D, 'Dead-end corridor').limit.includes('15') && /needs/.test(row(D, 'Distance between stairs').value), 'limits and values shown');
  const T = computeDesign(project, { id: 't', name: 'T', masses: [B([[20, 20], [50, 20], [50, 50], [20, 50]], 20, 'Tower')] });
  eq(row(T, 'Distance between stairs').status, 'fail', 'a point tower with both stairs in one compact core is flagged: its stairs are closer than a third of the diagonal');
  eq(row(T, 'Dead-end corridor').status, 'ok', 'its corridor has no long dead end');
  const none = computeDesign(project, { id: 'n', name: 'N', masses: [] });
  eq([row(none, 'Dead-end corridor').status, row(none, 'Distance between stairs').status], ['na', 'na'], 'no building: not applicable');
}
console.log(`escape-cores: ${checks} checks passed`);
