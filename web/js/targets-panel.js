// "Targets" panel: what the user wants from the plot, against the design in view. Updates while the design is edited.
import { H, N, $, $$ } from './util.js';
import { tr, tx, ltr, onLocaleChange } from './i18n.js';
import { TARGETS, TARGET_KEYS, readTargets, designFigures, againstTargets, judge } from './targets.js';
import { UNIT_TYPES } from './model.js';
import { startingRates } from './appraisal.js';

const M = 1e6, isMix = (k) => k.startsWith('mix_');
/** Name, unit and decimals of a figure, for the panel, the finder's table and its filters. */
export function figureName(k) {
  if (isMix(k)) return tr('targets.mix_of', '{type} homes', { type: tx('unittype', UNIT_TYPES.find((t) => `mix_${t.key}` === k).label) });
  return ({
    homes: () => tr('money.homes', 'Homes'), avg_home: () => tr('targets.avg_home', 'Average home'), gfa: () => tr('metrics.gfa', 'GFA'), sellable: () => tr('areas.sellable', 'Sellable area'),
    parking_spare: () => tr('targets.parking_spare', 'Parking to spare'), profit_pct: () => tr('money.profit', 'Profit'), profit: () => tr('money.profit', 'Profit'), land_value: () => tr('targets.land_value', 'Land value'),
    irr: () => tr('targets.irr', 'IRR a year'), height: () => tr('metrics.height', 'Height'), coverage: () => tr('metrics.coverage', 'Site coverage'), efficiency: () => tr('targets.efficiency', 'Efficiency'), storeys: () => tr('metrics.storeys', 'Storeys'),
    failed: () => tr('options.failed', 'Failed checks'), met: () => tr('targets.met_count', 'Targets met'),
  })[k]();
}
export const figureUnit = (k) => ({ avg_home: 'm²', gfa: 'm²', sellable: 'm²', height: 'm', profit_pct: '%', irr: '%', coverage: '%', efficiency: '%', land_value: tr('targets.aed_m', 'AED m'), profit: tr('targets.aed_m', 'AED m'), parking_spare: tr('targets.bays', 'bays') })[k] || (isMix(k) ? '%' : '');
/** Money is typed and shown in millions of AED. */
export const figureScale = (k) => (k === 'land_value' || k === 'profit' ? M : 1);
const DECIMALS = { land_value: 1, profit: 1, irr: 1, profit_pct: 1, height: 1, coverage: 1, efficiency: 0 };
export function figureText(k, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  return ltr(N(v / figureScale(k), DECIMALS[k] || 0));
}
export const stateWord = (s) => ({ met: () => tr('targets.met', 'Met'), close: () => tr('targets.close', 'Close'), missed: () => tr('targets.missed', 'Missed'), unknown: () => tr('targets.unknown', 'No figure yet') })[s]();
const wayWord = (k) => ({ least: () => tr('targets.least', 'at least'), most: () => tr('targets.most', 'at most'), about: () => tr('targets.about', 'about') })[TARGETS[k][0]]();

export function setupTargets({ state, pushUndo, changed }) {
  const host = $('.top-right-section');
  if (!host || $('#targets-btn')) return;
  const btn = document.createElement('button');
  btn.id = 'targets-btn'; btn.type = 'button'; btn.className = 'btn sm'; btn.textContent = 'Targets';
  btn.title = 'Set targets and see whether the design in view meets them'; btn.dataset.i18nTitle = 'targets.title_long';
  btn.setAttribute('aria-expanded', 'false');
  host.prepend(btn);
  const panel = document.createElement('section');
  panel.id = 'targets'; panel.hidden = true; panel.setAttribute('aria-labelledby', 'tg-h'); panel.dataset.noI18n = '';
  document.body.append(panel);

  const row = (k) => `<div class="tg-row" data-row="${k}"><label for="tg-${k}">${H(figureName(k))}<small>${H(wayWord(k))}</small></label>
    <input id="tg-${k}" data-tg="${k}" type="number" step="any" inputmode="decimal" aria-describedby="tgs-${k}"><span class="tg-unit">${H(figureUnit(k))}</span><span class="tg-now"></span><span class="tg-state" id="tgs-${k}"></span></div>`;
  let mixOpen = false;
  function paint() {
    const set = readTargets(state().project), main = TARGET_KEYS.filter((k) => !isMix(k)), mix = TARGET_KEYS.filter(isMix);
    mixOpen = mixOpen || mix.some((k) => k in set);
    panel.innerHTML = `<header><h2 id="tg-h">${H(tr('targets.heading', 'Targets'))}</h2><b id="tg-sum" role="status"></b><button type="button" class="btn ghost" id="tg-close" aria-label="${H(tr('common.close', 'Close'))}"><svg class="li" aria-hidden="true"><use href="#li-close"/></svg></button></header>
      <div class="tg-body"><p class="tg-name" id="tg-design" dir="auto"></p>
      <div class="tg-row tg-head" aria-hidden="true"><span>${H(tr('targets.aim', 'What you want'))}</span><span>${H(tr('targets.target', 'Target'))}</span><span></span><span>${H(tr('targets.now', 'Now'))}</span><span></span></div>
      ${main.map(row).join('')}
      <details ${mixOpen ? 'open' : ''}><summary>${H(tr('targets.mix', 'Mix of homes'))}</summary>${mix.map(row).join('')}<p class="tg-note">${H(tr('targets.mix_note', 'The homes are drawn to the mix in Design tools, Brief. A target here only compares.'))}</p></details>
      <p class="tg-note" id="tg-money"></p>
      <details><summary>${H(tr('targets.how', 'How this is judged'))}</summary><p class="tg-note">${H(tr('targets.how_text', 'Close means within 5% of the target; for profit, IRR and coverage within 2 points; for parking within 5 bays. An average size is met within 3% and close within 8%; a share of the mix is met within 3 points and close within 8. These margins are our own assumptions. Leave a target empty to ignore it. Targets never change a design or a check.'))}</p></details>
      <button type="button" class="btn primary" data-open-finder>${H(tr('finder.open', 'Find more options'))}</button></div>`;
    for (const k of TARGET_KEYS) if (k in set) $(`#tg-${k}`, panel).value = String(+(set[k] / figureScale(k)).toFixed(6));
    fill();
  }
  function fill() {
    if (panel.hidden) return;
    const S = state(), D = S.D, p = S.project, set = readTargets(p), f = D ? designFigures(p, D) : {};
    for (const k of TARGET_KEYS) {
      const el = $(`[data-row="${k}"]`, panel), s = k in set ? judge(k, f[k], set[k]) : '';
      $('.tg-now', el).textContent = figureText(k, f[k]);
      const chip = $('.tg-state', el); chip.className = `tg-state ${s}`; chip.textContent = s ? stateWord(s) : '';
    }
    const t = againstTargets(set, f), a = S.preview != null && S.options ? S.options[S.preview] : p.alternatives.find((x) => x.id === S.altId);
    $('#tg-sum', panel).textContent = t.set ? tr('targets.sum', '{met} of {set} met', { met: t.met, set: t.set }) : '';
    $('#tg-design', panel).textContent = a ? tx('design', a.name) : tr('options.none', 'There are no designs yet.');
    const says = [];
    if (D?.masses.length && !f.priced) says.push(tr('targets.no_price', 'Land value, profit and IRR need your prices: open Money and report.'));
    if (f.priced && !f.land_known) says.push(tr('targets.no_land', 'No land price is entered: profit has no figure, and IRR assumes the land is bought at the land value shown.'));
    if (f.priced && startingRates(p).length) says.push(tr('options.starting', 'Land value uses starting prices, not market data. Enter your own in Money and report.'));
    $('#tg-money', panel).textContent = says.join(' ');
  }
  panel.addEventListener('change', (e) => {
    const inp = e.target.closest('[data-tg]');
    if (!inp) return;
    const p = state().project, k = inp.dataset.tg, [, , , lo, hi] = TARGETS[k], set = readTargets(p);
    if (inp.validity.badInput) { inp.value = k in set ? set[k] / figureScale(k) : ''; return; }
    const v = inp.value.trim() === '' ? null : Math.min(hi, Math.max(lo, Number(inp.value) * figureScale(k)));
    if ((set[k] ?? null) === v) return;
    pushUndo();
    if (v === null) delete set[k]; else { set[k] = v; inp.value = String(+(v / figureScale(k)).toFixed(6)); }
    if (Object.keys(set).length) p.targets = set; else delete p.targets;
    changed(); fill();
  });
  const open = (on) => {
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(on)); btn.classList.toggle('active', on);
    if (on) { mixOpen = false; paint(); $('#tg-homes', panel).focus({ preventScroll: true }); }
  };
  btn.onclick = () => open(panel.hidden);
  panel.addEventListener('click', (e) => { if (e.target.closest('#tg-close, [data-open-finder]')) { open(false); if (e.target.closest('#tg-close')) btn.focus(); } });
  panel.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { open(false); btn.focus(); } });
  // undo and redo change the targets too: the inputs follow, unless one is being typed in
  window.__targetsRefresh = () => {
    if (panel.hidden) return;
    const set = readTargets(state().project);
    for (const inp of $$('[data-tg]', panel)) if (inp !== document.activeElement) { const k = inp.dataset.tg; inp.value = k in set ? String(+(set[k] / figureScale(k)).toFixed(6)) : ''; }
    fill();
  };
  onLocaleChange(() => { if (!panel.hidden) paint(); });
  window.__targets = { open: () => open(true), close: () => open(false) };
}
