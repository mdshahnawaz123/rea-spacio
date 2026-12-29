// T-026: Side-by-side investment comparison of design options.
// Pure calculation + SVG bar chart + HTML table + Excel export data builder.
// Every figure is an estimate from the user's own assumptions; no sale rates are invented.
import { UNIT_TYPES } from './model.js';
import { INVESTMENT_DISCLAIMER, feasibility } from './feasibility.js';
import { appraisalMode, rentAssumptions, rentalIncome } from './appraisal.js';
import { isConfidential } from './confidential.js';
import { blockingFails, failedInWords } from './check-words.js';
import { tr, tx, dirAuto } from './i18n.js';

export const RANK_MEASURES = [
  { key: 'surplus', label: 'Surplus (AED)', dir: 'max' },
  { key: 'margin', label: 'Margin (%)', dir: 'max' },
  { key: 'revenue', label: 'Revenue (AED)', dir: 'max' },
  { key: 'cost', label: 'Lowest development cost (AED)', dir: 'min' },
  { key: 'breakEven', label: 'Lowest break-even (AED/m²)', dir: 'min' },
  { key: 'nia', label: 'NIA (m²)', dir: 'max' },
  { key: 'gfa', label: 'GFA (closest to target)', dir: 'target' },
];

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmtNum = (v, d = 0) => {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};

const fmtAed = (v) => (v == null || !Number.isFinite(v) ? 'rate not set' : `${fmtNum(Math.round(v), 0)}`);
const fmtPct = (v) => (v == null || !Number.isFinite(v) ? 'rate not set' : `${fmtNum(v, 1)}%`);

/** The same figures for a building kept and rented, as the Money screen has them: its value when let takes the place of sales. */
function rentedFigures(project, D, f) {
  const { v } = rentAssumptions(project), area = Number(D?.areas?.inside ?? D?.nia) || 0;
  const value = v.rent_aed_m2 !== null && area > 0 ? rentalIncome(area, v).value : null, cost = Number.isFinite(f.totalCost) ? f.totalCost : null;
  const profit = value === null || cost === null ? null : value - cost;
  return { ...f, revenue: value, revenueStatus: value === null ? 'rate not set' : 'set', revenueMethod: value === null ? 'rent or exit yield not set' : 'value when let, from your rent and exit yield',
    missingRates: [], revenueBreakdown: [], tierPremiumUplift: 0, profit, margin: value && profit !== null ? (100 * profit) / value : null, breakEven: null };
}

/**
 * Build structured investment comparison across all design options of a project.
 * @param {object} project
 * @param {Array<{ alt: object, D: object }>} computedOptions
 * @param {{ rankBy?: string }} [opts]
 */
export function compareInvestmentOptions(project, computedOptions, { rankBy = 'surplus' } = {}) {
  const measure = RANK_MEASURES.find((m) => m.key === rankBy) || RANK_MEASURES[0];
  const confidential = isConfidential(project), renting = appraisalMode(project) === 'rent';
  const targetGfa = Number(project?.brief?.target_gfa) || 0;

  const options = (computedOptions || []).map(({ alt, D, scorecard }) => {
    const sc = scorecard || D?.viewsValue || null;
    let f = sc?.unitPremiumMap
      ? feasibility(project, D, { unitPremiums: sc.unitPremiumMap })
      : (D?.feasibility || {});
    if (renting) f = rentedFigures(project, D, f);
    const revSet = f.revenue != null && Number.isFinite(f.revenue) && f.revenueStatus !== 'rate not set';
    const costSet = f.totalCost != null && Number.isFinite(f.totalCost);
    const surplusSet = revSet && costSet && f.profit != null && Number.isFinite(f.profit);

    const mix = {};
    for (const t of UNIT_TYPES) {
      mix[t.key] = Number(D?.mix?.[t.key]) || 0;
    }

    return {
      id: alt.id,
      name: alt.name || 'Design',
      thumb: alt.thumb || null,
      gfa: Number(D?.gfa) || 0,
      gia: Number(D?.gia) || 0,
      nia: Number(D?.nia) || 0,
      efficiencyPct: D?.gfa ? (100 * (Number(D?.nia) || 0)) / D.gfa : 0,
      far: Number(D?.far) || 0,
      coverage: Number(D?.coverage) || 0,
      height: Number(D?.height) || 0,
      storeys: Number(D?.storeys) || 0,
      units: Number(D?.units) || 0,
      keys: Number(D?.keys) || 0,
      mix,
      tierCounts: Array.isArray(sc?.tierCounts) ? sc.tierCounts : [],
      tierPremiumUplift: Number.isFinite(f.tierPremiumUplift) ? f.tierPremiumUplift : 0,
      tierPremiumStatus: sc ? (f.tierPremiumStatus || sc.premiumStatus || 'premium not set') : null,
      parkingRequired: Number(D?.parking?.required) || 0,
      parkingProvided: Number(D?.parking?.provided) || 0,
      basements: Number.isFinite(D?.parking?.basements) ? D.parking.basements : null,
      revenue: revSet ? f.revenue : null,
      revenueStatus: revSet ? 'set' : 'rate not set',
      revenueMethod: f.revenueMethod || (revSet ? 'single fallback rate' : 'rate not set'),
      missingRates: Array.isArray(f.missingRates) ? [...f.missingRates] : [],
      revenueBreakdown: Array.isArray(f.revenueBreakdown) ? f.revenueBreakdown : [],
      cost: costSet ? f.totalCost : null,
      construction: costSet ? f.construction : null,
      costMethod: f.costMethod || 'single construction rate',
      surplus: surplusSet ? f.profit : null,
      margin: surplusSet && Number.isFinite(f.margin) ? f.margin : null,
      breakEven: costSet && Number.isFinite(f.breakEven) ? f.breakEven : null,
      limitsNotMet: blockingFails(D).map((c) => c.rule), // planning, site, parking and escape
      notMet: failedInWords(D),
      notMetShown: failedInWords(D, tr, (q) => tx('checks.rule', q)),
      isBest: false,
      rank: null,
    };
  });

  // Rank options on the chosen measure (missing/null values always rank below valid finite values)
  const metricVal = (o) => {
    if (measure.key === 'gfa') return Number.isFinite(o.gfa) ? o.gfa : null;
    if (measure.key === 'nia') return Number.isFinite(o.nia) ? o.nia : null;
    if (measure.key === 'cost') return o.cost;
    if (measure.key === 'revenue') return o.revenue;
    if (measure.key === 'surplus') return o.surplus;
    if (measure.key === 'margin') return o.margin;
    if (measure.key === 'breakEven') return o.breakEven;
    return o.surplus;
  };

  const scoreForSort = (o) => {
    const v = metricVal(o);
    if (v == null || !Number.isFinite(v)) return null;
    if (measure.dir === 'max') return -v;
    if (measure.dir === 'min') return v;
    if (measure.dir === 'target') return targetGfa > 0 ? Math.abs(v - targetGfa) : -v;
    return -v;
  };

  const ranked = options
    .map((o, idx) => ({ o, idx, s: scoreForSort(o) }))
    .filter((x) => x.s !== null)
    .sort((a, b) => (a.s !== b.s ? a.s - b.s : a.idx - b.idx));

  ranked.forEach((x, rIdx) => {
    x.o.rank = rIdx + 1;
  });

  let bestId = null;
  if (ranked.length > 0) {
    bestId = ranked[0].o.id;
    ranked[0].o.isBest = true;
  }

  return {
    projectName: project?.name || 'Project',
    confidential,
    disclaimer: INVESTMENT_DISCLAIMER,
    measure: measure.key,
    measureLabel: measure.label,
    bestId,
    bestName: ranked.length ? ranked[0].o.name : null,
    options,
  };
}

/**
 * Build AoA sheet payloads for Excel export (Investment comparison + Revenue breakdown).
 */
export function investmentComparisonSheets(report, { hideFinance = false } = {}) {
  const mask = (val) => (hideFinance ? 'Confidential (hidden)' : val);
  const summary = [
    ['ArchiTwin Concept — Investment Comparison of Design Options'],
    ['Project', report.projectName],
    ['Note', report.disclaimer],
    ['Highlighted measure', report.measureLabel, 'Best option', report.bestName || 'n/a'],
  ];
  if (report.confidential) {
    summary.push(['Confidential', 'CONFIDENTIAL PROJECT — financial figures follow confidential handling and are never sent to cloud AI.']);
  }
  summary.push([]);
  summary.push([
    'Design option',
    'Best on selected measure',
    'GFA (m²)',
    'NIA (m²)',
    'Studio',
    '1 Bed',
    '2 Bed',
    '3 Bed',
    '4 Bed',
    'Total homes',
    'Parking required',
    'Parking provided',
    'Basements',
    'Revenue (AED) [estimate from your assumptions]',
    'Revenue method',
    'Development cost (AED) [estimate from your assumptions]',
    'Cost method',
    'Surplus (AED) [estimate from your assumptions]',
    'Margin (%) [estimate from your assumptions]',
    'Break-even (AED/m² NIA) [estimate from your assumptions]',
    'Checks not met',
  ]);

  for (const o of report.options) {
    summary.push([
      o.name,
      o.isBest ? `Best (${report.measureLabel})${o.limitsNotMet?.length ? ', but not allowed yet' : ''}` : (o.rank ? `#${o.rank}` : 'n/a'),
      Math.round(o.gfa * 10) / 10,
      Math.round(o.nia * 10) / 10,
      o.mix.studio || 0,
      o.mix.b1 || 0,
      o.mix.b2 || 0,
      o.mix.b3 || 0,
      o.mix.b4 || 0,
      o.units,
      o.parkingRequired,
      o.parkingProvided,
      o.basements ?? 'n/a',
      mask(o.revenue != null ? Math.round(o.revenue) : 'rate not set'),
      mask(o.revenueMethod),
      mask(o.cost != null ? Math.round(o.cost) : 'n/a'),
      mask(o.costMethod),
      mask(o.surplus != null ? Math.round(o.surplus) : (o.revenue == null ? 'rate not set' : 'n/a')),
      mask(o.margin != null ? Math.round(o.margin * 10) / 10 : (o.revenue == null ? 'rate not set' : 'n/a')),
      mask(o.breakEven != null ? Math.round(o.breakEven) : 'n/a'),
      o.notMet?.length ? o.notMet.map((q) => q.text).join('; ') : 'none',
    ]);
  }

  const breakdown = [
    ['ArchiTwin Concept — Revenue Breakdown by Unit Type / Use'],
    ['Note', report.disclaimer],
    [],
    ['Design option', 'Category', 'Count / keys', 'NIA (m²)', 'Rate (AED)', 'Basis', 'Source', 'Subtotal (AED)'],
  ];
  for (const o of report.options) {
    if (!o.revenueBreakdown.length) {
      breakdown.push([o.name, 'All sellable area', o.units, Math.round(o.nia * 10) / 10, '', '', mask(o.revenueMethod), mask(o.revenue != null ? Math.round(o.revenue) : 'rate not set')]);
      continue;
    }
    for (const r of o.revenueBreakdown) {
      breakdown.push([
        o.name,
        r.label,
        r.count,
        Math.round((r.area || 0) * 10) / 10,
        mask(r.rate != null ? r.rate : 'rate not set'),
        mask(r.basis === 'per_unit' ? 'AED/unit' : r.basis === 'per_m2' ? 'AED/m²' : 'rate not set'),
        mask(r.source),
        mask(r.amount != null ? Math.round(r.amount) : 'rate not set'),
      ]);
    }
  }

  return { summary, breakdown };
}

export function buildInvestmentComparisonXLSX(report, XLSX, { hideFinance = false } = {}) {
  const { summary, breakdown } = investmentComparisonSheets(report, { hideFinance });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Investment comparison');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(breakdown), 'Revenue breakdown');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

/**
 * Render an inline SVG bar chart of Surplus (AED) per option.
 */
export function renderSurplusBarChartSVG(report, { hideFinance = false } = {}) {
  if (hideFinance) {
    return `<div class="note" style="margin:8px 0">${tr('compare.hidden', 'Financial figures are hidden (confidential view). Untick "Hide financial figures" to show the surplus bar chart.')}</div>`;
  }
  const opts = report.options || [];
  if (!opts.length) return '';

  const finite = opts.map((o) => o.surplus).filter((v) => v != null && Number.isFinite(v));
  const maxAbs = finite.length ? Math.max(...finite.map((v) => Math.abs(v)), 1) : 1;
  const hasNeg = finite.some((v) => v < 0);
  const w = Math.max(480, opts.length * 160 + 80);
  const h = 210;
  const padL = 64, padR = 24, padT = 26, padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const zeroY = hasNeg ? padT + plotH * 0.55 : padT + plotH;
  const posScale = (zeroY - padT) / maxAbs;
  const negScale = hasNeg ? (padT + plotH - zeroY) / maxAbs : posScale;
  const slot = plotW / opts.length;
  const barW = Math.min(72, Math.max(28, slot * 0.52));

  const fmtShort = (v) => {
    const abs = Math.abs(v);
    const s = v < 0 ? '-' : '';
    if (abs >= 1e9) return `${s}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${s}${(abs / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${s}${(abs / 1e3).toFixed(0)}K`;
    return `${Math.round(v)}`;
  };

  let bars = '';
  opts.forEach((o, i) => {
    const cx = padL + slot * (i + 0.5);
    const x = cx - barW / 2;
    const label = esc(o.name.length > 18 ? `${o.name.slice(0, 17)}…` : o.name);
    if (o.surplus == null || !Number.isFinite(o.surplus)) {
      bars += `<rect x="${x.toFixed(1)}" y="${(zeroY - 22).toFixed(1)}" width="${barW.toFixed(1)}" height="22" rx="4" fill="#e2e8f0" stroke="#94a3b8" stroke-dasharray="3 2"/>`;
      bars += `<text x="${cx.toFixed(1)}" y="${(zeroY - 8).toFixed(1)}" text-anchor="middle" font-size="10" fill="#64748b">${tr('compare.rate_not_set', 'rate not set')}</text>`;
    } else {
      const isPos = o.surplus >= 0;
      const bh = Math.max(4, Math.abs(o.surplus) * (isPos ? posScale : negScale));
      const y = isPos ? zeroY - bh : zeroY;
      const fill = o.isBest ? '#15803d' : (isPos ? '#2563eb' : '#dc2626');
      bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${fill}"/>`;
      const ty = isPos ? y - 6 : y + bh + 12;
      bars += `<text x="${cx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${o.isBest ? '#15803d' : '#0f172a'}">${esc(fmtShort(o.surplus))}</text>`;
    }
    bars += `<text x="${cx.toFixed(1)}" y="${(h - 14).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="${o.isBest ? '700' : '500'}"${dirAuto() ? ' direction="ltr"' : ''} fill="#334155">${label}</text>`;
  });

  return `<div class="inv-chart" style="margin:12px 0;padding:12px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;overflow-x:auto;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
      <b style="font-size:13px;color:#0f172a;">${tr('compare.chart_title', 'Surplus by design option (AED)')}</b>
      <span class="small muted">${tr('compare.chart_note', 'Estimate from your assumptions · green = best on {measure}', { measure: esc(tx('compare.measure', report.measureLabel)) })}</span>
    </div>
    <svg id="inv-surplus-chart" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;height:auto;display:block;" role="img" aria-label="${tr('compare.chart_label', 'Surplus bar chart per design option')}">
      <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${w - padR}" y2="${zeroY.toFixed(1)}" stroke="#94a3b8" stroke-width="1"/>
      <text x="${padL - 8}" y="${(zeroY + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">0</text>
      ${bars}
    </svg>
  </div>`;
}

/**
 * Render the complete Investment Comparison panel HTML for the Compare overlay.
 */
export function renderInvestmentComparisonHTML(report, { hideFinance = false } = {}) {
  const opts = report.options || [];
  const maskVal = (fn) => (hideFinance ? `<span class="muted">${tr('compare.confidential_hidden', 'Confidential (hidden)')}</span>` : fn());

  const confBanner = report.confidential
    ? `<div class="note" id="inv-confidential-banner" style="background:#fef2f2;border-color:#fca5a5;color:#991b1b;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
        <span><b>${tr('compare.confidential_project', 'Confidential project:')}</b> ${tr('compare.confidential_note', 'financial figures follow confidential handling (local only, never sent to cloud AI).')}</span>
        <label style="display:flex;align-items:center;gap:6px;white-space:nowrap;cursor:pointer;font-weight:600;">
          <input type="checkbox" id="invHideFinance" ${hideFinance ? 'checked' : ''}/> ${tr('compare.hide', 'Hide financial figures')}
        </label>
      </div>`
    : '';

  const controls = `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <label for="invRankMeasure" style="font-size:12px;font-weight:600;color:#334155;">${tr('compare.rank_by', 'Highlight best option by:')}</label>
      <select id="invRankMeasure" style="padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;">
        ${RANK_MEASURES.map((m) => `<option value="${m.key}" ${m.key === report.measure ? 'selected' : ''}>${esc(tx('compare.measure', m.label))}</option>`).join('')}
      </select>
      ${report.bestName ? `<span id="invBestBadge" style="background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:700;">${tr('compare.best_named', 'Best: {name}', { name: esc(report.bestName) })}</span>` : ''}
    </div>
    <button type="button" class="btn primary sm" id="invExportXlsx">${tr('compare.export', 'Export Excel (.xlsx)')}</button>
  </div>`;

  const disclaimer = `<div class="note" id="inv-disclaimer" style="margin-bottom:10px;">
    <b>${tr('compare.estimate_head', 'Estimate from your assumptions.')}</b> ${tr('compare.estimate_body', 'Excludes finance, tax, phasing and transaction costs. Blank sale rates show <b>rate not set</b>, not zero.')}
  </div>`;

  const chart = renderSurplusBarChartSVG(report, { hideFinance });

  const tableRows = opts.map((o) => {
    const mixText = UNIT_TYPES.map((t) => `${tx('unittype', t.label)}: ${o.mix[t.key] || 0}`).join(' · ');
    const rowCls = o.isBest ? ' class="inv-best-row" style="background:#f0fdf4;"' : '';
    const limitPill = o.limitsNotMet?.length ? ` <span class="pill fail" title="${esc((o.notMetShown || []).filter((q) => q.blocking).map((q) => q.text).join('\n'))}">${o.limitsNotMet.length === 1 ? tr('compare.limit_not_met', '{n} limit not met', { n: 1 }) : tr('compare.limits_not_met', '{n} limits not met', { n: o.limitsNotMet.length })}</span>` : '';
    const bestPill = o.isBest
      ? `<span style="display:inline-block;margin-left:6px;background:${o.limitsNotMet?.length ? '#b45309' : '#15803d'};color:#fff;border-radius:999px;padding:1px 7px;font-size:10px;font-weight:700;">${o.limitsNotMet?.length ? tr('compare.best_not_allowed', 'Best figure, but not allowed yet') : tr('compare.best', 'BEST')}</span>`
      : '';
    const tierLine = o.tierCounts?.length
      ? `<div class="small muted" style="margin-top:2px;">${tr('compare.tiers', 'Tiers:')} ${o.tierCounts.map((t) => `${esc(t.name)} ${t.count}`).join(' · ')}</div>`
      : '';
    const premLine = o.tierPremiumStatus
      ? (hideFinance
        ? `<div class="small muted">${tr('compare.premium_hidden', 'Tier premium: Confidential (hidden)')}</div>`
        : `<div class="small muted">${o.tierPremiumStatus === 'applied' ? tr('compare.uplift', 'Tier uplift: {amount} AED', { amount: `${o.tierPremiumUplift >= 0 ? '+' : ''}${esc(fmtNum(Math.round(o.tierPremiumUplift), 0))}` }) : tr('compare.premium_not_set', 'Tier premium: premium not set')}</div>`)
      : '';
    return `<tr data-alt-id="${esc(o.id)}"${rowCls}>
      <td style="text-align:left;font-weight:700;white-space:nowrap;">
        <div>${esc(o.name)}${bestPill}${limitPill}</div>
        ${o.notMetShown?.length ? `<ul class="small" style="white-space:normal;min-width:220px;max-width:340px;margin:5px 0;padding-inline-start:16px;font-weight:400;color:#475569;">${o.notMetShown.map((q) => `<li${q.blocking ? ' style="color:#b91c1c;"' : ''}>${esc(q.text)}</li>`).join('')}</ul>` : ''}
        <button type="button" class="btn sm" data-open="${esc(o.id)}" style="margin-top:4px;">${tr('compare.open', 'Open')}</button>
      </td>
      <td>${fmtNum(o.gfa, 0)}</td>
      <td>${fmtNum(o.nia, 0)}</td>
      <td style="text-align:left;font-size:11.5px;min-width:190px;"><b>${fmtNum(o.units, 0)}</b><div class="small muted">${esc(mixText)}</div>${tierLine}</td>
      <td style="white-space:nowrap;">${fmtNum(o.parkingProvided, 0)} / ${fmtNum(o.parkingRequired, 0)}<div class="small muted">${o.basements != null ? `${o.basements}B` : tr('compare.na', 'n/a')}</div></td>
      <td style="white-space:nowrap;">${maskVal(() => `<b>${esc(tx('compare', fmtAed(o.revenue)))}</b><div class="small muted">${esc(tx('method', o.revenueMethod))}</div>${premLine}`)}</td>
      <td style="white-space:nowrap;">${maskVal(() => `<b>${o.cost != null ? esc(fmtNum(Math.round(o.cost), 0)) : tr('compare.na', 'n/a')}</b><div class="small muted">${esc(tx('method', o.costMethod))}</div>`)}</td>
      <td style="white-space:nowrap;font-weight:700;${o.surplus != null && o.surplus < 0 && !hideFinance ? 'color:#b91c1c;' : ''}">${maskVal(() => esc(tx('compare', fmtAed(o.surplus))))}</td>
      <td style="white-space:nowrap;">${maskVal(() => esc(tx('compare', fmtPct(o.margin))))}</td>
      <td style="white-space:nowrap;">${maskVal(() => (o.breakEven != null ? esc(fmtNum(Math.round(o.breakEven), 0)) : tr('compare.na', 'n/a')))}</td>
    </tr>`;
  }).join('');

  return `<div class="inv-cmp" id="investment-comparison">
    ${confBanner}
    ${disclaimer}
    ${controls}
    ${chart}
    <div style="overflow-x:auto;">
      <table class="inv-table" style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="text-align:left;">${tr('compare.design_option', 'Design option')}</th>
            <th>${tr('compare.gfa', 'GFA (m²)')}</th>
            <th>${tr('compare.nia', 'NIA (m²)')}</th>
            <th style="text-align:left;">${tr('compare.by_type', 'Homes by type')}</th>
            <th>${tr('compare.parking', 'Parking (prov / req)')}</th>
            <th>${tr('compare.revenue', 'Revenue (AED)')}<div class="small muted">${tr('compare.from_assumptions', 'estimate from your assumptions')}</div></th>
            <th>${tr('compare.cost', 'Cost (AED)')}<div class="small muted">${tr('compare.from_assumptions', 'estimate from your assumptions')}</div></th>
            <th>${tr('compare.surplus', 'Surplus (AED)')}<div class="small muted">${tr('compare.from_assumptions', 'estimate from your assumptions')}</div></th>
            <th>${tr('compare.margin', 'Margin %')}<div class="small muted">${tr('compare.from_assumptions', 'estimate from your assumptions')}</div></th>
            <th>${tr('compare.breakeven', 'Break-even (AED/m²)')}<div class="small muted">${tr('compare.from_assumptions', 'estimate from your assumptions')}</div></th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  </div>`;
}
