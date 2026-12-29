import { cloudAiBlocked, CONFIDENTIAL_MSG } from './confidential.js';
import { NOT_LOCAL, routeLocal, listLocal, trashLocal } from './store.js';
export const H = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const N = (v, d = 0) => (v == null || v === '' || !isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export async function api(url, opt = {}) {
  if (String(url).startsWith('/api/ai/') && String(opt.method || 'GET').toUpperCase() === 'POST') {
    let b = {};
    try { b = JSON.parse(opt.body || '{}'); } catch (_) { b = null; }
    const W = globalThis.window;
    if (cloudAiBlocked(url, b, W?.S?.project)) { const e = new Error(CONFIDENTIAL_MSG); e.status = 403; throw e; }
    // name the project so the server can check its confidential flag too
    if (W?.S?.id && b && typeof b === 'object' && !Array.isArray(b) && b.project_id == null) opt = { ...opt, body: JSON.stringify({ ...b, project_id: W.S.id }) };
  }
  // projects kept in this browser or in a folder on this computer never go to the server
  const u = String(url), method = String(opt.method || 'GET').toUpperCase();
  if (typeof window !== 'undefined' && (u.startsWith('/api/projects') || u.startsWith('/api/trash'))) {
    const local = await routeLocal(u, opt);
    if (local !== NOT_LOCAL) return local;
    if ((u === '/api/projects' || u === '/api/trash') && method === 'GET') {
      const [server, mine] = await Promise.all([serverApi(u, opt), u === '/api/projects' ? listLocal() : trashLocal()]);
      const where = (await hostedInfo()).hosted ? 'cloud' : 'server';
      return [...server.map((x) => ({ location: where, ...x })), ...mine].sort((a, b) => (b.updated || b.deleted_at || 0) - (a.updated || a.deleted_at || 0));
    }
  }
  return serverApi(u, opt);
}

async function serverApi(url, opt) {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.login_url && typeof location !== 'undefined') { location.href = j.login_url; }
  if (!r.ok) { const e = new Error(j.detail || `Request failed (${r.status})`); e.status = r.status; e.body = j; throw e; }
  return j;
}

// ------------------------------------------------------------------ web version: account, credits, subscription
let hostedP = null;
/** {hosted, account_url, status}: hosted = the public web version with accounts; false on the desktop app. */
export function hostedInfo(refresh = false) {
  if (!hostedP || refresh) hostedP = fetch('/api/hosted').then((r) => (r.ok ? r.json() : { hosted: false })).catch(() => ({ hosted: false }));
  return hostedP;
}

/** Check whether the signed-in hosted account currently has credits or an active subscription without charging.
 *  Always true on the desktop app. Shows the subscribe dialog when credits are exhausted. */
export async function canUseCredit() {
  const h = await hostedInfo(true);
  if (!h.hosted) return true;
  const st = h.status || {};
  const blocked = st.can_run === false || (!st.subscription?.active && st.credits != null && Number(st.credits) <= 0);
  if (!blocked) return true;
  const subUrl = st.subscribe_url || (h.account_url ? `${h.account_url.replace(/\/$/, '')}/subscribe` : '');
  const go = await modal('Keep using ArchiTwin', `<p style="margin-top:0">${H(st.message || 'Your free credits are used up.')}</p>
    <p class="muted small">One monthly subscription covers ArchiTwin Concept and ArchiTwin Hub. Payment is handled securely by Paddle; your card details never reach ArchiTwin. Cancel any time.</p>`,
    [{ label: 'Not now', value: null }, { label: 'Subscribe', value: 'sub', primary: true }]);
  if (go === 'sub' && subUrl) window.open(subUrl, '_blank', 'noopener');
  return false;
}

/** One credit for a heavy action (generate, analyse, export). Always true on the desktop app.
 *  On the web: true when allowed (credit used, or covered by the subscription); otherwise offers the subscription. */
export async function useCredit(action) {
  const h = await hostedInfo();
  if (!h.hosted) return true;
  const rid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
  let r, j = {};
  try {
    r = await fetch('/api/credits/use', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, request_id: rid }) });
    j = await r.json().catch(() => ({}));
  } catch { toast('The ArchiTwin server could not be reached. Check the connection and try again.', 4000); return false; }
  if (r.ok) {
    hostedP = Promise.resolve({ ...h, status: { ...(h.status || {}), ...j } });
    if (!j.subscription?.active && j.credits != null && j.credits <= 20) toast(`${j.credits} credits left. Subscribe from Account for unlimited use.`, 3500);
    return true;
  }
  if (r.status === 401) { if (j.login_url) location.href = j.login_url; return false; }
  if (r.status === 402) {
    const go = await modal('Keep using ArchiTwin', `<p style="margin-top:0">${H(j.message || 'Your free credits are used up.')}</p>
      <p class="muted small">One monthly subscription covers ArchiTwin Concept and ArchiTwin Hub. Payment is handled securely by Paddle; your card details never reach ArchiTwin. Cancel any time.</p>`,
      [{ label: 'Not now', value: null }, { label: 'Subscribe', value: 'sub', primary: true }]);
    if (go === 'sub' && j.subscribe_url) window.open(j.subscribe_url, '_blank', 'noopener');
    return false;
  }
  toast(j.detail || 'This action could not be started.', 4000);
  return false;
}
export const debounce = (fn, ms) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.flush = () => { clearTimeout(t); fn(); }; f.cancel = () => clearTimeout(t); return f; };
export function throttle(fn, ms) {
  let last = 0, t = null;
  return (...a) => {
    const now = Date.now(), wait = ms - (now - last);
    clearTimeout(t);
    if (wait <= 0) { last = now; fn(...a); } else t = setTimeout(() => { last = Date.now(); fn(...a); }, wait);
  };
}

let toastT;
export function toast(msg, ms = 2600) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(toastT); toastT = setTimeout(() => { el.style.display = 'none'; }, ms);
}
export function modal(title, html, actions) {
  return new Promise((resolve) => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>${H(title)}</h3><div>${html}</div><div class="acts">${actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''}" data-i="${i}">${H(a.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(bg);
    const inp = bg.querySelector('input'); if (inp) { inp.focus(); inp.select?.(); }
    const done = (v) => { bg.remove(); resolve(v); };
    bg.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { const a = actions[+b.dataset.i]; done(a.value === 'input' ? bg.querySelector('input').value : a.value); } else if (e.target === bg) done(null); });
    bg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp) done(bg.querySelector('input').value); if (e.key === 'Escape') done(null); });
  });
}
export async function promptText(title, value = '', label = '') {
  const v = await modal(title, `${label ? `<div class="muted small" style="margin-bottom:6px">${H(label)}</div>` : ''}<input type="text" value="${H(value)}">`, [{ label: 'Cancel', value: null }, { label: 'OK', value: 'input', primary: true }]);
  return v == null ? null : String(v).trim();
}

export const IC = {
  site: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  brief: '<path d="M8 4h8l3 3v13H5V4h3z"/><path d="M9 11h6M9 15h6M9 7h3"/>',
  design: '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  analyse: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  checks: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  drawings: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 16h18M14 16v4M7 8h6v4H7z"/>',
  compare: '<rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/>',
  export: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  select: '<path d="M5 3l6.5 16 2-6.5 6.5-2z"/>',
  draw: '<path d="M4 20l2-6L16 4l4 4L10 18z"/><path d="M14 6l4 4"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/><circle cx="4" cy="6" r="1.5"/><circle cx="20" cy="18" r="1.5"/>',
  dup: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  rl: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  rr: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  cube: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  top: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cut: '<path d="M3 12h18"/><path d="M6 8V4h12v4M6 16v4h12v-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  print: '<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="1"/><path d="M7 14h10v7H7z"/>',
  magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z"/>',
  homes: '<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/>',
};
export const icon = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24">${IC[k] || ''}</svg>`;

export function download(name, data, type = 'application/octet-stream') {
  // Defensive auto-swap if caller accidentally passed (data, filename)
  if (typeof data === 'string' && typeof name === 'string') {
    if (name.length > 255 || name.includes('\n') || /\.(ifc|bim|dxf|xlsx|json|csv|obj|png|svg|3dm)$/i.test(data)) {
      const tmp = name; name = data; data = tmp;
    }
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const slug = (s) => String(s || 'project').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'project';
export function me() {
  let id = null, name = null;
  try { id = localStorage.getItem('sf.client'); name = localStorage.getItem('sf.name'); } catch (e) { /* storage blocked */ }
  if (!id) { id = Math.random().toString(36).slice(2, 12); try { localStorage.setItem('sf.client', id); } catch (e) { /* ignore */ } }
  return { id, name: name || 'Guest' };
}
export function setMyName(n) { try { localStorage.setItem('sf.name', n); } catch (e) { /* ignore */ } }
export const colorFor = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; };

// The Excel library is large, so it is fetched the first time a spreadsheet is made.
let xlsxLoading = null;
export function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxLoading ||= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    const fail = () => { xlsxLoading = null; el.remove(); reject(new Error('The Excel library did not load.')); };
    el.src = '/vendor/xlsx.full.min.js';
    el.onload = () => (window.XLSX ? resolve(window.XLSX) : fail());
    el.onerror = fail;
    document.head.appendChild(el);
  });
  return xlsxLoading;
}
