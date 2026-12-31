// T-063: Monthly heat balance chart & table, "Try an idea" (with 1-step undo "Use this"),
// and free-running comfort by facade side. No A–G labels.
import { H, N } from './util.js';
import { tr } from './i18n.js';
import {
  MONTH_NAMES,
  ENERGY_IDEAS,
  evaluateEnergyIdeas,
  commitIdeaToProject,
} from './energy-ideas.js';
import { formatClimateShiftBadge } from './climate-shift.js';

function injectStyles() {
  if (document.getElementById('eb-styles')) return;
  const st = document.createElement('style');
  st.id = 'eb-styles';
  st.textContent = `
    #energy-balance-panel {
      position: fixed; top: 78px; right: 84px; width: min(440px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #energy-balance-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #energy-balance-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .eb-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .eb-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
    .eb-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    .eb-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .eb-btn { padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .eb-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .eb-input { padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 68px; background: #fff; color: #0f172a; }
    .eb-tbl { width: 100%; border-collapse: collapse; font-size: 11px; }
    .eb-tbl th, .eb-tbl td { padding: 3px 4px; border-bottom: 1px solid #e2e8f0; text-align: end; }
    .eb-tbl th:first-child, .eb-tbl td:first-child { text-align: start; }
    .eb-badge { font-size: 10px; padding: 1px 5px; border-radius: 999px; background: #e2e8f0; color: #334155; }
  `;
  document.head.appendChild(st);
}

function monthlyChartSvg(monthly) {
  if (!monthly?.length) return '';
  const W = 380, Hh = 128, padL = 26, padB = 18, padT = 8, plotW = W - padL - 6, plotH = Hh - padB - padT;
  const maxVal = Math.max(1, ...monthly.map((m) => Math.max(m.cooling, Math.max(0, m.solar) + Math.max(0, m.internal) + Math.max(0, m.envelope) + Math.max(0, m.ventilation))));
  const bw = plotW / 12;
  const yOf = (v) => padT + plotH * (1 - Math.max(0, v) / maxVal);
  const bars = monthly.map((m, i) => {
    const x = padL + i * bw + 2;
    const wGain = Math.max(3, (bw - 6) * 0.55);
    const wCool = Math.max(2, (bw - 6) * 0.35);
    let yAcc = padT + plotH;
    const parts = [
      [Math.max(0, m.solar), '#f59e0b'],
      [Math.max(0, m.internal), '#8b5cf6'],
      [Math.max(0, m.envelope), '#ef4444'],
      [Math.max(0, m.ventilation), '#06b6d4'],
    ];
    const rects = parts.map(([v, col]) => {
      const h = (v / maxVal) * plotH;
      yAcc -= h;
      return h > 0.3 ? `<rect x="${x.toFixed(1)}" y="${yAcc.toFixed(1)}" width="${wGain.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}"/>` : '';
    }).join('');
    const hCool = (Math.max(0, m.cooling) / maxVal) * plotH;
    const yCool = padT + plotH - hCool;
    return `${rects}<rect x="${(x + wGain + 1).toFixed(1)}" y="${yCool.toFixed(1)}" width="${wCool.toFixed(1)}" height="${hCool.toFixed(1)}" fill="#0f4c4a"/>
      <text x="${(x + (bw - 4) / 2).toFixed(1)}" y="${Hh - 4}" text-anchor="middle" font-size="9" fill="#64748b">${MONTH_NAMES[i][0]}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${Hh}" style="width:100%;height:auto;display:block" aria-label="${H(tr('eb.chart_label', 'Monthly heat balance chart'))}">
    <line x1="${padL}" y1="${padT + plotH}" x2="${W - 4}" y2="${padT + plotH}" stroke="#cbd5e1"/>
    <text x="${padL - 3}" y="${padT + 8}" text-anchor="end" font-size="9" fill="#64748b">${Math.round(maxVal)}</text>
    <text x="${padL - 3}" y="${padT + plotH}" text-anchor="end" font-size="9" fill="#64748b">0</text>
    ${bars}
  </svg>
  <div class="eb-row" style="font-size:10px;color:#475569">
    <span><b style="color:#f59e0b">■</b> ${H(tr('eb.leg_solar', 'Sun'))}</span>
    <span><b style="color:#8b5cf6">■</b> ${H(tr('eb.leg_internal', 'People & equip.'))}</span>
    <span><b style="color:#ef4444">■</b> ${H(tr('eb.leg_env', 'Walls & roof'))}</span>
    <span><b style="color:#06b6d4">■</b> ${H(tr('eb.leg_vent', 'Fresh air'))}</span>
    <span><b style="color:#0f4c4a">■</b> ${H(tr('eb.leg_cool', 'Cooling'))}</span>
  </div>`;
}

export function mountEnergyBalancePanel({ S, getEnergyInputs, runEnergyStudy, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('energy-balance-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'energy-balance-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let comfortLimitC = 28;
  let ideaOverrides = {};
  let evalCache = null; // { hash, comfortLimitC, data }
  let busy = false;

  function setBtnPressed(on) {
    const b = document.getElementById('btool-energy-balance');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  async function recompute() {
    if (busy) return;
    busy = true;
    renderPanel();
    try {
      const inp = await getEnergyInputs();
      if (!inp || !inp.masses?.length) {
        toast?.(tr('eb.no_masses', 'Add a building first to run the energy balance.'));
        busy = false;
        renderPanel();
        return;
      }
      const data = evaluateEnergyIdeas(inp.masses, inp.clim, inp.project || S.project, inp.lat, {
        overrides: ideaOverrides,
        comfortLimitC,
      });
      evalCache = { hash: S.hash, comfortLimitC, data };
    } catch (err) {
      toast?.(err?.message || 'Energy balance failed');
    } finally {
      busy = false;
      renderPanel();
    }
  }

  function renderPanel() {
    if (!panel) return;
    const stale = evalCache && evalCache.hash !== S.hash;
    const base = evalCache?.data?.baseline || null;
    const ideas = evalCache?.data?.ideas || null;

    const monthlySum = base?.monthly ? base.monthly.reduce((a, m) => ({
      solar: a.solar + m.solar,
      envelope: a.envelope + m.envelope,
      internal: a.internal + m.internal,
      ventilation: a.ventilation + m.ventilation,
      cooling: a.cooling + m.cooling,
    }), { solar: 0, envelope: 0, internal: 0, ventilation: 0, cooling: 0 }) : null;

    panel.innerHTML = `
      <div class="eb-head">
        <span style="flex:1">${H(tr('eb.title', 'Heat balance & energy ideas'))}</span>
        <button class="eb-btn" id="eb-close" aria-label="${H(tr('eb.close', 'Close'))}">×</button>
      </div>
      <div class="eb-body">
        <div class="eb-row">
          <button class="eb-btn primary" id="eb-run" style="flex:1" ${busy ? 'disabled' : ''}>${H(busy ? tr('eb.running', 'Calculating…') : tr('eb.run', 'Run heat balance & ideas'))}</button>
          ${stale ? `<span class="eb-badge" style="background:#fef3c7;color:#92400e">${H(tr('eb.stale', 'Design changed'))}</span>` : ''}
        </div>

        ${base ? `
          <div class="eb-card" id="eb-summary">
            <div class="eb-row" style="justify-content:space-between">
              <span>${H(tr('eb.cooling_yr', 'Annual cooling'))}: <b>${N(base.cooling, 1)} kWh/m²</b></span>
              <span>${H(tr('eb.peak_cool', 'Peak cooling'))}: <b>${N(base.peakCooling, 1)} W/m²</b></span>
            </div>
            ${formatClimateShiftBadge(S.project?.climateShift) ? `<div style="font-size:11px;color:#92400e;background:#fef3c7;padding:2px 6px;border-radius:4px" id="eb-climate-badge">${H(formatClimateShiftBadge(S.project?.climateShift))}</div>` : ''}
            <div style="font-size:11px;color:#64748b">${H(tr('eb.no_grade_note', 'Values in kWh/m²/yr compared to your present design (no official A–G rating).'))}</div>
          </div>

          <div class="eb-card" id="eb-monthly-card">
            <b>${H(tr('eb.monthly_title', 'Monthly heat balance (kWh/m²)'))}</b>
            ${monthlyChartSvg(base.monthly)}
            <details>
              <summary style="cursor:pointer;font-weight:600;color:#334155">${H(tr('eb.monthly_table', 'Monthly table'))}</summary>
              <table class="eb-tbl" id="eb-monthly-table">
                <thead><tr>
                  <th>${H(tr('eb.col_mo', 'Mo'))}</th>
                  <th>${H(tr('eb.col_sun', 'Sun'))}</th>
                  <th>${H(tr('eb.col_env', 'Walls'))}</th>
                  <th>${H(tr('eb.col_int', 'Int.'))}</th>
                  <th>${H(tr('eb.col_vent', 'Air'))}</th>
                  <th>${H(tr('eb.col_cool', 'Cool'))}</th>
                </tr></thead>
                <tbody>
                  ${base.monthly.map((m) => `<tr>
                    <td>${MONTH_NAMES[m.month - 1]}</td>
                    <td>${N(m.solar, 1)}</td>
                    <td>${N(m.envelope, 1)}</td>
                    <td>${N(m.internal, 1)}</td>
                    <td>${N(m.ventilation, 1)}</td>
                    <td><b>${N(m.cooling, 1)}</b></td>
                  </tr>`).join('')}
                  <tr style="font-weight:700;background:#f1f5f9">
                    <td>${H(tr('eb.col_year', 'Year'))}</td>
                    <td>${N(monthlySum.solar, 1)}</td>
                    <td>${N(monthlySum.envelope, 1)}</td>
                    <td>${N(monthlySum.internal, 1)}</td>
                    <td>${N(monthlySum.ventilation, 1)}</td>
                    <td>${N(monthlySum.cooling, 1)}</td>
                  </tr>
                </tbody>
              </table>
            </details>
          </div>

          <div class="eb-card" id="eb-ideas-card">
            <b>${H(tr('eb.ideas_title', 'Try an idea'))}</b>
            <div style="font-size:11px;color:#64748b">${H(tr('eb.ideas_note', 'Each starting value is an editable assumption.'))}</div>
            ${ideas.map((id) => {
              const cls = id.deltaKwh < -0.05 ? '#166534' : id.deltaKwh > 0.05 ? '#b91c1c' : '#475569';
              const sign = id.deltaKwh > 0 ? '+' : '';
              return `
                <div style="border-top:1px solid #e2e8f0;padding-top:6px;display:grid;gap:4px" data-idea-row="${H(id.id)}">
                  <div class="eb-row" style="justify-content:space-between">
                    <span><b>${H(tr(id.labelKey, id.label))}</b> <span class="eb-badge">${H(tr('eb.assumption', 'assumption'))}</span></span>
                    <div class="eb-row">
                      <input class="eb-input" type="number" step="${id.step}" min="${id.min}" max="${id.max}" data-idea-val="${H(id.id)}" value="${id.value}" aria-label="${H(id.label)}">
                      <span style="font-size:11px;color:#64748b">${H(id.unit)}</span>
                    </div>
                  </div>
                  <div class="eb-row" style="justify-content:space-between">
                    ${id.applies === false ? `<span style="color:#92400e">${H(tr('eb.idea_facade', 'Not possible here: the windows come from the facade design. Change them there.'))}</span>` : `<span style="color:${cls}">${sign}${N(id.deltaKwh, 1)} kWh/m² (${sign}${N(id.deltaPct, 1)}%) · ${H(tr('eb.peak_short', 'Peak'))} ${id.deltaPeak > 0 ? '+' : ''}${N(id.deltaPeak, 1)} W/m²${id.partly ? ` · ${H(tr('eb.idea_partly', 'only buildings without a facade design'))}` : ''}</span>`}
                    <button class="eb-btn" data-idea-use="${H(id.id)}" ${id.applies === false ? 'disabled' : ''}>${H(tr('eb.use_this', 'Use this'))}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>

          <div class="eb-card" id="eb-comfort-card">
            <div class="eb-row" style="justify-content:space-between">
              <b>${H(tr('eb.comfort_title', 'Comfort without cooling (by side)'))}</b>
              <label class="eb-row" style="font-size:11px">
                <span>${H(tr('eb.above_temp', 'Above °C'))}</span>
                <input class="eb-input" id="eb-temp-limit" type="number" step="0.5" min="18" max="45" value="${comfortLimitC}" style="width:54px">
              </label>
            </div>
            <table class="eb-tbl" id="eb-comfort-table">
              <thead><tr>
                <th>${H(tr('eb.col_side', 'Side'))}</th>
                <th>${H(tr('eb.col_hours', 'Hours above'))}</th>
                <th>${H(tr('eb.col_hottest', 'Hottest month'))}</th>
              </tr></thead>
              <tbody>
                ${(base.comfortBySide || []).map((c) => `<tr>
                  <td><b>${H(c.side)}</b></td>
                  <td>${c.hoursAbove} h</td>
                  <td>${MONTH_NAMES[c.hottestMonth - 1]} (${c.hottestMonthHours} h)</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="eb-card">${H(tr('eb.empty_hint', 'Run the heat balance to see monthly gains vs. cooling, test design ideas, and check free-running comfort by facade side.'))}</div>`}
      </div>
    `;

    panel.querySelector('#eb-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setBtnPressed(false);
    };
    panel.querySelector('#eb-run').onclick = () => recompute();

    const tempInp = panel.querySelector('#eb-temp-limit');
    if (tempInp) {
      tempInp.onchange = () => {
        const v = parseFloat(tempInp.value);
        if (Number.isFinite(v) && v >= 18 && v <= 45) {
          comfortLimitC = v;
          recompute();
        }
      };
    }

    panel.querySelectorAll('[data-idea-val]').forEach((inp) => {
      inp.onchange = () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v)) {
          ideaOverrides[inp.dataset.ideaVal] = v;
          recompute();
        }
      };
    });

    panel.querySelectorAll('[data-idea-use]').forEach((btn) => {
      btn.onclick = () => {
        const idea = ENERGY_IDEAS.find((x) => x.id === btn.dataset.ideaUse);
        if (!idea) return;
        const val = ideaOverrides[idea.id] !== undefined ? ideaOverrides[idea.id] : idea.assumption;
        pushUndo();
        commitIdeaToProject(S.project, idea, val, S.project.alternatives?.find((a) => a.id === S.altId) || null);
        if (S.analysis.energy) S.analysis.energy.hash = 'changed';
        markDirty();
        commit?.();
        toast?.(tr('eb.applied', 'Applied "{name}" ({val}). Undo with Ctrl+Z.', { name: tr(idea.labelKey, idea.label), val }));
        recompute();
      };
    });
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { renderPanel(); if (!evalCache || evalCache.hash !== S.hash) recompute(); }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      renderPanel();
      if (!evalCache || evalCache.hash !== S.hash) recompute();
    },
    refresh() {
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    isOpen: () => open,
  };
}
