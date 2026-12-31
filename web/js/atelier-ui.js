// Atelier screen: the node canvas drawn over the workspace. Model and run engine: atelier-graph.js.
// Boards are kept in this browser (IndexedDB), one per project; "Export" writes a file to move a board elsewhere.
import * as G from './atelier-graph.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { idle: ['Not run', '#64748b'], running: ['Working…', '#b45309'], done: ['Done', '#15803d'], stale: ['Out of date', '#b45309'], error: ['Failed', '#b91c1c'], needs: ['Needs input', '#b45309'] };
const PORT_LABEL = { brief: 'Brief (text)',  prompt: 'What to show (text)', reference: 'Work from (image)' };
const PLAN_PORT = 'What homes you want (text, optional)';
const CSS = `
#atelier{position:fixed;inset:0;z-index:5500;display:none;flex-direction:column;background:#f4f1ea;color:#0f172a;font:13px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif}
#atelier .at-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;background:#0f172a;color:#fff}
#atelier .at-bar b.at-name{font-family:Georgia,serif;font-weight:400;font-size:18px;letter-spacing:.02em;margin-right:8px}
#atelier .at-bar button,#atelier .at-bar select{font:inherit;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.28);border-radius:8px;padding:5px 10px;cursor:pointer}
#atelier .at-bar select{max-width:170px}
#atelier .at-bar select option{color:#0f172a}
#atelier .at-bar button:hover,#atelier .at-bar button:focus-visible{background:rgba(255,255,255,.24);outline:none}
#atelier .at-bar button.at-go{background:#e8b86b;color:#0f172a;border-color:#e8b86b;font-weight:700}
#atelier .at-bar .at-sp{flex:1}
#atelier .at-chip{font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.28)}
#atelier .at-stage{position:relative;flex:1;overflow:hidden;cursor:grab;background-image:radial-gradient(#cfc8b8 1px,transparent 1px);background-size:22px 22px;touch-action:none}
#atelier .at-stage.pan{cursor:grabbing}
#atelier .at-world{position:absolute;left:0;top:0;transform-origin:0 0}
#atelier svg.at-wires{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible}
#atelier svg.at-wires path{fill:none;stroke:#475569;stroke-width:2.2}
#atelier svg.at-wires path.hit{stroke:transparent;stroke-width:16;cursor:pointer;pointer-events:stroke}
#atelier svg.at-wires path.img{stroke:#b8862f}
#atelier svg.at-wires path.temp{stroke-dasharray:6 5;pointer-events:none}
#atelier .at-node[data-type=plans]{width:460px}
#atelier .at-node[data-type=plans] .at-body img{max-height:300px}
#atelier .at-node{position:absolute;width:300px;background:#fff;border:1px solid #d6d0c2;border-radius:12px;box-shadow:0 8px 24px rgba(15,23,42,.10);cursor:default}
#atelier .at-node.sel{border-color:#0f172a;box-shadow:0 0 0 2px #0f172a,0 8px 24px rgba(15,23,42,.14)}
#atelier .at-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #ece7db;cursor:move;user-select:none}
#atelier .at-head b{font-size:12px;letter-spacing:.12em;text-transform:uppercase}
#atelier .at-head .st{margin-left:auto;font-size:11px;font-weight:600}
#atelier .at-head button{border:0;background:none;font-size:16px;line-height:1;color:#64748b;cursor:pointer;padding:0 2px}
#atelier .at-body{padding:10px}
#atelier .at-body textarea{width:100%;box-sizing:border-box;min-height:86px;font:inherit;padding:7px;border:1px solid #d6d0c2;border-radius:8px;resize:vertical}
#atelier .at-body img{display:block;width:100%;max-height:210px;object-fit:contain;border-radius:8px;background:#ece7db;cursor:zoom-in}
#atelier .at-body .thumbs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:6px}
#atelier .at-body .thumbs img{aspect-ratio:1;object-fit:cover;cursor:pointer;border:2px solid transparent}
#atelier .at-body .thumbs img.on{border-color:#b8862f}
#atelier .at-body .muted{color:#64748b;font-size:12px}
#atelier .at-body .err{color:#b91c1c;font-size:12px;margin-top:6px}
#atelier .at-body .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px}
#atelier .at-body select,#atelier .at-body input[type=number]{font:inherit;padding:4px 6px;border:1px solid #d6d0c2;border-radius:6px}
#atelier .at-body button{font:inherit;font-weight:600;padding:5px 12px;border:1px solid #0f172a;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer}
#atelier .at-body button.ghost{background:#fff;color:#0f172a}
#atelier .at-body pre{white-space:pre-wrap;font:12px/1.45 "Segoe UI",system-ui,sans-serif;margin:0;max-height:220px;overflow:auto}
#atelier .at-port{position:absolute;width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #475569;cursor:crosshair}
#atelier .at-port.img{border-color:#b8862f}
#atelier .at-port.out{right:-9px;top:14px}
#atelier .at-port.in{left:-9px}
#atelier .at-port:hover,#atelier .at-port.hot{transform:scale(1.35)}
#atelier .at-ins{padding:8px 10px 0 16px}
#atelier .at-ins div{height:24px;line-height:24px;font-size:11px;letter-spacing:.04em;color:#475569}
#atelier .at-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
#atelier .at-empty div{max-width:520px;text-align:center;color:#475569;pointer-events:auto}
#atelier .at-empty h2{font-family:Georgia,serif;font-weight:400;font-size:28px;color:#0f172a;margin:0 0 8px}
#atelier .at-empty button{font:inherit;margin:4px;padding:8px 14px;border-radius:10px;border:1px solid #0f172a;background:#fff;cursor:pointer;text-align:left}
#atelier .at-toast{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:8px 14px;border-radius:10px;display:none;max-width:80%}
#atelier .at-show{position:absolute;inset:0;background:rgba(8,12,20,.94);display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:#fff;z-index:5}
#atelier .at-show img{max-width:92%;max-height:82%;border-radius:6px}
#atelier .at-show .cap{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#cbd5e1}
`;

function idb() {
  return new Promise((res, rej) => { const r = indexedDB.open('rea-atelier', 1); r.onupgradeneeded = () => r.result.createObjectStore('boards'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function dbGet(key) { try { const db = await idb(); return await new Promise((res) => { const q = db.transaction('boards').objectStore('boards').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
async function dbSet(key, value) { try { const db = await idb(); await new Promise((res, rej) => { const t = db.transaction('boards', 'readwrite'); t.objectStore('boards').put(value, key); t.oncomplete = res; t.onerror = () => rej(t.error); }); return true; } catch { return false; } }

/** Shrink a picture so boards stay small: longest side at most 1536 px, JPEG. */
function shrink(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const k = Math.min(1, 1536 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.9)); }; im.onerror = () => rej(new Error('That file is not a picture this browser can read.')); im.src = src; });
}
const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

/**
 * api: { projectId(), projectName(), view() -> dataURL, figures() -> text, massing(brief) -> {text, detail},
 *        createMassing(detail) -> bool, generate({prompt, reference, style}) -> dataURL, engine() -> {online, device} }
 */
export function setupAtelier(api) {
  let el = null, board = G.createBoard(), view = { x: 60, y: 30, k: 1 }, sel = null, drag = null, saveTimer = 0, busy = false, slides = [], slide = 0, loadedFor = null;
  const $ = (q) => el.querySelector(q);
  const exec = { plans: (p, b) => api.plans(p, b), view: () => api.view(), figures: () => api.figures(), massing: (b) => api.massing(b), generate: (a) => api.generate(a) };

  function mount() {
    if (!document.getElementById('atelier-css')) { const s = document.createElement('style'); s.id = 'atelier-css'; s.textContent = CSS; document.head.appendChild(s); }
    el = document.createElement('div');
    el.id = 'atelier';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Atelier canvas');
    el.innerHTML = `<div class="at-bar"><b class="at-name">Atelier</b>
        ${Object.entries(G.NODE_TYPES).map(([k, t]) => `<button type="button" data-add="${k}" title="${esc(t.hint)}">+ ${esc(t.label)}</button>`).join('')}
        <select id="at-flow" aria-label="Start from a workflow"><option value="">Workflows…</option>${G.WORKFLOWS.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select>
        <span class="at-sp"></span><span class="at-chip" id="at-engine">Image engine: checking…</span>
        <button type="button" class="at-go" id="at-runall">Run all</button><button type="button" id="at-present">Present</button>
        <button type="button" id="at-export">Export</button><button type="button" id="at-import">Import</button><button type="button" id="at-clear">Clear</button><button type="button" id="at-close">Close · Esc</button>
        <input type="file" id="at-file" accept="application/json,.json" hidden><input type="file" id="at-pic" accept="image/*" hidden></div>
      <div class="at-stage" id="at-stage"><div class="at-world" id="at-world"><svg class="at-wires" id="at-wires"></svg><div id="at-nodes"></div></div>
        <div class="at-empty" id="at-empty"></div><div class="at-toast" id="at-toast" role="status"></div>
        <div class="at-show" id="at-show"><img id="at-show-img" alt=""><div class="cap" id="at-show-cap"></div></div></div>`;
    document.body.appendChild(el);
    el.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => add(b.dataset.add)));
    $('#at-flow').onchange = (e) => { const k = e.target.value; e.target.value = ''; if (k) startFlow(k); };
    $('#at-runall').onclick = runAll;
    $('#at-present').onclick = () => present(0);
    $('#at-export').onclick = exportBoard;
    $('#at-import').onclick = () => $('#at-file').click();
    $('#at-file').onchange = importBoard;
    $('#at-clear').onclick = () => { if (!board.nodes.length || confirmClear()) { board = G.createBoard(); sel = null; draw(); save(); } };
    $('#at-close').onclick = close;
    const stage = $('#at-stage');
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', wheel, { passive: false });
    stage.addEventListener('dragover', (e) => e.preventDefault());
    stage.addEventListener('drop', async (e) => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); if (f) { const p = toWorld(e.clientX, e.clientY); await addPicture(f, p.x, p.y); } });
    el.addEventListener('keydown', keys, true);
    el.addEventListener('paste', async (e) => { if (e.target.tagName === 'TEXTAREA') return; const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f) await addPicture(f); });
    $('#at-show').onclick = () => { $('#at-show').style.display = 'none'; };
  }
  // one question, asked in the page (no browser dialog): a second click within 4 s confirms
  let clearArmed = 0;
  function confirmClear() { if (Date.now() - clearArmed < 4000) { clearArmed = 0; return true; } clearArmed = Date.now(); toast('Click Clear again to remove every block on this board.'); return false; }
  function toast(msg) { const t = $('#at-toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), 4200); }
  const toWorld = (cx, cy) => { const r = $('#at-stage').getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; };
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(async () => { const okSave = await dbSet(api.projectId() || 'no-project', { board: G.serialize(board), view }); if (!okSave) toast('This board could not be saved in the browser. Use Export to keep it.'); }, 500); }

  function add(type, x, y, data) {
    const r = $('#at-stage').getBoundingClientRect(), c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
    const n = G.addNode(board, type, Math.round(x ?? c.x - 150 + (board.nodes.length % 5) * 24), Math.round(y ?? c.y - 100 + (board.nodes.length % 5) * 24), data);
    sel = n.id; draw(); save();
    return n;
  }
  async function addPicture(file, x, y, into) {
    try { const src = await shrink(await readFile(file)); if (into) G.setContent(board, into, src); else add('image', x, y, { src }); draw(); save(); }
    catch (e) { toast(e.message || 'That picture could not be added.'); }
  }
  function startFlow(key) {
    if (board.nodes.length && !confirmFlow(key)) return;
    board = G.workflow(key); sel = null; view = { x: 220, y: 20, k: 0.8 }; draw(); save();
    toast('Workflow placed. Edit the text, then Run all.');
  }
  let flowArmed = ['', 0];
  function confirmFlow(key) { if (flowArmed[0] === key && Date.now() - flowArmed[1] < 4000) { flowArmed = ['', 0]; return true; } flowArmed = [key, Date.now()]; toast('This replaces the blocks on the board. Choose the workflow again to confirm, or Export first.'); return false; }

  // ---------------------------------------------------------------- drawing
  function portPos(n, kind, port) {
    const node = el.querySelector(`[data-node="${n.id}"]`);
    if (!node) return { x: n.x, y: n.y };
    const p = node.querySelector(kind === 'out' ? '.at-port.out' : `.at-port.in[data-port="${port}"]`);
    if (!p) return { x: n.x, y: n.y };
    return { x: n.x + p.offsetLeft + 8, y: n.y + p.offsetTop + 8 };
  }
  const curve = (a, b) => { const d = Math.max(40, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + d},${a.y} ${b.x - d},${b.y} ${b.x},${b.y}`; };
  function drawWires() {
    let h = '';
    board.edges.forEach((e, i) => {
      const a = G.getNode(board, e.from), b = G.getNode(board, e.to); if (!a || !b) return;
      const d = curve(portPos(a, 'out'), portPos(b, 'in', e.port)), img = G.NODE_TYPES[a.type].output === 'image';
      h += `<path class="${img ? 'img' : ''}" d="${d}"></path><path class="hit" data-edge="${i}" d="${d}"><title>Click to remove this connection</title></path>`;
    });
    if (drag?.kind === 'wire') h += `<path class="temp ${drag.img ? 'img' : ''}" d="${curve(drag.a, drag.b)}"></path>`;
    $('#at-wires').innerHTML = h;
    $('#at-wires').querySelectorAll('[data-edge]').forEach((p) => p.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); const e = board.edges[+p.dataset.edge]; if (e) { G.disconnect(board, e.from, e.to, e.port); draw(); save(); } }));
  }
  function body(n) {
    const t = G.NODE_TYPES[n.type], imgs = n.output?.images || [], pick = n.output?.pick ?? 0;
    const gallery = imgs.length ? `<img data-zoom="${esc(n.id)}" src="${imgs[pick]}" alt="${esc(t.label)} result">${imgs.length > 1 ? `<div class="thumbs">${imgs.map((s, i) => `<img data-pick="${i}" class="${i === pick ? 'on' : ''}" src="${s}" alt="Variation ${i + 1}">`).join('')}</div>` : ''}` : '';
    const err = n.error ? `<div class="err" role="alert">${esc(n.error)}</div>` : '';
    if (n.type === 'text') return `<textarea data-text aria-label="Text" placeholder="Write a brief, a prompt or a note…">${esc(n.data.text)}</textarea>`;
    if (n.type === 'image') return `${gallery || '<div class="muted">Add a sketch, photo or drawing. You can also drop or paste a picture onto the canvas.</div>'}<div class="row"><button type="button" class="ghost" data-pic>${imgs.length ? 'Replace picture' : 'Choose picture'}</button></div>`;
    if (n.type === 'view') return `${gallery || '<div class="muted">Captures the 3D view of your current design as it is on screen behind this canvas.</div>'}${err}<div class="row"><button type="button" data-run>${imgs.length ? 'Capture again' : 'Capture view'}</button></div>`;
    if (n.type === 'figures') return `${n.output?.text ? `<pre>${esc(n.output.text)}</pre>` : '<div class="muted">The measured figures of your current design, as text for a caption or a prompt.</div>'}${err}<div class="row"><button type="button" data-run>${n.output?.text ? 'Read again' : 'Read figures'}</button></div>`;
    if (n.type === 'massing') return `${n.output?.text ? `<pre>${esc(n.output.text)}</pre>` : '<div class="muted">Reads the connected brief by fixed rules on this computer and proposes a massing. Nothing is built until you say so.</div>'}${err}
      <div class="row"><button type="button" data-run>Read brief</button>${n.status === 'done' && n.data.result?.ok ? '<button type="button" class="ghost" data-build>Create this design</button>' : ''}</div>`;
    if (n.type === 'plans') {
      const list = api.buildings(), r = n.data.result, o = r?.options?.[pick];
      return `<div class="row" style="margin-top:0"><label>Building <select data-set="building">${list.length ? list.map((b) => `<option value="${esc(b.id)}" ${n.data.building === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('') : '<option value="">No residential building in this design</option>'}</select></label></div>
        ${gallery ? `<div style="margin-top:8px">${gallery}</div>` : '<div class="muted" style="margin-top:8px">Draws real floor plans inside the outline of this building: homes, corridor and cores with measured areas. Connect a text to say what homes you want, or run it without for the best fit.</div>'}
        ${o ? `<div style="margin-top:6px"><b>${esc(o.title)}</b> <span class="muted">${esc(o.why)}</span><br>${o.homes} homes per floor · efficiency ${(100 * o.eff).toFixed(1)}% · home depth ${o.depth} m${o.rooms ? `<br>Rooms: <b>${o.rooms.homesOK} of ${o.rooms.homes}</b> homes meet the DBC room sizes${o.rooms.irregular ? ` · ${o.rooms.irregular} irregular home${o.rooms.irregular > 1 ? 's have' : ' has'} no room layout` : ''}${Object.keys(o.rooms.failed).length ? `<br><span class="muted">Not met: ${Object.entries(o.rooms.failed).map(([k, v]) => `${esc(k)} (${v})`).join(', ')}</span>` : ''}` : ''}</div>` : ''}
        ${r?.understood?.length ? `<div class="muted" style="margin-top:6px">Understood: ${r.understood.map(([l, v]) => `${esc(l)} ${esc(v)}`).join(' · ')}</div>` : ''}
        ${r?.notUnderstood?.length ? `<div class="muted" style="color:#b45309">Not understood (ignored): ${r.notUnderstood.map(esc).join('; ')}</div>` : ''}
        ${r?.notes?.length ? `<div class="muted" style="color:#b45309">${r.notes.map(esc).join(' ')}</div>` : ''}${err}
        <div class="row"><button type="button" data-run>${imgs.length ? 'Draw again' : 'Draw floor plans'}</button>${o && n.status === 'done' ? '<button type="button" class="ghost" data-apply>Create design option with this plan</button>' : ''}</div>`;
    }
    return `${gallery || '<div class="muted">Connect text (what to show) and, if you like, an image to work from. Images are made by the image engine on this computer.</div>'}${err}
      <div class="row"><label>Look <select data-set="style">${G.STYLES.map(([k, l]) => `<option value="${k}" ${n.data.style === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>Variations <input type="number" data-set="count" min="1" max="4" step="1" value="${n.data.count}" style="width:48px"></label></div>
      <div class="row"><button type="button" data-run>${imgs.length ? 'Generate again' : 'Generate'}</button>${imgs.length ? `<a class="muted" download="atelier-${esc(n.id)}.jpg" href="${imgs[pick]}">Save picture</a>` : ''}</div>`;
  }
  function draw() {
    if (!el) return;
    const keep = document.activeElement?.closest?.('[data-node]')?.dataset.node, caret = document.activeElement?.tagName === 'TEXTAREA' ? document.activeElement.selectionStart : null;
    $('#at-world').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
    $('#at-stage').style.backgroundPosition = `${view.x}px ${view.y}px`;
    $('#at-stage').style.backgroundSize = `${22 * view.k}px ${22 * view.k}px`;
    $('#at-nodes').innerHTML = board.nodes.map((n) => {
      const t = G.NODE_TYPES[n.type], [sl, sc] = STATUS[n.status] || STATUS.idle, ins = Object.entries(t.inputs);
      return `<div class="at-node ${n.id === sel ? 'sel' : ''}" data-type="${n.type}" data-node="${esc(n.id)}" style="left:${n.x}px;top:${n.y}px">
        <div class="at-head" data-grab><b>${esc(t.label)}</b>${t.runnable ? `<span class="st" style="color:${sc}">${esc(sl)}</span>` : '<span class="st"></span>'}<button type="button" data-del aria-label="Remove ${esc(t.label)} block" title="Remove block">×</button></div>
        ${ins.length ? `<div class="at-ins">${ins.map(([port]) => `<div>← ${esc(n.type === 'plans' ? PLAN_PORT : PORT_LABEL[port] || port)}</div>`).join('')}</div>` : ''}
        <div class="at-body">${body(n)}</div>
        ${ins.map(([port, kind], i) => `<span class="at-port in ${kind === 'image' ? 'img' : ''}" data-port="${port}" style="top:${49 + i * 24}px" title="${esc(PORT_LABEL[port] || port)}"></span>`).join('')}
        <span class="at-port out ${t.output === 'image' ? 'img' : ''}" title="Drag to an input of another block"></span></div>`;
    }).join('');
    $('#at-empty').innerHTML = board.nodes.length ? '' : `<div><h2>Start a board</h2><p>Blocks hold text or images. Drag from the dot on the right of a block to the dot on the left of another, then run it. Results flow on to the next block.</p>
      ${G.WORKFLOWS.map(([k, t, d]) => `<button type="button" data-flow="${k}"><b>${esc(t)}</b><br><span style="color:#64748b">${esc(d)}</span></button>`).join('')}</div>`;
    $('#at-empty').querySelectorAll('[data-flow]').forEach((b) => (b.onclick = () => startFlow(b.dataset.flow)));
    el.querySelectorAll('[data-node]').forEach(bind);
    drawWires();
    if (keep) { const ta = el.querySelector(`[data-node="${keep}"] textarea`); if (ta && caret != null) { ta.focus(); ta.setSelectionRange(caret, caret); } }
  }
  function bind(node) {
    const id = node.dataset.node, n = G.getNode(board, id);
    node.querySelector('[data-del]').onclick = () => { G.removeNode(board, id); if (sel === id) sel = null; draw(); save(); };
    const ta = node.querySelector('[data-text]');
    if (ta) { ta.oninput = () => { G.setContent(board, id, ta.value); refreshStatus(); save(); }; ta.addEventListener('pointerdown', (e) => e.stopPropagation()); }
    node.querySelectorAll('[data-set]').forEach((c) => { c.addEventListener('pointerdown', (e) => e.stopPropagation()); c.onchange = () => { G.setSetting(board, id, c.dataset.set, c.dataset.set === 'count' ? Math.max(1, Math.min(4, Math.round(+c.value) || 1)) : c.value); draw(); save(); }; });
    node.querySelector('[data-run]')?.addEventListener('click', () => run(id));
    node.querySelector('[data-apply]')?.addEventListener('click', () => { const made = api.applyPlan(n.data.result, n.output?.pick ?? 0); if (made) toast(`Created the design option “${made}”. Close the canvas to see it.`); else toast('That building is no longer in the current design. Draw the plans again.'); });
    node.querySelector('[data-build]')?.addEventListener('click', () => { if (api.createMassing(n.data.result) !== false) toast('Created as a new design option. Close the canvas to see it.'); });
    node.querySelector('[data-pic]')?.addEventListener('click', () => { const f = $('#at-pic'); f.onchange = async () => { if (f.files[0]) await addPicture(f.files[0], 0, 0, id); f.value = ''; }; f.click(); });
    node.querySelectorAll('[data-pick]').forEach((t) => (t.onclick = () => { G.pickImage(board, id, +t.dataset.pick); draw(); save(); }));
    node.querySelector('[data-zoom]')?.addEventListener('click', () => present(id));
  }
  /** Status chips only (while typing, so the text box keeps focus). */
  function refreshStatus() {
    for (const n of board.nodes) { const st = el.querySelector(`[data-node="${n.id}"] .st`); if (st && G.NODE_TYPES[n.type].runnable) { const [l, c] = STATUS[n.status] || STATUS.idle; st.textContent = l; st.style.color = c; } }
  }

  // ---------------------------------------------------------------- running
  async function run(id) {
    if (busy) { toast('A block is still working. Wait for it to finish.'); return; }
    busy = true;
    try { const r = await G.runWithUpstream(board, id, exec, draw); if (r && r.status !== 'done' && r.id !== id) toast(`Stopped at “${G.NODE_TYPES[r.type].label}”: ${r.error || 'it did not finish'}`); }
    finally { busy = false; draw(); save(); }
  }
  async function runAll() {
    if (busy) { toast('A block is still working. Wait for it to finish.'); return; }
    if (!board.nodes.some((n) => G.NODE_TYPES[n.type].runnable)) { toast('Nothing to run yet: add a block that does something, or start from a workflow.'); return; }
    busy = true;
    try { const failed = await G.runAll(board, exec, draw); toast(failed.length ? `${failed.length} block${failed.length > 1 ? 's' : ''} did not finish. The reason is shown on each.` : 'All blocks finished.'); }
    finally { busy = false; draw(); save(); }
  }

  // ---------------------------------------------------------------- pointer
  function down(e) {
    if ($('#at-show').style.display === 'flex') return;
    const port = e.target.closest('.at-port.out'), grab = e.target.closest('[data-grab]'), node = e.target.closest('[data-node]');
    if (e.target.closest('button,select,input,textarea,a,img')) { if (node) { sel = node.dataset.node; el.querySelectorAll('.at-node').forEach((x) => x.classList.toggle('sel', x.dataset.node === sel)); } return; }
    if (port && node) { const n = G.getNode(board, node.dataset.node), a = portPos(n, 'out'); drag = { kind: 'wire', from: n.id, a, b: { ...a }, img: G.NODE_TYPES[n.type].output === 'image' }; }
    else if (grab && node) { const n = G.getNode(board, node.dataset.node), p = toWorld(e.clientX, e.clientY); sel = n.id; drag = { kind: 'node', id: n.id, dx: p.x - n.x, dy: p.y - n.y, el: node }; el.querySelectorAll('.at-node').forEach((x) => x.classList.toggle('sel', x.dataset.node === sel)); }
    else if (!node) { drag = { kind: 'pan', x: e.clientX - view.x, y: e.clientY - view.y }; $('#at-stage').classList.add('pan'); if (sel) { sel = null; el.querySelectorAll('.at-node.sel').forEach((x) => x.classList.remove('sel')); } }
    else return;
    $('#at-stage').setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }
  function move(e) {
    if (!drag) return;
    if (drag.kind === 'pan') { view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; $('#at-world').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; $('#at-stage').style.backgroundPosition = `${view.x}px ${view.y}px`; }
    else if (drag.kind === 'node') { const p = toWorld(e.clientX, e.clientY), n = G.getNode(board, drag.id); n.x = Math.round(p.x - drag.dx); n.y = Math.round(p.y - drag.dy); drag.el.style.left = `${n.x}px`; drag.el.style.top = `${n.y}px`; drawWires(); }
    else if (drag.kind === 'wire') { drag.b = toWorld(e.clientX, e.clientY); drawWires(); const hot = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.at-port.in'); el.querySelectorAll('.at-port.hot').forEach((x) => x.classList.remove('hot')); hot?.classList.add('hot'); }
  }
  function up(e) {
    if (!drag) return;
    const d = drag; drag = null;
    $('#at-stage').classList.remove('pan');
    if (d.kind === 'wire') {
      const target = document.elementFromPoint(e.clientX, e.clientY), port = target?.closest?.('.at-port.in'), node = target?.closest?.('[data-node]');
      if (port && node) wire(d.from, node.dataset.node, port.dataset.port);
      else if (node && node.dataset.node !== d.from) {
        // dropped on the block itself: use its only input that fits
        const b = G.getNode(board, node.dataset.node), fits = Object.keys(G.NODE_TYPES[b.type].inputs).filter((p) => !G.connectProblem(board, d.from, b.id, p));
        if (fits.length === 1) wire(d.from, b.id, fits[0]); else if (!fits.length) toast('That block has no input for this.'); else toast('Drop on one of the dots on the left of the block.');
      }
      draw();
    } else save();
  }
  function wire(from, to, port) { try { G.connect(board, from, to, port); save(); } catch (err) { toast(err.message); } }
  function wheel(e) {
    if (e.target.closest('textarea,pre')) return;
    e.preventDefault();
    const r = $('#at-stage').getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, k = Math.max(0.25, Math.min(2, view.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    view.x = mx - ((mx - view.x) / view.k) * k; view.y = my - ((my - view.y) / view.k) * k; view.k = k;
    $('#at-world').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; $('#at-stage').style.backgroundPosition = `${view.x}px ${view.y}px`; $('#at-stage').style.backgroundSize = `${22 * k}px ${22 * k}px`;
    save();
  }
  function keys(e) {
    const typing = ['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName);
    if ($('#at-show').style.display === 'flex') {
      if (e.key === 'Escape') $('#at-show').style.display = 'none'; else if (e.key === 'ArrowRight') showSlide(slide + 1); else if (e.key === 'ArrowLeft') showSlide(slide - 1); else return;
    } else if (e.key === 'Escape') { if (typing) e.target.blur(); else close(); }
    else if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && sel) { G.removeNode(board, sel); sel = null; draw(); save(); }
    else { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
  }

  // ---------------------------------------------------------------- present, export, import
  function present(start) {
    slides = board.nodes.filter((n) => n.output?.images?.length).sort((a, b) => a.y - b.y || a.x - b.x).map((n) => ({ id: n.id, src: n.output.images[n.output.pick ?? 0], cap: G.NODE_TYPES[n.type].label }));
    if (!slides.length) { toast('No pictures on this board yet.'); return; }
    $('#at-show').style.display = 'flex';
    showSlide(typeof start === 'string' ? Math.max(0, slides.findIndex((s) => s.id === start)) : 0);
  }
  function showSlide(i) { slide = (i + slides.length) % slides.length; $('#at-show-img').src = slides[slide].src; $('#at-show-cap').textContent = `${slides[slide].cap} · ${slide + 1} of ${slides.length} · ← → · Esc`; }
  function exportBoard() {
    const blob = new Blob([JSON.stringify({ kind: 'rea-atelier-board', project: api.projectName(), board: G.serialize(board) })], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `atelier-${(api.projectName() || 'board').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importBoard(e) {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const data = JSON.parse(await f.text()); if (data?.kind !== 'rea-atelier-board') throw new Error('x'); board = G.deserialize(data.board); sel = null; draw(); save(); toast(`Board loaded: ${board.nodes.length} blocks.`); }
    catch { toast('That file is not an Atelier board.'); }
  }

  async function open() {
    if (!el) mount();
    el.style.display = 'flex';
    const key = api.projectId() || 'no-project';
    if (loadedFor !== key) { const saved = await dbGet(key); board = saved?.board ? G.deserialize(saved.board) : G.createBoard(); if (saved?.view && Number.isFinite(saved.view.k)) view = saved.view; loadedFor = key; sel = null; }
    draw();
    el.tabIndex = -1; el.focus();
    try { const s = await api.engine(); $('#at-engine').textContent = s.online ? `Image engine: ready${s.device ? ` · ${s.device}` : ''}`  : s.words || 'Image engine: not running'; $('#at-engine').title = s.online ? 'Images are generated on this computer.' : s.words || 'Start the local image engine (ComfyUI) to generate images. Everything else on the canvas works without it.'; }
    catch { $('#at-engine').textContent = 'Image engine: not reachable'; }
  }
  function close() { if (el) el.style.display = 'none'; }
  return { open, close, isOpen: () => !!el && el.style.display !== 'none', board: () => board, redraw: draw, loadWorkflow: (k) => { board = G.workflow(k); view = { x: 220, y: 20, k: 0.8 }; draw(); save(); }, runAll, run };
}
