// Lengths while drawing: what was typed, the next corner at a typed length, the size of an outline, and whether it can be meant.
// No screen here; draw-bar.js and sitemap.js show it.
import { ringArea, isSimple } from './poly.js';

/** "12.5", "12,5", "١٢٫٥" or "12.5 m" as metres; null when it is not a length. */
export function lengthOf(text) {
  const t = String(text ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[٫,]/g, '.').trim().replace(/\s*(m|م)$/i, '');
  const v = /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : NaN; return v > 0 && v <= 20000 ? v : null;
}
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The corners with one more at the typed length towards the pointer. Without a pointer the last side gets that length. */
export function typedPoint(pts, cursor, v) {
  if (!(v > 0) || !pts.length) return null;
  const at = (a, b) => { const L = dist(a, b); return [a[0] + (b[0] - a[0]) * v / L, a[1] + (b[1] - a[1]) * v / L]; }, last = pts[pts.length - 1];
  if (cursor && dist(last, cursor) > 0.05) return [...pts, at(last, cursor)];
  return pts.length > 1 ? [...pts.slice(0, -1), at(pts[pts.length - 2], last)] : null;
}
/** A corner moved onto a right angle to, or in line with, the side before it, when it is nearly there (as in the 3D view). */
export function squared(pts, p) {
  if (pts.length < 2) return p;
  const a = pts[pts.length - 2], b = pts[pts.length - 1], L = dist(a, b); if (!L) return p;
  const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [p[0] - b[0], p[1] - b[1]], along = v[0] * u[0] + v[1] * u[1], across = -v[0] * u[1] + v[1] * u[0];
  if (Math.abs(along) < Math.abs(across) * 0.12) return [b[0] - u[1] * across, b[1] + u[0] * across];
  if (Math.abs(across) < Math.abs(along) * 0.12) return [b[0] + u[0] * along, b[1] + u[1] * along];
  return p;
}
/** Two clicks on one place (a double-click) are one corner. */
export const cleanCorners = (pts, near = 0.3) => pts.filter((p, i) => !i || dist(p, pts[i - 1]) >= near).filter((p, i, l) => i < l.length - 1 || l.length < 2 || dist(p, l[0]) >= near);

export const PLOT_HUGE = 1e6, PLOT_TINY = 50;
/** Why a plot is probably not what was meant: { kind: 'crossed' | 'huge' | 'tiny', area }, or null. */
export function plotDoubt(ring) {
  if (!isSimple(ring)) return { kind: 'crossed', area: null };
  const area = ringArea(ring); return area > PLOT_HUGE ? { kind: 'huge', area } : area < PLOT_TINY ? { kind: 'tiny', area } : null;
}
const n = (v, d) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d });
export const areaText = (a) => (a >= PLOT_HUGE ? `${n(a / 1e6, a < 1e7 ? 1 : 0)} km²` : `${n(a, a < PLOT_TINY ? 1 : 0)} m²`);
/** "60 x 50 m" for a rectangle, otherwise its area. */
export function sizeText(ring) {
  const s = ring.map((p, i) => dist(p, ring[(i + 1) % ring.length])), square = ring.length === 4 && Math.abs(s[0] - s[2]) < 0.05 && Math.abs(s[1] - s[3]) < 0.05 && Math.abs(dist(ring[0], ring[2]) - dist(ring[1], ring[3])) < 0.1;
  return square ? `${n(s[0], 1)} x ${n(s[1], 1)} m` : areaText(ringArea(ring));
}
