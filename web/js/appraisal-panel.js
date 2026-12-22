// "Money" screen: what the land is worth with each design, whether it pays, and the client report (PDF).
import { H, N, $, $$, toast, download, slug, icon, useCredit } from './util.js';
import { feasibility } from './feasibility.js';
import { appraiseOptions, appraisalAssumptions, appraisalMode, listWords, verdictText, startingRates, rentAssumptions, APPRAISAL_FIELDS, PACE_FIELDS, RENT_FIELDS, PRICE_STEPS, COST_STEPS } from './appraisal.js';
import { buildReport, exportReportPDF, irrText, logoInfo, LOGO_MAX_BYTES, COMPANY_MAX } from './client-report.js';
import { isConfidential } from './confidential.js';
import { mountShare } from './share-panel.js';

const M = (v) => (!Number.isFinite(v) ? '–' : Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M` : N(v));
const RATE_FIELDS = [['land_cost', 'Land price asked (blank if unknown)', 'AED', 100000], ['sale_price', 'Sale price', 'AED/m² net', 100], ['build_cost', 'Construction above ground', 'AED/m² gross', 100]];

const CSS = `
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
.ap-two{display:grid;grid-template-columns:minmax(0,.72fr) minmax(0,1fr);gap:20px}.ap-scroll{overflow-x:auto}
@media(max-width:900px){.ap,.ap-two{grid-template-columns:minmax(0,1fr)}.ap-answer{font-size:18px}.ap-out{order:-1}}`;

const field = (attr, k, label, unit, step, v, ph = '') => `<label class="field">${H(label)} <span class="u">(${H(unit)})</span><input type="number" min="0" step="${step}" ${attr}="${k}" value="${v ?? ''}" placeholder="${H(ph)}"></label>`;

function chart(r) {
  const w = 460, h = 170, v = r.months.map((m) => m.balance), hi = Math.max(0, ...v), lo = Math.min(0, ...v), s = hi - lo || 1;
  const x = (i) => 8 + ((w - 16) * i) / Math.max(1, v.length - 1), y = (q) => 10 + ((h - 34) * (hi - q)) / s;
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;background:var(--panel);border:1px solid var(--line);border-radius:6px" role="img" aria-label="Cash position by month. Most cash needed AED ${M(r.peakFunding)} in month ${r.peakMonth}">
    <line x1="8" x2="${w - 8}" y1="${y(0)}" y2="${y(0)}" stroke="#17252b" stroke-width="1"/>
    <path d="M${v.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join('L')}" fill="none" stroke="#0f4c4a" stroke-width="2.5"/>
    ${r.peakFunding > 0 ? `<circle cx="${x(r.peakMonth)}" cy="${y(-r.peakFunding)}" r="4" fill="#a8322a"/><circle cx="18" cy="20" r="4" fill="#a8322a"/><text x="27" y="24" font-size="12" font-weight="600" fill="#a8322a">Most cash needed AED ${M(r.peakFunding)} in month ${r.peakMonth}</text>` : ''}
    <text x="8" y="${h - 7}" font-size="11" fill="#5b6b72">Month 0</text><text x="${w - 8}" y="${h - 7}" text-anchor="end" font-size="11" fill="#5b6b72">Month ${r.durationMonths}</text></svg>`;
}

/**
 * deps: { state: () => S, rows: () => [{alt, D}], pictures: async (rows, coverId) => ({pictures, cover}), changed: () => void, choose: (altId) => void }
 */
export function renderAppraisal(host, deps) {
  if (!document.getElementById('ap-css')) { const st = document.createElement('style'); st.id = 'ap-css'; st.textContent = CSS; document.head.append(st); }
  const S = deps.state(), p = S.project, base = deps.rows();
  if (S.reportHideFinance === undefined) S.reportHideFinance = isConfidential(p);
  const work = () => appraiseOptions(p, base.map(({ alt, D }) => ({ alt, D: { ...D, feasibility: feasibility(p, D) } })));
  let picked = null;                                      // the option the person clicked; otherwise the best one

  const paint = () => {
    const all = work(), o = all.options.find((k) => k.id === picked) || all.best || all.options[0], r = o.r;
    const renting = appraisalMode(p) === 'rent', term = renting ? 'Rent' : 'Price';
    const start = renting ? [...startingRates(p).filter((n) => n !== 'sale price'), ...rentAssumptions(p).starting.map((n) => n.toLowerCase())] : startingRates(p);
    let h = `<p class="ap-answer" id="apAnswer">${H(verdictText(r, o.name))}</p>`;
    if (start.length) h += `<div class="ap-warn" id="apStart">The ${listWords(start)} ${start.length > 1 ? 'are starting values' : 'is a starting value'}, not market data. Enter your own on the left before you rely on this.</div>`;
    if (!all.bestMeetsLimits && all.best) h += '<div class="ap-warn">No design meets all planning, site and parking limits yet. See Checks.</div>';
    const pc = (v) => `${N(v, 1)}%`;
    const cols = renting ? [
      ['Net income a year', (q, ok) => (q.rent.net === null ? 'rent not set' : M(q.rent.net))],
      ['Value at exit', (q, ok) => (ok ? M(q.revenue) : 'not set')],
      ['Total cost', (q, ok) => (ok ? M(q.totalCost) : 'not set')], ['Profit', (q, ok) => (ok ? pc(q.marginPct) : 'not set')],
      ['Yield on cost', (q, ok) => (ok ? pc(q.yieldOnCostPct) : 'not set')],
    ] : [
      ['Sales income', (q, ok) => (ok ? M(q.revenue) : 'not set')], ['Total cost', (q, ok) => (ok ? M(q.totalCost) : 'not set')],
      ['Profit', (q, ok) => (ok ? pc(q.marginPct) : 'not set')], ['Return a year', (q, ok) => (ok && q.irrPct !== null ? irrText(q).replace(' a year', '') : '–')],
    ];
    h += `<div class="ap-scroll"><table id="apOptions"><thead><tr><th>Design</th><th>Homes</th><th>GFA m²</th>${cols.map(([t]) => `<th>${t}</th>`).join('')}<th>Land worth up to</th><th>Limits</th></tr></thead><tbody>${all.options.map((k) => {
      const q = k.r, ok = q.status === 'ready';
      return `<tr data-ap-opt="${H(k.id)}" tabindex="0" class="${k.id === o.id ? 'on' : ''}"><td><b>${H(k.name)}</b>${all.best?.id === k.id ? ' <span class="pill ok">best</span>' : ''}</td><td>${N(k.D.units)}</td><td>${N(k.D.gfa)}</td>${cols.map(([, get]) => `<td>${get(q, ok)}</td>`).join('')}<td><b>${ok ? (q.reachable ? M(q.residualLand) : 'below zero') : 'not set'}</b></td><td>${k.fails.length ? `<span class="pill fail" title="${H(k.fails.map((c) => c.rule).join(', '))}">${k.fails.length} not met</span>` : 'met'}</td></tr>`;
    }).join('')}</tbody></table></div>`;
    if (r.status === 'ready') {
      const c = r.cost, line = (a, b, s = '') => `<tr><td>${s ? `<b>${a}</b>` : a}</td><td>${s ? `<b>${M(b)}</b>` : M(b)}</td></tr>`;
      h += `<div class="ap-two"><div><h3 class="t">Where the money goes, AED</h3><table>${line(renting ? 'Value at completion' : 'Sales income', r.revenue, 1)}${line(r.landKnown ? 'Land, price asked' : 'Land, at the highest price', c.land)}${line('Land transfer fee', c.landFee)}${line('Construction', c.construction)}${line('Soft costs', c.soft)}${line('Contingency', c.contingency)}${renting ? '' : line('Sales and marketing', c.selling)}${line('Interest', c.interest)}${line('Profit', r.profit, 1)}</table>
        ${renting ? `<h3 class="t">Kept and rented</h3><table id="apRent">${line('Gross yearly rent, AED', r.rent.gross)}${line('Net yearly income, AED', r.rent.net)}<tr><td>Yield on cost</td><td>${N(r.yieldOnCostPct, 1)}%</td></tr></table><p class="small muted">Valued at completion as fully let. Rent starts after construction.</p>` : ''}</div>
        <div><h3 class="t">Cash position by month</h3>${chart(r)}
        <h3 class="t">If ${renting ? 'rents' : 'prices'} or costs move</h3><div class="small muted" style="margin-bottom:6px">Highest land price for ${r.a.target_margin_pct}% profit, AED. Profit at the land price above in brackets.</div>
        <div class="ap-scroll"><table class="grid" id="apSens"><tr><th></th>${COST_STEPS.map((q) => `<th style="text-align:center">${q ? `Cost ${q > 0 ? '+' : ''}${q}%` : 'Cost as is'}</th>`).join('')}</tr>${r.sensitivity.map((row, i) => `<tr><td style="text-align:start">${PRICE_STEPS[i] ? `${term} ${PRICE_STEPS[i] > 0 ? '+' : ''}${PRICE_STEPS[i]}%` : `${term} as is`}</td>${row.map((k) => `<td class="${k.marginPct >= r.a.target_margin_pct - 1e-3 ? 'good' : k.marginPct < 0 ? 'bad' : 'mid'} ${!k.price && !k.cost ? 'now' : ''}"><b>${k.residualLand > 0 ? M(k.residualLand) : 'none'}</b> <span class="small muted">(${N(k.marginPct, 0)}%)</span></td>`).join('')}</tr>`).join('')}</table></div>
        <h3 class="t">If construction runs late</h3><div class="ap-scroll"><table id="apDelay"><tr><th>Construction</th><th>Profit</th><th>Return a year</th><th>Land worth up to</th></tr>${r.delays.map((k) => `<tr><td>${k.extra ? `${k.extra} months longer` : 'As planned'}</td><td>${N(k.marginPct, 1)}%</td><td>${irrText(k).replace(' a year', '')}</td><td>${k.reachable ? M(k.residualLand) : 'below zero'}</td></tr>`).join('')}</table></div></div></div>
        <p class="small muted" style="margin-top:14px;max-width:80ch">${H(r.disclaimer)}</p>`;
    }
    $('#apOut', host).innerHTML = h;
    $$('[data-ap-opt]', host).forEach((tr) => {
      tr.onclick = () => { picked = tr.dataset.apOpt; paint(); };
      tr.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picked = tr.dataset.apOpt; paint(); $(`[data-ap-opt="${CSS_ESC(picked)}"]`, host)?.focus(); } };
    });
    host.dataset.apChosen = o.id;
  };

  const f = p.feasibility, own = f.appraisal || {}, a = appraisalAssumptions(p).a, byType = Object.keys(f.sale_rates || {}).length;
  const mode = appraisalMode(p), brand = p.branding || {}, hasLogo = !!logoInfo(brand.logo);
  const inputs = (list) => list.map(([k, l, u, st, , , def]) => field('data-ap-in', k, l, u, st, own[k] ?? '', def === null ? (k === 'rent_aed_m2' ? 'rent not set' : 'not set') : String(def))).join('');
  const only = (m, html) => `<div data-ap-only="${m}" ${mode === m ? '' : 'hidden'}>${html}</div>`;
  const sellOnly = ['selling_pct', 'during_pct'];
  host.innerHTML = `<div class="ap"><form class="ap-in" onsubmit="return false"><label class="field">After construction<select id="apMode"><option value="sell" ${mode === 'sell' ? 'selected' : ''}>Sell</option><option value="rent" ${mode === 'rent' ? 'selected' : ''}>Keep and rent</option></select></label>
    <h3>Prices</h3>${RATE_FIELDS.map(([k, l, u, st]) => {
      const html = k === 'sale_price' && byType ? '<div class="note" style="margin-bottom:9px">Sale prices are set by home type in the brief.</div>' : field('data-ap-rate', k, l, u, st, k === 'land_cost' ? f[k] || '' : f[k]);
      return k === 'sale_price' ? only('sell', html) : html;
    }).join('')}
    ${only('rent', `<h3>Rent</h3>${inputs(RENT_FIELDS)}`)}
    <h3>Target, timing and finance</h3>${APPRAISAL_FIELDS.map((q) => (sellOnly.includes(q[0]) ? only('sell', inputs([q])) : inputs([q]))).join('')}
    ${only('sell', `<h3>Sales pace</h3>${inputs(PACE_FIELDS)}`)}
    <div class="small muted">Grey numbers are starting values. Type over them.</div>
    <h3>Report cover</h3><label class="field">Company name<input type="text" id="apCompany" maxlength="${COMPANY_MAX}" value="${H(brand.company || '')}"></label>
    ${hasLogo ? `<div class="ap-logo"><img id="apLogoShow" alt="Logo on the report cover" src="${H(brand.logo)}"><button class="btn ghost" type="button" id="apLogoRemove">Remove logo</button></div>` : ''}
    <label class="field">Logo <span class="u">(PNG or JPEG, up to 300 KB)</span><input type="file" id="apLogo" accept="image/png,image/jpeg"></label></form>
    <div class="ap-out"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><button class="btn primary" type="button" id="apReport">${icon('export')}Download client report (PDF)</button><label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="apHide" ${S.reportHideFinance ? 'checked' : ''}>Leave money out of the report</label><label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="apSqft" ${p.display?.area_unit === 'sqft' ? 'checked' : ''}>Report areas in sq ft</label><span id="apShare"></span></div><div id="apOut" aria-live="polite"></div></div></div>`;
  paint();

  $('#apMode', host).onchange = (e) => {
    f.appraisal = { ...(f.appraisal || {}) };
    if (e.target.value === 'rent') f.appraisal.mode = 'rent'; else delete f.appraisal.mode;
    $$('[data-ap-only]', host).forEach((el) => { el.hidden = el.dataset.apOnly !== e.target.value; });
    deps.changed(); paint();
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
    if (!ok) { e.target.value = ''; toast(file.size > LOGO_MAX_BYTES ? 'The logo is over 300 KB. Use a smaller file.' : 'The logo must be a PNG or JPEG picture.', 5000); return; }
    setBrand('logo', url); renderAppraisal(host, deps);
  };
  const remove = $('#apLogoRemove', host);
  if (remove) remove.onclick = () => { setBrand('logo', null); renderAppraisal(host, deps); };

  $$('[data-ap-rate]', host).forEach((el) => (el.oninput = () => {
    const k = el.dataset.apRate, v = parseFloat(el.value);
    if (el.value.trim() === '') f[k] = k === 'land_cost' ? 0 : k === 'sale_price' ? null : f[k];
    else if (Number.isFinite(v) && v >= 0) f[k] = v; else return;
    deps.changed(); paint();
  }));
  $$('[data-ap-in]', host).forEach((el) => (el.oninput = () => {
    const [, , , , min, max] = [...APPRAISAL_FIELDS, ...PACE_FIELDS, ...RENT_FIELDS].find((q) => q[0] === el.dataset.apIn), v = parseFloat(el.value);
    f.appraisal = { ...(f.appraisal || {}) };
    const bad = el.value.trim() !== '' && !(Number.isFinite(v) && v >= min && v <= max);
    el.setCustomValidity(bad ? `Use a number from ${min} to ${max}.` : ''); if (bad) { el.reportValidity(); return; }
    if (el.value.trim() === '') delete f.appraisal[el.dataset.apIn]; else f.appraisal[el.dataset.apIn] = v;
    deps.changed(); paint();
  }));
  mountShare($('#apShare', host), { state: deps.state, build: async () => (await makeReport(deps, host.dataset.apChosen, false)).report });
  $('#apSqft', host).onchange = (e) => { p.display = { ...(p.display || {}), area_unit: e.target.checked ? 'sqft' : 'm2' }; deps.changed(); };
  $('#apHide', host).onchange = (e) => { S.reportHideFinance = e.target.checked; };
  $('#apReport', host).onclick = async (e) => {
    const b = e.currentTarget; if (b.disabled) return;
    b.disabled = true;
    try {
      if (!(await useCredit('export feasibility_report'))) return;
      const { bytes, report } = await makeReport(deps, host.dataset.apChosen);
      download(`${slug(p.name)}_feasibility_report.pdf`, new Blob([bytes], { type: 'application/pdf' }));
      toast(`Report ready: ${report.pages.length} pages, ${report.chosenName} recommended.`);
    } catch (err) { console.error(err); toast(`The report could not be made: ${err.message}`, 5000); } finally { b.disabled = false; }
  };
}
const readDataUrl = (file) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsDataURL(file); });
const CSS_ESC = (s) => (window.CSS?.escape ? window.CSS.escape(s) : s);

export async function makeReport(deps, recommendedId = null, pdf = true) {
  const S = deps.state(), p = S.project, rows = deps.rows().map(({ alt, D }) => ({ alt, D: { ...D, feasibility: feasibility(p, D) } }));
  const id = recommendedId || appraiseOptions(p, rows).best?.id || rows[0]?.alt.id;
  const pics = await deps.pictures(rows, id);
  const report = buildReport(p, rows, { ...pics, recommendedId: id, hideFinance: S.reportHideFinance ?? isConfidential(p), preparedBy: p.titleBlock?.drawnBy || '' });
  return { bytes: pdf && await exportReportPDF(report.pages, `${p.name || 'Project'} feasibility study`), report };
}
