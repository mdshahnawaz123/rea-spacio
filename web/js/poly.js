// Planar geometry in metres. A Shape is {outer:[[x,y],...], holes:[[...]]} (outer CCW, holes CW),
// a Region is an array of Shapes. Boolean operations and offsets use Clipper (integer, 1 mm).
const CL = () => globalThis.ClipperLib || (typeof window !== 'undefined' && window.ClipperLib);
const SC = 1000;

export const area2 = (r) => { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export const ringArea = (r) => Math.abs(area2(r));
export const shapeArea = (s) => ringArea(s.outer) - (s.holes || []).reduce((t, h) => t + ringArea(h), 0);
export const regionArea = (R) => (R || []).reduce((t, s) => t + shapeArea(s), 0);
export const ccw = (r) => (area2(r) < 0 ? r.slice().reverse() : r.slice());
export const cw = (r) => (area2(r) > 0 ? r.slice().reverse() : r.slice());
export const norm = (s) => ({ outer: ccw(s.outer), holes: (s.holes || []).map(cw) });

export function centroid(r) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n], f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-9) return [r.reduce((t, p) => t + p[0], 0) / r.length, r.reduce((t, p) => t + p[1], 0) / r.length];
  return [cx / (3 * a), cy / (3 * a)];
}
export function regionCentroid(R) {
  let A = 0, x = 0, y = 0;
  for (const s of R) { const a = shapeArea(s), c = centroid(s.outer); A += a; x += c[0] * a; y += c[1] * a; }
  return A ? [x / A, y / A] : [0, 0];
}
export function inRing(pt, r) {
  let c = false;
  const x = pt[0], y = pt[1], n = r.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const p = r[i], q = r[j], yi = p[1], yj = q[1];
    if ((yi > y) !== (yj > y) && x < (q[0] - p[0]) * (y - yi) / (yj - yi) + p[0]) c = !c;
  }
  return c;
}
/**
 * The grid points inside a region: a list of [x, y], x by x, for every x of xs and y of ys (the same points that inRegion finds one
 * by one). Every row is cut with the outline once, which is much faster for a fine grid.
 */
export function gridInRegion(xs, ys, R) {
  const nx = xs.length, ny = ys.length, out = [];
  if (!nx || !ny) return out;
  const hit = new Uint8Array(nx * ny), row = new Uint8Array(nx), hole = new Uint8Array(nx);
  const crossings = (r, y, into) => {
    into.fill(0);
    let any = false;
    for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) {
      const p = r[i], q = r[j], yi = p[1], yj = q[1];
      if ((yi > y) === (yj > y)) continue;
      any = true;
      const x = (q[0] - p[0]) * (y - yi) / (yj - yi) + p[0];
      // every grid point left of the crossing changes sides
      let a = 0, b = nx; while (a < b) { const m = (a + b) >> 1; if (xs[m] < x) a = m + 1; else b = m; }
      if (a) into[a - 1] ^= 1;
    }
    if (any) for (let i = nx - 2; i >= 0; i--) into[i] ^= into[i + 1];
    return any;
  };
  for (const s of R) for (let j = 0; j < ny; j++) {
    if (!crossings(s.outer, ys[j], row)) continue;
    for (const h of s.holes || []) if (crossings(h, ys[j], hole)) for (let i = 0; i < nx; i++) if (hole[i]) row[i] = 0;
    for (let i = 0; i < nx; i++) if (row[i]) hit[i * ny + j] = 1;
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (hit[i * ny + j]) out.push([xs[i], ys[j]]);
  return out;
}
/** from, from + step, ... below `to`, added up step by step. */
export function steps(from, to, step) { const out = []; for (let v = from; v < to; v += step) out.push(v); return out; }
export const inShape = (pt, s) => inRing(pt, s.outer) && !(s.holes || []).some((h) => inRing(pt, h));
export const inRegion = (pt, R) => R.some((s) => inShape(pt, s));

export function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}
export function ringDist(p, r) {
  let best = Infinity, bx = Infinity, by = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[i + 1 < n ? i + 1 : 0], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12;
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; if (!(t > 0)) t = 0; else if (t > 1) t = 1;
    const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1], q = x * x + y * y;
    if (q < best) { best = q; bx = x; by = y; }
  }
  return Math.hypot(bx, by);
}
export function regionDistance(A, B) {
  // 0 when they overlap, else the smallest edge-to-edge distance
  if (regionArea(intersect(A, B)) > 0.01) return 0;
  let d = Infinity;
  const rings = (R) => R.flatMap((s) => [s.outer, ...(s.holes || [])]);
  for (const ra of rings(A)) for (const rb of rings(B)) {
    for (const p of ra) d = Math.min(d, ringDist(p, rb));
    for (const p of rb) d = Math.min(d, ringDist(p, ra));
  }
  return d;
}

export const bbox = (pts) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};
export const regionPts = (R) => R.flatMap((s) => s.outer);
export const rot = (p, c, a) => { const cs = Math.cos(a), sn = Math.sin(a), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs]; };
export const mapShape = (s, f) => ({ outer: s.outer.map(f), holes: (s.holes || []).map((h) => h.map(f)) });
export const mapRegion = (R, f) => R.map((s) => mapShape(s, f));
export const round2 = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
export const rect = (x0, y0, x1, y1) => [{ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] }];

// ------------------------------------------------------------------ Clipper bridge
const toPath = (r) => r.map((p) => ({ X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }));
/** A ring turned counter-clockwise (way 1) or clockwise (-1) on its way to the geometry library. */
const turned = (r, way) => {
  const n = r.length, back = area2(r) * way < 0, out = new Array(n);
  for (let i = 0; i < n; i++) { const p = r[back ? n - 1 - i : i]; out[i] = { X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }; }
  return out;
};
const fromPath = (P) => P.map((q) => [q.X / SC, q.Y / SC]);
function toPaths(R) {
  const out = [];
  for (const s of R || []) {
    if (!s || !s.outer || s.outer.length < 3) continue;
    out.push(turned(s.outer, 1));
    for (const h of s.holes || []) if (h.length >= 3) out.push(turned(h, -1));
  }
  return out;
}
function fromTree(tree) {
  const out = [];
  const walk = (node) => {
    for (const ch of node.Childs()) {
      if (ch.IsHole()) continue;
      const s = { outer: ccw(fromPath(ch.Contour())), holes: [] };
      for (const h of ch.Childs()) {
        if (h.IsHole()) { s.holes.push(cw(fromPath(h.Contour()))); walk(h); }
      }
      if (ringArea(s.outer) > 1e-4) out.push(s);
    }
  };
  walk(tree);
  return out;
}
function op(type, A, B) {
  const C = CL();
  const c = new C.Clipper();
  c.AddPaths(toPaths(A), C.PolyType.ptSubject, true);
  if (B) c.AddPaths(toPaths(B), C.PolyType.ptClip, true);
  const tree = new C.PolyTree();
  c.Execute(type, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return fromTree(tree);
}
export const union = (A, B) => op(CL().ClipType.ctUnion, A, B || []);
/** The shapes of B whose bounding box meets that of A. */
function meeting(A, B) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of A || []) if (s?.outer) for (const p of s.outer) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return (B || []).filter((s) => {
    if (!s?.outer) return false;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of s.outer) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; }
    return a < x1 + NEAR && c > x0 - NEAR && b < y1 + NEAR && d > y0 - NEAR;
  });
}
const NEAR = 0.01;          // ten times the 1 mm the geometry is rounded to
// Regions that lie apart have nothing in common, and need no cutting. Otherwise all of B is handed over: leaving out the shapes that
// lie apart gives the same outline, but sometimes one point more or less on a straight wall.
export const intersect = (A, B) => (meeting(A, B).length ? op(CL().ClipType.ctIntersection, A, B) : []);
export const difference = (A, B) => op(CL().ClipType.ctDifference, A, B);
/** Floor area of region R inside a convex counter-clockwise ring, without the geometry library: right to a few square millimetres per metre of outline. */
export function areaWithin(R, ring) {
  const inside = (r) => {
    let pts = r;
    for (let k = 0, n = ring.length; k < n && pts.length; k++) {
      const a = ring[k], b = ring[k + 1 < n ? k + 1 : 0], ux = b[0] - a[0], uy = b[1] - a[1], out = [];
      let p = pts[pts.length - 1], dp = ux * (p[1] - a[1]) - uy * (p[0] - a[0]);
      for (const q of pts) {
        const dq = ux * (q[1] - a[1]) - uy * (q[0] - a[0]);
        if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
        if (dq >= 0) out.push(q);
        p = q; dp = dq;
      }
      pts = out;
    }
    return pts.length > 2 ? Math.abs(area2(pts)) : 0;
  };
  return R.reduce((t, s) => t + inside(s.outer) - (s.holes || []).reduce((u, h) => u + inside(h), 0), 0);
}
/** Floor area of a convex counter-clockwise ring that lies inside R: true or false against `least`, cut exactly only when it is too close to tell. */
export function covers(R, ring, least) {
  const got = areaWithin(R, ring), slack = 0.004 + 0.001 * ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]); }, 0);
  return got > least + slack || (got >= least - slack && regionArea(intersect([{ outer: ring, holes: [] }], R)) >= least);
}
export const unionAll = (list) => op(CL().ClipType.ctUnion, list.flat(), []);

/** Offset (negative = inwards). join: 'miter' | 'square' | 'round' */
export function offset(R, d, join = 'miter') {
  const C = CL();
  const co = new C.ClipperOffset(4, 0.25 * SC);
  const jt = join === 'round' ? C.JoinType.jtRound : join === 'square' ? C.JoinType.jtSquare : C.JoinType.jtMiter;
  co.AddPaths(toPaths(R), jt, C.EndType.etClosedPolygon);
  const tree = new C.PolyTree();
  co.Execute(tree, d * SC);
  return fromTree(tree);
}
/** Thick polyline (roads etc.) as a region. */
export function strip(pts, w) {
  const C = CL();
  const co = new C.ClipperOffset(2, 0.25 * SC);
  co.AddPath(toPath(pts), C.JoinType.jtMiter, C.EndType.etOpenButt);
  const tree = new C.PolyTree();
  co.Execute(tree, (w / 2) * SC);
  return fromTree(tree);
}
export function clean(R, tol = 0.05) {
  const C = CL();
  return R.map((s) => ({ outer: ccw(fromPath(C.Clipper.CleanPolygon(toPath(s.outer), tol * SC))), holes: (s.holes || []).map((h) => cw(fromPath(C.Clipper.CleanPolygon(toPath(h), tol * SC)))) }))
    .filter((s) => s.outer.length >= 3 && ringArea(s.outer) > 0.01);
}
/** Largest inscribed half-width (approx.): the largest d where offset(-d) is not empty. */
export function halfWidth(R) {
  let lo = 0, hi = Math.max(...R.map((s) => { const b = bbox(s.outer); return Math.max(b.w, b.h); })) / 2;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (regionArea(offset(R, -m)) > 0.01) lo = m; else hi = m; }
  return lo;
}

/** Minimum rotated rectangle: {angle (rad of long axis), w (long), d (short), c:[x,y], pts}. */
export function mrr(pts) {
  const hull = convexHull(pts);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const cs = Math.cos(-ang), sn = Math.sin(-ang);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of hull) { const x = p[0] * cs - p[1] * sn, y = p[0] * sn + p[1] * cs; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const A = (x1 - x0) * (y1 - y0);
    if (!best || A < best.A) best = { A, ang, x0, y0, x1, y1 };
  }
  const { ang, x0, y0, x1, y1 } = best;
  const back = (x, y) => [x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang)];
  const w = x1 - x0, d = y1 - y0;
  const pts4 = [back(x0, y0), back(x1, y0), back(x1, y1), back(x0, y1)];
  const c = back((x0 + x1) / 2, (y0 + y1) / 2);
  return w >= d ? { angle: ang, w, d, c, pts: pts4 } : { angle: ang + Math.PI / 2, w: d, d: w, c, pts: pts4 };
}
export function convexHull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
/** Rectangle of size w×d centred at c, long side along angle a. */
export function orientedRect(c, w, d, a) {
  const r = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  return { outer: r.map((q) => rot([c[0] + q[0], c[1] + q[1]], c, a)), holes: [] };
}
export function segIntersect(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
export function isSimple(r) {
  const n = r.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segIntersect(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return false;
  }
  return true;
}
