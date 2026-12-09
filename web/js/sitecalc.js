// Plot, edge roles and the buildable area after setbacks.
import * as P from './poly.js';

export class BuildableRegion extends Array {
  static get [Symbol.species]() { return Array; }
  constructor(region, roles, ring) {
    if (typeof region === 'number') {
      super(region);
      return;
    }
    super(...(region || []));
    this.region = region || [];
    this.roles = roles || [];
    this.ring = ring || [];
  }
}


export function plotRegion(site) {
  if (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) return [];
  return [{ outer: P.ccw(site.plot), holes: [] }];
}
export const plotArea = (site) => (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) ? 0 : P.ringArea(site.plot);

/** Edge roles: 'front' (road), 'rear' (facing away from the front), 'side'. */
export function edgeRoles(site) {
  if (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) return { ring: [], roles: [] };
  const r = P.ccw(site.plot), n = r.length;
  if (n < 3) return { ring: r, roles: [] };
  const flip = P.area2(site.plot) < 0;        // edge indices refer to the stored ring
  const idx = (i) => (flip ? (n - 2 - i + n) % n : i);
  const normal = (i) => {
    const a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
  };
  const fe = Array.isArray(site.frontEdges) && site.frontEdges.length ? site.frontEdges : [0];
  const fronts = new Set(fe.map((i) => idx(((i % n) + n) % n)));
  let fx = 0, fy = 0;
  for (const i of fronts) { const [nx, ny] = normal(i), a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); fx += nx * L; fy += ny * L; }
  const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
  const roles = [];
  for (let i = 0; i < n; i++) {
    const [nx, ny] = normal(i);
    roles.push(fronts.has(i) ? 'front' : nx * fx + ny * fy < -0.7 ? 'rear' : 'side');
  }
  return { ring: r, roles };
}

export function buildable(site, brief) {
  if (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) {
    return new BuildableRegion([], [], []);
  }
  const { ring, roles } = edgeRoles(site);
  if (!ring.length) {
    return new BuildableRegion([], [], []);
  }
  const plot = [{ outer: ring, holes: [] }];
  const strips = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const s = { front: brief?.setback_front, rear: brief?.setback_rear, side: brief?.setback_side }[roles[i]] ?? 0;
    if (s > 0) strips.push(...P.strip([a, b], 2 * s));
  });
  let B = strips.length ? P.difference(plot, strips) : plot;
  if (site.exclusions && site.exclusions.length) {
    const exclRegions = site.exclusions
      .map(e => ({ outer: P.ccw(e.plot || e), holes: e.holes || [] }))
      .filter(s => s.outer && s.outer.length >= 3);
    if (exclRegions.length) B = P.difference(B, exclRegions);
  }
  B = B.filter((s) => P.shapeArea(s) > 1);
  if (B.length > 1) B = [B.reduce((a, b) => (P.shapeArea(b) > P.shapeArea(a) ? b : a))];
  return new BuildableRegion(B, roles, ring);
}
