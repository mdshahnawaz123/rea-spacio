// Roof shapes on any building outline: hip, gable, cut hip (hipped edge, flat middle) and one slope. A building keeps its
// choice in m.roof = { kind, angle, turn?, low?, cap?, color? }. It changes the volume, the height, shadows, drawings and
// exports; homes and floor areas are never touched. Without m.roof everything is as before.
import * as P from './poly.js';

export const ROOF_KINDS = ['flat', 'gable', 'hip', 'mansard', 'shed'];
export const ROOF_LIMITS = Object.freeze({ angle: [5, 60], cap: [0.5, 12] });
export const ROOF_DEFAULTS = Object.freeze({ angle: 25, cap: 3, color: '#8a5a44' });
const COLOR = /^#[0-9a-f]{6}$/i, inside = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;

/** Why a roof setting cannot be used, or '' . */
export function roofIssue(r) {
  if (!r || typeof r !== 'object') return 'Choose a roof shape.';
  if (!ROOF_KINDS.includes(r.kind)) return 'Choose a roof shape from the list.';
  if (r.angle != null && !inside(r.angle, ROOF_LIMITS.angle)) return 'Roof slope: use 5 to 60 degrees.';
  if (r.cap != null && !inside(r.cap, ROOF_LIMITS.cap)) return 'Height of the sloped edge: use 0.5 to 12 m.';
  if (r.low != null && !(Number.isInteger(r.low) && r.low >= 0)) return 'Choose the low side of the roof.';
  if (r.color != null && !COLOR.test(r.color)) return 'Use a six-digit roof colour.';
  return '';
}
export const hasRoofShape = (m) => !!m?.roof && m.roof.kind !== 'flat' && !roofIssue(m.roof);

const EPS = 1e-6, cross = (a, b) => a[0] * b[1] - a[1] * b[0], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Outline without repeated points and without corners on a straight line. */
function tidy(ring) {
  let r = ring.filter((p, i) => far(p, ring[(i + 1) % ring.length]) > 0.02);
  for (let again = true; again && r.length > 3;) {
    again = false;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], u = sub(b, a), v = sub(c, b);
      if (Math.abs(cross(u, v)) < 1e-4 * Math.hypot(...u) * Math.hypot(...v)) { r = r.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return r;
}

/**
 * All outline edges move inwards at the same speed; the traces of the corners are the ridges, hips and valleys.
 * Returns { faces: [{ edge, pts: [[x, y, t]] }], tops: rings left at the time `stop` }, or null when it does not work out.
 */
export function skeleton(shape, stop = Infinity) {
  const edges = [], nodes = [], arcs = [];
  const node = (p, t) => { let k = nodes.findIndex((n) => far(n.p, p) < 2e-3 && Math.abs(n.t - t) < 2e-3); if (k < 0) { nodes.push({ p: [p[0], p[1]], t }); k = nodes.length - 1; } return k; };
  const arc = (a, b, ...es) => { if (a !== b) for (const e of es) arcs.push([e, a, b]); };
  const live = new Set();
  const vertex = (p, t, e0, e1) => {
    const A = edges[e0], B = edges[e1], c = cross(A.n, B.n), v = { p, t, e0, e1, from: node(p, t), flat: false };
    if (Math.abs(c) < 1e-7) { v.flat = dot(A.n, B.n) < 0; v.v = v.flat ? [0, 0] : A.n; } else v.v = [(B.n[1] - A.n[1]) / c, (A.n[0] - B.n[0]) / c];
    v.reflex = !v.flat && cross(A.u, B.u) < -1e-7; live.add(v); return v;
  };
  const at = (v, t) => [v.p[0] + v.v[0] * (t - v.t), v.p[1] + v.v[1] * (t - v.t)];
  const link = (a, b) => { a.next = b; b.prev = a; };
  for (const ring of [P.ccw(shape.outer), ...(shape.holes || []).map(P.cw)].map(tidy)) {
    if (ring.length < 3) return null;
    const first = edges.length, n = ring.length;
    ring.forEach((a, i) => { const b = ring[(i + 1) % n], L = far(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; edges.push({ a, b, u, n: [-u[1], u[0]] }); });
    const vs = ring.map((p, i) => vertex(p, 0, first + (i + n - 1) % n, first + i));
    vs.forEach((v, i) => link(v, vs[(i + 1) % n]));
  }
  if (edges.length > 160) return null;
  const count = edges.length;
  /** Ends a loop of one or two corners, and folds back corners between two walls that have met. */
  const settle = (v, t) => {
    for (let guard = 0; guard < 400 && live.has(v); guard++) {
      if (v.next === v) { live.delete(v); return; }
      if (v.next.next === v) { const w = v.next; arc(v.from, node(at(v, t), t), v.e0, v.e1); arc(w.from, node(at(w, t), t), w.e0, w.e1); arc(node(at(v, t), t), node(at(w, t), t), v.e0, v.e1); live.delete(v); live.delete(w); return; }
      if (!v.flat) return;
      const a = at(v.prev, t), b = at(v.next, t), back = far(v.p, a) <= far(v.p, b), w = back ? v.prev : v.next, p = back ? a : b, k = node(p, t);
      arc(v.from, k, v.e0, v.e1); arc(w.from, k, w.e0, w.e1); live.delete(v); live.delete(w);
      const x = back ? vertex(p, t, w.e0, v.e1) : vertex(p, t, v.e0, w.e1);
      if (back) { const p0 = w.prev === v ? x : w.prev, n0 = v.next === w ? x : v.next; link(p0, x); link(x, n0); } else { const p0 = v.prev === w ? x : v.prev, n0 = w.next === v ? x : w.next; link(p0, x); link(x, n0); }
      v = x;
    }
  };
  let t = 0;
  for (let guard = 0; live.size && guard < count * 12; guard++) {
    let best = null;
    const offer = (e) => { if (e.t >= t - 1e-7 && (!best || e.t < best.t - 1e-9)) best = e; };
    for (const v of live) {
      const w = v.next, u = edges[v.e1].u, len = dot(sub(at(w, t), at(v, t)), u), shrink = dot(sub(v.v, w.v), u);
      if (len < 1e-6 && shrink >= -1e-9) offer({ t, kind: 'edge', v, w }); else if (shrink > 1e-9) offer({ t: t + Math.max(0, len) / shrink, kind: 'edge', v, w });
    }
    for (const v of live) if (v.reflex) for (const a of live) {
      const b = a.next, k = a.e1; if (k === v.e0 || k === v.e1 || a === v || b === v) continue;
      const E = edges[k], pace = 1 - dot(v.v, E.n); if (pace < 1e-9) continue;
      const when = t + (dot(sub(at(v, t), E.a), E.n) - t) / pace; if (when < t - 1e-6 || when > stop + 1 || (best && when >= best.t - 1e-9)) continue;
      const q = at(v, when), s = dot(sub(q, at(a, when)), E.u), l = dot(sub(at(b, when), at(a, when)), E.u);
      if (s > -1e-4 && s < l + 1e-4) offer({ t: Math.max(t, when), kind: 'split', v, a, b, k });
    }
    if (!best) return null;
    if (best.t >= stop - 1e-7) break;
    t = Math.max(t, best.t);
    if (best.kind === 'edge') {
      const { v, w } = best;
      if (v.prev === w) { settle(v, t); continue; }
      const p = [(at(v, t)[0] + at(w, t)[0]) / 2, (at(v, t)[1] + at(w, t)[1]) / 2], k = node(p, t);
      arc(v.from, k, v.e0, v.e1); arc(w.from, k, w.e0, w.e1); live.delete(v); live.delete(w);
      const x = vertex(p, t, v.e0, w.e1); link(v.prev, x); link(x, w.next); settle(x, t);
    } else {
      const { v, a, b, k } = best, p = at(v, t); arc(v.from, node(p, t), v.e0, v.e1); live.delete(v);
      const pv = v.prev, nx = v.next, x = vertex(p, t, v.e0, k), y = vertex(p, t, k, v.e1);
      link(pv, x); link(x, b); link(a, y); link(y, nx); settle(x, t); settle(y, t);
    }
  }
  const tops = [];
  if (live.size) {
    if (!Number.isFinite(stop)) return null;
    for (const v of live) arc(v.from, node(at(v, stop), stop), v.e0, v.e1);
    const seen = new Set();
    for (const v of live) { arc(node(at(v, stop), stop), node(at(v.next, stop), stop), v.e1); if (seen.has(v)) continue; const ring = []; for (let w = v; !seen.has(w); w = w.next) { seen.add(w); ring.push(at(w, stop)); } if (ring.length > 2) tops.push(ring); }
  }
  // each edge with its arcs is one closed face
  const faces = [];
  for (let e = 0; e < count; e++) {
    const start = node(edges[e].a, 0), end = node(edges[e].b, 0), near = new Map(), add = (a, b) => { if (!near.has(a)) near.set(a, new Set()); near.get(a).add(b); };
    for (const [k, a, b] of arcs) if (k === e) { add(a, b); add(b, a); }
    const path = [end], walk = (k, was) => { if (k === start) return true; if (path.length > 200) return false; for (const q of near.get(k) || []) if (q !== was && !path.includes(q)) { path.push(q); if (walk(q, k)) return true; path.pop(); } return false; };
    if (!walk(end, null)) return null;
    faces.push({ edge: e, ids: [start, ...path.slice(0, -1)] });
  }
  const area = faces.reduce((s, f) => s + P.area2(f.ids.map((k) => nodes[k].p)), 0) + tops.reduce((s, r) => s + P.area2(r), 0), whole = P.shapeArea(shape);
  if (Math.abs(area - whole) > Math.max(0.2, 0.004 * whole) || faces.some((f) => P.area2(f.ids.map((k) => nodes[k].p)) < -0.01)) return null;
  return { faces, tops, nodes, edges };
}

/** Straight ends instead of hipped ones: the end of a ridge moves out to the middle of a wall between two parallel walls. */
function gableEnds(K) {
  for (const f of K.faces) if (f.ids.length === 3) {
    const top = f.ids.find((k) => K.nodes[k].t > EPS), [a, b] = f.ids.filter((k) => k !== top), E = K.edges[f.edge];
    const uses = K.faces.filter((g) => g.ids.includes(top));
    if (uses.length !== 3) continue;
    const near = uses.filter((g) => g !== f && (g.ids.includes(a) || g.ids.includes(b)));
    if (near.length !== 2 || Math.abs(cross(K.edges[near[0].edge].n, K.edges[near[1].edge].n)) > 0.01) continue;
    const d = K.edges[near[0].edge].u, den = dot(d, E.n); if (Math.abs(den) < 0.2) continue;
    const n = K.nodes[top], s = dot(sub(E.a, n.p), E.n) / den; n.p = [n.p[0] + d[0] * s, n.p[1] + d[1] * s]; f.wall = true;
  }
  return K;
}
/** A gable over a plain rectangle, with the ridge along the longer side, or across when turned. */
function rectGable(shape, turn) {
  const r = tidy(P.ccw(shape.outer)); if (r.length !== 4 || shape.holes?.length) return null;
  const u = r.map((p, i) => sub(r[(i + 1) % 4], p)); if (u.some((v, i) => Math.abs(dot(v, u[(i + 1) % 4])) > 0.02 * Math.hypot(...v) * Math.hypot(...u[(i + 1) % 4]))) return null;
  const k = (Math.hypot(...u[0]) >= Math.hypot(...u[1])) !== !!turn ? 0 : 1, [a, b, c, d] = [0, 1, 2, 3].map((i) => r[(i + k) % 4]), t = far(b, c) / 2, mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const nodes = [a, b, c, d].map((p) => ({ p, t: 0 })).concat({ p: mid(b, c), t }, { p: mid(a, d), t });
  return { nodes, faces: [{ ids: [0, 1, 4, 5] }, { ids: [1, 2, 4], wall: true }, { ids: [2, 3, 5, 4] }, { ids: [3, 0, 5], wall: true }], tops: [] };
}

/** A polygon with holes cut into triangles (plan points). */
export function triangles(outer, holes = []) {
  let r = P.ccw(outer).slice();
  for (const h of holes.map((q) => P.cw(q)).sort((p, q) => Math.max(...q.map((v) => v[0])) - Math.max(...p.map((v) => v[0])))) {
    let best = null;                                                                                  // the shortest free cut from the hole to the outline
    h.forEach((p, i) => r.forEach((q, j) => { const d = far(p, q); if ((!best || d < best.d) && !P.regionPts([{ outer: r }]).some((a, k) => { const b = r[(k + 1) % r.length]; return k !== j && (k + 1) % r.length !== j && P.segIntersect(p, q, a, b); }) && !holes.some((g) => g.some((a, k) => { const b = g[(k + 1) % g.length]; return far(a, p) > EPS && far(b, p) > EPS && P.segIntersect(p, q, a, b); }))) best = { d, i, j }; }));
    if (!best) return [];
    r = [...r.slice(0, best.j + 1), ...h.slice(best.i), ...h.slice(0, best.i + 1), ...r.slice(best.j)];
  }
  const out = [], tri = (a, b, c) => cross(sub(b, a), sub(c, a));
  for (let guard = 0; r.length > 3 && guard < 5000; guard++) {
    let k = -1, widest = -Infinity;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], s = tri(a, b, c);
      if (s < 1e-9) { if (Math.abs(s) < 1e-9) { k = i; widest = null; break; } continue; }
      if (r.some((q) => far(q, a) > EPS && far(q, b) > EPS && far(q, c) > EPS && tri(a, b, q) > -1e-9 && tri(b, c, q) > -1e-9 && tri(c, a, q) > -1e-9)) continue;
      const fat = s / (far(a, b) + far(b, c) + far(c, a)) ** 2; if (fat > widest) { widest = fat; k = i; }
    }
    if (k < 0) return [];
    if (widest !== null) out.push([r[(k + r.length - 1) % r.length], r[k], r[(k + 1) % r.length]]);
    r.splice(k, 1);
  }
  if (r.length === 3 && tri(...r) > 1e-9) out.push(r);
  return out;
}
const convex = (r) => r.every((p, i) => cross(sub(r[(i + 1) % r.length], p), sub(r[(i + 2) % r.length], r[(i + 1) % r.length])) > -1e-6);

/** Faces [{ pts: [[x, y, h above the walls]], wall }] and the rise of one shape under roof r, or null when this outline cannot have it. */
function shapeRoof(s, r) {
  const k = Math.tan(((r.angle ?? ROOF_DEFAULTS.angle) * Math.PI) / 180), faces = [];
  if (r.kind === 'shed') {
    const ring = tidy(P.ccw(s.outer)), n = ring.length, raw = P.ccw(s.outer), low = (r.low ?? 0) % raw.length, a = raw[low], b = raw[(low + 1) % raw.length], L = far(a, b); if (L < 1e-3) return null;
    const nrm = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], h0 = Math.min(...ring.map((p) => dot(sub(p, a), nrm))), h = (p) => k * (dot(sub(p, a), nrm) - h0), holes = (s.holes || []).map((q) => tidy(P.cw(q)));
    if (!holes.length && convex(ring)) faces.push({ pts: ring.map((p) => [...p, h(p)]) }); else { const T = triangles(ring, holes); if (!T.length) return null; faces.push(...T.map((t) => ({ pts: t.map((p) => [...p, h(p)]) }))); }
    for (const q of [ring, ...holes]) q.forEach((p, i) => { const w = q[(i + 1) % q.length], pts = [[...p, 0], [...w, 0]]; if (h(w) > 0.005) pts.push([...w, h(w)]); if (h(p) > 0.005) pts.push([...p, h(p)]); if (pts.length > 2) faces.push({ pts, wall: true }); });
    return { faces, rise: Math.max(...ring.map(h)), n };
  }
  const cap = r.cap ?? ROOF_DEFAULTS.cap;
  const K = r.kind === 'gable' ? rectGable(s, r.turn) || (() => { const q = skeleton(s); return q && gableEnds(q); })() : skeleton(s, r.kind === 'mansard' ? cap / k : Infinity);
  if (!K) return null;
  for (const f of K.faces) {
    const pts = f.ids.map((i) => [...K.nodes[i].p, K.nodes[i].t * k]);
    if (f.wall || convex(pts)) faces.push({ pts, wall: !!f.wall });
    else { const T = triangles(pts.map((p) => [p[0], p[1]])); if (!T.length) return null; for (const t of T) faces.push({ pts: t.map((p) => pts.find((q) => far(p, q) < 1e-9)) }); }
  }
  if (K.tops.length) { const outer = K.tops.filter((q) => P.area2(q) > 0), holes = K.tops.filter((q) => P.area2(q) < 0); for (const o of outer) for (const t of triangles(o, holes.filter((h) => P.inRing(h[0], o)))) faces.push({ pts: t.map((p) => [...p, cap]), flat: true }); }
  return { faces, rise: Math.max(0, ...faces.flatMap((f) => f.pts.map((p) => p[2]))) };
}

const kept = new Map();
/** { faces, rise } of the roof of a building, null without one or when the outline cannot have this shape. */
export function roofShape(m) {
  if (!hasRoofShape(m)) return null;
  const { kind, angle, turn, low, cap } = m.roof, key = JSON.stringify([kind, angle, !!turn, low, cap, m.shapes]);
  if (kept.has(key)) return kept.get(key);
  let faces = [], rise = 0;
  for (const s of m.shapes) { let q = null; try { q = shapeRoof(s, m.roof); } catch { q = null; } if (!q || !q.faces.length) { faces = null; break; } faces.push(...q.faces); rise = Math.max(rise, q.rise); }
  const out = faces ? { faces, rise } : null;
  if (kept.size > 200) kept.delete(kept.keys().next().value);
  kept.set(key, out); return out;
}
/** Height of the roof surface above the top of the walls at a plan point (0 outside it). */
export function roofHeightAt(m, [x, y]) {
  let best = 0;
  for (const f of roofShape(m)?.faces || []) if (!f.wall) for (let i = 1; i < f.pts.length - 1; i++) {
    const [a, b, c] = [f.pts[0], f.pts[i], f.pts[i + 1]], d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-9) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, w = 1 - u - v;
    if (u > -1e-6 && v > -1e-6 && w > -1e-6) best = Math.max(best, u * a[2] + v * b[2] + w * c[2]);
  }
  return best;
}
/** The same roof on the mirrored building: only the low side has to be found again. */
export function mirrorRoof(source, next, reflect) {
  if (source.roof?.kind !== 'shed') return;
  const r = P.ccw(source.shapes[0].outer), i = (source.roof.low ?? 0) % r.length, a = reflect(r[i]), b = reflect(r[(i + 1) % r.length]), q = P.ccw(next.shapes[0].outer);
  const cost = q.map((p, k) => { const w = q[(k + 1) % q.length]; return Math.min(far(p, a) + far(w, b), far(p, b) + far(w, a)); });
  next.roof = { ...source.roof, low: cost.indexOf(Math.min(...cost)) };
}
