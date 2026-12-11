import { formatBridgeMarkupsHTML } from './mt-bridge.js';

// "Masterplan Twin" panel: connect to it, pick a model it has already read, and bring its outline in here.
// The key is typed once and kept by this computer's REA Spacio server, never by the browser.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
const BTN = 'font:inherit;font-weight:600;padding:6px 12px;border:0;border-radius:8px;color:#fff;cursor:pointer';
const IN = 'font:inherit;padding:5px 7px;border:1px solid #cbd5e1;border-radius:7px';

/** api: settings, connect, clear, models, outline, plotPoints, autoPlace, summary, createDesign, addContext */
export function setupMtPanel(api) {
  let el = null, models = [], cached = [], current = null, place = { dx: 0, dy: 0, rot: 0 }, busy = false;
  const $ = (q) => el.querySelector(q);

  function build() {
    el = document.createElement('div');
    el.id = 'mt-panel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Masterplan Twin models');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:92px;z-index:1600;width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 140px);overflow:auto;display:none;flex-direction:column;gap:10px;padding:14px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 18px 50px rgba(15,23,42,.25);font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <b style="font-size:14px">Masterplan Twin models</b>
        <button id="mt-close" type="button" aria-label="Close" style="border:0;background:none;font-size:18px;cursor:pointer;color:#64748b">×</button>
      </div>
      <div style="color:#475569">Masterplan Twin holds the IFC files and has already read them. This brings over what early design needs: storeys, their footprints, and the rooms and homes on them.</div>
      <section id="mt-conn" style="border-top:1px solid #e2e8f0;padding-top:10px"></section>
      <section id="mt-list" style="border-top:1px solid #e2e8f0;padding-top:10px"></section>
      <section id="mt-markups" style="border-top:1px solid #e2e8f0;padding-top:10px"></section>
      <section id="mt-use" aria-live="polite"></section>
      <div id="mt-note" style="color:#475569;font-size:12px"></div>`;
    document.body.appendChild(el);
    $('#mt-close').onclick = close;
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.target.tagName === 'INPUT') e.stopPropagation(); });
  }
  const note = (m, bad) => { const n = $('#mt-note'); n.textContent = m || ''; n.style.color = bad ? '#b91c1c' : '#475569'; };

  async function drawConnection() {
    const s = await api.settings();
    const c = $('#mt-conn');
    if (s.configured) {
      c.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <b style="color:#15803d">Connected (${s.allow_remote ? 'another computer' : 'this computer'})</b><span class="muted" style="color:#64748b">${esc(s.url)}${s.label ? ` · key “${esc(s.label)}”` : ''} · contract ${s.contract}</span>
        <button id="mt-forget" type="button" style="${BTN};background:#fff;color:#0f172a;border:1px solid #cbd5e1">Remove connection</button></div>`;
      $('#mt-forget').onclick = async () => { await api.clear(); current = null; await refresh(); note('The connection was removed. Models already saved here are kept.'); };
    } else {
      c.innerHTML = `<b>Connect to Masterplan Twin</b>
        <div style="color:#475569;margin:2px 0 6px">In Masterplan Twin, an administrator makes a read-only key (Settings → keys). Paste it here. Only an address on this computer is accepted unless the owner started REA Spacio with SPACIO_ALLOW_REMOTE_BRIDGE=1 (then https only).</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <label>Address <input id="mt-url" type="text" value="${esc(s.url || 'http://127.0.0.1:8810')}" placeholder="http://127.0.0.1:8810" style="${IN};width:210px"></label>
          <label>Read-only key <input id="mt-token" type="password" autocomplete="off" placeholder="paste the key" style="${IN};width:210px"></label>
          <button id="mt-connect" type="button" style="${BTN};background:#2563eb">Connect</button></div>`;
      $('#mt-connect').onclick = async () => {
        const url = $('#mt-url').value.trim(), token = $('#mt-token').value.trim();
        note('Connecting…');
        const r = await api.connect({ url, token });
        note(r.ok ? r.message : r.error, !r.ok);
        if (r.ok) await refresh();
      };
    }
  }

  async function drawModels() {
    const r = await api.models();
    models = r.models || [];
    cached = r.cached || [];
    const l = $('#mt-list');
    const rows = models.map((m) => `<tr><td style="padding:3px 8px 3px 0">${esc(m.name)}${m.project_confidential ? ' <span style="color:#b45309;font-size:11px">confidential</span>' : ''}</td>
      <td style="padding:3px 8px;color:#475569">${esc(m.project_name || '')}</td><td style="padding:3px 8px;color:#475569">v${m.version}</td>
      <td style="padding:3px 8px;color:${m.has_outline ? '#15803d' : '#b45309'}">${esc(m.status)}</td>
      <td style="padding:3px 0"><button type="button" data-mt-read="${m.id}" ${m.has_outline ? '' : 'disabled'} style="${BTN};background:#2563eb;padding:3px 10px;${m.has_outline ? '' : 'opacity:.5;cursor:not-allowed'}">Read</button></td></tr>`).join('');
    const cachedRows = cached.map((c) => `<tr><td style="padding:3px 8px 3px 0">${esc(c.name)}</td><td style="padding:3px 8px;color:#475569">${esc(c.project_name || '')}</td>
      <td style="padding:3px 8px;color:#475569">v${c.version ?? '–'} · ${c.storeys} storeys</td><td style="padding:3px 8px;color:#475569">saved ${esc((c.saved_at || '').replace('T', ' ').replace('Z', ''))}</td>
      <td style="padding:3px 0"><button type="button" data-mt-cached="${c.model_id}" style="${BTN};background:#0f172a;padding:3px 10px">Open saved</button></td></tr>`).join('');
    l.innerHTML = `<b>Models</b>
      ${r.ok ? (rows ? `<table style="border-collapse:collapse;margin-top:4px;width:100%">${rows}</table>` : '<div style="color:#b45309;margin-top:4px">This key can see no models yet.</div>')
             : `<div style="color:#b45309;margin-top:4px">⚡ <b>Offline Mode:</b> ${esc(r.error || 'Masterplan Twin could not be reached.')} You can work directly from the offline copies saved below or import local files.</div>`}
      ${cachedRows ? `<div style="margin-top:10px;color:#475569"><b>Saved on this computer</b> (usable offline without Masterplan Twin)</div><table style="border-collapse:collapse;margin-top:2px;width:100%">${cachedRows}</table>` : ''}`;
    l.querySelectorAll('[data-mt-read]').forEach((b) => (b.onclick = () => read(+b.dataset.mtRead, false)));
    l.querySelectorAll('[data-mt-cached]').forEach((b) => (b.onclick = () => read(+b.dataset.mtCached, true)));
  }

  async function drawMarkups() {
    const box = $('#mt-markups');
    if (!box || typeof api.markups !== 'function') return;
    try {
      const r = await api.markups();
      const list = Array.isArray(r?.markups) ? r.markups : [];
      box.innerHTML = `<b>✏️ Review markups from Masterplan Twin${list.length ? ` (${list.length})` : ''}</b>${
        r?.ok === false
          ? `<div style="color:#64748b;font-size:12px;margin-top:4px;">Connect to Masterplan Twin to view stakeholder review markups.</div>`
          : formatBridgeMarkupsHTML(list)
      }`;
      box.querySelectorAll('[data-mt-markup]').forEach((btn) => {
        btn.onclick = () => {
          const mk = list[Number(btn.dataset.mtMarkup)];
          if (!mk) return;
          document.getElementById('mt-markup-lightbox')?.remove();
          const lb = document.createElement('div');
          lb.id = 'mt-markup-lightbox';
          lb.style.cssText = 'position:fixed;inset:0;z-index:4900;background:rgba(15,23,42,.72);display:flex;align-items:center;justify-content:center;padding:16px;';
          lb.innerHTML = `<div style="max-width:780px;width:96vw;background:#fff;color:#0f172a;border-radius:12px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.4);">
            <div style="background:#0f172a;color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
              <b>${esc(mk.title)}</b>
              <button type="button" id="mt-mk-close" style="background:none;border:0;color:#fff;font-size:18px;cursor:pointer;">×</button>
            </div>
            <div style="padding:14px;display:flex;flex-direction:column;gap:8px;">
              ${mk.snapshot_png_base64 ? `<img src="${esc(mk.snapshot_png_base64)}" style="max-width:100%;max-height:65vh;object-fit:contain;border-radius:8px;border:1px solid #cbd5e1;background:#0f172a;"/>` : ''}
              <div style="font-size:12.5px;color:#334155;">${esc(mk.description || 'No description')}</div>
              <div style="font-size:11.5px;color:#64748b;">Project: ${esc(mk.project_name)} · Status: ${esc(mk.status)} · By ${esc(mk.creation_author)}${mk.concept_option_name ? ` · Option: ${esc(mk.concept_option_name)}` : ''}</div>
            </div>
          </div>`;
          document.body.appendChild(lb);
          lb.querySelector('#mt-mk-close').onclick = () => lb.remove();
          lb.onclick = (e) => { if (e.target === lb) lb.remove(); };
        };
      });
    } catch {
      box.innerHTML = '';
    }
  }

  async function read(id, fromCache) {
    if (busy) return;
    busy = true;
    note(fromCache ? 'Opening the saved copy…' : 'Reading the model from Masterplan Twin… a large model takes a moment.');
    try {
      const r = await api.outline(id, fromCache);
      if (!r.ok) { note(r.error, true); current = null; drawUse(); return; }
      current = r.outline;
      const s = api.summary(current);
      if (!s.ok) { note(s.problem, true); current = null; drawUse(); return; }
      place = api.autoPlace(current, api.plotPoints());
      note(`${r.source === 'cache' ? 'From the copy saved here' : 'Read from Masterplan Twin'}${r.note ? ' · ' + r.note : ''}`);
      drawUse();
    } catch (e) {
      note(e.message || 'The model could not be read.', true);
    } finally { busy = false; }
  }

  function drawUse() {
    const u = $('#mt-use');
    if (!current) { u.innerHTML = ''; return; }
    const s = api.summary(current);
    u.innerHTML = `<div style="border-top:1px solid #e2e8f0;padding-top:10px"><b>${esc(s.model)}</b> <span style="color:#64748b">v${s.version} · ${esc(s.project)}</span>
      <div style="margin-top:4px">${s.storeys} storeys (${s.withFootprint} with a footprint) · ${s.stacks} building${s.stacks === 1 ? '' : 's'} after stacking repeated floors · footprint ${n0(s.footprint)} m²${s.height ? ` · height ${s.height} m` : ''}</div>
      <div style="color:#475569">${n0(s.rooms)} rooms${s.roomsCut ? ' (the list was cut: the model has more)' : ''} · ${n0(s.units)} homes listed</div>
      ${s.skippedTotal ? `<details style="margin-top:4px"><summary style="cursor:pointer;color:#b45309">${s.skippedTotal} thing(s) could not be read</summary><ul style="margin:4px 0 0 18px">${s.skipped.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
      <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <b>Place it</b>
        <label>east <input id="mt-dx" type="number" step="0.5" value="${place.dx}" style="${IN};width:80px"></label>
        <label>north <input id="mt-dy" type="number" step="0.5" value="${place.dy}" style="${IN};width:80px"></label>
        <label>turn <input id="mt-rot" type="number" step="5" value="${place.rot}" style="${IN};width:70px"> °</label>
        <button id="mt-centre" type="button" style="${BTN};background:#fff;color:#0f172a;border:1px solid #cbd5e1">Centre on plot</button></div>
      <div style="color:#64748b;font-size:12px;margin-top:2px">${esc(place.basis || '')}</div>
      <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center">
        <button id="mt-design" type="button" style="${BTN};background:#16a34a">Create a design from it</button>
        <button id="mt-context" type="button" style="${BTN};background:#0f172a">Add as context</button>
        <span style="color:#64748b;font-size:12px">A design can be edited here like any other building. Context is a read-only neighbour.</span></div></div>`;
    const num = (id, key) => { const i = $(id); i.onchange = () => { const v = parseFloat(i.value); if (isFinite(v)) { place = { ...place, [key]: v }; } }; };
    num('#mt-dx', 'dx'); num('#mt-dy', 'dy'); num('#mt-rot', 'rot');
    $('#mt-centre').onclick = () => { place = api.autoPlace(current, api.plotPoints()); drawUse(); };
    $('#mt-design').onclick = () => { const r = api.createDesign(current, place); if (r) { note(''); close(); } };
    $('#mt-context').onclick = () => { const r = api.addContext(current, place); if (r) { note(''); close(); } };
  }

  async function refresh() { await drawConnection(); await drawModels(); await drawMarkups(); drawUse(); }
  async function open() {
    if (!el) build();
    el.style.display = 'flex';
    note('');
    await refresh();
    el.tabIndex = -1;
    el.focus();
  }
  function close() { if (el) el.style.display = 'none'; }
  return { open, close, isOpen: () => !!el && el.style.display !== 'none', refresh, read, current: () => current, place: () => place };
}
