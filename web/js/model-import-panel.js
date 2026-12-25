// T-060: Reference OBJ / IFC model import dialog & 3D neutral mesh renderer.
// Full 3D mesh stays in this browser session only; simplified outline & height are stored in project.referenceModels.
// Never sends files to any server or AI service. Never affects GFA, homes, cost, or checks.
import { planOutline } from './model-import-outline.js';
import * as THREE from 'three';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import {
  IMPORT_LIMITS,
  precheckImportFile,
  parseReferenceModel,
  transformOutline,
  toStoredReferenceModel,
} from './model-import.js';

function injectStyles() {
  if (document.getElementById('rm-styles')) return;
  const st = document.createElement('style');
  st.id = 'rm-styles';
  st.textContent = `
    #refmodel-panel {
      position: fixed; top: 78px; right: 84px; width: min(370px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 117;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #refmodel-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #refmodel-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .rm-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .rm-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .rm-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .rm-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .rm-grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
    .rm-input, .rm-select { padding: 5px 7px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .rm-btn { padding: 6px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; }
    .rm-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .rm-btn.danger { color: #b91c1c; border-color: #fecaca; }
    .rm-note { font-size: 11.5px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; }
    .rm-err { font-size: 12px; color: #991b1b; background: #fee2e2; border: 1px solid #fecaca; border-radius: 6px; padding: 6px 8px; }
    .rm-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
  `;
  document.head.appendChild(st);
}

/** Sync reference models marked `asNeighbour = true` into `project.site.context.buildings`. */
export function syncRefModelsToNeighbours(project) {
  if (!project?.site) return false;
  project.site.context ||= { buildings: [], roads: [] };
  const prev = project.site.context.buildings || [];
  const nonRef = prev.filter((b) => !b?.refModelId);
  const refNeighbours = [];
  for (const rm of project.referenceModels || []) {
    if (!rm?.asNeighbour || !rm.visible || !rm.outer?.length) continue;
    const ring = transformOutline(rm.outer, rm.pos, rm.rotDeg);
    if (ring.length >= 3) {
      refNeighbours.push({
        outer: ring,
        h: Math.max(1, Number(rm.height) || 10),
        refModelId: rm.id,
        name: rm.name,
      });
    }
  }
  const changed = prev.length !== nonRef.length + refNeighbours.length ||
    JSON.stringify(prev.filter((b) => b?.refModelId)) !== JSON.stringify(refNeighbours);
  if (changed) {
    project.site.context.buildings = [...nonRef, ...refNeighbours];
  }
  return changed;
}

export function mountModelImport({ S, scene, pushUndo, markDirty, commit, toast }) {
  injectStyles();

  let panel = document.getElementById('refmodel-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'refmodel-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let busy = false;
  let lastError = '';
  let objUnit = 'm';
  let objUp = 'z';
  let worker = null;
  let reqSeq = 0;

  // Session-only full 3D triangle buffers: id -> Float32Array (REA Z-up metres)
  const sessionMeshes = new Map();
  let group3d = null;

  function setBtnPressed(on) {
    const b = document.getElementById('btool-ref-model');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function parseInWorker(payload) {
    return new Promise((resolve) => {
      if (typeof Worker !== 'function') {
        resolve(parseReferenceModel(payload));
        return;
      }
      try {
        if (!worker) worker = new Worker('/js/model-import.worker.js', { type: 'module' });
        const id = ++reqSeq;
        const cleanup = () => {
          worker.removeEventListener('message', onMsg);
          worker.removeEventListener('error', onErr);
        };
        const onMsg = (ev) => {
          if (ev.data?.id === id) { cleanup(); resolve(ev.data.result); }
        };
        const onErr = () => {
          cleanup();
          resolve(parseReferenceModel(payload));
        };
        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', onErr);
        worker.postMessage({ id, payload });
      } catch (_) {
        resolve(parseReferenceModel(payload));
      }
    });
  }

  function rebuild3D() {
    if (!scene?.scene) return;
    if (group3d) {
      group3d.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      scene.scene.remove(group3d);
      group3d = null;
    }
    const list = S.project?.referenceModels || [];
    if (!list.length) { scene.need = true; return; }

    const root = new THREE.Group();
    root.name = 'gReferenceModels';
    const mat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.85,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });

    for (const rm of list) {
      if (!rm.visible) continue;
      const g = new THREE.Group();
      const pos = rm.pos || [0, 0, 0];
      // Scene zero is the building platform; never add D.platform!
      g.position.set(pos[0] || 0, pos[2] || 0, -(pos[1] || 0));
      g.rotation.y = ((Number(rm.rotDeg) || 0) * Math.PI) / 180;

      const rawPos = sessionMeshes.get(rm.id);
      if (rawPos && rawPos.length >= 9) {
        // Convert REA Z-up [x, y, z] -> Three.js Y-up [x, z, -y]
        const threePos = new Float32Array(rawPos.length);
        for (let i = 0; i < rawPos.length; i += 3) {
          threePos[i] = rawPos[i];
          threePos[i + 1] = rawPos[i + 2];
          threePos[i + 2] = -rawPos[i + 1];
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(threePos, 3));
        geo.computeVertexNormals();
        g.add(new THREE.Mesh(geo, mat.clone()));
      } else if (rm.outer?.length >= 3 && rm.height > 0) {
        // Simplified outline prism after reloading a saved project (session mesh not stored)
        const sh = new THREE.Shape(rm.outer.map((p) => new THREE.Vector2(p[0], p[1])));
        const geo = new THREE.ExtrudeGeometry(sh, { depth: rm.height, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, rm.minZ || 0, 0);
        g.add(new THREE.Mesh(geo, mat.clone()));
      }
      root.add(g);
    }

    group3d = root;
    scene.scene.add(root);
    scene.need = true;
  }

  async function importFile(file) {
    if (!file || !S.project) return;
    lastError = '';
    const pre = precheckImportFile(file.name, file.size);
    if (!pre.ok) {
      lastError = pre.error;
      renderPanel();
      return;
    }
    if ((S.project.referenceModels || []).length >= IMPORT_LIMITS.maxRefModels) {
      lastError = tr('refmodel.limit_reached', 'Maximum of 20 reference models reached.');
      renderPanel();
      return;
    }
    busy = true;
    renderPanel();
    try {
      const text = await file.text();
      const res = await parseInWorker({
        fileName: file.name,
        text,
        byteLength: file.size,
        unit: objUnit,
        upAxis: objUp,
      });
      if (!res?.ok) {
        lastError = res?.error || tr('refmodel.parse_failed', 'Could not read this model file.');
        busy = false;
        renderPanel();
        return;
      }
      pushUndo();
      const real = planOutline(res.positions);
      const stored = toStoredReferenceModel(real ? { ...res, outer: real } : res, { name: file.name, asNeighbour: false });
      if (!real) stored.outlineApprox = true;
      S.project.referenceModels = [...(S.project.referenceModels || []), stored];
      sessionMeshes.set(stored.id, res.positions);
      // Do NOT touch site.context.buildings when asNeighbour is false (preserves designHash!)
      markDirty();
      rebuild3D();
      toast?.(tr('refmodel.imported', 'Reference model loaded.'));
    } catch (err) {
      lastError = err?.message || tr('refmodel.parse_failed', 'Could not read this model file.');
    } finally {
      busy = false;
      renderPanel();
    }
  }

  function updateRef(id, patch, affectsNeighbours = false) {
    const list = S.project?.referenceModels || [];
    const rm = list.find((x) => x.id === id);
    if (!rm) return;
    pushUndo();
    Object.assign(rm, patch);
    if (affectsNeighbours || rm.asNeighbour) {
      const changed = syncRefModelsToNeighbours(S.project);
      if (changed) commit?.();
      else markDirty();
    } else {
      markDirty();
    }
    rebuild3D();
    renderPanel();
  }

  function removeRef(id) {
    const list = S.project?.referenceModels || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const wasNeighbour = !!list[idx].asNeighbour;
    pushUndo();
    list.splice(idx, 1);
    sessionMeshes.delete(id);
    if (wasNeighbour) {
      syncRefModelsToNeighbours(S.project);
      commit?.();
    } else {
      markDirty();
    }
    rebuild3D();
    renderPanel();
  }

  function renderPanel() {
    if (!panel) return;
    const list = S.project?.referenceModels || [];
    const cardsHtml = list.length ? list.map((rm) => {
      const hasFull = sessionMeshes.has(rm.id);
      const sum = rm.summary;
      const typeStr = sum?.byType
        ? Object.entries(sum.byType).slice(0, 4).map(([t, c]) => `${t.replace(/^IFC/, '')} ${c.read}/${c.total}`).join(' · ')
        : '';
      const readLine = sum && rm.format === 'ifc'
        ? `${sum.readElements} / ${sum.totalElements} ${tr('refmodel.elements_read', 'elements read')}${typeStr ? ` (${typeStr})` : ''}`
        : `${N(rm.triangles)} ${tr('refmodel.triangles', 'triangles')} · ${N(rm.height, 1)} m`;
      return `
        <div class="rm-card" data-rm-id="${H(rm.id)}">
          <div class="rm-row" style="justify-content:space-between">
            <b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px">${H(rm.name)}</b>
            <span style="font-size:11px;color:#64748b">${H(rm.format.toUpperCase())} · ${H(rm.unit)}</span>
          </div>
          <div style="font-size:11.5px;color:#475569">${H(readLine)}${hasFull ? '' : ` · ${H(tr('refmodel.outline_only', 'saved outline only'))}`}</div>
          <div class="rm-grid3">
            <label style="font-size:11px;color:#475569">X (m)<input class="rm-input" type="number" step="1" data-rm-pos="${H(rm.id)}:0" value="${rm.pos?.[0] || 0}"></label>
            <label style="font-size:11px;color:#475569">Y (m)<input class="rm-input" type="number" step="1" data-rm-pos="${H(rm.id)}:1" value="${rm.pos?.[1] || 0}"></label>
            <label style="font-size:11px;color:#475569">Z (m)<input class="rm-input" type="number" step="0.5" data-rm-pos="${H(rm.id)}:2" value="${rm.pos?.[2] || 0}"></label>
          </div>
          <div class="rm-row">
            <label style="font-size:11px;color:#475569;flex:1">${H(tr('refmodel.turn_deg', 'Turn (°)'))}
              <input class="rm-input" type="number" step="5" data-rm-rot="${H(rm.id)}" value="${rm.rotDeg || 0}">
            </label>
          </div>
          <label class="rm-row" style="font-size:12px;cursor:pointer">
            <input type="checkbox" data-rm-nbr="${H(rm.id)}" ${rm.asNeighbour ? 'checked' : ''}>
            <span>${H(tr('refmodel.as_neighbour', 'Counts as a neighbour for sun and views'))}</span>
          </label>
          ${rm.outlineApprox ? `<div style="font-size:11px;color:#92400e">${H(tr('refmodel.outline_wide', 'The saved outline is wider than the model, so its shadow as a neighbour can be too large.'))}</div>` : ''}
          <div class="rm-row" style="justify-content:flex-end">
            <button type="button" class="rm-btn" data-rm-vis="${H(rm.id)}">${H(rm.visible ? tr('refmodel.hide', 'Hide') : tr('refmodel.show', 'Show'))}</button>
            <button type="button" class="rm-btn danger" data-rm-del="${H(rm.id)}">${H(tr('refmodel.remove', 'Remove'))}</button>
          </div>
        </div>`;
    }).join('') : `<div class="rm-note">${H(tr('refmodel.empty', 'No reference models loaded yet.'))}</div>`;

    panel.innerHTML = `
      <div class="rm-head">
        <span style="flex:1">${H(tr('refmodel.title', 'Reference model (OBJ / IFC)'))}</span>
        <button type="button" class="rm-btn" id="rm-close" aria-label="${H(tr('refmodel.close', 'Close'))}">×</button>
      </div>
      <div class="rm-body">
        <div class="rm-note">${H(tr('refmodel.session_note', 'Read in your browser only (never uploaded). Full mesh stays for this session only; a simplified outline and height are saved with the project. Never counted in GFA, homes, cost or checks.'))}</div>
        <div class="rm-grid">
          <label style="font-size:11px;color:#475569">${H(tr('refmodel.obj_units', 'OBJ units'))}
            <select class="rm-select" id="rm-unit">
              ${['m', 'cm', 'mm', 'ft', 'in'].map((u) => `<option value="${u}" ${objUnit === u ? 'selected' : ''}>${u}</option>`).join('')}
            </select>
          </label>
          <label style="font-size:11px;color:#475569">${H(tr('refmodel.obj_up', 'OBJ up axis'))}
            <select class="rm-select" id="rm-up">
              <option value="z" ${objUp === 'z' ? 'selected' : ''}>Z up</option>
              <option value="y" ${objUp === 'y' ? 'selected' : ''}>Y up</option>
            </select>
          </label>
        </div>
        <div class="rm-row">
          <input type="file" id="rm-file" accept=".obj,.ifc,.skp,.3ds" style="display:none">
          <button type="button" class="rm-btn primary" id="rm-pick" style="flex:1" ${busy ? 'disabled' : ''}>${H(busy ? tr('refmodel.reading', 'Reading model…') : tr('refmodel.choose_file', 'Import OBJ or IFC…'))}</button>
        </div>
        ${lastError ? `<div class="rm-err" id="rm-error">${H(lastError)}</div>` : ''}
        ${cardsHtml}
      </div>
    `;

    panel.querySelector('#rm-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
      setBtnPressed(false);
    };
    panel.querySelector('#rm-unit').onchange = (e) => { objUnit = e.target.value; };
    panel.querySelector('#rm-up').onchange = (e) => { objUp = e.target.value; };
    const fileIn = panel.querySelector('#rm-file');
    panel.querySelector('#rm-pick').onclick = () => fileIn.click();
    fileIn.onchange = () => { if (fileIn.files?.[0]) importFile(fileIn.files[0]); fileIn.value = ''; };

    panel.querySelectorAll('[data-rm-pos]').forEach((inp) => {
      inp.onchange = () => {
        const [id, axis] = inp.dataset.rmPos.split(':');
        const rm = (S.project?.referenceModels || []).find((x) => x.id === id);
        if (!rm) return;
        const pos = [...(rm.pos || [0, 0, 0])];
        pos[+axis] = parseFloat(inp.value) || 0;
        updateRef(id, { pos });
      };
    });
    panel.querySelectorAll('[data-rm-rot]').forEach((inp) => {
      inp.onchange = () => updateRef(inp.dataset.rmRot, { rotDeg: parseFloat(inp.value) || 0 });
    });
    panel.querySelectorAll('[data-rm-nbr]').forEach((cb) => {
      cb.onchange = () => updateRef(cb.dataset.rmNbr, { asNeighbour: !!cb.checked }, true);
    });
    panel.querySelectorAll('[data-rm-vis]').forEach((btn) => {
      btn.onclick = () => {
        const rm = (S.project?.referenceModels || []).find((x) => x.id === btn.dataset.rmVis);
        if (rm) updateRef(rm.id, { visible: !rm.visible }, !!rm.asNeighbour);
      };
    });
    panel.querySelectorAll('[data-rm-del]').forEach((btn) => {
      btn.onclick = () => removeRef(btn.dataset.rmDel);
    });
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
      rebuild3D();
      if (open) renderPanel();
    },
    importTextForTest(fileName, text, opts = {}) {
      objUnit = opts.unit || objUnit;
      objUp = opts.upAxis || objUp;
      const blob = new File([text], fileName, { type: 'text/plain' });
      return importFile(blob);
    },
    isOpen: () => open,
  };
}
