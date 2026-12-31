// T-062: Noise source attribution ("ask a wall"), user point/line sources, noise walls, and before/after comparison.
// Uses buildNoiseEvaluator from sim/analysis.js (single solver) and formulas from noise-sources.js.
import { studyKey } from './metrics.js';
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { buildNoiseEvaluator } from './sim/analysis.js';
import {
  NOISE_FORMULAS,
  NOISE_LIMITS,
  makeNoiseSource,
  makeNoiseWall,
  compareNoiseRuns,
} from './noise-sources.js';

function injectStyles() {
  if (document.getElementById('ns-styles')) return;
  const st = document.createElement('style');
  st.id = 'ns-styles';
  st.textContent = `
    #noise-panel {
      position: fixed; top: 78px; right: 84px; width: min(370px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 118;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #noise-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #noise-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .ns-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .ns-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .ns-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .ns-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ns-input { padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .ns-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .ns-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .ns-btn.active { background: #1e293b; border-color: #1e293b; color: #fff; }
    .ns-btn.danger { color: #b91c1c; border-color: #fecaca; }
    .ns-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 4px; font-size: 12px; }
    .ns-hint { font-size: 12px; color: #0f4c4a; background: #f0fdfa; border: 1px solid #99f6e4; border-radius: 6px; padding: 6px 8px; }
  `;
  document.head.appendChild(st);
}

export function mountNoisePanel({ S, scene, getNoiseCtx, runNoiseStudy, pushUndo, markDirty, toast }) {
  injectStyles();

  let panel = document.getElementById('noise-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'noise-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let mode = null; // null | 'ask' | 'point' | 'line' | 'wall'
  let draftPts = [];
  let srcName = '';
  let srcLevelStr = ''; // Empty at start — no built-in levels
  let wallHeightStr = ''; // Empty at start
  let limitDbStr = ''; // Empty at start
  let askResult = null;
  let beforeSnap = null; // { units, hash }
  let extrasGroup = null;
  let lineGroup = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function setBtnPressed(on) {
    const b = document.getElementById('btool-noise');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function clearLine() {
    if (!lineGroup) return;
    lineGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    scene?.scene?.remove(lineGroup);
    lineGroup = null;
    if (scene) scene.need = true;
  }

  function drawAskLine(wallPt, srcPt) {
    clearLine();
    if (!wallPt || !srcPt || !scene?.scene) return;
    const g = new THREE.Group();
    g.name = 'gNoiseLine';
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(wallPt[0], wallPt[1], wallPt[2]),
      new THREE.Vector3(srcPt[0], srcPt[1], srcPt[2]),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: 0xdc2626 });
    g.add(new THREE.Line(geo, mat));
    lineGroup = g;
    scene.scene.add(g);
    scene.need = true;
  }

  function rebuildExtras3D() {
    if (!scene?.scene) return;
    if (extrasGroup) {
      extrasGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      scene.scene.remove(extrasGroup);
      extrasGroup = null;
    }
    const sources = S.project?.noiseSources || [];
    const walls = S.project?.noiseWalls || [];
    if (!sources.length && !walls.length) { scene.need = true; return; }

    const g = new THREE.Group();
    g.name = 'gNoiseExtras';
    const ptMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.6 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, transparent: true, opacity: 0.85, side: THREE.DoubleSide });

    for (const s of sources) {
      if (s.kind === 'point' && s.pts?.[0]) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), ptMat);
        mesh.position.set(s.pts[0][0], s.height ?? 1.5, -s.pts[0][1]);
        g.add(mesh);
      } else if (s.kind === 'line' && s.pts?.length >= 2) {
        const pts = s.pts.map((p) => new THREE.Vector3(p[0], s.height ?? 0.8, -p[1]));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xd97706 })));
      }
    }
    for (const w of walls) {
      if (!w.pts || w.pts.length < 2) continue;
      for (let i = 0; i < w.pts.length - 1; i++) {
        const a = w.pts[i], b = w.pts[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.2) continue;
        const h = w.height || 3;
        const geo = new THREE.BoxGeometry(len, h, 0.3);
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set((a[0] + b[0]) / 2, h / 2, -(a[1] + b[1]) / 2);
        mesh.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
        g.add(mesh);
      }
    }
    extrasGroup = g;
    scene.scene.add(g);
    scene.need = true;
  }

  function setMode(next) {
    mode = next;
    draftPts = [];
    const vp = document.getElementById('vp');
    if (vp) vp.style.cursor = next ? 'crosshair' : '';
    renderPanel();
  }

  function onCanvasPointer(e) {
    if (!mode || e.button !== 0 || !scene?.cam || !scene?.canvas) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    const rect = scene.canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, scene.cam);

    if (mode === 'ask') {
      const hits = scene.gMass ? raycaster.intersectObjects(scene.gMass.children, true) : [];
      if (!hits.length) {
        toast?.(tr('noise.click_wall_hint', 'Click a building wall to inspect its noise sources.'));
        return;
      }
      const p = hits[0].point;
      const wallPt = [p.x, p.y, p.z];
      const ctx = getNoiseCtx?.();
      if (!ctx) return;
      const ev = buildNoiseEvaluator(ctx);
      askResult = { key: askKey(), wallPt, ...ev.explain(wallPt, true) };
      drawAskLine(wallPt, askResult.loudestPt);
      setMode(null);
      return;
    }

    // Ground plane click (y = 0, platform zero)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pt = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, pt)) return;
    const planPt = [pt.x, -pt.z];

    if (mode === 'point') {
      try {
        if ((S.project.noiseSources || []).length >= NOISE_LIMITS.maxSources) throw new Error('Source limit reached.');
        const src = makeNoiseSource({ kind: 'point', name: srcName, levelDb: srcLevelStr, pts: [planPt] });
        pushUndo();
        S.project.noiseSources = [...(S.project.noiseSources || []), src];
        if (S.analysis.noise) S.analysis.noise.hash = 'changed';
        markDirty();
        rebuildExtras3D();
        setMode(null);
        toast?.(tr('noise.source_added', 'Noise source placed.'));
      } catch (err) { toast?.(err.message); }
      return;
    }

    if (mode === 'line' || mode === 'wall') {
      draftPts.push(planPt);
      if (draftPts.length < 2) {
        renderPanel();
        return;
      }
      try {
        if (mode === 'line') {
          if ((S.project.noiseSources || []).length >= NOISE_LIMITS.maxSources) throw new Error('Source limit reached.');
          const src = makeNoiseSource({ kind: 'line', name: srcName, levelDb: srcLevelStr, pts: draftPts });
          pushUndo();
          S.project.noiseSources = [...(S.project.noiseSources || []), src];
        } else {
          if ((S.project.noiseWalls || []).length >= NOISE_LIMITS.maxWalls) throw new Error('Wall limit reached.');
          const w = makeNoiseWall({ name: srcName, pts: draftPts, height: wallHeightStr });
          pushUndo();
          S.project.noiseWalls = [...(S.project.noiseWalls || []), w];
        }
        if (S.analysis.noise) S.analysis.noise.hash = 'changed';
        markDirty();
        rebuildExtras3D();
        setMode(null);
        toast?.(mode === 'line' ? tr('noise.source_added', 'Noise source placed.') : tr('noise.wall_added', 'Noise wall added.'));
      } catch (err) {
        draftPts = [];
        toast?.(err.message);
      }
    }
  }

  if (scene?.canvas) {
    scene.canvas.addEventListener('pointerdown', (e) => {
      if (mode && e.button === 0) onCanvasPointer(e);
    }, true);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mode) setMode(null);
  });

  // an answer belongs to one design and one set of sources and walls
  const askKey = () => `${S.altId}|${studyKey('noise', S.hash, S.project, { masses: S.project?.alternatives?.find((a) => a.id === S.altId)?.masses || [] })}`;

  function renderPanel() {
    if (!panel) return;
    if (askResult && askResult.key !== askKey()) {
      askResult = null;
      drawAskLine(null, null);
    }
    const sources = S.project?.noiseSources || [];
    const walls = S.project?.noiseWalls || [];
    const curRun = S.analysis?.noise?.alt === S.altId ? S.analysis.noise.result : null;
    const cmp = beforeSnap && curRun?.units ? compareNoiseRuns(beforeSnap.units, curRun.units, limitDbStr) : null;

    const askHtml = askResult ? `
      <div class="ns-card" id="ns-ask-result">
        <b>${H(tr('noise.point_total', 'Clicked wall: {db} dB(A)', { db: N(askResult.totalDb, 1) }))}</b>
        ${askResult.sources.length ? askResult.sources.slice(0, 6).map((s) => `
          <div class="ns-row"><span style="flex:1">${H(s.name)}</span><b>${N(s.db, 1)} dB</b><span style="color:#64748b">(${N(s.sharePct, 0)}%)</span></div>
        `).join('') : `<div style="color:#64748b">${H(tr('noise.no_sources', 'No active noise sources reach this wall.'))}</div>`}
      </div>` : '';

    const cmpHtml = cmp ? `
      <div class="ns-card" id="ns-compare-card">
        <b>${H(tr('noise.before_after', 'Before vs. After'))}</b>
        <div class="ns-row">
          <span style="color:#166534">${H(tr('noise.better', 'Better'))}: <b>${cmp.better}</b></span> ·
          <span style="color:#475569">${H(tr('noise.same', 'Same (±1 dB)'))}: <b>${cmp.same}</b></span> ·
          <span style="color:#b91c1c">${H(tr('noise.worse', 'Worse'))}: <b>${cmp.worse}</b></span>${cmp.added ? ` ·
          <span style="color:#1d4ed8">${H(tr('noise.new_homes', 'New homes, not compared'))}: <b>${cmp.added}</b></span>` : ''}
        </div>
        ${cmp.limitDb != null ? `<div>${H(tr('noise.above_limit', 'Homes above {l} dB(A): {b} → {a}', { l: cmp.limitDb, b: cmp.beforeAbove, a: cmp.afterAbove }))}</div>` : ''}
      </div>` : '';

    panel.innerHTML = `
      <div class="ns-head">
        <span style="flex:1">${H(tr('noise.panel_title', 'Noise sources & barriers'))}</span>
        <button type="button" class="ns-btn" id="ns-close" aria-label="${H(tr('noise.close', 'Close'))}">×</button>
      </div>
      <div class="ns-body">
        <div class="ns-row">
          <button type="button" class="ns-btn primary" id="ns-run" style="flex:1">${H(tr('noise.run', 'Run noise'))}</button>
          <button type="button" class="ns-btn ${mode === 'ask' ? 'active' : ''}" id="ns-ask">${H(tr('noise.ask_wall', 'Ask a wall'))}</button>
        </div>
        ${mode ? `<div class="ns-hint">${H(mode === 'ask' ? tr('noise.click_wall_hint', 'Click a building wall to inspect its noise sources.') : mode === 'point' ? tr('noise.click_point_hint', 'Click the ground to place the point source.') : draftPts.length ? tr('noise.click_second_hint', 'Click the second point to finish.') : tr('noise.click_first_hint', 'Click the start point on the ground.'))}</div>` : ''}
        ${askHtml}

        <div class="ns-card">
          <b>${H(tr('noise.add_title', 'Other sources & noise wall'))}</b>
          <div class="ns-grid">
            <label style="font-size:11px;color:#475569">${H(tr('noise.name', 'Name'))}<input class="ns-input" id="ns-name" value="${H(srcName)}" placeholder="${H(tr('noise.name_ph', 'e.g. Chiller / Rail'))}"></label>
            <label style="font-size:11px;color:#475569">${H(tr('noise.level_db', 'Level dB(A)'))}<input class="ns-input" id="ns-level" type="number" min="20" max="160" step="1" value="${H(srcLevelStr)}" placeholder="${H(tr('noise.level_ph', 'Lw or L25…'))}"></label>
          </div>
          <div class="ns-row">
            <button type="button" class="ns-btn ${mode === 'point' ? 'active' : ''}" id="ns-add-pt" style="flex:1">${H(tr('noise.place_point', 'Place point (Lw)'))}</button>
            <button type="button" class="ns-btn ${mode === 'line' ? 'active' : ''}" id="ns-add-line" style="flex:1">${H(tr('noise.draw_line', 'Draw line (L25)'))}</button>
          </div>
          <div class="ns-row" style="margin-top:4px">
            <input class="ns-input" id="ns-wall-h" type="number" min="0.5" max="20" step="0.5" value="${H(wallHeightStr)}" placeholder="${H(tr('noise.wall_h_ph', 'Wall height (m)…'))}" style="flex:1">
            <button type="button" class="ns-btn ${mode === 'wall' ? 'active' : ''}" id="ns-add-wall">${H(tr('noise.draw_wall', 'Draw noise wall'))}</button>
          </div>
          ${sources.map((s) => `<div class="ns-row" style="border-top:1px solid #e2e8f0;padding-top:4px"><span style="flex:1">${H(s.name)} (${s.kind}, ${s.levelDb} dB)</span><button type="button" class="ns-btn danger" data-ns-del-src="${H(s.id)}">×</button></div>`).join('')}
          ${walls.map((w) => `<div class="ns-row" style="border-top:1px solid #e2e8f0;padding-top:4px"><span style="flex:1">${H(w.name)} (${w.height} m)</span><button type="button" class="ns-btn danger" data-ns-del-wall="${H(w.id)}">×</button></div>`).join('')}
        </div>

        <div class="ns-card">
          <b>${H(tr('noise.before_after', 'Before vs. After'))}</b>
          <div class="ns-row">
            <button type="button" class="ns-btn" id="ns-save-before" ${curRun ? '' : 'disabled'}>${H(beforeSnap ? tr('noise.update_before', 'Update Before') : tr('noise.save_before', 'Save run as Before'))}</button>
            <input class="ns-input" id="ns-limit" type="number" min="30" max="100" step="1" value="${H(limitDbStr)}" placeholder="${H(tr('noise.limit_ph', 'Limit dB(A)…'))}" style="width:110px">
          </div>
        </div>
        ${cmpHtml}

        <details style="font-size:11.5px;color:#475569">
          <summary style="cursor:pointer;font-weight:600;color:#334155">${H(tr('noise.formulas_title', 'Formulas used'))}</summary>
          <ul style="margin:4px 0 0;padding-inline-start:16px">
            <li>${H(NOISE_FORMULAS.road)}</li>
            <li>${H(NOISE_FORMULAS.point)}</li>
            <li>${H(NOISE_FORMULAS.line)}</li>
            <li>${H(NOISE_FORMULAS.barrier)}</li>
          </ul>
        </details>
      </div>
    `;

    panel.querySelector('#ns-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setMode(null);
      clearLine();
      setBtnPressed(false);
    };
    panel.querySelector('#ns-run').onclick = async () => { await runNoiseStudy?.(); renderPanel(); };
    panel.querySelector('#ns-ask').onclick = () => setMode(mode === 'ask' ? null : 'ask');
    panel.querySelector('#ns-name').oninput = (e) => { srcName = e.target.value; };
    panel.querySelector('#ns-level').oninput = (e) => { srcLevelStr = e.target.value; };
    panel.querySelector('#ns-wall-h').oninput = (e) => { wallHeightStr = e.target.value; };
    panel.querySelector('#ns-limit').oninput = (e) => { limitDbStr = e.target.value; if (beforeSnap && curRun) renderPanel(); };
    panel.querySelector('#ns-add-pt').onclick = () => setMode(mode === 'point' ? null : 'point');
    panel.querySelector('#ns-add-line').onclick = () => setMode(mode === 'line' ? null : 'line');
    panel.querySelector('#ns-add-wall').onclick = () => setMode(mode === 'wall' ? null : 'wall');
    panel.querySelector('#ns-save-before').onclick = () => {
      if (!curRun?.units) return;
      beforeSnap = { units: structuredClone(curRun.units), hash: S.hash };
      toast?.(tr('noise.before_saved', 'Saved current run as Before.'));
      renderPanel();
    };
    panel.querySelectorAll('[data-ns-del-src]').forEach((b) => {
      b.onclick = () => {
        pushUndo();
        S.project.noiseSources = (S.project.noiseSources || []).filter((x) => x.id !== b.dataset.nsDelSrc);
        if (S.analysis.noise) S.analysis.noise.hash = 'changed';
        markDirty(); rebuildExtras3D(); renderPanel();
      };
    });
    panel.querySelectorAll('[data-ns-del-wall]').forEach((b) => {
      b.onclick = () => {
        pushUndo();
        S.project.noiseWalls = (S.project.noiseWalls || []).filter((x) => x.id !== b.dataset.nsDelWall);
        if (S.analysis.noise) S.analysis.noise.hash = 'changed';
        markDirty(); rebuildExtras3D(); renderPanel();
      };
    });
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) { rebuildExtras3D(); renderPanel(); }
      else { setMode(null); clearLine(); }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      rebuildExtras3D();
      renderPanel();
    },
    refresh() {
      rebuildExtras3D();
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    inspectPointForTest(wallPt) {
      const ctx = getNoiseCtx?.();
      if (!ctx) return null;
      const ev = buildNoiseEvaluator(ctx);
      askResult = { key: askKey(), wallPt, ...ev.explain(wallPt, true) };
      drawAskLine(wallPt, askResult.loudestPt);
      renderPanel();
      return askResult;
    },
    hasAskLine: () => Boolean(lineGroup),
    isOpen: () => open,
  };
}
