// Pedestrian pavement designed from the 3D model of a design option.
// Reads what is already modelled: building footprints, the ground-floor doors on the outer facades, the plot's street
// frontage and the surface car park. From that it lays out a sidewalk along the street, a walking route from every
// entrance to the street (around the buildings, never through them), shortcuts between buildings, a route to the car
// park and a threshold apron at each door.
// Deterministic geometry: shortest routes on a visibility graph around the building footprints. Widths are the
// designer's own inputs; nothing here is an authority rule.
import * as P from './poly.js';
import { doorAccessState } from './door-access.js';
import { detailsOf } from './parametric.js';
import { avenueTrees, rng } from './landscape-organic.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lineLength = (pts) => pts.slice(1).reduce((t, p, i) => t + dist(pts[i], p), 0);
const along = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

export const PED_DEFAULTS = { main: 3, secondary: 1.8, style: 'soft' };

/** Round each corner of a line with a curve that starts and ends `r` metres from the corner (less on short legs). */
export function fillet(pts, r = 2) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], v = pts[i], b = pts[i + 1], la = dist(a, v), lb = dist(v, b);
    const ra = Math.min(r, la / 2), rb = Math.min(r, lb / 2);
    if (ra < 0.05 || rb < 0.05) { out.push(v); continue; }
    const p = along(v, a, ra / la), q = along(v, b, rb / lb);
    for (let k = 0; k <= 4; k++) { // quadratic curve p → v → q
      const t = k / 4, u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * v[0] + t * t * q[0], u * u * p[1] + 2 * u * t * v[1] + t * t * q[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Points every `step` metres along a line (both ends included). */
export function samples(pts, step = 1) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const len = dist(pts[i - 1], pts[i]), n = Math.max(1, Math.ceil(len / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(along(pts[i - 1], pts[i], k / n));
  }
  return out;
}

/**
 * The entrances of every building, from the model: ground-floor doors on outer facades. A building with no such door
 * gets an assumed entrance on the side nearest the street (flagged, so the designer knows to model the door).
 * Returns [{massId, building, doorId, label, at:[x,y] on the facade, out:[nx,ny], width, main, assumed}].
 */
export function entrances(D, streetPoint) {
  const out = [];
  for (const x of D.masses || []) {
    const m = x.m, name = m.name || 'Building';
    let doors = [];
    try {
      const st = doorAccessState(m), wall = detailsOf(m).wall || 0;
      doors = st.doors.filter((d) => d.floor === 0 && d.external).map((d) => {
        const n = [-d.inward[0], -d.inward[1]];
        return { doorId: d.id, at: [d.point[0] + n[0] * (wall + 0.02), d.point[1] + n[1] * (wall + 0.02)], out: n, width: d.width };
      });
    } catch { doors = []; }
    if (doors.length) {
      const mainId = doors.some((d) => d.doorId === m.entryDoorId) ? m.entryDoorId
        : doors.slice().sort((a, b) => dist(a.at, streetPoint) - dist(b.at, streetPoint))[0].doorId;
      doors.forEach((d, i) => out.push({ massId: m.id, building: name, ...d, label: `Door ${i + 1}`, main: d.doorId === mainId, assumed: false }));
      continue;
    }
    // no door modelled: the footprint point nearest the street, facing away from the building's centre
    let best = null, bd = Infinity;
    for (const s of m.shapes || []) for (let i = 0; i < s.outer.length; i++) {
      const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], mid = along(a, b, 0.5), d = dist(mid, streetPoint);
      if (d < bd) { bd = d; const len = dist(a, b) || 1; best = { mid, n: [(b[1] - a[1]) / len, -(b[0] - a[0]) / len] }; }
    }
    if (!best) continue;
    const c = P.regionCentroid(m.shapes);
    if ((best.mid[0] - c[0]) * best.n[0] + (best.mid[1] - c[1]) * best.n[1] < 0) best.n = [-best.n[0], -best.n[1]];
    out.push({ massId: m.id, building: name, doorId: null, at: best.mid, out: best.n, width: 1.8, label: 'Entrance (assumed)', main: true, assumed: true });
  }
  return out;
}

/** Shortest paths from one node over a graph given as an adjacency list [[j, w], …]. */
function dijkstra(adj, from) {
  const n = adj.length, d = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  d[from] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || d[u] === Infinity) break;
    done[u] = true;
    for (const [v, w] of adj[u]) if (d[u] + w < d[v]) { d[v] = d[u] + w; prev[v] = u; }
  }
  return { d, prev };
}
const pathTo = (prev, to) => { const out = []; for (let v = to; v >= 0; v = prev[v]) out.unshift(v); return out; };

/**
 * Design the pedestrian pavement of a design option from its 3D model.
 * project.site.plot / frontEdges: the plot and its street sides. D: computeDesign result.
 * Returns {zones, routes, sidewalks, blocked, issues, settings}.
 */
export function designPavement(project, D, opts = {}) {
  const main = fin(opts.main) ? opts.main : PED_DEFAULTS.main, secondary = fin(opts.secondary) ? opts.secondary : PED_DEFAULTS.secondary;
  const style = opts.style === 'direct' ? 'direct' : 'soft';
  if (main < 1.2 || main > 12 || secondary < 1.2 || secondary > 12) throw new Error('Path widths must be 1.2–12 m.');
  if (secondary > main) throw new Error('The secondary width cannot be more than the main width.');
  const plot = D.plot || [];
  const ring = P.ccw(project?.site?.plot || plot[0]?.outer || []);
  if (ring.length < 3 || !(D.masses || []).length) throw new Error('The design needs a plot and at least one building.');
  const fp = D.footprintRegion || [];
  const parking = (D.parking?.surface?.region || []).filter((s) => P.shapeArea(s) > 1);
  const issues = [];

  // 1. street frontage → sidewalk centre lines just inside the plot
  let fronts = (project?.site?.frontEdges || []).filter((i) => Number.isInteger(i) && i >= 0 && i < ring.length);
  if (!fronts.length) { fronts = [0]; issues.push('No street side is set on the plot: the first plot edge was used as the street.'); }
  const sidewalks = [];
  for (const i of fronts) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = dist(a, b);
    if (len < main + 2) continue;
    const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], off = main / 2 + 0.2, trim = Math.min(1, len / 10);
    const p = along(a, b, trim / len), q = along(a, b, 1 - trim / len);
    sidewalks.push({ edge: i, line: [[p[0] + n[0] * off, p[1] + n[1] * off], [q[0] + n[0] * off, q[1] + n[1] * off]] });
  }
  if (!sidewalks.length) throw new Error('The street side of the plot is too short for a sidewalk.');
  const streetMid = along(sidewalks[0].line[0], sidewalks[0].line[1], 0.5);

  // 2. where people can walk: inside the plot, clear of the buildings and off the car park
  const clear = main / 2 + 0.5;
  const solid = parking.length ? P.union(fp, parking) : fp;
  const blockedRegion = solid.length ? P.offset(solid, clear, 'miter') : [];
  const inPlot = P.offset(plot, -(secondary / 2), 'miter');
  const free = (p) => P.inRegion(p, inPlot) && !P.inRegion(p, blockedRegion);
  const segFree = (a, b) => samples([a, b], 0.6).every(free);

  // 3. graph nodes: sidewalk points, corners around the buildings, one point in front of each entrance
  const nodes = [], streetIdx = [];
  for (const s of sidewalks) for (const p of samples(s.line, 4)) if (free(p)) { streetIdx.push(nodes.length); nodes.push(p); }
  if (!streetIdx.length) throw new Error('The sidewalk is blocked along the whole street side (a building or the car park stands on it).');
  // curved routes turn a little further out, so the rounded corner keeps its distance from the building
  const corners = solid.length ? P.offset(solid, clear + (style === 'soft' ? 0.9 : 0.2), 'miter') : [];
  for (const s of corners) for (const p of [s.outer, ...(s.holes || [])].flat()) if (free(p)) nodes.push(p);
  const ents = entrances(D, streetMid);
  const blocked = [];
  for (const e of ents) {
    e.node = -1;
    for (let step = clear + 0.4; step <= clear + 6; step += 0.8) {
      const s = [e.at[0] + e.out[0] * step, e.at[1] + e.out[1] * step];
      if (free(s)) { e.node = nodes.length; e.stub = s; nodes.push(s); break; }
    }
    if (e.node < 0) blocked.push({ massId: e.massId, building: e.building, label: e.label, reason: 'No clear ground in front of this entrance (another building, the car park or the boundary is too close).' });
  }
  const parkIdx = [];
  if (parking.length) for (const s of P.offset(parking, clear + 0.2, 'miter')) for (const p of samples([...s.outer, s.outer[0]], 6)) if (free(p)) { parkIdx.push(nodes.length); nodes.push(p); }

  // 4. visibility graph and shortest routes
  const N = nodes.length, adj = Array.from({ length: N }, () => []);
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const w = dist(nodes[i], nodes[j]);
    if (w > 0.05 && segFree(nodes[i], nodes[j])) { adj[i].push([j, w]); adj[j].push([i, w]); }
  }
  const routes = [];
  const soften = (pts) => {
    if (style !== 'soft' || pts.length < 3) return pts;
    const s = fillet(pts, 2);
    return samples(s, 0.6).every(free) ? s : pts;
  };
  const addRoute = (kind, e, idxPath, width, extra = {}) => {
    const core = soften(idxPath.map((i) => nodes[i]));
    const pts = (e ? [e.at, ...core] : core).map(([x, y]) => [r2(x), r2(y)]);
    const end = pts[pts.length - 1];
    routes.push({ id: uid(), kind, massId: e?.massId ?? null, building: e?.building ?? '', door: e?.label ?? '', doorId: e?.doorId ?? null, assumed: !!e?.assumed,
      width, length: r2(lineLength(pts)), straight: r2(dist(pts[0], end)), points: pts, ...extra });
  };
  const sp = new Map(); // shortest-path trees from each entrance node
  for (const e of ents) {
    if (e.node < 0) continue;
    const t = dijkstra(adj, e.node);
    sp.set(e, t);
    const target = streetIdx.slice().sort((a, b) => t.d[a] - t.d[b])[0];
    if (target == null || t.d[target] === Infinity) { blocked.push({ massId: e.massId, building: e.building, label: e.label, reason: 'No walkable way from this entrance to the street.' }); e.node = -1; continue; }
    e.toStreet = t.d[target];
    addRoute('street', e, pathTo(t.prev, target), e.main ? main : secondary);
  }
  // shortcuts between buildings (main entrances) where walking via the street would be clearly longer
  const mains = ents.filter((e) => e.main && e.node >= 0);
  const linked = new Set();
  for (let i = 0; i < mains.length; i++) {
    let best = null;
    for (let j = 0; j < mains.length; j++) {
      if (i === j) continue;
      const d = sp.get(mains[i]).d[mains[j].node];
      if (d < Infinity && (!best || d < best.d)) best = { j, d };
    }
    if (!best) continue;
    const key = [i, best.j].sort().join('-');
    if (linked.has(key) || best.d > 0.75 * (mains[i].toStreet + mains[best.j].toStreet)) continue;
    linked.add(key);
    addRoute('link', mains[i], pathTo(sp.get(mains[i]).prev, mains[best.j].node), secondary, { toBuilding: mains[best.j].building });
  }
  // car park → the nearest main entrance of each building
  if (parkIdx.length) for (const e of mains) {
    const t = sp.get(e), target = parkIdx.slice().sort((a, b) => t.d[a] - t.d[b])[0];
    if (target != null && t.d[target] < Infinity) addRoute('parking', e, pathTo(t.prev, target), secondary);
    else issues.push(`${e.building}: no walkable way to the surface car park.`);
  }

  // 5. pavement outlines: sidewalk first, routes over it, aprons on top
  const zones = [];
  const zone = (ring, extra) => zones.push({ id: uid(), kind: 'paving', level: 'ground', ped: true, path: true, ring: P.ccw(ring.map(([x, y]) => [r2(x), r2(y)])), ...extra });
  const stripRing = (pts, w) => { const best = P.strip(pts, w).sort((a, b) => P.shapeArea(b) - P.shapeArea(a))[0]; return best && P.ringArea(best.outer) >= 1 ? best.outer : null; };
  for (const s of sidewalks) { const r = stripRing(s.line, main); if (r) zone(r, { role: 'sidewalk' }); s.length = r2(lineLength(s.line)); }
  for (const r of routes) { const g = stripRing(r.points, r.width); if (g) zone(g, { role: r.kind, routeId: r.id }); }
  for (const e of ents) {
    if (e.node < 0) continue;
    const w = Math.max(2.4, (e.width || 1.2) + 1.6), d = Math.max(2, clear + 0.6);
    const c = [e.at[0] + e.out[0] * (d / 2), e.at[1] + e.out[1] * (d / 2)];
    zone(P.orientedRect(c, w, d, Math.atan2(e.out[1], e.out[0]) + Math.PI / 2).outer, { role: 'apron', massId: e.massId });
  }
  if (ents.some((e) => e.assumed)) issues.push(`${ents.filter((e) => e.assumed).length} building(s) have no ground-floor door on an outer facade: an entrance facing the street was assumed. Add the door to the building to fix its position.`);
  return {
    zones, issues, blocked,
    routes, sidewalks: sidewalks.map((s) => ({ edge: s.edge, length: s.length, line: s.line.map(([x, y]) => [r2(x), r2(y)]) })),
    settings: { main, secondary, style }, entrances: ents.length, connected: ents.filter((e) => e.node >= 0).length,
  };
}

/** Put a design into the landscape of an option: replaces the earlier pedestrian pavement, keeps everything else. */
export function applyPavement(L, design) {
  L.zones = [...(L.zones || []).filter((z) => !z.ped), ...design.zones];
  L.pedestrian = { settings: design.settings, routes: design.routes, sidewalks: design.sidewalks, blocked: design.blocked, issues: design.issues,
    entrances: design.entrances, connected: design.connected };
  return L;
}
export function clearPavement(L) {
  L.zones = (L.zones || []).filter((z) => !z.ped);
  L.trees = (L.trees || []).filter((t) => !t.ped);
  delete L.pedestrian;
  return L;
}

/**
 * Figures for the stored pedestrian pavement against the current model: lengths, walking distances, shade from the
 * tree canopy, and whether the buildings have moved onto a route since it was designed.
 */
export function pedestrianFigures(L, D, canopyRegion) {
  const ped = L?.pedestrian;
  if (!ped) return null;
  const fp = D.footprintRegion || [];
  const core = fp.length ? P.offset(fp, -0.3) : []; // well inside a building, not just touching its wall
  const lines = [...(ped.routes || []).map((r) => r.points), ...(ped.sidewalks || []).map((s) => s.line)];
  let total = 0, shaded = 0, count = 0, stale = 0;
  for (const line of lines) {
    total += lineLength(line);
    const pts = samples(line, 1);
    for (let i = 0; i < pts.length; i++) {
      count++;
      if (canopyRegion?.length && P.inRegion(pts[i], canopyRegion)) shaded++;
      if (i > 2 && core.length && P.inRegion(pts[i], core)) stale++; // the first metres are the door threshold
    }
  }
  const street = (ped.routes || []).filter((r) => r.kind === 'street');
  const worst = street.reduce((m, r) => (r.length > (m?.length ?? -1) ? r : m), null);
  const issues = [...(ped.issues || [])];
  if (stale) issues.push('A building now stands on a pedestrian route: design the pavement again.');
  for (const b of ped.blocked || []) issues.push(`${b.building}, ${b.label}: ${b.reason}`);
  return {
    settings: ped.settings, routes: ped.routes || [], sidewalks: ped.sidewalks || [], blocked: ped.blocked || [],
    entrances: ped.entrances || 0, connected: ped.connected || 0,
    length: total, routeLength: (ped.routes || []).reduce((t, r) => t + r.length, 0), sidewalkLength: (ped.sidewalks || []).reduce((t, s) => t + (s.length || 0), 0),
    shadedPct: count ? (100 * shaded) / count : 0, worstWalk: worst ? worst.length : null, worstRoute: worst,
    stale: stale > 0, issues,
  };
}

/** Shade trees beside the routes and the sidewalk: one species, alternating sides, clear of paving and buildings. */
export function shadeTrees(L, D, { species, spacing = 8, plants } = {}) {
  const ped = L?.pedestrian;
  if (!ped) throw new Error('Design the pedestrian pavement first.');
  const byId = Array.isArray(plants) ? Object.fromEntries(plants.map((p) => [p.id, p])) : plants || {};
  const plant = byId[species];
  if (!plant || !['tree', 'palm'].includes(plant.form)) throw new Error('Choose a tree or palm species for the shade trees.');
  if (!fin(spacing) || spacing < 3 || spacing > 40) throw new Error('Tree spacing must be 3–40 m.');
  const open = (D.footprintRegion || []).length ? P.difference(D.plot, D.footprintRegion) : D.plot;
  const ground = P.offset(open, -1.5, 'round');
  const paved = (L.zones || []).filter((z) => ['paving', 'road', 'water', 'pool', 'play'].includes(z.kind) && z.level !== 'roof').map((z) => [{ outer: z.ring, holes: [] }]);
  const parking = D.parking?.surface?.region || [];
  const keep = (L.trees || []).filter((t) => !t.ped);
  const out = [];
  const rand = rng(7);
  const lines = [...ped.routes.map((r) => ({ pts: r.points, w: r.width })), ...ped.sidewalks.map((s) => ({ pts: s.line, w: ped.settings.main }))];
  for (const { pts, w } of lines) {
    for (const t of avenueTrees(pts, spacing, w / 2 + 0.6, [[species, 1]], byId, rand)  /* trunk in a tree pit at the path edge, so the crown reaches over the path */) {
      const p = [t.x, t.y];
      if (!P.inRegion(p, ground) || paved.some((k) => P.inRegion(p, k)) || (parking.length && P.inRegion(p, parking))) continue;
      if ([...keep, ...out].some((o) => Math.hypot(o.x - t.x, o.y - t.y) < 0.55 * ((o.canopy || 6) + t.canopy) / 2)) continue;
      out.push({ ...t, ped: true });
    }
  }
  return out;
}
