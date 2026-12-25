// T-066: Street cross-section viewer & kerb editor + shared "One zero point" panel.
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { usable } from './streets.js';
import {
  buildStreetSection,
  streetSectionSVG,
  normalizeZeroPoint,
  hasZeroPoint,
} from './street-section.js';

function injectStyles() {
  if (document.getElementById('ss-styles')) return;
  const st = document.createElement('style');
  st.id = 'ss-styles';
  st.textContent = `
    #street-section-panel {
      position: fixed; top: 78px; right: 84px; width: min(430px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #street-section-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #street-section-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .ss-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .ss-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .ss-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    .ss-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .ss-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ss-btn { padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .ss-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .ss-btn.active { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .ss-input { padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .ss-badge { font-size: 10px; padding: 1px 5px; border-radius: 999px; background: #e2e8f0; color: #334155; }
  `;
  document.head.appendChild(st);
}

export function mountStreetSectionPanel({ S, scene, alt, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('street-section-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'street-section-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let selectedStreetId = null;
  let cutRatio = 0.5;
  let pickZeroMode = false;
  let zpMarker = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function setBtnPressed(on) {
    const b = document.getElementById('btool-street-section');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function rebuildZeroMarker() {
    if (!scene?.scene) return;
    if (zpMarker) {
      zpMarker.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      scene.scene.remove(zpMarker);
      zpMarker = null;
    }
    const zp = S.project?.site?.zeroPoint;
    if (!hasZeroPoint(zp)) { scene.need = true; return; }
    const g = new THREE.Group();
    g.name = 'gZeroPoint';
    const mat = new THREE.MeshStandardMaterial({ color: 0x0f4c4a, roughness: 0.4 });
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.0, 12), mat);
    pin.rotation.x = Math.PI;
    pin.position.set(zp.x, 1.0, -zp.y);
    g.add(pin);
    zpMarker = g;
    scene.scene.add(g);
    scene.need = true;
  }

  if (scene?.canvas) {
    scene.canvas.addEventListener('pointerdown', (e) => {
      if (!pickZeroMode || e.button !== 0 || !scene?.cam) return;
      const rect = scene.canvas.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, scene.cam);
      const pt = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(groundPlane, pt)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      pickZeroMode = false;
      const xEl = panel.querySelector('#ss-zp-x');
      const yEl = panel.querySelector('#ss-zp-y');
      if (xEl) xEl.value = (Math.round(pt.x * 100) / 100).toString();
      if (yEl) yEl.value = (Math.round(-pt.z * 100) / 100).toString();
      toast?.(tr('ss.zp_picked', 'Picked plot point ({x}, {y}). Click Save zero point.', { x: N(pt.x, 2), y: N(-pt.z, 2) }));
      const pickBtn = panel.querySelector('#ss-zp-pick');
      if (pickBtn) pickBtn.classList.remove('active');
    }, true);
  }

  function renderPanel() {
    if (!panel) return;
    const curAlt = alt?.();
    const streets = usable(curAlt);
    if (!selectedStreetId || !streets.some((s) => s.id === selectedStreetId)) {
      selectedStreetId = streets[0]?.id || null;
    }
    const st = streets.find((s) => s.id === selectedStreetId) || null;
    const sec = st ? buildStreetSection(st, cutRatio * (st.points.length > 1 ? buildStreetSection(st, 0, []).length : 10), S.D?.masses || []) : null;
    const zp = S.project?.site?.zeroPoint || null;

    panel.innerHTML = `
      <div class="ss-head">
        <span style="flex:1">${H(tr('ss.title', 'Street section & zero point'))}</span>
        <button class="ss-btn" id="ss-close" aria-label="${H(tr('ss.close', 'Close'))}">×</button>
      </div>
      <div class="ss-body">
        <div class="ss-card" id="ss-section-card">
          <b>${H(tr('ss.section_title', 'Street cross-section'))}</b>
          ${streets.length ? `
            <div class="ss-row">
              <select class="ss-input" id="ss-street-sel" style="flex:1">
                ${streets.map((s) => `<option value="${H(s.id)}" ${s.id === selectedStreetId ? 'selected' : ''}>${H(s.name || s.type)} (${N(s.bands.reduce((t, b) => t + b.w, 0), 1)} m)</option>`).join('')}
              </select>
            </div>
            <label style="font-size:11px;color:#475569">${H(tr('ss.cut_pos', 'Cut position along street: {d} m / {l} m', { d: N(sec.cutDist, 1), l: N(sec.length, 1) }))}
              <input type="range" id="ss-cut-slider" min="0" max="100" value="${Math.round(cutRatio * 100)}" style="width:100%">
            </label>
            <div id="ss-svg-wrap">${streetSectionSVG(sec)}</div>
            <div style="font-size:11px;color:#475569">${H(tr('ss.kerb_title', 'Kerb height per strip (0–300 mm):'))}</div>
            ${sec.strips.map((s) => `
              <div class="ss-row" style="justify-content:space-between">
                <span>${H(s.kind)} (${N(s.w, 1)} m) ${s.kerbAssumed ? `<span class="ss-badge">${H(tr('ss.assumption', 'assumption'))}</span>` : ''}</span>
                <label class="ss-row" style="gap:4px">
                  <input class="ss-input" type="number" min="0" max="300" step="10" data-ss-kerb="${s.i}" value="${s.kerbMm}" style="width:64px">
                  <span style="font-size:11px;color:#64748b">mm</span>
                </label>
              </div>
            `).join('')}
          ` : `<div style="color:#64748b">${H(tr('ss.no_streets', 'Draw a street in the Streets tool first to view its cross-section and street plan sheet.'))}</div>`}
        </div>

        <div class="ss-card" id="ss-zero-card">
          <b>${H(tr('ss.zp_title', 'One zero point (IFC4, DXF & Rhino)'))}</b>
          <div style="font-size:11px;color:#475569">${H(tr('ss.zp_hint', 'Empty = unchanged local coordinates. Set a point on the plot to align IFC4 (MapConversion), DXF, and Rhino exports within 1 mm.'))}</div>
          <div class="ss-row">
            <button class="ss-btn ${pickZeroMode ? 'active' : ''}" id="ss-zp-pick">${H(tr('ss.zp_pick', 'Pick on plot'))}</button>
            ${hasZeroPoint(zp) ? `<span class="ss-badge" style="background:#dcfce7;color:#166534">${H(tr('ss.zp_active', 'Active'))}</span>` : ''}
          </div>
          <div class="ss-grid">
            <label>Plot X (m)<input class="ss-input" id="ss-zp-x" type="number" step="0.01" placeholder="—" value="${zp ? zp.x : ''}"></label>
            <label>Plot Y (m)<input class="ss-input" id="ss-zp-y" type="number" step="0.01" placeholder="—" value="${zp ? zp.y : ''}"></label>
            <label>${H(tr('ss.zp_easting', 'Easting (m)'))}<input class="ss-input" id="ss-zp-e" type="number" step="0.01" placeholder="—" value="${zp ? zp.easting : ''}"></label>
            <label>${H(tr('ss.zp_northing', 'Northing (m)'))}<input class="ss-input" id="ss-zp-n" type="number" step="0.01" placeholder="—" value="${zp ? zp.northing : ''}"></label>
            <label>${H(tr('ss.zp_height', 'Height (m)'))}<input class="ss-input" id="ss-zp-h" type="number" step="0.01" placeholder="0" value="${zp ? zp.height : ''}"></label>
            <label>${H(tr('ss.zp_label', 'Label'))}<input class="ss-input" id="ss-zp-lbl" type="text" maxlength="80" placeholder="Survey BM" value="${H(zp?.label || '')}"></label>
          </div>
          <div class="ss-row">
            <button class="ss-btn primary" id="ss-zp-save" style="flex:1">${H(tr('ss.zp_save', 'Save zero point'))}</button>
            <button class="ss-btn" id="ss-zp-clear">${H(tr('ss.zp_clear', 'Clear'))}</button>
          </div>
        </div>
      </div>
    `;

    panel.querySelector('#ss-close').onclick = () => {
      open = false;
      pickZeroMode = false;
      panel.style.display = 'none';
      setBtnPressed(false);
    };

    const sel = panel.querySelector('#ss-street-sel');
    if (sel) sel.onchange = () => { selectedStreetId = sel.value; renderPanel(); };
    const slider = panel.querySelector('#ss-cut-slider');
    if (slider) slider.oninput = () => { cutRatio = Number(slider.value) / 100; renderPanel(); };

    panel.querySelectorAll('[data-ss-kerb]').forEach((inp) => {
      inp.onchange = () => {
        const idx = Number(inp.dataset.ssKerb);
        const v = Number(inp.value);
        if (!st || !Number.isFinite(v) || v < 0 || v > 300) {
          toast?.(tr('ss.kerb_range', 'Kerb height must be between 0 and 300 mm.'));
          return;
        }
        pushUndo();
        st.bands[idx].kerbMm = Math.round(v);
        markDirty();
        commit?.();
        renderPanel();
      };
    });

    panel.querySelector('#ss-zp-pick').onclick = () => {
      pickZeroMode = !pickZeroMode;
      renderPanel();
      if (pickZeroMode) toast?.(tr('ss.zp_pick_hint', 'Click a point on the plot to set its local X/Y.'));
    };

    panel.querySelector('#ss-zp-save').onclick = () => {
      try {
        const norm = normalizeZeroPoint({
          x: panel.querySelector('#ss-zp-x').value,
          y: panel.querySelector('#ss-zp-y').value,
          easting: panel.querySelector('#ss-zp-e').value,
          northing: panel.querySelector('#ss-zp-n').value,
          height: panel.querySelector('#ss-zp-h').value,
          label: panel.querySelector('#ss-zp-lbl').value,
        });
        pushUndo();
        if (norm) S.project.site.zeroPoint = norm;
        else delete S.project.site.zeroPoint;
        markDirty();
        commit?.();
        rebuildZeroMarker();
        toast?.(norm ? tr('ss.zp_saved', 'Zero point saved for IFC4, DXF and Rhino exports.') : tr('ss.zp_cleared', 'Zero point cleared.'));
        renderPanel();
      } catch (err) {
        toast?.(err.message);
      }
    };

    panel.querySelector('#ss-zp-clear').onclick = () => {
      if (!hasZeroPoint(S.project?.site?.zeroPoint)) return;
      pushUndo();
      delete S.project.site.zeroPoint;
      markDirty();
      commit?.();
      rebuildZeroMarker();
      toast?.(tr('ss.zp_cleared', 'Zero point cleared.'));
      renderPanel();
    };
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { rebuildZeroMarker(); renderPanel(); }
      else { pickZeroMode = false; }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      rebuildZeroMarker();
      renderPanel();
    },
    refresh() {
      rebuildZeroMarker();
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    isOpen: () => open,
  };
}
