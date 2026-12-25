// T-064: Hotter years & city heat effect panel (#climate-shift-panel).
// Empty at start; no built-in forecasts; 1-step undo; RH constant moisture note shown explicitly.
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { loadTenYearSummary } from './sim/climate.js';
import {
  normalizeClimateShift,
  formatClimateShiftBadge,
  hasClimateShift,
} from './climate-shift.js';

function injectStyles() {
  if (document.getElementById('cs-styles')) return;
  const st = document.createElement('style');
  st.id = 'cs-styles';
  st.textContent = `
    #climate-shift-panel {
      position: fixed; top: 78px; right: 84px; width: min(370px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #climate-shift-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #climate-shift-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .cs-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .cs-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .cs-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    .cs-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .cs-input { padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .cs-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .cs-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .cs-badge { font-size: 11px; padding: 3px 8px; border-radius: 6px; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
  `;
  document.head.appendChild(st);
}

export function mountClimateShiftPanel({ S, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('climate-shift-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'climate-shift-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let tenYear = null; // { years, hottest, coolest }
  let loading10 = false;

  function setBtnPressed(on) {
    const b = document.getElementById('btool-climate-shift');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function currentDraft() {
    const c = S.project?.climateShift;
    return {
      warmerC: c?.warmerC > 0 ? String(c.warmerC) : '',
      cityHeatC: c?.cityHeatC > 0 ? String(c.cityHeatC) : '',
      source: c?.source || '',
      yearMode: c?.yearMode || 'default',
      year: c?.year || null,
    };
  }

  function renderPanel() {
    if (!panel) return;
    const d = currentDraft();
    const activeBadge = formatClimateShiftBadge(S.project?.climateShift);

    panel.innerHTML = `
      <div class="cs-head">
        <span style="flex:1">${H(tr('cs.title', 'Hotter climate & city heat'))}</span>
        <button class="cs-btn" id="cs-close" aria-label="${H(tr('cs.close', 'Close'))}">×</button>
      </div>
      <div class="cs-body">
        ${activeBadge ? `<div class="cs-badge" id="cs-active-badge">${H(tr('cs.active', 'Active'))}: <b>${H(activeBadge)}</b></div>` : ''}

        <div class="cs-card">
          <label style="font-weight:600">${H(tr('cs.warmer_label', 'Warmer climate (+°C, all hours, 0–8)'))}</label>
          <input class="cs-input" id="cs-warmer" type="number" step="0.5" min="0" max="8" placeholder="${H(tr('cs.empty_ph', 'Empty = today’s weather'))}" value="${H(d.warmerC)}">

          <label style="font-weight:600">${H(tr('cs.city_label', 'City heat (+°C, night only sunset–sunrise, 0–8)'))}</label>
          <input class="cs-input" id="cs-city" type="number" step="0.5" min="0" max="8" placeholder="${H(tr('cs.empty_ph', 'Empty = today’s weather'))}" value="${H(d.cityHeatC)}">

          <label style="font-weight:600">${H(tr('cs.source_label', 'Source / label (optional)'))}</label>
          <input class="cs-input" id="cs-source" type="text" maxlength="160" placeholder="${H(tr('cs.source_ph', 'e.g. Client brief 2050'))}" value="${H(d.source)}">

          <div style="font-size:11px;color:#475569">${H(tr('cs.rh_note', 'Relative humidity is adjusted to keep the water content of the air the same when temperature rises.'))}</div>
        </div>

        <div class="cs-card">
          <b>${H(tr('cs.year_title', 'Hot year / cool year (last 10 full years)'))}</b>
          <div class="cs-row">
            <select class="cs-input" id="cs-year-mode" style="flex:1">
              <option value="default" ${d.yearMode === 'default' ? 'selected' : ''}>${H(tr('cs.year_default', 'Default weather year'))}</option>
              <option value="hot" ${d.yearMode === 'hot' ? 'selected' : ''}>${H(tr('cs.year_hot', 'Hottest of last 10 years'))}${tenYear?.hottest ? ` (${tenYear.hottest.year}, ${N(tenYear.hottest.mean_t, 1)} °C)` : ''}</option>
              <option value="cool" ${d.yearMode === 'cool' ? 'selected' : ''}>${H(tr('cs.year_cool', 'Coolest of last 10 years'))}${tenYear?.coolest ? ` (${tenYear.coolest.year}, ${N(tenYear.coolest.mean_t, 1)} °C)` : ''}</option>
            </select>
            <button class="cs-btn" id="cs-load-10" ${loading10 ? 'disabled' : ''}>${H(loading10 ? tr('cs.loading', 'Loading…') : tr('cs.load_10', 'Check 10 years'))}</button>
          </div>
          ${tenYear ? `<div style="font-size:11px;color:#475569">${H(tr('cs.ten_summary', 'Hottest: {hy} ({ht} °C) · Coolest: {cy} ({ct} °C)', { hy: tenYear.hottest.year, ht: N(tenYear.hottest.mean_t, 1), cy: tenYear.coolest.year, ct: N(tenYear.coolest.mean_t, 1) }))}</div>` : ''}
        </div>

        <div class="cs-row">
          <button class="cs-btn primary" id="cs-apply" style="flex:1">${H(tr('cs.apply', 'Apply to studies'))}</button>
          <button class="cs-btn" id="cs-clear">${H(tr('cs.clear', 'Reset'))}</button>
        </div>
      </div>
    `;

    panel.querySelector('#cs-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setBtnPressed(false);
    };

    panel.querySelector('#cs-load-10').onclick = async () => {
      if (!S.project?.site?.origin) {
        toast?.(tr('cs.need_origin', 'Set the site on the map first.'));
        return;
      }
      loading10 = true;
      renderPanel();
      try {
        tenYear = await loadTenYearSummary(S.project.site.origin);
      } catch (err) {
        toast?.(err?.message || 'Could not load 10-year summary');
      } finally {
        loading10 = false;
        renderPanel();
      }
    };

    panel.querySelector('#cs-apply').onclick = async () => {
      try {
        const yearMode = panel.querySelector('#cs-year-mode').value;
        let pickedYear = null;
        if ((yearMode === 'hot' || yearMode === 'cool') && S.project?.site?.origin) {
          if (!tenYear) tenYear = await loadTenYearSummary(S.project.site.origin);
          pickedYear = yearMode === 'hot' ? tenYear?.hottest?.year : tenYear?.coolest?.year;
        }
        const cfg = normalizeClimateShift({
          warmerC: panel.querySelector('#cs-warmer').value,
          cityHeatC: panel.querySelector('#cs-city').value,
          source: panel.querySelector('#cs-source').value,
          yearMode,
          year: pickedYear,
        });
        pushUndo();
        if (cfg) S.project.climateShift = cfg;
        else delete S.project.climateShift;
        markDirty();
        commit?.();
        toast?.(cfg ? tr('cs.applied', 'Climate shift applied. Re-run energy or heat stress to update.') : tr('cs.cleared', 'Returned to today’s weather.'));
        renderPanel();
      } catch (err) {
        toast?.(err.message);
      }
    };

    panel.querySelector('#cs-clear').onclick = () => {
      if (!hasClimateShift(S.project?.climateShift)) return;
      pushUndo();
      delete S.project.climateShift;
      markDirty();
      commit?.();
      toast?.(tr('cs.cleared', 'Returned to today’s weather.'));
      renderPanel();
    };
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) renderPanel();
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      renderPanel();
    },
    refresh() {
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    isOpen: () => open,
  };
}
