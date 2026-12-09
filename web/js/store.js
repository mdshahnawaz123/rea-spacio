// Projects kept outside the server: in this browser (IndexedDB) or in a folder on this computer (File System Access
// API, Chrome and Edge). They never leave the computer. Cloud projects (hosted) or server projects (desktop app) keep
// using the server API. The app keeps calling /api/projects…; api() in util.js sends local ids here.
//
// Ids: 'lb' + 10 hex = in this browser, 'lf' + 10 hex = in a folder. Server ids are 12 hex, so they never collide.
// Documents have the server's shape: {id, version, created, updated, by, project}.

export const NOT_LOCAL = Symbol('not-local');
export const LOCATIONS = { browser: 'This browser', computer: 'A folder on this computer' };
const LOCAL_ID = /^l[bf][0-9a-f]{10}$/;
export const isLocalId = (id) => LOCAL_ID.test(String(id || ''));
export const folderSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

// ------------------------------------------------------------------ IndexedDB
let dbp = null;
function idb() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('rea-spacio-local', 1);
    r.onupgradeneeded = () => { for (const s of ['projects', 'trash', 'meta']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function req(store, mode, fn) {
  return idb().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage was refused by the browser.'));
  }));
}
const idbGet = (s, k) => req(s, 'readonly', (st) => st.get(k));
const idbPut = (s, k, v) => req(s, 'readwrite', (st) => st.put(v, k));
const idbDel = (s, k) => req(s, 'readwrite', (st) => st.delete(k));
const idbAll = (s) => req(s, 'readonly', (st) => st.getAll());

// ------------------------------------------------------------------ helpers
const now = () => Date.now() / 1000;
function newId(kind) {
  const b = new Uint8Array(5);
  crypto.getRandomValues(b);
  return (kind === 'computer' ? 'lf' : 'lb') + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export function summary(doc, location) {
  const p = doc.project || {};
  return { id: doc.id, name: p.name || 'Untitled', address: p.site?.address || '', updated: doc.updated, created: doc.created,
    version: doc.version || 0, alternatives: (p.alternatives || []).length, thumb: p.thumb || '', location };
}
function fail(status, detail, body) { const e = new Error(detail); e.status = status; e.body = { detail, ...(body || {}) }; return e; }
const safeName = (s) => String(s || 'Untitled').replace(/[^A-Za-z0-9 _\-]+/g, ' ').trim().slice(0, 60) || 'Untitled';

// ------------------------------------------------------------------ folder on this computer
let folderHandle = null;
export async function getFolder() {
  if (folderHandle) return folderHandle;
  try { folderHandle = (await idbGet('meta', 'folder')) || null; } catch { folderHandle = null; }
  return folderHandle;
}
/** Ask the person to pick the folder (needs a click). */
export async function chooseFolder() {
  if (!folderSupported()) throw fail(400, 'Saving to a folder needs Chrome or Edge. Use “This browser”, or Export / Import project files.');
  const h = await window.showDirectoryPicker({ id: 'rea-spacio-projects', mode: 'readwrite' });
  await useFolder(h);
  return h;
}
export async function useFolder(h) { folderHandle = h; await idbPut('meta', 'folder', h); }
/** Folder access for this visit: granted, or ask (only works from a click). */
export async function folderAccess(ask = false) {
  const h = await getFolder();
  if (!h) return 'none';
  if (!h.queryPermission) return 'granted';                       // origin-private test folders
  let p = await h.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'readwrite' });
  return p;
}
async function folderOrFail() {
  const h = await getFolder();
  if (!h) throw fail(409, 'Choose the folder for projects on this computer first.', { needs: 'folder' });
  if ((await folderAccess(false)) !== 'granted') throw fail(423, 'Allow access to your projects folder to continue.', { needs: 'folder-access', folder: h.name });
  return h;
}
const fileFor = (doc) => `${safeName(doc.project?.name)}.${doc.id}.rea.json`;
async function findFile(h, id) {
  for await (const [name, entry] of h.entries()) if (entry.kind === 'file' && name.endsWith(`.${id}.rea.json`)) return name;
  return null;
}
async function readFile(h, name) { return JSON.parse(await (await (await h.getFileHandle(name)).getFile()).text()); }
async function writeFile(h, name, doc) {
  const w = await (await h.getFileHandle(name, { create: true })).createWritable();
  await w.write(JSON.stringify(doc));
  await w.close();
}
async function folderList() {
  const h = await getFolder();
  if (!h) return [];
  const idx = (await idbGet('meta', 'folderIndex')) || {};
  if ((await folderAccess(false)) !== 'granted') return Object.values(idx).map((x) => ({ ...x, needsAccess: true }));
  const out = {}, list = [];
  for await (const [name, entry] of h.entries()) {
    const m = entry.kind === 'file' && name.match(/\.(lf[0-9a-f]{10})\.rea\.json$/);
    if (!m) continue;
    try { const doc = await readFile(h, name); if (doc.id === m[1]) { out[doc.id] = summary(doc, 'computer'); list.push(out[doc.id]); } } catch { /* not a project file */ }
  }
  await idbPut('meta', 'folderIndex', out);
  return list;
}

// ------------------------------------------------------------------ one interface for both places
async function load(id) {
  if (id.startsWith('lb')) { const d = await idbGet('projects', id); if (!d) throw fail(404, 'Project not found in this browser.'); return d; }
  const h = await folderOrFail(), name = await findFile(h, id);
  if (!name) throw fail(404, 'Project file not found in your folder.');
  return readFile(h, name);
}
async function store(doc, previous) {
  if (doc.id.startsWith('lb')) return idbPut('projects', doc.id, doc);
  const h = await folderOrFail(), name = fileFor(doc), old = previous ? await findFile(h, doc.id) : null;
  await writeFile(h, name, doc);
  if (old && old !== name) { try { await h.removeEntry(old); } catch { /* keep both */ } }
}
async function create(location, project, by) {
  const doc = { id: newId(location), version: 1, created: now(), updated: now(), by: String(by || '').slice(0, 40), project };
  await store(doc, false);
  return doc;
}
async function remove(id) {
  const doc = await load(id);
  if (id.startsWith('lb')) {
    const tid = `${id}-${Math.floor(now())}`;
    await idbPut('trash', tid, { ...doc, trash_id: tid, deleted_at: Math.floor(now()) });
    await idbDel('projects', id);
    return;
  }
  const h = await folderOrFail(), name = await findFile(h, id);
  const bin = await h.getDirectoryHandle('.rea-trash', { create: true });
  await writeFile(bin, name, doc);                                  // a copy stays in the folder's .rea-trash
  await h.removeEntry(name);
}

export async function listLocal() {
  const browser = (await idbAll('projects').catch(() => [])).map((d) => summary(d, 'browser'));
  const folder = await folderList().catch(() => []);
  return [...browser, ...folder];
}
export async function trashLocal() {
  return (await idbAll('trash').catch(() => [])).map((d) => ({ ...summary(d, 'browser'), trash_id: d.trash_id, deleted_at: d.deleted_at }));
}

/** Handles /api/projects… and /api/trash… for local projects; NOT_LOCAL for everything else. */
export async function routeLocal(url, opt = {}) {
  const method = String(opt.method || 'GET').toUpperCase();
  let body = {};
  try { body = opt.body ? JSON.parse(opt.body) : {}; } catch { body = {}; }
  if (url === '/api/projects' && method === 'POST' && (body.location === 'browser' || body.location === 'computer')) {
    const doc = await create(body.location, body.project || { name: (body.name || 'Untitled project').slice(0, 120) }, body.client_name);
    return { ...doc, location: body.location };
  }
  const tr = String(url).match(/^\/api\/trash\/(lb[0-9a-f]{10})-(\d+)\/restore$/);
  if (tr && method === 'POST') {
    const tid = `${tr[1]}-${tr[2]}`, d = await idbGet('trash', tid);
    if (!d) throw fail(404, 'Not in this browser’s trash.');
    const { trash_id, deleted_at, ...doc } = d;
    await idbPut('projects', doc.id, { ...doc, updated: now() });
    await idbDel('trash', tid);
    return { ok: true, id: doc.id };
  }
  const m = String(url).match(/^\/api\/projects\/(l[bf][0-9a-f]{10})(?:\/([a-z-]+))?$/);
  if (!m) return NOT_LOCAL;
  const [, id, sub] = m;
  if (!sub && method === 'GET') return { ...(await load(id)), location: id.startsWith('lb') ? 'browser' : 'computer' };
  if (!sub && method === 'PUT') {
    const cur = await load(id);
    const base = body.base_version;
    if (base != null && base !== cur.version && !body.force) throw fail(409, 'This project was changed in another tab first.', { current: cur });
    const doc = { ...cur, project: body.project || cur.project, version: (cur.version || 0) + 1, updated: now(), by: String(body.client_name || '').slice(0, 40), by_client: String(body.client || '').slice(0, 40) };
    await store(doc, true);
    return { version: doc.version, updated: doc.updated };
  }
  if (!sub && method === 'DELETE') { await remove(id); return { ok: true }; }
  if (sub === 'version') { const d = await load(id); return { version: d.version, updated: d.updated }; }
  if (sub === 'presence') return [];                                // local projects are not shared live
  if (sub === 'duplicate' && method === 'POST') {
    const d = await load(id);
    const copy = await create(id.startsWith('lb') ? 'browser' : 'computer', { ...d.project, name: `${d.project?.name || 'Untitled'} (copy)` }, d.by);
    return summary(copy, id.startsWith('lb') ? 'browser' : 'computer');
  }
  throw fail(404, 'This action is not available for projects stored on this computer.');
}
