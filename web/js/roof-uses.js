// T-067 Part A: Flat-roof use zones (garden, terrace, pool, play, solar, plant).
// Clipped inside roof edge and off stair/lift cores. Costs only when user types a rate.
import * as P from './poly.js';
import { hasRoofShape } from './roof-shapes.js';

export const ROOF_USE_KINDS = Object.freeze({
  garden: { kind: 'garden', label: 'Garden', color: 0x65a30d, css: '#65a30d' },
  terrace: { kind: 'terrace', label: 'Residents terrace', color: 0xd97706, css: '#d97706' },
  pool: { kind: 'pool', label: 'Pool deck', color: 0x0284c7, css: '#0284c7' },
  play: { kind: 'play', label: 'Play area', color: 0xea580c, css: '#ea580c' },
  solar: { kind: 'solar', label: 'Solar panels', color: 0x1d4ed8, css: '#1d4ed8' },
  plant: { kind: 'plant', label: 'Plant (machines)', color: 0x64748b, css: '#64748b' },
});

export const ROOF_USE_LIMITS = Object.freeze({ maxZones: 80 });
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const uid = () => 'ru_' + Math.random().toString(36).slice(2, 9);

/** What a roof area must keep clear of: the stairs and lifts that reach the roof, and any building part standing on it. */
export function roofObstacles(x, all = []) {
  const top = x?.top, cores = x?.floorData?.at(-1)?.layout?.cores || x?.layout?.cores || [];
  const above = Number.isFinite(top) ? all.filter((o) => o !== x && Math.abs((o.m?.base ?? NaN) - top) < 0.06).flatMap((o) => o.m.shapes) : [];
  return [...cores, ...above].filter((s) => s?.outer?.length >= 3);
}
/** Only a flat roof can be divided. */
export const isFlatRoof = (x) => !hasRoofShape(x?.m || x);

/**
 * The saved areas on the design as it is now. An area holds its share of the roof, so when the building is moved, reshaped or
 * gets another core the areas follow it. Areas of a building that is gone or no longer has a flat roof are left out.
 */
export function liveRoofZones(zones, all = []) {
  const out = [];
  for (const x of all) {
    const own = (zones || []).filter((z) => z.massId === x.m.id);
    if (!own.length || !isFlatRoof(x)) continue;
    const blocked = roofObstacles(x, all);
    if (own.every((z) => Number(z.share) > 0)) out.push(...splitRoofIntoZones(x.m, own, blocked));
    else for (const z of own) out.push({ ...z, shapes: P.intersect(z.shapes || [], usableRoofRegion(x.m, blocked)) });
  }
  return out;
}

/** Flat roof region minus stair & lift cores. */
export function usableRoofRegion(mass, cores = []) {
  const base = mass?.shapes || [];
  if (!base.length) return [];
  if (!cores?.length) return base;
  return P.difference(base, cores);
}

/** Clip an arbitrary user polygon to stay inside the roof edge and off stair/lift cores. */
export function clipRoofZone(ring, mass, cores = []) {
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const usable = usableRoofRegion(mass, cores);
  if (!usable.length) return [];
  return P.intersect([{ outer: P.ccw(ring), holes: [] }], usable);
}

/**
 * Split a building's usable flat roof into non-overlapping strips according to `specs = [{ kind, share, name?, rate? }]`.
 * Areas sum to the exact usable roof area (within < 0.5%).
 */
export function splitRoofIntoZones(mass, specs, cores = []) {
  const usable = usableRoofRegion(mass, cores);
  if (!usable.length || !specs?.length) return [];
  const bb = P.bbox(P.regionPts(usable));
  const validSpecs = specs.filter((s) => Object.hasOwn(ROOF_USE_KINDS, s.kind) && fin(Number(s.share)) && Number(s.share) > 0);
  const sumShare = validSpecs.reduce((t, s) => t + Number(s.share), 0);
  if (!(sumShare > 0)) return [];

  const splitAlongX = bb.w >= bb.h;
  const totalSpan = splitAlongX ? bb.w : bb.h;
  let cursor = splitAlongX ? bb.x0 : bb.y0;
  const zones = [];

  for (let i = 0; i < validSpecs.length; i++) {
    const sp = validSpecs[i];
    const span = i === validSpecs.length - 1
      ? ((splitAlongX ? bb.x1 : bb.y1) - cursor)
      : (totalSpan * Number(sp.share)) / sumShare;
    const next = cursor + span;
    const band = splitAlongX
      ? [[cursor, bb.y0 - 1], [next, bb.y0 - 1], [next, bb.y1 + 1], [cursor, bb.y1 + 1]]
      : [[bb.x0 - 1, cursor], [bb.x1 + 1, cursor], [bb.x1 + 1, next], [bb.x0 - 1, next]];
    const clipped = P.intersect([{ outer: P.ccw(band), holes: [] }], usable);
    const area = P.regionArea(clipped);
    if (area > 0.05) {
      const rateNum = sp.rate !== '' && sp.rate != null && fin(Number(sp.rate)) && Number(sp.rate) >= 0 ? Number(sp.rate) : null;
      zones.push({
        id: sp.id || uid(),
        massId: mass.id,
        kind: sp.kind,
        name: String(sp.name || ROOF_USE_KINDS[sp.kind].label).slice(0, 80),
        share: Number(sp.share),
        shapes: clipped,
        area: Math.round(area * 100) / 100,
        ...(rateNum != null ? { rate: rateNum } : {}),
      });
    }
    cursor = next;
  }
  return zones;
}

/** Summarize roof use zones across buildings; solarArea is non-null ONLY when a solar zone is drawn. */
export function summarizeRoofUses(masses, roofZones = [], coresByMass = {}) {
  if (!roofZones?.length) {
    return { hasZones: false, zones: [], totalArea: 0, solarArea: null, totalCost: null };
  }
  const byId = new Map((masses || []).map((x) => {
    const m = x.m || x;
    return [m.id, m];
  }));
  let totalArea = 0;
  let solarArea = 0;
  let hasSolar = false;
  let totalCost = 0;
  let hasCost = false;

  const out = [];
  for (const z of roofZones) {
    const m = byId.get(z.massId);
    const usable = m ? usableRoofRegion(m, coresByMass[z.massId] || []) : null;
    const shapes = usable && z.shapes?.length ? P.intersect(z.shapes, usable) : (z.shapes || []);
    const area = P.regionArea(shapes);
    const cost = fin(z.rate) && z.rate >= 0 ? area * z.rate : null;
    totalArea += area;
    if (z.kind === 'solar') { solarArea += area; hasSolar = true; }
    if (cost != null) { totalCost += cost; hasCost = true; }
    out.push({
      ...z,
      area: Math.round(area * 100) / 100,
      cost: cost != null ? Math.round(cost) : null,
      css: ROOF_USE_KINDS[z.kind]?.css || '#64748b',
    });
  }
  return {
    hasZones: out.length > 0,
    zones: out,
    totalArea: Math.round(totalArea * 100) / 100,
    solarArea: hasSolar ? Math.round(solarArea * 100) / 100 : null,
    totalCost: hasCost ? Math.round(totalCost) : null,
  };
}
