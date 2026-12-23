// Where the main door of each building is, for the landscape concept (paths) and the 3D picture (lobby): one rule for both.
import * as P from './poly.js';
import { entrances } from './landscape-pedestrian.js';

/**
 * The main door of every building that stands on the ground, as [{massId, at, out, assumed}]. It is the app's own rule
 * (landscape-pedestrian.js): the modelled door, or the side nearest the street. An assumed door slides clear of a car ramp.
 */
export function mainDoors(D, streetPoint) {
  if (!streetPoint) return [];
  const low = (D?.masses || []).filter((x) => (x.m.base || 0) < 0.6), ramp = [...(D?.parking?.layout?.ramp || []), ...(D?.parking?.surface?.ramp || [])];
  return entrances({ masses: low }, streetPoint).filter((e) => e.main).map((e) => {
    if (!e.assumed || !ramp.length) return e;
    const wide = P.offset(ramp, 3.4), t = [-e.out[1], e.out[0]], shapes = low.find((x) => x.m.id === e.massId).m.shapes;
    const ok = (k) => { const p = [e.at[0] + t[0] * k, e.at[1] + t[1] * k]; return !P.inRegion([p[0] + e.out[0], p[1] + e.out[1]], wide) && [-3, 3].every((w) => shapes.some((s) => P.ringDist([p[0] + t[0] * w, p[1] + t[1] * w], s.outer) < 0.05)) && p; };
    for (let k = 0; k < 40; k += 0.5) { const p = ok(k) || ok(-k); if (p) return { ...e, at: p }; }
    return e;
  });
}
