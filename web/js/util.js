import { uiText } from './dom-i18n.js';
import { aiGate } from './ai-consent.js';
import { tr } from './i18n.js';
import { serverWords } from './server-words.js';
import { NOT_LOCAL, routeLocal, listLocal, trashLocal } from './store.js';
/** The name beside a comment or a version. The server writes one fixed word for somebody who deleted their account (traces.py). */
export const whoName = (by) => (by === 'Former member' ? tr('who.former', 'Former member') : by || '');
export const H = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const N = (v, d = 0) => (v == null || v === '' || !isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export async function api(url, opt = {}) {
  if (String(url).startsWith('/api/ai/')) {
    if (String(opt.method || 'GET').toUpperCase() === 'POST') {       // refused, or agreed by the person; the project is named so that the server can check it too
      let b = null; try { b = JSON.parse(opt.body || '{}'); } catch { /* the server refuses it */ }
      opt = { timeout: 90000, ...opt, body: JSON.stringify(await aiGate(url, b)) };
    } else if ((await hostedInfo()).hosted) return { ok: false, hosted: true, cloud_enabled: false };       // the web version asks nothing about AI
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

// Signed out: an open project takes over (its edits must stay), any other page goes to the sign-in.
let signedOut = null;
export const onSignedOut = (fn) => { signedOut = fn; };
function needSignIn(url) { if (signedOut) signedOut(url); else if (typeof location !== 'undefined') location.href = url; }

/** How long to wait for an answer (ms). Projects and links always end; a large project gets a second more for every 50 KB. */
export const waitFor = (url, body = '') => (/^\/api\/(projects|shares|trash)/.test(url) ? 45000 + Math.floor(String(body || '').length / 50) : 0);

/** Words for an answer that brings none of its own: "Request failed (502)" helps nobody. */
export function statusText(status) {
  if (status === 401) return tr('net.signed_out', 'You are signed out. Sign in and try again.');
  if (status === 403) return tr('net.refused', 'You are not allowed to do this here.');
  if (status === 404) return tr('net.not_found', 'This was not found. It may have been deleted or moved.');
  if (status === 413) return tr('net.too_large', 'This is too large to send.');
  if (status === 429) return tr('net.too_many', 'Too many requests. Wait a minute and try again.');
  return status >= 500 ? tr('net.server', 'The server has a problem. Try again in a minute.') : tr('net.failed', 'This did not work. Try again.');
}

/** opt.timeout (ms) sets another waiting time; opt.signal lets the person stop waiting. */
async function serverApi(url, { timeout, signal, ...opt }) {
  const ms = timeout ?? waitFor(url, opt.body), stop = ms ? new AbortController() : null, t = stop && setTimeout(() => stop.abort(), ms);
  if (signal) { if (stop) signal.addEventListener('abort', () => { stop.stopped = true; stop.abort(); }, { once: true }); else opt.signal = signal; }
  let r, j;
  try {
    r = await fetch(url, { ...opt, ...(stop ? { signal: stop.signal } : {}), headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    j = await r.json().catch((e) => { if (stop?.signal.aborted) throw e; return {}; });
  } catch (cause) {
    if (stop?.stopped || signal?.aborted) { const e = new Error(tr('net.stopped', 'Stopped.')); e.stopped = true; throw e; }
    const late = !!stop?.signal.aborted, e = new Error(late ? tr('net.late', 'The server did not answer in time. Try again.') : tr('net.offline', 'No connection to the server. Check your internet connection and try again.'));
    e.network = true; e.late = late; e.cause = cause; throw e;
  } finally { clearTimeout(t); }
  if (r.status === 401 && j.login_url) needSignIn(j.login_url);
  if (!r.ok) { const e = new Error(j.code === 'account_down' ? tr('load.account_down', 'Your sign-in cannot be checked at the moment. Your projects are safe. Try again in a minute.') : serverWords(j.detail, statusText(r.status))); e.status = r.status; e.code = j.code; e.body = j; throw e; }
  return j;
}

// ------------------------------------------------------------------ web version: account, credits, subscription
let hostedP = null, known = null;
/** {hosted, account_url, status, plans}: hosted = the public web version with accounts; false on the desktop app. refresh: ask the
 *  account service again. When no answer comes, what was known before is given back with stale: true. */
export function hostedInfo(refresh = false) {
  if (!hostedP || refresh) {
    const ask = hostedP = fetch('/api/hosted', { signal: AbortSignal.timeout(15000), ...(refresh ? { headers: { 'X-Fresh': '1' } } : {}) }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((h) => (known = h))
      .catch(() => { if (hostedP === ask) hostedP = null; return known ? { ...known, stale: true } : { hosted: false }; });       // no answer is not remembered: the next question asks again
  }
  return hostedP;
}
/** The credits of an action, from the price table of the account service. */
export function priceOf(info, action) {
  const row = info?.plans?.actions?.find((a) => a.app === 'spacio' && (a.action.endsWith('*') ? String(action).startsWith(a.action.slice(0, -1)) : a.action === action));
  return row?.credits ?? info?.plans?.default_credits ?? 1;
}

/** Could this action be paid now? Asks the account service and takes nothing. Always true on the desktop app; says why when not. */
export async function canUseCredit(action = '') {
  const h = await hostedInfo(true);
  if (!h.hosted) return true;
  if (h.stale) { toast(tr('net.offline', 'No connection to the server. Check your internet connection and try again.'), 5000); return false; }
  if (h.account_down && !h.status) { toast(tr('load.account_down', 'Your sign-in cannot be checked at the moment. Your projects are safe. Try again in a minute.'), 5000); return false; }
  window.dispatchEvent(new Event('rea-credits'));
  const st = h.status || {}, need = priceOf(h, action), left = st.credits == null ? null : Number(st.credits);
  if (st.subscription?.active || need <= 0 || (left == null ? st.can_run !== false : left >= need)) return true;
  await creditRefused({ subscribe_url: st.subscribe_url }, action);
  return false;
}

const waiting = new Map();              // action -> number of a request whose answer never came: the next press asks with the same number, so it is paid once
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
/** Takes the credit of a finished action. Gives back the number of the request (taken, or covered by the subscription), else ''. */
async function takeCredit(action) {
  const rid = waiting.get(action) || newId(); waiting.set(action, rid);
  const slow = setTimeout(() => toast(tr('busy.credits', 'Checking your credits…'), 20000), 900);
  let r, j = {};
  try {
    r = await fetch('/api/credits/use', { signal: AbortSignal.timeout(20000), method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, request_id: rid }) });
    j = await r.json().catch(() => ({}));
  } catch { toast(tr('credit.no_answer', 'No answer about your credits, so nothing was given out. Try again: it is counted only once.'), 6000); return ''; } finally { clearTimeout(slow); }
  hideToast(tr('busy.credits', 'Checking your credits…'));
  if (r.status < 500) waiting.delete(action);
  if (r.ok) { await creditDone(j); return rid; }
  if (r.status === 401) { if (j.login_url) needSignIn(j.login_url); return ''; }
  if (r.status === 402) { await creditRefused(j, action); return ''; }
  toast(r.status >= 500 ? tr('credit.no_answer', 'No answer about your credits, so nothing was given out. Try again: it is counted only once.') : serverWords(j.detail, statusText(r.status)), 6000);
  return '';
}
/** The result could not be handed over after all: the credit comes back. */
async function returnCredit(rid) {
  try { const r = await fetch('/api/credits/undo', { signal: AbortSignal.timeout(20000), method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request_id: rid }) }); if (!r.ok) return false; await hostedInfo(true); window.dispatchEvent(new Event('rea-credits')); return true; } catch { return false; }
}
/** The button that was pressed shows that something happens, and cannot be pressed a second time meanwhile. Gives back how to end it, or null while it is busy. */
function hold(key) {
  const b = document.activeElement?.closest?.('button, [role="button"]');
  if (going.has(key) || b?.getAttribute('aria-busy') === 'true') { toast(tr('busy.wait', 'Still working. One moment…')); return null; }
  going.add(key); b?.setAttribute('aria-busy', 'true');
  return () => { going.delete(key); b?.removeAttribute('aria-busy'); };
}
const going = new Set();
/** One paid action whose work is done elsewhere (Revit has answered): takes the credit now. Always true on the desktop app. */
export async function useCredit(action) {
  if (!(await hostedInfo()).hosted) return true;
  const done = hold(action); if (!done) return false;
  try { return !!(await takeCredit(action)); } finally { done(); }
}
/** One paid action, in the fair order: could it be paid, then the work, then the credit, then the result.
 *  make() does the work and gives back a function that hands the result over, or nothing when there is no result (it has said why).
 *  Whatever goes wrong before the credit is taken costs nothing. True when the result was handed over. */
export async function paid(action, make, failed = null) {
  const done = hold(action); if (!done) return false;
  let web = false, taken = '';
  try {
    web = !!(await hostedInfo()).hosted;
    if (web && !(await canUseCredit(action))) return false;
    const give = await make();
    if (typeof give !== 'function') return false;
    if (web && !(taken = await takeCredit(action))) return false;
    await give();
    return true;
  } catch (e) {
    console.error(e);
    const why = failed ? failed(e) : e.message;
    toast(web && (!taken || await returnCredit(taken)) ? `${why} ${tr('credit.none_used', 'No credit was used.')}` : why, 6000);
    return false;
  } finally { done(); }
}
/** After a credit was taken, here or by the server inside an action: the new balance everywhere, and a short note. */
export async function creditDone(j = {}) {
  const h = await hostedInfo(), left = h.status?.credits;
  known = { ...h, status: { ...(h.status || {}), ...j } }; hostedP = Promise.resolve(known);
  if (j.charged !== false && !(j.subscription ?? h.status?.subscription)?.active && j.credits != null) creditNote(j.credits, Number(left) - Number(j.credits));
  window.dispatchEvent(new Event('rea-credits'));
}
/** Refused because the credits are used up: the balance everywhere, and what can be done (account-menu.js). */
export async function creditRefused(j = {}, action = '') {
  const h = await hostedInfo(), left = j.credits ?? (h.status?.credits > 0 && !j.needed ? 0 : h.status?.credits ?? 0);
  known = { ...h, status: { ...(h.status || {}), credits: left } }; hostedP = Promise.resolve(known);
  window.dispatchEvent(new Event('rea-credits'));
  const { showUpgrade } = await import('./account-menu.js');
  await showUpgrade({ info: known, action, left, plansUrl: j.subscribe_url });
}
/** "1 credit used, 13 left": its own short message, so that the message of the tool itself does not wipe it out. */
function creditNote(left, used) {
  let el = document.getElementById('credit-note');
  if (!el) { el = document.createElement('div'); el.id = 'credit-note'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = used > 1 ? tr('credit.used_n', '{k} credits used, {n} left.', { k: used, n: left }) : tr('credit.used', '1 credit used, {n} left.', { n: left }); el.hidden = false;
  clearTimeout(creditNote.t); creditNote.t = setTimeout(() => { el.hidden = true; }, 5000);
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
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = uiText(msg); el.style.display = 'block';
  clearTimeout(toastT); toastT = setTimeout(() => { el.style.display = 'none'; }, ms);
}
/** Takes a waiting message away when the work is done, but no other message. */
export function hideToast(msg) { const el = document.querySelector('.toast'); if (el && el.textContent === uiText(msg)) el.style.display = 'none'; }
export function modal(title, html, actions) {
  return new Promise((resolve) => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>${H(title)}</h3><div>${html}</div><div class="acts">${actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''}" data-i="${i}">${H(a.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(bg);
    const inp = bg.querySelector('input'); if (inp) { inp.focus(); inp.select?.(); }
    const done = (v) => { bg.remove(); resolve(v); };
    bg.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { const a = actions[+b.dataset.i]; done(a.value === 'input' ? bg.querySelector('input').value : a.value); } else if (e.target === bg) done(null); });
    bg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === inp && !inp.readOnly && !/^(radio|checkbox|button|range|color|file)$/.test(inp.type)) { e.preventDefault(); done(inp.value); }          // Enter in the box is OK; on a button it is that button
    if (e.key === 'Escape') done(null); });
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
