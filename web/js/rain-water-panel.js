// T-059: Rain water collection panel & 3D pooled-depth + flow-direction overlay.
// Honest limits always visible; flat ground draws nothing; never used in checks/cost/reports.
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import {
  RUNOFF_ASSUMPTIONS,
  RAIN_HONEST_LIMIT,
  RAIN_FLAT_MESSAGE,
} from './rain-water.js';
import {
  BARE_GROUND_RUNOFF_DEFAULT,
  computeRainStorageStudy,
} from './rain-storage.js';

const DEPTH_BANDS = [
  { min: 0.005, max: 0.05, color: 0x7dd3fc, css: '#7dd3fc', label: '0.5–5 cm' },
  { min: 0.05,  max: 0.15, color: 0x0ea5e9, css: '#0ea5e9', label: '5–15 cm' },
  { min: 0.15,  max: 0.30, color: 0x1d4ed8, css: '#1d4ed8', label: '15–30 cm' },
  { min: 0.30,  max: Infinity, color: 0x312e81, css: '#312e81', label: '> 30 cm' },
];

const SURFACE_KEYS = [
  ['paving', 'Paving'],
  ['road', 'Road'],
  ['roof', 'Roof'],
  ['gravel', 'Gravel'],
  ['lawn', 'Lawn'],
  ['planting', 'Planting'],
];

function injectStyles() {
  if (document.getElementById('rw-styles')) return;
  const st = document.createElement('style');
  st.id = 'rw-styles';
  st.textContent = `
    #rain-panel {
      position: fixed; top: 78px; right: 84px; width: min(370px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 116;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #rain-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #rain-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .rw-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .rw-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .rw-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .rw-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .rw-input { padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .rw-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .rw-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .rw-note { font-size: 11.5px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; }
    .rw-warn { font-size: 12px; color: #92400e; background: #fef3c7; border: 1px solid #fde68a; border-radius: 6px; padding: 7px 9px; }
    .rw-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 4px; font-size: 12px; }
    .rw-legend { display: flex; gap: 8px; flex-wrap: wrap; font-size: 11px; align-items: center; }
    .rw-swatch { display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-inline-end: 4px; vertical-align: -1px; }
  `;
  document.head.appendChild(st);
}

export function mountRainWater({ S, scene, toast }) {
  injectStyles();

  let panel = document.getElementById('rain-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'rain-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let busy = false;
  let rainMmStr = ''; // Empty at start — never a built-in storm value
  let eventLabel = '';
  let bareRunoff = BARE_GROUND_RUNOFF_DEFAULT.value;
  let allowedLeavingStr = ''; // Empty at start — no built-in authority limit
  let tankDepthStr = '2'; // Editable tank depth assumption (m)
  const thresholdsM = {}; // id -> threshold height in metres (default 0, assumption)
  const runoff = Object.fromEntries(Object.entries(RUNOFF_ASSUMPTIONS).map(([k, v]) => [k, v.value]));
  let lastRes = null;
  let lastStudy = null;
  let ranFor = '';         // the design the result belongs to
  let overlayGroup = null;

  function setBtnPressed(on) {
    const b = document.getElementById('btool-rain');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function clearOverlay() {
    if (!overlayGroup) return;
    overlayGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    scene?.scene?.remove(overlayGroup);
    overlayGroup = null;
    if (scene) scene.need = true;
  }

  function drawOverlay(res) {
    clearOverlay();
    if (!res || res.flat || !scene?.scene) return;
    const g = new THREE.Group();
    g.name = 'gRainWater';
    const platform = Number.isFinite(S.D?.platform) ? S.D.platform : 0;

    // 1. Pooled depth cells grouped by the 4 clear colour bands (one merged BufferGeometry per band)
    for (const band of DEPTH_BANDS) {
      const verts = [];
      const half = res.dx * 0.5;
      for (let j = 0; j < res.ny; j++) {
        const cy = res.y0 + (j + 0.5) * res.dx;
        for (let i = 0; i < res.nx; i++) {
          const idx = j * res.nx + i;
          const d = res.depth[idx];
          if (!(d >= band.min && d < band.max)) continue;
          const cx = res.x0 + (i + 0.5) * res.dx;
          const wy = Math.max(0.08, (res.z[idx] - platform) + Math.min(d, 0.25) + 0.06);
          const x0 = cx - half, x1 = cx + half, z0 = -(cy - half), z1 = -(cy + half);
          verts.push(x0, wy, z0, x1, wy, z0, x1, wy, z1, x0, wy, z0, x1, wy, z1, x0, wy, z1);
        }
      }
      if (verts.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        const mat = new THREE.MeshBasicMaterial({ color: band.color, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 12;
        g.add(mesh);
      }
    }

    // 2. Flow direction arrows (LineSegments)
    if (res.arrows?.length) {
      const segs = [];
      const arrowLen = Math.max(1.8, res.dx * 2.2);
      for (const a of res.arrows) {
        const wy = Math.max(0.14, (a.z - platform) + 0.14);
        const x1 = a.x + a.dx * arrowLen, y1 = a.y + a.dy * arrowLen;
        segs.push(a.x, wy, -a.y, x1, wy, -y1);
        // Tiny arrowhead wings
        const lx = x1 - (a.dx * 0.35 - a.dy * 0.25) * arrowLen;
        const ly = y1 - (a.dy * 0.35 + a.dx * 0.25) * arrowLen;
        const rx = x1 - (a.dx * 0.35 + a.dy * 0.25) * arrowLen;
        const ry = y1 - (a.dy * 0.35 - a.dx * 0.25) * arrowLen;
        segs.push(x1, wy, -y1, lx, wy, -ly, x1, wy, -y1, rx, wy, -ry);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.65 });
      g.add(new THREE.LineSegments(geo, mat));
    }

    overlayGroup = g;
    scene.scene.add(g);
    scene.need = true;
  }

  async function runStudy() {
    const mm = parseFloat(rainMmStr);
    if (!Number.isFinite(mm) || mm <= 0) {
      toast?.(tr('rain.enter_mm', 'Enter a rain depth in mm first.'));
      return;
    }
    busy = true;
    ranFor = S.hash;
    const study = computeRainStorageStudy(S.project, S.D, {
      rainMm: mm,
      runoff,
      bareRunoff,
      allowedLeavingM3: allowedLeavingStr.trim() === '' ? null : parseFloat(allowedLeavingStr),
      tankDepthM: tankDepthStr.trim() === '' ? null : parseFloat(tankDepthStr),
      thresholdsM,
      maxCells: 100,
    });
    lastStudy = study;
    if (study.flat) {
      lastRes = { flat: true, message: tr('rain.flat_ground', RAIN_FLAT_MESSAGE), wetAccess: [] };
      clearOverlay();
    } else {
      lastRes = study.after;
      drawOverlay(study.after);
    }
    busy = false;
    renderPanel();
  }

  function renderPanel() {
    if (!panel) return;
    const hasTerrain = !!(S.D?.gradedTerrain || S.project?.site?.terrain);
    const flatBanner = !hasTerrain || lastRes?.flat
      ? `<div class="rw-warn" id="rw-flat-msg">${H(tr('rain.flat_ground', RAIN_FLAT_MESSAGE))}</div>`
      : '';

    let resHtml = '';
    if (lastStudy) {
      const st = lastStudy;
      const fmtDelta = (v) => `${v >= 0 ? '+' : ''}${N(v, 1)} m³`;
      const beforeAfterHtml = `
        <div class="rw-card" id="rw-before-after">
          <b>${H(tr('rain.before_after', 'Before (bare ground) vs. Design'))}</b>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.pooled', 'Water that pools'))}</span><span>${N(st.before.pooledM3, 1)} → <b>${N(st.after.pooledM3, 1)} m³</b> (${H(fmtDelta(st.delta.pooledM3))})</span></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.leaving', 'Water leaving plot'))}</span><span>${N(st.before.leavingM3, 1)} → <b>${N(st.after.leavingM3, 1)} m³</b> (${H(fmtDelta(st.delta.leavingM3))})</span></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.kept', 'Kept by surfaces'))}</span><span>${N(st.before.keptM3, 1)} → <b>${N(st.after.keptM3, 1)} m³</b> (${H(fmtDelta(st.delta.keptM3))})</span></div>
        </div>`;

      const storageHtml = `
        <div class="rw-card" id="rw-storage-card">
          <b>${H(tr('rain.storage_title', 'Storage size'))}</b>
          ${st.storage.storageM3 != null
            ? `<div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.storage_needed', 'Storage needed'))}</span><b style="color:#0f4c4a">${N(st.storage.storageM3, 1)} m³</b></div>
               ${st.storage.tankAreaM2 != null ? `<div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.tank_area', 'Tank area at {d} m depth', { d: N(st.storage.tankDepthM, 1) }))}</span><b>${N(st.storage.tankAreaM2, 1)} m²</b></div>` : ''}`
            : `<div style="color:#64748b">${H(tr('rain.storage_prompt', 'Type the most water allowed to leave the plot (m³) above to size storage.'))}</div>`}
        </div>`;

      const doorStatusText = (d) => {
        if (d.status === 'comes_in') return `${tr('rain.status_in', 'water comes in')} (${N(d.depthM * 100, 1)} cm)`;
        if (d.status === 'at_door') return `${tr('rain.status_at', 'water at the door')} (${N(d.depthM * 100, 1)} cm)`;
        return tr('rain.status_dry', 'dry');
      };
      const doorsHtml = !st.flat && st.doors?.length ? `
        <div class="rw-card" id="rw-doors-card">
          <b>${H(tr('rain.doors_title', 'Doors and basements'))}</b>
          ${st.doors.map((d) => `
            <div class="rw-row" style="justify-content:space-between;border-top:1px solid #e2e8f0;padding-top:4px">
              <div style="flex:1;min-width:120px">
                <div><b>${H(d.kind === 'ramp' ? tr('rain.ramp', 'Basement ramp') : tr('rain.entrance', 'Entrance of {name}', { name: d.label }))}</b></div>
                <div style="color:${d.status === 'comes_in' ? '#b91c1c' : d.status === 'at_door' ? '#92400e' : '#166534'}">${H(doorStatusText(d))}</div>
              </div>
              <label style="font-size:10.5px;color:#475569;width:96px">${H(tr('rain.threshold_cm', 'Threshold cm'))} (${H(tr('rain.assumption', 'assumption'))})
                <input class="rw-input" data-rw-thr="${H(d.id)}" type="number" min="0" max="200" step="5" value="${Math.round(d.thresholdM * 100)}">
              </label>
            </div>`).join('')}
        </div>` : '';

      const helpHtml = `
        <div class="rw-card" id="rw-help-card">
          <b>${H(tr('rain.help_title', 'What could help (calculated, not applied)'))}</b>
          ${!st.flat ? `<div>• ${H(tr('rain.help_thr15', 'Thresholds +15 cm: {a} of {b} doors with water coming in', { a: st.help.thresholds15.comesInAfter, b: st.doors.length }))}</div>
          <div>• ${H(tr('rain.help_thr30', 'Thresholds +30 cm: {a} of {b} doors with water coming in', { a: st.help.thresholds30.comesInAfter, b: st.doors.length }))}</div>` : ''}
          <div>• ${H(tr('rain.help_paving', '25% paving to planting: {v} m³ leaving ({r} m³ less)', { v: N(st.help.paving25.leavingM3, 1), r: N(st.help.paving25.leavingReductionM3, 1) }))}</div>
          ${st.help.withStorage ? `<div>• ${H(tr('rain.help_storage', 'Storage ({s} m³): {v} m³ leaving plot', { s: N(st.help.withStorage.storageM3, 1), v: N(st.help.withStorage.leavingAfterStorageM3, 1) }))}</div>` : ''}
        </div>`;

      resHtml = `
        <div class="rw-card" id="rw-results">
          ${eventLabel.trim() ? `<div style="font-weight:700">${H(eventLabel.trim())} · ${H(rainMmStr)} mm</div>` : ''}
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.total_in', 'Total rain on plot'))}</span><b>${N(st.after.waterInM3, 1)} m³</b></div>
          ${!st.flat ? `<div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.pooled', 'Water that pools'))}</span><b style="color:#1d4ed8">${N(st.after.pooledM3, 1)} m³</b></div>` : ''}
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.leaving', 'Water leaving plot'))}</span><b>${N(st.after.leavingM3, 1)} m³</b></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.kept', 'Kept by surfaces'))}</span><b>${N(st.after.keptM3, 1)} m³</b></div>
          ${!st.flat ? `<div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.max_depth', 'Deepest pool'))}</span><b>${N(st.after.maxDepthM * 100, 1)} cm</b></div>
          <div class="rw-legend" style="margin-top:4px">${DEPTH_BANDS.map((b) => `<span><i class="rw-swatch" style="background:${b.css}"></i>${H(b.label)}</span>`).join('')}</div>` : ''}
        </div>
        ${beforeAfterHtml}
        ${storageHtml}
        ${doorsHtml}
        ${helpHtml}`;
    }

    panel.innerHTML = `
      <div class="rw-head">
        <span style="flex:1">${H(tr('rain.title', 'Rain water on the plot'))}</span>
        <button type="button" class="rw-btn" id="rw-close" aria-label="${H(tr('rain.close', 'Close'))}">×</button>
      </div>
      <div class="rw-body">
        <div class="rw-note" id="rw-honest-limit">${H(tr('rain.honest_limit', RAIN_HONEST_LIMIT))}</div>
        ${flatBanner}
        <div class="rw-grid">
          <label style="font-size:11.5px;color:#475569">${H(tr('rain.depth_mm', 'Rain depth (mm)'))}
            <input class="rw-input" id="rw-mm" type="number" min="1" max="1000" step="1" value="${H(rainMmStr)}" placeholder="${H(tr('rain.depth_placeholder', 'Type mm…'))}">
          </label>
          <label style="font-size:11.5px;color:#475569">${H(tr('rain.label', 'Label (optional)'))}
            <input class="rw-input" id="rw-label" type="text" maxlength="60" value="${H(eventLabel)}" placeholder="${H(tr('rain.label_placeholder', 'e.g. 10-yr event'))}">
          </label>
          <label style="font-size:11.5px;color:#475569">${H(tr('rain.allowed_out', 'Max leaving plot (m³)'))}
            <input class="rw-input" id="rw-allowed" type="number" min="0" step="1" value="${H(allowedLeavingStr)}" placeholder="${H(tr('rain.allowed_placeholder', 'Optional limit…'))}">
          </label>
          <label style="font-size:11.5px;color:#475569">${H(tr('rain.tank_depth', 'Tank depth (m)'))} <span style="color:#94a3b8">(${H(tr('rain.assumption', 'assumption'))})</span>
            <input class="rw-input" id="rw-tank-depth" type="number" min="0.2" max="10" step="0.2" value="${H(tankDepthStr)}">
          </label>
        </div>
        <details style="font-size:12px">
          <summary style="cursor:pointer;font-weight:600;color:#334155">${H(tr('rain.runoff_title', 'Runoff share by surface (editable assumptions)'))}</summary>
          <div class="rw-grid" style="margin-top:6px">
            <label style="font-size:11px;color:#475569">${H(tr('rain.bare_ground', 'Ground today (bare)'))} <span style="color:#94a3b8">(${H(tr('rain.assumption', 'assumption'))})</span>
              <input class="rw-input" id="rw-bare" type="number" min="0" max="1" step="0.05" value="${bareRunoff}">
            </label>
            ${SURFACE_KEYS.map(([k, en]) => `
              <label style="font-size:11px;color:#475569">${H(tr(`rain.surf_${k}`, en))} <span style="color:#94a3b8">(${H(tr('rain.assumption', 'assumption'))})</span>
                <input class="rw-input" data-rw-runoff="${k}" type="number" min="0" max="1" step="0.05" value="${runoff[k]}">
              </label>`).join('')}
          </div>
        </details>
        <div class="rw-row">
          <button type="button" class="rw-btn primary" id="rw-run" style="flex:1" ${busy ? 'disabled' : ''}>${H(busy ? tr('rain.running', 'Calculating…') : tr('rain.run', 'Show where water collects'))}</button>
          <button type="button" class="rw-btn" id="rw-clear">${H(tr('rain.clear', 'Clear'))}</button>
        </div>
        ${resHtml}
      </div>
    `;

    panel.querySelector('#rw-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setBtnPressed(false);
      clearOverlay();
    };
    panel.querySelector('#rw-mm').oninput = (e) => { rainMmStr = e.target.value; };
    panel.querySelector('#rw-mm').onkeydown = (e) => { if (e.key === 'Enter') runStudy(); };
    panel.querySelector('#rw-label').oninput = (e) => { eventLabel = e.target.value; };
    panel.querySelector('#rw-allowed').oninput = (e) => { allowedLeavingStr = e.target.value; };
    panel.querySelector('#rw-tank-depth').oninput = (e) => { tankDepthStr = e.target.value; };
    panel.querySelector('#rw-bare').onchange = (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) bareRunoff = Math.max(0, Math.min(1, v)); };
    panel.querySelectorAll('[data-rw-thr]').forEach((inp) => {
      inp.onchange = () => {
        const cm = parseFloat(inp.value);
        if (Number.isFinite(cm)) { thresholdsM[inp.dataset.rwThr] = Math.max(0, cm / 100); if (lastStudy) runStudy(); }
      };
    });
    panel.querySelectorAll('[data-rw-runoff]').forEach((inp) => {
      inp.onchange = () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v)) runoff[inp.dataset.rwRunoff] = Math.max(0, Math.min(1, v));
      };
    });
    panel.querySelector('#rw-run').onclick = () => runStudy();
    panel.querySelector('#rw-clear').onclick = () => {
      lastRes = null;
      lastStudy = null;
      clearOverlay();
      renderPanel();
    };
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { if (lastRes && ranFor === S.hash) drawOverlay(lastRes); else lastRes = null; renderPanel(); }
      else clearOverlay();
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      renderPanel();
    },
    refresh() {
      if (lastRes && ranFor !== S.hash) {      // the design has changed: an old answer must not stay on it
        lastRes = null; lastStudy = null; clearOverlay();
        if (open) toast?.(tr('rain.changed', 'The design changed. Calculate the rain water again.'));
      }
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    runStudy,
    getResult: () => lastRes,
    getStudy: () => lastStudy,
    isOpen: () => open,
  };
}
