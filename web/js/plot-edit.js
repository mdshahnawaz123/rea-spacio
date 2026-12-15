/**
 * Editing the plot boundary: move, add and delete corners, set an edge length, plot shapes by
 * dimensions, and the angle of the road edge so new buildings line up with it.
 *
 * Pure functions on plan rings ([[x, y], …], metres). The stored plot is kept counter-clockwise, so
 * edge i runs from corner i to corner i + 1 and `frontEdges` index those edges.
 */
import * as P from './poly.js';

const MIN_AREA = 1;
const MIN_EDGE = 0.5;

function check(ring) {
  if (!Array.isArray(ring) || ring.length < 3) throw new Error('A plot needs at least 3 corners.');
  if (ring.some((p) => !Array.isArray(p) || !p.every(Number.isFinite))) throw new Error('Every corner needs a valid position.');
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_EDGE) throw new Error('Two corners would be closer than 0.5 m.');
  }
  if (!P.isSimple(ring)) throw new Error('That change would make the plot boundary cross itself.');
  if (P.ringArea(ring) < MIN_AREA) throw new Error('The plot would be smaller than 1 m².');
  return ring;
}

const round = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

/** Counter-clockwise copy of a plot, plus whether the stored ring was flipped. */
export function plotRing(plot) {
  const r = plot.map((p) => [p[0], p[1]]);
  return P.area2(r) < 0 ? r.reverse() : r;
}

export function edgeLength(ring, i) {
  const a = ring[i], b = ring[(i + 1) % ring.length];
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Move corner i to p. Throws with a plain message when the plot would fold or vanish. */
export function movePlotCorner(ring, i, p) {
  const r = ring.map((q) => q.slice());
  r[i] = round(p);
  return check(r);
}

function cleanEdgeSetbacks(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0) {
      out[idx] = Number(v);
    }
  }
  return out;
}

/** Remap per-edge setback overrides when a clockwise plot ring is reversed to counter-clockwise. */
export function reverseEdgeSetbacks(edgeSetbacks, n) {
  const src = cleanEdgeSetbacks(edgeSetbacks);
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const i = Number(k);
    if (i < n) out[(n - 2 - i + n) % n] = v;
  }
  return out;
}

/** Remap per-edge setbacks when edge `edge` is split into two halves (both halves inherit its setback). */
export function remapEdgeSetbacksOnSplit(edgeSetbacks, edge) {
  const src = cleanEdgeSetbacks(edgeSetbacks);
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const i = Number(k);
    if (i < edge) out[i] = v;
    else if (i === edge) { out[i] = v; out[i + 1] = v; }
    else out[i + 1] = v;
  }
  return out;
}

/** Remap per-edge setbacks when corner `i` is deleted (merged edge keeps the first edge's value, falling back to the second). */
export function remapEdgeSetbacksOnDelete(edgeSetbacks, i, n) {
  const src = cleanEdgeSetbacks(edgeSetbacks);
  const before = (i - 1 + n) % n;
  const mergedIdx = i === 0 ? n - 2 : i - 1;
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const e = Number(k);
    if (e === before || e === i) continue;
    out[e > i ? e - 1 : e] = v;
  }
  if (before in src) out[mergedIdx] = src[before];
  else if (i in src) out[mergedIdx] = src[i];
  return out;
}

/** Add a corner on edge `edge` (at point p, or its middle). Front edges and per-edge setbacks are preserved on both halves. */
export function addPlotCorner(ring, edge, frontEdges = [], p = null, edgeSetbacks = null) {
  const n = ring.length, a = ring[edge], b = ring[(edge + 1) % n];
  const q = p || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const r = ring.map((x) => x.slice());
  r.splice(edge + 1, 0, round(q));
  const fronts = [];
  for (const f of frontEdges) {
    if (f < edge) fronts.push(f);
    else if (f === edge) fronts.push(f, f + 1);
    else fronts.push(f + 1);
  }
  return {
    ring: check(r),
    frontEdges: [...new Set(fronts)].sort((x, y) => x - y),
    edgeSetbacks: edgeSetbacks ? remapEdgeSetbacksOnSplit(edgeSetbacks, edge) : {},
  };
}

/** Delete corner i. The two edges meeting there become one; it is a front edge if either was, and keeps the first edge's setback. */
export function deletePlotCorner(ring, i, frontEdges = [], edgeSetbacks = null) {
  const n = ring.length;
  if (n <= 3) throw new Error('A plot needs at least 3 corners.');
  const r = ring.filter((_, k) => k !== i).map((x) => x.slice());
  const before = (i - 1 + n) % n;               // edge ending at corner i
  const fronts = [];
  for (const f of frontEdges) {
    let g;
    if (f === i || f === before) g = i === 0 ? n - 2 : i - 1;  // merged edge
    else g = f > i ? f - 1 : f;
    fronts.push(g);
  }
  return {
    ring: check(r),
    frontEdges: [...new Set(fronts)].sort((x, y) => x - y),
    edgeSetbacks: edgeSetbacks ? remapEdgeSetbacksOnDelete(edgeSetbacks, i, n) : {},
  };
}

/** Set edge `edge` to length L by moving its end corner along the edge. */
export function setPlotEdgeLength(ring, edge, L) {
  if (!Number.isFinite(L) || L < MIN_EDGE) throw new Error('Use an edge length of at least 0.5 m.');
  const n = ring.length, a = ring[edge], b = ring[(edge + 1) % n];
  const cur = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const k = L / cur;
  return movePlotCorner(ring, (edge + 1) % n, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
}

/** Angle (radians) of the road edge(s): the longest front edge, so buildings placed square to it face the road. */
export function frontEdgeAngle(plot, frontEdges = [0]) {
  if (!Array.isArray(plot) || plot.length < 3) return 0;
  const flipped = P.area2(plot) < 0;
  const r = plotRing(plot), n = r.length;
  const idx = (i) => (flipped ? (n - 2 - i + n) % n : i);
  const fe = Array.isArray(frontEdges) && frontEdges.length ? frontEdges : [0];
  let best = -1, ang = 0;
  for (const f of fe) {
    const i = idx(((f % n) + n) % n), a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  // keep the angle between -45° and 45° so "width" stays the longer side along the road where possible
  while (ang > Math.PI / 4) ang -= Math.PI / 2;
  while (ang <= -Math.PI / 4) ang += Math.PI / 2;
  return Math.abs(ang) < 1e-9 ? 0 : ang;
}

/**
 * Direction (radians) of the longest road edge on the counter-clockwise plot, unreduced: turning the
 * plot by minus this angle puts the road along the bottom with the plot above it. Null without a plot.
 */
export function roadFrameAngle(plot, frontEdges = [0]) {
  if (!Array.isArray(plot) || plot.length < 3) return null;
  const flipped = P.area2(plot) < 0;
  const r = plotRing(plot), n = r.length;
  const idx = (i) => (flipped ? (n - 2 - i + n) % n : i);
  const fe = Array.isArray(frontEdges) && frontEdges.length ? frontEdges : [0];
  let best = -1, ang = null;
  for (const f of fe) {
    const i = idx(((f % n) + n) % n), a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  }
  return ang;
}

export const PLOT_SHAPES = [
  ['rectangle', 'Rectangle'],
  ['trapezoid', 'Trapezoid'],
  ['l', 'L shape'],
  ['u', 'U shape'],
  ['corner', 'Corner plot (cut corner)'],
  ['triangle', 'Triangle'],
];

/**
 * A plot by dimensions. All shapes have the road (front) along the bottom edge, edge 0.
 *  rectangle: w × d · trapezoid: front w, rear w2, depth d, rear shift s · l: w × d minus a cw × cd notch at the rear right
 *  u: w × d minus a cw × cd notch in the middle of the rear · corner: w × d with a c × c cut at the front right
 *  triangle: front w, depth d, apex shift s
 */
export function plotFromDimensions(kind, o = {}) {
  const num = (v, name, min = 1) => {
    if (!Number.isFinite(v) || v < min) throw new Error(`${name} must be at least ${min} m.`);
    return v;
  };
  const w = num(o.w, 'Width'), d = num(o.d, 'Depth');
  let r;
  if (kind === 'rectangle') r = [[0, 0], [w, 0], [w, d], [0, d]];
  else if (kind === 'trapezoid') {
    const w2 = num(o.w2, 'Rear width'), s = Number.isFinite(o.s) ? o.s : (w - w2) / 2;
    r = [[0, 0], [w, 0], [s + w2, d], [s, d]];
  } else if (kind === 'l') {
    const cw = num(o.cw, 'Notch width'), cd = num(o.cd, 'Notch depth');
    if (cw >= w || cd >= d) throw new Error('The notch must be smaller than the plot.');
    r = [[0, 0], [w, 0], [w, d - cd], [w - cw, d - cd], [w - cw, d], [0, d]];
  } else if (kind === 'u') {
    const cw = num(o.cw, 'Notch width'), cd = num(o.cd, 'Notch depth');
    if (cw >= w - 2 || cd >= d) throw new Error('The notch must leave at least 1 m on each side.');
    const x0 = (w - cw) / 2, x1 = x0 + cw;
    r = [[0, 0], [w, 0], [w, d], [x1, d], [x1, d - cd], [x0, d - cd], [x0, d], [0, d]];
  } else if (kind === 'corner') {
    const c = num(o.c, 'Corner cut');
    if (c >= Math.min(w, d)) throw new Error('The corner cut must be smaller than the plot.');
    r = [[0, 0], [w - c, 0], [w, c], [w, d], [0, d]];
  } else if (kind === 'triangle') {
    const s = Number.isFinite(o.s) ? o.s : w / 2;
    r = [[0, 0], [w, 0], [s, d]];
  } else throw new Error('Choose a supported plot shape.');
  return check(r.map(round));
}
