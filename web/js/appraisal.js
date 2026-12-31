/**
 * Development appraisal: monthly cash flow, finance, project return (IRR), peak funding, the most the
 * land can cost for a target profit (residual land value), and price / cost sensitivity.
 *
 * Pure functions. Revenue, construction and land come from feasibility() (the user's own rates); the
 * timing, finance and fee inputs below are the user's assumptions. Nothing here is market data.
 * Conventions: AED, months from land purchase (month 0), money moves at the end of each month.
 */
import { FEASIBILITY_DEFAULTS, elementRates, resolveFallbackSaleRate } from './feasibility.js';
import { planningFails, blockingFails, safetyFails, failedInWords, soldWrong } from './check-words.js';
import { buildSchedule, readDeal, splitParties } from './cash-schedule.js';
export { planningFails, blockingFails, safetyFails, failedInWords };

export const APPRAISAL_DISCLAIMER =
  'Concept estimate from the assumptions shown. Not a valuation, an offer of finance or investment advice. VAT, tax and service charges are not included.';

/** [key, label, unit, step, min, max, default] */
export const APPRAISAL_FIELDS = [
  ['target_margin_pct', 'Target profit', '% of revenue', 1, 0, 80, 20],
  ['land_fee_pct', 'Land transfer fee', '% of land price', 0.5, 0, 20, 4],
  ['selling_pct', 'Sales and marketing', '% of revenue', 0.5, 0, 30, 5],
  ['pre_months', 'Design and permits', 'months', 1, 0, 60, 6],
  ['build_months', 'Construction', 'months', 1, 1, 120, 24],
  ['during_pct', 'Buyers pay during construction', '% of price', 5, 0, 100, 50],
  ['debt_pct', 'Share of the funding need borrowed', '%', 5, 0, 100, 50],
  ['interest_pct', 'Interest rate', '% a year', 0.25, 0, 40, 8],
];

export const APPRAISAL_DEFAULTS = Object.fromEntries(APPRAISAL_FIELDS.map((f) => [f[0], f[6]]));

/** Sales pace, used when selling. Same shape as APPRAISAL_FIELDS; the defaults are "all sold by handover". */
export const PACE_FIELDS = [
  ['sold_pct', 'Homes sold by handover', '% of sales income', 5, 0, 100, 100],
  ['sell_months', 'Months to sell the rest', 'after handover', 1, 0, 120, 0],
];

/**
 * Build to rent ("keep and rent"). A null default means there is no starting value: rent and exit yield are
 * market figures, so the user must enter them. Vacancy and running costs start at the values shown.
 */
export const RENT_FIELDS = [
  ['rent_aed_m2', 'Yearly rent', 'AED/m² net', 50, 0, 1000000, null],
  ['vacancy_pct', 'Vacancy', '% of rent', 0.5, 0, 100, 5],
  ['opex_pct', 'Running costs', '% of rent collected', 0.5, 0, 100, 15],
  ['exit_yield_pct', 'Exit yield', '% a year', 0.25, 0.1, 50, null],
];

export const DELAY_MONTHS = [0, 6, 12];

export const appraisalMode = (project) => (project?.feasibility?.appraisal?.mode === 'rent' ? 'rent' : 'sell');

function readFields(own, fields) {
  const v = {}, starting = [];
  for (const [k, label, , , min, max, def] of fields) {
    const raw = own[k], n = Number(raw);
    const set = raw !== undefined && raw !== null && raw !== '' && Number.isFinite(n);
    v[k] = set ? Math.min(max, Math.max(min, n)) : def;
    if (!set && def !== null) starting.push(label);
  }
  return { v, starting };
}

/** Sales pace in use. */
export function paceAssumptions(project) {
  const { v } = readFields(project?.feasibility?.appraisal || {}, PACE_FIELDS);
  v.sell_months = Math.round(v.sell_months);
  return v;
}

/** Rent inputs in use (null = not set), plus which are still starting values. A rent of 0 counts as not set. */
export function rentAssumptions(project) {
  const { v, starting } = readFields(project?.feasibility?.appraisal || {}, RENT_FIELDS);
  if (!(v.rent_aed_m2 > 0)) v.rent_aed_m2 = null;
  return { v, starting };
}

/**
 * Yearly income of a building kept and rented. One rent applies to all net area.
 *   gross rent      = rent per m2 x net area
 *   net income      = gross rent x (1 - vacancy) x (1 - running costs)   (running costs are a share of rent collected)
 *   value           = net income / exit yield
 */
export function rentalIncome(nia, q) {
  const gross = q.rent_aed_m2 * nia;
  const net = gross * (1 - q.vacancy_pct / 100) * (1 - q.opex_pct / 100);
  return { gross, net, value: q.exit_yield_pct > 0 ? net / (q.exit_yield_pct / 100) : null };
}

/** "a", "a and b", "a, b and c". */
export const listWords = (w) => (w.length < 3 ? w.join(' and ') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`);

/** The assumptions in use, plus which of them are still the starting values rather than the user's own. */
export function appraisalAssumptions(project) {
  const own = project?.feasibility?.appraisal || {};
  const a = {}, untouched = [];
  for (const [k, label, , , min, max, def] of APPRAISAL_FIELDS) {
    const raw = own[k], v = Number(raw);
    const set = raw !== undefined && raw !== null && raw !== '' && Number.isFinite(v);
    a[k] = set ? Math.min(max, Math.max(min, v)) : def;
    if (!set) untouched.push(label);
  }
  a.pre_months = Math.round(a.pre_months);
  a.build_months = Math.max(1, Math.round(a.build_months));
  return { a, untouched };
}

/** True when homes have sale rates of their own by type; a price for the shops alone does not count. */
export const homeRates = (project) => Object.entries(project?.feasibility?.sale_rates || {}).some(([k, v]) => k !== 'retail' && Number(typeof v === 'object' ? v?.rate : v) > 0);
/** Money rates still at the program's starting value: not the user's figure and not market data. */
export function startingRates(project) {
  const pf = project?.feasibility || {}, out = [];
  const same = (k) => !pf.entered?.[k] && (pf[k] === undefined || Number(pf[k]) === FEASIBILITY_DEFAULTS[k]);
  if (!homeRates(project) && resolveFallbackSaleRate(project) !== null && same('sale_price')) out.push('sale price');
  if (same('build_cost') && !elementRates(project).used) out.push('construction cost');
  return out;
}

/** Share of construction spend in month i of n: slow start, busy middle, slow finish. Sums to 1. */
export function spendShare(i, n) {
  const cum = (x) => (1 - Math.cos(Math.PI * x)) / 2;
  return cum((i + 1) / n) - cum(i / n);
}

/**
 * Monthly cash flow for a fixed land price.
 * x: { revenue (at today's prices), construction, softPct, contingencyPct, land }
 * When each line moves comes from buildSchedule() in cash-schedule.js; `s` can be passed in when it is already made.
 * Without a payment plan, launches or timing of its own: the share sold by handover (a.sold_pct) is paid as buyers pay
 * (a.during_pct evenly during construction, the rest at handover), the unsold share pays in full in equal parts over
 * the a.sell_months after handover, and sales and marketing follows what the buyers pay.
 * When a land owner puts the land in, its value counts as a cost of the project but no cash is paid for it (`inKind`).
 */
export function cashFlow(x, a, s = buildSchedule(a)) {
  const partner = a.deal?.partner, revenue = x.revenue * s.factor;
  const soft = (x.construction * x.softPct) / 100, cont = (x.construction * x.contingencyPct) / 100;
  const landFee = (x.land * a.land_fee_pct) / 100, selling = (revenue * a.selling_pct) / 100;
  const ownerShare = partner?.mode === 'income' ? partner.share / 100 : 0;
  const months = [];
  let balance = 0, interest = 0, peak = 0, peakMonth = 0;
  for (let m = 0; m <= s.end; m++) {
    const row = { m, land: x.land * s.land[m] + (m ? 0 : landFee), build: (x.construction + cont) * s.build[m], soft: soft * s.soft[m], selling: 0, revenue: x.revenue * s.available[m], received: x.revenue * s.received[m], interest: 0 };
    row.selling = s.marketing ? selling * s.marketing[m] : revenue > 0 ? (selling * row.received) / revenue : 0;
    row.inKind = partner && m === 0 ? x.land : 0;
    row.ownerIncome = ownerShare * row.revenue;
    // interest on last month's shortfall, for the borrowed share of it
    if (balance < 0) row.interest = (-balance * (a.debt_pct / 100) * (a.interest_pct / 100)) / 12;
    row.net = row.revenue - row.land - row.build - row.soft - row.selling;   // before finance
    balance += row.net + row.inKind - row.ownerIncome - row.interest;
    interest += row.interest;
    row.balance = balance;
    if (balance < peak) { peak = balance; peakMonth = m; }
    months.push(row);
  }
  const cost = { land: x.land, landFee, construction: x.construction, contingency: cont, soft, selling, interest };
  const totalCost = Object.values(cost).reduce((t, v) => t + v, 0);
  return { months, cost, totalCost, revenue, profit: revenue - totalCost, peakFunding: -peak, peakMonth, durationMonths: s.end };
}

const npvOf = (flows) => (r) => { let t = 0, d = 1; for (const v of flows) { t += v / d; d *= 1 + r; } return t; };
const yearly = (r) => 100 * ((1 + r) ** 12 - 1);
function rootBetween(npv, lo, hi) {
  let a = npv(lo);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, v = npv(mid);
    if (v * a > 0) { lo = mid; a = v; } else hi = mid;
  }
  return (lo + hi) / 2;
}
/** Yearly IRR (%) of monthly net flows; null when the flows never turn from negative to positive or no rate fits. */
export function annualIrr(flows) {
  if (!flows.some((v) => v < 0) || !flows.some((v) => v > 0)) return null;
  const npv = npvOf(flows), a = npv(-0.5), b = npv(1);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a * b > 0) return null;
  return yearly(rootBetween(npv, -0.5, 1));
}
/**
 * Every yearly rate that fits the flows (%). Early sales money or late costs can make more than one fit; the first is the
 * one nearest 0% on the side of the result (above for a profit, below for a loss), which is the one shown.
 */
export function irrRates(flows) {
  if (!flows.some((v) => v < 0) || !flows.some((v) => v > 0)) return [];
  const npv = npvOf(flows), zero = npv(0), out = [], way = zero >= 0 ? 1 : -1;
  for (const w of [way, -way]) {
    const most = w > 0 ? 1 : 0.5;
    for (let r = 0, v = zero, q = 0.0025; r < most; q *= 1.1) {
      const next = Math.min(q, most), u = npv(w * next);
      if (Number.isFinite(u) && u * v < 0) out.push(yearly(rootBetween(npv, w * r, w * next)));
      r = next; if (Number.isFinite(u)) v = u;
    }
  }
  return out;
}

/**
 * The land price at which profit after finance equals the target share of revenue.
 * Zero when even free land misses the target (`shortfall` says by how much).
 */
export function residualLand(x, a, s = buildSchedule(a)) {
  const income = x.revenue * s.factor, target = (income * a.target_margin_pct) / 100;
  const gap = (land) => cashFlow({ ...x, land }, a, s).profit - target;
  const free = gap(0);
  if (!(free > 0)) return { land: 0, reachable: false, shortfall: -free };
  let lo = 0, hi = income;                       // gap falls steadily as land gets dearer
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (gap(mid) > 0) lo = mid; else hi = mid; }
  return { land: (lo + hi) / 2, reachable: true, shortfall: 0 };
}

export const SQFT_PER_M2 = 10.7639;
export const PRICE_STEPS = [-20, -10, 0, 10];
export const COST_STEPS = [-10, 0, 10, 20];

/**
 * Full appraisal of one design option. `D` is computeDesign(); D.feasibility carries revenue and cost.
 * status 'ready' | 'needs_rates'. With land price 0 / blank the answer is the residual land value alone.
 *
 * Mode 'rent' (keep and rent). Assumption for the value date: the building is valued at completion (end of
 * construction) as if already fully let, and rent is earned from the month after. No letting-up period is modelled.
 * That value takes the place of sales income in the cash flow, all of it at completion, with no sales and
 * marketing cost and no buyer payments. So:
 *   total cost      = land + transfer fee + construction + contingency + soft costs + interest to completion
 *   yield on cost   = net yearly income / total cost
 *   profit          = value - total cost
 *   land supporting the target = the land price where  value - total cost(land) = target % x value
 */
export function appraise(project, D, f = D?.feasibility) {
  const { a, untouched } = appraisalAssumptions(project);
  Object.assign(a, paceAssumptions(project));
  const pf = project?.feasibility || {};
  const mode = appraisalMode(project), renting = mode === 'rent';
  a.deal = readDeal(pf.appraisal, renting);
  const rq = renting ? rentAssumptions(project) : null;
  const nia = Number(D?.areas?.inside ?? D?.nia) || 0;   // rent is for homes, shops and offices, not for parking floors
  const income = renting && rq.v.rent_aed_m2 !== null && nia > 0 ? rentalIncome(nia, rq.v) : null;
  const rent = renting ? { ...rq.v, nia, gross: income?.gross ?? null, net: income?.net ?? null, value: income?.value ?? null } : null;
  const revenue = renting ? rent.value : f?.revenueToday ?? f?.revenue;

  const missing = [];
  if (renting) {
    if (rq.v.rent_aed_m2 === null) missing.push('rent');
    else if (!(nia > 0)) missing.push('net area');
    if (rq.v.exit_yield_pct === null) missing.push('exit yield');
  } else if (!Number.isFinite(revenue) || !(revenue > 0)) missing.push(f?.missingRates?.length ? `sale rate for ${f.missingRates.join(', ')}` : 'sale rates');
  if (!Number.isFinite(f?.construction) || !(f.construction > 0)) missing.push('construction cost');
  if (!missing.length && !(revenue > 0)) missing.push('rent above the running costs and vacancy');
  if (missing.length) return { status: 'needs_rates', mode, rent, missing, a, untouched, disclaimer: APPRAISAL_DISCLAIMER };

  const pct = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : d);
  const land = Math.max(0, Number(pf.land_cost) || 0);
  const x = { revenue, construction: f.construction, softPct: pct(pf.soft_pct, 12), contingencyPct: pct(pf.contingency_pct, 10), land };
  // the assumptions the cash flow runs on: a kept building has no sales, only its value at completion
  const run = renting ? { ...a, selling_pct: 0, during_pct: 0, sold_pct: 100, sell_months: 0 } : a;
  const rlv = residualLand(x, run);
  const landKnown = land > 0;
  // without an asking price, show the scheme bought at its residual value
  const used = landKnown ? land : rlv.land;
  const cf = cashFlow({ ...x, land: used }, run);
  // the simple schedule keeps its method; the user's own schedule can have several rates that fit
  const own = run.deal.on, rateOf = (flows) => (own ? irrRates(flows)[0] ?? null : annualIrr(flows)), nets = cf.months.map((r) => r.net);
  const irr = rateOf(nets);
  const plotArea = Number(D?.plotArea) || 0, gfa = Number(D?.gfa) || 0;

  const sensitivity = PRICE_STEPS.map((p) => COST_STEPS.map((c) => {
    const y = { ...x, revenue: x.revenue * (1 + p / 100), construction: x.construction * (1 + c / 100) };
    const r = cashFlow({ ...y, land: used }, run);
    return { price: p, cost: c, marginPct: (100 * r.profit) / r.revenue, residualLand: residualLand(y, run).land };
  }));

  // construction running late: same prices and costs, spread over the longer programme
  const delays = DELAY_MONTHS.map((extra) => {
    const late = { ...run, build_months: run.build_months + extra };
    const r = cashFlow({ ...x, land: used }, late), q = residualLand(x, late);
    return { extra, buildMonths: late.build_months, marginPct: (100 * r.profit) / r.revenue, irrPct: rateOf(r.months.map((k) => k.net)), residualLand: q.land, reachable: q.reachable };
  });

  const marginPct = (100 * cf.profit) / cf.revenue;
  let verdict;
  if (!rlv.reachable) verdict = 'no_land_value';
  else if (!landKnown) verdict = 'max_price';
  else if (cf.profit < 0) verdict = 'loss';
  else verdict = land <= rlv.land ? 'meets_target' : 'below_target';

  return {
    status: 'ready', basis: { x, run }, mode, rent, verdict, a, untouched, constructionBasis: constructionBasis(project), disclaimer: APPRAISAL_DISCLAIMER,
    residualLand: rlv.land, reachable: rlv.reachable, shortfall: rlv.shortfall,
    residualPerPlotM2: plotArea ? rlv.land / plotArea : null,
    residualPerGfaSqft: gfa ? rlv.land / (gfa * SQFT_PER_M2) : null,
    landKnown, landUsed: used, headroom: landKnown ? rlv.land - land : null,
    revenue: cf.revenue, cost: cf.cost, totalCost: cf.totalCost, profit: cf.profit, marginPct,
    profitOnCostPct: (100 * cf.profit) / cf.totalCost,
    yieldOnCostPct: renting ? (100 * rent.net) / cf.totalCost : null,
    irrPct: irr, peakFunding: cf.peakFunding, peakMonth: cf.peakMonth, durationMonths: cf.durationMonths,
    months: cf.months, parties: splitParties(cf, run, (flows) => irrRates(flows)[0] ?? null), severalRates: own && irrRates(nets).length > 1, sensitivity, delays,
    startingRates: renting
      ? [...startingRates(project).filter((n) => n !== 'sale price'), ...rq.starting.map((n) => n.toLowerCase())]
      : startingRates(project),
  };
}

const M = (v, say) => (Math.abs(v) >= 1e6 ? say('verdict.million', '{n} million', { n: (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) }) : Math.round(v).toLocaleString('en-US'));
const inEnglish = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);

/** One plain sentence that answers the developer's question for this option. `say(key, english, vars)` translates it. */
export function verdictText(r, name, say = inEnglish) {
  if (name === undefined) name = say('verdict.this_option', 'This option');
  if (r.status !== 'ready') {
    const missing = r.missing.map((m) => (m.startsWith('sale rate for ') ? say('verdict.rate_for', 'sale rate for {types}', { types: m.slice(14) }) : say(`verdict.${m.replaceAll(' ', '_')}`, m)));
    return (r.missing.includes('rent') ? say('verdict.rent_not_set', 'Rent not set. ') : '') + say('verdict.add', 'Add the {missing} to see what the land is worth.', { missing: missing.join(say('verdict.and', ' and ')) });
  }
  const kept = r.mode === 'rent' ? say('verdict.kept', ' This assumes you keep and rent it.') : '';
  const partner = r.a.deal?.partner ? say('verdict.partner', ' The land owner puts the land in, so this is its value in the deal, not a cash price.') : '';
  return sentence(r, name, say) + kept + partner;
}

function sentence(r, name, say) {
  const target = r.a.target_margin_pct;
  if (r.verdict === 'no_land_value') return say('verdict.no_land_value', '{name} misses the {target}% profit target by AED {amount} even if the land were free.', { name, target, amount: M(r.shortfall, say) });
  const land = M(r.residualLand, say);
  if (r.verdict === 'max_price' && r.a.deal?.partner) return say('verdict.max_value', 'For {target}% profit, value the land at no more than AED {land} with {name}.', { name, target, land });
  if (r.verdict === 'max_price') return say('verdict.max_price', 'For {target}% profit, pay no more than AED {land} for the land with {name}.', { name, target, land });
  if (r.verdict === 'loss') return say('verdict.loss', '{name} loses AED {amount} at the land price you entered. For {target}% profit, the land should cost no more than AED {land}.', { name, target, land, amount: M(-r.profit, say) });
  const margin = r.marginPct.toFixed(1);
  if (r.verdict === 'meets_target') return say('verdict.meets_target', '{name} makes {margin}% profit at the land price you entered, which meets the {target}% target. The land could cost up to AED {land}.', { name, target, land, margin });
  return say('verdict.below_target', '{name} makes {margin}% profit at the land price you entered, under the {target}% target. The land should cost no more than AED {land}.', { name, target, land, margin });
}

/** What the construction cost rests on, for the screen and the report: 'elements' or 'single', with a sentence in English. */
export function constructionBasis(project) {
  const e = elementRates(project), f = { ...FEASIBILITY_DEFAULTS, ...project?.feasibility };
  if (e.used) return { method: 'elements', text: `Construction is priced with the ${e.of} element rates entered in the brief (foundations, frame, roof, walls, windows, partitions, finishes, services)` };
  const part = e.set ? `. ${e.set} of ${e.of} element rates are entered; they are used once all are` : '';
  return { method: 'single', text: `Construction AED ${Math.round(Number(f.build_cost) || 0).toLocaleString('en-US')} per m² gross above ground and AED ${Math.round(Number(f.basement_cost) || 0).toLocaleString('en-US')} per m² in basements${part}` };
}

/**
 * Appraise every option. Each carries `fails` (planning limits), `blocking` (those plus escape failures) and `notMet` (every
 * failed check in plain English). `best` supports the highest land price among the options with nothing blocking; homes
 * sold with bedrooms they do not have inflate the income, so an option without that fault goes first. If every option has
 * something blocking, `best` is only the closest one (fewest such failures) and bestMeetsLimits is false: never call it best.
 * bestSound is false too when the income of `best` counts bedrooms it does not have.
 */
export function appraiseOptions(project, rows) {
  const options = (rows || []).map(({ alt, D }) => ({ id: alt.id, name: alt.name || 'Design', D, alt, r: appraise(project, D), fails: planningFails(D), blocking: blockingFails(D), notMet: failedInWords(D) }));
  const worth = (p, q) => q.r.residualLand - p.r.residualLand;
  const ready = options.filter((o) => o.r.status === 'ready' && o.r.reachable);
  const legal = ready.filter((o) => !o.blocking.length).sort((p, q) => soldWrong(p.D) - soldWrong(q.D) || worth(p, q));
  const near = [...ready].sort((p, q) => p.blocking.length - q.blocking.length || worth(p, q));
  return { options, best: legal[0] || near[0] || null, bestMeetsLimits: legal.length > 0, bestSound: legal.length > 0 && !soldWrong(legal[0].D) };
}
