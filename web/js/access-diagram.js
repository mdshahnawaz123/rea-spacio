// T-067 Part B: Access diagram sheet: entrances, stair and lift cores, walking routes from the plot edge to each entrance,
// car entry, basement ramp and planted areas. Everything is read from the finished design (D); nothing is guessed silently.
import * as P from './poly.js';
import { mainEntrance } from './door-access.js';
import { shortestWalks } from './shortest-walks.js';

const CLEAR = 0.9;                 // free distance kept from walls (m)
const MOST = 14000;                // grid points at most, so that a large master plan stays quick

/** Shortest walks from the road edges of the plot to every entrance, round the buildings. Returns one route (or null) per entrance. */
export function entranceRoutes(site, plot, buildings, entrances) {
  if (!plot?.length || !entrances.length) return entrances.map(() => null);
  const bb = P.bbox(P.regionPts(plot)), W = bb.x1 - bb.x0, Hh = bb.y1 - bb.y0;
  const step = Math.max(1, Math.sqrt((W * Hh) / MOST)), nx = Math.floor(W / step) + 1, ny = Math.floor(Hh / step) + 1;
  const near = buildings.length ? P.offset(P.unionAll([buildings]), CLEAR) : [];
  const boxes = near.map((s) => ({ s, b: P.bbox(s.outer) }));
  const blocked = (p) => boxes.some(({ s, b }) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1 && P.inShape(p, s));
  const at = (i, j) => [bb.x0 + i * step, bb.y0 + j * step], id = new Int32Array(nx * ny).fill(-1), pts = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = at(i, j);
    if ((P.inRegion(p, plot) || Math.min(...plot.map((s) => P.ringDist(p, s.outer))) < 1e-6) && !blocked(p)) { id[j * nx + i] = pts.length; pts.push({ p, i, j }); }
  }
  if (!pts.length) return entrances.map(() => null);
  const adj = pts.map(({ i, j }) => {
    const out = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if ((!a && !b) || i + a < 0 || j + b < 0 || i + a >= nx || j + b >= ny) continue;
      const k = id[(j + b) * nx + i + a];
      if (k < 0 || (a && b && (id[j * nx + i + a] < 0 || id[(j + b) * nx + i] < 0))) continue;
      out.push([k, Math.hypot(a, b) * step]);
    }
    return out;
  });
  const ring = Array.isArray(site?.plot?.[0]) ? site.plot : plot[0].outer, n = ring.length;
  const roads = (site?.frontEdges?.length ? site.frontEdges : ring.map((_, k) => k)).map((k) => [ring[k % n], ring[(k + 1) % n]]);
  const foot = (p, [a, b]) => { const u = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2 || 1))); return [a[0] + u[0] * t, a[1] + u[1] * t]; };
  const start = (p) => roads.map((e) => foot(p, e)).sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]))[0];
  const dist = pts.map(({ p }) => { const q = start(p), d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d <= 1.5 * step ? d : Infinity; });
  shortestWalks(adj, dist);
  const free = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(L / 0.4)); for (let k = 1; k < m; k++) { const q = [a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]; if (blocked(q) || !P.inRegion(q, plot)) return false; } return true; };
  return entrances.map((e) => {
    let best = -1, least = Infinity;
    pts.forEach(({ p }, k) => { const d = Math.hypot(p[0] - e[0], p[1] - e[1]); if (d <= CLEAR + 2 * step && dist[k] + d < least) { least = dist[k] + d; best = k; } });
    if (best < 0) return null;
    const line = [e, pts[best].p];
    for (let k = best, guard = pts.length; guard-- > 0;) {
      const next = adj[k].filter(([v, w]) => Math.abs(dist[v] + w - dist[k]) < 1e-6)[0];
      if (!next) break;
      k = next[0]; line.push(pts[k].p);
    }
    line.push(start(line.at(-1)));
    // pull the line straight where the way is free; the first step leaves the door
    const out = [line[0], line[1]];
    for (let k = 1; k < line.length - 1;) { let far = k + 1; for (let v = line.length - 1; v > k + 1; v--) if (free(line[k], line[v])) { far = v; break; } out.push(line[far]); k = far; }
    return out.reverse();
  });
}

export function buildAccessDiagram(project, D) {
  const site = project?.site, plot = D?.plot || [], entrances = [], cores = [];
  for (const x of D?.masses || []) {
    const m = x.m || x;
    if (!m?.shapes?.length || !(m.shapes[0].outer?.length >= 3)) continue;
    const L = x.floorData?.[0]?.layout || x.layout;
    for (const c of L?.cores || []) if (c?.outer?.length >= 3) cores.push(c);
    if ((m.base || 0) > 0.1) continue;                       // a part standing on another building has no door on the ground
    const way = mainEntrance(x, site);
    if (way) entrances.push({ massId: m.id, name: m.name || m.id || 'Entrance', p: way.point, assumed: way.assumed });
  }
  const ground = (D?.masses || []).map((x) => x.m || x).filter((m) => m?.shapes && !((m.base || 0) > 2.5)).flatMap((m) => m.shapes);
  const PK = D?.parking || {}, hasBasement = Number(PK.basements) > 0 && Number.isFinite(Number(PK.basements));
  const ramp = hasBasement ? (PK.layout?.ramp || []) : [], openRamp = ramp.length ? P.difference(ramp, ground) : [];     // nobody walks over the open car ramp
  const found = entranceRoutes(site, plot, [...ground, ...openRamp], entrances.map((e) => e.p));
  const walkRoutes = [], noRoute = [];
  entrances.forEach((e, i) => (found[i] ? walkRoutes.push({ massId: e.massId, pts: found[i] }) : noRoute.push(e.massId)));

  const manualWalks = (D?.parking?.surfaceLots || []).map((l) => l.layout?.pedestrian?.points).filter((p) => p?.length >= 2);
  const entry = PK.surface?.entry || PK.layout?.entry || null, road = entry?.points || (Array.isArray(entry) ? entry : null);
  const carEntry = Array.isArray(road?.[0]) ? road[0] : null;
  const planted = (D?.landscape?.zones || []).filter((z) => z.level !== 'roof' && (z.kind === 'planting' || z.kind === 'lawn')).flatMap((z) => z.region || []);
  return { entrances, cores, walkRoutes, noRoute, manualWalks, carEntry, hasBasement, hasRamp: ramp.length > 0, ramp, planted };
}
