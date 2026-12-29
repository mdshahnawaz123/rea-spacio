// Reading a real model from Masterplan Twin: turning its concept outline into REA Spacio geometry.
//
// Masterplan Twin keeps the IFC files, reads them and versions them. REA Spacio asks it for one small thing:
// the storeys of a model, their plan footprints, and the rooms and homes on them. This file converts that
// answer into the shapes REA Spacio works with. It talks to no network itself: the REA Spacio server fetches
// and caches the outline, so the key never reaches the browser.
import * as P from './poly.js';
import { uid } from './model.js';

/** The contract this build understands. A newer Masterplan Twin is refused rather than half-read. */
export const CONTRACT = 1;
/** Two storeys count as the same floor plate when their outlines differ by less than this share of the area. */
export const SAME_PLATE = 0.06;
const DEFAULT_FTF = 3.2;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Readable problem with an outline, or null when it can be used. */
export function contractProblem(outline) {
  if (!outline || typeof outline !== 'object') return 'No outline was returned.';
  if (outline.contract == null) return 'This answer does not say which contract it follows.';
  if (outline.contract > CONTRACT) return `ArchiTwin Hub speaks contract ${outline.contract}; this build of ArchiTwin Concept understands ${CONTRACT}. Update ArchiTwin Concept.`;
  if (outline.contract < CONTRACT) return `ArchiTwin Hub speaks contract ${outline.contract}; this build expects ${CONTRACT}. Update ArchiTwin Hub.`;
  if (!Array.isArray(outline.storeys)) return 'The outline has no storeys.';
  return null;
}

const regionOf = (shapes) => (Array.isArray(shapes) ? shapes : []).map((s) => ({
  outer: (s.outer || []).map((p) => [p[0], p[1]]), holes: (s.holes || []).map((h) => h.map((p) => [p[0], p[1]])),
})).filter((s) => s.outer.length >= 3);

/** Move and turn a region: rotate about [0,0] by `rot` degrees, then shift by [dx, dy]. */
export function placeRegion(region, { dx = 0, dy = 0, rot = 0 } = {}) {
  const a = (rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const pt = ([x, y]) => [r3(x * cs - y * sn + dx), r3(x * sn + y * cs + dy)];
  return region.map((s) => ({ outer: s.outer.map(pt), holes: (s.holes || []).map((h) => h.map(pt)) }));
}

/** How far apart two footprints are, as a share of the larger area (0 = the same plate). */
export function plateDifference(a, b) {
  const aa = P.regionArea(a), ab = P.regionArea(b);
  if (!aa && !ab) return 0;
  if (!aa || !ab) return 1;
  const diff = P.regionArea(P.difference(a, b)) + P.regionArea(P.difference(b, a));
  return diff / Math.max(aa, ab);
}

/** Storeys grouped into stacks of one repeated plate: [{from, to, floors, ftf, base, region, storeys}]. */
export function stackStoreys(outline, { samePlate = SAME_PLATE } = {}) {
  const rows = outline.storeys.filter((s) => s.outline && s.outline.length);
  const stacks = [];
  for (const s of rows) {
    const region = regionOf(s.outline), last = stacks[stacks.length - 1];
    if (last && plateDifference(last.region, region) <= samePlate) {
      last.to = s;
      last.storeys.push(s);
      continue;
    }
    stacks.push({ from: s, to: s, region, storeys: [s] });
  }
  for (const st of stacks) {
    const levels = st.storeys.map((s) => s.elevation).filter((v) => typeof v === 'number');
    const heights = st.storeys.map((s) => s.height).filter((v) => typeof v === 'number' && v > 0.5);
    st.floors = st.storeys.length;
    st.base = levels.length ? r3(Math.min(...levels)) : 0;
    st.ftf = r3(heights.length ? heights.reduce((a, b) => a + b, 0) / heights.length : DEFAULT_FTF);
    st.ftfKnown = heights.length > 0;
  }
  return stacks;
}

/**
 * The model as editable REA Spacio buildings.
 * place: {dx, dy, rot}. Returns { masses, notes, skipped }.
 */
export function outlineToMasses(outline, { place = {}, use = 'residential', name = '' } = {}) {
  const problem = contractProblem(outline);
  if (problem) throw new Error(problem);
  const stacks = stackStoreys(outline);
  const notes = [], skipped = [];
  const label = name || outline.building?.name || outline.model?.name || 'Imported building';
  for (const s of outline.storeys) if (!s.outline || !s.outline.length) skipped.push(`${s.name}: no footprint in the model`);
  const masses = stacks.map((st, i) => {
    const shapes = P.clean(placeRegion(st.region, place));
    if (!st.ftfKnown) notes.push(`${st.from.name}: the model gives no storey height, so ${DEFAULT_FTF} m is assumed.`);
    return {
      id: uid(), use, floors: st.floors, ftf: st.ftf, base: st.base, autoBase: false, shapes,
      name: stacks.length > 1 ? `${label} · ${st.from.name}${st.floors > 1 ? `–${st.to.name}` : ''}` : label,
      fromModel: {
        app: 'Masterplan Twin', modelId: outline.model?.id, modelName: outline.model?.name,
        sha256: outline.model?.sha256, version: outline.model?.version, contract: outline.contract,
        storeys: st.storeys.map((x) => x.global_id), readAt: outline.generated_at,
      },
    };
  });
  if (!masses.length) notes.push('No storey in this model has a footprint, so no building could be made.');
  return { masses, notes, skipped };
}

/** The model as one read-only context building (neighbour), for shadow, views and noise. */
export function outlineToContext(outline, { place = {} } = {}) {
  const problem = contractProblem(outline);
  if (problem) throw new Error(problem);
  const region = regionOf(outline.building?.outline || []);
  if (!region.length) throw new Error('This model has no building footprint to place as context.');
  const placed = placeRegion(region, place);
  const h = outline.building?.height;
  // the shape the site's context list already uses: {name, h, outer, holes}
  return placed.map((s) => ({
    name: outline.building?.name || outline.model?.name || 'Imported model',
    h: typeof h === 'number' && h > 0 ? r3(h) : null, outer: s.outer, holes: s.holes || [],
    fromModel: { app: 'Masterplan Twin', modelId: outline.model?.id, sha256: outline.model?.sha256 },
  }));
}

/** Rooms of the model, by storey, kept beside the design as measured data (not generated). */
export function outlineRooms(outline, { place = {} } = {}) {
  const problem = contractProblem(outline);
  if (problem) throw new Error(problem);
  return outline.storeys.map((s) => ({
    storey: s.name, elevation: s.elevation,
    rooms: (s.spaces || []).map((sp) => ({
      id: sp.global_id, name: sp.name, area: sp.area, unitKey: sp.unit_key || null, unitType: sp.unit_type || null,
      shapes: P.clean(placeRegion(regionOf(sp.outline), place)),
    })),
  })).filter((s) => s.rooms.length);
}

/** Where to put the model so it lands on the plot: centre of the plot, keeping the model's own rotation. */
export function autoPlace(outline, plotPoints) {
  const region = regionOf(outline.building?.outline || []);
  const g = outline.georeference || {};
  const rot = typeof g.rotation_deg === 'number' ? r3(g.rotation_deg) : 0;
  if (!region.length || !Array.isArray(plotPoints) || plotPoints.length < 3) {
    return { dx: 0, dy: 0, rot, basis: 'The model is placed at the site origin: there was no footprint or plot to centre it on.' };
  }
  const turned = placeRegion(region, { rot });
  const b = P.bbox(P.regionPts(turned)), c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const pb = P.bbox(plotPoints), pc = [(pb.x0 + pb.x1) / 2, (pb.y0 + pb.y1) / 2];
  return {
    dx: r3(pc[0] - c[0]), dy: r3(pc[1] - c[1]), rot,
    basis: g.easting != null && g.northing != null
      ? `Centred on your plot. The model is georeferenced (${g.crs || 'coordinate system not named'}), but your plot has no survey position here, so the two were not matched by coordinates.`
      : 'Centred on your plot. The model carries no georeference, so it cannot be placed by coordinates.',
  };
}

/** Short description of what arrived, for the panel and the report. */
export function outlineSummary(outline) {
  const problem = contractProblem(outline);
  if (problem) return { ok: false, problem };
  const st = outline.storeys || [], rep = outline.report || {};
  const rooms = st.reduce((t, s) => t + (s.spaces?.length || 0), 0);
  const stacks = stackStoreys(outline);
  return {
    ok: true, model: outline.model?.name || '', version: outline.model?.version,
    project: outline.project?.name || '', readAt: outline.generated_at,
    storeys: st.length, withFootprint: st.filter((s) => s.outline?.length).length, stacks: stacks.length,
    rooms, roomsCut: !!rep.spaces_cut_off, units: (outline.units || []).length,
    footprint: outline.building?.area || 0, height: outline.building?.height,
    skipped: rep.skipped || [], skippedTotal: rep.skipped_total || 0,
  };
}

const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/**
 * Render review markups fetched from Masterplan Twin (/api/bridge/markups) into safe HTML cards.
 */
export function formatBridgeMarkupsHTML(markups) {
  if (!Array.isArray(markups) || !markups.length) {
    return '<div style="color:#64748b;font-size:12px;margin-top:4px;">No review markups found in ArchiTwin Hub yet.</div>';
  }
  return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin-top:6px;">${markups
    .map((m, idx) => {
      const snap = typeof m.snapshot_png_base64 === 'string' && m.snapshot_png_base64.startsWith('data:image/')
        ? `<img src="${escHtml(m.snapshot_png_base64)}" alt="${escHtml(m.title)}" style="width:100%;height:96px;object-fit:cover;border-radius:6px;background:#0f172a;display:block;margin-bottom:6px;"/>`
        : '';
      const optBadge = m.concept_option_name
        ? `<span style="padding:1px 6px;border-radius:999px;background:#f3e8ff;color:#6b21a8;font-size:10.5px;font-weight:600;">${escHtml(m.concept_option_name)}</span>`
        : '';
      const kindBadge = m.is_sheet_markup
        ? '<span style="padding:1px 6px;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:10.5px;font-weight:600;">2D Sheet</span>'
        : `<span style="padding:1px 6px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:10.5px;font-weight:600;">3D (${Number(m.markup_shape_count) || 0})</span>`;
      const dateStr = m.creation_date ? String(m.creation_date).slice(0, 10) : '';
      return `<button type="button" data-mt-markup="${idx}" style="text-align:left;padding:8px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;color:#0f172a;cursor:pointer;display:flex;flex-direction:column;gap:3px;">
        ${snap}
        <div style="font-weight:700;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(m.title)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;">${kindBadge}${optBadge}</div>
        <div style="font-size:11px;color:#475569;">${escHtml(m.project_name || '')}${m.creation_author ? ` · ${escHtml(m.creation_author)}` : ''}${dateStr ? ` · ${escHtml(dateStr)}` : ''}</div>
      </button>`;
    })
    .join('')}</div>`;
}
