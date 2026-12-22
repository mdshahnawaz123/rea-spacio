// Terrain: an elevation grid around the site (metres above sea level), the building platform level,
// and earthworks (cut and fill) for the plot.
import * as P from './poly.js';
import { toLatLon } from './geo.js';

/** Grid points (local metres and lat/lon) covering a square of the given half-size. */
export function gridPoints(origin, half, n) {
  const pts = [];
  const step = (2 * half) / (n - 1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * step, y = -half + j * step;
    const [lat, lon] = toLatLon(origin, x, y);
    pts.push({ x, y, lat, lon });
  }
  return { pts, x0: -half, y0: -half, dx: step, n };
}

export function makeTerrain(grid, elev, source) {
  return { x0: grid.x0, y0: grid.y0, dx: grid.dx, nx: grid.n, ny: grid.n, z: elev.map((v) => (v == null || !isFinite(v) ? 0 : Math.round(v * 100) / 100)), source, fetched: Date.now() };
}

/** Bilinear height (m above sea level) at local x, y; edges are clamped. */
export function heightAt(T, x, y) {
  if (!T) return 0;
  const fx = Math.max(0, Math.min(T.nx - 1.0001, (x - T.x0) / T.dx)), fy = Math.max(0, Math.min(T.ny - 1.0001, (y - T.y0) / T.dx));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const z = (a, b) => T.z[b * T.nx + a];
  return (1 - u) * (1 - v) * z(i, j) + u * (1 - v) * z(i + 1, j) + (1 - u) * v * z(i, j + 1) + u * v * z(i + 1, j + 1);
}

/** Terrain samples on a regular grid inside a region. */
function samplesIn(T, R, step) {
  const b = P.bbox(P.regionPts(R)), out = [];
  for (let x = b.x0 + step / 2; x < b.x1; x += step) for (let y = b.y0 + step / 2; y < b.y1; y += step) if (P.inRegion([x, y], R)) out.push(heightAt(T, x, y));
  return out;
}

/** Earthworks to bring the plot to the platform level: cut (above it) and fill (below it), m³. */
export function cutFill(T, plotRegion, platform, step = 1) {
  if (!T) return null;
  const hs = samplesIn(T, plotRegion, step), a = step * step;
  let cut = 0, fill = 0, mn = Infinity, mx = -Infinity;
  for (const h of hs) { const d = h - platform; if (d > 0) cut += d * a; else fill -= d * a; mn = Math.min(mn, h); mx = Math.max(mx, h); }
  return { cut, fill, net: cut - fill, min: mn, max: mx, mean: hs.reduce((t, h) => t + h, 0) / (hs.length || 1), slope: mx - mn };
}

/** Platform level where cut and fill balance on the plot (rounded to 5 cm). */
export function balancedLevel(T, plotRegion) {
  const hs = samplesIn(T, plotRegion, 1);
  if (!hs.length) return 0;
  let lo = Math.min(...hs), hi = Math.max(...hs);
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    let net = 0; for (const h of hs) net += h - m;
    if (net > 0) lo = m; else hi = m;
  }
  return Math.round(((lo + hi) / 2) * 20) / 20;
}

/** Contour polylines (marching squares) every `interval` metres, in local x, y. */
export function contours(T, interval = 1) {
  const out = [];
  let zmin = Infinity, zmax = -Infinity;
  for (const z of T.z) { zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  for (let level = Math.ceil(zmin / interval) * interval; level <= zmax; level += interval) {
    const segs = [];
    for (let j = 0; j < T.ny - 1; j++) for (let i = 0; i < T.nx - 1; i++) {
      const p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => ({ x: T.x0 + a * T.dx, y: T.y0 + b * T.dx, z: T.z[b * T.nx + a] }));
      const cross = [];
      for (let k = 0; k < 4; k++) {
        const A = p[k], B = p[(k + 1) % 4];
        if ((A.z < level) !== (B.z < level)) { const t = (level - A.z) / (B.z - A.z); cross.push([A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t]); }
      }
      if (cross.length === 2) segs.push(cross);
      else if (cross.length === 4) { segs.push([cross[0], cross[1]]); segs.push([cross[2], cross[3]]); }
    }
    if (segs.length) out.push({ level: Math.round(level * 100) / 100, segs, major: Math.abs(level / (interval * 5) - Math.round(level / (interval * 5))) < 1e-6 });
  }
  return out;
}

/** Level of a footprint's lowest corner relative to the platform (world height of its base). */
export function baseOf(T, platform, ring) {
  if (!T) return 0;
  let mn = Infinity;
  for (const p of ring) mn = Math.min(mn, heightAt(T, p[0], p[1]));
  return mn - platform;
}
/** World height (relative to the platform) at a plan point. */
export const relHeight = (T, platform, x, y) => (T ? heightAt(T, x, y) - platform : 0);

/** Create a synthetic sloped terrain grid around a plot (works offline for sloped/terraced studies). */
export function makeSlopedTerrain(plot, { baseElev = 10, slopePct = 8, directionDeg = 0, margin = 100, n = 33 } = {}) {
  const b = Array.isArray(plot) && plot.length >= 3 ? P.bbox(plot) : { x0: 0, x1: 100, y0: 0, y1: 80, w: 100, h: 80 };
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const half = Math.max(b.w, b.h) / 2 + Math.max(30, margin);
  const dx = (2 * half) / (n - 1);
  const x0 = cx - half, y0 = cy - half;
  const rad = (directionDeg * Math.PI) / 180;
  const ux = Math.cos(rad), uy = Math.sin(rad);
  const grade = slopePct / 100;
  const z = [];
  for (let j = 0; j < n; j++) {
    const y = y0 + j * dx;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * dx;
      const along = (x - cx) * ux + (y - cy) * uy;
      z.push(Math.round((baseElev + along * grade) * 100) / 100);
    }
  }
  return { x0, y0, dx, nx: n, ny: n, z, source: `Synthetic slope (${slopePct}% @ ${directionDeg}°)`, fetched: Date.now() };
}

/** Shortest 2D Euclidean distance from point [px, py] to the segments of a closed polygon ring. */
export function pointToRingDist(pt, ring) {
  const [px, py] = pt;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / l2)) : 0;
    const d = Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t));
    if (d < best) best = d;
  }
  return best;
}

/**
 * Apply an ordered list of grading pads to a base terrain grid without mutating it.
 * Each pad: { id, name, ring: [[x,y],...], elevation: number (m ASL), batter: number (H:V slope ratio; 0 = retaining wall) }.
 * Inside a pad ring, terrain is flattened to `pad.elevation`. Outside, if `batter > 0`, terrain transitions
 * along the exact 1:batter civil grade back to the natural ground elevation.
 */
export function applyGradingPads(T, pads) {
  if (!T || !Array.isArray(pads) || !pads.length) return T;
  const valid = pads
    .filter((gp) => gp && Array.isArray(gp.ring) && gp.ring.length >= 3 && isFinite(gp.elevation))
    .map((gp) => ({
      ...gp,
      ring: P.ccw(gp.ring),
      batter: Math.max(0, Number(gp.batter) || 0),
      bbox: P.bbox(gp.ring),
    }));
  if (!valid.length) return T;

  const zOut = new Array(T.z.length);
  for (let j = 0; j < T.ny; j++) {
    const y = T.y0 + j * T.dx;
    for (let i = 0; i < T.nx; i++) {
      const x = T.x0 + i * T.dx;
      const idx = j * T.nx + i;
      let zCur = T.z[idx];
      for (const pad of valid) {
        const dz = zCur - pad.elevation;
        const maxApron = pad.batter > 0 ? Math.abs(dz) * pad.batter : 0;
        const b = pad.bbox;
        if (x < b.x0 - maxApron - 0.5 || x > b.x1 + maxApron + 0.5 || y < b.y0 - maxApron - 0.5 || y > b.y1 + maxApron + 0.5) {
          continue;
        }
        if (P.inRing([x, y], pad.ring)) continue;   // levels are set last, so no slope of another pad cuts into one
        if (maxApron > 1e-4) {
          const d = pointToRingDist([x, y], pad.ring);
          if (d < maxApron) {
            const t = d / maxApron;
            zCur = pad.elevation + dz * t;
          }
        }
      }
      for (const pad of valid) if (P.inRing([x, y], pad.ring)) zCur = pad.elevation;
      zOut[idx] = Math.round(zCur * 100) / 100;
    }
  }
  return { ...T, z: zOut, graded: true, padCount: valid.length };
}

/**
 * Compute earthworks when grading pads are defined (compares natural `baseT` against `gradedT` over plot + pads),
 * plus per-pad cut/fill volumes and maximum retaining wall height.
 */
export function padCutFill(baseT, pads, plotRegion, step = 1) {
  if (!baseT) return null;
  const valid = (pads || []).filter((gp) => gp && Array.isArray(gp.ring) && gp.ring.length >= 3 && isFinite(gp.elevation));
  const gradedT = applyGradingPads(baseT, valid);
  const a = step * step;
  const b = P.bbox(P.regionPts(plotRegion));
  let cut = 0, fill = 0, mn = Infinity, mx = -Infinity, sum = 0, n = 0;
  for (let x = b.x0 + step / 2; x < b.x1; x += step) {
    for (let y = b.y0 + step / 2; y < b.y1; y += step) {
      if (!P.inRegion([x, y], plotRegion)) continue;
      const zNat = heightAt(baseT, x, y);
      const zGrd = heightAt(gradedT, x, y);
      const d = zNat - zGrd; // positive = natural higher than graded -> cut
      if (d > 0) cut += d * a; else fill -= d * a;
      mn = Math.min(mn, zNat); mx = Math.max(mx, zNat);
      sum += zNat; n++;
    }
  }
  const perPad = valid.map((pad) => {
    const ring = P.ccw(pad.ring), pb = P.bbox(ring);
    let pCut = 0, pFill = 0, maxWall = 0;
    for (let x = pb.x0 + step / 2; x < pb.x1; x += step) {
      for (let y = pb.y0 + step / 2; y < pb.y1; y += step) {
        if (!P.inRing([x, y], ring)) continue;
        const d = heightAt(baseT, x, y) - pad.elevation;
        if (d > 0) pCut += d * a; else pFill -= d * a;
      }
    }
    for (const pt of ring) {
      maxWall = Math.max(maxWall, Math.abs(heightAt(baseT, pt[0], pt[1]) - pad.elevation));
    }
    return {
      id: pad.id,
      name: pad.name || 'Pad',
      area: P.ringArea(ring),
      elevation: pad.elevation,
      batter: Math.max(0, Number(pad.batter) || 0),
      cut: pCut,
      fill: pFill,
      net: pCut - pFill,
      maxWall: Math.round(maxWall * 100) / 100,
    };
  });
  return {
    cut, fill, net: cut - fill,
    min: isFinite(mn) ? mn : 0, max: isFinite(mx) ? mx : 0,
    mean: n ? sum / n : 0,
    slope: isFinite(mn) && isFinite(mx) ? mx - mn : 0,
    pads: perPad,
    gradedTerrain: gradedT,
  };
}

/** Balanced elevation (m ASL, rounded to 5 cm) for a single pad ring so its cut equals its fill. */
export function balancedPadLevel(baseT, ring) {
  if (!baseT || !Array.isArray(ring) || ring.length < 3) return 0;
  return balancedLevel(baseT, [{ outer: P.ccw(ring), holes: [] }]);
}

/**
 * Snap ground-level buildings (`!m.autoBase`) cleanly onto the graded terrain/pad elevation
 * relative to `platform` (using footprint centroid elevation). Stacked upper volumes (`autoBase`)
 * keep their support elevation via `settleBases()`.
 */
export function snapMassBasesToTerrain(masses, terrain, platform) {
  if (!terrain || !Array.isArray(masses)) return 0;
  let moved = 0;
  for (const m of masses) {
    if (!m || m.autoBase || !m.shapes?.length) continue;
    const c = P.regionCentroid(m.shapes);
    if (!c || !isFinite(c[0]) || !isFinite(c[1])) continue;
    const newBase = Math.round((heightAt(terrain, c[0], c[1]) - platform) * 100) / 100;
    if (Math.abs((m.base || 0) - newBase) > 0.01) {
      m.base = newBase;
      moved++;
    }
  }
  return moved;
}
