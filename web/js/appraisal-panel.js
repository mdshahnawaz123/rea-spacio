// "Money" screen: what the land is worth with each design, whether it pays, and the client report (PDF).
import { H, N, $, $$, toast, download, slug, icon, paid } from './util.js';
import { feasibility, elementRates } from './feasibility.js';
import { failedInWords, soldWrong } from './check-words.js';
import { areaLedger } from './area-ledger.js';
import { UNIT_TYPES } from './model.js';
import { visitorCard } from './visitor-parking.js';
import { sizesOffText, limitedBy, basementText, basementFacts, parkingSum, shopFacts, shopPriceText } from './design-facts.js';
import { homeRates, appraiseOptions, appraisalAssumptions, appraisalMode, listWords, verdictText, startingRates, rentAssumptions, APPRAISAL_FIELDS, PACE_FIELDS, RENT_FIELDS, PRICE_STEPS, COST_STEPS } from './appraisal.js';
import { betterThan, buildReport, exportReportPDF, irrText, logoInfo, LOGO_MAX_BYTES, COMPANY_MAX } from './client-report.js';
import { isConfidential } from './confidential.js';
import { isViewer } from './view-only.js';
import { designName, tr, tx, ltr, isRTL } from './i18n.js';
import { mountShare } from './share-panel.js';
import { CASH_CSS, mountCashInputs, cashInUse, cashWarnings, cashDetail } from './cash-panel.js';
/** Checks that nobody has decided yet: said beside "none failed". */
const openRows = (D) => (D?.checks || []).filter((c) => c.status === 'unverified').length;

const M = (v) => (!Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 ? tr('money.millions', '{n} M', { n: (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : N(v));
const RATE_FIELDS = [['land_cost', 'Land price asked (blank if unknown)', 'AED', 100000], ['sale_price', 'Sale price', 'AED/m² net', 100], ['build_cost', 'Construction above ground', 'AED/m² gross', 100]];

const CSS = `
@media (max-width:760px){#apOptions,#apOptions tbody{display:block}#apOptions thead{display:none}#apOptions tr{display:grid;grid-template-columns:1fr 1fr;gap:2px 14px;padding:10px;border-bottom:1px solid var(--line)}#apOptions td{display:flex;justify-content:space-between;gap:8px;border:0;padding:3px 0!important;font-size:12.5px;white-space:normal}#apOptions td[data-l]::before{content:attr(data-l);color:var(--muted)}#apOptions td:first-child,#apOptions td.ap-land,#apOptions td.ap-gain{grid-column:1/-1}#apOptions td.ap-land{order:-1;font-size:15px}#apOptions td:first-child{order:-2;font-size:14px;justify-content:flex-start}}
.ap{display:grid;grid-template-columns:290px minmax(0,1fr);gap:20px;max-width:1240px;margin:0 auto}
.ap-in{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:14px;align-self:start}
.ap-in h3{font-size:13px;margin:0 0 8px}.ap-in h3+h3,.ap-in .field+h3,.ap-in div+h3{margin-top:16px}
.ap-in select,.ap-in input[type=text],.ap-in input[type=file]{width:100%;box-sizing:border-box;min-width:0}.ap-in select,.ap-in .field input[type=file]{margin-top:3px}
.ap-logo{display:flex;gap:10px;align-items:center;margin:0 0 6px}.ap-logo img{max-width:120px;max-height:44px;border:1px solid var(--line);background:#fff}
.ap-in .field{display:block;margin:0 0 9px;font-size:12px;color:var(--text)}.ap-in .field input{margin-top:3px}
.ap-answer{font-size:21px;line-height:1.35;font-weight:650;color:#0f4c4a;margin:2px 0 12px;max-width:62ch;text-wrap:balance}
.ap-warn{background:var(--warn-weak);border:1px solid #ecd9a8;border-radius:6px;padding:8px 11px;margin:0 0 12px;color:#6b4a06}
.ap table{width:100%;border-collapse:collapse;background:var(--panel);font-variant-numeric:tabular-nums}
.ap th,.ap td{padding:7px 9px;border-bottom:1px solid var(--line2);text-align:end;white-space:nowrap}
.ap th{font-weight:600;color:var(--muted);font-size:12px}.ap th:first-child,.ap td:first-child{text-align:start}
.ap tbody tr[data-ap-opt]{cursor:pointer}.ap tbody tr[data-ap-opt]:hover{background:var(--panel2)}.ap tr.on{background:#e6f0ee}
.ap h3.t{font-size:14px;margin:22px 0 6px}.ap .grid td{text-align:center}.ap .good{background:#dcefe4}.ap .mid{background:#f8efdc}.ap .bad{background:#f6dfdc}.ap .now{outline:2px solid var(--text);outline-offset:-2px}
.ap .grid th,.ap .grid td{padding:7px 5px}#apOptions th,#apOptions td{padding-inline:5px}#apOptions th{white-space:normal;vertical-align:bottom}#apOptions td:first-child{white-space:normal}
.ap-why{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px 22px;margin:10px 0 0}.ap-why h4{font-size:12.5px;margin:0 0 4px}.ap-why ul{margin:0;padding:0;list-style:none;font-size:12.5px;line-height:1.4}
.ap-why li{position:relative;padding-inline-start:14px;margin:0 0 3px;color:var(--muted)}.ap-why li::before{content:"";position:absolute;inset-inline-start:1px;top:.45em;width:7px;height:7px;border-radius:50%;background:#b9812a}.ap-why li.stop{color:#8c2620}.ap-why li.stop::before{background:#a8322a}.ap-why li.none::before{background:#2f7d5b}
.ap-facts{margin:0 0 12px;padding:0;list-style:none;font-size:13px;line-height:1.5;max-width:90ch}.ap-facts li{margin:0 0 4px}.ap-facts .btn,.ap-report .btn,.ap-report select{min-height:40px}.ap-facts .btn{margin-inline-start:8px}.ap-report{display:flex;gap:8px 12px;align-items:end;flex-wrap:wrap;margin-bottom:12px}.ap-report label.small{display:flex;gap:6px;align-items:center;min-height:40px;font-size:13px}.ap-on{display:block;font-size:13px}.ap-on select{display:block;margin-top:3px;max-width:min(300px,86vw);font-size:14px}.ap-short{display:block;color:#a8322a;font-size:12.5px;font-weight:600;white-space:nowrap}#apParking{margin:14px 0 0}#apParking summary{cursor:pointer;min-height:40px;display:flex;align-items:center;font-weight:600;font-size:13px}#apParking td,#apParking th{font-size:13px;white-space:normal}
.ap .pill{white-space:nowrap}#apAreas td{white-space:normal;vertical-align:top}#apAreas td:nth-child(2){white-space:nowrap}#apAreas td:last-child{text-align:start;color:var(--muted);font-size:12.5px;width:54%}#apAreas tr.part td:first-child{padding-inline-start:22px;color:var(--muted)}
.ap-two{display:grid;grid-template-columns:minmax(0,.72fr) minmax(0,1fr);gap:20px}.ap-scroll{overflow-x:auto}
@media(max-width:900px){.ap,.ap-two{grid-template-columns:minmax(0,1fr)}.ap-answer{font-size:18px}.ap,.ap-out,#apOut{display:contents}#apBody{display:flex;flex-direction:column;gap:12px}#apBody .ap-in{order:-2;width:100%;box-sizing:border-box}#apBody #apOut>*,#apBody .ap-out>*{order:0;min-width:0;max-width:100%;margin-block:0}#apBody #apAnswer{order:-4}#apBody .qs-note,#apBody #apStart{order:-3}.ap-in:not(.all) .ap-rest{display:none}}
@media(min-width:901px){#apMoreIn{display:none}}#apMoreIn{width:100%;min-height:44px;margin-top:8px}`;

const field = (attr, k, label, unit, step, v, ph = '') => `<label class="field">${H(tx('field', label))} <span class="u">(${H(tx('unit', unit))})</span><input type="number" min="0" step="${step}" ${attr}="${k}" value="${v ?? ''}" placeholder="${H(ph)}"></label>`;

function chart(r) {
  const w = 460, h = 170, v = r.months.map((m) => m.balance), hi = Math.max(0, ...v), lo = Math.min(0, ...v), s = hi - lo || 1;
  const x = (i) => 8 + ((w - 16) * i) / Math.max(1, v.length - 1), y = (q) => 10 + ((h - 34) * (hi - q)) / s;
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;background:var(--panel);border:1px solid var(--line);border-radius:6px" role="img" aria-label="${H(tr('money.chart_label', 'Cash position by month. Most cash needed AED {amount} in month {month}', { amount: M(r.peakFunding), month: r.peakMonth }))}">
    <line x1="8" x2="${w - 8}" y1="${y(0)}" y2="${y(0)}" stroke="#17252b" stroke-width="1"/>
    <path d="M${v.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join('L')}" fill="none" stroke="#0f4c4a" stroke-width="2.5"/>
    ${r.peakFunding > 0 ? `<circle cx="${x(r.peakMonth)}" cy="${y(-r.peakFunding)}" r="4" fill="#a8322a"/><circle cx="${isRTL() ? w - 18 : 18}" cy="20" r="4" fill="#a8322a"/><text x="${isRTL() ? w - 27 : 27}" y="24"${isRTL() ? ' direction="rtl"' : ''} font-size="12" font-weight="600" fill="#a8322a">${H(tr('money.peak', 'Most cash needed AED {amount} in month {month}', { amount: M(r.peakFunding), month: r.peakMonth }))}</text>` : ''}
    <text x="8" y="${h - 7}"${isRTL() ? ' direction="rtl" text-anchor="end"' : ''} font-size="11" fill="#5b6b72">${tr('money.month', 'Month {n}', { n: 0 })}</text><text x="${w - 8}" y="${h - 7}"${isRTL() ? ' direction="rtl" text-anchor="start"' : ' text-anchor="end"'} font-size="11" fill="#5b6b72">${tr('money.month', 'Month {n}', { n: r.durationMonths })}</text></svg>`;
}

/** GFA, built-up area and sellable area of one option, with what separates them and the clause each follows. */
function areasTable(o, p) {
  const A = o.D.areas || areaLedger(o.D), sq = p.display?.area_unit === 'sqft', show = (v) => (v === null ? tr('money.not_known', 'not known') : `${N(sq ? v / 0.09290304 : v)} ${sq ? tr('qs.sqft', 'sq ft') : 'm²'}`);
  const row = (name, v, note, head = false) => `<tr${head ? '' : ' class="part"'}><td>${head ? `<b>${name}</b>` : name}</td><td>${head ? `<b>${show(v)}</b>` : show(v)}</td><td>${note}</td></tr>`;
  const code = (c) => tr('areas.clause', 'Dubai Building Code 2021, {clause}', { clause: ltr(c) });
  let h = `<h3 class="t">${tr('areas.head', 'Areas of {name}', { name: H(designName(o.name)) })}</h3><div class="ap-scroll"><table id="apAreas">`;
  h += row(tr('areas.gfa', 'Gross floor area (GFA)'), A.gfa, `${tr('areas.gfa_note', 'All floors above ground, without parking and balconies. The plot limit is on this area.')} ${code('A.5.2.1')}.`, true);
  if (A.parking > 0) h += row(tr('areas.parking', '+ parking floors above ground'), A.parking, Math.abs(A.counted - A.gfa) > 1 ? tr('areas.parking_counted', 'The code leaves parking out of GFA. The brief counts it, so the checks use {area}.', { area: show(A.counted) }) : '');
  h += row(tr('areas.basement', '+ basements'), A.basement, A.basementLevels ? tr('areas.levels', 'Levels: {n}', { n: A.basementLevels }) : '');
  h += row(tr('areas.balconies', '+ balconies'), A.balconies, A.recessed ? tr('areas.recessed', 'Balconies cut into the building: {area}. They stand inside the floor area above, so the GFA and the area inside homes still count them; the code leaves balconies out of the GFA.', { area: show(A.recessed) }) : A.balconies ? '' : tr('areas.no_balconies', 'None are part of this design yet. Any in the 3D view are only indicative.'));
  h += row(tr('areas.bua', 'Total built-up area'), A.bua, `${tr('areas.bua_note', 'Everything built, with covered parking, basements and balconies. Open parking is not counted.')} ${code('A.5.2.2')}.`, true);
  h += row(tr('areas.net', 'Net area'), o.D.nia, tr('areas.net_note', '{p}% of the GFA used in the checks: this is the efficiency, here and in the report. Inside homes, shops and offices, without balconies.', { p: N(100 * (o.D.efficiency || 0)) }), true);
  h += row(tr('areas.sellable', 'Sellable area'), A.sellable, tr('areas.sellable_note', 'Net area inside homes and other lettable space, plus private balconies. The code does not define it: this is a concept assumption. Prices apply to the {area} inside.', { area: show(A.inside) }), true);
  return `${h}</table></div><p class="small muted">${tr('areas.shafts', 'Lift shafts, ducts and plant rooms are not drawn separately, so they are still inside the GFA and built-up area.')}</p>`;
}

/** How the bays required come together, one row for each kind, with where each rate comes from. */
function parkingTable(o, p) {
  const s = parkingSum(p, o.D, tr, (l) => tx('unittype', l)); if (!s.rows.length) return '';
  return `<details id="apParking"><summary>${H(tr('money.parking_sum', 'Parking needed by {name}: {n} bays', { name: designName(o.name), n: N(s.required) }))}</summary><div class="ap-scroll"><table><tr><th>${tr('money.park_for', 'For')}</th><th>${tr('money.park_amount', 'Amount')}</th><th>${tr('money.park_rate', 'Rate')}</th><th>${tr('money.park_bays', 'Bays')}</th><th>${tr('money.park_source', 'Where the rate comes from')}</th></tr>${s.rows.map((q) => `<tr><td>${H(q.label)}</td><td>${H(q.amount)}</td><td>${H(q.rate)}</td><td>${N(q.bays, 1)}</td><td>${H(q.source)}</td></tr>`).join('')}<tr><td><b>${tr('money.park_total', 'Total, rounded up')}</b></td><td></td><td></td><td><b>${N(s.required)}</b></td><td></td></tr></table></div></details>`;
}

/**
 * deps: { basementOutline?: (altId) => void, note?: () => html under the answer, state: () => S, rows: () => [{alt, D}], pictures: async (rows, coverId) => ({pictures, cover}), changed: () => void, choose: (altId) => void, undoPoint?: () => void, workViews?: async () => void }
 */
export function renderAppraisal(host, deps) {
  if (!document.getElementById('ap-css')) { const st = document.createElement('style'); st.id = 'ap-css'; st.textContent = CSS + CASH_CSS; document.head.append(st); }
  const S = deps.state(), p = S.project, base = deps.rows();
  if (S.reportHideFinance === undefined) S.reportHideFinance = isConfidential(p);
  const work = () => appraiseOptions(p, base.map(({ alt, D }) => ({ alt, D: { ...D, feasibility: feasibility(p, D) } })));
  // the option the person clicked; otherwise the design that is open, and the best one only when that has no buildings
  let picked = host.dataset.apPicked || (base.find(({ alt, D }) => alt.id === S.altId && D.masses.length) ? S.altId : null), advanced = null;

  const paint = () => {
    const all = work(), o = all.options.find((k) => k.id === picked) || all.best || all.options[0], r = o.r;
    const on = $('#apOn', host); if (on) { on.innerHTML = all.options.map((k) => `<option value="${H(k.id)}" ${k.id === o.id ? 'selected' : ''}>${H(designName(k.name))}</option>`).join(''); on.value = o.id; }
    const renting = appraisalMode(p) === 'rent', term = renting ? 'rent' : 'price';
    const start = renting ? [...startingRates(p).filter((n) => n !== 'sale price'), ...rentAssumptions(p).starting.map((n) => n.toLowerCase())] : startingRates(p);
    let h = `<p class="ap-answer" id="apAnswer">${H(verdictText(r, designName(o.name), tr))}</p>${visitorCard(deps.state())}${deps.note?.(all.options.some((k) => k.alt?.quick) ? all.options.filter((k) => k.alt?.quick && !k.blocking.length).length : null) || ''}${!renting && (p.valueTiers || []).some((t) => Number(t.premiumPct)) ? `<p class="ap-note">${tr('money.tiers_note', 'Premiums of the value tiers are counted in Compare, not here. Use Price by floor and view to count them in both.')}</p>` : ''}`;
    const better = betterThan(all, o), limit = limitedBy(p, o.D, tr), base1 = basementFacts(p, o.D), facts = [];
    if (better) facts.push(`<li id="apBetter">${H(better.blocking.length ? tr('money.better_not_met', '{name} shows a higher land value, AED {land}, but {n} of its checks are not met.', { name: designName(better.name), land: M(better.r.residualLand), n: better.blocking.length }) : tr('money.better', '{name} supports a higher land price: AED {land}, and it meets the limits.', { name: designName(better.name), land: M(better.r.residualLand) }))}</li>`);
    if (limit) facts.push(`<li id="apLimit">${H(limit.text)}${limit.assumed ? ` ${H(tr('money.limit_assumed', 'Nobody has confirmed the assumed value: every figure here depends on it.'))}` : ''}</li>`);
    const off = sizesOffText(p, o.D, tr, (k) => tx('qs', UNIT_TYPES.find((t) => t.key === k)?.label || k), (v) => (p.display?.area_unit === 'sqft' ? `${N(v / 0.09290304)} ${tr('qs.sqft', 'sq ft')}` : `${N(v)} m²`));
    if (off) facts.push(`<li id="apSizes">${H(off)}</li>`);
    if (base1) facts.push(`<li id="apBasement">${H(basementText(p, o.D, tr))}${base1.large ? ` ${H(tr('money.base_whole', 'A whole level is built and priced, also the part that is not needed.'))}` : ''}${deps.basementOutline && (base1.large || base1.own) ? `<button type="button" class="btn" id="apOutline">${tr('money.base_set', 'Set the basement outline')}</button>` : ''}</li>`);
    if (shopFacts(p, o.D)) facts.push(`<li id="apShops">${H(tr('money.shops_area', 'Shops: {gfa} m² GFA, {net} m² net.', { gfa: N(shopFacts(p, o.D).gfa), net: N(shopFacts(p, o.D).net) }))} ${H(renting ? tr('money.shops_rent', 'The one rent is used for homes and shops alike.') : shopPriceText(p, o.D, tr))}</li>`);
    if (facts.length) h += `<ul class="ap-facts">${facts.join('')}</ul>`;
    if (start.length) {
      const names = start.map((q) => tx('rate', q)), and = tr('verdict.and', ' and ');
      const what = names.length < 3 ? names.join(and) : `${names.slice(0, -1).join(tr('common.comma', ', '))}${and}${names.at(-1)}`;
      h += `<div class="ap-warn" id="apStart">${H(start.length > 1 ? tr('money.start_many', 'The {what} are starting values, not market data. Enter your own on the left before you rely on this.', { what }) : tr('money.start_one', 'The {what} is a starting value, not market data. Enter your own on the left before you rely on this.', { what }))}</div>`;
    }
    for (const t of cashWarnings(p, o)) h += `<div class="ap-warn" data-ap-unused>${H(t)}</div>`;
    const words = new Map(all.options.map((k) => [k.id, failedInWords(k.D, tr, (q) => tx('checks.rule', q))]));
    if (!all.options.some((k) => !k.blocking.length)) h += `<div class="ap-warn" id="apNoBest">${tr('money.no_best', 'No design can be recommended yet: each one breaks a planning, parking or fire escape limit, marked red below. The land values hold only if that is put right.')}</div>`;
    else if (o.blocking.length) h += `<div class="ap-warn" id="apNoBest">${tr('money.this_blocked', '{name} breaks a planning, parking or fire escape limit, marked red below. Its land value holds only if that is put right.', { name: H(designName(o.name)) })}</div>`;
    if (soldWrong(o.D)) h += `<div class="ap-warn" id="apBeds">${tr('money.beds_short', '{n} of {m} homes in {name} have fewer bedrooms than they are sold with. The income counts them as sold, so it is too high.', { n: N(o.D.homeRooms?.short), m: N(o.D.homeRooms?.homes), name: H(designName(o.name)) })}</div>`;
    // without a land price the profit share is the target itself, never a result
    const gain = (q) => `<b>${M(q.profit)}</b> <span class="small muted">${q.landKnown ? pc(q.marginPct) : q.reachable ? tr('money.is_target', '{p} is the target', { p: pc(q.marginPct) }) : tr('money.land_free', '{p}, land free', { p: pc(q.marginPct) })}</span>`;
    const pc = (v) => `${N(v, 1)}%`, unset = () => tr('common.not_set_money', 'not set');
    const cols = renting ? [
      [tr('money.net_income', 'Net income a year'), (q, ok) => (q.rent.net === null ? tr('money.rent_not_set', 'rent not set') : M(q.rent.net))],
      [tr('money.exit_value', 'Value at exit'), (q, ok) => (ok ? M(q.revenue) : unset())],
      [tr('money.total_cost', 'Total cost'), (q, ok) => (ok ? M(q.totalCost) : unset())], [tr('money.profit_aed', 'Profit, AED'), (q, ok, wide) => (ok ? gain(q) : unset())],
      [tr('money.yield', 'Yield on cost'), (q, ok) => (ok ? pc(q.yieldOnCostPct) : unset())],
    ] : [
      [tr('money.sales', 'Sales income'), (q, ok) => (ok ? M(q.revenue) : unset())], [tr('money.total_cost', 'Total cost'), (q, ok) => (ok ? M(q.totalCost) : unset())],
      [tr('money.profit_aed', 'Profit, AED'), (q, ok, wide) => (ok ? gain(q) : unset())], [tr('money.return', 'Return a year'), (q, ok) => (ok && q.irrPct !== null ? tx('irr', irrText(q).replace(' a year', '')) : '–')],
    ];
    h += `<div class="ap-scroll"><table id="apOptions"><thead><tr><th>${tr('money.design', 'Design')}</th><th>${tr('money.homes', 'Homes')}</th><th>${tr('money.gfa', 'GFA m²')}</th>${cols.map(([t]) => `<th>${t}</th>`).join('')}<th>${tr('money.land_worth', 'Land worth up to')}</th><th>${tr('money.checks', 'Checks')}</th></tr></thead><tbody>${all.options.map((k) => {
      const q = k.r, ok = q.status === 'ready', bad = words.get(k.id).length;
      return `<tr data-ap-opt="${H(k.id)}" tabindex="0" class="${k.id === o.id ? 'on' : ''}"><td><b>${H(designName(k.name))}</b>${all.bestSound && all.best?.id === k.id ? ` <span class="pill ok">${tr('money.best_met', 'best within the limits')}</span>` : ''}</td><td data-l="${H(tr('money.homes', 'Homes'))}">${N(k.D.units)}</td><td data-l="${H(tr('money.gfa', 'GFA m²'))}">${N(k.D.gfa)}</td>${cols.map(([t, get]) => `<td${get.length > 2 ? ' class="ap-gain"' : ''} data-l="${H(t)}">${get(q, ok)}</td>`).join('')}<td class="ap-land" data-l="${H(tr('money.land_worth', 'Land worth up to'))}"><b>${ok ? (q.reachable ? M(q.residualLand) : tr('money.below_zero', 'below zero')) : unset()}</b>${ok && k.blocking.length ? ` <span class="ap-short">${tr('money.not_met_n', 'checks not met: {n}', { n: k.blocking.length })}</span>` : ''}</td><td data-l="${H(tr('money.checks', 'Checks'))}">${bad ? `<span class="pill ${k.blocking.length ? 'bad' : 'stale'}">${tr('money.n_not_met', '{n} not met', { n: bad })}</span>` : `<span class="pill ok">${(openRows(k.D) ? tr('money.none_failed_open', 'none failed, {n} not verified', { n: openRows(k.D) }) : tr('money.none_failed', 'none failed'))}</span>`}</td></tr>`;
    }).join('')}</tbody></table></div>`;
    if (r.status === 'ready' && !r.landKnown) h += `<p class="small muted" id="apReturn" style="font-size:13px;max-width:90ch">${H(tr('money.return_why', 'No land price is entered, so each design is worked out with the land bought at its own highest price. A design with a lower land value then needs less money at the start, so its return a year can be higher. Enter one land price to compare the returns.'))}</p>`;
    if ([...words.values()].some((q) => q.length)) h += `<h3 class="t">${tr('money.not_met_head', 'What is not met')}</h3><div class="small muted">${tr('money.not_met_note', 'Red must be put right before the design can be approved. Amber is design work still to do.')}</div><div class="ap-why" id="apWhy">${all.options.map((k) => `<section data-ap-why="${H(k.id)}"><h4>${H(designName(k.name))}</h4><ul>${words.get(k.id).map((c) => `<li class="${c.blocking ? 'stop' : ''}">${H(c.text)}</li>`).join('') || `<li class="none">${tr('money.none_failed', 'none failed')}</li>`}</ul></section>`).join('')}</div>`;
    h += areasTable(o, p) + parkingTable(o, p);
    if (r.status === 'ready') {
      const c = r.cost, line = (a, b, s = '') => `<tr><td>${s ? `<b>${a}</b>` : a}</td><td>${s ? `<b>${M(b)}</b>` : M(b)}</td></tr>`;
      h += `<div class="ap-two"><div><h3 class="t">${tr('money.where', 'Where the money goes, AED')}</h3><table>${line(renting ? tr('money.completion_value', 'Value at completion') : tr('money.sales', 'Sales income'), r.revenue, 1)}${line(r.landKnown ? tr('money.land_asked', 'Land, price asked') : tr('money.land_highest', 'Land, at the highest price'), c.land)}${line(tr('money.land_fee', 'Land transfer fee'), c.landFee)}${line(tr('money.construction', 'Construction'), c.construction)}${line(tr('money.soft', 'Soft costs'), c.soft)}${line(tr('money.contingency', 'Contingency'), c.contingency)}${renting ? '' : line(tr('money.selling', 'Sales and marketing'), c.selling)}${line(tr('money.interest', 'Interest'), c.interest)}${line(tr('money.profit', 'Profit'), r.profit, 1)}</table>
        ${renting ? `<h3 class="t">${tr('money.kept', 'Kept and rented')}</h3><table id="apRent">${line(tr('money.gross_rent', 'Gross yearly rent, AED'), r.rent.gross)}${line(tr('money.net_rent', 'Net yearly income, AED'), r.rent.net)}<tr><td>${tr('money.yield', 'Yield on cost')}</td><td>${N(r.yieldOnCostPct, 1)}%</td></tr></table><p class="small muted">${tr('money.valued', 'Valued at completion as fully let. Rent starts after construction.')}</p>` : ''}</div>
        <div><h3 class="t">${tr('money.cash', 'Cash position by month')}</h3>${chart(r)}
        <h3 class="t">${renting ? tr('money.move_rent', 'If rents or costs move') : tr('money.move', 'If prices or costs move')}</h3><div class="small muted" style="margin-bottom:6px">${tr('money.sens_note', 'Highest land price for {target}% profit, AED. Profit at the land price above in brackets.', { target: r.a.target_margin_pct })}</div>
        <div class="ap-scroll"><table class="grid" id="apSens"><tr><th></th>${COST_STEPS.map((q) => `<th style="text-align:center">${q ? tr('money.cost_move', 'Cost {p}', { p: ltr(`${q > 0 ? '+' : ''}${q}%`) }) : tr('money.cost_same', 'Cost as is')}</th>`).join('')}</tr>${r.sensitivity.map((row, i) => `<tr><td style="text-align:start">${PRICE_STEPS[i] ? (term === 'rent' ? tr('money.rent_move', 'Rent {p}', { p: ltr(`${PRICE_STEPS[i] > 0 ? '+' : ''}${PRICE_STEPS[i]}%`) }) : tr('money.price_move', 'Price {p}', { p: ltr(`${PRICE_STEPS[i] > 0 ? '+' : ''}${PRICE_STEPS[i]}%`) })) : term === 'rent' ? tr('money.rent_same', 'Rent as is') : tr('money.price_same', 'Price as is')}</td>${row.map((k) => `<td class="${k.marginPct >= r.a.target_margin_pct - 1e-3 ? 'good' : k.marginPct < 0 ? 'bad' : 'mid'} ${!k.price && !k.cost ? 'now' : ''}"><b>${k.residualLand > 0 ? M(k.residualLand) : tr('money.none', 'none')}</b> <span class="small muted">(${ltr(`${N(k.marginPct, 0)}%`)})</span></td>`).join('')}</tr>`).join('')}</table></div>
        <h3 class="t">${tr('money.late', 'If construction runs late')}</h3><div class="ap-scroll"><table id="apDelay"><tr><th>${tr('money.construction', 'Construction')}</th><th>${tr('money.profit', 'Profit')}</th><th>${tr('money.return', 'Return a year')}</th><th>${tr('money.land_worth', 'Land worth up to')}</th></tr>${r.delays.map((k) => `<tr><td>${k.extra ? tr('money.months_longer', '{n} months longer', { n: k.extra }) : tr('money.as_planned', 'As planned')}</td><td>${N(k.marginPct, 1)}%</td><td>${tx('irr', irrText(k).replace(' a year', ''))}</td><td>${k.reachable ? M(k.residualLand) : tr('money.below_zero', 'below zero')}</td></tr>`).join('')}</table></div></div></div>
        ${cashDetail(r, $('#apCash', host) ? $('#apCash', host).open : !!r.a.deal.partner)}
        <p class="small muted" style="margin-top:14px;max-width:80ch">${H(tr('money.disclaimer', r.disclaimer))}</p>`;
    }
    $('#apOut', host).innerHTML = h;
    const outline = $('#apOutline', host); if (outline) outline.onclick = () => deps.basementOutline(o.id);
    $$('[data-ap-opt]', host).forEach((tr) => {
      tr.onclick = () => { picked = host.dataset.apPicked = tr.dataset.apOpt; paint(); };
      tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picked = tr.dataset.apOpt; paint(); $(`[data-ap-opt="${CSS_ESC(picked)}"]`, host)?.focus(); } };
    });
    host.dataset.apChosen = o.id;
    // the simple inputs that a plan or launches take the place of
    const plan = $('[data-ap-in="during_pct"]', host)?.closest('.field'), pace = $('#apPace', host), deal = o.r.a.deal;
    if (plan) plan.hidden = !!deal.plan; if (pace) pace.hidden = !!deal.launches;
    const used = $('#apAdvUsed', host); if (used) used.textContent = cashInUse(p) ? tr('plan.in_use', 'in use') : '';
  };

  const f = p.feasibility, own = f.appraisal || {}, a = appraisalAssumptions(p).a, byType = homeRates(p), shops = base.some(({ D }) => D.gfaByUse?.retail > 0), shopRate = f.sale_rates?.retail, shopPer = (typeof shopRate === 'object' && shopRate?.basis) || 'per_m2';
  const mode = appraisalMode(p), brand = p.branding || {}, hasLogo = !!logoInfo(brand.logo);
  const inputs = (list) => list.map(([k, l, u, st, , , def]) => field('data-ap-in', k, l, u, st, own[k] ?? '', def === null ? (k === 'rent_aed_m2' ? tr('money.rent_not_set', 'rent not set') : tr('common.not_set_money', 'not set')) : String(def))).join('');
  const only = (m, html) => `<div data-ap-only="${m}" ${mode === m ? '' : 'hidden'}>${html}</div>`;
  const sellOnly = ['selling_pct', 'during_pct'];
  host.innerHTML = `<div class="ap"><form class="ap-in" onsubmit="return false"><label class="field">${tr('money.after', 'After construction')}<select id="apMode"><option value="sell" ${mode === 'sell' ? 'selected' : ''}>${tr('money.sell', 'Sell')}</option><option value="rent" ${mode === 'rent' ? 'selected' : ''}>${tr('money.keep_rent', 'Keep and rent')}</option></select></label>
    <h3>${tr('money.prices', 'Prices')}</h3>${RATE_FIELDS.map(([k, l, u, st]) => {
      const el = elementRates(p);
      if (k === 'build_cost' && el.used) return `<div class="note" id="apElements" style="margin-bottom:9px">${tr('money.elements', 'Construction is priced with the element rates in the brief, here and in every report.')}</div>`;
      if (k === 'build_cost' && el.set) return field('data-ap-rate', k, l, u, st, f[k]) + `<div class="note" style="margin-bottom:9px">${tr('money.elements_part', '{n} of {of} element rates are entered in the brief. This single rate is used until all are.', { n: el.set, of: el.of })}</div>`;
      const html = k === 'sale_price' && byType ? `<div class="note" style="margin-bottom:9px">${tr('money.by_type', 'Sale prices are set by home type in the brief.')}</div>` : field('data-ap-rate', k, l, u, st, k === 'land_cost' ? f[k] || '' : f[k]);
      if (k === 'sale_price' && shops) return only('sell', html + (shopPer === 'per_unit' ? `<div class="note" style="margin-bottom:9px">${tr('money.shop_unit', 'The shops are priced per unit in the brief.')}</div>` : field('data-ap-shop', 'retail', 'Sale price of shops', 'AED/m² net', 100, (typeof shopRate === 'object' ? shopRate?.rate : shopRate) ?? '', tr('money.shop_same', 'same as the homes'))));
      return k === 'sale_price' ? only('sell', html) : html;
    }).join('')}
    ${only('rent', `<h3>${tr('money.rent_head', 'Rent')}</h3>${inputs(RENT_FIELDS)}`)}
    <button type="button" class="btn" id="apMoreIn" aria-expanded="false">${tr('money.more_in', 'Target, timing and more settings')}</button><div class="ap-rest">
    <h3>${tr('money.target_head', 'Target, timing and finance')}</h3>${APPRAISAL_FIELDS.map((q) => (sellOnly.includes(q[0]) ? only('sell', inputs([q])) : inputs([q]))).join('')}
    ${only('sell', `<div id="apPace"><h3>${tr('money.pace', 'Sales pace')}</h3>${inputs(PACE_FIELDS)}</div>`)}
    <div class="small muted">${tr('money.grey', 'Grey numbers are starting values. Type over them.')}</div>
    <details class="ap-adv" id="apAdv" ${S.moneyAdvanced ? 'open' : ''}><summary>${tr('plan.title', 'Payment plan and timing')} <span class="u" id="apAdvUsed"></span></summary><div id="apAdvBody"></div></details>
    <h3>${tr('money.cover', 'Report cover')}</h3><label class="field">${tr('money.company', 'Company name')}<input type="text" id="apCompany" maxlength="${COMPANY_MAX}" value="${H(brand.company || '')}"></label>
    ${hasLogo ? `<div class="ap-logo"><img id="apLogoShow" alt="${tr('money.logo_alt', 'Logo on the report cover')}" src="${H(brand.logo)}"><button class="btn ghost" type="button" id="apLogoRemove">${tr('money.logo_remove', 'Remove logo')}</button></div>` : ''}
    <label class="field">${tr('money.logo', 'Logo')} <span class="u">(${tr('money.logo_types', 'PNG or JPEG, up to 300 KB')})</span><input type="file" id="apLogo" accept="image/png,image/jpeg"></label></div></form>
    <div class="ap-out"><div class="ap-report"><label class="ap-on">${tr('money.report_on', 'Report on')}<select id="apOn"></select></label><button class="btn primary" type="button" id="apReport">${icon('export')}${tr('money.download', 'Download client report (PDF)')}</button><label class="small"><input type="checkbox" id="apHide" ${S.reportHideFinance ? 'checked' : ''}>${tr('money.hide', 'Leave money out of the report')}</label><label class="small"><input type="checkbox" id="apSqft" ${p.display?.area_unit === 'sqft' ? 'checked' : ''}>${tr('money.sqft', 'Report areas in sq ft')}</label><span id="apShare"></span></div><div id="apOut" aria-live="polite"></div></div></div>`;
  $('#apMoreIn', host).onclick = (e) => { const on = $('.ap-in', host).classList.toggle('all'); e.currentTarget.setAttribute('aria-expanded', String(on)); };
  $('#apOn', host).onchange = (e) => { picked = host.dataset.apPicked = e.target.value; paint(); };
  paint();
  // one undo step for each visit to a box, and one for each button or list
  let fresh = true;
  $('.ap', host).addEventListener('focusin', () => { fresh = true; });
  const before = (own) => { if (fresh || own) deps.undoPoint?.(); fresh = false; };
  $('#apAdv', host).ontoggle = (e) => { S.moneyAdvanced = e.target.open; };
  advanced = mountCashInputs($('#apAdvBody', host), {
    project: () => p, before, changed: () => { deps.changed(); paint(); },
    workViews: deps.workViews && (async () => {
      try { before(true); await deps.workViews(base); deps.changed(); paint(); toast(tr('plan.views_done', 'The views of every design are worked out.'), 3000); }
      catch (err) { console.error(err); toast(tr('plan.views_failed', 'The views could not be worked out: {error}', { error: err.message }), 5000); }
    }),
  });

  $('#apMode', host).onchange = (e) => {
    before();
    f.appraisal = { ...(f.appraisal || {}) };
    if (e.target.value === 'rent') f.appraisal.mode = 'rent'; else delete f.appraisal.mode;
    $$('[data-ap-only]', host).forEach((el) => { el.hidden = el.dataset.apOnly !== e.target.value; });
    deps.changed(); paint(); advanced.draw();
  };
  const setBrand = (k, v) => {
    const next = { ...(p.branding || {}) };
    if (v) next[k] = v; else delete next[k];
    if (Object.keys(next).length) p.branding = next; else delete p.branding;
    deps.changed();
  };
  $('#apCompany', host).oninput = (e) => setBrand('company', e.target.value.slice(0, COMPANY_MAX));
  $('#apLogo', host).onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = file.size <= LOGO_MAX_BYTES ? await readDataUrl(file) : '';
    // the header must be right and the browser must be able to draw it, or the PDF would fail later
    const ok = !!logoInfo(url) && await new Promise((res) => { const img = new Image(); img.onload = () => res(true); img.onerror = () => res(false); img.src = url; });
    if (!ok) { e.target.value = ''; toast(file.size > LOGO_MAX_BYTES ? tr('money.logo_big', 'The logo is over 300 KB. Use a smaller file.') : tr('money.logo_bad', 'The logo must be a PNG or JPEG picture.'), 5000); return; }
    setBrand('logo', url); renderAppraisal(host, deps);
  };
  const remove = $('#apLogoRemove', host);
  if (remove) remove.onclick = () => { setBrand('logo', null); renderAppraisal(host, deps); };

  $$('[data-ap-rate]', host).forEach((el) => (el.oninput = () => {
    const k = el.dataset.apRate, v = parseFloat(el.value);
    if (el.value.trim() !== '' && !(Number.isFinite(v) && v >= 0)) return;
    before();
    f[k] = el.value.trim() === '' ? (k === 'land_cost' ? 0 : null) : v;
    f.entered = { ...f.entered, [k]: el.value.trim() !== '' };
    deps.changed(); paint();
  }));
  const shopEl = $('[data-ap-shop]', host);
  if (shopEl) shopEl.oninput = () => {
    const v = parseFloat(shopEl.value), blank = shopEl.value.trim() === '';
    if (!blank && !(Number.isFinite(v) && v >= 0)) return;
    before();
    const next = { ...(f.sale_rates || {}) };
    if (blank || !(v > 0)) delete next.retail; else next.retail = { rate: v, basis: 'per_m2' };
    f.sale_rates = next; deps.changed(); paint();
  };
  $$('[data-ap-in]', host).forEach((el) => (el.oninput = () => {
    const [, , , , min, max] = [...APPRAISAL_FIELDS, ...PACE_FIELDS, ...RENT_FIELDS].find((q) => q[0] === el.dataset.apIn), v = parseFloat(el.value);
    const bad = el.value.trim() !== '' && !(Number.isFinite(v) && v >= min && v <= max);
    el.setCustomValidity(bad ? tr('money.range', 'Use a number from {min} to {max}.', { min, max }) : ''); if (bad) { el.reportValidity(); return; }
    before();
    f.appraisal = { ...(f.appraisal || {}) };
    if (el.value.trim() === '') delete f.appraisal[el.dataset.apIn]; else f.appraisal[el.dataset.apIn] = v;
    deps.changed(); paint(); advanced.draw();
  }));
  mountShare($('#apShare', host), { state: deps.state, build: async () => (await makeReport(deps, host.dataset.apChosen, false)).report });
  if (isViewer(S)) {      // the figures belong to the project: a viewer reads them, and the report and its choices stay in use
    $$('.ap-in :is(input, select, button, textarea)', host).forEach((el) => { if (!['apSqft', 'apHide'].includes(el.id)) el.disabled = true; });
    $('.ap-in', host).insertAdjacentHTML('afterbegin', `<p class="ap-note">${H(tr('view.money', 'View only: these figures belong to the project. In your own copy you can change them.'))}</p>`);
  }
  $('#apSqft', host).onchange = (e) => { p.display = { ...(p.display || {}), area_unit: e.target.checked ? 'sqft' : 'm2' }; deps.changed(); paint(); };
  $('#apHide', host).onchange = (e) => { S.reportHideFinance = e.target.checked; };
  $('#apReport', host).onclick = () => paid('export feasibility_report', async () => {
    const { bytes, report } = await makeReport(deps, host.dataset.apChosen);
    return () => {
      download(`${slug(p.name)}_feasibility_report.pdf`, new Blob([bytes], { type: 'application/pdf' }));
      toast(tr('money.ready_on', 'Report ready: {pages} pages, about {name}.', { pages: report.pages.length, name: report.chosenName }));
    };
  }, (err) => tr('money.failed', 'The report could not be made: {error}', { error: err.message }));
}
const readDataUrl = (file) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsDataURL(file); });
const CSS_ESC = (s) => (window.CSS?.escape ? window.CSS.escape(s) : s);

export async function makeReport(deps, recommendedId = null, pdf = true) {
  const S = deps.state(), p = S.project, rows = deps.rows().map(({ alt, D }) => ({ alt, D: { ...D, feasibility: feasibility(p, D) } }));
  const id = recommendedId || (rows.find((r) => r.alt.id === S.altId && r.D.masses.length) ? S.altId : null) || appraiseOptions(p, rows).best?.id || rows[0]?.alt.id;
  const pics = await deps.pictures(rows, id);
  const report = buildReport(p, rows, { ...pics, recommendedId: id, hideFinance: S.reportHideFinance ?? isConfidential(p), preparedBy: p.titleBlock?.drawnBy || '' });
  return { bytes: pdf && await exportReportPDF(report.pages, `${p.name || 'Project'} feasibility study`), report };
}
