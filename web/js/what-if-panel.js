// "What if?" panel: try a change, see every consequence (Change Impact Ledger), then apply it with undo or discard it.
// Nothing is applied until the deterministic validator accepts it (web/js/impact-ledger.js). No AI, no network.
import { validateChange } from './impact-ledger.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const fmt = (v, unit) => {
  if (!fin(v)) return v === Infinity ? '∞' : '—';
  const d = unit === '' && Math.abs(v) < 20 && !Number.isInteger(v) ? 2 : unit === '%' ? 1 : 0;
  return v.toLocaleString('en-GB', { maximumFractionDigits: d });
};
const sgn = (v, unit) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v), unit) : '—');

const INPUTS = [
  ['feasibility.sale_price', 'Sale value (AED/m² NIA)'], ['feasibility.build_cost', 'Construction (AED/m² gross)'],
  ['feasibility.basement_cost', 'Basement construction (AED/m²)'], ['feasibility.land_cost', 'Land cost (AED)'],
  ['parking.b1', 'Bays per 1 bed'], ['parking.b2', 'Bays per 2 bed'], ['parking.b3', 'Bays per 3 bed'], ['parking.studio', 'Bays per studio'],
  ['parking.visitor_pct', 'Visitor parking (%)'], ['units.mix.b1.share', '1 bed share (%)'], ['units.mix.b2.share', '2 bed share (%)'],
  ['units.mix.b3.share', '3 bed share (%)'], ['units.mix.studio.share', 'Studio share (%)'],
];

function current(path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), window.S.project);
}

export function setupWhatIf({ toast } = {}) {
  if (document.getElementById('whatif-btn')) return;
  const host = document.querySelector('.top-right-section');
  if (!host) return;
  const btn = document.createElement('button');
  btn.id = 'whatif-btn';
  btn.className = 'btn sm';
  btn.title = 'What if? Try a change and see every consequence before you apply it';
  btn.textContent = 'What if?';
  btn.dataset.i18n = 'top.whatIf'; btn.dataset.i18nTitle = 'top.whatif_title';
  host.prepend(btn);

  const style = document.createElement('style');
  style.textContent = `
    #whatif { position: fixed; right: 16px; top: 64px; width: min(460px, calc(100vw - 32px)); max-height: calc(100vh - 84px);
      display: none; flex-direction: column; background: #fff; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px;
      box-shadow: 0 18px 50px rgba(15,23,42,.22); z-index: 2000; font: 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; }
    #whatif header { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid #e2e8f0; }
    #whatif header b { font-size: 14px; }
    #whatif .wi-body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
    #whatif .wi-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    #whatif select, #whatif input { font: inherit; padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; }
    #whatif input[type=number] { width: 110px; }
    #whatif button.wi { font: inherit; padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; cursor: pointer; }
    #whatif button.wi:hover { background: #eef2f7; }
    #whatif button.wi.primary { background: #0f172a; color: #fff; border-color: #0f172a; }
    #whatif button.wi:disabled { opacity: .45; cursor: default; }
    #whatif .wi-quiet { color: #64748b; font-size: 12px; }
    #whatif .wi-story { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
    #whatif .wi-err { color: #b91c1c; } #whatif .wi-warn { color: #b45309; }
    #whatif table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
    #whatif th, #whatif td { padding: 4px 4px; border-bottom: 1px solid #f1f5f9; text-align: right; }
    #whatif th:first-child, #whatif td:first-child { text-align: left; }
    #whatif tr.lvl2 td:first-child { padding-left: 14px; }
    #whatif tr.sec td { background: #f8fafc; font-weight: 600; text-align: left; color: #334155; }
    #whatif td.neg { color: #b91c1c; } #whatif td.pos { color: #15803d; }
    #whatif tr[title] { cursor: help; }`;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.id = 'whatif';
  panel.innerHTML = `
    <header><b>What if?</b><button class="wi" id="wi-close" aria-label="Close">×</button></header>
    <div class="wi-body">
      <div class="wi-row"><label>Building <select id="wi-mass"></select></label></div>
      <div class="wi-row"><span class="wi-quiet">Floors</span>
        <button class="wi" data-floors="-2">−2</button><button class="wi" data-floors="-1">−1</button>
        <button class="wi" data-floors="1">+1</button><button class="wi" data-floors="2">+2</button>
        <input id="wi-floors" type="number" step="1" placeholder="± floors"><button class="wi" id="wi-floors-go">Try</button></div>
      <div class="wi-row"><span class="wi-quiet">Or an assumption</span>
        <select id="wi-path">${INPUTS.map(([p, l]) => `<option value="${p}">${esc(l)}</option>`).join('')}</select>
        <input id="wi-value" type="number" step="any"><button class="wi" id="wi-value-go">Try</button></div>
      <div id="wi-result" class="wi-quiet">Choose a change to see what it does. Nothing changes until you press Apply.</div>
      <div class="wi-row" id="wi-actions" style="display:none">
        <button class="wi primary" id="wi-apply">Apply (undo available)</button><button class="wi" id="wi-discard">Discard</button></div>
      <div class="wi-quiet">Figures come from the design engine. Rates and rules are your project assumptions, not authority approvals.</div>
    </div>`;
  document.body.appendChild(panel);
  const $ = (id) => document.getElementById(id);
  const hook = (window.__whatIf = { last: null, applied: 0 });

  const fillMasses = () => {
    const ms = window.alt?.()?.masses || [];
    const sel = window.S.sel;
    $('wi-mass').innerHTML = (ms.length > 1 ? `<option value="all">All buildings</option>` : '') +
      ms.map((m) => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.name || 'Building')} (${m.floors} floors)</option>`).join('');
  };
  const fillValue = () => { const v = current($('wi-path').value); $('wi-value').value = fin(v) ? v : ''; };

  function show(change) {
    const a = window.alt?.();
    if (!a) { $('wi-result').innerHTML = '<span class="wi-err">Open a design first.</span>'; return; }
    const r = validateChange(window.S.project, a, change, { before: window.S.D || null });
    hook.last = { change, r };
    if (!r.ok) {
      $('wi-result').innerHTML = `<div class="wi-err"><b>Not possible:</b><br>${r.errors.map(esc).join('<br>')}</div>`;
      $('wi-actions').style.display = 'none';
      return;
    }
    const row = (l) => {
      const cls = fin(l.delta) ? (l.delta < 0 ? 'neg' : 'pos') : '';
      return `<tr class="lvl${l.level}" title="${esc(l.because)}"><td>${esc(l.label)}${l.unit ? ` <span class="wi-quiet">${esc(l.unit)}</span>` : ''}</td>
        <td>${fmt(l.before, l.unit)}</td><td>${fmt(l.after, l.unit)}</td><td class="${cls}">${sgn(l.delta, l.unit)}</td></tr>`;
    };
    const l1 = r.ledger.filter((l) => l.level === 1), l2 = r.ledger.filter((l) => l.level === 2);
    $('wi-result').innerHTML = `
      <div class="wi-story">${esc(r.explanation)}</div>
      ${r.warnings.length ? `<div class="wi-warn">${r.warnings.map(esc).join('<br>')}</div>` : ''}
      ${r.ledger.length ? `<table><thead><tr><th></th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>
        ${l1.length ? `<tr class="sec"><td colspan="4">What changes</td></tr>${l1.map(row).join('')}` : ''}
        ${l2.length ? `<tr class="sec"><td colspan="4">What follows from it</td></tr>${l2.map(row).join('')}` : ''}
      </tbody></table><div class="wi-quiet">Hover a line to see how it is calculated.</div>` : '<div class="wi-quiet">No figure changes.</div>'}`;
    $('wi-actions').style.display = '';
  }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-floors]');
    if (b) show({ op: 'floors', massId: $('wi-mass').value, delta: Number(b.dataset.floors) });
  });
  $('wi-floors-go').onclick = () => show({ op: 'floors', massId: $('wi-mass').value, delta: Number($('wi-floors').value) });
  $('wi-value-go').onclick = () => show({ op: 'set', path: $('wi-path').value, value: Number($('wi-value').value) });
  $('wi-path').onchange = fillValue;
  $('wi-discard').onclick = () => { hook.last = null; $('wi-actions').style.display = 'none'; $('wi-result').textContent = 'Discarded. Nothing was changed.'; };
  $('wi-apply').onclick = () => {
    const last = hook.last, a = window.alt?.();
    if (!last?.r?.ok || !a) return;
    // re-validate against the design as it is now (it may have been edited since the preview)
    const r = validateChange(window.S.project, a, last.change);
    if (!r.ok) { show(last.change); return; }
    window.pushUndo?.();
    if (last.change.op === 'floors') a.masses = r.alt.masses;
    else {
      const top = last.change.path.split('.')[0];
      window.S.project[top] = r.project[top];
    }
    a.decisions = [...(a.decisions || []), { at: new Date().toISOString(), change: last.change, summary: r.explanation }].slice(-50);
    hook.applied++;
    window.commit?.();
    toast?.('Applied. Use Undo to go back.');
    hook.last = null;
    $('wi-actions').style.display = 'none';
    $('wi-result').innerHTML = `<div class="wi-story">Applied: ${esc(r.explanation)}</div>`;
    fillMasses(); fillValue();
  };
  const close = () => { panel.style.display = 'none'; };
  $('wi-close').onclick = close;
  btn.onclick = () => {
    if (panel.style.display === 'flex') { close(); return; }
    fillMasses(); fillValue();
    panel.style.display = 'flex';
  };
}
