/**
 * When money moves: the buyers' payment plan, sales launches, the timing of each cost, land paid in instalments,
 * buyers' money held back until handover, and what each party puts in and gets.
 *
 * Pure functions on the user's own inputs; no market figures and no statement of law. Everything is off until set:
 * without these inputs the schedule is the simple one of the Money screen (a share paid evenly during construction,
 * the rest at handover, land in month 0). Months count from land purchase (month 0).
 */
export const MAX_ROWS = 12;
/** Last month a schedule can reach: start 240 + 120 months of sales + 120 months of payments. */
export const LAST_POSSIBLE = 480;

/** [key, label, does it take a number, smallest, largest] */
export const PLAN_WHEN = [
  ['booking', 'On booking', false, 0, 0],
  ['after_booking', 'Months after booking', true, 0, 120],
  ['month', 'In project month', true, 0, 300],
  ['spread', 'Evenly until handover', false, 0, 0],
  ['built', 'When this % is built', true, 1, 100],
  ['handover', 'At handover', false, 0, 0],
  ['after', 'Months after handover', true, 0, 120],
];
export const CURVES = [['even', 'Even'], ['s', 'Slow start and end']];
export const PARTNER_MODES = [
  ['equity', 'Land owner joins, by money put in'],
  ['profit', 'Land owner joins, share of profit'],
  ['income', 'Land owner joins, share of income'],
];
/** Lines whose timing can be set: [key, label, how it is spent when nothing is set] */
export const TIMED_LINES = [['construction', 'Construction', 's'], ['soft', 'Soft costs', 'even'], ['marketing', 'Sales and marketing', 'received']];

const blank = (v) => v === undefined || v === null || v === '' || typeof v === 'object' || typeof v === 'boolean' || !Number.isFinite(Number(v));
const num = (v, lo, hi, def) => (blank(v) ? def : Math.min(hi, Math.max(lo, Number(v))));
const whole = (v, lo, hi, def) => { const n = num(v, lo, hi, def); return n === null ? null : Math.round(n); };
const list = (v) => (Array.isArray(v) ? v.slice(0, MAX_ROWS).filter((r) => r && typeof r === 'object') : []);
export const rowsTotal = (rows) => Math.round(list(rows).reduce((t, r) => t + num(r.share, 0, 100, 0), 0) * 1e6) / 1e6;

/**
 * The inputs in use, cleaned. Rows of shares count only when they add up to 100%; otherwise the simple rule stays in
 * force and `unused` says what was left out and its total, for the screen, the report and Excel.
 */
export function readDeal(own = {}, renting = false) {
  const unused = [];
  const rows = (key, make) => {
    const got = list(own[key]);
    if (!got.length) return null;
    const total = rowsTotal(got);
    if (Math.abs(total - 100) > 1e-6) { unused.push({ key, total }); return null; }
    const out = got.map(make).filter((r) => r.share > 0);
    return out.length ? out : null;
  };
  const share = (r) => num(r.share, 0, 100, 0);
  const plan = renting ? null : rows('plan', (r) => {
    const w = PLAN_WHEN.find((q) => q[0] === r.when) || PLAN_WHEN[0];
    return { share: share(r), when: w[0], at: w[2] ? whole(r.at, w[3], w[4], w[3]) : 0 };
  });
  const launches = renting ? null : rows('launches', (r) => ({ share: share(r), start: whole(r.start, 0, 240, 0), months: whole(r.months, 1, 120, 1), price: num(r.price, -90, 500, 0) }));
  const land = rows('land_parts', (r) => ({ share: share(r), month: whole(r.month, 0, 300, 0) }));
  const timing = {};
  for (const [key, , usual] of TIMED_LINES) {
    const t = own.timing?.[key];
    if (!t || typeof t !== 'object' || (renting && key === 'marketing')) continue;
    const curve = CURVES.some((c) => c[0] === t.curve) ? t.curve : usual;
    if (key === 'construction') { if (curve !== usual) timing[key] = { curve }; continue; }
    if (key === 'marketing' && curve === 'received') continue;
    const start = whole(t.start, 0, 240, null), months = whole(t.months, 1, 240, null);
    if (start !== null || months !== null || curve !== usual) timing[key] = { curve, start, months };
  }
  const held = renting ? 0 : num(own.held_pct, 0, 100, 0);
  let partner = null;
  const mode = PARTNER_MODES.find((q) => q[0] === own.partner?.mode)?.[0];
  if (mode === 'equity') partner = { mode, share: null };
  else if (mode) {
    const s = num(own.partner.share, 0, 100, null);
    if (s > 0) partner = { mode, share: s }; else unused.push({ key: 'partner', total: null });
  }
  const deal = { plan, launches, land: partner ? null : land, timing, held, partner, unused };
  deal.on = !!(plan || launches || deal.land || Object.keys(timing).length || held || partner);
  return deal;
}

/** Share spent by x (0 to 1) of the way through. */
const spent = (x, curve) => (curve === 'even' ? x : (1 - Math.cos(Math.PI * x)) / 2);
/** Sales income as a share of income at today's prices, from the price changes of the launches (1 without them). */
export function launchFactor(own, renting = false) {
  const { launches } = readDeal(own || {}, renting);
  return launches ? launches.reduce((t, r) => t + (r.share / 100) * (1 + r.price / 100), 0) : 1;
}

/** Months of building needed until this share of the construction money is spent. */
export function monthsToBuilt(pct, n, curve = 's') {
  const p = Math.min(1, Math.max(0, pct / 100));
  return Math.max(1, Math.ceil(n * (curve === 'even' ? p : Math.acos(1 - 2 * p) / Math.PI) - 1e-9));
}

/**
 * Shares of each money line by month. `a`: the assumptions of appraisal.js with an optional `deal` from readDeal().
 *   booked     price of the homes sold in each month, as a share of today's sales income
 *   received   what the buyers pay, by the payment plan of each sale. A payment that falls due before the home is
 *              sold is paid when it is sold.
 *   available  the same money less the part held until handover
 *   factor     sales income as a share of income at today's prices (price changes of the launches)
 */
export function buildSchedule(a) {
  const d = a.deal || {}, pre = a.pre_months, n = a.build_months, last = pre + n;
  const sold = (a.sold_pct ?? 100) / 100, tail = sold < 1 ? a.sell_months ?? 0 : 0;
  const plan = d.plan || [{ share: a.during_pct, when: 'spread', at: 0 }, { share: 100 - a.during_pct, when: 'handover', at: 0 }];
  const sales = d.launches || [{ share: 100 * sold, start: pre + 1, months: 1, price: 0 }, { share: 100 * (1 - sold), start: tail ? last + 1 : last, months: tail || 1, price: 0 }];
  const line = () => new Float64Array(LAST_POSSIBLE + 61);
  const booked = line(), received = line(), build = line(), soft = line(), land = line();
  let factor = 0;
  for (const s of sales) {
    const v = (s.share / 100) * (1 + (s.price || 0) / 100);
    factor += v;
    if (v) for (let t = s.start; t < s.start + s.months; t++) booked[t] += v / s.months;
  }
  const curve = d.timing?.construction?.curve || 's';
  const due = (q) => (q.when === 'handover' ? last : q.when === 'after' ? last + q.at : q.when === 'month' ? q.at : pre + monthsToBuilt(q.at, n, curve));
  for (const q of plan) {
    const part = q.share / 100;
    if (!part) continue;
    for (let t = 0; t < booked.length; t++) {
      const v = booked[t] * part;
      if (!v) continue;
      if (q.when === 'booking') received[t] += v;
      else if (q.when === 'after_booking') received[t + q.at] += v;
      else if (q.when === 'spread') {
        if (t >= last) received[t] += v;
        else { const from = Math.max(t, pre + 1); for (let m = from; m <= last; m++) received[m] += v / (last - from + 1); }
      } else received[Math.max(t, due(q))] += v;
    }
  }
  const run = (to, start, months, how) => { for (let i = 0; i < months; i++) to[start + i] += spent((i + 1) / months, how) - spent(i / months, how); return to; };
  run(build, pre + 1, n, curve);
  const span = (t, to) => { const start = t?.start ?? 1; return run(to, start, t?.months ?? Math.max(1, last - start + 1), t?.curve || 'even'); };
  span(d.timing?.soft, soft);
  const marketing = d.timing?.marketing ? span(d.timing.marketing, line()) : null;
  for (const q of d.land || [{ share: 100, month: 0 }]) land[q.month] += q.share / 100;
  // money held back is released at handover
  const held = (d.held || 0) / 100, available = received.slice();
  if (held) { let kept = 0; for (let m = 0; m < last; m++) { kept += received[m] * held; available[m] = received[m] * (1 - held); } available[last] += kept; }
  let end = last;
  for (let m = received.length - 1; m > last; m--) if (received[m] || soft[m] || land[m] || marketing?.[m]) { end = m; break; }
  return { last, end, factor, booked, received, available, build, soft, marketing, land };
}

/**
 * What the developer, the land owner and the lender put in and get, month by month, from a cash flow of appraisal.js.
 * The rule (written out for the user by partyRules):
 *   - Loan and developer money cover each month's shortfall in the shares set, and are repaid side by side.
 *   - A surplus is paid out only when no later month needs it. If the project ends short, the developer covers it.
 *   - Land owner, `equity`: first gets the land value back, then a share of the rest by money put in
 *     (land value against the most the developer has in at one time); `profit`: a share of every payout;
 *     `income`: a share of the income in the month the project gets it.
 * Profits of developer and land owner add up to the project's profit; the lender's is the interest.
 */
export function splitParties(cf, a, irr) {
  const p = a.deal?.partner || null, debt = a.debt_pct / 100, B = cf.months.map((r) => r.balance), end = B.length - 1;
  const own = [], loan = [], out = [];
  B.forEach((b, m) => { const s = Math.max(0, -b); loan.push(m === end ? 0 : debt * s); own.push(m === end ? s : (1 - debt) * s); });
  for (let m = end, low = Infinity; m >= 0; m--) { low = Math.min(low, B[m]); out[m] = Math.max(0, low); }
  const land = p ? cf.cost.land : 0, most = Math.max(0, ...own);
  const ownerPart = !p ? 0 : p.mode === 'equity' ? (land + most > 0 ? land / (land + most) : 0) : p.share / 100;
  const ownerOut = (v) => (!p || p.mode === 'income' ? 0 : p.mode === 'profit' ? v * ownerPart : Math.min(v, land) + Math.max(0, v - land) * ownerPart);
  const step = (v, m) => v[m] - (m ? v[m - 1] : 0), cum = out.map(ownerOut);
  const rows = cf.months.map((r, m) => ({
    m, developerIn: own[m], loan: loan[m], paidOut: out[m],
    developer: -step(own, m) + step(out, m) - step(cum, m),
    owner: p ? (m ? 0 : -land) + step(cum, m) + r.ownerIncome : 0,
    lender: -step(loan, m) + r.interest,
  }));
  const party = (key, most_) => { const flows = rows.map((r) => r[key]); return { key, putIn: most_, profit: flows.reduce((t, v) => t + v, 0), irrPct: irr(flows) }; };
  const list_ = [party('developer', most)];
  if (p) list_.push(party('owner', land));
  if (debt > 0) list_.push(party('lender', Math.max(0, ...loan)));
  return { list: list_, rows, ownerPartPct: 100 * ownerPart, mode: p?.mode || null };
}

const fill = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);
const aed = (v) => Math.round(v).toLocaleString('en-US'), pct = (v) => String(Math.round(v * 100) / 100);

/** The exact sharing rule of an appraisal result in plain sentences. `say(key, english, vars)` translates. */
export function partyRules(r, say = fill) {
  const s = [], q = r.parties, land = aed(r.landUsed), p = r.a.deal?.partner;
  if (r.a.debt_pct > 0) s.push(say('party.loan', 'Each month the loan covers {debt}% of what the project is short and the developer covers the rest. Both are repaid side by side as money comes in. Interest is {rate}% a year, charged monthly on the loan.', { debt: pct(r.a.debt_pct), rate: pct(r.a.interest_pct) }));
  else s.push(say('party.no_loan', 'There is no loan: the developer covers every shortfall and takes the money back as it comes in.'));
  s.push(say('party.payout', 'Money left over is paid out only when no later month needs it.'));
  if (p?.mode === 'equity') s.push(say('party.equity', 'The land owner puts the land in at AED {land}. Payouts go to the land owner until that is returned. The rest is split by money put in: land owner {owner}%, developer {developer}%. The developer has at most AED {most} in.', { land, owner: pct(q.ownerPartPct), developer: pct(100 - q.ownerPartPct), most: aed(q.list[0].putIn) }));
  if (p?.mode === 'profit') s.push(say('party.profit', 'The land owner puts the land in at AED {land} and gets {share}% of every payout. The payouts add up to income less all costs except the land. The developer gets the rest.', { land, share: pct(p.share) }));
  if (p?.mode === 'income') s.push(say('party.income', 'The land owner puts the land in at AED {land} and gets {share}% of the income in the month the project gets it. The developer pays all costs and gets the rest.', { land, share: pct(p.share) }));
  if (p) s.push(say('party.fee', 'The land transfer fee is still counted. Set it to 0 if none is due.'));
  s.push(say('party.loss', 'If the project ends short, the developer covers it and repays the loan.'));
  s.push(p ? say('party.measure_land', 'Profit is what a party gets less what it puts in. The land counts as the land owner\'s money in, in month 0.') : say('party.measure', 'Profit is what a party gets less what it puts in.'));
  return s;
}

/** What was entered but is not in use, in plain sentences. */
export function unusedNotes(deal, say = fill) {
  return (deal?.unused || []).map(({ key, total }) => {
    const n = total === null ? '' : pct(total);
    if (key === 'plan') return say('plan.bad_plan', 'The payment plan adds up to {n}%, not 100%. It is not used until it does.', { n });
    if (key === 'launches') return say('plan.bad_launches', 'The sales launches add up to {n}% of the homes, not 100%. They are not used until they do.', { n });
    if (key === 'land_parts') return say('plan.bad_land', 'The land instalments add up to {n}%, not 100%. They are not used until they do.', { n });
    return say('plan.bad_partner', 'Enter the land owner\'s share. Until then the land is counted as bought.');
  });
}

/** When a payment of the plan is due, in words. */
export function whenText(q, say = fill) {
  const n = q.at;
  switch (q.when) {
    case 'after_booking': return say('plan.t_after_booking', '{n} months after booking', { n });
    case 'month': return say('plan.t_month', 'in project month {n}', { n });
    case 'spread': return say('plan.t_spread', 'evenly from booking to handover');
    case 'built': return say('plan.t_built', 'when {n}% is built', { n });
    case 'handover': return say('plan.t_handover', 'at handover');
    case 'after': return say('plan.t_after', '{n} months after handover', { n });
    default: return say('plan.t_booking', 'on booking');
  }
}
