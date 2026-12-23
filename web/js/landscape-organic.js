// Organic landscape for early design: smooth (curved) outlines, meandering paths, naturalistic tree groves with a species
// mix, and a one-click concept generator (desert garden / oasis court / wadi park).
// Deterministic: the same seed gives the same layout, so a concept can be reproduced, compared and undone.
// Everything it makes is ordinary landscape data (zones with a simple ring, trees with x, y, canopy, species), so the
// figures, cost, 3D view, undo and saving work as for hand-drawn landscape. The plant data comes in as arguments
// (web/js/plants-uae.js); nothing here invents plant facts.
import * as P from './poly.js';
import { approach, edgeLayout, plotEdges } from './landscape-edges.js';
import { mainDoors } from './scene-doors.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Small seeded random generator (mulberry32). Returns a function giving numbers in [0, 1). */
export function rng(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Chaikin corner cutting. closed = ring, otherwise an open line whose two ends stay where they are. */
export function chaikin(pts, iterations = 3, closed = true) {
  let out = pts.map((p) => [p[0], p[1]]);
  for (let k = 0; k < iterations; k++) {
    const n = out.length, next = [];
    if (!closed) next.push(out[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = out[i], b = out[(i + 1) % n];
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) next.push(out[n - 1]);
    out = next;
  }
  return out;
}

/** A drawn outline with its corners rounded into curves. Falls back to the drawn outline if smoothing breaks it. */
export function smoothRing(ring, iterations = 3) {
  if (!Array.isArray(ring) || ring.length < 3) return ring;
  const s = chaikin(ring, iterations, true).map(([x, y]) => [r2(x), r2(y)]);
  return P.isSimple(s) && P.ringArea(s) >= 1 ? P.ccw(s) : P.ccw(ring);
}

/** An organic closed shape around a centre: uneven radius, then smoothed. */
export function blob(cx, cy, radius, rand, { points = 9, wobble = 0.28, stretch = 1, angle = 0 } = {}) {
  const raw = [];
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < points; i++) {
    const a = phase + (2 * Math.PI * i) / points;
    const r = radius * (1 - wobble + 2 * wobble * rand());
    const x = r * Math.cos(a) * stretch, y = r * Math.sin(a);
    raw.push([cx + x * Math.cos(angle) - y * Math.sin(angle), cy + x * Math.sin(angle) + y * Math.cos(angle)]);
  }
  return smoothRing(raw, 3);
}

/** A curving centre line through the clicked points: sideways drift between them, then smoothed. */
export function meanderLine(points, rand, { drift = 0.14, step = 14 } = {}) {
  const pts = (points || []).filter((p) => Array.isArray(p) && p.every(fin));
  if (pts.length < 2) return pts;
  const out = [pts[0]];
  let side = rand() < 0.5 ? 1 : -1;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = dist(a, b);
    const n = Math.max(1, Math.round(len / step));
    const nx = len ? -(b[1] - a[1]) / len : 0, ny = len ? (b[0] - a[0]) / len : 0;
    for (let k = 1; k < n; k++) {
      const f = k / n, off = side * drift * Math.min(len, step * 2) * (0.5 + rand() * 0.5);
      out.push([a[0] + (b[0] - a[0]) * f + nx * off, a[1] + (b[1] - a[1]) * f + ny * off]);
      side = -side;
    }
    out.push(b);
  }
  return chaikin(out, 3, false);
}

/** A path (or wadi) of the given width along a line, as one outline. meander=false keeps the drawn line. */
export function pathRing(points, width, rand, { meander = true, drift = 0.14 } = {}) {
  if (!fin(width) || width < 0.6 || width > 40) throw new Error('Path width must be 0.6–40 m.');
  const pts = (points || []).filter((p) => Array.isArray(p) && p.every(fin));
  if (pts.length < 2) throw new Error('Click at least two points for the path.');
  const line = meander ? meanderLine(pts, rand || rng(1), { drift }) : chaikin(pts, 2, false);
  const region = P.strip(line, width);
  const best = region.slice().sort((a, b) => P.shapeArea(b) - P.shapeArea(a))[0];
  if (!best || P.ringArea(best.outer) < 1) throw new Error('The path is too short.');
  return P.ccw(best.outer.map(([x, y]) => [r2(x), r2(y)]));
}

/** Pick an id from [[id, share], …] with a random number in [0, 1). */
export function pickFromMix(mix, u) {
  let acc = 0;
  for (const [id, share] of mix) { acc += share; if (u < acc) return id; }
  return mix.length ? mix[mix.length - 1][0] : null;
}

/**
 * Trees scattered naturally inside a region: uneven spacing, no two crowns closer than `overlap` of their sizes,
 * species from the mix, each crown 80–110% of the species' typical mature spread.
 * plants: {id: {canopy_m, …}}. Returns [{id, x, y, canopy, species}].
 */
export function scatterTrees(region, mix, plants, rand, { areaPerTree = 80, max = 400, overlap = 0.7, keepOut = [] } = {}) {
  const A = P.regionArea(region);
  if (!A || !mix?.length) return [];
  const want = Math.min(max, Math.max(1, Math.round(A / areaPerTree)));
  const bb = P.bbox(P.regionPts(region));
  const out = [];
  for (let tries = 0; out.length < want && tries < want * 40; tries++) {
    const p = [bb.x0 + rand() * bb.w, bb.y0 + rand() * bb.h];
    const species = pickFromMix(mix, rand());
    const base = plants[species]?.canopy_m;
    if (!fin(base)) continue;
    const canopy = r2(clamp(base * (0.8 + 0.3 * rand()), 1, 30));
    if (!P.inRegion(p, region) || keepOut.some((k) => P.inRegion(p, k))) continue;
    if (out.some((t) => Math.hypot(t.x - p[0], t.y - p[1]) < overlap * (t.canopy + canopy) / 2)) continue;
    out.push({ id: uid(), x: r2(p[0]), y: r2(p[1]), canopy, species });
  }
  return out;
}

/** Trees along both sides of a line (avenue), alternating sides, species from the mix. */
export function avenueTrees(line, spacing, offset, mix, plants, rand) {
  const out = [];
  let acc = spacing / 2, side = 1;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], len = dist(a, b);
    if (!len) continue;
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    while (acc <= len) {
      const f = acc / len, species = pickFromMix(mix, rand()), base = plants[species]?.canopy_m;
      if (fin(base)) out.push({ id: uid(), x: r2(a[0] + (b[0] - a[0]) * f + nx * offset * side), y: r2(a[1] + (b[1] - a[1]) * f + ny * offset * side), canopy: r2(clamp(base, 1, 30)), species });
      side = -side;
      acc += spacing;
    }
    acc -= len;
  }
  return out;
}

export const THEMES = {
  desert_garden: { label: 'Desert garden (lowest water)', lawn: 0, planting: 0.5, gravel: 0.5, wadi: true, water: false, areaPerTree: 110, pathWidth: 2.2, avenue: false,
    about: 'Native planting in gravel and sand, a dry wadi for drainage, no lawn.' },
  oasis_court: { label: 'Oasis court (shade and palms)', lawn: 0.22, planting: 0.6, gravel: 0.18, wadi: false, water: true, areaPerTree: 70, pathWidth: 3, avenue: true,
    about: 'A shaded court: palms along the paths, a small lawn and water feature at the centre, native planting around.' },
  wadi_park: { label: 'Wadi park (naturalistic)', lawn: 0.1, planting: 0.65, gravel: 0.25, wadi: true, water: false, areaPerTree: 75, pathWidth: 2.4, avenue: false,
    about: 'A planted wadi runs through the open space, with groves and winding paths beside it.' },
};

/**
 * Layout patterns, drawn from well-regarded residential communities (docs/COMMUNITY_PRECEDENTS.md has the sources).
 * A pattern arranges the space; the theme above decides the planting and surfaces.
 */
export const PATTERNS = {
  garden: { label: 'Garden (beds along the edges, paths to the doors)',
    about: 'Beds follow the plot edges, a walk runs round the building, and a straight path leads from the street to each main door.' },
  courtyard: { label: 'Courtyard commons (shared green with play)',
    about: 'A shared court at the heart of the site with a play area, a small plaza and a ring of shade trees; every building has a path to it. After the courts of Vauban (Freiburg), Bo01 (Malmö) and Culdesac (Tempe), where homes face a shared, semi-private green.' },
  paseo: { label: 'Paseo spine (shaded pedestrian avenue)',
    about: 'A tree-lined pedestrian avenue runs from the street through the site, with small plazas and a play area along it; side paths reach each building. After the narrow shaded paseos and central plaza of Culdesac (Tempe, Arizona).' },
};

/** The part of the design's own car ramp that is open to the sky between the plot edge and the building: a road, not a bed. */
function driveway(D, plot, fp) {
  const ramp = [...(D.parking?.layout?.ramp || []), ...(D.parking?.surface?.ramp || [])], line = plot.map((s) => s.outer);
  if (!ramp.length) return [];
  const seen = P.difference(P.intersect(P.offset(ramp, 0.3), plot), fp);
  return seen.filter((s) => line.some((r) => s.outer.some((p) => P.ringDist(p, r) < 1))).slice(0, 1);
}

const zone = (kind, ring, extra = {}) => ({ id: uid(), kind, ring, level: 'ground', organic: true, ...extra });

/**
 * One-click organic concept for the open ground of a design option.
 * D: design from computeDesign (plot, footprintRegion, masses). mixes / plants: from plants-uae.js.
 * pattern: a key of PATTERNS. streetPoint: a point on the street side of the plot (the paseo starts there).
 * Returns {zones, trees, theme, pattern, seed, notes}. Existing roof gardens are not touched (the caller keeps them).
 */
export function generateConcept(D, { theme = 'desert_garden', pattern = 'garden', seed = 1, mixes, plants, streetPoint = null } = {}) {
  const T = THEMES[theme];
  if (!T) throw new Error('Choose a landscape theme.');
  if (!PATTERNS[pattern]) throw new Error('Choose a layout pattern.');
  const mix = mixes?.[theme];
  if (!mix?.trees?.length) throw new Error('No species mix for this theme.');
  const byId = Array.isArray(plants) ? Object.fromEntries(plants.map((p) => [p.id, p])) : plants || {};
  const plot = D.plot || [];
  const fp = D.footprintRegion || [];
  const open = fp.length ? P.difference(plot, fp) : plot;
  const openA = P.regionArea(open);
  if (openA < 150) throw new Error('There is too little open ground for a landscape concept (under 150 m²).');
  const rand = rng(seed);
  const inner = P.offset(open, -1.2, 'round');
  // trunks: 1.3 m inside the boundary, 2.4 m from a building
  const treeGround = fp.length ? P.difference(P.offset(plot, -1.3), P.offset(fp, 2.4)) : P.offset(plot, -1.3);
  const scale = Math.sqrt(openA);
  const zones = [], notes = [];
  const inside = (p) => P.inRegion(p, inner);
  // the heart of the open space: its centroid, or (when a building stands there) the nearest roomy spot on open ground
  let centre = P.regionCentroid(inner.length ? inner : open);
  const roomy = P.offset(open, -Math.min(6, scale / 8), 'round');
  if (!P.inRegion(centre, roomy.length ? roomy : inner)) {
    const b0 = P.bbox(P.regionPts(open)), c0 = centre;
    let best = null, bd = Infinity;
    for (let i = 0; i < 400; i++) {
      const p = [b0.x0 + rand() * b0.w, b0.y0 + rand() * b0.h];
      if (!P.inRegion(p, roomy.length ? roomy : inner)) continue;
      const d = dist(p, c0);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) centre = best;
  }

  // 1. the base: beds along the edges, garden rooms where there is space, the way in to every door and the drive to the ramp
  const doors = mainDoors(D, streetPoint || [(plot[0].outer[0][0] + plot[0].outer[1][0]) / 2, (plot[0].outer[0][1] + plot[0].outer[1][1]) / 2]);
  const drive = driveway(D, plot, fp);
  const base = edgeLayout({ plot, footprint: fp, open, doors, drive, streetPoint, rand, walkWidth: T.pathWidth, lawn: T.lawn, planting: T.planting, wadi: T.wadi && scale > 25, wadiWidth: clamp(scale / 16, 2.2, 5) });
  for (const ring of base.gravel) zones.push(zone('gravel', ring));
  for (const ring of base.lawn) zones.push(zone('lawn', ring));
  for (const ring of base.planting) zones.push(zone('planting', ring, { mix: theme }));
  if (T.lawn > 0 && !base.lawn.length) notes.push('No room for a lawn at least 4 m across.');

  // 1b. courtyard commons: the shared court at the heart of the site (lawn, or a gravel court where the theme has no lawn)
  const courtR = pattern === 'courtyard' ? clamp(scale / 6.5, 6, 18) : 0;
  if (courtR) zones.push(zone(T.lawn > 0 ? 'lawn' : 'gravel', blob(centre[0], centre[1], courtR, rand, { wobble: 0.12, points: 11 }), { court: true }));

  // 2. wadi (dry stream bed / bioswale) along the longest side away from the street
  if (base.wadi) zones.push(zone('wadi', base.wadi, { mix: theme }));
  else if (T.wadi) notes.push('No room for a wadi on this plot.');
  for (const s of drive) if (!(s.holes || []).length && P.shapeArea(s) > 4) zones.push(zone('road', P.ccw(s.outer.map(([x, y]) => [r2(x), r2(y)])), { drive: true }));

  // 4. paths. garden: the walk round the building and straight ways in; other patterns: from the edge to the centre and on to each building
  const aprons = [], garden = pattern === 'garden';
  for (const x of garden ? [] : D.masses || []) {
    const shapes = x.m?.shapes || [];
    if (!shapes.length) continue;
    const c = P.regionCentroid(shapes), half = P.halfWidth(shapes) || 6;
    const d = dist(c, centre) || 1, u = [(centre[0] - c[0]) / d, (centre[1] - c[1]) / d];
    // step out of the building toward the centre until on open ground
    let p = null;
    for (let s = half; s < half + 40; s += 1.5) { const q = [c[0] + u[0] * s, c[1] + u[1] * s]; if (inside(q)) { p = [c[0] + u[0] * (s + 3), c[1] + u[1] * (s + 3)]; break; } }
    if (p && inside(p)) aprons.push(p);
  }
  const edge = (() => { // the plot boundary point nearest the centre, pulled 1.5 m inside: the entrance
    let best = null, bd = Infinity;
    for (const s of plot) for (let i = 0; i < s.outer.length; i++) {
      const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dd = dist(mid, centre);
      if (dd < bd) { bd = dd; best = mid; }
    }
    return best;
  })();
  const pathLines = [];
  const addPath = (pts) => {
    try {
      const line = meanderLine(pts, rng(seed + 31 + pathLines.length), { drift: 0.07 });
      zones.push(zone('paving', pathRing(pts, T.pathWidth, rng(seed + 31 + pathLines.length), { drift: 0.07 }), { path: true }));
      pathLines.push(line);
    } catch { /* too short: skip */ }
  };
  aprons.sort((a, b) => Math.atan2(a[1] - centre[1], a[0] - centre[0]) - Math.atan2(b[1] - centre[1], b[0] - centre[0]));
  let paseo = null;
  if (pattern === 'paseo') {
    // the avenue: from the street through the heart of the site and on to the far side of the open ground
    const start = Array.isArray(streetPoint) && streetPoint.every(fin) && dist(streetPoint, centre) > 6 ? streetPoint : edge;
    if (start && dist(start, centre) > 6) {
      const d0 = dist(start, centre), dir = [(centre[0] - start[0]) / d0, (centre[1] - start[1]) / d0];
      let far = centre;
      for (let st = 2; st < scale * 2; st += 2) { const q = [centre[0] + dir[0] * st, centre[1] + dir[1] * st]; if (!inside(q)) break; far = q; }
      const w = clamp(scale / 13, 4, 7), pts = dist(far, centre) > 4 ? [start, centre, far] : [start, centre];
      try {
        const line = meanderLine(pts, rng(seed + 5), { drift: 0.06 });
        zones.push(zone('paving', pathRing(pts, w, rng(seed + 5), { drift: 0.06 }), { path: true, paseo: true }));
        paseo = { line, w };
      } catch { /* too short */ }
    }
    if (!paseo) notes.push('No room for a paseo on this plot: a garden layout was used.');
  }
  if (garden) {
    for (const ring of base.round) zones.push(zone('paving', ring, { path: true, round: true }));
    for (const ring of base.walks) zones.push(zone('paving', ring, { path: true }));
    for (const ring of base.aprons) zones.push(zone('paving', ring, { apron: true }));
    for (const w of doors) { const e = approach(w, plotEdges(plot, streetPoint)); pathLines.push(e); }
  } else if (paseo) {
    const nearestOnLine = (p) => paseo.line.reduce((b, q) => (dist(p, q) < dist(p, b) ? q : b), paseo.line[0]);
    for (const a of aprons) { const n = nearestOnLine(a); if (dist(a, n) > paseo.w) addPath([n, a]); }
  } else {
    if (edge && dist(edge, centre) > 6) addPath([edge, centre]);
    for (const a of aprons) if (dist(a, centre) > 5) addPath([centre, a]);
  }
  for (const a of aprons) zones.push(zone('paving', blob(a[0], a[1], clamp(scale / 18, 3, 7), rand, { wobble: 0.15 }), { apron: true }));
  if (!aprons.length && !pathLines.length && !base.round.length) notes.push('No building entrance to connect: paths were not added.');

  // 4b. water feature beside the meeting point of the paths (oasis), drawn last so the paths do not cover it
  if (T.water && scale > 30) {
    const r = clamp(scale / 20, 2.5, 5.5), reach = r + T.pathWidth / 2 + 0.8;
    let spot = null;
    for (let k = 0; k < 12 && !spot; k++) {
      const a = rand() * Math.PI * 2, p = [centre[0] + Math.cos(a) * reach, centre[1] + Math.sin(a) * reach];
      const onPath = zones.some((z) => z.kind === 'paving' && P.inRing(p, z.ring));
      if (inside(p) && !onPath && P.inRegion(p, roomy.length ? P.offset(open, -r, 'round') : inner)) spot = p;
    }
    if (spot) zones.push(zone('water', blob(spot[0], spot[1], r, rand, { wobble: 0.18 })));
    else notes.push('No clear spot for the water feature.');
  }

  if (T.water && !zones.some((z) => z.kind === 'water') && base.rooms.length) {      // else in the largest garden room
    const c = P.centroid(base.rooms[0]), rr = clamp(scale / 24, 2, 4.5), ring = blob(c[0], c[1], rr, rand, { wobble: 0.08, stretch: 1.4 });
    if (P.inRing(c, base.rooms[0]) && P.regionArea(P.difference([{ outer: ring, holes: [] }], [{ outer: base.rooms[0], holes: [] }])) < 2) { zones.push(zone('water', ring)); notes.splice(notes.indexOf('No clear spot for the water feature.'), 1); }
  }

  // 4c. places to stay: a play area and a small plaza (courtyard), or plazas and a play area along the avenue (paseo)
  const clearSpot = (p, r) => inside(p) && P.inRegion(p, P.offset(open, -Math.min(r, 3), 'round')) && !zones.some((z) => (z.kind === 'water' || z.path) && P.inRing(p, z.ring));
  const around = (c, d, r) => { const a0 = rand() * Math.PI * 2; for (let k = 0; k < 16; k++) { const a = a0 + (k * Math.PI) / 8, p = [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d]; if (clearSpot(p, r)) return p; } return null; };
  const playR = clamp(scale / 15, 3.5, 7);
  if (courtR) {
    const play = around(centre, courtR * 0.5, playR);
    if (play) zones.push(zone('play', blob(play[0], play[1], playR, rand, { wobble: 0.14 }), { commons: true })); else notes.push('No clear spot for the play area in the court.');
    const seat = around(centre, courtR * 0.55, 3);
    if (seat && (!play || dist(seat, play) > playR + 3)) zones.push(zone('paving', blob(seat[0], seat[1], clamp(scale / 22, 2.5, 4.5), rand, { wobble: 0.12 }), { plaza: true }));
  }
  if (paseo) {
    const L = paseo.line, at = (f) => L[Math.min(L.length - 1, Math.round(f * (L.length - 1)))];
    for (const f of [0.3, 0.7]) { const p = at(f); zones.push(zone('paving', blob(p[0], p[1], paseo.w * 1.15, rand, { wobble: 0.1 }), { plaza: true })); }
    const play = around(at(0.5), paseo.w / 2 + playR + 1, playR);
    if (play) zones.push(zone('play', blob(play[0], play[1], playR, rand, { wobble: 0.14 }), { commons: true })); else notes.push('No clear spot for a play area beside the paseo.');
  }

  // 5. trees: groves in the planting beds and along the wadi, an avenue along the paths (oasis); never on paving or water
  const ringRegion = (z) => [{ outer: z.ring, holes: [] }];
  const hardRegions = zones.filter((z) => ['paving', 'water', 'play', 'road'].includes(z.kind)).map(ringRegion);
  const keepOut = hardRegions.length ? [P.unionAll(hardRegions)] : [];
  let trees = [];
  const plantingRegion = zones.filter((z) => z.kind === 'planting' || z.kind === 'wadi').map(ringRegion);
  if (plantingRegion.length) {
    const grove = P.intersect(P.unionAll(plantingRegion), treeGround);
    trees = scatterTrees(grove, mix.trees, byId, rand, { areaPerTree: T.areaPerTree, keepOut });
  }
  // an even rhythm of trees in the beds along the edges, whichever surface they stand in
  const inBeds = [...base.planting, ...base.gravel];
  for (const e of plotEdges(plot, streetPoint)) {
    const step = clamp(e.len / Math.max(1, Math.round(e.len / 8.5)), 6, 11);
    for (let x = step * (0.4 + 0.2 * rand()); x < e.len - 1.5; x += step) {
      const o = Math.max(1.4, 0.35 + base.bed / 2), p = [e.a[0] + e.d[0] * x + e.n[0] * o, e.a[1] + e.d[1] * x + e.n[1] * o], species = pickFromMix(mix.trees, rand()), full = byId[species]?.canopy_m;
      if (!fin(full) || !P.inRegion(p, treeGround) || keepOut.some((k) => P.inRegion(p, k)) || !inBeds.some((r) => P.inRing(p, r))) continue;
      const canopy = r2(clamp(full * (0.8 + 0.3 * rand()), 1, 30));
      if (!trees.some((t) => Math.hypot(t.x - p[0], t.y - p[1]) < 0.6 * (t.canopy + canopy) / 2)) trees.push({ id: uid(), x: r2(p[0]), y: r2(p[1]), canopy, species });
    }
  }
  if (T.avenue) {
    const palms = mix.trees.filter(([id]) => byId[id]?.form === 'palm');
    const avenueMix = palms.length ? palms.map(([id, s]) => [id, s / palms.reduce((t, x) => t + x[1], 0)]) : mix.trees;
    for (const line of pathLines) {
      for (const t of avenueTrees(line, 8, T.pathWidth / 2 + 1.8, avenueMix, byId, rand)) {
        if (!P.inRegion([t.x, t.y], treeGround) || keepOut.some((k) => P.inRegion([t.x, t.y], k))) continue;
        if (trees.some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 0.6 * (o.canopy + t.canopy) / 2)) continue;
        trees.push(t);
      }
    }
  }
  // shade where people walk and stay: both sides of the paseo, and a ring around the court
  const shadeMix = (() => { const t = mix.trees.filter(([id]) => byId[id]?.form === 'tree'); const sum = t.reduce((a, x) => a + x[1], 0); return t.length ? t.map(([id, sh]) => [id, sh / sum]) : mix.trees; })();
  const tryTree = (t) => {
    if (!P.inRegion([t.x, t.y], treeGround) || keepOut.some((k) => P.inRegion([t.x, t.y], k))) return;
    const close = trees.findIndex((o) => Math.hypot(o.x - t.x, o.y - t.y) < 0.6 * (o.canopy + t.canopy) / 2);
    if (close >= 0) { if (trees[close].shade) return; trees.splice(close, 1); } // a shade tree takes the place of a grove tree
    trees.push({ ...t, shade: true });
  };
  if (paseo) {
    const off = paseo.w / 2 + 1.3;
    for (const side of [1, -1]) {
      let acc = 3.5;
      for (let i = 1; i < paseo.line.length; i++) {
        const a = paseo.line[i - 1], b = paseo.line[i], len = dist(a, b);
        if (!len) continue;
        const nx = (-(b[1] - a[1]) / len) * side, ny = ((b[0] - a[0]) / len) * side;
        while (acc <= len) {
          const f = acc / len, species = pickFromMix(shadeMix, rand()), base = byId[species]?.canopy_m;
          if (fin(base)) tryTree({ id: uid(), x: r2(a[0] + (b[0] - a[0]) * f + nx * off), y: r2(a[1] + (b[1] - a[1]) * f + ny * off), canopy: r2(clamp(base, 1, 30)), species });
          acc += 7;
        }
        acc -= len;
      }
    }
  }
  if (courtR) {
    const n = Math.max(6, Math.round((2 * Math.PI * (courtR + 1.5)) / 7));
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n, species = pickFromMix(shadeMix, rand()), base = byId[species]?.canopy_m;
      if (fin(base)) tryTree({ id: uid(), x: r2(centre[0] + Math.cos(a) * (courtR + 1.5)), y: r2(centre[1] + Math.sin(a) * (courtR + 1.5)), canopy: r2(clamp(base, 1, 30)), species });
    }
  }
  if (!trees.length) notes.push('No room for trees clear of the buildings and the boundary.');
  return { zones, trees, theme, pattern: paseo || pattern !== 'paseo' ? pattern : 'garden', seed, notes };
}
