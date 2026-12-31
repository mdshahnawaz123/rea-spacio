// Shareable design state and per-project workspace memory.
// The active design lives in the address bar (?p=<project>&a=<design>); the view
// (plan/3D, left panel, statistics tab) is remembered in this browser only.

export const VIEW_VERSION = 1;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const storageKey = (projectId) => `rea.workspace.v${VIEW_VERSION}.${projectId}`;

/** The design id written in the address bar, or null when absent or malformed. */
export function readDesignParam(search) {
  let raw;
  try { raw = new URLSearchParams(String(search ?? '')).get('a'); } catch (_) { return null; }
  if (raw == null) return null;
  const id = raw.trim();
  return ID_RE.test(id) ? id : null;
}

/** A deep link wins when it names a design of this project; otherwise the saved active design, then the first. */
export function resolveDesign(alternatives, activeAlt, requestedId) {
  const list = Array.isArray(alternatives) ? alternatives : [];
  const has = (id) => typeof id === 'string' && list.some((a) => a && a.id === id);
  if (typeof requestedId === 'string' && ID_RE.test(requestedId) && has(requestedId)) return requestedId;
  if (has(activeAlt)) return activeAlt;
  return list.find((a) => a && typeof a.id === 'string')?.id ?? null;
}

/** The page address with this project and design in it; every other parameter and the hash stay as they are. */
export function withDesignInUrl(href, projectId, altId) {
  let u;
  try { u = new URL(String(href)); } catch (_) { return String(href ?? ''); }
  if (projectId) u.searchParams.set('p', projectId);
  const id = String(altId ?? '').trim();
  if (ID_RE.test(id)) u.searchParams.set('a', id);
  else u.searchParams.delete('a');
  return u.toString();
}

const pick = (value, allowed) => (typeof value === 'string' && allowed.includes(value) ? value : null);
const noView = () => ({ plan: false, panel: null, statTab: null });

/** View state for one project: { plan, panel, statTab }. Unknown or stale values are dropped. */
export function readView(storage, projectId, { panels = [], tabs = [] } = {}) {
  if (!storage || !ID_RE.test(String(projectId || ''))) return noView();
  let raw;
  try { raw = storage.getItem(storageKey(projectId)); } catch (_) { return noView(); }
  if (!raw) return noView();
  let o;
  try { o = JSON.parse(raw); } catch (_) { return noView(); }
  if (!o || typeof o !== 'object' || o.v !== VIEW_VERSION) return noView();
  return { plan: o.plan === true, panel: pick(o.panel, panels), statTab: pick(o.statTab, tabs) };
}

/** Remember the view for one project. Storage failures (private windows, quota) are ignored. */
export function writeView(storage, projectId, view = {}, { panels = [], tabs = [] } = {}) {
  if (!storage || !ID_RE.test(String(projectId || ''))) return;
  const clean = {
    v: VIEW_VERSION,
    plan: view.plan === true,
    panel: pick(view.panel, panels),
    statTab: pick(view.statTab, tabs),
  };
  try { storage.setItem(storageKey(projectId), JSON.stringify(clean)); } catch (_) { /* ignore */ }
}
