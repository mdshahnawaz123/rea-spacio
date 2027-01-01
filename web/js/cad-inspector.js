// CAD Inspector & Parcel Selector for REA Spacio
// Provides visual CAD plan inspection, interactive click-to-select parcel boundaries,
// unit confirmation, coordinate preservation, and launch into the Residential Workflow.

import * as P from './poly.js';
import { detectDXFPlots } from './geo.js';
import { H, N, hostedInfo, toast } from './util.js';
import { dwgWords } from './desktop-only.js';
import { tr } from './i18n.js';

export class CadInspector {
  constructor(options = {}) {
    this.onSelect = options.onSelect || (() => {});
    this.onLaunchResidential = options.onLaunchResidential || (() => {});
    this.currentData = null;
    this.selectedIndex = -1;
    this.hoverIndex = -1;
    this.view = { panX: 0, panY: 0, zoom: 1 };
    this.isDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.unitOverride = null;
  }

  show() {
    this.createModal();
    this.loadSamples();
  }

  createModal() {
    let modal = document.getElementById('cad-inspector-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'cad-inspector-modal';
    modal.className = 'cad-inspector-backdrop';
    modal.innerHTML = `
      <div class="cad-inspector-dialog">
        <div class="cad-inspector-header">
          <div class="cad-inspector-title">
            <span class="cad-badge">CAD</span>
            <h3>CAD Plan Inspector & Parcel Boundary Selector</h3>
          </div>
          <button class="cad-close-btn" id="cad-close">&times;</button>
        </div>

        <div class="cad-inspector-toolbar">
          <div class="cad-tool-group">
            <label class="cad-btn-file" title="Upload local DXF or DWG file">
              📂 Open CAD File
              <input type="file" id="cad-file-input" accept=".dxf,.dwg" style="display:none;">
            </label>
            <select id="cad-sample-select" class="cad-select">
              <option value="">-- Choose Sample CAD Plan --</option>
            </select>
          </div>

          <div class="cad-tool-group">
            <span class="cad-label">Drawing Units:</span>
            <select id="cad-units-select" class="cad-select">
              <option value="" selected>Auto-detect ($INSUNITS)</option>
              <option value="m">Meters (m)</option>
              <option value="mm">Millimeters (mm)</option>
              <option value="cm">Centimeters (cm)</option>
              <option value="feet">Feet (ft)</option>
              <option value="inches">Inches (in)</option>
            </select>
            <button id="cad-reparse-btn" class="cad-btn-secondary" title="Re-parse with selected units">Apply Units</button>
          </div>

          <div class="cad-tool-group">
            <button id="cad-fit-btn" class="cad-btn-icon" title="Zoom to fit">🔍 Fit</button>
            <button id="cad-reset-zoom" class="cad-btn-icon" title="Reset View">1:1</button>
          </div>
        </div>

        <div class="cad-inspector-body">
          <div class="cad-canvas-wrapper" id="cad-canvas-wrapper">
            <canvas id="cad-canvas"></canvas>
            <div id="cad-canvas-hint" class="cad-canvas-hint">Click on any closed parcel boundary to inspect</div>
            <div id="cad-canvas-coords" class="cad-canvas-coords">X: 0.00 m, Y: 0.00 m</div>
          </div>

          <div class="cad-sidebar">
            <div class="cad-section-title">Detected Parcel Boundaries (<span id="cad-count">0</span>)</div>
            <div class="cad-parcel-list" id="cad-parcel-list">
              <div class="cad-empty-msg">No drawing is open yet. Choose a DXF file above.</div>
            </div>

            <div class="cad-selected-card" id="cad-selected-card" style="display:none;">
              <div class="cad-selected-header">
                <span class="cad-selected-badge" id="cad-prop-layer">LAYER</span>
                <h4 id="cad-prop-id">–</h4>
              </div>

              <div id="cad-landuse-advisory" class="cad-landuse-warning" style="display:none;">
                <strong>⚠️ Land-Use Advisory:</strong> Source layer/designation indicates 
                <span id="cad-prop-origuse">Multi-Storey Car Park</span>. Residential conversion requires municipal / Master Developer approval.
              </div>

              <div class="cad-prop-grid">
                <div class="cad-prop-item">
                  <span class="cad-prop-label">Measured Area</span>
                  <span class="cad-prop-val" id="cad-prop-area">0 m²</span>
                </div>
                <div class="cad-prop-item">
                  <span class="cad-prop-label">Perimeter</span>
                  <span class="cad-prop-val" id="cad-prop-peri">0 m</span>
                </div>
                <div class="cad-prop-item">
                  <span class="cad-prop-label">Dimensions</span>
                  <span class="cad-prop-val" id="cad-prop-dims">0 × 0 m</span>
                </div>
                <div class="cad-prop-item">
                  <span class="cad-prop-label">DXF Handle</span>
                  <span class="cad-prop-val" id="cad-prop-handle">-</span>
                </div>
              </div>

              <div class="cad-checklist">
                <div class="cad-check-item" id="chk-closed">
                  <span class="chk-icon">✔</span> Closed Boundary Loop
                </div>
                <div class="cad-check-item" id="chk-simple">
                  <span class="chk-icon">✔</span> Clean Polyline (No Self-Intersections)
                </div>
                <div class="cad-check-item" id="chk-origin">
                  <span class="chk-icon">✔</span> World Origin Preserved (<span id="cad-prop-origin">-</span>)
                </div>
              </div>

              <div class="cad-actions">
                <button id="cad-btn-launch-res" class="cad-btn-primary">
                  ✨ Launch Residential Workflow
                </button>
                <button id="cad-btn-use-site" class="cad-btn-secondary">
                  Set as Site Boundary Only
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="cad-inspector-footer">
          <div class="cad-source-info" id="cad-source-info">
            Ready to import. Source coordinate systems and units are preserved.
          </div>
          <button id="cad-cancel-btn" class="cad-btn-secondary">Close</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    this.wireEvents();
    this.initCanvas();
  }

  wireEvents() {
    const modal = document.getElementById('cad-inspector-modal');
    modal.querySelector('#cad-close')?.addEventListener('click', () => this.hide());
    modal.querySelector('#cad-cancel-btn')?.addEventListener('click', () => this.hide());

    const fileIn = modal.querySelector('#cad-file-input');
    fileIn?.addEventListener('change', (e) => this.handleFile(e.target.files[0]));

    const sampleSelect = modal.querySelector('#cad-sample-select');
    sampleSelect?.addEventListener('change', (e) => {
      if (e.target.value) this.loadSampleFile(e.target.value);
    });

    const unitsSelect = modal.querySelector('#cad-units-select');
    unitsSelect?.addEventListener('change', (e) => {
      this.unitOverride = e.target.value || null;
    });

    modal.querySelector('#cad-reparse-btn')?.addEventListener('click', () => {
      if (this.rawText) this.parseDXF(this.rawText, this.currentFilename);
    });

    modal.querySelector('#cad-fit-btn')?.addEventListener('click', () => this.fitView());
    modal.querySelector('#cad-reset-zoom')?.addEventListener('click', () => {
      this.view.zoom = 1;
      this.view.panX = 0;
      this.view.panY = 0;
      this.render();
    });

    modal.querySelector('#cad-btn-launch-res')?.addEventListener('click', () => {
      const p = this.getSelectedParcel();
      if (!p) return;
      this.hide();
      this.onLaunchResidential(p, this.currentData);
    });

    modal.querySelector('#cad-btn-use-site')?.addEventListener('click', () => {
      const p = this.getSelectedParcel();
      if (!p) return;
      this.hide();
      this.onSelect(p, this.currentData);
    });
  }

  initCanvas() {
    const canvas = document.getElementById('cad-canvas');
    if (!canvas) return;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());

    canvas.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.dragStart = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isDragging) {
        this.view.panX += e.clientX - this.dragStart.x;
        this.view.panY += e.clientY - this.dragStart.y;
        this.dragStart = { x: e.clientX, y: e.clientY };
        this.render();
      } else {
        this.handleHover(e);
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      this.view.zoom *= factor;
      this.view.panX = mx - (mx - this.view.panX) * factor;
      this.view.panY = my - (my - this.view.panY) * factor;
      this.render();
    });

    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      this.handleClick(mx, my);
    });
  }

  resizeCanvas() {
    const wrapper = document.getElementById('cad-canvas-wrapper');
    if (!wrapper || !this.canvas) return;
    this.canvas.width = wrapper.clientWidth;
    this.canvas.height = wrapper.clientHeight;
    this.render();
  }

  async loadSamples() {
    const box = document.getElementById('cad-sample-select');
    if ((await hostedInfo()).hosted) { box?.remove(); return; }      // sample drawings are files of this computer: none on the web version
    try {
      const res = await fetch('/api/cad/samples');
      if (!res.ok) return;
      const data = await res.json();
      const select = document.getElementById('cad-sample-select');
      if (!select) return;
      select.innerHTML = '<option value="">-- Choose Sample CAD Plan --</option>';
      for (const s of data.samples || []) {
        const opt = document.createElement('option');
        opt.value = s.file;
        opt.textContent = `${s.name} (${N(s.area_m2)} m²)`;
        select.appendChild(opt);
      }
    } catch (e) {
      console.warn('Could not load CAD samples', e);
    }
  }

  async loadSampleFile(filePath) {
    try {
      this.updateStatus(`Loading sample ${filePath}...`);
      const res = await fetch(`/api/cad/file?file=${encodeURIComponent(filePath)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading sample file`);
      const text = await res.text();
      this.rawText = text;
      this.currentFilename = filePath.split('/').pop();
      this.parseDXF(text, this.currentFilename);
    } catch (err) {
      toast(tr('cad.failed', '{file} could not be read: {error}', { file: filePath.split('/').pop(), error: err.message }), 8000);
    }
  }

  async handleFile(file) {
    if (!file) return;
    this.currentFilename = file.name;
    if (file.name.toLowerCase().endsWith('.dwg') && (await hostedInfo()).hosted) { toast(dwgWords(), 12000); this.updateStatus(dwgWords()); return; }
    if (file.name.toLowerCase().endsWith('.dwg')) {
      try {
        this.updateStatus(`Converting DWG (${file.name}) to ASCII DXF via local converter...`);
        const arrayBuf = await file.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(arrayBuf);
        const len = bytes.byteLength;
        for (let i = 0; i < len; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const b64 = btoa(binary);

        const res = await fetch('/api/cad/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, data_b64: b64 })
        });
        const info = await res.json();
        if (!info.ok || !info.dxf) {
          toast(tr('cad.dwg_failed', 'This DWG could not be converted. Save it as DXF in your CAD program and drop the DXF here. ({error})', { error: info.message || info.detail || '?' }), 12000);
          this.updateStatus(`Conversion failed: ${info.message || 'Unknown error'}`);
          return;
        }
        this.updateStatus(`DWG converted successfully. Parsing polylines...`);
        this.rawText = info.dxf;
        this.parseDXF(info.dxf, info.filename || file.name.replace(/\.dwg$/i, '.dxf'));
        return;
      } catch (err) {
        toast(tr('cad.dwg_failed', 'This DWG could not be converted. Save it as DXF in your CAD program and drop the DXF here. ({error})', { error: err.message }), 12000);
        this.updateStatus(`DWG conversion error: ${err.message}`);
        return;
      }
    }

    try {
      this.updateStatus(`Reading ${file.name}...`);
      const text = await file.text();
      this.rawText = text;
      this.parseDXF(text, file.name);
    } catch (err) {
      toast(tr('cad.failed', '{file} could not be read: {error}', { file: file.name, error: err.message }), 8000);
    }
  }

  parseDXF(text, filename) {
    try {
      this.updateStatus(`Parsing polylines and boundaries in ${filename}...`);
      let result;
      try {
        result = detectDXFPlots(text, this.unitOverride, { allowCurved: true, includeContext: true });
      } catch (unitErr) {
        if (unitErr.message.includes('units are missing') && !this.unitOverride) {
          this.unitOverride = 'm';
          const uSel = document.getElementById('cad-units-select');
          if (uSel) uSel.value = 'm';
          result = detectDXFPlots(text, 'm', { allowCurved: true, includeContext: true });
          this.updateStatus(`Notice: Drawing has unspecified units ($INSUNITS=0). Defaulted to Meters (m).`);
        } else {
          throw unitErr;
        }
      }

      this.currentData = result;
      this.currentData.filename = filename;

      // Update unit select dropdown if units were detected
      if (result.units) {
        const uSel = document.getElementById('cad-units-select');
        if (uSel && ['m', 'mm', 'cm', 'feet', 'inches'].includes(result.units)) {
          uSel.value = result.units;
          this.unitOverride = result.units;
        }
      }

      this.populateParcelList(result.candidates);
      this.fitView();
      if (result.candidates.length > 0) {
        this.selectParcel(0);
      }
      this.updateStatus(`Loaded ${filename}: ${result.candidates.length} parcel boundaries detected. Units: ${result.units}.`);
    } catch (err) {
      toast(tr('cad.failed', '{file} could not be read: {error}', { file: filename, error: err.message }), 8000);
      this.updateStatus(`Error: ${err.message}`);
    }
  }

  populateParcelList(candidates) {
    const list = document.getElementById('cad-parcel-list');
    const count = document.getElementById('cad-count');
    if (!list || !count) return;
    count.textContent = candidates.length;
    if (candidates.length === 0) {
      list.innerHTML = `<div class="cad-empty-msg">No closed parcel boundaries found in this CAD file.</div>`;
      return;
    }

    list.innerHTML = candidates.map((c, i) => `
      <div class="cad-parcel-card ${i === this.selectedIndex ? 'selected' : ''}" data-index="${i}">
        <div class="cad-card-header">
          <span class="cad-card-layer">${H(c.layer)}</span>
          <span class="cad-card-area">${N(c.area)} m²</span>
        </div>
        <div class="cad-card-meta">
          <span>${c.dimensions.width}m × ${c.dimensions.depth}m</span>
          <span>${c.validity.vertexCount} pts</span>
          ${c.named ? '<span class="cad-tag-named">Plot Layer</span>' : ''}
        </div>
      </div>
    `).join('');

    list.querySelectorAll('.cad-parcel-card').forEach(card => {
      card.addEventListener('click', () => {
        const idx = +card.dataset.index;
        this.selectParcel(idx);
      });
      card.addEventListener('mouseenter', () => {
        this.hoverIndex = +card.dataset.index;
        this.render();
      });
      card.addEventListener('mouseleave', () => {
        this.hoverIndex = -1;
        this.render();
      });
    });
  }

  selectParcel(index) {
    if (!this.currentData || !this.currentData.candidates[index]) return;
    this.selectedIndex = index;

    // Highlight in list
    const list = document.getElementById('cad-parcel-list');
    list?.querySelectorAll('.cad-parcel-card').forEach((c, i) => {
      c.classList.toggle('selected', i === index);
    });

    const p = this.currentData.candidates[index];
    const card = document.getElementById('cad-selected-card');
    if (card) {
      card.style.display = 'block';
      document.getElementById('cad-prop-id').textContent = p.layer || p.id || `Parcel #${index + 1}`;
      document.getElementById('cad-prop-layer').textContent = p.layer;
      document.getElementById('cad-prop-area').textContent = `${N(p.area)} m²`;
      document.getElementById('cad-prop-peri').textContent = `${N(p.perimeter)} m`;
      document.getElementById('cad-prop-dims').textContent = `${p.dimensions.width} × ${p.dimensions.depth} m`;
      document.getElementById('cad-prop-handle').textContent = p.handle || 'None';
      const crsName = /EH\./i.test(p.layer) ? 'DLTM Grid' : 'CAD Coordinates (unverified CRS)';
      document.getElementById('cad-prop-origin').textContent = `[${p.offset[0].toFixed(1)}, ${p.offset[1].toFixed(1)}] · ${crsName}`;

      // Land use check
      const adv = document.getElementById('cad-landuse-advisory');
      const origUse = document.getElementById('cad-prop-origuse');
      const isMscp = /MSCP/i.test(p.layer) || /CARPARK/i.test(p.layer);
      const isCommercial = /RETAIL|COMMERCIAL|OFFICE/i.test(p.layer);
      if (isMscp) {
        adv.style.display = 'block';
        origUse.textContent = 'Multi-Storey Car Park (MSCP)';
      } else if (isCommercial) {
        adv.style.display = 'block';
        origUse.textContent = 'Commercial / Retail';
      } else {
        adv.style.display = 'none';
      }
    }

    this.render();
  }

  getSelectedParcel() {
    if (!this.currentData || this.selectedIndex < 0) return null;
    return this.currentData.candidates[this.selectedIndex];
  }

  fitView() {
    if (!this.canvas || !this.currentData || !this.currentData.candidates.length) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of this.currentData.candidates) {
      for (const pt of c.worldPlot) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] > maxY) maxY = pt[1];
      }
    }
    const padding = 50;
    const w = maxX - minX || 100;
    const h = maxY - minY || 100;
    const scaleX = (this.canvas.width - padding * 2) / w;
    const scaleY = (this.canvas.height - padding * 2) / h;
    this.view.zoom = Math.min(scaleX, scaleY);
    this.view.panX = padding - minX * this.view.zoom + (this.canvas.width - padding * 2 - w * this.view.zoom) / 2;
    this.view.panY = this.canvas.height - padding + minY * this.view.zoom - (this.canvas.height - padding * 2 - h * this.view.zoom) / 2;
    this.render();
  }

  toScreen(x, y) {
    return [
      this.view.panX + x * this.view.zoom,
      this.view.panY - y * this.view.zoom
    ];
  }

  toWorld(sx, sy) {
    return [
      (sx - this.view.panX) / this.view.zoom,
      (this.view.panY - sy) / this.view.zoom
    ];
  }

  render() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Draw dark blueprint background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Draw grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    const gridSize = 50;
    const startX = this.view.panX % gridSize;
    const startY = this.view.panY % gridSize;
    ctx.beginPath();
    for (let x = startX; x < w; x += gridSize) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = startY; y < h; y += gridSize) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    if (!this.currentData) return;

    // 1. Draw context lines
    if (this.currentData.context && this.currentData.context.length > 0) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      for (const item of this.currentData.context) {
        if (item.type === 'line') {
          const [x1, y1] = this.toScreen(item.p1[0], item.p1[1]);
          const [x2, y2] = this.toScreen(item.p2[0], item.p2[1]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        } else if (item.type === 'polyline' && item.pts.length > 1) {
          ctx.beginPath();
          const [sx0, sy0] = this.toScreen(item.pts[0][0], item.pts[0][1]);
          ctx.moveTo(sx0, sy0);
          for (let i = 1; i < item.pts.length; i++) {
            const [sx, sy] = this.toScreen(item.pts[i][0], item.pts[i][1]);
            ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        }
      }
    }

    // 2. Draw candidate parcels
    this.currentData.candidates.forEach((cand, i) => {
      const isSelected = i === this.selectedIndex;
      const isHovered = i === this.hoverIndex;

      ctx.beginPath();
      const pts = cand.worldPlot;
      const [firstX, firstY] = this.toScreen(pts[0][0], pts[0][1]);
      ctx.moveTo(firstX, firstY);
      for (let j = 1; j < pts.length; j++) {
        const [sx, sy] = this.toScreen(pts[j][0], pts[j][1]);
        ctx.lineTo(sx, sy);
      }
      ctx.closePath();

      if (isSelected) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
      } else if (isHovered) {
        ctx.fillStyle = 'rgba(147, 197, 253, 0.20)';
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 2;
      } else {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.6)';
        ctx.strokeStyle = cand.named ? '#10b981' : '#64748b';
        ctx.lineWidth = 1.5;
      }

      ctx.fill();
      ctx.stroke();

      // Label parcel center
      const [cx, cy] = this.toScreen(cand.offset[0] + cand.dimensions.width / 2, cand.offset[1] + cand.dimensions.depth / 2);
      ctx.fillStyle = isSelected ? '#38bdf8' : (isHovered ? '#93c5fd' : '#cbd5e1');
      ctx.font = isSelected ? 'bold 13px sans-serif' : '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cand.layer, cx, cy - 8);
      ctx.font = '10px sans-serif';
      ctx.fillText(`${N(cand.area)} m²`, cx, cy + 8);
    });
  }

  handleHover(e) {
    if (!this.canvas || !this.currentData) return;
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const [wx, wy] = this.toWorld(mx, my);

    // Update coordinates display
    const coordEl = document.getElementById('cad-canvas-coords');
    if (coordEl) coordEl.textContent = `X: ${wx.toFixed(2)} m, Y: ${wy.toFixed(2)} m`;

    let hit = -1;
    for (let i = 0; i < this.currentData.candidates.length; i++) {
      const c = this.currentData.candidates[i];
      if (this.pointInPolygon([wx, wy], c.worldPlot)) {
        hit = i;
        break;
      }
    }

    if (hit !== this.hoverIndex) {
      this.hoverIndex = hit;
      this.canvas.style.cursor = hit >= 0 ? 'pointer' : 'crosshair';
      this.render();
    }
  }

  handleClick(mx, my) {
    if (!this.currentData) return;
    const [wx, wy] = this.toWorld(mx, my);
    for (let i = 0; i < this.currentData.candidates.length; i++) {
      const c = this.currentData.candidates[i];
      if (this.pointInPolygon([wx, wy], c.worldPlot)) {
        this.selectParcel(i);
        break;
      }
    }
  }

  pointInPolygon(p, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = ((yi > p[1]) !== (yj > p[1])) &&
        (p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  updateStatus(msg) {
    const el = document.getElementById('cad-source-info');
    if (el) el.textContent = msg;
  }

  hide() {
    const modal = document.getElementById('cad-inspector-modal');
    if (modal) modal.remove();
  }
}
