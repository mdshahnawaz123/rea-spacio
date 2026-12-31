// T-058: Model-pinned comments panel & 3D screen-space numbered pin overlay.
// Plain text only (always escaped with H()), every visible string through tr(),
// responsive at 390 px, keyboard accessible, 1-step undo via pushUndo().
import * as THREE from 'three';
import { H, hostedInfo, me, setMyName, whoName } from './util.js';
import { tr } from './i18n.js';
import {
  COMMENT_LIMITS,
  listComments,
  commentWorldPos,
  isBuildingRemoved,
  addComment,
  addReply,
  toggleCommentDone,
  deleteComment,
  filterComments,
  sanitizeDisplayName,
} from './comments.js';

function injectStyles() {
  if (document.getElementById('cm-styles')) return;
  const st = document.createElement('style');
  st.id = 'cm-styles';
  st.textContent = `
    #cm-pins { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 25; }
    .cm-pin {
      position: absolute; transform: translate(-50%, -100%);
      width: 26px; height: 26px; border-radius: 50% 50% 50% 4px;
      background: #0f4c4a; color: #fff; border: 2px solid #fff;
      font: 700 11px/22px system-ui, sans-serif; text-align: center;
      box-shadow: 0 3px 10px rgba(15, 23, 42, .35); cursor: pointer;
      pointer-events: auto; user-select: none; transition: opacity .15s, transform .15s;
    }
    .cm-pin.done { background: #64748b; }
    .cm-pin.dim { opacity: 0.36; }
    .cm-pin.sel { transform: translate(-50%, -100%) scale(1.18); background: #0f172a; z-index: 2; }
    #comments-panel {
      position: fixed; top: 78px; right: 84px; width: min(360px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 115;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #comments-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #comments-panel {
        top: auto; bottom: 72px; right: 8px; left: 8px; width: auto;
        inset-inline: 8px; max-height: 52vh;
      }
    }
    .cm-head {
      display: flex; align-items: center; gap: 8px; padding: 10px 12px;
      border-bottom: 1px solid #e2e8f0; font-weight: 700;
    }
    .cm-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .cm-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .cm-btn {
      padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1;
      background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .cm-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .cm-btn.active { background: #1e293b; border-color: #1e293b; color: #fff; }
    .cm-btn.danger { color: #b91c1c; border-color: #fecaca; }
    .cm-input, .cm-select {
      padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px;
      font: inherit; font-size: 12px; background: #fff; color: #0f172a;
    }
    .cm-card {
      border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px;
      background: #f8fafc; cursor: pointer;
    }
    .cm-card.sel { border-color: #0f4c4a; background: #eff6ff; }
    .cm-card.done { opacity: 0.72; }
    .cm-badge {
      display: inline-block; padding: 1px 6px; border-radius: 99px;
      font-size: 10.5px; font-weight: 600; background: #e2e8f0; color: #334155;
    }
    .cm-badge.removed { background: #fef3c7; color: #92400e; }
    .cm-badge.done { background: #dcfce7; color: #166534; }
    .cm-replies { margin-top: 6px; padding-left: 10px; border-left: 2px solid #cbd5e1; display: grid; gap: 4px; }
    html[dir="rtl"] .cm-replies { padding-left: 0; padding-right: 10px; border-left: 0; border-right: 2px solid #cbd5e1; }
    .cm-hint { font-size: 12px; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 6px 8px; }
  `;
  document.head.appendChild(st);
}

export function mountComments({ S, scene, alt, pushUndo, markDirty, toast }) {
  injectStyles();

  // Screen-space pins container inside #vp
  const vp = document.getElementById('vp');
  let pinLayer = document.getElementById('cm-pins');
  if (!pinLayer && vp) {
    pinLayer = document.createElement('div');
    pinLayer.id = 'cm-pins';
    vp.appendChild(pinLayer);
  }

  // Floating panel
  let panel = document.getElementById('comments-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'comments-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let placing = false;
  let pendingHit = null; // { worldAt: [x,y,z], mass: massObj|null }
  let selectedId = null;
  let filterStatus = 'all'; // 'all' | 'open' | 'done'
  let filterScope = 'current'; // 'current' | 'all'
  let rafId = null;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tmpVec = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  let signedIn = '';                      // the account's name in the web version; the server writes it on the comment
  hostedInfo().then((h) => { signedIn = h?.hosted ? sanitizeDisplayName(h.user?.name || h.status?.user?.name || '') || tr('comments.me', 'Me') : ''; if (open) renderPanel(); });
  const currentAuthorName = () => signedIn || sanitizeDisplayName(me().name);
  const isHostedSignedIn = () => !!signedIn;
  /** Solid parts a ray meets, nearest first; lines and labels do not count. */
  const solid = (roots) => { raycaster.camera = scene.cam; return raycaster.intersectObjects(roots, true).filter((h) => h.object.isMesh); };

  function altById(id) {
    return (S.project?.alternatives || []).find((a) => a.id === id) || alt();
  }

  function setBtnPressed(on) {
    const b = document.getElementById('btool-comment');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function startPlacing() {
    placing = true;
    pendingHit = null;
    if (vp) vp.style.cursor = 'crosshair';
    renderPanel();
  }

  function stopPlacing() {
    placing = false;
    if (vp) vp.style.cursor = '';
    renderPanel();
  }

  function flyToComment(c) {
    const a = altById(c.alt);
    const wp = commentWorldPos(c, a);
    if (!wp || !scene?.orbit) return;
    selectedId = c.id;
    scene.orbit.target.set(wp[0], wp[2], -wp[1]);
    scene.orbit.r = Math.max(18, Math.min(scene.orbit.r, 85));
    scene.place();
    renderPanel();
    updatePinPositions();
  }

  function submitPending(text, authorVal) {
    if (!pendingHit || !S.project) return;
    if (!isHostedSignedIn() && authorVal != null && authorVal.trim()) {
      setMyName(authorVal.trim());
    }
    try {
      pushUndo();
      const created = addComment(S.project, {
        altId: alt()?.id || '',
        mass: pendingHit.mass,
        worldAt: pendingHit.worldAt,
        text,
        by: currentAuthorName(),
      });
      selectedId = created.id;
      pendingHit = null;
      stopPlacing();
      markDirty();
      renderPanel();
      syncPinElements();
      toast?.(tr('comments.added', 'Comment pinned.'));
    } catch (e) {
      toast?.(e.message);
    }
  }

  // Intercept click on #vp canvas when placing a comment
  function onCanvasClick(e) {
    if (!placing || !scene?.cam || !scene?.canvas) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();

    const rect = scene.canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, scene.cam);

    let worldAt = null;
    let hitMass = null;

    const massHits = solid(scene.gMass.children);
    if (massHits.length) {
      const hit = massHits[0];
      let obj = hit.object;
      let massId = null;
      while (obj && !massId) {
        massId = obj.userData?.mass || null;
        obj = obj.parent;
      }
      hitMass = (alt()?.masses || []).find((m) => m.id === massId) || null;
      worldAt = [hit.point.x, -hit.point.z, hit.point.y];
    } else {
      // the scene's zero is the building platform; sloping ground has a mesh of its own
      const land = scene.terrainMesh ? solid([scene.terrainMesh])[0] : null;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const pt = new THREE.Vector3();
      if (land) worldAt = [land.point.x, -land.point.z, land.point.y];
      else if (raycaster.ray.intersectPlane(plane, pt)) {
        worldAt = [pt.x, -pt.z, pt.y];
      }
    }

    if (!worldAt) return;
    pendingHit = { worldAt, mass: hitMass };
    placing = false;
    if (vp) vp.style.cursor = '';
    open = true;
    panel.style.display = 'flex';
    setBtnPressed(true);
    renderPanel();
    setTimeout(() => document.getElementById('cm-text-input')?.focus(), 20);
  }

  if (scene?.canvas) {
    scene.canvas.addEventListener('pointerdown', (e) => {
      if (placing && e.button === 0) {
        onCanvasClick(e);
      }
    }, true);
  }

  // Escape cancels placing or pending composer
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (placing || pendingHit)) {
      pendingHit = null;
      stopPlacing();
    }
  });

  function visibleComments() {
    const scopeAlt = filterScope === 'current' ? (alt()?.id || 'all') : 'all';
    return filterComments(S.project, { altId: scopeAlt, status: filterStatus });
  }

  function syncPinElements() {
    if (!pinLayer) return;
    pinLayer.innerHTML = '';
    const all = listComments(S.project);
    const curAltId = alt()?.id || '';
    all.forEach((c, idx) => {
      if (c.alt && curAltId && c.alt !== curAltId) return;
      if (isBuildingRemoved(c, alt())) return;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `cm-pin${c.done ? ' done' : ''}${selectedId === c.id ? ' sel' : ''}`;
      el.dataset.cid = c.id;
      el.textContent = String(idx + 1);
      el.title = `${c.by ? whoName(c.by) + ': ' : ''}${c.text}`;
      el.setAttribute('aria-label', `${tr('comments.pin_label', 'Comment pin')} ${idx + 1}: ${c.text}`);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        open = true;
        panel.style.display = 'flex';
        setBtnPressed(true);
        flyToComment(c);
      });
      pinLayer.appendChild(el);
    });
    updatePinPositions();
    ensureRaf();
  }

  let seenFrom = '', settled = 0, checked = true;
  function updatePinPositions(hidden = true) {
    if (!pinLayer || !scene?.cam || !scene?.canvas) return;
    const pins = pinLayer.querySelectorAll('.cm-pin');
    if (!pins.length) return;
    const rect = scene.canvas.getBoundingClientRect();
    const curAlt = alt();
    const list = listComments(S.project);
    const byId = new Map(list.map((c) => [c.id, c]));
    const camPos = scene.cam.position;

    for (const el of pins) {
      const c = byId.get(el.dataset.cid);
      const wp = c ? commentWorldPos(c, curAlt) : null;
      if (!wp) { el.style.display = 'none'; continue; }
      tmpVec.set(wp[0], wp[2], -wp[1]);
      const dist = camPos.distanceTo(tmpVec);
      const proj = tmpVec.clone().project(scene.cam);
      if (proj.z < -1 || proj.z > 1) { el.style.display = 'none'; continue; }
      const x = (proj.x + 1) * 0.5 * rect.width;
      const y = (1 - proj.y) * 0.5 * rect.height;
      el.style.display = 'block';
      el.style.left = `${x.toFixed(1)}px`;
      el.style.top = `${y.toFixed(1)}px`;

      // Occlusion check: dim if hidden behind a building
      if (!hidden) continue;
      let occluded = false;
      if (scene.gMass?.children?.length && dist > 0.5) {
        tmpDir.copy(tmpVec).sub(camPos).normalize();
        raycaster.set(camPos, tmpDir);
        raycaster.far = Math.max(0.1, dist - 0.45);
        const hits = solid(scene.gMass.children);
        if (hits.length > 0) occluded = true;
        raycaster.far = Infinity;
      }
      el.classList.toggle('dim', occluded);
    }
  }

  function ensureRaf() {
    if (rafId != null) return;
    const tick = () => {
      const hasPins = pinLayer && pinLayer.children.length > 0;
      if (!hasPins) { rafId = null; return; }
      // pins follow the camera on every frame; what stands in front of them is only looked at once the view rests
      const view = scene.cam.matrixWorld.elements.map((v) => v.toFixed(3)).join() + scene.canvas.clientWidth + 'x' + scene.canvas.clientHeight;
      if (view !== seenFrom) { seenFrom = view; settled = performance.now(); checked = false; updatePinPositions(false); }
      else if (!checked && performance.now() - settled > 200) { checked = true; updatePinPositions(true); }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function renderPanel() {
    if (!panel) return;
    const all = listComments(S.project);
    const shown = visibleComments();
    const indexMap = new Map(all.map((c, i) => [c.id, i + 1]));
    const openCount = all.filter((c) => !c.done).length;
    const doneCount = all.length - openCount;

    const composerHtml = pendingHit ? `
      <div class="cm-card sel" id="cm-composer">
        <div style="font-weight:600;margin-bottom:6px">${H(tr('comments.new_pin', 'New comment'))}${pendingHit.mass ? ` · ${H(pendingHit.mass.name || tr('comments.building', 'Building'))}` : ` · ${H(tr('comments.ground', 'Ground'))}`}</div>
        ${!isHostedSignedIn() ? `<input class="cm-input" id="cm-author" type="text" maxlength="${COMMENT_LIMITS.maxName}" value="${H(currentAuthorName())}" placeholder="${H(tr('comments.your_name', 'Your name'))}" style="width:100%;margin-bottom:6px">` : ''}
        <input class="cm-input" id="cm-text-input" type="text" maxlength="${COMMENT_LIMITS.maxText}" placeholder="${H(tr('comments.placeholder', 'Write a note and press Enter…'))}" style="width:100%">
        <div class="cm-row" style="margin-top:6px;justify-content:flex-end">
          <button type="button" class="cm-btn" id="cm-cancel-new">${H(tr('comments.cancel', 'Cancel'))}</button>
          <button type="button" class="cm-btn primary" id="cm-save-new">${H(tr('comments.save', 'Save'))}</button>
        </div>
      </div>` : '';

    const listHtml = shown.length ? shown.map((c) => {
      const num = indexMap.get(c.id) || 0;
      const cAlt = altById(c.alt);
      const removed = isBuildingRemoved(c, cAlt);
      const dateStr = c.when ? String(c.when).slice(0, 10) : '';
      const repliesHtml = (c.replies || []).length ? `<div class="cm-replies">${c.replies.map((r) => `
        <div style="font-size:12px"><b>${H(whoName(r.by) || tr('comments.guest', 'Guest'))}</b>: ${H(r.text)}</div>
      `).join('')}</div>` : '';
      return `
        <div class="cm-card${selectedId === c.id ? ' sel' : ''}${c.done ? ' done' : ''}" data-cm-card="${H(c.id)}">
          <div class="cm-row" style="justify-content:space-between">
            <div class="cm-row">
              <span class="cm-badge">#${num}</span>
              <b>${H(whoName(c.by) || tr('comments.guest', 'Guest'))}</b>
              <span style="font-size:11px;color:#64748b">${H(dateStr)}</span>
            </div>
            <div class="cm-row">
              ${removed ? `<span class="cm-badge removed">${H(tr('comments.building_removed', 'Building removed'))}</span>` : ''}
              ${c.done ? `<span class="cm-badge done">${H(tr('comments.done', 'Done'))}</span>` : ''}
            </div>
          </div>
          <div style="margin-top:4px;white-space:pre-wrap;word-break:break-word">${H(c.text)}</div>
          ${repliesHtml}
          <div class="cm-row" style="margin-top:6px">
            <input class="cm-input" data-cm-reply-in="${H(c.id)}" type="text" maxlength="${COMMENT_LIMITS.maxText}" placeholder="${H(tr('comments.reply_placeholder', 'Write a reply…'))}" style="flex:1;min-width:110px">
            <button type="button" class="cm-btn" data-cm-reply="${H(c.id)}">${H(tr('comments.reply', 'Reply'))}</button>
          </div>
          <div class="cm-row" style="margin-top:6px;justify-content:flex-end">
            <button type="button" class="cm-btn" data-cm-done="${H(c.id)}">${H(c.done ? tr('comments.reopen', 'Reopen') : tr('comments.mark_done', 'Mark done'))}</button>
            <button type="button" class="cm-btn danger" data-cm-del="${H(c.id)}">${H(tr('comments.delete', 'Delete'))}</button>
          </div>
        </div>`;
    }).join('') : `<div style="color:#64748b;font-size:12px;padding:8px 2px">${H(tr('comments.empty', 'No comments yet. Click Add comment, then click the model.'))}</div>`;

    panel.innerHTML = `
      <div class="cm-head">
        <span style="flex:1">${H(tr('comments.title', 'Comments'))} (${openCount}/${all.length})</span>
        <button type="button" class="cm-btn" id="cm-close" aria-label="${H(tr('comments.close', 'Close'))}">×</button>
      </div>
      <div class="cm-body">
        <div class="cm-row">
          <button type="button" class="cm-btn ${placing ? 'active' : 'primary'}" id="cm-place" style="flex:1">${H(placing ? tr('comments.cancel_place', 'Cancel placement') : tr('comments.add', 'Add comment'))}</button>
        </div>
        ${placing ? `<div class="cm-hint">${H(tr('comments.click_hint', 'Click a wall, roof or the ground to pin a comment.'))}</div>` : ''}
        ${composerHtml}
        <div class="cm-row">
          <select class="cm-select" id="cm-status" aria-label="${H(tr('comments.filter_status', 'Filter by status'))}" style="flex:1">
            <option value="all" ${filterStatus === 'all' ? 'selected' : ''}>${H(tr('comments.all', 'All'))} (${all.length})</option>
            <option value="open" ${filterStatus === 'open' ? 'selected' : ''}>${H(tr('comments.open', 'Open'))} (${openCount})</option>
            <option value="done" ${filterStatus === 'done' ? 'selected' : ''}>${H(tr('comments.done', 'Done'))} (${doneCount})</option>
          </select>
          <select class="cm-select" id="cm-scope" aria-label="${H(tr('comments.filter_design', 'Filter by design'))}" style="flex:1">
            <option value="current" ${filterScope === 'current' ? 'selected' : ''}>${H(tr('comments.this_design', 'This design'))}</option>
            <option value="all" ${filterScope === 'all' ? 'selected' : ''}>${H(tr('comments.all_designs', 'All designs'))}</option>
          </select>
        </div>
        ${listHtml}
      </div>
    `;

    panel.querySelector('#cm-close').onclick = () => {
      open = false;
      pendingHit = null;
      stopPlacing();
      panel.style.display = 'none';
      setBtnPressed(false);
    };
    panel.querySelector('#cm-place').onclick = () => {
      if (placing) stopPlacing();
      else startPlacing();
    };
    panel.querySelector('#cm-status').onchange = (e) => { filterStatus = e.target.value; renderPanel(); };
    panel.querySelector('#cm-scope').onchange = (e) => { filterScope = e.target.value; renderPanel(); };

    const txtIn = panel.querySelector('#cm-text-input');
    const authIn = panel.querySelector('#cm-author');
    if (txtIn) {
      txtIn.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          submitPending(txtIn.value, authIn?.value);
        } else if (e.key === 'Escape') {
          pendingHit = null;
          renderPanel();
        }
      };
      panel.querySelector('#cm-save-new').onclick = () => submitPending(txtIn.value, authIn?.value);
      panel.querySelector('#cm-cancel-new').onclick = () => { pendingHit = null; renderPanel(); };
    }

    panel.querySelectorAll('[data-cm-card]').forEach((card) => {
      card.onclick = (e) => {
        if (e.target.closest('button, input')) return;
        const c = listComments(S.project).find((x) => x.id === card.dataset.cmCard);
        if (c) flyToComment(c);
      };
    });
    panel.querySelectorAll('[data-cm-reply]').forEach((btn) => {
      const doReply = () => {
        const cid = btn.dataset.cmReply;
        const inp = panel.querySelector(`[data-cm-reply-in="${cid}"]`);
        if (!inp || !inp.value.trim()) return;
        try {
          pushUndo();
          addReply(S.project, cid, { text: inp.value, by: currentAuthorName() });
          markDirty();
          renderPanel();
          syncPinElements();
        } catch (err) { toast?.(err.message); }
      };
      btn.onclick = (e) => { e.stopPropagation(); doReply(); };
      const inp = panel.querySelector(`[data-cm-reply-in="${btn.dataset.cmReply}"]`);
      if (inp) inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); doReply(); } };
    });
    panel.querySelectorAll('[data-cm-done]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        pushUndo();
        toggleCommentDone(S.project, btn.dataset.cmDone);
        markDirty();
        renderPanel();
        syncPinElements();
      };
    });
    panel.querySelectorAll('[data-cm-del]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        pushUndo();
        deleteComment(S.project, btn.dataset.cmDel);
        if (selectedId === btn.dataset.cmDel) selectedId = null;
        markDirty();
        renderPanel();
        syncPinElements();
      };
    });
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      setBtnPressed(open);
      if (open) {
        startPlacing();
        syncPinElements();
      } else {
        pendingHit = null;
        stopPlacing();
      }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      setBtnPressed(true);
      renderPanel();
      syncPinElements();
    },
    refresh() {
      syncPinElements();
      if (open) renderPanel();
    },
    isOpen: () => open,
    isPlacing: () => placing,
  };
}
