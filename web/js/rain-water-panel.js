// T-059: Rain water collection panel & 3D pooled-depth + flow-direction overlay.
// Honest limits always visible; flat ground draws nothing; never used in checks/cost/reports.
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import {
  RUNOFF_ASSUMPTIONS,
  RAIN_HONEST_LIMIT,
  RAIN_FLAT_MESSAGE,
  buildRainGridInput,
  solveRainGrid,
  findWetAccessPoints,
} from './rain-water.js';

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
  const runoff = Object.fromEntries(Object.entries(RUNOFF_ASSUMPTIONS).map(([k, v]) => [k, v.value]));
  let lastRes = null;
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
    const input = buildRainGridInput(S.project, S.D, { rainMm: mm, runoff, maxCells: 100 });
    if (input.flat) {
      lastRes = { flat: true, message: tr('rain.flat_ground', RAIN_FLAT_MESSAGE), wetAccess: [] };
      clearOverlay();
      busy = false;
      renderPanel();
      return;
    }
    const solved = solveRainGrid(input);
    if (solved.flat) {
      lastRes = { flat: true, message: tr('rain.flat_ground', RAIN_FLAT_MESSAGE), wetAccess: [] };
      clearOverlay();
    } else {
      solved.wetAccess = findWetAccessPoints(S.project, S.D, solved);
      lastRes = solved;
      drawOverlay(solved);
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
    if (lastRes && !lastRes.flat) {
      const wetHtml = lastRes.wetAccess?.length
        ? `<div class="rw-warn" id="rw-wet-list"><b>${H(tr('rain.wet_access', 'Entrances & ramps in water'))}</b><ul style="margin:4px 0 0;padding-inline-start:16px">${lastRes.wetAccess.map((w) => `<li>${H(w.kind === 'ramp' ? tr('rain.ramp', 'Basement ramp') : tr('rain.entrance', 'Entrance of {name}', { name: w.label }))}: <b>${N(w.depthM * 100, 1)} cm</b> (${N(w.depthM * 1000, 0)} mm)</li>`).join('')}</ul></div>`
        : `<div class="rw-note" id="rw-wet-list">${H(tr('rain.no_wet_access', 'No building entrances or basement ramps stand in pooled water.'))}</div>`;

      resHtml = `
        <div class="rw-card" id="rw-results">
          ${eventLabel.trim() ? `<div style="font-weight:700">${H(eventLabel.trim())} · ${H(rainMmStr)} mm</div>` : ''}
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.total_in', 'Total rain on plot'))}</span><b>${N(lastRes.waterInM3, 1)} m³</b></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.pooled', 'Water that pools'))}</span><b style="color:#1d4ed8">${N(lastRes.pooledM3, 1)} m³</b></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.leaving', 'Water leaving plot'))}</span><b>${N(lastRes.leavingM3, 1)} m³</b></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.kept', 'Kept by surfaces'))}</span><b>${N(lastRes.keptM3, 1)} m³</b></div>
          <div class="rw-row"><span style="flex:1;color:#64748b">${H(tr('rain.max_depth', 'Deepest pool'))}</span><b>${N(lastRes.maxDepthM * 100, 1)} cm</b></div>
          <div class="rw-legend" style="margin-top:4px">${DEPTH_BANDS.map((b) => `<span><i class="rw-swatch" style="background:${b.css}"></i>${H(b.label)}</span>`).join('')}</div>
        </div>
        ${wetHtml}`;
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
        </div>
        <details style="font-size:12px">
          <summary style="cursor:pointer;font-weight:600;color:#334155">${H(tr('rain.runoff_title', 'Runoff share by surface (editable assumptions)'))}</summary>
          <div class="rw-grid" style="margin-top:6px">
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
    panel.querySelectorAll('[data-rw-runoff]').forEach((inp) => {
      inp.onchange = () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v)) runoff[inp.dataset.rwRunoff] = Math.max(0, Math.min(1, v));
      };
    });
    panel.querySelector('#rw-run').onclick = () => runStudy();
    panel.querySelector('#rw-clear').onclick = () => {
      lastRes = null;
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
        lastRes = null; clearOverlay();
        if (open) toast?.(tr('rain.changed', 'The design changed. Calculate the rain water again.'));
      }
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    runStudy,
    getResult: () => lastRes,
    isOpen: () => open,
  };
}
