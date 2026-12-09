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
