// Revalidation of a SAVED surface-parking layout (stalls + drive aisles + entry), e.g. the one the residential
// workflow records with each option. Buildings, plots and exclusions can be edited after the layout was made,
// so every figure recomputes, from the current geometry:
//   1. the usable driving space  = recorded aisles ∩ plot − buildings − exclusions,
//   2. the part of it that is at least one aisle width wide (morphological opening),
//   3. which pieces of that network reach a vehicle entry (recorded route, or an assumed straight driveway
//      to the plot frontage, which is reported as unverified),
//   4. which recorded stalls are fully clear AND open onto a reachable aisle.
// Only those stalls are counted. This is plan-geometry connectivity only: swept paths, turning radii, gradients,
// sight lines and the road connection itself are NOT checked (transport-engineering review required).
import * as P from './poly.js';

export const ACCESS_BASIS = 'Plan-geometry connectivity only: stalls and full-width aisles are clear of buildings, exclusions and the plot edge, and connect to the entry. Swept paths, turning radii, gradients and the road connection are not checked.';

const regionOf = (list) => P.unionAll((list || []).map((s) => (Array.isArray(s) ? s : [s])).filter((r) => r.length));

/** Shortest distance between two regions' boundaries, with the closest pair of points. */
function closestPair(A, segs) {
  let best = { d: Infinity, a: null, b: null };
  for (const s of A) for (const r of [s.outer, ...(s.holes || [])]) for (let i = 0; i < r.length; i++) {
    const p = r[i];
    for (const [a, b] of segs) {
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)), q = [a[0] + t * dx, a[1] + t * dy];
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best.d) best = { d, a: p, b: q };
    }
  }
  return best;
}

/**
 * @param layout  { stalls: [region], aisles: [region], entry?: [[x,y],...], bays, status }
 * @param ctx     { plot: region, buildings: region, exclusions: region, minAisle: m, frontage: [[a,b],...], maxDriveway: m }
 */
export function revalidateStoredParking(layout, ctx) {
  const minAisle = Number.isFinite(ctx.minAisle) && ctx.minAisle > 0 ? ctx.minAisle : 6.0;
  const plot = ctx.plot || [], blocked = P.unionAll([...(ctx.buildings || []), ...(ctx.exclusions || [])]);
  const stalls = (layout?.stalls || []).map((s) => (Array.isArray(s) ? s : s?.poly ? s.poly : [s]));
  const out = { recorded: stalls.length, bays: 0, stalls: [], counted: [], issues: [], basis: ACCESS_BASIS, minAisle,
    entryStatus: 'none', entries: [], drivable: [], reachable: [], blockedAisleArea: 0, narrowAisleArea: 0, outsidePlotAisleArea: 0 };
  if (!stalls.length) return out;
  const aisleRaw = regionOf(layout.aisles);
  if (!P.regionArea(aisleRaw)) {
    out.issues.push('No drive aisles are recorded with this layout, so no stall can be shown to be reachable.');
    out.stalls = stalls.map((shape) => ({ shape, status: 'no_aisle_recorded' }));
    return out;
  }
  // 1-2. usable and wide-enough driving space
  const inPlot = P.intersect(aisleRaw, plot);
  out.outsidePlotAisleArea = Math.max(0, P.regionArea(aisleRaw) - P.regionArea(inPlot));
  const usable = P.difference(inPlot, blocked);
  out.blockedAisleArea = Math.max(0, P.regionArea(inPlot) - P.regionArea(usable));
  // opening radius: half the minimum aisle less 5 cm, so an aisle drawn at exactly the minimum width survives
  // the millimetre rounding of the polygon engine, while one narrowed by 10 cm or more is removed
  const r = Math.max(0.5, minAisle / 2 - 0.05);
  const drivable = P.intersect(P.offset(P.offset(usable, -r), r), usable);
  out.narrowAisleArea = Math.max(0, P.regionArea(usable) - P.regionArea(drivable));
  out.drivable = drivable;
  // 3. entry: a recorded route, otherwise an assumed straight driveway (one aisle wide) to the plot frontage
  const pieces = drivable.filter((s) => P.shapeArea(s) > 1);
  const reach = new Array(pieces.length).fill(false);
  const route = Array.isArray(layout.entry) && layout.entry.length >= 2 ? layout.entry : null;
  if (route) {
    const zone = P.strip(route, minAisle);
    const issue = P.regionArea(P.difference(zone, plot)) > 0.05 ? 'The recorded entry route leaves the plot.'
      : P.regionArea(P.intersect(zone, blocked)) > 0.05 ? 'A building or exclusion blocks the recorded entry route.'
      : Math.min(...plot.map((s) => P.ringDist(route[0], s.outer))) > 0.5 ? 'The recorded entry route does not start on the plot boundary.' : '';
    const kind = layout.entrySource === 'generated' ? 'generated' : 'recorded';
    out.entries.push({ kind, route, valid: !issue, issue });
    if (issue) out.issues.push(issue);
    else pieces.forEach((pc, i) => { if (P.regionArea(P.intersect([pc], zone)) > 0.05) reach[i] = true; });
    out.entryStatus = issue ? `${kind}_blocked` : kind;
  } else if ((ctx.frontage || []).length) {
    const maxGap = Number.isFinite(ctx.maxDriveway) ? ctx.maxDriveway : 12;
    pieces.forEach((pc, i) => {
      const c = closestPair([pc], ctx.frontage);
      if (!c.a || c.d > maxGap) return;
      // the driveway must be clear for a full aisle width; its inner end sits a little inside the aisle
      const dir = [c.a[0] - c.b[0], c.a[1] - c.b[1]], L = Math.hypot(...dir) || 1, u = [dir[0] / L, dir[1] / L];
      const way = c.d < 0.05 ? [] : P.strip([c.b, [c.a[0] + u[0] * 0.5, c.a[1] + u[1] * 0.5]], minAisle);
      const clear = !way.length || (P.regionArea(P.intersect(way, blocked)) < 0.05 && P.regionArea(P.difference(way, plot)) < 0.5);
      if (clear) { reach[i] = true; out.entries.push({ kind: 'assumed', from: c.b, to: c.a, length: c.d, valid: true }); }
    });
    out.entryStatus = out.entries.length ? 'assumed' : 'none';
    if (!out.entries.length) out.issues.push('No clear vehicle entry: no aisle reaches the plot frontage through a clear, full-width driveway.');
  } else {
    out.issues.push('No entry is recorded and the plot has no identified frontage, so access cannot be assessed.');
  }
  out.reachable = pieces.filter((_, i) => reach[i]);
  // 4. stalls: fully clear and opening onto a reachable aisle along (most of) one short side
  for (const shape of stalls) {
    const mr = P.mrr(P.regionPts(shape)), w = Math.min(mr.w, mr.d);
    let status = 'reachable';
    if (P.regionArea(P.difference(shape, plot)) > 0.05) status = 'outside_plot';
    else if (ctx.buildings?.length && P.regionArea(P.intersect(shape, ctx.buildings)) > 0.05) status = 'under_building';
    else if (ctx.exclusions?.length && P.regionArea(P.intersect(shape, ctx.exclusions)) > 0.05) status = 'in_exclusion';
    else {
      const touch = (R) => P.regionArea(P.intersect(P.offset(shape, 0.3), R));
      // a 0.3 m skin along an open side of width w has area 0.3·w; ask for 80 % of it
      const need = 0.3 * w * 0.8;
      if (touch(drivable) < need) status = touch(usable) >= need ? 'aisle_too_narrow' : 'no_aisle_access';
      else if (touch(out.reachable) < need) status = 'not_connected_to_entry';
    }
    out.stalls.push({ shape, status });
    if (status === 'reachable') out.counted.push(shape);
  }
  out.bays = out.counted.length;
  const lost = out.stalls.filter((s) => s.status !== 'reachable');
  if (lost.length) {
    const by = lost.reduce((t, s) => ((t[s.status] = (t[s.status] || 0) + 1), t), {});
    out.issues.push(`${lost.length} of ${stalls.length} recorded bays are not counted: ${Object.entries(by).map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ')}.`);
  }
  if (out.blockedAisleArea > 0.5) out.issues.push(`${Math.round(out.blockedAisleArea)} m² of recorded drive aisle is covered by buildings or exclusions.`);
  if (out.narrowAisleArea > 0.5) out.issues.push(`${Math.round(out.narrowAisleArea)} m² of drive aisle is narrower than ${minAisle} m and is not used for access.`);
  return out;
}
