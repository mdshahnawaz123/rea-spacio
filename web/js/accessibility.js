// Accessible route screen (concept stage): walked route from each accessible parking bay's side aisle to a
// ground-floor building entrance, and a lift to every floor with homes.
//
// Uses site footpaths (landscape-pedestrian.js) and parking pedestrian routes (pedestrian-route.js) together with
// a visibility graph around buildings and parked bays. Buildings and parked bays are hard obstacles; driving aisles
// are avoided when a clear route exists, otherwise crossed minimally and counted as unprotected crossings.
// Reports route length, driving-aisle crossings, and flags where no route exists.
// No distance limit is asserted unless the project's rule set configures one (with clause citation when present).
import * as P from './poly.js';
import { buildingParts } from './parametric.js';
import { CODE_BASIS } from './code-rules.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lineLength = (pts) => pts.slice(1).reduce((t, p, i) => t + dist(pts[i], p), 0);
const r1 = (v) => Math.round(v * 10) / 10;

function sampleSeg(a, b, step = 0.5) {
  const L = dist(a, b);
  const n = Math.max(1, Math.ceil(L / step));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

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

function outwardNormalAt(pt, ring) {
  let bestN = [0, -1], bd = Infinity;
  const r = P.ccw(ring);
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (L * L)));
    const q = [a[0] + t * dx, a[1] + t * dy], d = dist(pt, q);
    if (d < bd) {
      bd = d;
      bestN = [dy / L, -dx / L]; // outward normal of CCW ring
    }
  }
  return bestN;
}

function entrances(D) {
  const out = [];
  for (const x of D.masses || []) {
    if (!x.m || x.m.use === 'parking' || (x.m.base || 0) > 0.5) continue;
    let doors = [];
    try { doors = (buildingParts(x.m).doors || []).filter((d) => d.floor === 0); } catch { doors = []; }
    out.push({ name: x.m.name || 'Building', shapes: x.m.shapes || [], doors: doors.map((d) => [d.x, d.y]) });
  }
  return out;
}

function dijkstra(adj, from) {
  const n = adj.length, d = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Uint8Array(n);
  d[from] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const [v, w] of adj[u]) {
      if (!done[v] && d[u] + w < d[v]) { d[v] = d[u] + w; prev[v] = u; }
    }
  }
  return { d, prev };
}

function reconstruct(prev, to) {
  const path = [];
  for (let v = to; v >= 0; v = prev[v]) path.unshift(v);
  return path;
}

function countAisleCrossings(points, aisles) {
  if (!points || points.length < 2 || !aisles || !aisles.length) return 0;
  let crossings = 0;
  let inside = false;
  for (let i = 1; i < points.length; i++) {
    const pts = sampleSeg(points[i - 1], points[i], 0.35);
    for (let k = i === 1 ? 0 : 1; k < pts.length; k++) {
      const hit = P.inRegion(pts[k], aisles);
      if (hit && !inside) crossings += 1;
      inside = hit;
    }
  }
  return crossings;
}

function dedupeNodes(raw, tol = 0.25) {
  const out = [];
  for (const item of raw) {
    if (!item || !item.p || !Number.isFinite(item.p[0]) || !Number.isFinite(item.p[1])) continue;
    const dup = out.findIndex((o) => dist(o.p, item.p) < tol && o.kind === item.kind && o.targetIdx === item.targetIdx);
    if (dup < 0) out.push(item);
  }
  return out;
}

function routeFromBayToEntrances({
  start,
  aisleShape,
  targets,
  width,
  plot,
  buildings,
  bays,
  aisles,
  footpathLines,
}) {
  const halfW = width / 2;
  // Union adjacent bays and buildings into merged obstacle blocks (huge speedup: 300 bays -> ~6 bay rows!)
  const mergedBuildings = buildings.length ? P.union(buildings) : [];
  const mergedBays = bays.length ? P.union(bays) : [];
  const mergedAisles = aisles && aisles.length ? P.union(aisles) : [];
  const hardRaw = P.union([...mergedBuildings, ...mergedBays]);
  // Shrink clearance slightly (0.08 m) to prevent numerical false-positives when hugging edges,
  // while verifying the chosen polyline with exact P.strip(points, width).
  const hardClear = Math.max(0.15, halfW - 0.08);
  let hardBlocked = hardRaw.length ? P.offset(hardRaw, hardClear, 'miter') : [];
  // Keep the accessible side aisle itself walkable so a person can walk out of either end between adjacent parked cars
  if (aisleShape && hardBlocked.length) {
    const aisleClearZone = P.offset([aisleShape], 0.05, 'miter');
    hardBlocked = P.difference(hardBlocked, aisleClearZone);
  }
  const inPlot = plot && plot.length ? P.offset(plot, -hardClear, 'miter') : null;
  const buildingCore = mergedBuildings.length ? P.offset(mergedBuildings, -0.12, 'miter') : [];

  // Allow short start/target apron transitions so points on a building edge or beside an aisle can enter the walkable space
  const startClear = halfW + 0.35;
  const endClear = halfW + 0.35;

  const isFree = (pt, targetPt) => {
    if (inPlot && inPlot.length && !P.inRegion(pt, inPlot)) {
      if (dist(pt, start) > startClear && (!aisleShape || !P.inShape(pt, aisleShape)) && (!targetPt || dist(pt, targetPt) > endClear)) return false;
    }
    if (!hardBlocked.length) return true;
    if (!P.inRegion(pt, hardBlocked)) return true;
    if (aisleShape && P.inShape(pt, aisleShape) && !P.inRegion(pt, mergedBuildings)) return true;
    // Permit only the immediate apron around start (not inside a building) or target entrance door/edge
    if (dist(pt, start) <= startClear && !P.inRegion(pt, mergedBuildings)) return true;
    if (targetPt && dist(pt, targetPt) <= endClear) {
      if (!buildingCore.length || !P.inRegion(pt, buildingCore)) return true;
    }
    return false;
  };

  // Assemble graph nodes: start, side-aisle exit ends, target aprons, footpath vertices/samples, obstacle & aisle corners
  const rawNodes = [{ p: start, kind: 'start', targetIdx: -1 }];
  if (aisleShape?.outer?.length >= 3) {
    const r = aisleShape.outer;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], L = dist(a, b);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // Side aisle short ends are where a person steps out into the driving aisle / footpath
      if (L <= Math.max(width + 1.0, 2.5)) {
        const dx = mid[0] - start[0], dy = mid[1] - start[1], dl = Math.hypot(dx, dy) || 1;
        const exitPt = [mid[0] + (dx / dl) * (halfW + 0.25), mid[1] + (dy / dl) * (halfW + 0.25)];
        if (isFree(mid, null)) rawNodes.push({ p: mid, kind: 'aisle_exit', targetIdx: -1 });
        if (isFree(exitPt, null)) rawNodes.push({ p: exitPt, kind: 'aisle_exit', targetIdx: -1 });
      }
    }
  }
  const targetApronIdx = [];

  targets.forEach((t, ti) => {
    const out = t.normal || [0, -1];
    let apron = [t.point[0] + out[0] * (halfW + 0.2), t.point[1] + out[1] * (halfW + 0.2)];
    if (!isFree(apron, t.point)) {
      // Try stepping slightly further out along the outward normal
      for (const step of [halfW + 0.5, halfW + 1.0, halfW + 1.6]) {
        const cand = [t.point[0] + out[0] * step, t.point[1] + out[1] * step];
        if (isFree(cand, t.point)) { apron = cand; break; }
      }
    }
    rawNodes.push({ p: apron, kind: 'target', targetIdx: ti });
    targetApronIdx.push(ti);
  });

  // Footpath nodes from landscape-pedestrian.js and pedestrian-route.js
  for (const line of footpathLines) {
    if (!line || line.length < 2) continue;
    for (let i = 0; i < line.length; i++) {
      if (isFree(line[i], null)) rawNodes.push({ p: line[i], kind: 'footpath', targetIdx: -1 });
      if (i > 0) {
        const L = dist(line[i - 1], line[i]);
        if (L > 8) {
          const mid = [(line[i - 1][0] + line[i][0]) / 2, (line[i - 1][1] + line[i][1]) / 2];
          if (isFree(mid, null)) rawNodes.push({ p: mid, kind: 'footpath', targetIdx: -1 });
        }
      }
    }
  }

  // Visibility corners around hard obstacles (buildings + parked bays)
  const cornerMargin = halfW + 0.25;
  if (hardRaw.length) {
    for (const s of P.offset(hardRaw, cornerMargin, 'miter')) {
      for (const p of [s.outer, ...(s.holes || [])].flat()) {
        if (isFree(p, null)) rawNodes.push({ p, kind: 'corner', targetIdx: -1 });
      }
    }
  }
  // Visibility corners around driving aisles (both outside to walk around aisles, and inside centrelines for fallback crossings)
  if (mergedAisles.length) {
    for (const s of P.offset(mergedAisles, cornerMargin, 'miter')) {
      for (const p of [s.outer, ...(s.holes || [])].flat()) {
        if (isFree(p, null)) rawNodes.push({ p, kind: 'aisle_corner', targetIdx: -1 });
      }
    }
    for (const s of P.offset(mergedAisles, -Math.max(0.5, halfW), 'miter')) {
      for (const p of [s.outer, ...(s.holes || [])].flat()) {
        if (isFree(p, null)) rawNodes.push({ p, kind: 'aisle_inside', targetIdx: -1 });
      }
      const c = P.centroid(s.outer);
      if (isFree(c, null)) rawNodes.push({ p: c, kind: 'aisle_inside', targetIdx: -1 });
    }
  }

  // Keep node count bounded for fast O(N^2) visibility build on large car parks
  let nodes = dedupeNodes(rawNodes, 0.8);
  if (nodes.length > 160) {
    const must = nodes.filter((n) => n.kind === 'start' || n.kind === 'target' || n.kind === 'aisle_exit' || n.kind === 'footpath');
    const rest = nodes.filter((n) => !must.includes(n));
    const stride = Math.ceil(rest.length / Math.max(1, 160 - must.length));
    nodes = [...must, ...rest.filter((_, idx) => idx % stride === 0)];
  }
  const N = nodes.length;
  const targetNodeIds = new Map();
  nodes.forEach((nd, idx) => {
    if (nd.kind === 'target') targetNodeIds.set(idx, nd.targetIdx);
  });

  const adjStrict = Array.from({ length: N }, () => []);
  const adjAllowAisle = Array.from({ length: N }, () => []);

  // Pre-compute aisle obstacle region for fast edge sampling
  const aisleClear = Math.max(0.1, halfW - 0.08);
  const aisleBlocked = mergedAisles.length ? P.offset(mergedAisles, aisleClear, 'miter') : [];

  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const a = nodes[i], b = nodes[j];
      const w = dist(a.p, b.p);
      if (w < 0.05) continue;
      const tPt = a.kind === 'target' ? targets[a.targetIdx].point : (b.kind === 'target' ? targets[b.targetIdx].point : null);
      const pts = sampleSeg(a.p, b.p, 0.85);
      let blocked = false;
      let crossesAisle = false;
      for (let k = 1; k < pts.length - 1; k++) {
        if (!isFree(pts[k], tPt)) { blocked = true; break; }
        if (!crossesAisle && aisleBlocked.length && P.inRegion(pts[k], aisleBlocked)) crossesAisle = true;
      }
      if (blocked) continue;
      // Also check midpoint for short edges (pts.length === 2)
      if (pts.length === 2) {
        const mid = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
        if (!isFree(mid, tPt)) continue;
        if (aisleBlocked.length && P.inRegion(mid, aisleBlocked)) crossesAisle = true;
      }
      // Small preference (0.98x) for footpath-to-footpath segments when lengths tie
      const fpBonus = a.kind === 'footpath' && b.kind === 'footpath' ? 0.98 : 1.0;
      if (!crossesAisle) {
        const cost = w * fpBonus;
        adjStrict[i].push([j, cost]);
        adjStrict[j].push([i, cost]);
        adjAllowAisle[i].push([j, cost]);
        adjAllowAisle[j].push([i, cost]);
      } else {
        // Penalize aisle crossings so router avoids aisles wherever possible and crosses minimally otherwise
        const cost = w + 45;
        adjAllowAisle[i].push([j, cost]);
        adjAllowAisle[j].push([i, cost]);
      }
    }
  }

  // Pass 1: strictly clear of buildings, parked bays, and driving aisles
  const pickBest = (adj) => {
    const sp = dijkstra(adj, 0);
    let bestNode = -1, bestCost = Infinity;
    for (const [nid] of targetNodeIds) {
      if (sp.d[nid] < bestCost) { bestCost = sp.d[nid]; bestNode = nid; }
    }
    if (bestNode < 0 || !Number.isFinite(bestCost)) return null;
    const idxPath = reconstruct(sp.prev, bestNode);
    const tInfo = targets[targetNodeIds.get(bestNode)];
    const poly = idxPath.map((k) => nodes[k].p);
    // Append exact entrance point if not already coincident
    if (dist(poly[poly.length - 1], tInfo.point) > 0.05) poly.push(tInfo.point);
    const usedFootpaths = idxPath.some((k) => nodes[k].kind === 'footpath');
    return { poly, target: tInfo, usedFootpaths };
  };

  let res = pickBest(adjStrict);
  if (!res) res = pickBest(adjAllowAisle);
  return res;
}

export function accessibleRoutes(project, D) {
  const lots = (D.parking?.surfaceLots || []).filter((l) => l.enabled && (l.layout?.accessAisles || []).length);
  const agg = D.parking?.surface || {};
  const ents = entrances(D);
  const buildings = ents.flatMap((e) => e.shapes);
  const width = Math.max(0.9, Math.min(4, Number(project.parking?.accessible_aisle) || 1.2));
  const plot = D.plot || [];

  // Optional distance limit ONLY when explicitly configured in the project's rule set
  const maxDistRule = Number(project?.rules?.max_accessible_route);
  const hasDistanceLimit = Number.isFinite(maxDistRule) && maxDistRule > 0;
  const preset = project?.rules?.preset;
  const distClause = hasDistanceLimit
    ? (CODE_BASIS[preset]?.max_accessible_route?.clause || 'project rule set')
    : null;

  // Gather site footpaths from landscape-pedestrian.js
  const siteFootpaths = [];
  const ped = D.landscape?.pedestrian;
  if (ped) {
    for (const r of ped.routes || []) if (r.points?.length >= 2) siteFootpaths.push(r.points);
    for (const s of ped.sidewalks || []) if (s.line?.length >= 2) siteFootpaths.push(s.line);
  }

  const routes = [];
  for (const lot of lots) {
    // Include lot's manual pedestrian corridor (pedestrian-route.js) if present
    const lotFootpaths = [...siteFootpaths];
    if (lot.layout?.pedestrian?.points?.length >= 2) {
      lotFootpaths.push(lot.layout.pedestrian.points);
    }

    for (const aisle of lot.layout.accessAisles) {
      const start = P.centroid(aisle.outer);
      if (!ents.length) {
        routes.push({
          lot: lot.name, start, end: null, points: [], building: null, entrance: null,
          length: null, straightLength: null, aisleCrossings: 0, noRoute: true, usedFootpaths: false,
          issues: ['No building to reach'], passed: false,
        });
        continue;
      }

      // Build candidate entrance targets for this accessible bay
      const targets = [];
      for (const e of ents) {
        if (e.doors.length) {
          for (const d of e.doors) {
            let normal = [0, -1];
            for (const s of e.shapes) {
              if (P.ringDist(d, s.outer) < 1.0) { normal = outwardNormalAt(d, s.outer); break; }
            }
            targets.push({ point: d, normal, building: e.name, kind: 'door', straight: dist(start, d) });
          }
        } else {
          for (const s of e.shapes) {
            const q = nearestOnRing(start, s.outer);
            if (!q.point) continue;
            const normal = outwardNormalAt(q.point, s.outer);
            targets.push({ point: q.point, normal, building: e.name, kind: 'building edge', straight: q.dist });
            // Also include polygon edge midpoints on sides facing toward the lot for alternate obstacle-free entry
            const r = P.ccw(s.outer);
            for (let i = 0; i < r.length; i++) {
              const a = r[i], b = r[(i + 1) % r.length];
              const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
              if (dist(mid, q.point) > 2) {
                const L = dist(a, b) || 1;
                targets.push({ point: mid, normal: [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], building: e.name, kind: 'building edge', straight: dist(start, mid) });
              }
            }
          }
        }
      }

      const nearestStraight = targets.reduce((best, t) => (!best || t.straight < best.straight ? t : best), null);
      const bays = (agg.bays || []).filter((b) => P.regionArea(P.intersect([b], [aisle])) < 0.01);
      const aisles = agg.aisles || [];

      const found = routeFromBayToEntrances({
        start, aisleShape: aisle, targets, width, plot, buildings, bays, aisles, footpathLines: lotFootpaths,
      });

      if (!found) {
        routes.push({
          lot: lot.name,
          start,
          end: nearestStraight?.point || null,
          points: [],
          building: nearestStraight?.building || null,
          entrance: nearestStraight?.kind || null,
          length: null,
          straightLength: nearestStraight ? r1(nearestStraight.straight) : null,
          aisleCrossings: 0,
          noRoute: true,
          usedFootpaths: false,
          distanceLimit: hasDistanceLimit ? { max: maxDistRule, clause: distClause } : null,
          issues: ['no accessible route exists (blocked by buildings, parked bays or plot boundary)'],
          passed: false,
        });
        continue;
      }

      const poly = found.poly;
      const walkedLen = lineLength(poly);
      const straightLen = dist(start, found.target.point);
      const aisleCrossings = countAisleCrossings(poly, aisles);

      const issues = [];
      // Trim the final half-width stub at the facade so the entrance wall itself is not flagged as a collision
      const checkPts = poly.length >= 2 ? poly.slice() : poly;
      if (checkPts.length >= 2) {
        const last = checkPts[checkPts.length - 1], prev = checkPts[checkPts.length - 2];
        const segL = dist(prev, last);
        const back = Math.min(segL * 0.5, width / 2 + 0.12);
        if (segL > 0.05) {
          checkPts[checkPts.length - 1] = [last[0] - (last[0] - prev[0]) / segL * back, last[1] - (last[1] - prev[1]) / segL * back];
        }
      }
      if (walkedLen > 0.2) {
        const region = P.strip(checkPts, width);
        if (buildings.length && P.regionArea(P.intersect(region, buildings)) > 0.05) issues.push('crosses a building');
        if (bays.length && P.regionArea(P.intersect(region, bays)) > 0.05) issues.push('crosses parked bays');
        if (aisleCrossings > 0 || (aisles.length && P.regionArea(P.intersect(region, aisles)) > 0.02)) {
          const n = Math.max(1, aisleCrossings);
          issues.push(`crosses ${n === 1 ? 'a driving aisle' : `${n} driving aisles`} (needs a protected crossing)`);
        }
      }
      if (hasDistanceLimit && walkedLen > maxDistRule + 1e-6) {
        issues.push(`route ${r1(walkedLen)} m exceeds ${r1(maxDistRule)} m limit (${distClause})`);
      }

      routes.push({
        lot: lot.name,
        start,
        end: found.target.point,
        points: poly.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]),
        building: found.target.building,
        entrance: found.target.kind,
        length: r1(walkedLen),
        straightLength: r1(straightLen),
        aisleCrossings: Math.max(aisleCrossings, issues.some((x) => x.includes('driving aisle')) ? 1 : 0),
        noRoute: false,
        usedFootpaths: found.usedFootpaths,
        distanceLimit: hasDistanceLimit ? { max: maxDistRule, clause: distClause } : null,
        issues,
        passed: issues.length === 0,
      });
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

  const limitNote = hasDistanceLimit
    ? ` Checked against ${r1(maxDistRule)} m limit (${distClause}).`
    : ' No distance limit is asserted (none configured in the active rule set).';

  return {
    width,
    routes,
    lifts,
    distanceLimit: hasDistanceLimit ? { max: maxDistRule, clause: distClause } : null,
    method: `Walked route (${width} m clear width) from each accessible bay's side aisle to a ground-floor door (or building edge when no doors are drawn), using site footpaths and visibility routing around buildings and parked bays, avoiding driving aisles where possible and reporting crossings.${limitNote} Concept screening: gradients, kerbs, surfaces and the authority's accessibility code remain to be checked.`,
  };
}
