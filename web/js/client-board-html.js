// T-054: Shareable Read-Only Interactive Client Option Board (Self-Contained HTML).
// Zero external dependencies; opens offline in any browser with interactive option
// switcher, side-by-side KPI + carbon comparison, and client review/sign-off export.
import { computeCarbonScorecard } from './carbon-scorecard.js';
import { failCount } from './checks.js';
import { appraise } from './appraisal.js';

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(v, dec = 0) {
  if (v == null || !Number.isFinite(v)) return '—';
  return Number(v).toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

// A figure nobody has priced is "not set", never 0.
const whole = (v) => (Number.isFinite(v) ? Math.round(v) : null);
const money = (v) => (v == null ? 'not set' : fmtNum(v));

/**
 * Build structured option snapshots for the interactive client board.
 * Strictly omits all financial figures when `hideFinancials` is true.
 */
export function buildClientBoardData(project, rows, opts = {}) {
  const hideFinancials = Boolean(opts.hideFinancials ?? project?.confidential?.enabled ?? project?.confidential === true);
  const selectedIds = Array.isArray(opts.selectedIds) && opts.selectedIds.length
    ? new Set(opts.selectedIds)
    : null;
  const filtered = (rows || [])
    .filter((r) => r?.alt && r?.D && (!selectedIds || selectedIds.has(r.alt.id)))
    .slice(0, 4);

  const currency = project?.feasibility?.currency || 'AED';

  const options = filtered.map((r, idx) => {
    const D = r.D;
    const cc = computeCarbonScorecard(project, D, null);
    const fails = failCount(D.checks || []);
    const base = {
      index: idx,
      id: r.alt.id || `opt_${idx + 1}`,
      name: r.alt.name || `Option ${idx + 1}`,
      kind: r.alt.kind || 'custom',
      thumb: r.alt.renderUrl || r.alt.thumb || '',
      buildingCount: (D.masses || []).length,
      gfa: Math.round(D.gfa || 0),
      nia: Math.round(D.nia || 0),
      efficiencyPct: Number.isFinite(D.efficiency) ? +(100 * D.efficiency).toFixed(1) : null,
      far: Number.isFinite(D.far) ? +D.far.toFixed(2) : null,
      coveragePct: Number.isFinite(D.coverage) ? +D.coverage.toFixed(1) : null,
      heightM: Number.isFinite(D.height) ? +D.height.toFixed(1) : null,
      storeys: D.storeys || 0,
      units: D.units || 0,
      openSpaceM2: Math.round(Math.max(0, (D.plotArea || 0) - (D.footprint || 0))),
      parkingRequired: D.parking?.required || 0,
      parkingProvided: D.parking?.provided || 0,
      embodiedTco2e: Math.round(cc.embodied.totalTco2),
      embodiedIntensity: Math.round(cc.embodied.intensityKgM2),
      checkFails: fails,
    };
    if (!hideFinancials && D.feasibility) {
      // the same appraisal as the Money screen and the report: with sales costs, interest and the transfer fee
      const q = appraise(project, D), ready = q.status === 'ready';
      base.totalCost = ready ? whole(q.totalCost) : null;
      base.revenue = ready ? whole(q.revenue) : null;
      base.profit = ready ? whole(q.profit) : null;
      base.currency = currency;
    }
    return base;
  });

  return {
    schema: 'rea-spacio.client-board.v1',
    exportedAt: opts.exportedAt || new Date().toISOString(),
    projectName: project?.name || 'Untitled Project',
    address: project?.site?.address || '',
    plotAreaM2: Math.round(filtered[0]?.D?.plotArea || 0),
    hideFinancials,
    currency: hideFinancials ? null : currency,
    options,
  };
}

/**
 * Render a self-contained, offline-capable interactive HTML Option Board.
 */
export function buildInteractiveOptionBoardHTML(project, rows, opts = {}) {
  const data = buildClientBoardData(project, rows, opts);
  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

  const kpiRows = [
    ['Gross Floor Area (GFA)', (o) => `${fmtNum(o.gfa)} m²`],
    ['Net Internal Area (NIA)', (o) => `${fmtNum(o.nia)} m²`],
    ['Efficiency', (o) => (o.efficiencyPct != null ? `${fmtNum(o.efficiencyPct, 1)}%` : '—')],
    ['Floor Area Ratio (FAR)', (o) => fmtNum(o.far, 2)],
    ['Site Coverage', (o) => (o.coveragePct != null ? `${fmtNum(o.coveragePct, 1)}%` : '—')],
    ['Max Height / Storeys', (o) => `${fmtNum(o.heightM, 1)} m · ${o.storeys} st.`],
    ['Residential Homes', (o) => fmtNum(o.units)],
    ['Open Space', (o) => `${fmtNum(o.openSpaceM2)} m²`],
    ['Parking (Prov. / Req.)', (o) => `${fmtNum(o.parkingProvided)} / ${fmtNum(o.parkingRequired)}`],
    ['Embodied Carbon (A1–A3), estimate', (o) => `${fmtNum(o.embodiedTco2e)} tCO₂e (${fmtNum(o.embodiedIntensity)} kg/m²)`],
    ['Concept Checks', (o) => (o.checkFails === 0 ? 'Pass' : `${o.checkFails} issue(s)`)],
  ];
  if (!data.hideFinancials) {
    const cur = escHtml(data.currency || 'AED');
    kpiRows.push(
      [`Development Cost (${cur})`, (o) => money(o.totalCost)],
      [`Sales Revenue (${cur})`, (o) => money(o.revenue)],
      [`Estimated Surplus (${cur})`, (o) => money(o.profit)],
    );
  }

  const cardsHtml = data.options.map((o, i) => `
    <div class="card${i === 0 ? ' active' : ''}" data-opt-idx="${i}">
      <div class="thumb">${o.thumb ? `<img src="${escHtml(o.thumb)}" alt="${escHtml(o.name)}">` : '<div class="ph">No 3D snapshot</div>'}</div>
      <div class="card-body">
        <div class="card-title">${escHtml(o.name)}</div>
        <div class="meta">${fmtNum(o.gfa)} m² GFA · FAR ${fmtNum(o.far, 2)} · ${fmtNum(o.units)} homes</div>
        <div class="badge ${o.checkFails === 0 ? 'ok' : 'warn'}">${o.checkFails === 0 ? 'Concept checks pass' : `${o.checkFails} check issue(s)`}</div>
      </div>
    </div>`).join('');

  const tableHead = `<tr><th>Metric</th>${data.options.map((o) => `<th>${escHtml(o.name)}</th>`).join('')}</tr>`;
  const tableBody = kpiRows.map(([label, fn]) =>
    `<tr><td>${escHtml(label)}</td>${data.options.map((o) => `<td>${escHtml(fn(o))}</td>`).join('')}</tr>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(data.projectName)} — Interactive Client Option Board</title>
<style>
  :root{--bg:#f8fafc;--card:#ffffff;--ink:#0f172a;--muted:#475569;--line:#e2e8f0;--brand:#2563eb;--ok:#15803d;--warn:#b45309}
  *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink);line-height:1.45}
  .wrap{max-width:1180px;margin:0 auto;padding:24px}
  header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:20px}
  h1{margin:0;font-size:24px} .sub{color:var(--muted);font-size:13px;margin-top:4px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-bottom:22px}
  .card{background:var(--card);border:2px solid var(--line);border-radius:10px;overflow:hidden;cursor:pointer;transition:border-color .15s,box-shadow .15s}
  .card.active{border-color:var(--brand);box-shadow:0 4px 16px rgba(37,99,235,.12)}
  .thumb{aspect-ratio:16/10;background:#e2e8f0;display:flex;align-items:center;justify-content:center;overflow:hidden}
  .thumb img{width:100%;height:100%;object-fit:cover;display:block} .ph{color:var(--muted);font-size:12px}
  .card-body{padding:12px 14px} .card-title{font-weight:700;font-size:15px} .meta{color:var(--muted);font-size:12px;margin-top:4px}
  .badge{display:inline-block;margin-top:8px;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:600}
  .badge.ok{background:#dcfce7;color:var(--ok)} .badge.warn{background:#fef3c7;color:var(--warn)}
  .panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:20px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:left}
  th{background:#f1f5f9;font-weight:600}
  .controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}
  input,select,textarea{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:6px}
  textarea{width:100%;min-height:72px;margin-top:8px}
  .btn{padding:8px 14px;border-radius:6px;border:1px solid var(--line);background:#fff;cursor:pointer;font-weight:600;font-size:13px}
  .btn.primary{background:var(--brand);border-color:var(--brand);color:#fff}
  @media print{.no-print{display:none}}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>${escHtml(data.projectName)}</h1>
      <div class="sub">${data.address ? escHtml(data.address) + ' · ' : ''}Plot ${fmtNum(data.plotAreaM2)} m² · Read-Only Interactive Option Board · ${escHtml(data.exportedAt.slice(0, 10))}</div>
    </div>
    <div class="no-print" style="display:flex;gap:8px">
      <button class="btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </header>

  <section class="grid" id="optGrid">${cardsHtml}</section>

  <section class="panel" id="spotlight">
    <h2 style="margin:0 0 8px;font-size:16px">Selected Option Spotlight: <span id="spotName">${escHtml(data.options[0]?.name || '—')}</span></h2>
    <div id="spotDetails" class="sub"></div>
  </section>

  <section class="panel">
    <h2 style="margin:0 0 10px;font-size:16px">Side-by-Side Comparison</h2>
    <div style="overflow-x:auto"><table><thead>${tableHead}</thead><tbody>${tableBody}</tbody></table></div>
    ${data.hideFinancials ? '<div class="sub" style="margin-top:8px">Confidentiality mode enabled: financial figures were excluded prior to export.</div>' : ''}
  </section>

  <section class="panel no-print">
    <h2 style="margin:0 0 8px;font-size:16px">Client Review &amp; Preferred Option</h2>
    <div class="controls">
      <label>Preferred option:
        <select id="revOption">${data.options.map((o) => `<option value="${escHtml(o.id)}">${escHtml(o.name)}</option>`).join('')}</select>
      </label>
      <label>Reviewer name: <input type="text" id="revName" placeholder="Your name"></label>
    </div>
    <textarea id="revNotes" placeholder="Enter design feedback, approval notes, or requested adjustments..."></textarea>
    <div class="controls">
      <button class="btn primary" id="exportReview">Export Review Decision (.json)</button>
      <span id="revStatus" class="sub"></span>
    </div>
  </section>
</div>
<script>
window.__CLIENT_BOARD__ = ${safeJson};
(function(){
  const D = window.__CLIENT_BOARD__;
  const cards = Array.from(document.querySelectorAll('[data-opt-idx]'));
  function selectOpt(idx) {
    const o = D.options[idx];
    if (!o) return;
    cards.forEach((c, i) => c.classList.toggle('active', i === idx));
    document.getElementById('spotName').textContent = o.name;
    document.getElementById('spotDetails').textContent =
      o.buildingCount + ' buildings · ' + o.gfa.toLocaleString() + ' m² GFA · FAR ' + o.far +
      ' · ' + o.units + ' homes · ' + o.openSpaceM2.toLocaleString() + ' m² open space · Embodied ' +
      o.embodiedTco2e.toLocaleString() + ' tCO₂e';
    const sel = document.getElementById('revOption');
    if (sel) sel.value = o.id;
  }
  cards.forEach((c, i) => c.addEventListener('click', () => selectOpt(i)));
  if (D.options.length) selectOpt(0);
  document.getElementById('exportReview').addEventListener('click', () => {
    const payload = {
      schema: 'rea-spacio.client-review.v1',
      project: D.projectName,
      reviewedAt: new Date().toISOString(),
      reviewer: document.getElementById('revName').value.trim() || 'Anonymous Reviewer',
      preferredOptionId: document.getElementById('revOption').value,
      notes: document.getElementById('revNotes').value.trim(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'client-review-decision.json';
    a.click();
    document.getElementById('revStatus').textContent = 'Review decision exported as client-review-decision.json';
  });
})();
</script>
</body>
</html>`;
}
