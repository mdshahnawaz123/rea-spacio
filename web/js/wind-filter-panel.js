// T-065: Wind comfort filters panel (8/12/16 directions, season/time/speed/temp filters,
// ready presets, filtered wind rose, "Ask a point" on ground, and 2D flat-calculation notice).
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { loadClimate } from './sim/climate.js';
import {
  WIND_SECTOR_OPTIONS,
  WIND_PRESETS,
  MIN_FAIR_HOURS,
  normalizeWindFilter,
  filteredWindRose,
  askWindPoint,
} from './wind-filters.js';

const MONTHS_SHORT = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function injectStyles() {
  if (document.getElementById('wf-styles')) return;
  const st = document.createElement('style');
  st.id = 'wf-styles';
  st.textContent = `
    #wind-filter-panel {
      position: fixed; top: 78px; right: 84px; width: min(390px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #wind-filter-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #wind-filter-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .wf-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .wf-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .wf-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    .wf-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .wf-btn { padding: 5px 9px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .wf-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .wf-btn.active { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .wf-input { padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 64px; background: #fff; color: #0f172a; }
    .wf-mo { padding: 3px 5px; font-size: 11px; border-radius: 4px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; }
    .wf-mo.on { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .wf-warn { background: #fef3c7; border: 1px solid #fde68a; color: #92400e; border-radius: 6px; padding: 6px 8px; font-size: 12px; }
    .wf-note { background: #f1f5f9; border: 1px solid #cbd5e1; color: #334155; border-radius: 6px; padding: 6px 8px; font-size: 11px; }
  `;
  document.head.appendChild(st);
}

function roseSvg(rose) {
  if (!rose?.sectors?.length) return '';
  const cx = 64, cy = 64, R = 48;
  const maxF = Math.max(0.05, ...rose.sectors.map((s) => s.freq));
  const step = (2 * Math.PI) / rose.sectors.length;
  const wedges = rose.sectors.map((s) => {
    const r = (s.freq / maxF) * R;
    if (r < 1) return '';
    const a0 = ((s.dir - 90) * Math.PI) / 180 - step * 0.42;
    const a1 = ((s.dir - 90) * Math.PI) / 180 + step * 0.42;
    const x1 = cx + r * Math.cos(a0), y1 = cy + r * Math.sin(a0);
    const x2 = cx + r * Math.cos(a1), y2 = cy + r * Math.sin(a1);
    return `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${r.toFixed(1)},${r.toFixed(1)} 0 0,1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="#0f4c4a" fill-opacity="0.72"/>`;
  }).join('');
  return `<svg viewBox="0 0 128 128" style="width:110px;height:110px;flex-shrink:0" aria-label="${H(tr('wf.rose_label', 'Filtered wind rose'))}">
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#cbd5e1"/>
    <circle cx="${cx}" cy="${cy}" r="${R / 2}" fill="none" stroke="#e2e8f0"/>
    ${wedges}
    <text x="${cx}" y="11" text-anchor="middle" font-size="9" fill="#475569">N</text>
    <text x="${cx}" y="124" text-anchor="middle" font-size="9" fill="#475569">S</text>
    <text x="120" y="${cy + 3}" text-anchor="middle" font-size="9" fill="#475569">E</text>
    <text x="8" y="${cy + 3}" text-anchor="middle" font-size="9" fill="#475569">W</text>
  </svg>`;
}

export function mountWindFilterPanel({ S, scene, runWindStudy, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('wind-filter-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'wind-filter-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let askMode = false;
  let askResult = null;
  let climCache = null;
  let rosePreview = null;
  let pinGroup = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function setBtnPressed(on) {
    const b = document.getElementById('btool-wind-filter');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function clearPin() {
    if (!pinGroup) return;
    pinGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    scene?.scene?.remove(pinGroup);
    pinGroup = null;
    if (scene) scene.need = true;
  }

  function showPin(x, y) {
    clearPin();
    if (!scene?.scene) return;
    const g = new THREE.Group();
    g.name = 'gWindAskPin';
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f4c4a, roughness: 0.5 })
    );
    mesh.position.set(x, 1.1, -y);
    g.add(mesh);
    pinGroup = g;
    scene.scene.add(g);
    scene.need = true;
  }

  function currentFilter() {
    const f = S.project?.windFilter;
    return {
      sectors: f?.sectors || 8,
      months: f?.months?.length ? [...f.months] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      hourStart: f?.hourStart ?? 0,
      hourEnd: f?.hourEnd ?? 23,
      minWs: f?.minWs ?? '',
      maxWs: f?.maxWs ?? '',
      minT: f?.minT ?? '',
      maxT: f?.maxT ?? '',
      comfortSpeed: f?.comfortSpeed ?? 4.0,
    };
  }

  function saveFilter(nextRaw) {
    try {
      const norm = normalizeWindFilter(nextRaw);
      pushUndo();
      if (norm) S.project.windFilter = norm;
      else delete S.project.windFilter;
      if (S.analysis.wind) S.analysis.wind.hash = 'changed';
      markDirty();
      commit?.();
      if (climCache) rosePreview = filteredWindRose(climCache, S.project.windFilter);
      renderPanel();
    } catch (err) {
      toast?.(err.message);
    }
  }

  async function ensureClimatePreview() {
    if (!S.project?.site?.origin) return;
    try {
      climCache = await loadClimate(S.project.site.origin);
      rosePreview = filteredWindRose(climCache, S.project.windFilter);
      renderPanel();
    } catch (_) {}
  }

  function inspectGroundPoint(x, y) {
    const wRes = S.analysis?.wind?.alt === S.altId ? S.analysis.wind.result : null;
    if (!wRes?.dirs || !wRes?.grids || !wRes?.rose) {
      toast?.(tr('wf.run_first', 'Run the wind comfort study first before asking a point.'));
      return null;
    }
    const f = currentFilter();
    askResult = { x, y, ...askWindPoint(x, y, wRes.dirs, wRes.grids, wRes.rose, Number(f.comfortSpeed) || 4.0) };
    showPin(x, y);
    renderPanel();
    return askResult;
  }

  if (scene?.canvas) {
    scene.canvas.addEventListener('pointerdown', (e) => {
      if (!askMode || e.button !== 0 || !scene?.cam) return;
      const rect = scene.canvas.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, scene.cam);
      const pt = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(groundPlane, pt)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      askMode = false;
      inspectGroundPoint(pt.x, -pt.z);
    }, true);
  }

  function renderPanel() {
    if (!panel) return;
    const f = currentFilter();
    const wRes = S.analysis?.wind?.alt === S.altId ? S.analysis.wind.result : null;
    const activeRose = rosePreview || wRes?.rose || null;

    panel.innerHTML = `
      <div class="wf-head">
        <span style="flex:1">${H(tr('wf.title', 'Wind comfort filters'))}</span>
        <button class="wf-btn" id="wf-close" aria-label="${H(tr('wf.close', 'Close'))}">×</button>
      </div>
      <div class="wf-body">
        <div class="wf-note" id="wf-limit-note">${H(tr('wf.limit_note', 'Flat 2D calculation at walking height (1.5 m). Does not show wind coming down tall facades.'))}</div>

        <div class="wf-card">
          <div class="wf-row" style="justify-content:space-between">
            <b>${H(tr('wf.directions', 'Wind directions'))}</b>
            <div class="wf-row">
              ${WIND_SECTOR_OPTIONS.map((n) => `<button class="wf-btn ${f.sectors === n ? 'active' : ''}" data-wf-sec="${n}">${n}</button>`).join('')}
            </div>
          </div>

          <div class="wf-row">
            <button class="wf-btn" data-wf-preset="year">${H(tr('wf.preset_year', 'Whole year'))}</button>
            <button class="wf-btn" data-wf-preset="winter_evenings">${H(tr('wf.preset_winter', 'Winter evenings'))}</button>
            <button class="wf-btn" data-wf-preset="summer">${H(tr('wf.preset_summer', 'Summer'))}</button>
          </div>

          <div>
            <div style="font-weight:600;margin-bottom:4px">${H(tr('wf.months', 'Months'))}</div>
            <div class="wf-row" style="gap:3px">
              ${MONTHS_SHORT.map((lbl, idx) => {
                const mo = idx + 1;
                const on = f.months.includes(mo);
                return `<button class="wf-mo ${on ? 'on' : ''}" data-wf-mo="${mo}">${lbl}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="wf-row">
            <label>${H(tr('wf.hours', 'Hours'))}:
              <input class="wf-input" id="wf-h0" type="number" min="0" max="23" value="${f.hourStart}" style="width:48px"> –
              <input class="wf-input" id="wf-h1" type="number" min="0" max="23" value="${f.hourEnd}" style="width:48px">
            </label>
          </div>

          <div class="wf-row">
            <label>${H(tr('wf.ws_range', 'Wind (m/s)'))}:
              <input class="wf-input" id="wf-ws0" type="number" step="0.5" min="0" max="60" placeholder="min" value="${H(String(f.minWs))}"> –
              <input class="wf-input" id="wf-ws1" type="number" step="0.5" min="0" max="60" placeholder="max" value="${H(String(f.maxWs))}">
            </label>
          </div>

          <div class="wf-row">
            <label>${H(tr('wf.t_range', 'Air temp (°C)'))}:
              <input class="wf-input" id="wf-t0" type="number" step="1" min="-50" max="65" placeholder="min" value="${H(String(f.minT))}"> –
              <input class="wf-input" id="wf-t1" type="number" step="1" min="-50" max="65" placeholder="max" value="${H(String(f.maxT))}">
            </label>
          </div>
        </div>

        ${activeRose ? `
          <div class="wf-card" id="wf-rose-card">
            <div class="wf-row">
              ${roseSvg(activeRose)}
              <div style="flex:1;display:grid;gap:4px">
                <b>${H(tr('wf.matching_hours', '{n} hours pass filter', { n: activeRose.hours }))}</b>
                <span style="color:#475569">${H(tr('wf.mean_ws', 'Mean wind: {u} m/s', { u: N(activeRose.mean, 1) }))}</span>
                <span style="color:#475569">${H(tr('wf.dir_sum', '{k} directions (100% total)', { k: activeRose.sectorCount }))}</span>
              </div>
            </div>
            ${activeRose.tooFewHours ? `<div class="wf-warn" id="wf-too-few">${H(tr('wf.too_few', 'Too few hours for a fair result (under {n} hours).', { n: MIN_FAIR_HOURS }))}</div>` : ''}
          </div>
        ` : ''}

        <div class="wf-row">
          <button class="wf-btn primary" id="wf-run" style="flex:1">${H(tr('wf.run', 'Run wind comfort'))}</button>
          <button class="wf-btn ${askMode ? 'active' : ''}" id="wf-ask">${H(tr('wf.ask_point', 'Ask a point'))}</button>
        </div>

        <div class="wf-row" style="font-size:12px">
          <label>${H(tr('wf.comfort_speed', 'Comfort speed (m/s)'))}:
            <input class="wf-input" id="wf-cspeed" type="number" step="0.5" min="0.5" max="25" value="${f.comfortSpeed}">
          </label>
        </div>

        ${askResult ? `
          <div class="wf-card" id="wf-ask-result">
            ${askResult.blocked
              ? `<div>${H(tr('wf.inside_building', 'Clicked point is inside a building footprint.'))}</div>`
              : `<b>${H(tr('wf.exceed_total', 'Above {v} m/s: {p}% of filtered hours', { v: N(askResult.comfortSpeed, 1), p: N(askResult.totalExceedPct, 1) }))}</b>
                ${askResult.byDirection.slice(0, 6).map((d) => `
                  <div class="wf-row"><span style="flex:1">${d.dir}° (${N(d.freqPct, 0)}% of wind)</span><span>×${N(d.ratio, 2)}</span><b>${N(d.contribPct, 1)}%</b></div>
                `).join('')}`}
          </div>
        ` : ''}
      </div>
    `;

    panel.querySelector('#wf-close').onclick = () => {
      open = false;
      askMode = false;
      panel.style.display = 'none';
      clearPin();
      setBtnPressed(false);
    };

    const readInputs = (patch = {}) => ({
      ...f,
      hourStart: parseInt(panel.querySelector('#wf-h0').value, 10) || 0,
      hourEnd: parseInt(panel.querySelector('#wf-h1').value, 10) || 23,
      minWs: panel.querySelector('#wf-ws0').value,
      maxWs: panel.querySelector('#wf-ws1').value,
      minT: panel.querySelector('#wf-t0').value,
      maxT: panel.querySelector('#wf-t1').value,
      comfortSpeed: panel.querySelector('#wf-cspeed').value,
      ...patch,
    });

    panel.querySelectorAll('[data-wf-sec]').forEach((b) => {
      b.onclick = () => saveFilter(readInputs({ sectors: Number(b.dataset.wfSec) }));
    });
    panel.querySelectorAll('[data-wf-preset]').forEach((b) => {
      b.onclick = () => {
        const p = WIND_PRESETS[b.dataset.wfPreset];
        if (!p) return;
        saveFilter(readInputs({ months: [...p.months], hourStart: p.hourStart, hourEnd: p.hourEnd, minWs: '', maxWs: '', minT: '', maxT: '' }));
      };
    });
    panel.querySelectorAll('[data-wf-mo]').forEach((b) => {
      b.onclick = () => {
        const mo = Number(b.dataset.wfMo);
        const set = new Set(f.months);
        if (set.has(mo) && set.size > 1) set.delete(mo);
        else set.add(mo);
        saveFilter(readInputs({ months: [...set].sort((a, b) => a - b) }));
      };
    });
    ['#wf-h0', '#wf-h1', '#wf-ws0', '#wf-ws1', '#wf-t0', '#wf-t1', '#wf-cspeed'].forEach((sel) => {
      const el = panel.querySelector(sel);
      if (el) el.onchange = () => saveFilter(readInputs());
    });
    panel.querySelector('#wf-run').onclick = async () => { await runWindStudy?.(); renderPanel(); };
    panel.querySelector('#wf-ask').onclick = () => {
      askMode = !askMode;
      renderPanel();
      if (askMode) toast?.(tr('wf.ask_hint', 'Click any open ground point to see wind exceedance by direction.'));
    };
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { renderPanel(); ensureClimatePreview(); }
      else { askMode = false; clearPin(); }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      renderPanel();
      ensureClimatePreview();
    },
    refresh() {
      if (open && !panel.contains(document.activeElement)) {
        if (climCache) rosePreview = filteredWindRose(climCache, S.project.windFilter);
        renderPanel();
      }
    },
    inspectPointForTest(x, y) {
      return inspectGroundPoint(x, y);
    },
    isOpen: () => open,
  };
}
