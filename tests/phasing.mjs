import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { computeDesign } from '../web/js/metrics.js';
import { appraise, cashFlow } from '../web/js/appraisal.js';
import { buildSchedule, readDeal } from '../web/js/cash-schedule.js';
import { readPhases, phaseGroups, startPhases, phaseIssues, phaseFigures, phasedSchedule, phaseMoney, stateAt } from '../web/js/phasing.js';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const project = JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url)));
const alt = project.alternatives[0], near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const D = computeDesign(project, alt), r = appraise(project, D); assert.equal(r.status, 'ready');
const sum = (v) => v.reduce((t, x) => t + x, 0);

assert.equal(readPhases(alt), null); assert.equal(readPhases({ phases: { list: [{ id: 'a' }] }, masses: [] }), null, 'one phase is no phasing');
alt.phases = startPhases(D, { pre: r.a.pre_months, build: r.a.build_months });
const ph = readPhases(alt); assert.equal(ph.list.length, 2); assert.equal(new Set(Object.values(ph.of)).size, 2, 'both phases get buildings');
for (const g of phaseGroups(alt.masses)) assert.equal(new Set(g.map((id) => ph.of[id])).size, 1, 'a tower and its podium stay together');
assert.deepEqual(phaseIssues(ph, alt.masses), []);

// shares and totals agree with the whole design
const f = phaseFigures(project, D, ph);
near(sum(f.rows.map((q) => q.incomeShare)), 1); near(sum(f.rows.map((q) => q.costShare)), 1); near(sum(f.rows.map((q) => q.gfa)), D.gfa); assert.equal(sum(f.rows.map((q) => q.homes)), D.units);
near(sum(f.rows.map((q) => q.sales)), D.feasibility.revenueToday, 1e-9);

// phases that all start and end together give exactly the one-go result, month by month
const same = { ...ph, basement: 'share', list: ph.list.map((q) => ({ ...q, start: r.a.pre_months, build: r.a.build_months })) }, m0 = phaseMoney(project, D, same, r);
for (const k of ['profit', 'peak', 'land', 'end']) near(m0.phased[k], m0.one[k], 1e-9);
m0.phased.months.forEach((q, i) => near(q.balance, m0.one.months[i].balance, 1e-9));

// a year apart: same costs and income before interest, less money needed at once or later, a later finish
const m = phaseMoney(project, D, ph, r), before = (w) => sum(w.map((q) => q.net));
near(before(m.phased.months), before(m.one.months), 1e-9); assert.ok(m.phased.end > m.one.end); assert.ok(m.phased.peak < m.one.peak, 'phasing lowers the money needed at one time here');
assert.equal(m.finish, r.a.pre_months + 12 + r.a.build_months);
// by hand: the second phase's construction is the one-go curve, its share, twelve months later
const share = { ...ph, basement: 'share' }, fs2 = phaseFigures(project, D, share), s1 = buildSchedule(r.basis.run), s2 = phasedSchedule(r.basis.run, fs2.rows);
for (let t = 12; t < 60; t++) near(s2.build[t], fs2.rows[0].costShare * s1.build[t] + fs2.rows[1].costShare * s1.build[t - 12], 1e-9);
// basement in the first phase moves cost there and nothing is lost
assert.ok(f.rows[0].costShare > fs2.rows[0].costShare); near(sum(f.rows.map((q) => q.costShare)), 1);

// the user's own payment plan, launches, held money and land instalments still add up when phased
project.feasibility.appraisal = { ...(project.feasibility.appraisal || {}), plan: [{ share: 10, when: 'booking' }, { share: 50, when: 'spread' }, { share: 40, when: 'handover' }], launches: [{ share: 60, start: 8, months: 6, price: 0 }, { share: 40, start: 20, months: 6, price: 10 }], land_parts: [{ share: 50, month: 0 }, { share: 50, month: 40 }], held_pct: 20, timing: { soft: { start: 1, months: 20 }, marketing: { start: 4, months: 30, curve: 'even' } } };
const r2 = appraise(project, D), m2 = phaseMoney(project, D, ph, r2);
near(before(m2.phased.months), before(m2.one.months), 1e-9);
for (const k of ['build', 'soft', 'land', 'marketing']) near(sum([...m2.schedule[k]]), 1, 1e-9);
near(sum([...m2.schedule.available]), m2.schedule.factor, 1e-9);
// keep and rent
project.feasibility.appraisal = { mode: 'rent', rent_aed_m2: 1400, exit_yield_pct: 7 }; const r3 = appraise(project, D);
if (r3.status === 'ready') { const m3 = phaseMoney(project, D, ph, r3); near(before(m3.phased.months), before(m3.one.months), 1e-9); }
// no prices: no money, no crash
project.feasibility.appraisal = {}; assert.equal(phaseMoney(project, D, ph, { status: 'needs_rates' }), null);

// a tower started before the podium that carries it is reported, and so is an empty phase
const sq = (x, w) => [{ outer: [[x, 0], [x + w, 0], [x + w, w], [x, w]], holes: [] }], pod = { id: 'pod', name: 'Podium', base: 0, floors: 2, ftf: 4, shapes: sq(0, 40) }, tow = { id: 'tow', name: 'Tower', base: 8, floors: 10, ftf: 3, shapes: sq(5, 20) };
assert.deepEqual(phaseGroups([tow, pod]), [['tow', 'pod']]);
const bad = readPhases({ masses: [pod, tow], phases: { list: [{ id: 'a', start: 0, build: 10 }, { id: 'b', start: 12, build: 10 }, { id: 'c', start: 20, build: 5 }], of: { tow: 'a', pod: 'b' } } });
assert.deepEqual(phaseIssues(bad, [pod, tow]).map((q) => q[0]), ['stands', 'empty']);
// bad input is cleaned
const odd = readPhases({ masses: [pod], phases: { list: [{ id: 'a', start: -5, build: 0 }, { id: 'a' }, { id: 'b', start: 'x', build: 9999 }], of: { pod: 'zzz' } } });
assert.deepEqual(odd.list.map((q) => [q.id, q.start, q.build]), [['a', 0, 1], ['b', 0, 120]]); assert.equal(odd.of.pod, 'a');
// what stands in a month
const at = (t) => stateAt(bad, t); assert.deepEqual([at(5).tow.state, at(5).pod.state, at(11).tow.state, at(15).pod.state, at(null).pod.state], ['building', 'later', 'done', 'building', 'phase']);
console.log('phasing: ok');
