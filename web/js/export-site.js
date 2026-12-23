// The car parking of a design as model geometry, shared by the IFC, DXF, OBJ and dotBIM exports: basement levels
// with their outline, perimeter walls and marked bays, and counted surface bays. Nothing is added that the parking
// layout does not hold.
import * as P from './poly.js';

export const BASEMENT = Object.freeze({ slab: 0.3, wall: 0.3, bayClear: 2.2, mark: 0.02 });

// Wall strips inside a ring, one per edge, mitred at the corners.
function wallStrips(ring, t) {
  const n = ring.length, lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return { d, p: [a[0] - d[1] * t, a[1] + d[0] * t], length: l };       // ring is wound with the solid on its left
  });
  const corner = (i) => {
    const u = lines[(i + n - 1) % n], v = lines[i], den = u.d[0] * v.d[1] - u.d[1] * v.d[0];
    if (Math.abs(den) < 0.2) return v.p;
    const k = ((v.p[0] - u.p[0]) * v.d[1] - (v.p[1] - u.p[1]) * v.d[0]) / den;
    return [u.p[0] + u.d[0] * k, u.p[1] + u.d[1] * k];
  };
  const inner = ring.map((_, i) => corner(i));
  return ring.map((a, i) => ({ outline: P.ccw([a, ring[(i + 1) % n], inner[(i + 1) % n], inner[i]]), length: lines[i].length }))
    .filter((w) => w.length > 0.05 && P.isSimple(w.outline));
}

export function parkingModel(project, D) {
  const pk = D.parking, layout = pk.layout || {}, height = project.parking?.basement_h || 3.4;
  const bays = (layout.bays || []).filter((b) => b?.outer?.length >= 3);
  const count = Number.isFinite(pk.basements) ? pk.basements : 0;
  const region = count && bays.length ? layout.region || [] : [];
  const walls = region.flatMap((s) => [P.ccw(s.outer), ...(s.holes || []).map((h) => P.cw(h))].flatMap((r) => wallStrips(r, BASEMENT.wall)));
  const levels = region.length ? Array.from({ length: count }, (_, i) => ({ number: i + 1, name: `Basement ${i + 1}`, elevation: -(i + 1) * height })) : [];
  const surface = pk.surfaceStatus === 'layout' ? (pk.surface?.bays || []).filter((b) => b?.outer?.length >= 3) : [];
  return { height, region, walls, bays: levels.length ? bays : [], levels, surface };
}
