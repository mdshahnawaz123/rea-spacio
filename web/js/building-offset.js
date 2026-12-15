// Uniform building footprint offset, stepped upper-floor generation, and live plot-edge / neighbour clearances.
import * as P from './poly.js';
import { uid, massTop } from './model.js';
import { edgeRoles, effectiveEdgeSetback } from './sitecalc.js';

const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Uniformly offset a building's footprint outward (+distanceM) or inward (-distanceM) using miter joins.
 * Returns { ok, shapes, areaBefore, areaAfter, error }.
 */
export function offsetBuildingFootprint(mass, distanceM) {
  if (!mass || !Array.isArray(mass.shapes) || !mass.shapes.length) {
    return { ok: false, error: 'Select a building with a valid footprint first.' };
  }
  const d = Number(distanceM);
  if (!isFinite(d) || Math.abs(d) < 0.01) {
    return { ok: false, error: 'Enter a non-zero offset distance in metres (e.g. -1.5 or +2).' };
  }
  if (Math.abs(d) > 100) {
    return { ok: false, error: 'Offset distance must be within ±100 m.' };
  }
  const areaBefore = P.regionArea(mass.shapes);
  const next = P.clean(P.offset(mass.shapes, d, 'miter'), 0.05);
  const areaAfter = P.regionArea(next);
  if (!next.length || areaAfter < 4) {
    return { ok: false, error: 'Inward offset collapses the footprint below 4 m². Use a smaller inward offset.' };
  }
  return { ok: true, shapes: next, areaBefore: r2(areaBefore), areaAfter: r2(areaAfter) };
}

/**
 * Create a stepped-back upper volume standing on `baseMass` (e.g. G+1 villa upper floor recessed by `insetM`,
 * or podium-to-tower step-back). Shares `buildingId` so separation checks treat both volumes as one building.
 */
export function createSteppedUpperMass(baseMass, { insetM = 1.5, floors = 1, ftf, use, name } = {}) {
  const inset = Math.max(0, Number(insetM) || 0);
  const res = inset > 0.01
    ? offsetBuildingFootprint(baseMass, -inset)
    : { ok: true, shapes: structuredClone(baseMass.shapes) };
  if (!res.ok) return { ok: false, error: res.error };
  const bId = baseMass.buildingId || baseMass.id || uid();
  if (!baseMass.buildingId) baseMass.buildingId = bId;
  const fl = Math.max(1, Math.round(Number(floors) || 1));
  const upper = {
    id: uid(),
    buildingId: bId,
    connectedTo: baseMass.id,
    name: name || `${baseMass.name || 'Building'} (Upper)`,
    use: use || baseMass.use || 'residential',
    floors: fl,
    ftf: isFinite(Number(ftf)) && Number(ftf) >= 2.4 ? Number(ftf) : (baseMass.ftf || 3.2),
    base: r2(massTop(baseMass)),
    autoBase: true,
    shapes: res.shapes,
  };
  return { ok: true, mass: upper };
}

/** Shortest 2D distance from a region (building footprint) to a single line segment [a, b]. */
function regionToSegmentDist(shapes, a, b) {
  let best = Infinity;
  for (const s of shapes) {
    const r = s.outer || [];
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      if (P.segIntersect(p, q, a, b)) return 0;
      const d = Math.min(
        P.segDist(p, a, b),
        P.segDist(q, a, b),
        P.segDist(a, p, q),
        P.segDist(b, p, q),
      );
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * Compute live clearance distances (m) from a building to each plot edge (front/side/rear + required setback)
 * and to the nearest separate neighboring building.
 */
export function buildingClearances(mass, site, brief, allMasses = [], minSeparation = 6) {
  if (!mass?.shapes?.length || !Array.isArray(site?.plot) || site.plot.length < 3) return null;
  const { ring, roles } = edgeRoles(site);
  const n = ring.length;
  const edges = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dist = r2(regionToSegmentDist(mass.shapes, a, b));
    const req = effectiveEdgeSetback(site, brief, i, roles[i]);
    edges.push({ edge: i + 1, role: roles[i], distance: dist, required: req, ok: dist >= req - 0.05 });
  }
  const minByRole = (role) => {
    const list = edges.filter((e) => e.role === role);
    if (!list.length) return null;
    return list.reduce((best, cur) => (cur.distance < best.distance ? cur : best), list[0]);
  };

  let nearestBuilding = null;
  const mTop = massTop(mass);
  for (const o of allMasses) {
    if (!o || o.id === mass.id || !o.shapes?.length) continue;
    // Skip vertically non-overlapping volumes or same-building connected components
    if (Math.min(mTop, massTop(o)) - Math.max(mass.base || 0, o.base || 0) <= 0.05) continue;
    if (mass.buildingId && o.buildingId && mass.buildingId === o.buildingId) continue;
    if (mass.connectedTo === o.id || o.connectedTo === mass.id) continue;
    const d = r2(P.regionDistance(mass.shapes, o.shapes));
    if (!nearestBuilding || d < nearestBuilding.distance) {
      nearestBuilding = { id: o.id, name: o.name || 'Building', distance: d, required: minSeparation, ok: d >= minSeparation - 0.05 };
    }
  }

  return {
    front: minByRole('front'),
    side: minByRole('side'),
    rear: minByRole('rear'),
    edges,
    nearestBuilding,
  };
}
