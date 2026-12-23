/** Payment plan, launches, cost timing, land instalments, held money, partners and price premiums: hand-worked cases,
 *  conservation (the months add up to the totals), old projects unchanged, and the same figures in Excel and the report. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
globalThis.self = globalThis;
for (const f of ['clipper.js', 'xlsx.full.min.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/' + f, import.meta.url), 'utf8'));
globalThis.window = globalThis;
const { appraise, cashFlow, annualIrr, residualLand, APPRAISAL_DEFAULTS } = await import('../web/js/appraisal.js');
const { readDeal, buildSchedule, monthsToBuilt, partyRules, unusedNotes, rowsTotal } = await import('../web/js/cash-schedule.js');
const { feasibility } = await import('../web/js/feasibility.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { toXLSX } = await import('../web/js/exports.js');
const { buildReport } = await import('../web/js/client-report.js');
const { keepViews, viewsState, viewsMissing } = await import('../web/js/price-premium.js');
const X = globalThis.XLSX;
const near = (a, b, t = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= t, `${msg} ${a} vs ${b}`);
const sum = (v) => [...v].reduce((t, q) => t + q, 0);

// 1. An old project keeps its figures: worked out with the program before these inputs existed
const D = { plotArea: 1000, gfa: 12000, nia: 10000, feasibility: { revenue: 150e6, construction: 55e6, missingRates: [] } };
const P = (own = {}, land = 0) => ({ feasibility: { soft_pct: 12, contingency_pct: 10, land_cost: land, appraisal: own } });
const GOLD = JSON.parse(fs.readFileSync(new URL('./fixtures/appraisal-before-schedule.json', import.meta.url), 'utf8'));
for (const { own, land, want } of GOLD) {
  const r = appraise(P(own, land), D);
  for (const [k, v] of Object.entries(want)) near(r[k], v, 1e-6, `${JSON.stringify(own)} ${land} ${k}`);
}
assert.equal(readDeal({}).on, false);
// switching the plan and launches on with the rows the screen starts with changes nothing
const same = (p, q, t = 1e-4) => { for (const k of ['residualLand', 'profit', 'totalCost', 'revenue', 'peakFunding', 'irrPct']) near(p[k], q[k], t, k); p.sensitivity.flat().forEach((c, i) => near(c.residualLand, q.sensitivity.flat()[i].residualLand, t)); p.delays.forEach((c, i) => near(c.residualLand, q.delays[i].residualLand, 1, 'delay')); };
const startPlan = [{ share: 50, when: 'spread' }, { share: 50, when: 'handover' }];
same(appraise(P({ plan: startPlan }, 30e6), D), appraise(P({}, 30e6), D));
const pace = { sold_pct: 60, sell_months: 10 };
const a1 = appraise(P({ ...pace, launches: [{ share: 60, start: 7, months: 1 }, { share: 40, start: 31, months: 10 }] }, 30e6), D), a2 = appraise(P(pace, 30e6), D);
for (const k of ['residualLand', 'profit', 'irrPct', 'peakFunding']) near(a1[k], a2[k], 1e-4, k);

// 2. By hand. Design 2 months, construction 4 (months 3 to 6, handover 6). 1,000 of sales, two launches, a full plan.
const base = { ...APPRAISAL_DEFAULTS, pre_months: 2, build_months: 4, debt_pct: 0, selling_pct: 10, land_fee_pct: 0 };
const plan = [{ share: 10, when: 'booking' }, { share: 5, when: 'after_booking', at: 2 }, { share: 20, when: 'built', at: 50 }, { share: 15, when: 'month', at: 5 }, { share: 40, when: 'handover' }, { share: 10, when: 'after', at: 3 }];
const launches = [{ share: 60, start: 1, months: 2, price: 0 }, { share: 40, start: 5, months: 4, price: 10 }];
let a = { ...base, deal: readDeal({ plan, launches }) };
let s = buildSchedule(a);
// sold: 300 in each of months 1 and 2; 40% x 1.10 = 440 over months 5 to 8, 110 a month
near(s.factor, 1.04); [0, 0.3, 0.3, 0, 0, 0.11, 0.11, 0.11, 0.11].forEach((v, m) => near(s.booked[m], v, 1e-12));
// half built after 2 of 4 months of a symmetrical curve: month 4
assert.equal(monthsToBuilt(50, 4), 2); assert.equal(monthsToBuilt(100, 24), 24); assert.equal(monthsToBuilt(25, 24, 'even'), 6); assert.equal(monthsToBuilt(26, 24, 'even'), 7);
const hand = [0, 30, 30, 15, 15 + 120, // booking 1, 2; +2 months 3, 4; built (month 4) 20% of 600
  11 + 90 + (22 + 16.5),               // month 5: 10% of 110, 15% of 600 for month 5, and what the home sold now owes: 20% + 15%
  40 / 100 * (600 + 110) + (11 + 38.5 + 44), // month 6, handover: 40% of all sold before; the home sold now owes 10% + 35% + 40%
  11 + 38.5 + 44 + 5.5, 11 + 38.5 + 44 + 5.5, // months 7, 8: sold after handover, and the 5% two months after months 5 and 6
  104 + 5.5, 5.5];                     // month 9: 10% of all 1,040 three months after handover, and 5% of month 7; month 10: 5% of month 8
hand.forEach((v, m) => near(1000 * s.received[m], v, 1e-9, `month ${m}`));
near(1000 * sum(s.received), 1040, 1e-9); assert.equal(s.end, 10);
let cf = cashFlow({ revenue: 1000, construction: 400, softPct: 0, contingencyPct: 0, land: 100 }, a);
near(cf.revenue, 1040); near(cf.cost.selling, 104); near(cf.profit, 1040 - 104 - 400 - 100, 1e-9);
near(cf.months[4].selling, 13.5, 1e-9, 'marketing follows the money');

// 3. Money held until handover: 40% of what comes in before month 6 waits
a = { ...a, deal: readDeal({ plan, launches, held_pct: 40 }) }; s = buildSchedule(a);
near(1000 * s.available[1], 18, 1e-9); near(1000 * s.available[6], hand[6] + 0.4 * sum(hand.slice(0, 6)), 1e-9); near(s.available[7], s.received[7], 1e-12);
near(1000 * sum(s.available), 1040, 1e-9);
assert.ok(cashFlow({ revenue: 1000, construction: 400, softPct: 0, contingencyPct: 0, land: 100 }, a).peakFunding > cf.peakFunding);

// 4. Timing of each cost line, and land in instalments
const timing = { construction: { curve: 'even' }, soft: { curve: 'even', start: 0, months: 5 }, marketing: { curve: 's', start: 2, months: 2 } };
a = { ...base, deal: readDeal({ timing, land_parts: [{ share: 25, month: 0 }, { share: 75, month: 8 }] }) };
cf = cashFlow({ revenue: 1000, construction: 400, softPct: 10, contingencyPct: 0, land: 200 }, { ...a, land_fee_pct: 5 });
const by = (k) => cf.months.map((r) => Math.round(r[k] * 1e9) / 1e9);
assert.deepEqual(by('build'), [0, 0, 0, 100, 100, 100, 100, 0, 0]); assert.deepEqual(by('soft'), [8, 8, 8, 8, 8, 0, 0, 0, 0]);
assert.deepEqual(by('selling'), [0, 0, 50, 50, 0, 0, 0, 0, 0]); assert.deepEqual(by('land'), [60, 0, 0, 0, 0, 0, 0, 0, 150]);
near(cf.profit, 1000 - 400 - 40 - 100 - 210, 1e-9);
// closed form without a loan: timing cannot change the residual land value
near(residualLand({ revenue: 1000, construction: 400, softPct: 10, contingencyPct: 0 }, a).land, 1000 * (1 - 0.2 - 0.1) - 440, 1e-6);

// 5. Partners by hand: no design time, 1 month of building, land 100, build 100, all 300 at handover, no loan, no fees
const tiny = { ...APPRAISAL_DEFAULTS, pre_months: 1, build_months: 1, debt_pct: 0, selling_pct: 0, land_fee_pct: 0, during_pct: 0 };
const { splitParties } = await import('../web/js/cash-schedule.js');
const split = (own, more = {}, x = {}) => { const q = { ...tiny, ...more, deal: readDeal(own) }, c = cashFlow({ revenue: 300, construction: 60, softPct: 100, contingencyPct: 0, land: 100, ...x }, q); return { c, p: splitParties(c, q, annualIrr) }; };
// soft costs of 60 fall in months 1 and 2 (30 each), construction 60 in month 2, income 300 in month 2: profit 80
let t = split({}); near(t.c.profit, 80); near(t.p.list[0].profit, 80); near(t.p.list[0].putIn, 130); assert.equal(t.p.list.length, 1);
// land put in: developer has at most 30 in. Left at the end 180: 100 back to the land owner, then 80 split 100:30
t = split({ partner: { mode: 'equity' } }); near(t.c.profit, 80); near(t.c.peakFunding, 30);
near(t.p.list[1].profit, (80 * 100) / 130, 1e-9); near(t.p.list[0].profit, (80 * 30) / 130, 1e-9);
near(t.p.list[1].irrPct, 100 * ((1 + 80 / 130) ** 6 - 1), 1e-6);                     // 100 in at month 0, back with profit at month 2
near(t.p.list[0].irrPct, 100 * ((1 + 80 / 130) ** 12 - 1), 1e-5);                    // 30 in at month 1, back at month 2
// 70% of profit: payouts add up to 180, so 126 to the land owner for land of 100
t = split({ partner: { mode: 'profit', share: 70 } }); near(t.p.list[1].profit, 26, 1e-9); near(t.p.list[0].profit, 54, 1e-9);
// 40% of income: 120 to the land owner; the developer gets 300 - 120 - 120
t = split({ partner: { mode: 'income', share: 40 } }); near(t.p.list[1].profit, 20, 1e-9); near(t.p.list[0].profit, 60, 1e-9); near(t.c.profit, 80);
// the lender earns exactly its interest: 12% a year charged monthly is 12.68% a year
t = split({}, { debt_pct: 60, interest_pct: 12 }); const lender = t.p.list.at(-1);
near(lender.irrPct, 100 * (1.01 ** 12 - 1), 1e-6); near(lender.profit, t.c.cost.interest, 1e-9); near(t.p.list[0].profit, t.c.profit, 1e-9);
near(t.c.cost.interest, 0.01 * (0.6 * 100 + 0.6 * (130 + 0.6)), 1e-9);
// a project that ends short: the developer covers it, the lender is still repaid
t = split({ partner: { mode: 'equity' } }, { debt_pct: 60, interest_pct: 12 }, { revenue: 90 });
near(t.p.list[1].profit, -100); near(sum(t.p.list.slice(0, 2).map((q) => q.profit)), t.c.profit, 1e-9); near(t.p.list[2].profit, t.c.cost.interest, 1e-9);

// 6. Conservation over many mixed cases: every line's months add up to its total, parties to the project, residual hits the target
const timed = { soft: { start: 2, months: 40, curve: 's' }, marketing: { curve: 'even', start: 1, months: 20 }, construction: { curve: 'even' } };
const cases = [];
for (const pl of [null, plan]) for (const la of [null, launches]) for (const ti of [null, timed]) for (const held_pct of [0, 35]) for (const pa of [null, { mode: 'equity' }, { mode: 'profit', share: 45 }, { mode: 'income', share: 30 }]) for (const mode of ['sell', 'rent'])
  cases.push({ plan: pl, launches: la, timing: ti, held_pct, partner: pa, mode, rent_aed_m2: 1500, exit_yield_pct: 7, land_parts: pa ? null : [{ share: 40, month: 0 }, { share: 60, month: 14 }] });
for (const own of cases) for (const land of [0, 45e6]) {
  const r = appraise(P(own, land), D), tag = JSON.stringify(own), total = (k) => sum(r.months.map((q) => q[k]));
  near(total('revenue'), r.revenue, 1e-3, tag); near(total('received'), r.revenue, 1e-3, tag);
  near(total('build'), r.cost.construction + r.cost.contingency, 1e-3, tag); near(total('soft'), r.cost.soft, 1e-3, tag); near(total('selling'), r.cost.selling, 1e-3, tag);
  near(total('land'), r.cost.land + r.cost.landFee, 1e-3, tag); near(total('interest'), r.cost.interest, 1e-3, tag); near(total('net') - total('interest'), r.profit, 1e-3, tag);
  near(sum(r.parties.list.filter((q) => q.key !== 'lender').map((q) => q.profit)), r.profit, 1e-3, tag); near(r.parties.list.find((q) => q.key === 'lender').profit, r.cost.interest, 1e-3, tag);
  // every month: what the parties take out is what the project hands over, less the surplus it keeps for later
  let kept = 0;
  r.parties.rows.forEach((q, m) => { const row = r.months[m], out = q.developer + q.owner + q.lender; kept += row.net - out; assert.ok(kept > -1e-3, `${tag} month ${m} pays out money it does not have`); });
  near(kept, 0, 1e-3, tag);
  if (!land && r.reachable) near(r.marginPct, 20, 1e-6, tag);
  near(r.delays[0].residualLand, r.residualLand, 1e-3, tag); near(r.sensitivity[2][1].residualLand, r.residualLand, 1e-3, tag); near(r.sensitivity[2][1].marginPct, r.marginPct, 1e-9, tag);
  assert.ok(!/undefined|NaN|null|\{/.test(partyRules(r).join(' ')), partyRules(r).join(' '));
}
// building late moves handover and everything tied to it, not the months the user fixed
const late = appraise(P({ plan, launches, timing: timed }, 45e6), D); assert.ok(late.delays[2].irrPct < late.irrPct);

// 7. Rows that do not add up to 100%, bad values and a missing partner share: not used, and said so
const off = readDeal({ plan: [{ share: 90, when: 'booking' }], launches: [{ share: 60 }, { share: 50 }], land_parts: [{ share: 99.99, month: 0 }], partner: { mode: 'profit' } });
assert.equal(off.on, false); assert.equal(unusedNotes(off).length, 4); assert.match(unusedNotes(off)[0], /adds up to 90%/);
same(appraise(P({ plan: [{ share: 90, when: 'booking' }] }, 30e6), D), appraise(P({}, 30e6), D));
assert.equal(rowsTotal([{ share: '33.34' }, { share: 33.33 }, { share: 33.33 }]), 100);
const odd = readDeal({ plan: [{ share: 100, when: 'nonsense', at: 1e9 }], launches: [{ share: 100, start: -5, months: 1e9, price: 'x' }], timing: 'x', held_pct: 500, partner: 5, land_parts: 'x' });
assert.deepEqual([odd.plan[0], odd.launches[0], odd.held, odd.partner, odd.land], [{ share: 100, when: 'booking', at: 0 }, { share: 100, start: 0, months: 120, price: 0 }, 100, null, null]);

// 8. Price per floor and view level: by hand on two homes of 100 m2 on floors 0 and 2 of a tower on a 1 storey podium
const home = (id) => ({ id, type: 'b1', area: 100 }), floor = (k, id) => ({ k, use: 'residential', nia: 100, layout: { units: [home(id)] } });
const PD = { altId: 'a', gross: 100, parking: { basements: 0, layout: { region: [] } }, masses: [{ m: { id: 't', floors: 3 }, storeys: 4, floorData: [floor(0, 'u'), floor(2, 'v')] }] };
const pp = { site: { plot: [] }, alternatives: [{ id: 'a', masses: [1] }], feasibility: { sale_price: 1000, sale_rates: {} } };
near(feasibility(pp, PD).revenue, 200e3); pp.feasibility.premium = { floor_pct: 1 };
near(feasibility(pp, PD).revenue, 1000 * (101 + 103), 1e-6);                            // floors 1 and 3 above the ground
pp.feasibility.premium = { floor_pct: 1, views: [{ kind: 'water', min: 20, pct: 10 }, { kind: 'open', min: 50, pct: 4 }] };
near(feasibility(pp, PD).revenue, 204e3, 1e-6); assert.equal(viewsMissing(pp, PD), true);  // views not worked out: not counted, and flagged
keepViews(pp, pp.alternatives[0], { homes: [{ key: 't|0|u', open: 60, green: 0, water: 5, landmarks: {} }, { key: 't|2|v', open: 90, green: 0, water: 25, landmarks: { x: { share: 12 } } }] });
near(feasibility(pp, PD).revenue, 1000 * (105 + 113), 1e-6); assert.equal(viewsMissing(pp, PD), false);
pp.alternatives[0].masses = [2]; assert.equal(viewsState(pp, pp.alternatives[0]), 'old'); near(feasibility(pp, PD).revenue, 204e3, 1e-6);

// 9. The report says the same, and nothing when money is left out
const sample = () => JSON.parse(fs.readFileSync(new URL('../web/sample/project.json', import.meta.url), 'utf8'));
const full = { plan, launches, held_pct: 20, timing: timed, partner: { mode: 'equity' } };
const sp = sample(); sp.feasibility.appraisal = full; sp.feasibility.land_cost = 30e6; sp.feasibility.premium = { floor_pct: 0.5 };
const SD = computeDesign(sp, sp.alternatives[0]), sr = appraise(sp, SD, feasibility(sp, SD)), rows = [{ alt: sp.alternatives[0], D: SD }];
const words = (r) => r.pages.join(' ').replace(/data:[^"]+/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const said = words(buildReport(sp, rows, {})), million = (v) => `${(v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M`;
for (const q of ['Payment plan, timing and partners', 'on booking', 'when 50% is built', 'Land owner', 'Lender', million(sr.parties.list[1].profit), million(sr.profit), million(sr.residualLand)]) assert.ok(said.includes(q), q);
assert.ok(!said.includes('spread evenly and the rest arrives at handover'), 'the simple rule is not claimed');
assert.ok(!/AED|Payment plan|land owner|profit/i.test(words(buildReport(sp, rows, { hideFinance: true }))));
const plain_ = sample(); assert.ok(!words(buildReport(plain_, rows, {})).includes('Payment plan, timing'));

// 10. Excel gives the same figures, as exported and after changes in the sheet
if (spawnSync('soffice', ['--version']).status !== 0) console.log('cash-schedule: Excel part skipped (LibreOffice not found)');
else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio-plan-'));
  const calc = (p, edit) => {
    const E = computeDesign(p, p.alternatives[0]), wb = X.read(toXLSX(p, E, 'x', {}), { type: 'array', sheetStubs: true });
    edit?.(wb.Sheets);
    const file = path.join(dir, 'case.xlsx'); fs.writeFileSync(file, Buffer.from(X.write(wb, { bookType: 'xlsx', type: 'array' })));
    const run = spawnSync('soffice', [`-env:UserInstallation=file://${dir}/profile`, '--headless', '--convert-to', 'xlsx', '--outdir', path.join(dir, 'out'), file]); assert.equal(run.status, 0, String(run.stderr));
    const out = X.read(fs.readFileSync(path.join(dir, 'out', 'case.xlsx'))).Sheets;
    const find = new Map(X.utils.sheet_to_json(out.Feasibility, { header: 'A', blankrows: true }).map((r) => [r.A, r.B]));
    return { get: (l) => find.get(l), out, app: appraise(p, E, feasibility(p, E)) };
  };
  const agree = ({ get, out, app }, tag) => {
    const eq = (v, w, k) => near(v, w, Math.max(0.01, Math.abs(w) * 1e-9), `${tag} ${k}:`);        // to a fils
    eq(get('Sales income') ?? get('Value at completion'), app.revenue, 'income'); eq(get('Interest'), app.cost.interest, 'interest'); eq(get('Total cost'), app.totalCost, 'cost');
    eq(get('Profit'), app.profit, 'profit'); eq(get('Highest land price for the target profit'), app.residualLand, 'residual'); eq(get('Most cash needed'), app.peakFunding, 'peak'); eq(get('Last month of the cash flow'), app.durationMonths, 'end');
    near(get('Return a year'), app.irrPct, 1e-3, `${tag} IRR`);
    const cash = out['Cash flow']; app.months.forEach((r) => { eq(cash[`J${r.m + 2}`].v, r.balance, `balance ${r.m}`); eq(cash[`D${r.m + 2}`].v, r.revenue, `income ${r.m}`); });
    ['developer', 'owner', 'lender'].forEach((k, i) => { const q = app.parties.list.find((v) => v.key === k), at = (c) => out.Parties[`${c}${i + 2}`]?.v; eq(at('L'), q?.profit || 0, k); if (q?.irrPct !== null && q) near(at('M'), q.irrPct, 1e-3, `${tag} ${k} IRR`); });
  };
  const make = (own, more = {}) => { const p = sample(); Object.assign(p.feasibility, more, { appraisal: own }); return p; };
  agree(calc(make(full, { land_cost: 30e6, premium: { floor_pct: 0.5 } })), 'all on');
  agree(calc(make({ plan, partner: { mode: 'income', share: 25 }, debt_pct: 70, ...pace })), 'plan, pace, income share');
  agree(calc(make({ launches, timing: timed, land_parts: [{ share: 40, month: 0 }, { share: 60, month: 14 }], partner: null })), 'launches, land instalments');
  agree(calc(make({ mode: 'rent', rent_aed_m2: 1400, exit_yield_pct: 7, timing: { construction: { curve: 'even' } }, partner: { mode: 'profit', share: 50 } })), 'rent, profit share');
  agree(calc(make({ partner: { mode: 'equity' }, plan }, { sale_price: 9000 })), 'poor prices');
  // someone changes the plan in the sheet
  const next = plan.map((q, i) => (i === 2 ? { ...q, at: 75 } : q)), edited = calc(make({ plan, launches }, { land_cost: 30e6 }), (w) => {
    const ws = w['Plan and timing'], r = X.utils.sheet_to_json(ws, { header: 'A', blankrows: true }).findIndex((q) => q.A === 'Payment 3') + 1; ws[`D${r}`].v = 75;
    const f = w.Feasibility, g = X.utils.sheet_to_json(f, { header: 'A', blankrows: true }).findIndex((q) => String(q.A).startsWith('Construction (1')) + 1; f[`B${g}`].v = 30;
  });
  const want = make({ plan: next, launches, build_months: 30 }, { land_cost: 30e6 }), WD = computeDesign(want, want.alternatives[0]);
  agree({ ...edited, app: appraise(want, WD, feasibility(want, WD)) }, 'changed in the sheet');
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`cash-schedule: ALL PASSED (${cases.length * 2} mixed cases)`);
