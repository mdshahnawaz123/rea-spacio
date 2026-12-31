/**
 * Sun, daylight and neighbours for each design, so designs can be compared on them side by side.
 * Same engines as the studies in Analyse, on fewer points: one per home, a coarse grid on the facades, and the walls of
 * the neighbours that the design can reach with its shadow. Clear-sky sun hours; the neighbours are plain blocks.
 */
import * as A from './sim/analysis.js';
import * as P from './poly.js';
import { massTop } from './model.js';
import { simulate, withEnergyOf } from './sim/energy.js';

export const NEIGHBOUR_LOSS = 20;       // a neighbour counts as shaded when it loses more than this % of its sun
const MAX_NEIGHBOURS = 60;

/** Neighbours near enough to be shaded in winter, nearest first, as blocks the sampler understands. */
export function nearNeighbours(masses, context) {
  const all = masses.flatMap((m) => m.shapes), high = Math.max(0, ...masses.map(massTop)), reach = Math.min(300, Math.max(40, high * 2.5));
  return (context || []).map((b, i) => ({ b, i })).filter(({ b }) => b.outer?.length >= 3).map(({ b, i }) => { const h = b.ht || b.h || 10, shapes = [{ outer: P.ccw(b.outer), holes: b.holes || [] }]; return { id: `n${i}`, name: b.name || '', use: 'office', shapes, base: b.base || 0, floors: 1, ftf: h, far: P.regionDistance(shapes, all) }; })
    .filter((n) => n.far <= reach && P.regionArea(P.intersect(n.shapes, all)) < 1).sort((a, b) => a.far - b.far).slice(0, MAX_NEIGHBOURS);
}

/** `context`: neighbour blocks with base and height; `lat` in degrees. Percentages are 0 to 100, null when there is nothing to measure. */
export async function climateOf({ project, D, masses, context = [], terrainMesh = null, lat, onProgress }) {
  const bvh = A.buildBVH(masses, context, terrainMesh), homes = A.unitReceptors(D), share = (vals, ok) => (vals.length ? (100 * [...vals].filter(ok).length) / vals.length : null), mean = (v) => (v.length ? [...v].reduce((t, x) => t + x, 0) / v.length : null);
  const step = (from, to) => (p) => onProgress?.(from + (to - from) * p);
  const day = await A.daylight({ bvh, samples: [], receptors: homes, project }, step(0, 0.35));
  const winter = await A.sunHours({ bvh, samples: homes, lat, month: 12, day: 21, step: 0.5 }, step(0.35, 0.5));
  const walls = A.buildSamples(masses, D, { cell: 5, groundCell: 1e9 }).filter((s) => s.kind === 'facade');
  const summer = await A.sunHours({ bvh, samples: walls, lat, month: 6, day: 21, step: 0.5 }, step(0.5, 0.7));
  const near = nearNeighbours(masses, context); let neighbours = null;
  if (near.length) {
    const pts = A.buildSamples(near, { openRegion: [], plot: near[0].shapes }, { cell: 5, groundCell: 1e9 }).filter((s) => s.kind === 'facade');
    const before = await A.sunHours({ bvh: A.buildBVH([], context, terrainMesh), samples: pts, lat, month: 12, day: 21, step: 0.5 }, step(0.7, 0.85));
    const after = await A.sunHours({ bvh, samples: pts, lat, month: 12, day: 21, step: 0.5 }, step(0.85, 1));
    const by = new Map(near.map((n) => [n.id, { id: n.id, name: n.name, before: 0, after: 0 }]));
    pts.forEach((s, i) => { const n = by.get(s.mass); n.before += before.vals[i] * s.area; n.after += after.vals[i] * s.area; });
    const rows = [...by.values()].filter((n) => n.before > 0).map((n) => ({ ...n, lost: (100 * (n.before - n.after)) / n.before }));
    const B = rows.reduce((t, n) => t + n.before, 0), F = rows.reduce((t, n) => t + n.after, 0);
    neighbours = { checked: near.length, shaded: rows.filter((n) => n.lost > NEIGHBOUR_LOSS).length, lost: B ? (100 * (B - F)) / B : 0, rows };
  }
  onProgress?.(1);
  return { homes: homes.length, daylight: homes.length ? day.adfPassShare : null, winterSun: share(winter.vals, (v) => v >= 2), summerSun: mean(summer.vals), neighbours };
}

/** Each building with the part of its roof that is open to the sky, as simulate() takes them. */
export const energyMasses = (D) => D.masses.map((x) => {
  const above = D.masses.filter((o) => o !== x && Math.abs(o.m.base - x.top) < 0.06);
  return { m: x.m, roofExposed: Math.max(0, x.area - (above.length ? P.regionArea(P.intersect(x.m.shapes, P.unionAll(above.map((o) => o.m.shapes)))) : 0)) };
});
/** Cooling need (kWh/m² of floor a year) and peak (W/m²) of one design with its own fabric values: the same hourly model as Comfort & energy. */
export function coolingOf(project, alt, D, clim, lat) {
  const r = simulate(energyMasses(D), clim, withEnergyOf(project, alt), lat);
  return { cooling: r.cooling, peakCooling: r.peakCooling };
}

/** Rows of the comparison: [key, value, decimals, which is best: 'max' | 'min', unit]. */
export const CLIMATE_ROWS = [
  ['daylight', (c) => c.daylight, 0, 'max', '%'],
  ['winter', (c) => c.winterSun, 0, 'max', '%'],
  ['summer', (c) => c.summerSun, 1, 'min', ''],
  ['shaded', (c) => c.neighbours?.shaded ?? null, 0, 'min', ''],
  ['lost', (c) => c.neighbours?.lost ?? null, 0, 'min', '%'],
  ['cooling', (c) => c.cooling ?? null, 0, 'min', ''],
  ['peak', (c) => c.peakCooling ?? null, 0, 'min', ''],
];
