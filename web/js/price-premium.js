/**
 * Price added per floor and per level of view, on the user's own percentages. Homes only; off until set.
 * Views come from the per-home scorecard (views-value.js), worked out on request and kept with the design. When the
 * design or its surroundings change they no longer count until worked out again.
 */
export const VIEW_KINDS = [['open', 'Open view'], ['green', 'View of green'], ['water', 'View of water'], ['landmark', 'View of a landmark']];
export const MAX_VIEW_ROWS = 6;

const num = (v, lo, hi) => (v === undefined || v === null || v === '' || typeof v === 'object' || !Number.isFinite(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v))));

/** { floor, views: [{ kind, min, pct }] } in use, or null when nothing is set. */
export function premiumInputs(project) {
  const q = project?.feasibility?.premium;
  if (!q || typeof q !== 'object') return null;
  const floor = num(q.floor_pct, -20, 20) || 0;
  const views = (Array.isArray(q.views) ? q.views : []).slice(0, MAX_VIEW_ROWS)
    .map((r) => ({ kind: VIEW_KINDS.find((k) => k[0] === r?.kind)?.[0] || 'open', min: num(r?.min, 0, 100) ?? 0, pct: num(r?.pct, -90, 300) || 0 })).filter((r) => r.pct);
  return floor || views.length ? { floor, views } : null;
}

/** Signature of everything the views depend on: not names, and not the rooms chosen inside a home. */
export function viewsKey(project, alt) {
  const { site } = project, text = JSON.stringify([(alt?.masses || []).map((q) => { if (!q || typeof q !== 'object') return q; const { roomPlans, name, ...m } = q; return m; }), site?.plot, site?.context, site?.landmarks, site?.terrain?.fetched, project.units]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** Keeps the scorecard's views with the design: [open, green, water, landmark] in % per home. */
export function keepViews(project, alt, scorecard) {
  const homes = {};
  for (const h of scorecard.homes) homes[h.key] = [h.open, h.green, h.water, Math.max(0, ...Object.values(h.landmarks || {}).map((l) => l.share || 0))].map((v) => Math.round(v || 0));
  alt.viewLevels = { key: viewsKey(project, alt), homes };
}

/** Carries views that still count over to a copy of the design; `ids` maps the old building ids to the new ones. */
export function copyViews(project, source, copy, ids) {
  if (viewsState(project, source) !== 'ready') return;
  const homes = {};
  for (const [k, v] of Object.entries(source.viewLevels.homes)) { const [m, ...rest] = k.split('|'); homes[[ids.get(m) || m, ...rest].join('|')] = v; }
  copy.viewLevels = { key: viewsKey(project, copy), homes };
}

/** 'none' (not worked out), 'old' (the design changed since) or 'ready'. */
export function viewsState(project, alt) {
  if (!alt?.viewLevels?.homes) return 'none';
  return alt.viewLevels.key === viewsKey(project, alt) ? 'ready' : 'old';
}

/**
 * Premium of each home as the Map computeRevenue() takes, or null. Floors are counted above the ground floor of the
 * whole building, podium included. The first view row a home meets counts.
 */
export function homePremiums(project, D) {
  const q = premiumInputs(project);
  if (!q) return null;
  const alt = (project.alternatives || []).find((a) => a.id === D?.altId);
  const homes = q.views.length && viewsState(project, alt) === 'ready' ? alt.viewLevels.homes : null, out = new Map();
  for (const x of D?.masses || []) for (const [i, fl] of (x.floorData || []).entries()) {
    if (fl.use !== 'residential') continue;
    const k = Number.isInteger(fl.k) ? fl.k : i, level = k + Math.max(0, (x.storeys || 0) - (x.m?.floors || 0));
    for (const u of fl.layout?.units || []) {
      const key = `${x.m?.id || ''}|${k}|${u.id}`, seen = homes?.[key];
      const row = seen && q.views.find((r) => (seen[VIEW_KINDS.findIndex((v) => v[0] === r.kind)] || 0) >= r.min);
      out.set(key, { premiumPct: q.floor * level + (row?.pct || 0) });
    }
  }
  return out;
}

/** True when view prices are entered but the views of this design are missing or out of date, so they are not counted. */
export const viewsMissing = (project, D) => !!premiumInputs(project)?.views.length && viewsState(project, (project.alternatives || []).find((a) => a.id === D?.altId)) !== 'ready';
