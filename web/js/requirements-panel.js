// "Describe your building" panel: the user writes the requirements, sees what was understood, then creates the massing.
// Reading happens in the browser by fixed rules (requirements-massing.js): no AI service is called.
import { autoTranslate } from './dom-i18n.js';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v) => Math.round(v).toLocaleString('en-US');
const EXAMPLES = [
  '20 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA',
  'Courtyard apartments, 8 floors, no podium, 40% coverage',
  'G+12 office building, U shape, FAR 3.5',
  '250 apartments in parallel slabs, max 10 storeys',
  'Villa, ground plus 1, 4 bedrooms, majlis 30 m2, pool, 3 cars',
  'Twin villas, 3 bedrooms, G+1, maid room, no pool',
];

/** api: { preview(text) -> {req, result} | {error}, create(preview) -> message } */
export function setupRequirements(api) {
  let el = null, last = null;
  const build = () => {
    el = document.createElement('div');
    el.id = 'req-panel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Describe your building');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:92px;z-index:1600;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 140px);overflow:auto;display:none;flex-direction:column;gap:8px;padding:14px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 18px 50px rgba(15,23,42,.25);font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <b style="font-size:14px">Describe your building</b>
        <button id="req-close" type="button" aria-label="Close" style="border:0;background:none;font-size:18px;cursor:pointer;color:#64748b">×</button>
      </div>
      <div style="color:#475569">Write the requirements in your own words. You will see what was understood before anything is built.</div>
      <textarea id="req-text" rows="3" placeholder="e.g. ${esc(EXAMPLES[0])}" style="font:inherit;flex:none;min-height:72px;padding:8px;border:1px solid #cbd5e1;border-radius:8px;resize:vertical"></textarea>
      <div id="req-examples" style="display:flex;flex-wrap:wrap;gap:6px">${EXAMPLES.map((e, i) => `<button type="button" data-req-ex="${i}" style="font:13px system-ui;min-height:40px;padding:5px 12px;border:1px solid #cbd5e1;border-radius:999px;background:#f8fafc;color:#334155;cursor:pointer">${esc(e)}</button>`).join('')}</div>
      <div style="display:flex;gap:8px;align-items:center">
        <button id="req-read" type="button" style="font:inherit;font-weight:600;padding:7px 14px;border:0;border-radius:8px;background:#2563eb;color:#fff;cursor:pointer">Read requirements</button>
        <span style="color:#64748b;font-size:12px">Read on this computer by fixed rules. No AI service is used and nothing is sent anywhere.</span>
      </div>
      <div id="req-out" aria-live="polite"></div>`;
    document.body.appendChild(el);
    autoTranslate(el);
    el.querySelector('#req-close').onclick = close;
    el.querySelector('#req-read').onclick = read;
    el.querySelector('#req-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) read(); e.stopPropagation(); });
    el.querySelector('#req-text').addEventListener('input', () => { last = null; el.querySelector('#req-out').innerHTML = ''; });
    el.querySelectorAll('[data-req-ex]').forEach((b) => (b.onclick = () => { el.querySelector('#req-text').value = b.textContent.replace(/[\u2066-\u2069]/g, ''); read(); }));
  };
  const list = (title, items, color) => (items.length ? `<div style="margin-top:8px"><b style="color:${color}">${title}</b><ul style="margin:4px 0 0;padding:0;padding-inline-start:18px">${items.map((i) => `<li>${i}</li>`).join('')}</ul></div>` : '');
  function read() {
    const out = el.querySelector('#req-out'), text = el.querySelector('#req-text').value.trim();
    last = null;
    if (!text) { out.innerHTML = '<div style="color:#b45309">Write the requirements first.</div>'; return; }
    const p = api.preview(text);
    if (p.error) { out.innerHTML = `<div style="color:#b91c1c">${esc(p.error)}</div>`; return; }
    const { req, result } = p;
    if (req.empty) {
      out.innerHTML = `<div style="color:#b45309"><b>Nothing was understood.</b> Give figures such as storeys, GFA, uses or a building form, for example: “${esc(EXAMPLES[1])}” or “${esc(EXAMPLES[4])}”.</div>`;
      return;
    }
    let html = `<div style="margin-top:4px;border-top:1px solid #e2e8f0;padding-top:8px"><b>Understood</b>
      <table style="border-collapse:collapse;margin-top:4px">${req.understood.map(([l, v]) => `<tr><td style="padding:1px 0;padding-inline-end:14px;color:#475569">${esc(l)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table></div>`;
    if (p.place) html += `<div style="margin-top:8px;padding:8px 10px;background:#fdf3e1;color:#6b4a06;border-radius:8px">${esc(p.place)}</div>`;
    html += list('Assumed', req.assumptions.map(esc), '#475569');
    html += list('Not understood (ignored)', req.notUnderstood.map((s) => `“${esc(s)}”`), '#b45309');
    if (result.ok) {
      html += `<div style="margin-top:8px;padding:8px 10px;background:#f1f5f9;border-radius:8px"><b>Massing that will be created: <span>${esc(result.name)}</span></b><br>
        ${result.masses.length} volume${result.masses.length > 1 ? 's' : ''} · ${result.storeys} storeys · GFA ${fmt(result.gfa)} m² · FAR ${result.far.toFixed(2)} · site coverage ${result.coverage.toFixed(0)}%</div>`;
      html += list('Please note', result.notes.map(esc), '#b45309');
      html += `<div style="margin-top:10px;display:flex;gap:8px;align-items:center"><button id="req-create" type="button" style="font:inherit;font-weight:600;padding:7px 14px;border:0;border-radius:8px;background:#16a34a;color:#fff;cursor:pointer">Create massing</button>
        <span style="color:#64748b;font-size:12px">Added as a new design option; your current design stays as it is. The figures above are written into the project brief.</span></div>`;
      last = p;
    } else html += list('Cannot be built', result.notes.map(esc), '#b91c1c');
    out.innerHTML = html;
    out.querySelector('#req-create')?.addEventListener('click', () => { if (!last) return; const done = api.create(last); if (done !== false) close(); });
  }
  function open(text) {
    if (!el) build();
    el.style.display = 'flex';
    const ta = el.querySelector('#req-text');
    if (typeof text === 'string') { ta.value = text; read(); }
    ta.focus();
  }
  function close() { if (el) el.style.display = 'none'; }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el && el.style.display !== 'none') close(); });
  return { open, close, toggle: () => (el && el.style.display !== 'none' ? close() : open()) };
}
