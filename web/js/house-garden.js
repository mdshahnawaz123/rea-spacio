// What stands in the garden of a house: the same pool, terrace and shaded bays as on its room plan, for the 3D view and the site plan.
import * as P from './poly.js';
import { housePlan } from './villa-plan.js';

/** [{ kind: 'pool' | 'terrace' | 'parking', label, shape }] of a house on the ground; [] for anything else. */
export function gardenOf(m) {
  if (!m?.wholeHome || !m.homePlan || m.homePlan.level || (m.base || 0) > 0.6) return [];
  const plan = housePlan(m); return plan?.ok ? (plan.outside || []).filter((o) => o.kind !== 'porch' && P.shapeArea(o.shape) > 1) : [];
}

/** Adds them to a Solids mesh. Water lies in its own group, so that it can shine. */
export function buildGarden(list, solids, water, z = 0) {
  for (const { kind, shape } of list) {
    const r = P.ccw(shape.outer);
    if (kind === 'terrace') solids.slab([shape], z, z + 0.14, 0xd9cfbd);
    else if (kind === 'pool') { solids.slab(P.difference([shape], P.offset([shape], -0.35)), z, z + 0.2, 0xf1ece2); water.slab(P.offset([shape], -0.35), z, z + 0.13, 0x4fb3d4); }
    else {
      solids.slab([shape], z, z + 0.09, 0xb9b3a8);
      const inner = P.offset([shape], -0.2)[0]?.outer || r, long = Math.atan2(r[1][1] - r[0][1], r[1][0] - r[0][0]);
      for (const p of inner) solids.box(p[0], p[1], z, z + 2.5, 0.12, 0.12, long, 0x6f6a62);
      solids.slab(P.offset([shape], -0.1), z + 2.5, z + 2.6, 0xe9e1d2);
      const a = r[0], b = r[1], d = r[3], n = Math.max(1, Math.round(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5, 1)));      // the line between two bays
      for (let i = 1; i < n; i++) { const t = i / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = [p[0] + d[0] - a[0], p[1] + d[1] - a[1]]; solids.box((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z + 0.09, z + 0.1, 0.1, Math.hypot(q[0] - p[0], q[1] - p[1]), long, 0xffffff); }
    }
  }
}
