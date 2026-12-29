// Validation against approved projects: REA Spacio's figures for a design next to the figures an authority approved
// (or a delivered building measured), with the difference and whether it is within a stated tolerance.
//
// The approved figures are the user's (from the approved drawings / data sheet); nothing here supplies or estimates
// them. Default tolerances are starting points for a concept-stage tool, not a standard: change them per case.
export const METRICS = [
  { key: 'plot_area', label: 'Plot area', unit: 'm²', get: (D) => D.plotArea, tol: { pct: 1 } },
  { key: 'gfa', label: 'GFA', unit: 'm²', get: (D) => D.gfa, tol: { pct: 3 } },
  { key: 'gia', label: 'GIA', unit: 'm²', get: (D) => D.gia, tol: { pct: 3 } },
  { key: 'nia', label: 'Net (sellable) area', unit: 'm²', get: (D) => D.nia, tol: { pct: 5 } },
  { key: 'units', label: 'Homes', unit: '', get: (D) => D.units, tol: { pct: 5 } },
  { key: 'parking_required', label: 'Parking required', unit: 'bays', get: (D) => D.parking?.required, tol: { pct: 5 } },
  { key: 'parking_provided', label: 'Parking provided', unit: 'bays', get: (D) => D.parking?.provided, tol: { pct: 5 } },
  { key: 'storeys', label: 'Storeys', unit: '', get: (D) => D.storeys, tol: { abs: 0 } },
  { key: 'height', label: 'Height', unit: 'm', get: (D) => D.height, tol: { pct: 3 } },
  { key: 'coverage_pct', label: 'Site coverage', unit: '%', get: (D) => D.coverage, tol: { abs: 2 } },
  { key: 'far', label: 'FAR', unit: '', get: (D) => D.far, tol: { pct: 3 } },
  { key: 'efficiency_pct', label: 'Efficiency (net / GFA)', unit: '%', get: (D) => 100 * (D.efficiency || 0), tol: { abs: 3 } },
];
export const TYPE_LABELS = { studio: 'Studio', b1: '1 bedroom', b2: '2 bedroom', b3: '3 bedroom', b4: '4 bedroom' };
const TYPE_TOL = { pct: 10 };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
function row(key, label, unit, app, approved, tol) {
  const diff = app - approved, pct = approved ? (100 * diff) / approved : null;
  const within = tol.abs !== undefined ? Math.abs(diff) <= tol.abs + 1e-9 : pct !== null && Math.abs(pct) <= tol.pct + 1e-9;
  return { key, label, unit, app, approved, diff, pct, tol, within };
}

// rows for one case; metrics without an approved figure are skipped, not compared with zero
export function compareToApproved(D, approved = {}, tolerance = {}) {
  const rows = [], skipped = [];
  for (const m of METRICS) {
    const a = approved[m.key];
    if (!finite(a)) { skipped.push(m.key); continue; }
    const v = m.get(D);
    if (!finite(v)) { skipped.push(m.key); continue; }
    rows.push(row(m.key, m.label, m.unit, v, a, tolerance[m.key] || m.tol));
  }
  for (const [t, a] of Object.entries(approved.units_by_type || {})) {
    if (!finite(a)) continue;
    rows.push(row(`units_${t}`, `Homes: ${TYPE_LABELS[t] || t}`, '', D.mix?.[t] || 0, a, tolerance[`units_${t}`] || tolerance.units_by_type || TYPE_TOL));
  }
  const unknown = Object.keys(approved).filter((k) => k !== 'units_by_type' && !METRICS.some((m) => m.key === k));
  return { rows, skipped, unknown, within: rows.filter((r) => r.within).length, total: rows.length };
}

// across cases: per metric, how many cases, mean and largest absolute % difference, how many within tolerance
export function summarise(cases) {
  const by = new Map();
  for (const c of cases) for (const r of c.result?.rows || []) {
    const s = by.get(r.key) || { key: r.key, label: r.label, n: 0, within: 0, sumAbsPct: 0, maxAbsPct: 0, pctN: 0 };
    s.n++; if (r.within) s.within++;
    if (r.pct !== null) { s.sumAbsPct += Math.abs(r.pct); s.maxAbsPct = Math.max(s.maxAbsPct, Math.abs(r.pct)); s.pctN++; }
    by.set(r.key, s);
  }
  return [...by.values()].map((s) => ({ key: s.key, label: s.label, cases: s.n, within: s.within, meanAbsPct: s.pctN ? s.sumAbsPct / s.pctN : null, maxAbsPct: s.pctN ? s.maxAbsPct : null }));
}

const fmt = (v, d = 1) => (v === null || v === undefined ? '' : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : (+v.toFixed(d)).toString());
const tolText = (t) => (t.abs !== undefined ? `±${t.abs}` : `±${t.pct}%`);
export function reportMarkdown(cases, when = new Date().toISOString().slice(0, 10)) {
  const L = [`# ArchiTwin Concept validation against approved projects (${when})`, '',
    'App figures for each design next to the approved figures entered for it. Tolerances are the stated starting points unless the case sets its own.', ''];
  const sum = summarise(cases);
  if (sum.length) {
    L.push('## Summary', '', '| Figure | Cases | Within tolerance | Mean difference | Largest difference |', '|---|---:|---:|---:|---:|');
    for (const s of sum) L.push(`| ${s.label} | ${s.cases} | ${s.within} | ${s.meanAbsPct === null ? '' : fmt(s.meanAbsPct) + '%'} | ${s.maxAbsPct === null ? '' : fmt(s.maxAbsPct) + '%'} |`);
    L.push('');
  }
  for (const c of cases) {
    L.push(`## ${c.name}`, '');
    if (c.source) L.push(`Approved figures from: ${c.source}`, '');
    L.push(`Design: ${c.design || 'active option'}`, '');
    if (c.error) { L.push(`Not compared: ${c.error}`, ''); continue; }
    L.push('| Figure | ArchiTwin Concept | Approved | Difference | Tolerance | |', '|---|---:|---:|---:|---:|---|');
    for (const r of c.result.rows) L.push(`| ${r.label} | ${fmt(r.app, 2)} | ${fmt(r.approved, 2)} | ${r.diff >= 0 ? '+' : ''}${fmt(r.diff, 2)}${r.pct === null ? '' : ` (${r.pct >= 0 ? '+' : ''}${fmt(r.pct)}%)`} | ${tolText(r.tol)} | ${r.within ? 'within' : '**outside**'} |`);
    if (c.result.unknown.length) L.push('', `Approved figures not recognised (not compared): ${c.result.unknown.join(', ')}`);
    L.push('');
  }
  return L.join('\n');
}
export function reportCSV(cases) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const L = ['case,design,figure,rea_spacio,approved,difference,difference_pct,tolerance,within'];
  for (const c of cases) for (const r of c.result?.rows || []) L.push([c.name, c.design || '', r.label, r.app, r.approved, r.diff, r.pct ?? '', tolText(r.tol), r.within ? 'yes' : 'no'].map(q).join(','));
  return L.join('\n') + '\n';
}
