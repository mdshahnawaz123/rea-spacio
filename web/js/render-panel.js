/**
 * T-025: Lightweight Render button & still-render panel for REA Spacio.
 *
 * Lazily imports ./render-engine.js (and three-gpu-pathtracer) ONLY when Start Render is clicked.
 * Rendering runs locally in the browser and uses 0 credits.
 */
import { hostedInfo } from './util.js';
import { providerName } from './ai-consent.js';
import { tr } from './i18n.js';
import { AI_STYLE_PRESETS, AI_GEOMETRY_LOCKS, fetchAiRenderStatus, requestAiRender } from './ai-render.js';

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

export function setupRenderPanel({ scene, getProject, getMasses, prepareScene, getStreetTrees, canUseCredit, useCredit, onSaveAiRender }) {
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
    #spacio-render-panel .rp-tabs { display: flex; border-bottom: 1px solid #334155; background: #0b1220; }
    #spacio-render-panel .rp-tab {
      flex: 1; padding: 8px 10px; background: none; border: 0; color: #94a3b8;
      font-size: 12px; font-weight: 600; cursor: pointer; border-bottom: 2px solid transparent;
    }
    #spacio-render-panel .rp-tab.active { color: #38bdf8; border-bottom-color: #38bdf8; background: #131c31; }
    #spacio-render-panel textarea {
      background: #1e293b; color: #f8fafc; border: 1px solid #475569; border-radius: 6px;
      padding: 6px 8px; font-size: 12px; font-family: inherit; resize: vertical; min-height: 52px;
    }
    .ai-cmp-wrap {
      position: relative; width: 100%; aspect-ratio: 16/10; overflow: hidden;
      border-radius: 8px; border: 1px solid #334155; background: #020617; display: none;
    }
    .ai-cmp-wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
    .ai-cmp-after { clip-path: inset(0 0 0 50%); }
    .ai-badge { display: inline-block; padding: 2px 7px; border-radius: 99px; font-size: 10.5px; font-weight: 600; }
    .ai-badge.ok { background: #14532d; color: #86efac; }
    .ai-badge.warn { background: #78350f; color: #fde68a; }
  `;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.id = 'spacio-render-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Photo-quality still render');
  panel.innerHTML = `
    <div class="rp-head">
      <span>🎨 Photo &amp; AI Render Studio</span>
      <button type="button" id="rp-close" style="background:none;border:0;color:#94a3b8;font-size:18px;cursor:pointer;" aria-label="Close">×</button>
    </div>
    <div class="rp-tabs">
      <button type="button" class="rp-tab active" id="rp-tab-pt">GPU Path Tracer (Free)</button>
      <button type="button" class="rp-tab" id="rp-tab-ai">AI Render (Nano Banana)</button>
    </div>
    <div class="rp-body" id="rp-pane-pt">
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
    <div class="rp-body" id="rp-pane-ai" style="display:none;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span style="color:#cbd5e1;font-weight:600;">Google Nano Banana AI</span>
        <span id="ai-key-badge" class="ai-badge warn">Checking .env…</span>
      </div>
      <div class="rp-grid">
        <label>Style Preset
          <select id="ai-style">${AI_STYLE_PRESETS.map((s) => `<option value="${s.key}">${s.label}</option>`).join('')}</select>
        </label>
        <label>Quality / Credits
          <select id="ai-quality">
            <option value="hd" selected>Standard HD</option>
            <option value="4k">Pro 4K Enhance</option>
          </select>
        </label>
      </div>
      <label>Geometry Lock
        <select id="ai-geom-lock">${AI_GEOMETRY_LOCKS.map((g) => `<option value="${g.key}">${g.label}</option>`).join('')}</select>
      </label>
      <label>Custom Direction (optional)
        <textarea id="ai-prompt" placeholder="e.g. Add palm boulevard, warm evening reflections, people walking near retail podium..."></textarea>
      </label>
      <div class="rp-actions">
        <button type="button" id="ai-run" class="rp-btn rp-btn-primary" style="flex:1;">Generate AI Render</button>
        <button type="button" id="ai-save-board" class="rp-btn" disabled>Save to Option</button>
        <button type="button" id="ai-download" class="rp-btn" disabled>Download PNG</button>
      </div>
      <div id="ai-status" style="color:#94a3b8;min-height:16px;">Captures current 3D view and sends it to Google (Nano Banana) to be redrawn. Nothing is sent before you agree.</div>
      <div class="ai-cmp-wrap" id="ai-cmp-wrap">
        <img id="ai-img-before" alt="3D Viewport">
        <img id="ai-img-after" class="ai-cmp-after" alt="AI Render">
      </div>
      <label id="ai-slider-row" style="display:none;">
        <span style="display:flex;justify-content:space-between;"><span>Before (3D)</span><span>After (Nano Banana AI)</span></span>
        <input type="range" id="ai-compare-range" min="0" max="100" value="50" style="width:100%;" />
      </label>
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
    refreshAiStatus();
  }

  let aiBusy = false;
  let aiResultUrl = null;
  const tabPt = $('rp-tab-pt');
  const tabAi = $('rp-tab-ai');
  const panePt = $('rp-pane-pt');
  const paneAi = $('rp-pane-ai');
  const aiStatusEl = $('ai-status');
  const aiKeyBadge = $('ai-key-badge');
  const aiRunBtn = $('ai-run');
  const aiSaveBtn = $('ai-save-board');
  const aiDlBtn = $('ai-download');
  const aiCmpWrap = $('ai-cmp-wrap');
  const aiSliderRow = $('ai-slider-row');
  const aiCmpRange = $('ai-compare-range');
  const aiImgBefore = $('ai-img-before');
  const aiImgAfter = $('ai-img-after');

  function switchTab(which) {
    const isAi = which === 'ai';
    tabPt.classList.toggle('active', !isAi);
    tabAi.classList.toggle('active', isAi);
    panePt.style.display = isAi ? 'none' : 'flex';
    paneAi.style.display = isAi ? 'flex' : 'none';
    if (isAi) refreshAiStatus();
  }
  tabPt.addEventListener('click', () => switchTab('pt'));
  tabAi.addEventListener('click', () => switchTab('ai'));

  async function refreshAiStatus() {
    const web = (await hostedInfo())?.hosted, st = web ? { configured: false } : await fetchAiRenderStatus(), off = !st.configured || st.enabled === false;
    tabAi.hidden = !!web && off; tabAi.style.display = tabAi.hidden ? 'none' : '';      // the web version does not show what the server does not offer
    if (tabAi.hidden) { switchTab('pt'); return; }
    if (st.configured && st.enabled === false) {
      aiKeyBadge.className = 'ai-badge warn';
      aiKeyBadge.textContent = 'Cloud AI is off (SPACIO_ENABLE_CLOUD_AI)';
    } else if (st.configured) {
      aiKeyBadge.className = 'ai-badge ok';
      aiKeyBadge.textContent = `Ready · ${st.model || 'Nano Banana'}`;
    } else {
      aiKeyBadge.className = 'ai-badge warn';
      aiKeyBadge.textContent = 'Add GEMINI_API_KEY in .env';
    }
  }

  aiCmpRange.addEventListener('input', () => {
    const pct = Number(aiCmpRange.value);
    aiImgAfter.style.clipPath = `inset(0 0 0 ${100 - pct}%)`;
  });

  aiRunBtn.addEventListener('click', async () => {
    if (aiBusy) return;
    aiBusy = true;
    aiRunBtn.disabled = true;
    aiStatusEl.style.color = '#94a3b8';
    aiStatusEl.textContent = tr('airender.wait', 'Making the picture with {name}…', { name: providerName('gemini') });
    try {
      const beforeUrl = hasResult
        ? canvas.toDataURL('image/png')
        : scene.snapshot(1280, 800, 'image/png');
      const res = await requestAiRender({
        imageDataUrl: beforeUrl,
        style: $('ai-style').value,
        prompt: $('ai-prompt').value,
        geometryLock: $('ai-geom-lock').value,
        quality: $('ai-quality').value,
        canUseCreditFn: canUseCredit,
        useCreditFn: useCredit,
      });
      if (!res.ok) {
        aiStatusEl.style.color = res.cancelled ? '#94a3b8' : '#fca5a5';
        aiStatusEl.textContent = res.error;
        if (res.needsConfig) refreshAiStatus();
        return;
      }
      aiResultUrl = res.dataUrl;
      aiImgBefore.src = beforeUrl;
      aiImgAfter.src = res.dataUrl;
      aiImgAfter.style.clipPath = 'inset(0 0 0 50%)';
      aiCmpRange.value = '50';
      aiCmpWrap.style.display = 'block';
      aiSliderRow.style.display = 'flex';
      aiDlBtn.disabled = false;
      aiSaveBtn.disabled = false;
      aiStatusEl.style.color = '#86efac';
      aiStatusEl.textContent = `AI Render ready (${res.model || 'Nano Banana'}). Drag slider to compare.`;
    } catch (err) {
      aiStatusEl.style.color = '#fca5a5';
      aiStatusEl.textContent = err?.message || 'AI Render failed.';
    } finally {
      aiBusy = false;
      aiRunBtn.disabled = false;
    }
  });

  aiDlBtn.addEventListener('click', () => {
    if (!aiResultUrl) return;
    const a = document.createElement('a');
    a.href = aiResultUrl;
    const slugName = String(getProject?.()?.name || 'spacio').replace(/[^a-z0-9_-]+/gi, '_');
    a.download = `${slugName}_ai_render.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  aiSaveBtn.addEventListener('click', () => {
    if (!aiResultUrl) return;
    if (typeof onSaveAiRender === 'function') {
      onSaveAiRender(aiResultUrl);
      aiStatusEl.style.color = '#86efac';
      aiStatusEl.textContent = 'Saved AI Render to current design option & Client Option Board.';
    }
  });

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
