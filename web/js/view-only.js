// A viewer may look at everything in a shared project, work out studies and reports, and make an own copy. The project itself stays
// as its owner and editors have it: tools that change it are not shown, and whatever changes it all the same is put back at once.
// The server refuses every change of a viewer too (READ_ONLY in server.py); this file only keeps the screen honest.
import { tr } from './i18n.js';

export const isViewer = (S) => S?.role === 'viewer';
/** Somebody else's project: people, links, Confidential and deleting belong to the owner alone. */
export const isMember = (S) => S?.role === 'editor' || S?.role === 'viewer';

/** The tools of the bar and of "All tools" that stay for a viewer (button or row id, or its selector in tools-menu.js). */
export const VIEW_TOOLS = new Set(['tool-plans', 'tool-studies', 'btn-upgrade', 'btn-options', 'tool-export', 'btn-all-tools', 'btn-help',
  'at-own-copy', 'at-schedule', 'at-checks', 'at-compare', 'at-revit', 'at-drawings', '#btool-globe', '#btool-rooms', '#btn-top-cutaway', '#btn-sun-study', '#btool-measure', '#dock-btn-money',
  '.spacio-dock-btn[data-drawer="analytics"]', '#btn-cam-snap', '#btn-render', '#btn-showcase', '#btn-view-mode', '#btn-team', '#btn-view-3d', '#btn-view-2d', '#btn-view-fit', '#btn-layer-toggle', '#btn-lod-mode',
  '#revit-live-entry-btn', '#btn-top-download', '#spacio-lang-toggle', '#spacio-guide-btn']);

// what looking at a project sets by itself: which design is open, small pictures, units, the date of a study, the title block of a sheet
const OWN = ['activeAlt', 'thumb', 'display', 'titleBlock', 'analysis'], OWN_ALT = ['thumb', 'thumbKey', 'kpi', 'lastPackageId'];
const drop = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));
/** The part of a project that only editors change, as text. */
export const content = (p) => JSON.stringify({ ...drop(p, OWN), alternatives: (p.alternatives || []).map((a) => drop(a, OWN_ALT)) });

/** Makes target equal to source without replacing it, so that open windows that hold a part of it show the right values again. */
export function putBack(target, source) {
  if (Array.isArray(target)) target.length = source.length; else for (const k of Object.keys(target)) if (!(k in source)) delete target[k];
  for (const [k, v] of Object.entries(source)) {
    const t = target[k], both = t && v && typeof t === 'object' && typeof v === 'object' && Array.isArray(t) === Array.isArray(v);
    if (both) putBack(t, v); else target[k] = v;
  }
  return target;
}

export function mountViewOnly({ S, toast }) {
  let kept = '', text = '', said = 0;
  const say = () => { if (Date.now() - said > 4000) { said = Date.now(); toast(tr('view.refused', 'You can only look at this project. To try something out, make your own copy under All tools.'), 5000); } };
  return {
    say,
    /** The project as it is now is the right one: after opening it, after a colleague's change, after opening another design. */
    keep() { if (!isViewer(S)) return; kept = JSON.stringify(S.project); text = content(S.project); },
    /** Something may have changed the project. True when it did and was put back. */
    guard() {
      if (!kept || content(S.project) === text) return false;
      const right = JSON.parse(kept), now = S.project, own = new Map((now.alternatives || []).map((a) => [a.id, a]));
      for (const k of OWN) if (now[k] !== undefined) right[k] = structuredClone(now[k]);
      for (const a of right.alternatives || []) for (const k of OWN_ALT) if (own.get(a.id)?.[k] !== undefined) a[k] = structuredClone(own.get(a.id)[k]);
      if (!right.alternatives?.some((a) => a.id === right.activeAlt)) right.activeAlt = right.alternatives?.[0]?.id;
      putBack(now, right);
      say();
      return true;
    },
  };
}
