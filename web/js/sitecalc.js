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


/**
 * Clip candidate holes against a plot outer ring, keeping only interior pieces with area >= 1 m² (CW).
 * Handles holes partially outside an edited plot, holes completely outside (dropped), and holes touching the plot edge.
 */
export function clipPlotHolesToPlot(plot, holes) {
  if (!Array.isArray(plot) || plot.length < 3 || !Array.isArray(holes) || !holes.length) return [];
  const outerReg = [{ outer: P.ccw(plot), holes: [] }];
  const out = [];
  for (const h of holes) {
    if (!Array.isArray(h) || h.length < 3) continue;
    if (h.some((p) => !Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) continue;
    if (P.ringArea(h) < 1) continue;
    const clipped = P.intersect([{ outer: P.ccw(h), holes: [] }], outerReg);
    for (const piece of clipped) {
      if (piece.outer && piece.outer.length >= 3 && P.ringArea(piece.outer) >= 1) {
        out.push(P.cw(piece.outer));
      }
    }
  }
  return out;
}

/** Valid plot holes clipped to the plot outline (inner rings, CW, area >= 1 m²). Absent or [] means none. */
export function validPlotHoles(site) {
  if (!Array.isArray(site?.plotHoles) || !site.plotHoles.length) return [];
  if (Array.isArray(site?.plot) && site.plot.length >= 3) {
    return clipPlotHolesToPlot(site.plot, site.plotHoles);
  }
  const out = [];
  for (const h of site.plotHoles) {
    if (!Array.isArray(h) || h.length < 3) continue;
    if (h.some((p) => !Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) continue;
    if (P.ringArea(h) < 1) continue;
    out.push(P.cw(h));
  }
  return out;
}

export function plotRegion(site) {
  if (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) return [];
  const outer = [{ outer: P.ccw(site.plot), holes: [] }];
  const holes = validPlotHoles(site);
  if (!holes.length) return outer;
  // Clip holes strictly inside the outer plot so overlapping/touching holes produce a valid Clipper region
  const holeRegs = holes.map((h) => ({ outer: P.ccw(h), holes: [] }));
  const diff = P.difference(outer, holeRegs);
  return diff.length ? diff : outer;
}
// Gross plot area (outer boundary): FAR and coverage keep using gross plot area.
export const plotArea = (site) => (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) ? 0 : P.ringArea(site.plot);
export const plotNetArea = (site) => {
  const holes = validPlotHoles(site);
  if (!holes.length) return plotArea(site);
  return P.regionArea(plotRegion(site));
};
export const plotHolesArea = (site) => Math.max(0, plotArea(site) - plotNetArea(site));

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

/** Effective setback (m) for CCW plot edge `edgeIdx`: per-edge override (`site.edgeSetbacks`) or global front/side/rear. */
export function effectiveEdgeSetback(site, brief, edgeIdx, role) {
  const n = Array.isArray(site?.plot) ? site.plot.length : 0;
  const flip = n >= 3 && P.area2(site.plot) < 0;
  const storedIdx = flip ? (n - 2 - edgeIdx + n) % n : edgeIdx;
  const ov = site?.edgeSetbacks?.[storedIdx] ?? site?.edgeSetbacks?.[String(storedIdx)];
  if (ov !== undefined && ov !== null && ov !== '' && Number.isFinite(Number(ov)) && Number(ov) >= 0) {
    return Number(ov);
  }
  const fallback = { front: brief?.setback_front, rear: brief?.setback_rear, side: brief?.setback_side }[role] ?? 0;
  return Number.isFinite(Number(fallback)) ? Math.max(0, Number(fallback)) : 0;
}

export function buildable(site, brief) {
  if (!site?.plot || !Array.isArray(site.plot) || site.plot.length < 3) {
    return new BuildableRegion([], [], []);
  }
  const { ring, roles } = edgeRoles(site);
  if (!ring.length) {
    return new BuildableRegion([], [], []);
  }
  const plot = plotRegion(site);
  const strips = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const s = effectiveEdgeSetback(site, brief, i, roles[i]);
    if (s > 0) strips.push(...P.strip([a, b], 2 * s));
  });
  // at an inward corner the two strips leave a gap: fill it up to where the two setback lines meet
  ring.forEach((v, i) => {
    const n = ring.length, a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], h = (i + n - 1) % n;
    const u = [v[0] - a[0], v[1] - a[1]], w = [b[0] - v[0], b[1] - v[1]], lu = Math.hypot(...u), lw = Math.hypot(...w);
    if (lu < 1e-6 || lw < 1e-6) return;
    const cross = (u[0] * w[1] - u[1] * w[0]) / (lu * lw), dot = (u[0] * w[0] + u[1] * w[1]) / (lu * lw);
    if (cross > -1e-3) return;
    const s1 = effectiveEdgeSetback(site, brief, h, roles[h]), s2 = effectiveEdgeSetback(site, brief, i, roles[i]), r = Math.max(s1, s2);
    if (!(r > 0)) return;
    const n1 = [-u[1] / lu, u[0] / lu], n2 = [-w[1] / lw, w[0] / lw];
    const k = [(s1 * n2[1] - s2 * n1[1]) / cross, (n1[0] * s2 - n2[0] * s1) / cross];      // n1·k = s1, n2·k = s2
    const quad = dot > -0.5 && s1 > 0 && s2 > 0 && Math.hypot(...k) <= 3 * r;
    const pts = quad ? [v, [v[0] + n1[0] * s1, v[1] + n1[1] * s1], [v[0] + k[0], v[1] + k[1]], [v[0] + n2[0] * s2, v[1] + n2[1] * s2]]
      : Array.from({ length: 24 }, (_, j) => [v[0] + r * Math.cos(j * Math.PI / 12), v[1] + r * Math.sin(j * Math.PI / 12)]);
    strips.push({ outer: P.ccw(pts), holes: [] });
  });
  // Holes (easements, substations, tree reserves): subtract each hole expanded outward by the side setback
  const holes = validPlotHoles(site);
  const sideSb = Number.isFinite(Number(brief?.setback_side)) ? Math.max(0, Number(brief.setback_side)) : 0;
  let B = strips.length ? P.difference(plot, strips) : plot;
  if (holes.length) {
    const holeRegs = holes.flatMap((h) => {
      const base = [{ outer: P.ccw(h), holes: [] }];
      return sideSb > 0 ? P.offset(base, sideSb, 'miter') : base;
    });
    if (holeRegs.length) B = P.difference(B, holeRegs);
  }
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
