// "Phases" panel: split the design into building phases, see them in 3D month by month, and what phasing does to the money.
import { H, N, $ } from './util.js';
import { tr, onLocaleChange, ltr } from './i18n.js';
import { readPhases, startPhases, phaseGroups, phaseIssues, phaseMoney, phaseFigures, stateAt, MAX_PHASES, MAX_START, MAX_BUILD, PHASE_COLORS } from './phasing.js';
import { appraisalAssumptions } from './appraisal.js';

const money = (v) => (v == null ? '–' : ltr(N(v / 1e6, 1)));
const phaseName = (q) => q.name || tr('phase.n', 'Phase {n}', { n: q.n });

/** Money tied up month by month: one go against phases. */
function chart(r) {
  const W = 400, h = 150, L = 38, B = 22, end = Math.max(r.one.end, r.phased.end, 1), all = [...r.one.months, ...r.phased.months].map((m) => m.balance), lo = Math.min(0, ...all), hi = Math.max(0, ...all), k = hi - lo || 1;
  const x = (m) => L + (m / end) * (W - L - 6), y = (v) => 8 + ((hi - v) / k) * (h - B - 8), path = (ms) => ms.map((m, i) => `${i ? 'L' : 'M'}${x(m.m).toFixed(1)} ${y(m.balance).toFixed(1)}`).join('');
  const ticks = [0, 0.5, 1].map((t) => Math.round(end * t)), levels = [...new Set([hi, 0, lo])].filter((v, i, a) => a.every((o, j) => j >= i || Math.abs(y(o) - y(v)) > 12));
  return `<svg viewBox="0 0 ${W} ${h}" role="img" direction="ltr" aria-label="${H(tr('phase.chart', 'Project balance by month, AED million'))}">
    ${levels.map((v) => `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="${v ? '#e2e8ee' : '#7b8a91'}"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${N(v / 1e6, 0)}</text>`).join('')}
    ${ticks.map((m) => `<text x="${x(m)}" y="${h - 5}" text-anchor="${m === end ? 'end' : m ? 'middle' : 'start'}">${m}</text>`).join('')}
    <path d="${path(r.one.months)}" fill="none" stroke="#7b8a91" stroke-width="2" stroke-dasharray="5 4"/><path d="${path(r.phased.months)}" fill="none" stroke="#0f4c4a" stroke-width="2.5"/></svg>
    <p class="ph-key"><span class="ph-dash"></span>${H(tr('phase.one_go', 'In one go'))}<span class="ph-solid"></span>${H(tr('phase.in_phases', 'In phases'))}<span class="ph-unit">${H(tr('phase.chart', 'Project balance by month, AED million'))}</span></p>`;
}

export function setupPhases({ state, scene, pushUndo, changed }) {
  const host = $('.top-right-section'); if (!host || $('#phases-btn')) return;
  const btn = document.createElement('button');
  btn.id = 'phases-btn'; btn.type = 'button'; btn.className = 'btn sm'; btn.textContent = 'Phases'; btn.setAttribute('aria-expanded', 'false'); host.prepend(btn);
  const panel = document.createElement('section'); panel.id = 'phases'; panel.hidden = true; panel.setAttribute('aria-labelledby', 'ph-h'); panel.dataset.noI18n = ''; document.body.append(panel);
  let month = null, drawn = '';
  const alt = () => state().project?.alternatives?.find((a) => a.id === state().altId), used = () => { const a = alt(); return state().preview == null ? readPhases(a) : null; };
  const show3d = () => { const ph = !panel.hidden && used(), t = ph ? stateAt(ph, month) : null, key = JSON.stringify(t); if (key !== drawn) { drawn = key; scene.setTint(t); } };
  const D = () => { const S = state(), a = alt(); return S.D && a && S.D.masses.length === a.masses.length ? S.D : null; };
  const edit = (fn) => { const a = alt(); if (!a) return; pushUndo(); const ph = structuredClone(a.phases); fn(ph, a); a.phases = ph; changed(); paint(); };

  function rows(ph, fig) {
    return fig.rows.map((q, i) => `<fieldset class="ph-row" style="--ph:${PHASE_COLORS[i]}"><legend><i>${q.n}</i><input data-ph-name="${q.id}" value="${H(q.name)}" placeholder="${H(tr('phase.n', 'Phase {n}', { n: q.n }))}" maxlength="60" aria-label="${H(tr('phase.name', 'Name of phase {n}', { n: q.n }))}"></legend>
      <label>${H(tr('phase.start', 'Starts in month'))}<input type="number" min="0" max="${MAX_START}" step="1" data-ph-start="${q.id}" value="${q.start}"></label>
      <label>${H(tr('phase.build', 'Months of building'))}<input type="number" min="1" max="${MAX_BUILD}" step="1" data-ph-build="${q.id}" value="${q.build}"></label>
      <p>${H(tr('phase.holds', '{gfa} m² GFA, {homes} homes, ready in month {end}', { gfa: N(q.gfa, 0), homes: N(q.homes, 0), end: q.end }))}</p>
      ${fig.rows.length > 2 ? `<button type="button" class="btn ghost" data-ph-del="${q.id}">${H(tr('phase.remove', 'Remove phase'))}</button>` : ''}</fieldset>`).join('');
  }
  function buildings(ph, a) {
    const by = Object.fromEntries(a.masses.map((m) => [m.id, m])), seen = {};
    return phaseGroups(a.masses).map((g) => { const low = g.map((id) => by[id]).sort((p, q) => (p.base || 0) - (q.base || 0)), first = low[0].name || 'Building', n = seen[first] = (seen[first] || 0) + 1, split = new Set(g.map((id) => ph.of[id])).size > 1;
      return `<label class="ph-bld"><span><bdi>${H(first + (n > 1 ? ` (${n})` : ''))}</bdi>${g.length > 1 ? ' ' + H(tr('phase.and_above', 'and what stands on it')) : ''}</span><select data-ph-of="${H(g.join('|'))}">${split ? `<option value="">${H(tr('phase.mixed', 'Mixed'))}</option>` : ''}${ph.list.map((q) => `<option value="${q.id}" ${!split && ph.of[g[0]] === q.id ? 'selected' : ''}>${H(phaseName(q))}</option>`).join('')}</select></label>`; }).join('');
  }
  function results(ph, d) {
    const r = phaseMoney(state().project, d, ph);
    if (!r) return `<p class="ph-note">${H(tr('phase.no_money', 'Enter your prices in Money and report to see what phasing does to the money.'))}</p><button type="button" class="btn" data-open-money>${H(tr('phase.open_money', 'Open Money and report'))}</button>`;
    const line = (l, a, b, unit = '') => `<tr><th scope="row">${H(l)}</th><td>${a}${unit}</td><td>${b}${unit}</td></tr>`, pct = (v) => (v == null ? '–' : ltr(N(v, 1)));
    return `<table class="ph-table"><thead><tr><th>${H(tr('phase.aed_m', 'AED million'))}</th><th>${H(tr('phase.one_go', 'In one go'))}</th><th>${H(tr('phase.in_phases', 'In phases'))}</th></tr></thead><tbody>
      ${line(tr('phase.peak', 'Most money needed at once'), money(r.one.peak), money(r.phased.peak))}${line(tr('phase.profit', 'Profit after interest'), money(r.one.profit), money(r.phased.profit))}${line(tr('phase.irr', 'IRR a year'), pct(r.one.irr), pct(r.phased.irr), '%')}${line(tr('phase.land', 'Most you could pay for the land'), money(r.one.land), money(r.phased.land))}${line(tr('phase.end', 'Last money in or out, month'), r.one.end, r.phased.end)}</tbody></table>
      ${chart(r)}<p class="ph-note">${H(tr('phase.how', 'Same prices, costs and payment rules as Money and report; only the months move. Prices and costs do not rise for later phases.'))} ${H(r.basementShare ? (ph.basement === 'first' ? tr('phase.base_first', 'The basement is built with the first phase.') : tr('phase.base_split', 'The basement cost is split by floor area.')) : '')}${r.landKnown ? '' : ' ' + H(tr('phase.no_land', 'No land price is entered, so both columns use the same calculated land value.'))}</p>`;
  }
  function paint() {
    if (panel.hidden) return;
    const a = alt(), d = D(), ph = used(), focus = document.activeElement?.closest?.('#phases') ? [...document.activeElement.attributes].find((x) => x.name.startsWith('data-ph-')) : null;
    let body;
    if (!a?.masses.length || !d) body = `<p class="ph-note">${H(tr('phase.none', 'Add buildings first, then split them into phases.'))}</p>`;
    else if (!ph) body = `<p class="ph-note">${H(tr('phase.intro', 'Build and sell in stages instead of all at once. See which buildings come first, and how the money you need at one time changes.'))}</p>${phaseGroups(a.masses).length < 2 ? `<p class="ph-note">${H(tr('phase.one_building', 'This design has one building that stands on its own. Phases need at least two.'))}</p>` : `<button type="button" class="btn primary" data-ph-new>${H(tr('phase.split', 'Split into two phases'))}</button>`}`;
    else {
      const fig = phaseFigures(state().project, d, ph), end = fig.finish, bad = phaseIssues(ph, a.masses);
      const say = { stands: (v) => tr('phase.bad_stands', '{above} starts before {below}, which carries it.', v), empty: (v) => tr('phase.bad_empty', 'Phase {n} has no building.', v) };
      body = `<div class="ph-time"><label for="ph-month">${H(tr('phase.month', 'Show month'))}</label><input id="ph-month" type="range" min="-1" max="${end}" value="${month ?? -1}"><output>${month == null ? H(tr('phase.all', 'All phases')) : ltr(month)}</output></div>
        <p class="ph-legend">${H(tr('phase.legend', 'Finished buildings look real, buildings under construction are coloured, later ones are outlines.'))}</p>
        ${bad.map(([k, v]) => `<p class="ph-bad">${H(say[k](v))}</p>`).join('')}${rows(ph, fig)}
        ${ph.list.length < MAX_PHASES ? `<button type="button" class="btn" data-ph-add>${H(tr('phase.add', 'Add a phase'))}</button>` : ''}
        <h3>${H(tr('phase.which', 'Which building in which phase'))}</h3>${buildings(ph, a)}
        ${fig.basementShare ? `<label class="ph-bld"><span>${H(tr('phase.basement', 'Basement'))}</span><select data-ph-base><option value="first" ${ph.basement === 'first' ? 'selected' : ''}>${H(tr('phase.base_opt_first', 'With the first phase'))}</option><option value="share" ${ph.basement === 'share' ? 'selected' : ''}>${H(tr('phase.base_opt_split', 'Split by floor area'))}</option></select></label>` : ''}
        <h3>${H(tr('phase.money', 'What it does to the money'))}</h3>${results(ph, d)}
        <button type="button" class="btn ghost" data-ph-off>${H(tr('phase.off', 'Build in one go again'))}</button>`;
    }
    const at = $('.ph-body', panel)?.scrollTop || 0;
    panel.innerHTML = `<header><h2 id="ph-h">${H(tr('phase.title', 'Phases'))}</h2><button type="button" class="btn ghost" id="ph-close" aria-label="${H(tr('common.close', 'Close'))}">✕</button></header><div class="ph-body">${body}</div>`;
    $('.ph-body', panel).scrollTop = at;
    if (focus) $(`[${focus.name}="${CSS.escape(focus.value)}"]`, panel)?.focus({ preventScroll: true });
    show3d();
  }
  panel.addEventListener('input', (e) => { if (e.target.id !== 'ph-month') return; month = +e.target.value < 0 ? null : +e.target.value; $('output', panel).textContent = month == null ? tr('phase.all', 'All phases') : String(month); show3d(); });
  panel.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (t.id === 'ph-month') { paint(); $('#ph-month', panel)?.focus(); return; }
    const row = (ph, id) => ph.list.find((q) => q.id === id), num = (lo, hi) => (t.validity.badInput || t.value === '' ? null : Math.min(hi, Math.max(lo, Math.round(+t.value))));
    if (d.phStart || d.phBuild) { const v = d.phStart ? num(0, MAX_START) : num(1, MAX_BUILD); if (v == null) { paint(); return; } edit((ph) => { row(ph, d.phStart || d.phBuild)[d.phStart ? 'start' : 'build'] = v; }); }
    else if (d.phName) edit((ph) => { row(ph, d.phName).name = t.value.trim().slice(0, 60); });
    else if (d.phOf && t.value) edit((ph) => { ph.of = { ...ph.of }; for (const id of d.phOf.split('|')) ph.of[id] = t.value; });
    else if ('phBase' in d) edit((ph) => { ph.basement = t.value; });
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (b.id === 'ph-close') { open(false); btn.focus(); }
    else if ('phNew' in d) { const a = appraisalAssumptions(state().project).a; pushUndo(); alt().phases = startPhases(D(), { pre: a.pre_months, build: a.build_months }); changed(); paint(); }
    else if ('phAdd' in d) edit((ph) => { const last = ph.list.at(-1); let k = 1; while (ph.list.some((q) => q.id === `p${k}`)) k++; ph.list.push({ id: `p${k}`, name: '', start: Math.min(MAX_START, last.start + 12), build: last.build }); });
    else if (d.phDel) edit((ph) => { ph.list = ph.list.filter((q) => q.id !== d.phDel); for (const id in ph.of) if (ph.of[id] === d.phDel) ph.of[id] = ph.list[0].id; });
    else if ('phOff' in d) { month = null; pushUndo(); delete alt().phases; changed(); paint(); }
    else if ('openMoney' in d) open(false);
  });
  panel.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { open(false); btn.focus(); } });
  const open = (on) => { panel.hidden = !on; btn.setAttribute('aria-expanded', String(on)); btn.classList.toggle('active', on); if (on) { window.__targets?.close(); paint(); $('#ph-close', panel).focus({ preventScroll: true }); } else { month = null; show3d(); } };
  btn.onclick = () => open(panel.hidden);
  window.__phasesRefresh = () => { if (!panel.hidden && !panel.contains(document.activeElement)) paint(); else show3d(); };
  onLocaleChange(paint);
  window.__phases = { open: () => open(true), close: () => open(false) };
}
