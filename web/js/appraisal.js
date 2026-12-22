/**
 * Development appraisal: monthly cash flow, finance, project return (IRR), peak funding, the most the
 * land can cost for a target profit (residual land value), and price / cost sensitivity.
 *
 * Pure functions. Revenue, construction and land come from feasibility() (the user's own rates); the
 * timing, finance and fee inputs below are the user's assumptions. Nothing here is market data.
 * Conventions: AED, months from land purchase (month 0), money moves at the end of each month.
 */
import { FEASIBILITY_DEFAULTS, resolveFallbackSaleRate } from './feasibility.js';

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

/** Money rates still at the program's starting value: not the user's figure and not market data. */
export function startingRates(project) {
  const pf = project?.feasibility || {}, out = [];
  const same = (k) => pf[k] === undefined || Number(pf[k]) === FEASIBILITY_DEFAULTS[k];
  if (!Object.keys(pf.sale_rates || {}).length && resolveFallbackSaleRate(project) !== null && same('sale_price')) out.push('sale price');
  if (same('build_cost')) out.push('construction cost');
  return out;
}

/** Limits a design must meet; the target GFA is a wish, not a limit. */
export const planningFails = (D) => (D?.checks || []).filter((c) => c.status === 'fail' && ['Planning', 'Site', 'Parking'].includes(c.group) && c.rule !== 'Target GFA');

/** Share of construction spend in month i of n: slow start, busy middle, slow finish. Sums to 1. */
export function spendShare(i, n) {
  const cum = (x) => (1 - Math.cos(Math.PI * x)) / 2;
  return cum((i + 1) / n) - cum(i / n);
}

/**
 * Monthly cash flow for a fixed land price.
 * x: { revenue, construction, softPct, contingencyPct, land }
 */
export function cashFlow(x, a) {
  const pre = a.pre_months, n = a.build_months, last = pre + n;
  const soft = (x.construction * x.softPct) / 100, cont = (x.construction * x.contingencyPct) / 100;
  const landFee = (x.land * a.land_fee_pct) / 100, selling = (x.revenue * a.selling_pct) / 100;
  const during = a.during_pct / 100;
  const months = [];
  let balance = 0, interest = 0, peak = 0, peakMonth = 0;
  for (let m = 0; m <= last; m++) {
    const row = { m, land: 0, build: 0, soft: 0, selling: 0, revenue: 0, interest: 0 };
    if (m === 0) row.land = x.land + landFee;
    if (m > 0) row.soft = soft / last;
    if (m > pre) {
      row.build = (x.construction + cont) * spendShare(m - pre - 1, n);
      row.revenue = (x.revenue * during) / n;
    }
    if (m === last) row.revenue += x.revenue * (1 - during);
    row.selling = x.revenue > 0 ? (selling * row.revenue) / x.revenue : 0;
    // interest on last month's shortfall, for the borrowed share of it
    if (balance < 0) row.interest = (-balance * (a.debt_pct / 100) * (a.interest_pct / 100)) / 12;
    row.net = row.revenue - row.land - row.build - row.soft - row.selling;   // before finance
    balance += row.net - row.interest;
    interest += row.interest;
    row.balance = balance;
    if (balance < peak) { peak = balance; peakMonth = m; }
    months.push(row);
  }
  const cost = { land: x.land, landFee, construction: x.construction, contingency: cont, soft, selling, interest };
  const totalCost = Object.values(cost).reduce((t, v) => t + v, 0);
  return { months, cost, totalCost, revenue: x.revenue, profit: x.revenue - totalCost, peakFunding: -peak, peakMonth, durationMonths: last };
}

/** Yearly IRR (%) of monthly net flows; null when the flows never turn from negative to positive or no rate fits. */
export function annualIrr(flows) {
  if (!flows.some((v) => v < 0) || !flows.some((v) => v > 0)) return null;
  const npv = (r) => { let t = 0, d = 1; for (const v of flows) { t += v / d; d *= 1 + r; } return t; };
  let lo = -0.5, hi = 1;
  let a = npv(lo), b = npv(hi);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a * b > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, v = npv(mid);
    if (v * a > 0) { lo = mid; a = v; } else hi = mid;
  }
  const r = (lo + hi) / 2;
  return 100 * ((1 + r) ** 12 - 1);
}

/**
 * The land price at which profit after finance equals the target share of revenue.
 * Zero when even free land misses the target (`shortfall` says by how much).
 */
export function residualLand(x, a) {
  const target = (x.revenue * a.target_margin_pct) / 100;
  const gap = (land) => cashFlow({ ...x, land }, a).profit - target;
  const free = gap(0);
  if (!(free > 0)) return { land: 0, reachable: false, shortfall: -free };
  let lo = 0, hi = x.revenue;                       // gap falls steadily as land gets dearer
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (gap(mid) > 0) lo = mid; else hi = mid; }
  return { land: (lo + hi) / 2, reachable: true, shortfall: 0 };
}

export const SQFT_PER_M2 = 10.7639;
export const PRICE_STEPS = [-20, -10, 0, 10];
export const COST_STEPS = [-10, 0, 10, 20];

/**
 * Full appraisal of one design option. `D` is computeDesign(); D.feasibility carries revenue and cost.
 * status 'ready' | 'needs_rates'. With land price 0 / blank the answer is the residual land value alone.
 */
export function appraise(project, D, f = D?.feasibility) {
  const { a, untouched } = appraisalAssumptions(project);
  const pf = project?.feasibility || {};
  const missing = [];
  if (!Number.isFinite(f?.revenue) || !(f.revenue > 0)) missing.push(f?.missingRates?.length ? `sale rate for ${f.missingRates.join(', ')}` : 'sale rates');
  if (!Number.isFinite(f?.construction) || !(f.construction > 0)) missing.push('construction cost');
  if (missing.length) return { status: 'needs_rates', missing, a, untouched, disclaimer: APPRAISAL_DISCLAIMER };

  const pct = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : d);
  const land = Math.max(0, Number(pf.land_cost) || 0);
  const x = { revenue: f.revenue, construction: f.construction, softPct: pct(pf.soft_pct, 12), contingencyPct: pct(pf.contingency_pct, 10), land };
  const rlv = residualLand(x, a);
  const landKnown = land > 0;
  // without an asking price, show the scheme bought at its residual value
  const used = landKnown ? land : rlv.land;
  const cf = cashFlow({ ...x, land: used }, a);
  const irr = annualIrr(cf.months.map((r) => r.net));
  const plotArea = Number(D?.plotArea) || 0, gfa = Number(D?.gfa) || 0;

  const sensitivity = PRICE_STEPS.map((p) => COST_STEPS.map((c) => {
    const y = { ...x, revenue: x.revenue * (1 + p / 100), construction: x.construction * (1 + c / 100) };
    const r = cashFlow({ ...y, land: used }, a);
    return { price: p, cost: c, marginPct: (100 * r.profit) / y.revenue, residualLand: residualLand(y, a).land };
  }));

  const marginPct = (100 * cf.profit) / cf.revenue;
  let verdict;
  if (!rlv.reachable) verdict = 'no_land_value';
  else if (!landKnown) verdict = 'max_price';
  else if (cf.profit < 0) verdict = 'loss';
  else verdict = land <= rlv.land ? 'meets_target' : 'below_target';

  return {
    status: 'ready', verdict, a, untouched, disclaimer: APPRAISAL_DISCLAIMER,
    residualLand: rlv.land, reachable: rlv.reachable, shortfall: rlv.shortfall,
    residualPerPlotM2: plotArea ? rlv.land / plotArea : null,
    residualPerGfaSqft: gfa ? rlv.land / (gfa * SQFT_PER_M2) : null,
    landKnown, landUsed: used, headroom: landKnown ? rlv.land - land : null,
    revenue: cf.revenue, cost: cf.cost, totalCost: cf.totalCost, profit: cf.profit, marginPct,
    profitOnCostPct: (100 * cf.profit) / cf.totalCost,
    irrPct: irr, peakFunding: cf.peakFunding, peakMonth: cf.peakMonth, durationMonths: cf.durationMonths,
    months: cf.months, sensitivity,
    startingRates: startingRates(project),
  };
}

const M = (v, say) => (Math.abs(v) >= 1e6 ? say('verdict.million', '{n} million', { n: (v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) }) : Math.round(v).toLocaleString('en-US'));
const inEnglish = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);

/** One plain sentence that answers the developer's question for this option. `say(key, english, vars)` translates it. */
export function verdictText(r, name, say = inEnglish) {
  if (name === undefined) name = say('verdict.this_option', 'This option');
  if (r.status !== 'ready') {
    const missing = r.missing.map((m) => (m.startsWith('sale rate for ') ? say('verdict.rate_for', 'sale rate for {types}', { types: m.slice(14) }) : say(`verdict.${m.replaceAll(' ', '_')}`, m)));
    return say('verdict.add', 'Add the {missing} to see what the land is worth.', { missing: missing.join(say('verdict.and', ' and ')) });
  }
  const target = r.a.target_margin_pct;
  if (r.verdict === 'no_land_value') return say('verdict.no_land_value', '{name} misses the {target}% profit target by AED {amount} even if the land were free.', { name, target, amount: M(r.shortfall, say) });
  const land = M(r.residualLand, say);
  if (r.verdict === 'max_price') return say('verdict.max_price', 'For {target}% profit, pay no more than AED {land} for the land with {name}.', { name, target, land });
  if (r.verdict === 'loss') return say('verdict.loss', '{name} loses AED {amount} at the land price you entered. For {target}% profit, the land should cost no more than AED {land}.', { name, target, land, amount: M(-r.profit, say) });
  const margin = r.marginPct.toFixed(1);
  if (r.verdict === 'meets_target') return say('verdict.meets_target', '{name} makes {margin}% profit at the land price you entered, which meets the {target}% target. The land could cost up to AED {land}.', { name, target, land, margin });
  return say('verdict.below_target', '{name} makes {margin}% profit at the land price you entered, under the {target}% target. The land should cost no more than AED {land}.', { name, target, land, margin });
}

/**
 * Appraise every option. `best` supports the highest land price among the options that meet the planning
 * limits; if none does, among all of them, with bestMeetsLimits false.
 */
export function appraiseOptions(project, rows) {
  const options = (rows || []).map(({ alt, D }) => ({ id: alt.id, name: alt.name || 'Design', D, alt, r: appraise(project, D), fails: planningFails(D) }));
  const ready = options.filter((o) => o.r.status === 'ready' && o.r.reachable).sort((p, q) => q.r.residualLand - p.r.residualLand);
  const legal = ready.filter((o) => !o.fails.length);
  return { options, best: legal[0] || ready[0] || null, bestMeetsLimits: legal.length > 0 };
}
