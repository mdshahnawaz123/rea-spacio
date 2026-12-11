/**
 * T-025: Lightweight Render button & still-render panel for REA Spacio.
 *
 * Lazily imports ./render-engine.js (and three-gpu-pathtracer) ONLY when Start Render is clicked.
 * Rendering runs locally in the browser and uses 0 credits.
 */
const QUALITY_SAMPLES = { draft: 64, good: 256, best: 1024 };

function formatHour(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function resolveSize(sizeKey, srcCanvas, custom) {
  if (custom?.width && custom?.height) {
    return { width: Math.round(custom.width), height: Math.round(custom.height) };
  }
  if (sizeKey === '1080p') return { width: 1920, height: 1080 };
  if (sizeKey === '4k') return { width: 3840, height: 2160 };
  const rect = srcCanvas?.getBoundingClientRect?.();
  return {
    width: Math.max(320, Math.round(rect?.width || srcCanvas?.width || 1280)),
    height: Math.max(180, Math.round(rect?.height || srcCanvas?.height || 720)),
  };
}

export function setupRenderPanel({ scene, getProject, getMasses, prepareScene, getStreetTrees }) {
  if (document.getElementById('spacio-render-panel')) return;

  const style = document.createElement('style');
  style.textContent = `
    #spacio-render-panel {
      position: fixed;
      top: 64px;
      right: 16px;
      width: min(420px, calc(100vw - 32px));
      max-height: calc(100vh - 84px);
      overflow-y: auto;
      z-index: 120;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 12px;
      box-shadow: 0 20px 44px rgba(0, 0, 0, 0.55);
      display: none;
      flex-direction: column;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
    }
    #spacio-render-panel .rp-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 14px; background: #1e293b; border-bottom: 1px solid #334155;
      font-weight: 700; font-size: 13px;
    }
    #spacio-render-panel .rp-body {
      padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;
    }
    #spacio-render-panel .rp-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
    }
    #spacio-render-panel label { display: flex; flex-direction: column; gap: 4px; color: #94a3b8; font-size: 11px; }
    #spacio-render-panel select, #spacio-render-panel input[type="date"] {
      background: #1e293b; color: #f8fafc; border: 1px solid #475569; border-radius: 6px; padding: 5px 8px; font-size: 12px;
    }
    #spacio-render-panel .rp-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    #spacio-render-panel button.rp-btn {
      background: #334155; color: #fff; border: 1px solid #475569; border-radius: 6px;
      padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    #spacio-render-panel button.rp-btn-primary { background: #2563eb; border-color: #1d4ed8; }
    #spacio-render-panel button.rp-btn-danger { background: #991b1b; border-color: #7f1d1d; }
    #spacio-render-panel button.rp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    #spacio-render-panel .rp-bar { width: 100%; height: 6px; background: #1e293b; border-radius: 999px; overflow: hidden; }
    #spacio-render-panel .rp-bar > div { height: 100%; width: 0%; background: #38bdf8; transition: width 0.15s ease; }
    #spacio-render-canvas {
      width: 100%; max-height: 240px; object-fit: contain; background: #020617;
      border: 1px solid #334155; border-radius: 8px; display: none;
    }
  `;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.id = 'spacio-render-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Photo-quality still render');
  panel.innerHTML = `
    <div class="rp-head">
      <span>🎨 Photo Render (In-Browser Path Tracer)</span>
      <button type="button" id="rp-close" style="background:none;border:0;color:#94a3b8;font-size:18px;cursor:pointer;" aria-label="Close">×</button>
    </div>
    <div class="rp-body">
      <div class="rp-grid">
        <label>Quality
          <select id="rp-quality">
            <option value="draft" selected>Draft (64 samples)</option>
            <option value="good">Good (256 samples)</option>
            <option value="best">Best (1024 samples)</option>
          </select>
        </label>
        <label>Size
          <select id="rp-size">
            <option value="viewport" selected>Viewport</option>
            <option value="1080p">1080p (1920×1080)</option>
            <option value="4k">4K (3840×2160)</option>
          </select>
        </label>
        <label>Sky
          <select id="rp-sky">
            <option value="clear" selected>Clear Sky</option>
            <option value="golden">Golden Hour</option>
            <option value="overcast">Soft Overcast</option>
          </select>
        </label>
        <label>Date
          <input type="date" id="rp-date" value="2026-06-21" />
        </label>
        <label>Camera
          <select id="rp-camera">
            <option value="auto" selected>Three-quarter view from the sunny side</option>
            <option value="framed">Your view, framed on the buildings</option>
            <option value="view">Exactly your current view</option>
          </select>
        </label>
        <div style="display:flex;flex-direction:column;gap:6px;justify-content:flex-end;">
          <label style="flex-direction:row;align-items:center;gap:6px;color:#cbd5e1;"><input type="checkbox" id="rp-denoise" checked /> Clean up grain</label>
          <label style="flex-direction:row;align-items:center;gap:6px;color:#cbd5e1;" title="Trees along the plot edge in the picture only. They are not added to the design or its figures."><input type="checkbox" id="rp-trees" checked /> Street trees (picture only)</label>
        </div>
      </div>
      <label>
        <span style="display:flex;justify-content:space-between;"><span>Sun time (solar)</span><b id="rp-sun-val" style="color:#38bdf8;">10:30</b></span>
        <input type="range" id="rp-sun" min="6" max="18.5" step="0.25" value="10.5" style="width:100%;" />
      </label>
      <div class="rp-actions">
        <button type="button" id="rp-start" class="rp-btn rp-btn-primary" style="flex:1;">Start Render</button>
        <button type="button" id="rp-cancel" class="rp-btn rp-btn-danger" disabled>Cancel</button>
        <button type="button" id="rp-download" class="rp-btn" disabled>Download PNG</button>
      </div>
      <div class="rp-bar"><div id="rp-progress-fill"></div></div>
      <div id="rp-status" style="color:#94a3b8;min-height:16px;">Ready — renders locally in your browser (0 credits).</div>
      <canvas id="spacio-render-canvas"></canvas>
    </div>
  `;
  document.body.appendChild(panel);

  const $ = (id) => document.getElementById(id);
  const startBtn = $('rp-start');
  const cancelBtn = $('rp-cancel');
  const dlBtn = $('rp-download');
  const fillEl = $('rp-progress-fill');
  const statusEl = $('rp-status');
  const canvas = $('spacio-render-canvas');
  const sunSlider = $('rp-sun');
  const sunVal = $('rp-sun-val');

  let activeJob = null;
  let rendering = false;
  let hasResult = false;

  sunSlider.addEventListener('input', () => {
    sunVal.textContent = formatHour(Number(sunSlider.value));
  });

  function setUiState(isRunning) {
    rendering = isRunning;
    startBtn.disabled = isRunning;
    cancelBtn.disabled = !isRunning;
    dlBtn.disabled = isRunning || !hasResult;
  }

  function openPanel() {
    panel.style.display = 'flex';
  }

  function closePanel() {
    if (rendering) cancelRender('Render cancelled (panel closed).');
    panel.style.display = 'none';
  }

  function cancelRender(msg = 'Render cancelled.') {
    if (activeJob) {
      activeJob.cancel();
      activeJob = null;
    }
    statusEl.textContent = msg;
    setUiState(false);
  }

  async function runRender(overrides = {}) {
    if (rendering) return null;
    openPanel();
    hasResult = false;
    setUiState(true);
    fillEl.style.width = '0%';
    statusEl.textContent = 'Loading path-tracing engine…';
    canvas.style.display = 'block';

    try {
      // Lazy-load render-engine.js (and vendored three-gpu-pathtracer) on demand only
      const engine = await import('./render-engine.js');
      const proj = getProject?.();
      const site = proj?.site || {};
      const lat = Number.isFinite(site.origin?.lat) ? site.origin.lat : (Number.isFinite(site.lat) ? site.lat : 25.20);
      const lon = Number.isFinite(site.origin?.lon) ? site.origin.lon : (Number.isFinite(site.lon) ? site.lon : 55.27);
      const dateStr = $('rp-date').value || '2026-06-21';
      const parts = dateStr.split('-').map(Number);
      const month = parts[1] || 6;
      const day = parts[2] || 21;

      const qualityKey = $('rp-quality').value || 'draft';
      const targetSamples = overrides.samples ?? QUALITY_SAMPLES[qualityKey] ?? 64;
      const { width, height } = resolveSize($('rp-size').value || 'viewport', scene.canvas, overrides);
      const skyPreset = overrides.skyPreset || $('rp-sky').value || 'clear';
      const solarHour = overrides.solarHour ?? Number(sunSlider.value || 10.5);
      const cameraMode = overrides.camera || $('rp-camera').value || 'auto';
      const denoise = overrides.denoise ?? $('rp-denoise').checked;
      const wantTrees = overrides.streetTrees ?? $('rp-trees').checked;
      let streetTrees = [];
      if (wantTrees) { try { streetTrees = getStreetTrees?.() || []; } catch (_) { streetTrees = []; } }

      const job = engine.startSpacioPathTrace({
        scene3d: scene,
        masses: getMasses?.() || [],
        width,
        height,
        targetSamples,
        lat,
        lon,
        month,
        day,
        solarHour,
        skyPreset,
        cameraMode,
        denoise,
        streetTrees,
        prepareScene,
        maxTriangles: overrides.maxTriangles,
        outputCanvas: canvas,
        onProgress(p) {
          fillEl.style.width = `${p.percent || 0}%`;
          if (p.message) statusEl.textContent = p.message;
        },
      });
      activeJob = job;
      const res = await job.promise;
      activeJob = null;
      if (res && !res.cancelled) {
        hasResult = true;
      }
      setUiState(false);
      return res;
    } catch (err) {
      activeJob = null;
      statusEl.textContent = err?.message || 'Render failed.';
      setUiState(false);
      throw err;
    }
  }

  $('rp-close').addEventListener('click', closePanel);
  startBtn.addEventListener('click', () => { runRender().catch(() => {}); });
  cancelBtn.addEventListener('click', () => cancelRender('Render cancelled.'));
  dlBtn.addEventListener('click', () => {
    if (!hasResult) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    const slugName = String(getProject?.()?.name || 'spacio').replace(/[^a-z0-9_-]+/gi, '_');
    a.download = `${slugName}_render.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  const btn = document.getElementById('btn-render');
  btn?.addEventListener('click', () => {
    if (panel.style.display === 'flex') closePanel();
    else openPanel();
  });

  const api = {
    open: openPanel,
    start: (opts) => { openPanel(); return runRender(opts); },
    close: closePanel,
    render: (opts) => runRender(opts),
    cancel: () => cancelRender('Render cancelled.'),
    isRendering: () => rendering,
    getCanvas: () => canvas,
  };
  window.__spacioRender = api;
  return api;
}
