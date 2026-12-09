// Accessible route screen (concept stage): from each accessible parking bay to a building entrance, and a lift to
// every floor with homes.
//
// For every accessible bay's side aisle in a surface car park, the route is the straight line to the nearest
// entrance: a facade door on the ground floor when the building has doors drawn, else the nearest point of the
// building's outline (reported as such, because the real entrance is not drawn). The line is given the clear width of
// the accessible side aisle set in Parking and checked like the manual pedestrian route: it must not cross another
// building or parked bays, and crossing a driving aisle needs a protected crossing (dropped kerbs, markings).
// A straight line is the shortest possible route, so a route that fails here fails on site too; one that passes still
// needs gradients, kerbs, surfaces and the authority's accessibility code checked. No distance limit is asserted:
// none is configured in the rule sets.
import * as P from './poly.js';
import { buildingParts } from './parametric.js';

function nearestOnRing(p, r) {
  let best = null, bd = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    const q = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return { point: best, dist: bd };
}

function entrances(D) {
  const out = [];
  for (const x of D.masses || []) {
    if (!x.m || x.m.use === 'parking' || (x.m.base || 0) > 0.5) continue;
    let doors = [];
    try { doors = (buildingParts(x.m).doors || []).filter((d) => d.floor === 0); } catch { doors = []; }
    out.push({ name: x.m.name || 'Building', shapes: x.m.shapes, doors: doors.map((d) => [d.x, d.y]), hasLiftCore: true });
  }
  return out;
}

export function accessibleRoutes(project, D) {
  const lots = (D.parking?.surfaceLots || []).filter((l) => l.enabled && (l.layout?.accessAisles || []).length);
  const agg = D.parking?.surface || {};
  const ents = entrances(D);
  const obstacles = ents.flatMap((e) => e.shapes);
  const width = Math.max(0.9, Math.min(4, Number(project.parking?.accessible_aisle) || 1.2));
  const routes = [];
  for (const lot of lots) {
    for (const aisle of lot.layout.accessAisles) {
      const start = P.centroid(aisle.outer);
      let best = null;
      for (const e of ents) {
        if (e.doors.length) {
          for (const d of e.doors) {
            const dist = Math.hypot(d[0] - start[0], d[1] - start[1]);
            if (!best || dist < best.dist) best = { point: d, dist, building: e.name, kind: 'door' };
          }
        } else {
          for (const s of e.shapes) {
            const q = nearestOnRing(start, s.outer);
            if (!best || q.dist < best.dist) best = { point: q.point, dist: q.dist, building: e.name, kind: 'building edge' };
          }
        }
      }
      if (!best) { routes.push({ lot: lot.name, start, issues: ['No building to reach'], passed: false, length: null }); continue; }
      const dx = best.point[0] - start[0], dy = best.point[1] - start[1], L = Math.hypot(dx, dy) || 1;
      const back = Math.min(L * 0.5, width / 2 + 0.1);
      const end = [best.point[0] - dx / L * back, best.point[1] - dy / L * back];
      const issues = [];
      if (L > 0.2) {
        const region = P.strip([start, end], width);
        if (P.regionArea(P.intersect(region, obstacles)) > 0.02) issues.push('crosses a building');
        const bays = (agg.bays || []).filter((b) => P.regionArea(P.intersect([b], [aisle])) < 0.01);
        if (P.regionArea(P.intersect(region, bays)) > 0.02) issues.push('crosses parked bays');
        if (P.regionArea(P.intersect(region, agg.aisles || [])) > 0.02) issues.push('crosses a driving aisle (needs a protected crossing)');
      }
      routes.push({ lot: lot.name, start, end: best.point, building: best.building, entrance: best.kind,
        length: Math.round(L * 10) / 10, issues, passed: !issues.length });
    }
  }
  // lifts: every building with homes above the ground floor
  const lifts = [];
  for (const x of D.masses || []) {
    const floors = x.floorData || [{ use: x.m?.use, layout: x.layout }];
    const homesUp = floors.slice(1).some((f) => f.use === 'residential' && (f.layout?.units || []).length);
    if (!homesUp) continue;
    const n = Math.max(0, ...floors.map((f) => f.layout?.core?.lifts ?? 0));
    lifts.push({ name: x.m?.name || 'Building', lifts: n, ok: n >= 1 });
  }
  return { width, routes, lifts,
    method: `Straight line from each accessible bay's side aisle to the nearest ground-floor door (or the building edge when no doors are drawn), ${width} m wide. Concept screening: gradients, kerbs, surfaces and the accessibility code are not checked.` };
}
