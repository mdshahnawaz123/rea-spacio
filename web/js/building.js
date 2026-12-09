import { DETAIL_DEFAULTS } from './parametric.js';
import * as P from './poly.js';
import { USES, uid } from './model.js';

export function createBuilding(ring, settings) {
  if (!Array.isArray(ring) || ring.length < 3 || ring.some((p) => p.length !== 2 || !p.every(Number.isFinite)) || !P.isSimple(ring) || P.ringArea(ring) < 4)
    throw new Error('Draw a simple footprint of at least 4 m².');
  const { use, floors, ftf } = settings;
  if (!USES[use] || !Number.isInteger(floors) || floors < 1 || floors > 250 || !Number.isFinite(ftf) || ftf < 2.4 || ftf > 12)
    throw new Error('Use 1–250 whole storeys and a floor height from 2.4 to 12 m.');
  return { id: uid(), name: settings.name?.trim() || 'Building', use, floors, ftf, base: 0, autoBase: true,
    details: { ...DETAIL_DEFAULTS, ground_height: ftf, ...settings.details },
    shapes: [{ outer: P.ccw(ring), holes: [] }] };
}

export function rectangularSize(m) {
  if (m.shapes.length !== 1 || m.shapes[0].outer.length !== 4 || m.shapes[0].holes?.length) return null;
  const r = m.shapes[0].outer, v = r.map((p,i) => [r[(i+1)%4][0]-p[0], r[(i+1)%4][1]-p[1]]);
  const lengths = v.map((p) => Math.hypot(...p));
  if (lengths.some((x) => x < .1) || v.some((p,i) => Math.abs(p[0]*v[(i+1)%4][0]+p[1]*v[(i+1)%4][1]) > .001*lengths[i]*lengths[(i+1)%4])) return null;
  return { width: lengths[0], depth: lengths[1], angle: Math.atan2(v[0][1],v[0][0]), center: P.centroid(r) };
}

export function resizeRectangle(m, width, depth) {
  const size = rectangularSize(m);
  if (!size || ![width, depth].every((x) => Number.isFinite(x) && x >= 2 && x <= 1000)) throw new Error('Rectangle dimensions must be 2–1000 m.');
  return [P.orientedRect(size.center, width, depth, size.angle)];
}
