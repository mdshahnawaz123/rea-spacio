// The plan outline of an imported model, as it really is (an L stays an L). Runs in the page, where the polygon library is.
import * as P from './poly.js';

export const OUTLINE_LIMITS = Object.freeze({ triangles: 40000, points: 64 });

/**
 * One outline for the whole model from its triangles seen from above, or null when that is not possible (too many triangles,
 * several separate parts, too many corners). The caller then keeps the wider outer hull and says so.
 */
export function planOutline(positions) {
  const n = Math.floor((positions?.length || 0) / 9);
  if (!n || n > OUTLINE_LIMITS.triangles) return null;
  const tris = [];
  for (let i = 0; i < n * 9; i += 9) {
    const r = [[positions[i], positions[i + 1]], [positions[i + 3], positions[i + 4]], [positions[i + 6], positions[i + 7]]];
    if (Math.abs(P.area2(r)) > 1e-3) tris.push({ outer: P.ccw(r), holes: [] });
  }
  if (!tris.length) return null;
  // join in groups: one union of everything at once is slow for large models
  let parts = [];
  for (let i = 0; i < tris.length; i += 400) parts.push(P.unionAll([tris.slice(i, i + 400)]));
  while (parts.length > 1) { const next = []; for (let i = 0; i < parts.length; i += 8) next.push(P.unionAll(parts.slice(i, i + 8))); parts = next; }
  const all = P.offset(P.offset(parts[0], 0.02), -0.02), total = P.regionArea(all), main = all.slice().sort((a, b) => P.ringArea(b.outer) - P.ringArea(a.outer))[0];
  if (!main || !(total > 0) || P.shapeArea(main) < 0.98 * total) return null;
  const real = P.ringArea(main.outer);
  for (const tol of [0.01, 0.05, 0.2]) {
    const c = P.clean([{ outer: main.outer, holes: [] }], tol)[0]?.outer;
    if (c?.length >= 3 && c.length <= OUTLINE_LIMITS.points && Math.abs(P.ringArea(c) - real) < 0.02 * real) return c.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
  }
  return null;
}
