// The base layer of a landscape concept: beds that follow the plot edges, a walk around the building, paths that run from
// the street to the doors, and garden rooms where the open ground is wide enough. Used by landscape-organic.js.
// Plan geometry only: it returns simple outlines, and the normal landscape figures measure them.
import * as P from './poly.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const r2 = (v) => Math.round(v * 100) / 100;
/** The outlines of a region without courtyards inside them, small scraps left out. */
export const rings = (region, least = 3) => (region || []).filter((s) => !(s.holes || []).length && P.shapeArea(s) >= least).map((s) => P.ccw(s.outer.map(([x, y]) => [r2(x), r2(y)]))).filter((r) => P.isSimple(r) && P.ringArea(r) >= 1);
const one = (ring) => [{ outer: ring, holes: [] }];

/** Edges of the plot with the direction that points inwards; the street edge is the one nearest the street point. */
export function plotEdges(plot, streetPoint) {
  const r = P.ccw(plot[0].outer), list = [];
  r.forEach((a, i) => { const b = r[(i + 1) % r.length], len = dist(a, b); if (len > 0.5) list.push({ a, b, len, d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n: [-(b[1] - a[1]) / len, (b[0] - a[0]) / len] }); });
  const near = streetPoint ? list.reduce((m, e) => (P.segDist(streetPoint, e.a, e.b) < P.segDist(streetPoint, m.a, m.b) ? e : m), list[0]) : list[0];
  near.street = true;
  return list;
}
const at = (e, x, o) => [e.a[0] + e.d[0] * x + e.n[0] * o, e.a[1] + e.d[1] * x + e.n[1] * o];
/** How deep the open ground is behind a point of an edge. */
function depthAt(e, x, open, most = 30) { let o = 0.4; while (o < most && P.inRegion(at(e, x, o), open)) o += 0.4; return o; }

/** Straight way in from a door to the street edge (or straight ahead to the plot edge when the street is on another side). */
export function approach(door, edges) {
  const s = edges.find((e) => e.street), hit = (e, dir) => { const den = dir[0] * e.n[0] + dir[1] * e.n[1]; if (den > -0.25) return null; const k = ((e.a[0] - door.at[0]) * e.n[0] + (e.a[1] - door.at[1]) * e.n[1]) / den, p = [door.at[0] + dir[0] * k, door.at[1] + dir[1] * k], x = (p[0] - e.a[0]) * e.d[0] + (p[1] - e.a[1]) * e.d[1]; return k > 0.5 && x > 1 && x < e.len - 1 ? { p, k } : null; };
  const go = hit(s, door.out) || (() => { const q = [(door.at[0] - s.a[0]) * s.d[0] + (door.at[1] - s.a[1]) * s.d[1]][0], p = at(s, clamp(q, 2, s.len - 2), 0); return { p, k: dist(p, door.at), bend: true }; })();
  const out = [door.at[0] + door.out[0] * 2, door.at[1] + door.out[1] * 2];
  return go.bend ? [go.p, out, door.at] : [go.p, door.at];
}

/**
 * ctx: {plot, footprint, open, doors, drive (region), streetPoint, walkWidth, rand, lawn, planting (shares), gravelFirst, wadi}
 * Returns {gravel, planting, lawn, walks, aprons, rooms, wadi, bed}: lists of rings (wadi: one ring or null).
 */
export function edgeLayout(ctx) {
  const { plot, footprint, open, doors, drive = [], rand, walkWidth, lawn, planting, wadi } = ctx, edges = plotEdges(plot, ctx.streetPoint);
  for (const e of edges) { const xs = [0.15, 0.3, 0.5, 0.7, 0.85].map((f) => depthAt(e, e.len * f, open)).sort((a, b) => a - b); e.depth = xs[2]; e.least = xs[0]; }
  const usual = edges.map((e) => e.depth).sort((a, b) => a - b)[Math.floor(edges.length / 2)];
  const bed = clamp(usual * 0.34, 1.3, 3.6), walk = clamp(walkWidth * (usual < 6 ? 0.75 : 1), 1.5, 3);
  const buffer = footprint.length ? P.offset(footprint, 0.7) : [], hold = (R) => { const a = P.intersect(R, plot), b = buffer.length ? P.difference(a, buffer) : a; return drive.length ? P.difference(b, drive) : b; };

  // 1. ways in, straight to each door, with a paved threshold
  const ways = doors.map((d) => approach(d, edges)), wayRegion = ways.flatMap((w) => P.strip(w, walk * 1.25));
  const aprons = doors.map((d) => { const t = [-d.out[1], d.out[0]], w = clamp(walk * 1.5, 2.6, 4.2), p = (a, o) => [d.at[0] + t[0] * a + d.out[0] * o, d.at[1] + t[1] * a + d.out[1] * o]; return P.ccw([p(-w, 0.05), p(w, 0.05), p(w, 2.6), p(-w, 2.6)].map((q) => q.map(r2))); }).filter((r) => P.isSimple(r));

  // 2. a walk that keeps a steady distance from the plot edge and closes round the building, in two halves
  const line = P.offset(plot, -(0.5 + bed + walk / 2), 'round')[0]?.outer || [], loop = [];
  if (line.length > 2 && usual > bed + walk + 0.8) {
    const pts = P.ccw(line), n = pts.length, half = Math.floor(n / 2), start = Math.floor(rand() * n), arc = (from, count) => Array.from({ length: count + 1 }, (_, i) => pts[(from + i) % n]);
    if (n >= 4) for (const part of [arc(start, half), arc(start + half, n - half)]) loop.push(...hold(P.strip(part, walk)));
  }
  const walks = [...rings(wayRegion.length ? P.intersect(P.unionAll([wayRegion]), plot) : [], 2)], round = rings(loop, 6);

  // 3. a dry stream bed takes the place of the edge bed on the longest side away from the street
  let wadiRing = null; const taken = [];
  if (wadi) {
    const side = edges.filter((e) => e.least > 2.4 && e.len > 12).sort((a, b) => (a.street ? 1 : 0) - (b.street ? 1 : 0) || b.len * Math.min(b.depth, 6) - a.len * Math.min(a.depth, 6))[0];
    if (side) {
      const w = clamp(Math.min(ctx.wadiWidth, side.least - 0.8, bed + 0.5), 1.6, 5), phase = rand() * 6, inner = [], outer = [], n = Math.max(6, Math.round(side.len / 3));
      for (let i = 0; i <= n; i++) { const x = 2.2 + (side.len - 4.4) * i / n, taper = 0.45 + 0.55 * Math.sin(Math.PI * clamp(i / n, 0.04, 0.96)), wave = 0.14 * w * Math.sin(phase + x / 5.5); outer.push(at(side, x, 0.45 + w * 0.5 * (1 - taper) + wave * 0.5 + 0.07 * w)); inner.push(at(side, x, 0.45 + w * (0.5 + 0.5 * taper) + wave)); }
      const got = rings(hold(one(P.ccw([...outer, ...inner.reverse()]))), 4).sort((a, b) => P.ringArea(b) - P.ringArea(a))[0];
      if (got) { wadiRing = got; taken.push(...P.offset(one(got), 0.15)); }
    }
  }

  // 4. beds along every edge, in lengths that change between planting and gravel, with a gently moving inner line
  const cuts = [...taken, ...(walks.length ? P.offset(walks.flatMap(one), 0.12) : []), ...(aprons.length ? aprons.flatMap(one) : []), ...round.flatMap(one)];
  const out = { gravel: [], planting: [], lawn: [], walks, round, aprons, wadi: wadiRing, bed }, green = []; let owed = rand() * 0.4 + 0.3;
  const place = (region, share = planting) => { const free = cuts.length ? P.difference(hold(region), cuts) : hold(region); for (const r of rings(free, 2.5)) { owed += share; const soft = owed >= 1; if (soft) owed -= 1; (soft ? out.planting : out.gravel).push(r); if (soft) green.push(r); } };
  const swell = [0, 1.7, 3.1].map((p) => p + rand() * 6);
  for (const e of edges) {
    const pieces = Math.max(1, Math.round(e.len / clamp(e.len / 3, 9, 19))), deep = Math.min(bed, Math.max(0.9, e.depth - 1));
    for (let k = 0; k < pieces; k++) {
      const x0 = e.len * k / pieces, x1 = e.len * (k + 1) / pieces, inner = [], m = Math.max(4, Math.round((x1 - x0) / 1.6));
      for (let i = 0; i <= m; i++) { const x = x0 + (x1 - x0) * i / m, f = Math.min(1, x / 3, (e.len - x) / 3); inner.push(at(e, x, 0.35 + deep * (1 - 0.13 * f * (1 + Math.sin(swell[0] + x / 3.4))))); }
      place(one(P.ccw([at(e, x0, 0.35), at(e, x1, 0.35), ...inner.reverse()])));
    }
  }
  // 5. a narrow planted strip at the foot of the building, broken at the doors
  for (const s of footprint) { const r = P.ccw(s.outer); r.forEach((a, i) => { const b = r[(i + 1) % r.length], len = dist(a, b); if (len < 7) return; const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [d[1], -d[0]], q = (x, o) => [a[0] + d[0] * x + n[0] * o, a[1] + d[1] * x + n[1] * o]; const strip = one(P.ccw([q(0.8, 0.72), q(len - 0.8, 0.72), q(len - 0.8, 1.7), q(0.8, 1.7)])), clear = P.difference(P.intersect(strip, open), cuts); for (const z of rings(P.regionArea(clear) ? hold(clear) : [], 3)) (green.length * 1.1 < out.gravel.length + 2 ? (green.push(z), out.planting) : out.gravel).push(z); }); }

  // 6. garden rooms: what is left where the ground is at least a few metres deep, with soft corners
  const used = P.unionAll([...cuts.map((s) => [s]), ...[...out.planting, ...out.gravel].map(one)]), left = P.difference(hold(P.offset(open, -0.6)), P.offset(used, 0.35));
  const rooms = P.offset(P.offset(left, -2.1, 'round'), 1.9, 'round').filter((s) => P.shapeArea(s) > 22).sort((a, b) => P.shapeArea(b) - P.shapeArea(a));
  const total = P.regionArea(rooms); let grass = 0; out.rooms = [];
  for (const s of rooms) {
    // a room wrapped round a building is cut into four lengths, so each is one plain outline
    const c = P.regionCentroid([s]), b = P.bbox(s.outer), parts = s.holes?.length ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => P.intersect([s], P.rect(x < 0 ? b.x0 - 1 : c[0] + 0.6, y < 0 ? b.y0 - 1 : c[1] + 0.6, x < 0 ? c[0] - 0.6 : b.x1 + 1, y < 0 ? c[1] - 0.6 : b.y1 + 1))) : [s];
    for (const r of rings(parts, 12)) {
      const A = P.ringArea(r), asLawn = lawn > 0 && (grass === 0 || grass + A * 0.6 < (lawn + 0.25) * total); if (asLawn) grass += A;
      (asLawn ? out.lawn : out.gravel).push(r); out.rooms.push(r);
      // planting islands along the longer side of the room, never in its middle
      if (A > 70) { const box = P.mrr(r), dir = [Math.cos(box.angle), Math.sin(box.angle)], nor = [-dir[1], dir[0]], count = Math.min(5, Math.max(1, Math.round(box.w / 13))), flip = rand() < 0.5 ? 1 : -1;
        for (let i = 0; i < count; i++) { const f = ((i + 0.5) / count - 0.5) * box.w * 0.86, o = flip * (i % 2 ? -1 : 1) * box.d * 0.3, w = clamp(box.w / count * 0.3, 2, 5.5), h = clamp(box.d * 0.15, 1.1, 2.6), ring = Array.from({ length: 28 }, (_, k) => { const a = k * Math.PI / 14, q = 1 / Math.pow(Math.abs(Math.cos(a)) ** 3 + Math.abs(Math.sin(a)) ** 3, 1 / 3); const u = Math.cos(a) * w * q, v = Math.sin(a) * h * q; return [box.c[0] + dir[0] * (f + u) + nor[0] * (o + v), box.c[1] + dir[1] * (f + u) + nor[1] * (o + v)]; });
          for (const z of rings(P.intersect(one(ring), P.offset(one(r), -0.6)), 5)) out.planting.push(z); } }
    }
  }
  return out;
}
