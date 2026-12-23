// The "Payment plan and timing" part of the Money screen: the inputs of cash-schedule.js and price-premium.js, and the
// "Cash flow in detail" part of the answer (who gets what, and every month).
import { H, N } from './util.js';
import { tr, tx, ltr } from './i18n.js';
import { PLAN_WHEN, CURVES, PARTNER_MODES, TIMED_LINES, MAX_ROWS, rowsTotal, partyRules, unusedNotes, readDeal } from './cash-schedule.js';
import { VIEW_KINDS, MAX_VIEW_ROWS, premiumInputs, viewsMissing } from './price-premium.js';
import { appraisalAssumptions, appraisalMode, paceAssumptions } from './appraisal.js';
import { irrText } from './client-report.js';

export const CASH_CSS = `
.ap:has(.ap-adv[open]){grid-template-columns:345px minmax(0,1fr);max-width:1320px}.ap-in details+h3{margin-top:16px}.ap-adv{margin:16px 0 0;border:1px solid var(--line);border-radius:6px}.ap-adv>summary{cursor:pointer;font-size:13px;font-weight:650;padding:10px}.ap-adv>div{padding:0 10px 10px}
.ap-adv h4{font-size:12.5px;margin:16px 0 4px}.ap-adv h4:first-child{margin-top:2px}.ap-adv p{margin:0 0 6px;font-size:12px;line-height:1.4;color:var(--muted)}
.cp-rows{width:100%;border-collapse:collapse}.ap .cp-rows{background:none}.ap .cp-rows th,.ap .cp-rows td{padding:2px 3px 2px 0;border:0;white-space:normal;text-align:start;vertical-align:bottom;font-size:11.5px;line-height:1.2}.cp-rows tr>:last-child{padding-inline-end:0!important}
.ap-in .cp-rows input,.ap-in .cp-rows select{width:100%;min-width:0;margin:0;padding-inline:5px;box-sizing:border-box}.cp-n{width:54px}.cp-x{width:24px}.cp-x button{width:24px;height:28px;padding:0;border:0;background:none;color:var(--muted);cursor:pointer;font-size:16px}
.cp-foot{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 0;font-size:12px}.cp-foot .bad{color:#a8322a;font-weight:650;background:none}.cp-foot .ok{color:#1f7a4d;background:none}
.ap-months{max-height:380px;overflow:auto;border:1px solid var(--line);border-radius:6px}.ap .ap-months th{position:sticky;top:0;background:var(--panel);white-space:normal;vertical-align:bottom}.ap .ap-months td,.ap .ap-months th{padding:4px 8px;font-size:12px}.ap .ap-months tr.sum td{font-weight:650;position:sticky;bottom:0;background:var(--panel);border-top:1px solid var(--text)}
.ap-rule{margin:8px 0 14px;padding-inline-start:18px;max-width:80ch;font-size:13px;line-height:1.45}.ap-detail>summary{cursor:pointer;font-size:14px;font-weight:650;margin:22px 0 8px}
@media(max-width:900px){.ap:has(.ap-adv[open]){grid-template-columns:minmax(0,1fr)}}
@media(max-width:760px){.cp-x{width:34px}.cp-x button{width:34px;height:40px}.ap-in .ap-adv input,.ap-in .ap-adv select{min-height:40px}.ap-adv .btn{min-height:40px}.ap-adv>summary,.ap-detail>summary{padding-block:12px}}`;

const option = (list, ns, now) => list.map(([k, l]) => `<option value="${k}" ${k === now ? 'selected' : ''}>${H(tx(ns, l))}</option>`).join('');
const box = (path, v, { min = 0, max = 100, step = 1, name, ph = '', off = false }) => `<input type="number" data-cp="${path}" min="${min}" max="${max}" step="${step}" value="${H(v ?? '')}" placeholder="${H(ph)}" aria-label="${H(name)}" ${off ? 'disabled' : ''}>`;
const pick = (path, html, name) => `<select data-cp="${path}" aria-label="${H(name)}">${html}</select>`;
const button = (act, text) => `<button class="btn sm" type="button" data-cp-do="${act}">${text}</button>`;
const remove = (act) => `<td class="cp-x"><button type="button" data-cp-do="${act}" aria-label="${H(tr('plan.remove', 'Remove this row'))}" title="${H(tr('plan.remove', 'Remove this row'))}">×</button></td>`;
const table = (heads, rows) => `<table class="cp-rows"><tr>${heads.map((h, i) => `<th class="${i || heads.wide ? 'cp-n' : ''}">${h}</th>`).join('')}<th></th></tr>${rows.join('')}</table>`;
const totalText = (rows) => { const n = rowsTotal(rows), ok = Math.abs(n - 100) < 1e-6; return `<span class="${ok ? 'ok' : 'bad'}">${ok ? tr('plan.total_ok', 'Total 100%') : tr('plan.total_bad', 'Total {n}%, must be 100%', { n: N(n, 2) })}</span>`; };
const foot = (key, rows, max = MAX_ROWS) => `<div class="cp-foot"><span data-cp-total="${key}">${totalText(rows)}</span>${rows.length < max ? button(`add ${key}`, tr('plan.add_row', 'Add a row')) : ''}${button(`clear ${key}`, tr('plan.clear', 'Remove all'))}</div>`;

/** The rows a list starts with: the same figures as before it was switched on. */
function firstRows(p, key) {
  const { a } = appraisalAssumptions(p), pace = paceAssumptions(p), last = a.pre_months + a.build_months;
  if (key === 'plan') return [{ share: a.during_pct, when: 'spread' }, { share: 100 - a.during_pct, when: 'handover' }].filter((r) => r.share > 0);
  if (key === 'land_parts') return [{ share: 100, month: 0 }];
  const left = 100 - pace.sold_pct;
  return [{ share: pace.sold_pct, start: a.pre_months + 1, months: 1, price: 0 }, { share: left, start: pace.sell_months ? last + 1 : last, months: pace.sell_months || 1, price: 0 }].filter((r) => r.share > 0);
}
const NEW_ROW = { plan: () => ({ share: 0, when: 'booking' }), launches: () => ({ share: 0, start: 1, months: 1, price: 0 }), land_parts: () => ({ share: 0, month: 1 }) };

function inputsHtml(p, canView) {
  const own = p.feasibility.appraisal || {}, selling = appraisalMode(p) === 'sell', { a } = appraisalAssumptions(p), last = a.pre_months + a.build_months;
  const pc = tr('plan.share', 'Share %'), has = (k) => Array.isArray(own[k]) && own[k].length;
  let h = '';
  if (selling) {
    h += `<h4>${tr('plan.buyers', 'How buyers pay')}</h4>`;
    if (has('plan')) {
      const heads = [pc, tr('plan.when', 'When'), tr('plan.number', 'Number')];
      h += `<table class="cp-rows"><tr><th class="cp-n">${heads[0]}</th><th>${heads[1]}</th><th class="cp-n">${heads[2]}</th><th class="cp-x"></th></tr>${own.plan.map((r, i) => {
        const w = PLAN_WHEN.find((q) => q[0] === r.when) || PLAN_WHEN[0];
        return `<tr><td>${box(`plan.${i}.share`, r.share, { step: 5, name: heads[0] })}</td><td>${pick(`plan.${i}.when`, option(PLAN_WHEN, 'plan', w[0]), heads[1])}</td><td>${w[2] ? box(`plan.${i}.at`, r.at ?? w[3], { min: w[3], max: w[4], name: tx('plan', w[1]) }) : ''}</td>${remove(`drop plan ${i}`)}</tr>`;
      }).join('')}</table>${foot('plan', own.plan)}<p>${tr('plan.rule', 'A payment due before a home is sold is paid when it is sold.')}${has('launches') ? '' : ` ${tr('plan.when_sold', 'Homes sold by handover count as sold when construction starts (month {n}).', { n: a.pre_months + 1 })}`}</p>`;
    } else h += `<p>${tr('plan.simple', 'Now: {n}% evenly from sale to handover, the rest at handover.', { n: a.during_pct })}</p>${button('start plan', tr('plan.set', 'Set a payment plan'))}`;

    h += `<h4>${tr('plan.launches', 'Sales launches')}</h4>`;
    if (has('launches')) {
      const heads = [tr('plan.homes', 'Homes %'), tr('plan.from', 'From month'), tr('plan.over', 'Months to sell'), tr('plan.price', 'Price change %')];
      h += table(Object.assign(heads, { wide: true }), own.launches.map((r, i) => `<tr><td>${box(`launches.${i}.share`, r.share, { step: 5, name: heads[0] })}</td><td>${box(`launches.${i}.start`, r.start, { max: 240, name: heads[1] })}</td><td>${box(`launches.${i}.months`, r.months, { min: 1, max: 120, name: heads[2] })}</td><td>${box(`launches.${i}.price`, r.price, { min: -90, max: 500, name: heads[3] })}</td>${remove(`drop launches ${i}`)}</tr>`));
      h += foot('launches', own.launches);
    } else h += `<p>${tr('plan.no_launches', 'Now: the sales pace above, at one price.')}</p>${button('start launches', tr('plan.set_launches', 'Set sales launches'))}`;

    h += `<label class="field" style="margin-top:14px">${tr('plan.held', 'Buyers\' money held until handover')} <span class="u">(${tr('plan.held_unit', '% of what they pay before it')})</span>${box('held_pct', own.held_pct, { step: 5, name: tr('plan.held', 'Buyers\' money held until handover'), ph: '0' })}</label><p>${tr('plan.held_note', 'Your own figure. Ask your bank or adviser what applies.')}</p>`;
  }
  // ---- costs
  const cH = ['', tr('plan.spent', 'Spent'), tr('plan.start', 'From month'), tr('plan.months', 'Months')];
  h += `<h4>${tr('plan.costs', 'When costs are paid')}</h4><table class="cp-rows"><tr><th>${cH[1]}</th><th class="cp-n">${cH[2]}</th><th class="cp-n">${cH[3]}</th></tr>${TIMED_LINES.filter(([k]) => selling || k !== 'marketing').map(([k, l, usual]) => {
    const t = own.timing?.[k] || {}, curve = t.curve || usual, follows = curve === 'received', name = tx('plan', l), list = k === 'marketing' ? [['received', 'As buyers pay'], ...CURVES] : CURVES;
    const at = k === 'construction' ? `<td>${box('fixed', a.pre_months + 1, { off: true, name: `${name}: ${cH[2]}` })}</td><td>${box('fixed', a.build_months, { off: true, name: `${name}: ${cH[3]}` })}</td>`
      : `<td>${box(`timing.${k}.start`, t.start, { max: 240, off: follows, ph: follows ? '' : '1', name: `${name}: ${cH[2]}` })}</td><td>${box(`timing.${k}.months`, t.months, { min: 1, max: 240, off: follows, ph: follows ? '' : String(Math.max(1, last - (Number(t.start) || 1) + 1)), name: `${name}: ${cH[3]}` })}</td>`;
    return `<tr><td colspan="3" style="padding-top:6px">${H(name)}</td></tr><tr><td>${pick(`timing.${k}.curve`, option(list, 'plan', curve), `${name}: ${cH[1]}`)}</td>${at}</tr>`;
  }).join('')}</table><p style="margin-top:6px">${tr('plan.costs_note', 'Construction follows the design and construction months above. Months you type here stay as typed if construction runs late.')}</p>`;
  // ---- land and partner
  const mode = PARTNER_MODES.some((q) => q[0] === own.partner?.mode) ? own.partner.mode : '';
  h += `<h4>${tr('plan.land', 'Land')}</h4>${pick('partner.mode', `<option value="">${H(tr('plan.bought', 'Developer buys the land'))}</option>${option(PARTNER_MODES, 'plan', mode)}`, tr('plan.land', 'Land'))}`;
  if (mode && mode !== 'equity') h += `<label class="field" style="margin-top:8px">${mode === 'profit' ? tr('plan.owner_profit', 'Land owner\'s share of profit') : tr('plan.owner_income', 'Land owner\'s share of income')} <span class="u">(%)</span>${box('partner.share', own.partner.share, { step: 5, name: tr('plan.owner_share', 'Land owner\'s share'), ph: tr('common.not_set_money', 'not set') })}</label>`;
  if (mode) h += `<p style="margin-top:6px">${tr('plan.value_note', 'The land counts at the land price asked, or at the highest price if none is entered. The rule is written under Cash flow in detail.')}</p>`;
  else if (has('land_parts')) {
    const heads = [pc, tr('plan.in_month', 'In month')];
    h += table(Object.assign(heads, { wide: true }), own.land_parts.map((r, i) => `<tr><td>${box(`land_parts.${i}.share`, r.share, { step: 5, name: heads[0] })}</td><td>${box(`land_parts.${i}.month`, r.month, { max: 300, name: heads[1] })}</td>${remove(`drop land_parts ${i}`)}</tr>`));
    h += `${foot('land_parts', own.land_parts)}<p>${tr('plan.fee_note', 'The transfer fee is paid in month 0.')}</p>`;
  } else h += `<div class="cp-foot">${button('start land_parts', tr('plan.set_land', 'Pay the land in instalments'))}</div>`;
  // ---- price by floor and view
  if (selling) {
    const q = p.feasibility.premium || {}, views = Array.isArray(q.views) ? q.views : [], kH = [tr('plan.view', 'Home has'), tr('plan.at_least', 'At least %'), tr('plan.adds', 'Price change %')];
    h += `<h4>${tr('plan.premium', 'Price by floor and view')}</h4><label class="field">${tr('plan.floor', 'Price change for each floor above the ground')} <span class="u">(%)</span>${box('premium.floor_pct', q.floor_pct, { min: -20, max: 20, step: 0.1, name: tr('plan.floor', 'Price change for each floor above the ground'), ph: '0' })}</label>`;
    if (views.length) h += `<table class="cp-rows"><tr><th>${kH[0]}</th><th class="cp-n">${kH[1]}</th><th class="cp-n">${kH[2]}</th><th class="cp-x"></th></tr>${views.map((r, i) => `<tr><td>${pick(`premium.views.${i}.kind`, option(VIEW_KINDS, 'plan', r.kind), kH[0])}</td><td>${box(`premium.views.${i}.min`, r.min, { step: 5, name: kH[1] })}</td><td>${box(`premium.views.${i}.pct`, r.pct, { min: -90, max: 300, step: 0.5, name: kH[2] })}</td>${remove(`drop views ${i}`)}</tr>`).join('')}</table><p>${tr('plan.view_rule', 'The first row a home meets counts. The % is the part of the view from its main window.')}</p>`;
    h += `<div class="cp-foot">${views.length < MAX_VIEW_ROWS ? button('add views', tr('plan.add_view', 'Add a view price')) : ''}${views.length && canView ? button('views', tr('plan.work_views', 'Work out the views')) : ''}</div>`;
  }
  return h;
}

/**
 * Puts the inputs into `host` and keeps them working. deps: { project: () => p, before: (own) => void (called before a change;
 * `own`: an undo step of its own),
 * changed: () => void, workViews?: async () => void }. Returns { draw } to draw them again when other inputs change.
 */
export function mountCashInputs(host, deps) {
  const draw = () => {
    const p = deps.project(), at = host.contains(document.activeElement) ? document.activeElement.dataset.cp || document.activeElement.dataset.cpDo : null;
    host.innerHTML = inputsHtml(p, !!deps.workViews);
    if (at) [...host.querySelectorAll('[data-cp],[data-cp-do]')].find((e) => (e.dataset.cp || e.dataset.cpDo) === at)?.focus();
    p.feasibility.appraisal ||= {};
  };
  /** A copy of the inputs is changed and put back, so an undo step keeps the old ones. */
  const change = (fn, own) => {
    const f = deps.project().feasibility, next = JSON.parse(JSON.stringify({ a: f.appraisal || {}, q: f.premium || {} }));
    deps.before(own);
    fn(next.a, next.q);
    f.appraisal = next.a;
    if (Object.keys(next.q).length) f.premium = next.q; else delete f.premium;
    deps.changed();
  };
  const listOf = (a, q, key) => (key === 'views' ? (q.views ||= []) : (a[key] ||= []));
  const edit = (el, redraw) => {
    const path = el.dataset.cp.split('.'), number = el.type === 'number';
    let v = el.value;
    if (number) {
      const n = parseFloat(v), min = Number(el.min), max = Number(el.max), empty = v.trim() === '' && !el.validity.badInput, bad = !empty && !(Number.isFinite(n) && n >= min && n <= max);
      el.setCustomValidity(bad ? tr('money.range', 'Use a number from {min} to {max}.', { min, max }) : '');
      if (bad) { el.reportValidity(); return; }
      v = empty ? null : n;
    }
    change((a, q) => {
      let o = path[0] === 'premium' ? q : a;
      const keys = path[0] === 'premium' ? path.slice(1) : path;
      for (const k of keys.slice(0, -1)) o = (o[k] ||= {});
      const k = keys.at(-1);
      if (v === null || v === '') delete o[k]; else o[k] = v;
      if (keys[0] === 'plan' && k === 'when') { const w = PLAN_WHEN.find((r) => r[0] === v); if (w[2]) o.at = Math.max(w[3], v === 'built' ? 50 : 1); else delete o.at; }
      if (keys[0] === 'partner' && !a.partner.mode) delete a.partner;
      if (keys[0] === 'timing') { if (!Object.keys(a.timing[keys[1]]).length) delete a.timing[keys[1]]; if (!Object.keys(a.timing).length) delete a.timing; }
    }, redraw);
    const key = path[0], a = deps.project().feasibility.appraisal, sum = host.querySelector(`[data-cp-total="${key}"]`);
    if (sum && a[key]) sum.innerHTML = totalText(a[key]);
    if (redraw) draw();
  };
  host.addEventListener('input', (e) => { if (e.target.matches('input[data-cp]')) edit(e.target, false); });
  host.addEventListener('change', (e) => { if (e.target.matches('select[data-cp]')) edit(e.target, true); });
  host.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cp-do]');
    if (!b) return;
    const [act, key, i] = b.dataset.cpDo.split(' ');
    if (act === 'views') { b.disabled = true; try { await deps.workViews(); } finally { b.disabled = false; } return; }
    change((a, q) => {
      if (act === 'start') a[key] = firstRows(deps.project(), key);
      if (act === 'clear') delete a[key];
      if (act === 'add') listOf(a, q, key).push(key === 'views' ? { kind: 'open', min: 50 } : NEW_ROW[key]());
      if (act === 'drop') { listOf(a, q, key).splice(Number(i), 1); if (!listOf(a, q, key).length) delete (key === 'views' ? q : a)[key]; }
    }, true);
    draw();
    const rows = [...host.querySelectorAll(`[data-cp^="${key === 'views' ? 'premium.views' : key}."]`)];
    if (act === 'add') rows.findLast((el) => /share$|kind$/.test(el.dataset.cp))?.focus(); else if (act === 'start') rows[0]?.focus(); else host.querySelector(`[data-cp-do$=" ${key}"]`)?.focus();
  });
  draw();
  return { draw };
}

/** Whether anything of this part is set, for its heading. */
export const cashInUse = (p) => readDeal(p.feasibility?.appraisal, appraisalMode(p) === 'rent').on || (appraisalMode(p) === 'sell' && !!premiumInputs(p));

/** Warnings about inputs that are not in use, as sentences. */
export function cashWarnings(p, o) {
  const s = unusedNotes(o.r.a.deal, tr);
  if (appraisalMode(p) === 'sell' && viewsMissing(p, o.D)) s.push(tr('plan.views_missing', 'View prices are not counted yet: the views of this design are not worked out, or it changed since. Use "Work out the views".'));
  return s;
}

const PARTY = () => ({ developer: tr('party.developer', 'Developer'), owner: tr('party.owner', 'Land owner'), lender: tr('party.lender', 'Lender') });
/** Who gets what, the rule, and the cash flow month by month. */
export function cashDetail(r, open) {
  const deal = r.a.deal, name = PARTY(), whole = (v) => ltr(N(Math.round(v) || 0)), rent = r.mode === 'rent';
  const cols = [...(deal.held ? [[tr('plan.c_paid', 'Buyers pay'), 'received']] : []), [rent ? tr('money.completion_value', 'Value at completion') : tr('plan.c_income', 'Income'), 'revenue'], [tr('plan.c_land', 'Land and fee'), 'land'], [tr('money.construction', 'Construction'), 'build'], [tr('money.soft', 'Soft costs'), 'soft'],
    ...(rent ? [] : [[tr('money.selling', 'Sales and marketing'), 'selling']]), ...(deal.partner ? [[tr('plan.c_in', 'Land put in'), 'inKind']] : []), ...(deal.partner?.mode === 'income' ? [[tr('plan.c_owner', 'Paid to land owner'), 'ownerIncome']] : []), [tr('money.interest', 'Interest'), 'interest']];
  const sum = (k) => r.months.reduce((t, q) => t + q[k], 0);
  const rules = [...partyRules(r, tr), ...(r.severalRates ? [tr('party.several', 'More than one yearly return fits the project\'s cash flow, because money comes in before large costs. The one nearest 0% is shown.')] : [])];
  return `<details class="ap-detail" id="apCash" ${open ? 'open' : ''}><summary>${tr('plan.detail', 'Cash flow in detail')}</summary>
    <h3 class="t" style="margin-top:4px">${tr('plan.parties', 'Who puts in what and gets what, AED')}</h3><div class="ap-scroll"><table id="apParties"><tr><th></th><th>${tr('plan.p_in', 'Most money in')}</th><th>${tr('money.profit', 'Profit')}</th><th>${tr('money.return', 'Return a year')}</th></tr>${r.parties.list.map((q) => `<tr data-party="${q.key}"><td>${name[q.key]}</td><td>${whole(q.putIn)}</td><td>${whole(q.profit)}</td><td>${tx('irr', irrText(q).replace(' a year', ''))}</td></tr>`).join('')}</table></div>
    <ul class="ap-rule" id="apRule">${rules.map((t) => `<li>${H(t)}</li>`).join('')}</ul>
    <h3 class="t">${tr('plan.months_head', 'Month by month, AED')}</h3><div class="ap-months" tabindex="0" role="region" aria-label="${H(tr('plan.months_head', 'Month by month, AED'))}"><table id="apMonths"><tr><th>${tr('plan.c_month', 'Month')}</th>${cols.map(([t]) => `<th>${t}</th>`).join('')}<th>${tr('plan.c_balance', 'Cash position')}</th></tr>${r.months.map((q) => `<tr><td>${q.m}</td>${cols.map(([, k]) => `<td>${whole(q[k])}</td>`).join('')}<td>${whole(q.balance)}</td></tr>`).join('')}<tr class="sum"><td>${tr('plan.c_total', 'Total')}</td>${cols.map(([, k]) => `<td>${whole(sum(k))}</td>`).join('')}<td></td></tr></table></div></details>`;
}
