// Code-based rule sets (web/js/code-rules.js): values, their clauses, and how they reach the project rules.
import assert from 'node:assert/strict';
const { CODE_BASIS, CODE_REFERENCE, dbcSideSetback, codePreset, gradeLabel } = await import('../web/js/code-rules.js');
const { RULE_PRESETS, RULE_FIELDS, newProject, upgrade } = await import('../web/js/model.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

// 1. every code value names its clause and how it was read; grades are from the fixed list
for (const [set, rules] of Object.entries(CODE_BASIS)) for (const [k, v] of Object.entries(rules)) {
  ok(typeof v.value === 'number' && v.value > 0 && v.clause.length > 10 && v.source, `${set}.${k} has a value, clause and source`);
  ok(['primary', 'adoption', 'secondary'].includes(v.grade) && gradeLabel(v.grade) !== v.grade, `${set}.${k} grade`);
}
// values read in an unofficial copy say so to the user
ok(gradeLabel('secondary').includes('verify'), 'secondary values are flagged for verification');
eq(Object.entries(CODE_BASIS.dbc).filter(([, v]) => v.grade === 'secondary').map(([k]) => k), ['max_travel', 'max_dead_end', 'min_stairs_high'], 'the three UAE Fire Code values are marked secondary');

// 2. the figures as read: DBC Table B.5 corridor 1.8 m, D.8.3.1 fire lift from 23 m, Table B.11 bays;
//    IBC Table 1017.2 250 ft = 76.2 m, corridor 44 in = 1.12 m, 403.6.1 120 ft = 36.6 m
eq([CODE_BASIS.dbc.min_corridor.value, CODE_BASIS.dbc.fire_lift_h.value, CODE_BASIS.dbc.max_travel.value], [1.8, 23, 61], 'DBC');
eq([CODE_BASIS.dbc.min_bay_w.value, CODE_BASIS.dbc.min_bay_l.value, CODE_BASIS.dbc.min_aisle_w.value], [2.5, 5.5, 6], 'DBC parking bay');
ok(Math.abs(CODE_BASIS.ibc.max_travel.value - 250 * 0.3048) < 0.01 && Math.abs(CODE_BASIS.ibc.min_corridor.value - 44 * 0.0254) < 0.005 && Math.abs(CODE_BASIS.ibc.fire_lift_h.value - 120 * 0.3048) < 0.03, 'IBC values are the imperial figures converted');
ok(Math.abs(CODE_BASIS.ibc.min_separation.value - 2 * 20 * 0.3048) < 0.01, 'IBC separation is 2 × 20 ft');

// 3. DBC Table B.1 side setback by storeys: G to G+3 3 m, G+4 3.75, G+5 4.5, G+6 5.25, G+7 6, G+8 6.75, G+9 and above 7.5
eq([1, 4, 5, 6, 7, 8, 9, 10, 30].map(dbcSideSetback), [3, 3, 3.75, 4.5, 5.25, 6, 6.75, 7.5, 7.5], 'setback table');
eq(CODE_BASIS.dbc.min_separation.value, 2 * dbcSideSetback(10), 'separation is twice the tall-building setback (the cautious reading)');
ok(CODE_BASIS.dbc.min_separation.caveat.includes('affection plan'), 'the affection plan caveat is stated');

// 4. the presets: every rule field has a value; code values are in; non-code values come from the concept set
const fields = RULE_FIELDS.flatMap(([, l]) => l.map(([k]) => k));
for (const set of ['dbc', 'ibc']) {
  const p = RULE_PRESETS[set];
  ok(p.label.includes('screening'), `${set} is labelled as screening`);
  ok(fields.every((k) => typeof p[k] === 'number'), `${set} fills every rule field`);
  for (const [k, v] of Object.entries(CODE_BASIS[set])) eq(p[k], v.value, `${set}.${k} from the code`);
  eq([p.min_vsc, p.noise_limit, p.max_basements], [RULE_PRESETS.dubai.min_vsc, RULE_PRESETS.dubai.noise_limit, RULE_PRESETS.dubai.max_basements], `${set}: daylight, noise, basements are the concept values`);
}
eq(codePreset('none', { a: 1 }), { a: 1 }, 'unknown set changes nothing');
// existing sets and the default project are unchanged; a saved project with a code preset survives upgrade
eq([RULE_PRESETS.dubai.max_travel, RULE_PRESETS.uk.max_travel, newProject('x').rules.preset], [45, 18, 'dubai'], 'existing sets untouched');
const saved = newProject('y'); Object.assign(saved.rules, RULE_PRESETS.dbc, { preset: 'dbc' }); delete saved.rules.label;
eq(upgrade(JSON.parse(JSON.stringify(saved))).rules.preset, 'dbc', 'preset kept after upgrade');
// reference lists carry a clause
ok(CODE_REFERENCE.dbc.length >= 8 && CODE_REFERENCE.dbc.every((r) => r[0] && r[1] && r[3]), 'DBC reference list');
console.log(`code-rules: ${checks} checks passed`);
