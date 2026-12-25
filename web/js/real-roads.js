// The real roads round a site (from OpenStreetMap) as one drawn network: roads joined at junctions, pavements beside them,
// lane lines that stop before a junction, places for road names and a few cars. No page code: tested in Node.
// Only a picture of the surroundings: it changes no figure of the design.
import * as P from './poly.js';

const DRIVEN = 5;                                   // narrower than this is a path, not a road for cars
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const FAST = /^(motorway|trunk)/;

/** The parts of a line within `reach` of `at`. Imported roads can run on for kilometres. */
export function nearPart(pts, at, reach) {
  const out = []; let run = [];
  for (let i = 1; i < pts.length; i++) {
    if (P.segDist(at, pts[i - 1], pts[i]) > reach) { if (run.length > 1) out.push(run); run = []; continue; }
    // long segments are cut in pieces so that only the near ones stay
    const n = Math.max(1, Math.ceil(len(pts[i - 1], pts[i]) / 40));
    for (let k = 0; k < n; k++) {
      const q = (t) => [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t], a = q(k / n), b = q((k + 1) / n);
      if (P.segDist(at, a, b) > reach) { if (run.length > 1) out.push(run); run = []; continue; }
      if (!run.length) run.push(a); run.push(b);
    }
  }
  if (run.length > 1) out.push(run);
  return out;
}
/** Points every `step` metres along a line, with the direction there. */
function along(pts, step, from = step / 2) {
  const out = []; let next = from, d = 0;
  for (let i = 1; i < pts.length; i++) {
    const L = len(pts[i - 1], pts[i]); if (L < 1e-6) continue; const u = [(pts[i][0] - pts[i - 1][0]) / L, (pts[i][1] - pts[i - 1][1]) / L];
    while (next <= d + L) { const t = next - d; out.push({ p: [pts[i - 1][0] + u[0] * t, pts[i - 1][1] + u[1] * t], angle: Math.atan2(u[1], u[0]) }); next += step; }
    d += L;
  }
  return out;
}
const total = (pts) => pts.slice(1).reduce((t, p, i) => t + len(pts[i], p), 0);

/** Pieces of one street that meet end to end, joined to one line. */
function joined(list) {
  const left = list.map((p) => p.slice()), same = (a, b) => len(a, b) < 0.6, out = [];
  while (left.length) {
    let line = left.shift(), more = true;
    while (more) {
      more = false;
      for (let i = 0; i < left.length; i++) {
        const q = left[i], a = line[0], b = line[line.length - 1];
        if (same(b, q[0])) line = [...line, ...q.slice(1)]; else if (same(b, q[q.length - 1])) line = [...line, ...q.slice(0, -1).reverse()];
        else if (same(a, q[q.length - 1])) line = [...q.slice(0, -1), ...line]; else if (same(a, q[0])) line = [...q.slice(1).reverse(), ...line]; else continue;
        left.splice(i, 1); more = true; break;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * roads = site.context.roads, plot = region, at = [x, y] the middle of the plot.
 * Returns { road, walk, path (regions), dashes: [{p, angle}], labels: [{text, p, angle, size}], cars: [{x, y, angle}], count }.
 */
export function roadNetwork(roads, plot, at, { reach = 520, most = 26 } = {}) {
  const list = (roads || []).filter((r) => r?.pts?.length > 1).map((r) => ({ ...r, w: Number(r.width) || 7, parts: nearPart(r.pts, at, reach) })).filter((r) => r.parts.length);
  const cars = list.filter((r) => r.w >= DRIVEN && r.kind !== 'pedestrian'), feet = list.filter((r) => !cars.includes(r));
  const strips = (rs, more = 0) => { const R = rs.flatMap((r) => r.parts.flatMap((p) => P.strip(p, r.w + more))); return R.length ? P.unionAll(R.map((s) => [s])) : []; };
  // round joins at bends and junctions: a little out and back in
  const soft = (R) => (R.length ? P.offset(P.offset(R, 1.2), -1.2) : R);
  const road = P.difference(soft(strips(cars)), P.offset(plot, 0.02));
  const walked = strips(cars.filter((r) => !FAST.test(r.kind || '')), 5.2);
  const walk = walked.length ? P.difference(P.difference(walked, road), P.offset(plot, 0.02)) : [];
  const path = feet.length ? P.difference(P.difference(strips(feet), P.unionAll([road, walk].filter((R) => R.length))), P.offset(plot, 0.02)) : [];

  // junctions: where another road passes; no lane lines there
  for (const q of cars) { const b = P.bbox(q.parts.flat()), m = q.w / 2 + 3; q.box = [b.x0 - m, b.y0 - m, b.x1 + m, b.y1 + m]; }
  const cross = (r, p) => cars.some((q) => q !== r && p[0] > q.box[0] && p[0] < q.box[2] && p[1] > q.box[1] && p[1] < q.box[3] && q.name !== (r.name || null) && q.parts.some((l) => l.some((v, i) => i && P.segDist(p, l[i - 1], v) < q.w / 2 + 2.5)));
  const dashes = [];
  for (const r of cars) if (r.w >= 7) for (const l of r.parts) for (const d of along(l, 7)) if (dashes.length < 6000 && !cross(r, d.p)) dashes.push(d);

  // one name per street and about every 260 m, on the longest straight part, readable with north up
  const labels = [], named = new Map();
  for (const r of list) if (r.name) { const k = r.name.trim(); if (!named.has(k)) named.set(k, { w: 0, parts: [] }); const n = named.get(k); n.w = Math.max(n.w, r.w); n.parts.push(...r.parts); }
  for (const [text, n] of named) {
    let made = 0;
    for (const line of joined(n.parts).sort((a, b) => total(b) - total(a))) {
      const L = total(line), size = Math.max(4, Math.min(8, n.w * 0.7)), wide = text.length * size * 0.56; if (L < Math.min(wide, 40) || made >= 4) break;
      for (const d of along(line, Math.max(260, wide * 2), Math.min(L / 2, 130))) {
        if (made >= 4) break; let a = d.angle; if (Math.cos(a) < -1e-6 || (Math.abs(Math.cos(a)) < 1e-6 && Math.sin(a) < 0)) a += Math.PI;
        labels.push({ text, p: d.p, angle: a, size, far: len(d.p, at) }); made++;
      }
    }
  }
  labels.sort((a, b) => a.far - b.far);
  // a few cars near the plot, on the right-hand side
  const places = [];
  for (const r of cars) if (r.w >= 7) for (const l of r.parts) for (const [i, d] of along(l, 47, 23).entries()) if (len(d.p, at) < 260 && !cross(r, d.p)) { const back = i % 2 ? Math.PI : 0, a = d.angle + back; places.push({ x: d.p[0] + Math.sin(a) * r.w * 0.24, y: d.p[1] - Math.cos(a) * r.w * 0.24, angle: a, far: len(d.p, at) }); }
  places.sort((a, b) => a.far - b.far);
  return { road, walk, path, dashes, labels: labels.slice(0, 40), cars: places.slice(0, most), count: list.length };
}

/** How many of the neighbours have a height on the map; the others stand at an assumed one. */
export function heightsKnown(buildings) {
  const all = buildings || [], assumed = all.filter((b) => b.assumed).length;
  return { all: all.length, known: all.length - assumed, assumed };
}
