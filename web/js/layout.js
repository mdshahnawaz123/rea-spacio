import { modulePlanUnits } from './module-fit.js';
import { automaticAccess } from './automatic-access.js';
import { repairUnitAccess } from './unit-access.js';
import { detailsOf, bodyHeight, innerRegion } from './parametric.js';
// Typical floor layouts: cores, corridors and apartments along the facade, sized by the unit mix
// optimiser. One layout per building volume (all its floors share it).
import * as P from './poly.js';
import { UNIT_TYPES } from './model.js';
import { unitBounds, hasUnitBounds } from './unit-program.js';
import { coreGeometry, coreShape, centralCore, centralCoreWidth, sideCore, sideCoreWidth, stairDepth, stairsOf } from './core-plan.js';
import { setOutPlan } from './set-out.js';
import { addSideCores, openFloor, homeLobby, homesReach, walkOf } from './shafts.js';
import { roomsForLayout, roomsOK } from './apartment-rooms.js';
import { officeFloor, plainOffice } from './office-plan.js';
import { shortestWalks } from './shortest-walks.js';
import { stairsNeeded } from './exits.js';

const LIFT = 2.6 * 2.7, STAIR = 3.0 * 6.4, LOBBY = 2.6 * 2.6;

export function coreNeed(kind, floors, unitsPerFloor, grossPerFloor, heightTop, rules) {
  let lifts;
  if (kind === 'residential' || kind === 'hotel') lifts = Math.ceil((unitsPerFloor * floors) / 70);
  else if (kind === 'office') lifts = Math.ceil((grossPerFloor * floors) / 4000);
  else lifts = floors > 1 ? 1 : 0;
  lifts = Math.max(floors > 4 ? 2 : floors > 1 ? 1 : 0, lifts);
  const service = floors > 10 ? 1 : 0;
  const fire = heightTop > rules.fire_lift_h ? 1 : 0;
  let stairs = floors > 3 ? Math.max(1, rules.min_stairs_high) : 1;
  // more homes on a floor than one stair may serve: two, also in a low building (code rule sets only, exits.js)
  if (kind === 'residential' && (rules.preset === 'ibc' || rules.preset === 'dbc')) stairs = Math.max(stairs, stairsNeeded(rules.preset, { use: kind, homes: unitsPerFloor, area: grossPerFloor || 1, floors, height: heightTop })?.need || 1);
  const area = (lifts + service) * (LIFT + LOBBY) + stairs * STAIR + 6;
  return { lifts, service, fire, stairs, area };
}

/** Stairs and lifts of a building: like coreNeed, counting the floors below it, and two stairs where one would leave a long dead end. */
function needOf(kind, m, units, gross, top, rules) {
  const need = coreNeed(kind, m.floors, units, gross, top, rules), high = coreNeed(kind, m.floors + Math.round(Math.max(0, m.base) / Math.max(2.4, m.ftf)), 0, 0, top, rules);
  const long = P.mrr(P.regionPts(m.shapes)).w > 2 * (rules.max_dead_end ?? 15) + 10, stairs = Math.max(need.stairs, high.stairs, long && (kind === 'residential' || kind === 'hotel') ? 2 : 1), lifts = Math.max(need.lifts, high.lifts);
  return { ...need, stairs, lifts, area: need.area + (stairs - need.stairs) * STAIR + (lifts - need.lifts) * (LIFT + LOBBY) };
}

/** Points on a regular grid inside a region (used to find corridor centre lines). */
function gridIn(R, step) {
  // lattice anchored on the region's centroid: moving a building moves its grid with it
  const b = P.bbox(P.regionPts(R)), c = P.regionCentroid(R);
  const x0 = c[0] - Math.ceil((c[0] - b.x0) / step) * step, y0 = c[1] - Math.ceil((c[1] - b.y0) / step) * step;
  return P.gridInRegion(P.steps(x0 + step / 2, b.x1, step), P.steps(y0 + step / 2, b.y1, step), R);
}
function localDir(pts, c, r) {
  let sxx = 0, sxy = 0, syy = 0, n = 0;
  for (const p of pts) {
    const dx = p[0] - c[0], dy = p[1] - c[1];
    if (dx * dx + dy * dy > r * r) continue;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy; n++;
  }
  if (n < 3) return 0;
  return 0.5 * Math.atan2(2 * sxy, sxx - syy);
}

/** Pick core positions along the corridor (k-centre) until every corridor point is within reach. */
const STAIR_LEN = 6.4, STAIR_W = 3.0;
const minActiveArea = (mix) => Math.min(...Object.values(mix).filter((v) => v.share > 0 && v.area > 0).map((v) => v.area), Infinity);
/** Plate axes: the main wall direction, turned so it runs along the plate's longer side. */
function plateAxis(F) {
  let th = mainAxis(F);
  const c = Math.cos(th), s = Math.sin(th), pts = P.regionPts(F), us = pts.map(([x, y]) => x * c + y * s), vs = pts.map(([x, y]) => -x * s + y * c);
  if (Math.max(...vs) - Math.min(...vs) > Math.max(...us) - Math.min(...us) + 1e-6) th += Math.PI / 2;
  // and pointing the same way on any copy of the plate: towards the side its area leans to
  const c2 = Math.cos(th), s2 = Math.sin(th), q = P.regionCentroid(F);
  const u2 = pts.map(([x, y]) => x * c2 + y * s2), v2 = pts.map(([x, y]) => -x * s2 + y * c2);
  const du = q[0] * c2 + q[1] * s2 - (Math.max(...u2) + Math.min(...u2)) / 2, dv = -q[0] * s2 + q[1] * c2 - (Math.max(...v2) + Math.min(...v2)) / 2;
  if (du < -1e-3 || (Math.abs(du) <= 1e-3 && dv < -1e-3)) th += Math.PI;
  return th;
}
/** Direction of the plate's longest straight wall (the grid the building is set out on). */
function mainAxis(F) {
  const acc = new Map();
  for (const s of F) for (let i = 0; i < s.outer.length; i++) {
    const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = Math.atan2(b[1] - a[1], b[0] - a[0]) % (Math.PI / 2); if (t < 0) t += Math.PI / 2;
    const key = Math.round(t * 36 / Math.PI);           // 5-degree bins
    acc.set(key, (acc.get(key) || 0) + L);
  }
  let best = 0, bl = -1; for (const [k, L] of acc) if (L > bl) { bl = L; best = k; }
  // refine: length-weighted mean of the edges in the winning bin
  let sx = 0, sy = 0;
  for (const s of F) for (let i = 0; i < s.outer.length; i++) {
    const a = s.outer[i], b = s.outer[(i + 1) % s.outer.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = Math.atan2(b[1] - a[1], b[0] - a[0]) % (Math.PI / 2); if (t < 0) t += Math.PI / 2;
    if (Math.round(t * 36 / Math.PI) === best) { sx += L * Math.cos(4 * t); sy += L * Math.sin(4 * t); }
  }
  return Math.atan2(sy, sx) / 4;
}
/** Snap a local corridor direction to the plate's main axes (avoids diagonal cores at L and U corners). */
function snapAngle(a, frame) {
  let best = a, bd = Infinity;
  for (let k = -4; k <= 4; k++) { const t = frame + k * Math.PI / 2, dd = Math.abs(a - t); if (dd < bd) { bd = dd; best = t; } }
  if (!(bd < Math.PI / 4 + 0.01)) return a;
  // a direction and its reverse are the same core; keep the one within half a turn of the frame (sides stay consistent)
  let t = (best - frame) % Math.PI; if (t < -1e-9) t += Math.PI; if (t > Math.PI - 1e-6) t = 0;
  return frame + t;
}
/** Douglas-Peucker on a closed ring: small jogs (balcony recesses, notches) do not make their own strip of homes. */
function simplifyRing(r, tol) {
  if (r.length < 5) return r;
  const keep = new Array(r.length).fill(false);
  // start from the vertex farthest from the centre (the same vertex however the plate is turned)
  const cx = r.reduce((t, q) => t + q[0], 0) / r.length, cy = r.reduce((t, q) => t + q[1], 0) / r.length;
  let i0 = 0;
  for (let i = 1; i < r.length; i++) if (Math.hypot(r[i][0] - cx, r[i][1] - cy) > Math.hypot(r[i0][0] - cx, r[i0][1] - cy) + 1e-9) i0 = i;
  r = [...r.slice(i0), ...r.slice(0, i0)]; i0 = 0;
  let far = 0;
  for (let i = 1; i < r.length; i++) if (Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]) > Math.hypot(r[far][0] - r[0][0], r[far][1] - r[0][1])) far = i;
  const rec = (a, b) => {
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d0 = P.segDist(r[i], r[a], r[b % r.length]); if (d0 > md) { md = d0; mi = i; } }
    if (mi >= 0 && md > tol) { keep[mi] = true; rec(a, mi); rec(mi, b); }
  };
  keep[i0] = keep[far] = true; rec(i0, far); rec(far, r.length);
  const out = r.filter((_, i) => keep[i]);
  return out.length >= 3 && Math.abs(P.ringArea(out) - P.ringArea(r)) < 0.08 * P.ringArea(r) ? out : r;
}
/** Points every `step` metres along the corridor edge where a home can have its front door.
 *  Samples round one square corner of the corridor share a corner number `z`: a party wall between two of them would run
 *  diagonally (a wedge outside the corner, the bisector inside it), so one home takes the whole corner instead. */
function doorRuns(I, unitZone, step, d, straight) {
  const runs = [];
  for (const sh of I) for (const ring0 of [sh.outer, ...(sh.holes || [])]) {
    const ring = P.ccw(ring0).filter((q, i, r) => Math.hypot(q[0] - r[(i + 1) % r.length][0], q[1] - r[(i + 1) % r.length][1]) > 1e-6), hole = ring0 !== sh.outer, samples = [];
    if (ring.length < 3) continue;
    const corners = [];
    // start with the normal of the closing edge, so the first corner gets its fan like every other corner
    let prevN = null;
    { const a = ring[ring.length - 1], b = ring[0], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; prevN = hole ? [-uy, ux] : [uy, -ux]; }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      // outward normal of a CCW outer ring is on the right; a hole's "outside" (towards the homes) is its inside
      const nx = hole ? -uy : uy, ny = hole ? ux : -ux;
      // at a corner of the corridor, fan the normals round so the corner of the plate is sliced into wedges
      if (prevN) {
        let a0 = Math.atan2(prevN[1], prevN[0]), a1 = Math.atan2(ny, nx), da = a1 - a0;
        while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        const nf = Math.floor(Math.abs(da) / (Math.PI / 12)), square = Math.abs(da) > Math.PI / 3, first = samples.length;
        for (let f = 1; f <= nf; f++) {
          const an = a0 + da * f / (nf + 1), fx = Math.cos(an), fy = Math.sin(an);
          samples.push({ p: a, n: [fx, fy], door: [a[0] + fx * 0.35, a[1] + fy * 0.35], ok: P.inRegion([a[0] + fx * 0.6, a[1] + fy * 0.6], unitZone) });
        }
        if (square && straight && (hole ? da < 0 : da > 0) && first) {
          // carry both edges a touch past the corner, so the walls beside the corner home stand square to the corridor
          const back = samples[first - 1], r = Math.max(0.02, Math.hypot(a[0] - back.p[0], a[1] - back.p[1])), pu = hole ? [prevN[1], -prevN[0]] : [-prevN[1], prevN[0]];
          for (let k = first; k < samples.length; k++) {
            const early = k - first < (samples.length - first) / 2;
            samples[k].door = early ? [a[0] + prevN[0] * 0.35 + pu[0] * r, a[1] + prevN[1] * 0.35 + pu[1] * r] : [a[0] + nx * 0.35 - ux * 0.02, a[1] + ny * 0.35 - uy * 0.02];
          }
        }
        if (square) corners.push({ p: a, first, last: samples.length - 1, inner: hole ? da > 0 : da < 0 });
      }
      prevN = [nx, ny];
      for (let t = 0; t < L; t += step) {
        const p = [a[0] + ux * t, a[1] + uy * t];
        const ok = P.inRegion([p[0] + nx * 0.6, p[1] + ny * 0.6], unitZone);
        samples.push({ p, n: [nx, ny], door: [p[0] + nx * 0.35, p[1] + ny * 0.35], ok });
      }
    }
    if (!samples.length) continue;
    corners.forEach((q, id) => { for (let k = q.first; k <= q.last; k++) samples[k].z = id + 1; });
    // inside a corner the bisector reaches as far out as the homes are deep: walls that close to it would bend
    corners.forEach((q, id) => {
      if (!q.inner) return;
      for (const dir of [1, -1]) for (let k = dir > 0 ? q.last + 1 : q.first - 1, n = 0; n < samples.length; k += dir, n++) {
        const s = samples[(k + samples.length) % samples.length];
        if (s.z || Math.hypot(s.p[0] - q.p[0], s.p[1] - q.p[1]) > d - 0.05) break;
        s.z = id + 1;
      }
    });
    // a point right in an inside corner touches the other corridor edge; it is still open when both neighbours are
    if (straight) samples.forEach((q, k) => { if (!q.ok && q.z && samples[(k + 1) % samples.length].ok && samples[(k - 1 + samples.length) % samples.length].ok) q.ok = true; });
    // split into contiguous runs (the ring is closed: a run may wrap round the start)
    let start = samples.findIndex((q) => !q.ok);
    if (start < 0) { samples.full = true; runs.push(samples); continue; }
    let cur = [];
    for (let k = 1; k <= samples.length; k++) {
      const q = samples[(start + k) % samples.length];
      if (q.ok) cur.push(q); else if (cur.length) { runs.push(cur); cur = []; }
    }
    if (cur.length) runs.push(cur);
  }
  return runs.filter((r) => r.length >= 2);
}

const overlaps = (a, b, m) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m;
/** A home is one piece: a scrap cut off from it (behind a core, say) goes to the home it touches. */
function tidyPieces(units) {
  for (const x of units) {
    if (x.shape.length < 2) continue;
    const main = x.shape.reduce((p, q) => (P.shapeArea(q) > P.shapeArea(p) ? q : p));
    for (const bit of x.shape.filter((q) => q !== main && P.shapeArea(q) < 1.5)) {
      x.shape = x.shape.filter((q) => q !== bit);
      const grown = P.offset([bit], 0.01), g = P.bbox(P.regionPts(grown));
      const to = units.find((o) => { if (o === x || (o.shape.length === 1 && !overlaps(P.bbox(o.shape[0].outer), g, 0.01))) return false; const u = P.union(o.shape, grown); return u.length <= o.shape.length; });
      if (to) { to.shape = P.union(to.shape, P.offset([bit], 0.005)); to.area = P.regionArea(to.shape); }
    }
    x.area = P.regionArea(x.shape);
  }
}
/** Tile in the plate's own axes (centred on the home zone, rounded), so the same plate gives the same homes
 *  wherever it stands and however it is turned. */
function tileFromCorridor(I, unitZone, d, mix, cores, shared = {}) {
  const th = plateAxis(unitZone), c = P.regionCentroid(unitZone), cs = Math.cos(th), sn = Math.sin(th);
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const fwd = ([x, y]) => { const dx = x - c[0], dy = y - c[1]; return [r6(dx * cs + dy * sn), r6(-dx * sn + dy * cs)]; };
  const back = ([u, v]) => [c[0] + u * cs - v * sn, c[1] + u * sn + v * cs];
  const own = shared.plate ||= [P.mapRegion(I, fwd), P.mapRegion(unitZone, fwd), P.mapRegion(cores, fwd)], plate = [own[0], own[1], d, mix, own[2]];
  // straight party walls first; a plate whose corners leave no room for that is cut the general way
  const units = tileLocal(...plate, true, shared.straight ||= {}) || tileLocal(...plate, false, shared.free ||= {});
  if (!units) return null;
  for (const u of units) {
    u.shape = P.mapRegion(u.shape, back);
    if (u.facade) u.facade = { p: back(u.facade.p), n: [u.facade.n[0] * cs - u.facade.n[1] * sn, u.facade.n[0] * sn + u.facade.n[1] * cs], w: u.facade.w };
  }
  return units;
}
/** Tile the homes of a corridor plate. Every point of the home zone belongs to the nearest point of the corridor
 *  edge, which gives the floor area "behind" each metre of corridor. Party walls are then placed along the corridor
 *  where the running area reaches each home's target size, and cut perpendicular to the corridor. Every home gets a
 *  front door on the corridor, homes keep their target sizes, and corner homes get less frontage instead of growing.
 *  `shared` keeps what depends on the plate alone (doors, floor behind each of them) for the next programme of homes. */
function tileLocal(I, unitZone, d, mix, cores, straight = false, shared = {}) {
  const step = 0.5, g = 0.47;            // raster pitch deliberately not a multiple of the door spacing (no ties)
  const Au = P.regionArea(unitZone);
  const types = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0);
  if (!types.length || Au < 20) return null;
  const tot = types.reduce((t, [, v]) => t + v.share, 0);
  const avgArea = types.reduce((t, [, v]) => t + v.share * v.area, 0) / tot;
  // only plates where the corridor serves the whole floor (every home within reach of it) are tiled this way
  if (!('served' in shared)) shared.served = P.regionArea(P.intersect(unitZone, P.offset(I, d + 4))) >= 0.85 * Au;
  if (!shared.served) return null;
  const first = !shared.runs, runs = shared.runs ||= doorRuns(I, unitZone, step, d, straight).filter((r) => r.length * step >= 2);
  if (!runs.length) return null;
  const th = 0;                                         // tileFromCorridor hands over the plate in its own axes
  const cs = Math.cos(th), sn = Math.sin(th);
  const toL = ([x, y]) => [x * cs + y * sn, -x * sn + y * cs], toW = (u, v) => [u * cs - v * sn, u * sn + v * cs];
  // a corridor ring with homes all round has no natural start: start it at the same place on any copy of the plate
  const zc0 = P.regionCentroid(unitZone);
  if (first) runs.forEach((r, ri) => {
    if (!r.full) return;
    let k0 = 0, ba = Infinity;
    r.forEach((q, k) => { const l = toL([q.p[0] - zc0[0], q.p[1] - zc0[1]]); let ang = Math.atan2(l[1], l[0]); if (ang < -1e-9) ang += 2 * Math.PI; const key = Math.round(ang * 1e6) * 1e3 + Math.round(-Math.hypot(...l) * 1e2); if (key < ba) { ba = key; k0 = k; } });
    if (straight) for (let n = 0; n < r.length && r[k0].z && r[(k0 - 1 + r.length) % r.length].z === r[k0].z; n++) k0 = (k0 + 1) % r.length;   // not inside a corner
    runs[ri] = Object.assign([...r.slice(k0), ...r.slice(0, k0)], { full: true });
  });
  const flat = [], behind = shared.behind;
  if (!behind) runs.forEach((r, ri) => r.forEach((q, i) => flat.push({ ri, i, x: q.door[0], y: q.door[1] })));
  // spatial hash of the door samples (2 m buckets) for the nearest-door search
  const HB = 3, hash = new Map(), hk = (i, j) => i * 100003 + j;
  flat.forEach((f, k) => { const key = hk(Math.floor(f.x / HB), Math.floor(f.y / HB)); if (!hash.has(key)) hash.set(key, []); hash.get(key).push(k); });
  const nearest = (x, y) => {
    const ci = Math.floor(x / HB), cj = Math.floor(y / HB);
    let bi = -1, bd = Infinity;
    for (let rr = 0; rr < 400; rr++) {
      // ring rr of buckets; stop once the ring is farther than the best found
      if (bi >= 0 && (rr - 1) * HB > Math.sqrt(bd)) break;
      const visit = (i, j) => {
        const lst = hash.get(hk(i, j)); if (!lst) return;
        for (const k of lst) { const dx = flat[k].x - x, dy = flat[k].y - y, dd = dx * dx + dy * dy; if (dd < bd || (dd === bd && k < bi)) { bd = dd; bi = k; } }
      };
      if (rr === 0) visit(ci, cj);
      else {
        for (let i = ci - rr; i <= ci + rr; i++) { visit(i, cj - rr); visit(i, cj + rr); }
        for (let j = cj - rr + 1; j <= cj + rr - 1; j++) { visit(ci - rr, j); visit(ci + rr, j); }
      }
    }
    return bi < 0 ? 0 : bi;
  };
  // area behind every corridor sample (0.5 m raster of the home zone, nearest door sample)
  const sa = behind?.sa || runs.map((r) => new Float64Array(r.length));
  // plate axes: the main wall direction, turned so u runs along the plate's longer side (a building rotated
  // or moved gets the same homes)
  // lattice anchored on the zone's centroid, so moving or rotating a building does not change its homes
  const bb = P.bbox(P.regionPts(unitZone).map(toL)), cells = behind?.cells || [];
  const c0 = toL(P.regionCentroid(unitZone)), u0 = c0[0] - Math.ceil((c0[0] - bb.x0) / g) * g, v0 = c0[1] - Math.ceil((c0[1] - bb.y0) / g) * g;
  if (!behind) for (const [u, v] of P.gridInRegion(P.steps(u0 + g / 2, bb.x1, g), P.steps(v0 + g / 2, bb.y1, g), unitZone)) {      // the plate stands in its own axes (th = 0)
    const bi = nearest(u, v);
    sa[flat[bi].ri][flat[bi].i] += g * g; cells.push([u, v, flat[bi].ri, flat[bi].i]);
  }
  shared.behind = { sa, cells };
  const runArea = sa.map((a) => a.reduce((x, y) => x + y, 0));
  const totalArea = runArea.reduce((x, y) => x + y, 0);
  if (totalArea < 20) return null;
  // number of homes: as many as the area holds at the target sizes; never narrower than ~65% of the target frontage
  const T = runs.reduce((t, r) => t + r.length * step, 0);
  let N = Math.max(1, Math.round(totalArea / avgArea));
  N = Math.min(N, Math.max(1, Math.floor(T / (0.65 * avgArea / d))));
  const counts = Object.fromEntries(types.map(([k, v]) => [k, Math.floor(N * v.share / tot)]));
  let left = N - Object.values(counts).reduce((x, y) => x + y, 0);
  for (const [k] of types.slice().sort((x, y) => (N * y[1].share / tot % 1) - (N * x[1].share / tot % 1))) { if (left <= 0) break; counts[k]++; left--; }
  const widths = Object.fromEntries(types.map(([k, v]) => [k, v.area / d]));
  const seq = sequence(counts, widths);
  // homes per run in proportion to its area
  const kr = runArea.map((A) => Math.floor(N * A / totalArea));
  let rem = N - kr.reduce((x, y) => x + y, 0);
  // canonical order of the runs: biggest first, then by direction from the plate centre in the plate axes
  const zc = P.regionCentroid(unitZone);
  const rank = runs.map((r, i) => { const m = r[Math.floor(r.length / 2)].p, q = toL([m[0] - zc[0], m[1] - zc[1]]); let a = Math.atan2(q[1], q[0]); if (a < 0) a += 2 * Math.PI; return { i, A: Math.round(runArea[i]), a }; })
    .sort((x, y) => y.A - x.A || x.a - y.a).map((x) => x.i);
  const pos = new Array(runs.length); rank.forEach((ri, k) => { pos[ri] = k; });
  runArea.map((A, i) => [i, Math.round(((N * A / totalArea) % 1) * 1e6)]).sort((x, y) => y[1] - x[1] || pos[x[0]] - pos[y[0]]).forEach(([i]) => { if (rem > 0) { kr[i]++; rem--; } });
  // party-wall positions per run: running area reaches each home's share of what is left
  const owner = runs.map((r) => new Int32Array(r.length).fill(-1));
  const plan = [], walls = [], lines = [];
  let qi = 0;
  rank.forEach((ri) => {
    const r = runs[ri];
    if (!kr[ri]) return;
    const ts = [];
    for (let j = 0; j < kr[ri]; j++) ts.push(seq[(qi++) % seq.length]);
    ts.sort((x, y) => widths[y] - widths[x]);                       // larger homes at the run ends (corners)
    const ends = ts.splice(0, Math.min(2, ts.length));
    const ordered = ends.length === 2 ? [ends[0], ...ts, ends[1]] : [...ends, ...ts];
    const want = ordered.map((t) => mix[t].area);
    let si = 0, cum = 0;
    if (straight) {
      // cumulative area at every place a wall may stand (never between two samples of the same corner)
      const at = [0]; for (let k = 0; k < r.length; k++) at.push(at[k] + sa[ri][k]);
      const free = (k) => k === r.length || !(r[k].z && r[k - 1].z === r[k].z);
      // a front door needs a metre of corridor that is not the corner point itself
      const edge = (k0, k1) => { let n = 0, best = 0; for (let k = k0; k < k1; k++) { n = k > k0 && r[k].p[0] === r[k - 1].p[0] && r[k].p[1] === r[k - 1].p[1] ? 0 : n + 1; best = Math.max(best, n); } return best >= 3; };
      // Best set of walls for the whole run: every home as near its target as the corners allow, never a leftover sliver.
      const wallAt = [0]; for (let k = 2; k < r.length - 1; k++) if (free(k)) wallAt.push(k); wallAt.push(r.length);
      const M = wallAt.length, scaleOf = (list) => at[r.length] / list.reduce((x, y) => x + mix[y].area, 0);
      const doorOK = new Int8Array(M * M).fill(-1), hasDoor = (x, y) => { const key = x * M + y; if (doorOK[key] < 0) doorOK[key] = edge(wallAt[x], wallAt[y]) ? 1 : 0; return doorOK[key] === 1; };
      const areaAt = Float64Array.from(wallAt, (k) => at[k]);
      const least = Math.min(...types.map(([, v]) => v.area));
      const place = (list) => {
        const n = list.length, f = scaleOf(list), best = Array.from({ length: n + 1 }, () => new Float64Array(M).fill(Infinity)), from = Array.from({ length: n + 1 }, () => new Int32Array(M).fill(-1));
        best[0][0] = 0;
        // the area between two walls only grows with their distance: walls too far apart are passed over at once, and the search
        // from a wall stops where the home is already too small to beat the best one found (`rest`: least cost of what is still to come)
        const rest = new Float64Array(M + 1);
        for (let h = 1; h <= n; h++) {
          const goal = mix[list[h - 1]].area * f, before = best[h - 1], now = best[h], back = from[h];
          rest[M] = Infinity; for (let x = M - 1; x >= 0; x--) rest[x] = Math.min(before[x], rest[x + 1]);
          let far = h - 1;
          for (let y = h === n ? Math.max(h, M - 1) : h; y < M; y++) {       // the last home ends at the end of the run
            const end = areaAt[y];
            if (h < n) while (far < y) { const A = end - areaAt[far]; if (A > 2.2 * goal && A > 60) far++; else break; }
            for (let x = far; x < y; x++) {
              const A = end - areaAt[x], e = (A - goal) / goal, low = now[y] - 1e-12;
              if (A < goal && rest[x] + e * e >= low) break;
              const b0 = before[x]; if (b0 === Infinity) continue;
              const small = Math.max(0, 0.75 * least - A) / least, c = b0 + e * e + 8 * small * small;
              if (c < low && hasDoor(x, y)) { now[y] = c; back[y] = x; }
            }
          }
        }
        if (best[n][M - 1] === Infinity) return null;
        const cuts = [M - 1]; for (let h = n; h > 0; h--) cuts.unshift(from[h][cuts[0]]);
        return { cost: best[n][M - 1], cuts: cuts.map((k) => wallAt[k]), list };
      };
      // the same homes in a few orders: as planned, reversed, and with the largest at the corners of the run
      const corners = []; for (let k = 1; k < r.length; k++) if (r[k].z && r[k].z !== r[k - 1].z) corners.push(at[k] / at[r.length]);
      const byCorner = () => { const big = [...ordered].sort((x, y) => mix[y].area - mix[x].area), out = new Array(ordered.length).fill(null); for (const c of corners) { let q = Math.min(out.length - 1, Math.floor(c * out.length)); while (q < out.length && out[q]) q++; if (q < out.length && big.length) out[q] = big.shift(); } const rest = ordered.filter((t) => { const w = big.indexOf(t); if (w < 0) return false; big.splice(w, 1); return true; }); return out.map((t) => t || rest.shift()); };
      let sol = null;
      const orders = [ordered, [...ordered].reverse(), byCorner()];
      for (let n = ordered.length; n > 0 && !sol; n--) for (const [i, order] of orders.entries()) {
        const list = n === ordered.length ? order : [...order].sort((x, y) => mix[y].area - mix[x].area).slice(0, n);
        if (n < ordered.length ? i && orders.slice(0, i).some((o) => [...o].sort((x, y) => mix[y].area - mix[x].area).slice(0, n).join() === list.join()) : orders.slice(0, i).some((o) => o.join() === list.join())) continue;      // the same order again
        const q = place(list);
        if (q && (!sol || q.cost < sol.cost - 1e-9)) sol = q;
      }
      if (!sol) sol = { cuts: [0, r.length], list: [ordered[0]] };
      sol.list.forEach((t, j) => {
        const a = sol.cuts[j], k = sol.cuts[j + 1], id = plan.length;
        plan.push({ planned: t, door: r[Math.floor((a + k - 1) / 2)].door });
        for (let q = a; q < k; q++) owner[ri][q] = id;
        if (k < r.length) lines.push(r[k].z && r[k - 1].z === undefined ? { p: r[k].p, n: r[k - 1].n } : { p: r[k].p, n: r[k].n });
      });
      return;
    }
    ordered.forEach((t, j) => {
      const id = plan.length; plan.push({ planned: t, door: null });
      const wLeft = want.slice(j).reduce((x, y) => x + y, 0), target = cum + want[j] / wLeft * (runArea[ri] - cum);
      const first = si;
      while (si < r.length && (j === ordered.length - 1 || si === first || Math.abs(cum + sa[ri][si] - target) <= Math.abs(cum - target))) { owner[ri][si] = id; cum += sa[ri][si]; si++; }
      plan[id].door = r[Math.floor((first + si - 1) / 2)].door;
      if (si < r.length && j < ordered.length - 1) walls.push(r[si]);
    });
  });
  // each home is the union of the raster cells it owns (cells in the plate's axes, so party walls come out straight)
  const sq = (u, v) => { const h = g / 2 + 0.002; return { outer: [toW(u - h, v - h), toW(u + h, v - h), toW(u + h, v + h), toW(u - h, v + h)], holes: [] }; };
  const groups = plan.map(() => []);
  for (const [u, v, ri, i] of cells) { const id = owner[ri][i]; if (id >= 0) groups[id].push(sq(u, v)); }
  const units = [];
  // straight walls: cut the home zone along each party wall; a piece whose cells belong to one home is that home
  const exact = new Map();
  if (straight) {
    // where a core interrupts the corridor, the homes either side of it still meet behind or opposite the core
    const meets = (p, n) => { for (let t = 0.6; t < d + 1; t += 0.15) if (P.inRegion([p[0] + n[0] * t, p[1] + n[1] * t], unitZone)) return true; return false; };
    for (const A of runs) {
      const a = A.findLast((q) => !q.z);
      if (A.full && kr[runs.indexOf(A)] > 1) { const q = A[0], w = A[A.length - 1]; lines.push({ p: q.p, n: q.z && !w.z ? w.n : q.n }); }
      if (A.full || !a) continue;
      const u = [-a.n[1], a.n[0]];
      let hit = null;
      for (const B of runs) {
        const b = B.find((q) => !q.z);
        if (!b) continue;
        const gap = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), dot = a.n[0] * b.n[0] + a.n[1] * b.n[1];
        if (gap > 14 || gap < 0.6) continue;
        let p = null, turn = false;
        if (dot > 0.99 && Math.abs((b.p[0] - a.p[0]) * a.n[0] + (b.p[1] - a.p[1]) * a.n[1]) < 0.4) p = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
        else if (Math.abs(dot) < 0.1) { const t = ((b.p[0] - a.p[0]) * b.n[0] + (b.p[1] - a.p[1]) * b.n[1]) / (u[0] * b.n[0] + u[1] * b.n[1]); if (Math.abs(t) < 14) { p = [a.p[0] + u[0] * t, a.p[1] + u[1] * t]; turn = true; } }
        if (p && meets(p, a.n) && (!hit || turn < hit.turn || (turn === hit.turn && gap < hit.gap))) hit = { gap, p, n: a.n, turn, m: b.n };
      }
      if (hit?.turn) {
        // round a corner: the corner square goes whole to the side that already holds most of it
        const ri = runs.indexOf(A); let mine = 0, all = 0;
        for (const [x, y, r2, i] of cells) { const dx = x - hit.p[0], dy = y - hit.p[1]; if (dx * hit.n[0] + dy * hit.n[1] > 0 && dx * hit.m[0] + dy * hit.m[1] > 0 && Math.hypot(dx, dy) < 1.5 * d + 2) { all++; if (r2 === ri && owner[ri][i] === owner[ri][A.length - 1]) mine++; } }
        if (mine > all / 2) hit.n = hit.m;
      }
      if (hit) lines.push(hit);
    }
  }
  if (straight && lines.length) {
    const hair = 0.02, homeOf = [];
    const cuts = lines.flatMap(({ p, n }) => {
      const t = [-n[1] * hair / 2, n[0] * hair / 2], q = (k, sg) => [p[0] + n[0] * k + sg * t[0], p[1] + n[1] * k + sg * t[1]];
      const strip = (len) => [{ outer: P.ccw([q(-0.3, -1), q(len, -1), q(len, 1), q(-0.3, 1)]), holes: [] }], dist = (v) => Math.hypot(v[0] - p[0], v[1] - p[1]);
      const first = P.intersect(strip(d + 6), unitZone).sort((x, y) => Math.min(...x.outer.map(dist)) - Math.min(...y.outer.map(dist)))[0];
      return first ? strip(Math.max(...first.outer.map(dist)) + 0.2) : [];           // a little past the outside wall, so it cuts right through
    });
    for (const part of P.difference(unitZone, P.union(cuts))) {
      const box = P.bbox(part.outer), votes = new Map(); let n = 0;
      for (const [u, v, ri, i] of cells) { if (u < box.x0 || u > box.x1 || v < box.y0 || v > box.y1 || !P.inRegion([u, v], [part])) continue; const id = owner[ri][i]; votes.set(id, (votes.get(id) || 0) + 1); n++; }
      const [id, c] = [...votes].sort((x, y) => y[1] - x[1])[0] || [-1, 0];
      if (n) homeOf.push({ part, votes, id: id >= 0 && c >= 0.65 * n ? id : -1 });
    }
    // a piece that several homes share, or that holds a home with no piece of its own, stays cut by cells
    const has = new Set(homeOf.map((k) => k.id));
    const loose = (k) => k.id < 0 || [...k.votes].some(([id, c]) => id >= 0 && !has.has(id) && c > 4);
    const bad = new Set(homeOf.filter(loose).flatMap((k) => [...k.votes.keys()]));
    for (const k of homeOf) if (!bad.has(k.id)) exact.set(k.id, [...(exact.get(k.id) || []), k.part]);
    for (const [id, parts] of exact) exact.set(id, P.intersect(P.offset(P.offset(parts, hair), -hair / 2), unitZone));
  }
  groups.forEach((grp, id) => {
    if (!grp.length) return;
    if (exact.get(id)?.length) { const sh = exact.get(id); units.push({ shape: sh, area: P.regionArea(sh), planned: plan[id].planned, facade: null }); return; }
    let sh = P.intersect(P.unionAll([grp]), unitZone);
    sh = sh.map((x) => ({ outer: simplifyRing(x.outer, 0.35), holes: (x.holes || []).map((h) => simplifyRing(h, 0.35)) }));
    sh = P.intersect(sh, unitZone);
    const A = P.regionArea(sh);
    if (A > 0.5) units.push({ shape: sh, area: A, planned: plan[id].planned, facade: null });
  });
  // simplification can make neighbours overlap slightly: give any overlap to the earlier home
  for (let i = 1; i < units.length; i++) for (let j = 0; j < i; j++) {
    if (P.regionArea(P.intersect(units[i].shape, units[j].shape)) > 0.01) { units[i].shape = P.difference(units[i].shape, units[j].shape); units[i].area = P.regionArea(units[i].shape); }
  }
  // every scrap of the home zone (raster edges, simplification slivers) joins the nearest home
  if (units.length) {
    let rest = P.difference(unitZone, P.unionAll(units.map((x) => x.shape)));
    // The raster leaves a thin strip along the facade and the corridor that can run the whole length of the floor.
    // Joined whole to one home it stretches that home's outline across the building, so each home first takes the
    // part of the scraps that lies right beside it; only what is then left goes to the nearest home.
    if (P.regionArea(rest) > 0.01) {
      // in small steps, so a home does not reach round the end of a party wall into its neighbour's strip
      for (const reach of [0.12, 0.24, 0.36, 0.5]) units.forEach((x) => {
        if (!rest.length) return;
        // the scraps by their boxes first: growing a home costs far more than seeing that none lies near it
        const b = P.bbox(P.regionPts(x.shape)), m = 4 * reach + 0.02;
        if (!rest.some((s) => overlaps(P.bbox(s.outer), b, m))) return;
        const part = P.intersect(rest, P.offset(x.shape, reach));
        if (P.regionArea(part) < 1e-3) return;
        x.shape = P.union(x.shape, part); x.area = P.regionArea(x.shape);
        rest = P.difference(rest, part);
      });
    }
    for (const pc of rest) {
      if (P.shapeArea(pc) < 1e-4) continue;
      let bi = 0, bd = Infinity;
      units.forEach((x, i) => { const dd = P.regionDistance([pc], x.shape); if (dd < bd) { bd = dd; bi = i; } });
      if (bd < 1.5) { units[bi].shape = P.union(units[bi].shape, [pc]); units[bi].area = P.regionArea(units[bi].shape); }
    }
  }
  tidyPieces(units);
  // facade of each home: its longest stretch of outside wall (used for daylight, views and noise receptors)
  const inside = (q) => P.inRegion(q, unitZone) || P.inRegion(q, I) || P.inRegion(q, cores);
  for (const un of units) {
    let best = null, total = 0;
    for (const sh of un.shape) {
      const r = P.ccw(sh.outer);
      for (let k = 0; k < r.length; k++) {
        const a = r[k], b = r[(k + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.3) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];
        if (inside([m[0] + n[0] * 0.45, m[1] + n[1] * 0.45])) continue;      // party wall or corridor side
        total += L;
        if (!best || L > best.L) best = { L, p: m, n };
      }
    }
    un.facade = best ? { p: best.p, n: best.n, w: total } : null;
  }
  // a home without any outside wall would have no window: it joins its closest neighbour
  for (let a = units.length - 1; a >= 0 && units.length > 1; a--) {
    if (units[a].facade) continue;
    let bj = -1, bd = Infinity;
    units.forEach((o, b) => { if (b === a || !o.facade) return; const dd = P.regionDistance(units[a].shape, o.shape); if (dd < bd) { bd = dd; bj = b; } });
    if (bj < 0 || bd > 0.3) continue;
    units[bj].shape = P.union(units[bj].shape, units[a].shape); units[bj].area = P.regionArea(units[bj].shape);
    units.splice(a, 1);
  }
  // quality gate: if the corridor does not reach most of the plate (very deep or irregular wings), the result
  // would be a few huge homes; let the facade-strip method plan this plate instead
  const maxT = Math.max(...types.map(([, v]) => v.area));
  if (units.length < 0.75 * Math.round(Au / avgArea) || units.some((x) => x.area > 2.2 * maxT)) return null;
  return units.length ? units : null;
}
/** Half the length of a core zone: escape distances are measured to the edge of the core, not its centre. */
const CORE_HALF = STAIR_LEN / 2;
/**
 * Build an 8-neighbour corridor walk graph on sampled corridor points `pts`.
 * Uses a spatial hash so construction is O(N).
 */
function buildCorridorGraph(pts, stepHint = null) {
  const n = pts.length;
  const adj = Array.from({ length: n }, () => []);
  if (n < 2) return { adj, step: stepHint || 0.9 };
  let step = stepHint;
  if (!step) {
    let minD = Infinity;
    const lim = Math.min(n, 200);
    for (let i = 0; i < lim; i++) {
      for (let j = i + 1; j < lim; j++) {
        const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
        if (d > 1e-4 && d < minD) minD = d;
      }
    }
    step = Number.isFinite(minD) ? minD : 0.9;
  }
  const maxEdge = step * Math.SQRT2 + Math.max(0.05, step * 0.08);
  const cell = Math.max(0.5, maxEdge);
  const hash = new Map();
  const hk = (ix, iy) => `${ix},${iy}`;
  for (let i = 0; i < n; i++) {
    const ix = Math.floor(pts[i][0] / cell), iy = Math.floor(pts[i][1] / cell);
    const k = hk(ix, iy);
    let bucket = hash.get(k);
    if (!bucket) { bucket = []; hash.set(k, bucket); }
    bucket.push(i);
  }
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const ix = Math.floor(p[0] / cell), iy = Math.floor(p[1] / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = hash.get(hk(ix + dx, iy + dy));
        if (!bucket) continue;
        for (const j of bucket) {
          if (j <= i) continue;
          const w = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]);
          if (w > 1e-4 && w <= maxEdge) {
            adj[i].push([j, w]);
            adj[j].push([i, w]);
          }
        }
      }
    }
  }
  return { adj, step };
}

function dijkstraMulti(adj, initDist) {
  return shortestWalks(adj, initDist.slice());
}

const pointToRegionDist = (p, R) => Math.min(...R.map((s) => (
  P.inShape(p, s) ? 0 : Math.min(P.ringDist(p, s.outer), ...(s.holes || []).map((h) => P.ringDist(p, h)))
)));

/**
 * Dead end measured ALONG THE CORRIDOR WALK: the longest walked corridor distance from any corridor point
 * back to a point with two independent ways to different stairs (or to the sole stair when only one is reachable).
 *
 * Uses the same corridor walk graph as escape distance (`buildCorridorGraph`).
 * For two reachable stairs a, b, the dead-end stub length of point u before joining the corridor between a and b is
 *   stub(u, a, b) = max(0, (d(u, a) + d(u, b) - d(a, b)) / 2),
 * which measures exact walked distance even when a dead end bends 90°/180° around corners.
 * When `cores` are passed as point centres (without `opts.stairShapes`), CORE_HALF is subtracted when the stub
 * terminates directly at a core centre.
 */
export function deadEndLength(pts, cores, opts = {}) {
  if (!cores.length) return Infinity;
  if (!pts.length) return 0;
  const { adj, step } = buildCorridorGraph(pts, opts.step || null);
  const stairShapes = opts.stairShapes || null;
  const kCount = cores.length;

  // Shortest corridor walk distance from every corridor point to each stair/core
  const distTo = [];
  const seeds = [];
  for (let c = 0; c < kCount; c++) {
    const init = new Array(pts.length).fill(Infinity);
    const seedList = [];
    if (stairShapes && stairShapes[c]) {
      const sh = [stairShapes[c]];
      for (let i = 0; i < pts.length; i++) {
        const d = pointToRegionDist(pts[i], sh);
        if (d <= Math.max(1.2, step * 1.4)) {
          init[i] = d;
          seedList.push(i);
        }
      }
    }
    if (!seedList.length) {
      let bestI = 0, bestD = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - cores[c][0], pts[i][1] - cores[c][1]);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      init[bestI] = bestD;
      seedList.push(bestI);
    }
    seeds.push(seedList);
    distTo.push(dijkstraMulti(adj, init));
  }

  // Pairwise corridor walk distance between stairs a and b
  const pairDist = Array.from({ length: kCount }, () => new Array(kCount).fill(Infinity));
  for (let a = 0; a < kCount; a++) {
    pairDist[a][a] = 0;
    for (let b = a + 1; b < kCount; b++) {
      let best = Infinity;
      for (const sb of seeds[b]) {
        if (distTo[a][sb] < best) best = distTo[a][sb];
      }
      // Fallback if seeds are slightly offset: minimum sum over any bridge point u
      if (!Number.isFinite(best)) {
        for (let u = 0; u < pts.length; u++) {
          const s = distTo[a][u] + distTo[b][u];
          if (s < best) best = s;
        }
      }
      pairDist[a][b] = best;
      pairDist[b][a] = best;
    }
  }

  const subtractHalf = !stairShapes;
  let worst = 0;
  for (let u = 0; u < pts.length; u++) {
    // Collect stairs reachable along the corridor from u
    const reach = [];
    for (let c = 0; c < kCount; c++) {
      if (Number.isFinite(distTo[c][u])) reach.push(c);
    }
    if (!reach.length) {
      // Disconnected corridor fragment: fall back to nearest core distance
      const near = Math.min(...cores.map((c) => Math.hypot(c[0] - pts[u][0], c[1] - pts[u][1])));
      worst = Math.max(worst, Math.max(0, subtractHalf ? near - CORE_HALF : near));
      continue;
    }
    reach.sort((a, b) => distTo[a][u] - distTo[b][u]);
    const nearC = reach[0];
    const dNear = distTo[nearC][u];
    if (reach.length === 1) {
      worst = Math.max(worst, Math.max(0, subtractHalf ? dNear - CORE_HALF : dNear));
      continue;
    }
    // With >= 2 reachable stairs, find the shortest dead-end stub back to any corridor path between two stairs
    let bestStub = dNear;
    let endsAtCore = true;
    for (let ia = 0; ia < reach.length; ia++) {
      for (let ib = ia + 1; ib < reach.length; ib++) {
        const a = reach[ia], b = reach[ib];
        const dab = pairDist[a][b];
        if (!Number.isFinite(dab)) continue;
        const stub = Math.max(0, (distTo[a][u] + distTo[b][u] - dab) / 2);
        if (stub < bestStub - 1e-6) {
          bestStub = stub;
          endsAtCore = Math.abs(Math.min(distTo[a][u], distTo[b][u]) - stub) <= step * 0.85;
        }
      }
    }
    // Corridor grid cells along a 2-cell-wide ribbon between stairs have tiny transverse offset (<= step)
    if (!endsAtCore && bestStub <= step * 1.15) bestStub = 0;
    const adjusted = subtractHalf && endsAtCore ? Math.max(0, bestStub - CORE_HALF) : bestStub;
    worst = Math.max(worst, adjusted);
  }
  return worst;
}
/**
 * Core positions along the corridor. esc = { dead, twoWays }: when the building needs two stairs (twoWays), the cores
 * are set towards the two ends of the corridor so no dead end is longer than `dead` and the stairs are far apart;
 * a corridor short enough for one central core keeps one. Then cores are added until every point is within reach.
 */
function placeCores(corr0, maxReach, minN, esc) {
  // with two-way escape the work is done in the plate's own axes, so a turned or moved building gets the same cores
  const th = esc?.twoWays && esc.axis != null ? esc.axis : 0, o = th ? P.regionCentroid(corr0) : [0, 0];
  const corr = th ? P.mapRegion(corr0, (p) => P.rot(p, o, -th)) : corr0;
  const pts = gridIn(corr, 0.9);
  if (!pts.length) return [];
  const cen = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  const nearest = (q) => { let b = pts[0], bd = Infinity; for (const p of pts) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd - 1e-9) { bd = d; b = p; } } return b; };
  const farthest = (q) => { let b = pts[0], bd = -1; for (const p of pts) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > bd + 1e-9) { bd = d; b = p; } } return b; };
  let chosen;
  const A = esc?.twoWays ? farthest(cen) : null, B = A ? farthest(A) : null, span = A ? Math.hypot(B[0] - A[0], B[1] - A[1]) : 0;
  if (A && span > 2 * (esc.dead + CORE_HALF)) {
    // long corridor: one core towards each end, set in from the end by most of the dead-end allowance
    const inset = Math.min(0.8 * esc.dead + CORE_HALF, span / 4), t = inset / span;
    chosen = [nearest([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]), nearest([B[0] + (A[0] - B[0]) * t, B[1] + (A[1] - B[1]) * t])];
  } else chosen = [nearest(cen)];
  const dist = pts.map((p) => Math.min(...chosen.map((c) => Math.hypot(p[0] - c[0], p[1] - c[1]))));
  const push = (q) => { chosen.push(q); for (let i = 0; i < pts.length; i++) dist[i] = Math.min(dist[i], Math.hypot(pts[i][0] - q[0], pts[i][1] - q[1])); };
  for (let k = 0; k < 8; k++) {
    let far = 0;
    for (let i = 1; i < pts.length; i++) if (dist[i] > dist[far]) far = i;
    if (dist[far] <= maxReach && chosen.length >= minN) break;
    push(pts[far]);
  }
  // bent or branching corridors: any arm still longer than the dead-end allowance gets its own core
  if (esc?.twoWays) for (let k = 0; k < 6 && chosen.length < 8 && deadEndLength(pts, chosen) > esc.dead + 0.05; k++) {
    let q = null, qd = -1, qc = null;
    for (const p of pts) {
      let near = Infinity, nc = null;
      for (const c of chosen) { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < near) { near = d; nc = c; } }
      const two = chosen.some((c) => c !== nc && (c[0] - p[0]) * (nc[0] - p[0]) + (c[1] - p[1]) * (nc[1] - p[1]) < 0);
      if (!two && near > qd) { qd = near; q = p; qc = nc; }
    }
    if (!q || qd <= CORE_HALF) break;
    const t = Math.min(0.9, (0.8 * esc.dead + CORE_HALF) / qd);
    const add = nearest([q[0] + (qc[0] - q[0]) * t, q[1] + (qc[1] - q[1]) * t]);
    if (chosen.some((c) => Math.hypot(c[0] - add[0], c[1] - add[1]) < 2 * CORE_HALF)) break;
    push(add);
  }
  return chosen.map((c) => ({ c: th ? P.rot(c, o, th) : c, a: localDir(pts, c, 9) + th }));
}

// ---------------------------------------------------------------- unit mix optimiser
/** Counts per type that fit the frontage while following the target shares as closely as possible. */
export function optimiseMix(frontage, depth, mix) {
  const types = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0);
  const tot = types.reduce((t, [, v]) => t + v.share, 0) || 1;
  const w = Object.fromEntries(types.map(([k, v]) => [k, v.area / depth]));
  const r = Object.fromEntries(types.map(([k, v]) => [k, v.share / tot]));
  const avgW = types.reduce((t, [k]) => t + r[k] * w[k], 0) || 1;
  if(hasUnitBounds(mix)) {
    const keys=types.map(([k])=>k),bounds=Object.fromEntries(types.map(([k,v])=>[k,unitBounds(v)]));
    if(!keys.length||!(frontage>0)||!(depth>0))return {counts:{},widths:w,boundsMet:false};
    // Integer planning with bounded shares. Prefer larger feasible counts near the target capacity.
    for(let N=Math.min(1000,Math.max(1,Math.floor(frontage/avgW)+2));N>=1;N--) {
      const lo=Object.fromEntries(keys.map(k=>[k,Math.ceil(N*bounds[k].minShare/100-1e-9)]));
      const hi=Object.fromEntries(keys.map(k=>[k,Math.floor(N*bounds[k].maxShare/100+1e-9)]));
      if(keys.some(k=>lo[k]>hi[k])||keys.reduce((s,k)=>s+lo[k],0)>N||keys.reduce((s,k)=>s+hi[k],0)<N)continue;
      const n={...lo},cost=(k,v)=>(v-N*r[k])**2;
      for(let left=N-keys.reduce((s,k)=>s+n[k],0);left>0;left--) {
        const k=keys.filter(k=>n[k]<hi[k]).sort((a,b)=>(cost(a,n[a]+1)-cost(a,n[a]))-(cost(b,n[b]+1)-cost(b,n[b])))[0];n[k]++;
      }
      let need=keys.reduce((s,k)=>s+n[k]*w[k],0);
      while(need>frontage+1e-9) {
        let best=null;
        for(const a of keys)for(const b of keys)if(n[a]>lo[a]&&n[b]<hi[b]&&w[a]>w[b]+1e-9) {
          const score=(cost(a,n[a]-1)-cost(a,n[a])+cost(b,n[b]+1)-cost(b,n[b]))/(w[a]-w[b]);
          if(!best||score<best.score)best={a,b,score};
        }
        if(!best)break;n[best.a]--;n[best.b]++;need-=w[best.a]-w[best.b];
      }
      if(need<=frontage+1e-9)return {counts:n,widths:w,boundsMet:true};
    }
    // A small floor may not admit the requested integer shares. Keep useful geometry and report deviations.
    const fallback=optimiseMix(frontage,depth,Object.fromEntries(types.map(([k,v])=>[k,{share:v.share,area:v.area}])));
    return {...fallback,boundsMet:false};
  }
  let best = null;
  for (let N = Math.max(1, Math.floor(frontage / avgW) + 2); N >= 1; N--) {
    const n = Object.fromEntries(types.map(([k]) => [k, Math.round(N * r[k])]));
    // largest-remainder so the counts add up to N
    let s = Object.values(n).reduce((a, b) => a + b, 0);
    const order = types.map(([k]) => k).sort((a, b) => (N * r[b] - Math.floor(N * r[b])) - (N * r[a] - Math.floor(N * r[a])));
    for (let i = 0; s < N && i < order.length * 3; i++) { n[order[i % order.length]]++; s++; }
    for (let i = order.length - 1; s > N && i >= -order.length * 3; i--) { const k = order[(i + order.length * 3) % order.length]; if (n[k] > 0) { n[k]--; s--; } }
    const need = types.reduce((t, [k]) => t + n[k] * w[k], 0);
    if (need <= frontage * 1.0) { best = n; break; }
  }
  return { counts: best || {}, widths: w };
}

/** Interleave the unit types along the facade, larger homes at the strip ends (corners). */
function sequence(counts, widths) {
  const keys = Object.keys(counts).filter((k) => counts[k] > 0);
  const total = keys.reduce((t, k) => t + counts[k], 0);
  const out = [];
  const acc = Object.fromEntries(keys.map((k) => [k, 0]));
  for (let i = 0; i < total; i++) {
    let pick = null, best = -Infinity;
    for (const k of keys) {
      if (acc[k] >= counts[k]) continue;
      const want = ((i + 1) * counts[k]) / total - acc[k];
      if (want > best) { best = want; pick = k; }
    }
    acc[pick]++; out.push(pick);
  }
  return out;
}

const classify = (area, mix) => {
  let best = null, bd = Infinity;
  const bounded=hasUnitBounds(mix);
  for (const [k, v] of Object.entries(mix)) { if (!(v.area > 0)||(!(v.share>0)&&(bounded||k==='b4'))) continue; const d = Math.abs(area - v.area); if (d < bd) { bd = d; best = k; } }
  return best;
};

/**
 * The type of every home of a floor. A built home seldom has the exact size it was planned with, and its size often
 * suits two types (a 100 m² home can be a 2-bed or a 3-bed): labelling each home on its own let the mix drift, always
 * towards the types whose size range is widest. Here the homes are labelled together: every home gets a type whose
 * size range it lies in, larger homes never get a smaller type than smaller homes, and among those the labelling
 * nearest the asked shares wins, then the one nearest the target sizes. A home outside every range gets the type
 * nearest its size. Returns the types in the order of `units`.
 */
export function assignTypes(units, mix) {
  const types = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0).map(([k, v]) => ({ k, share: v.share, ...unitBounds(v) })).sort((a, b) => a.area - b.area);
  const out = units.map((u) => classify(u.area, mix));
  const fits = units.map((u, i) => ({ i, a: u.area })).filter(({ a }) => types.some((t) => a >= t.minArea && a <= t.maxArea)).sort((x, y) => x.a - y.a || x.i - y.i);
  const n = fits.length, N = units.length, tot = types.reduce((t, v) => t + v.share, 0);
  if (!n) return out;
  // homes outside every range are already given: they count towards the shares
  const inFits = new Set(fits.map((f) => f.i)), given = (k) => out.filter((t, i) => t === k && !inFits.has(i)).length;
  // best[j] = cheapest labelling of the j smallest homes with the types so far
  let best = new Float64Array(n + 1).fill(Infinity), back = [];
  best[0] = 0;
  for (const t of types) {
    const want = N * t.share / tot - given(t.k), next = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1).fill(-1);
    for (let i = 0; i <= n; i++) {
      if (best[i] === Infinity) continue;
      let size = 0;
      for (let j = i; j <= n; j++) {
        if (j > i) { const a = fits[j - 1].a; if (a < t.minArea || a > t.maxArea) break; size += SIZE_WEIGHT * ((a - t.area) / t.area) ** 2; }
        const c = best[i] + Math.abs(j - i - want) + size;
        if (c < next[j] - 1e-9) { next[j] = c; from[j] = i; }
      }
    }
    best = next; back.push(from);
  }
  if (best[n] === Infinity) return out;                // the size ranges leave gaps no ordered labelling can bridge
  for (let k = types.length - 1, j = n; k >= 0; k--) { const i = back[k][j]; for (let q = i; q < j; q++) out[fits[q].i] = types[k].k; j = i; }
  return out;
}
/** How much a home away from its type's target size counts against one home too many or too few of a type. */
const SIZE_WEIGHT = 2;

/** Lifts and stairs of a floor whose cores also serve the building standing on it: never fewer than that building has. */
const atLeast = (own, above) => (above ? { ...own, ...Object.fromEntries(['lifts', 'service', 'fire', 'stairs', 'area'].map((k) => [k, Math.max(own[k] || 0, above[k] || 0)])) } : own);

/** Mix deviation of a list of homes: half the sum of |built share − asked share|, in percentage points. */
export function mixDeviation(types, mix) {
  const active = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0), tot = active.reduce((t, [, v]) => t + v.share, 0) || 1, n = types.length;
  if (!n) return 0;
  const built = {}; for (const t of types) built[t] = (built[t] || 0) + 1;
  const want = Object.fromEntries(active.map(([k, v]) => [k, v.share / tot]));
  return 50 * [...new Set([...Object.keys(built), ...Object.keys(want)])].reduce((t, k) => t + Math.abs((built[k] || 0) / n - (want[k] || 0)), 0);
}
/** The smallest deviation n homes can have at all (whole homes only). */
function leastDeviation(n, mix) {
  const active = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0), tot = active.reduce((t, [, v]) => t + v.share, 0) || 1;
  const rows = active.map(([k, v]) => ({ k, w: n * v.share / tot })), list = rows.flatMap(({ k, w }) => Array(Math.floor(w + 1e-9)).fill(k));
  for (const { k } of rows.sort((a, b) => (b.w % 1) - (a.w % 1))) { if (list.length >= n) break; list.push(k); }
  return mixDeviation(list, mix);
}
/** Share of the homes' wall length that runs along the plate's axes. */
function squareShare(units, axis) {
  let sq = 0, all = 0;
  for (const u of units) for (const { outer: o } of u.shape) o.forEach((a, i) => {
    const b = o[(i + 1) % o.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) return;
    const q = (Math.atan2(b[1] - a[1], b[0] - a[0]) - axis) / (Math.PI / 2);
    all += len; if (Math.abs(q - Math.round(q)) * 90 < 1.5) sq += len;
  });
  return all ? sq / all : 1;
}
/**
 * Corner homes of deep plates. The square of floor outside a corner of the corridor goes whole to one home, so on a deep
 * plate every corner home is a large one (12 × 12 m before it has a front door) and the homes beside them stay small.
 * Here the home round the corner may take a strip of that square along the wall the two share: the wall moves out from the
 * corridor corner by t metres and stays square to the facade. Both homes keep their front doors. `cost(homes)` rates a list
 * of homes; strips are moved only where it falls. Returns new homes, or null when nothing is gained.
 */
function shareCorners(units, corridor, cost) {
  const moves = [], at = (p) => units.findIndex((u) => P.inRegion(p, u.shape));
  for (const { outer } of corridor) {
    const ring = P.ccw(outer).filter((q, i, r) => Math.hypot(q[0] - r[(i + 1) % r.length][0], q[1] - r[(i + 1) % r.length][1]) > 0.02);
    ring.forEach((p, i) => {
      const a = ring[(i - 1 + ring.length) % ring.length], b = ring[(i + 1) % ring.length], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const ua = [(p[0] - a[0]) / la, (p[1] - a[1]) / la], ub = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
      if (ua[0] * ub[1] - ua[1] * ub[0] < 0.99) return;            // only square corners that stick out
      const n1 = [ua[1], -ua[0]], n2 = [ub[1], -ub[0]], pt = (x, y) => [p[0] + n1[0] * x + n2[0] * y, p[1] + n1[1] * x + n2[1] * y];
      const from = at(pt(3, 3));
      if (from < 0) return;
      for (const turn of [false, true]) {
        const q = (x, y) => (turn ? pt(y, x) : pt(x, y)), to = at(q(3, -0.4));                // the home beyond the wall that runs out from the corner
        if (to < 0 || to === from || at(q(3, 0.4)) !== from) continue;
        // how far the corner home reaches past the wall: it keeps at least CORNER_ROOM of that, and more than it gives
        const deep = Math.max(...P.regionPts(units[from].shape).map((v) => { const n = turn ? n1 : n2; return (v[0] - p[0]) * n[0] + (v[1] - p[1]) * n[1]; }));
        const strips = [];
        for (let t = 1; t <= Math.min(0.55 * deep, deep - CORNER_ROOM); t += 0.5) {
          const strip = P.intersect(units[from].shape, [{ outer: P.ccw([q(0, 0), q(60, 0), q(60, t), q(0, t)]), holes: [] }]);
          strips.push({ t, strip, area: P.regionArea(strip) });
        }
        if (strips.length) moves.push({ from, to, strips, pick: null });
      }
    });
  }
  if (!moves.length) return null;
  const homes = () => { const h = units.map((u) => ({ area: u.area })); for (const m of moves) if (m.pick) { h[m.from].area -= m.pick.area; h[m.to].area += m.pick.area; } return h; };
  const start = cost(homes());
  let best = start;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const m of moves) {
      if (moves.some((o) => o !== m && o.pick && (o.from === m.from || o.to === m.from || o.from === m.to))) continue;      // one strip per corner home
      const was = m.pick; let keep = was;
      for (const o of [null, ...m.strips]) { m.pick = o; const c = cost(homes()); if (c < best - 1e-6) { best = c; keep = o; } }
      m.pick = keep; if (keep !== was) moved = true;
    }
    if (!moved) break;
  }
  if (best >= start - 1e-6) return null;
  const out = units.map((u) => ({ ...u }));
  for (const m of moves) if (m.pick) {
    const rest = P.difference(out[m.from].shape, m.pick.strip), grown = P.offset(P.offset(P.union(out[m.to].shape, m.pick.strip), 0.01), -0.01);
    const more = P.difference(grown, P.unionAll(out.flatMap((u, i) => (i === m.to ? [] : [i === m.from ? rest : u.shape]))));
    if (rest.length !== 1 || more.length !== 1 || more[0].holes?.length) continue;         // never a home in two pieces
    out[m.from].shape = rest; out[m.from].area = P.regionArea(rest);
    out[m.to].shape = more; out[m.to].area = P.regionArea(more);
  }
  return out;
}
/** Least depth a corner home keeps behind the wall that moves (m): a room and a passage. Concept assumption. */
const CORNER_ROOM = 5;

/**
 * Homes of a corridor plate, set out so the BUILT homes match the asked mix.
 * On a plate with few homes the corners decide much of the sizes (a corner home cannot be cut smaller), so a plan
 * that starts with exactly the asked homes can end with twice the asked 2- and 3-beds. When the built mix is further
 * from the asked one than whole homes explain, the plate is set out again from a few other starting programmes and
 * the result nearest the asked mix and average size is kept. Only the starting programme changes: every result is measured against
 * the asked mix and sizes, and one whose walls are less square than the first is never taken.
 */
function tiledHomes(...plate) {
  // a building a few floors lower has the same plate
  const key = JSON.stringify(plate);
  if (!tiledCache.has(key)) { if (tiledCache.size > 60) tiledCache.clear(); tiledCache.set(key, tileForMix(...plate)); }
  return tiledCache.get(key)?.map((u) => ({ ...u })) || null;
}
const tiledCache = new Map();
function tileForMix(I, unitZone, d, mix, cores) {
  const shared = {}, first = tileFromCorridor(I, unitZone, d, mix, cores, shared);
  const types = Object.entries(mix).filter(([, v]) => v.share > 0 && v.area > 0).sort((a, b) => a[1].area - b[1].area);
  if (!first || types.length < 2) return first;
  const bounds = Object.fromEntries(types.map(([k, v]) => [k, unitBounds(v)]));
  const askedArea = types.reduce((t, [, v]) => t + v.share * v.area, 0) / types.reduce((t, [, v]) => t + v.share, 0);
  const measure = (units) => {
    const t = assignTypes(units, mix), out = units.filter((u, i) => { const b = bounds[t[i]]; return !b || u.area < b.minArea || u.area > b.maxArea; }).length;
    const dev = mixDeviation(t, mix), drift = Math.abs(units.reduce((n, u) => n + u.area, 0) / units.length / askedArea - 1);
    return { units, drift, cost: dev + 40 * (out / units.length + drift), spare: dev - leastDeviation(units.length, mix) + 40 * out / units.length };
  };
  let best = measure(first);
  if (best.spare <= MIX_SPARE) return first;
  const axis = plateAxis(unitZone), square = squareShare(first, axis);
  const byShare = [...types].sort((a, b) => b[1].share - a[1].share).map(([k]) => k), small = types[0][0], ends = new Set([small, types.at(-1)[0]]);
  const programme = (share, size) => Object.fromEntries(types.map(([k, v]) => [k, { share: share(k, v), area: v.area * size }]).filter(([, v]) => v.share > 0));
  const asked = (k, v) => v.share, noSmall = (k, v) => (k === small ? 0 : v.share), top = (n) => (k, v) => (byShare.indexOf(k) < n ? v.share : 0), outer = (k, v) => (ends.has(k) ? 2 * v.share : v.share);
  const rate = (homes) => measure(homes).cost, corners = (units) => shareCorners(units, I, rate);
  const consider = (units) => {
    if (!units) return;
    for (const v of [units, corners(units)]) {
      const m = v && measure(v);
      if (m && m.cost < best.cost - 1e-6 && squareShare(v, axis) >= square - 0.002) best = m;
    }
  };
  consider(first);
  const good = () => best.spare <= MIX_SPARE && best.drift <= 0.15;   // near the asked mix, and homes of about the asked average size
  if (good()) return best.units;
  for (const [share, size] of [[asked, 0.9], [noSmall, 0.9], [top(1), 1], [top(2), 1], [outer, 1.1], [asked, 1.1], [outer, 0.9]]) {
    const units = tileFromCorridor(I, unitZone, d, programme(share, size), cores, shared);
    consider(units);
    if (good()) break;
  }
  return best.units;
}
/** Deviation (percentage points, beyond what whole homes explain) that is good enough to stop looking. */
const MIX_SPARE = 3;

// ---------------------------------------------------------------- floor layout
/**
 * `above` is what the buildings standing on this one bring down: { cores, zone (their cores and corridors), stairs, core }.
 * Lifts and stairs run through to the ground, so those cores are kept here at the same place and size.
 */
export function layoutMass(m, project, floor=0, above=null) {
  const kind = m.use;
  const F = m.shapes;
  const gross = P.regionArea(F);
  // m.planFit: this building's own plan settings chosen by the best-fit test (floor-plan-fit.js)
  const rules = project.rules, U = m.planFit ? { ...project.units, ...m.planFit } : project.units;
  const base = { kind, gross, units: [], cores: [], corridor: [], nia: 0, eff: 0, mix: {}, maxTravel: 0, core: null, depth: 0 };
  if (!gross) {if(m.corePlan){const access=coreGeometry(m.corePlan,floor,F);return {...base,access,core:access.core};}return base;}
  // an open floor under homes: their stairs and lifts come straight down through it, with a way out on the ground
  const kept = setOutKept(m) && !m.corePlan && (!m.details || (detailsOf(m).cores && !detailsOf(m).custom_cores && detailsOf(m).core_access === 'legacy')), ground = kept && floor === 0 && m.base < 0.1;
  // an office cut into parts keeps its plan where its core takes the cores above; else the general floor, never with more net area than its own plan has
  if (kept && above?.corePlans?.length && kind === 'office' && m.officePlan) {
    const need = atLeast(needOf(kind, m, 0, gross, m.base + bodyHeight(m), rules), above.core), own = officeFloor(m, F, { need, rules, corridor: U.corridor_w, ground, streets: streetsOf(project.site) }).layout;
    if (own && P.regionArea(P.difference(above.cores, P.offset(own.cores, 0.35))) < 0.5) return ownLayout(own);
    const { officePlan, ...bare } = m, plain = layoutMass(bare, project, floor, above), nia = own ? Math.min(plain.nia, own.eff * gross) : plain.nia;
    return { ...plain, nia, eff: nia / gross, office: { ...plainOffice(m, plain, 'given_core'), nia } };
  }
  if (kept && above?.corePlans?.length && ['retail', 'office', 'parking'].includes(kind)) return openFloor(m, kind, F, { above, rules, ground, streets: streetsOf(project.site), core: atLeast(coreNeed(kind, m.floors, 0, gross, m.base + bodyHeight(m), rules), above.core) });
  // a building planned as an office (office-plan.js); an outline that takes no such plan keeps the general one and says why
  if (kind === 'office' && m.officePlan) {
    const { officePlan, ...bare } = m, fits = kept && !above, off = fits ? officeFloor(m, F, { need: needOf(kind, m, 0, gross, m.base + bodyHeight(m), rules), rules, corridor: U.corridor_w, ground, streets: streetsOf(project.site) }) : { why: 'given_core' };
    if (off.layout) return ownLayout(off.layout);
    const plain = layoutMass(bare, project, floor, above); return { ...plain, office: plainOffice(m, plain, off.why) };
  }
  if (kind === 'parking') {
    if(m.corePlan){const access=coreGeometry(m.corePlan,floor,F),usable=Math.max(0,gross-P.regionArea([...access.cores,...access.corridor]));return {...base,cores:access.cores,corridor:access.corridor,core:access.core,access,bays:Math.floor(usable*.85/30),nia:usable*.85,eff:usable*.85/gross};}
    const through = above ? P.intersect(above.cores, F) : [], usable = Math.max(0, gross - P.regionArea(through));
    return { ...base, cores: through, core: through.length ? above.core : null, bays: Math.floor((usable * 0.85) / 30), nia: usable * 0.85, eff: usable * 0.85 / gross };
  }
  // homes of fixed sizes fitted to the plot (module-fit.js): the stored plan is the floor, while the outline is unchanged
  if (kind === 'residential') {
    const mp = modulePlanUnits(m);
    if (mp) {
      const o = { ...base, units: mp.units, cores: mp.cores, corridor: mp.corridor, depth: mp.depth, modulePlan: true };
      o.mix = mp.units.reduce((t, u) => ((t[u.type] = (t[u.type] || 0) + 1), t), {});
      o.nia = mp.units.reduce((t, u) => t + u.area, 0);
      o.eff = o.nia / gross;
      o.core = coreNeed(kind, m.floors, mp.units.length, gross, m.base + bodyHeight(m), rules);
      Object.assign(o, walkTravel(o, F));
      Object.assign(o, escape(o, F));
      return o;
    }
  }
  const c = U.corridor_w;
  const mix = kind === 'hotel' ? { key: { share: 100, area: 32 } } : U.mix;
  const wantDepth = kind === 'office' ? U.office_depth : kind === 'retail' ? 14 : kind === 'hotel' ? 8 : U.unit_depth;
  // the corridor and depth are set out on the plate outline without its small jogs (balcony recesses, notches)
  const Fs = F.map((s) => ({ outer: simplifyRing(s.outer, 1.2), holes: (s.holes || []).map((h) => simplifyRing(h, 1.2)) }));
  const hw = P.halfWidth(Fs);
  const top = m.base + bodyHeight(m);

  // The plan set out from a clean core (set-out.js); the freer method below serves outlines it cannot. See
  // setOutKept for which buildings it plans.
  const clear = setOutKept(m);
  if (kept) {
    const done = setOutFloor(m, kind, F, Fs, { mix, c, rules, top, gross, above });
    if (done) return ground && m.floors > 1 && kind !== 'office' ? homeLobby(done, streetsOf(project.site), rules.quick_plans ? null : misfits) : done;
  }

  // the floors above the ground, and a quick look followed by the full plan, ask for the same free plan: it is made once
  const make = () => freeLayout(m, project, floor, { above, base, kind, F, Fs, hw, top, U, c, mix, wantDepth, rules, gross, kept, clear });
  const { quick_plans, ...same } = rules;
  let free;
  if (m.details || m.corePlan || !kept) free = make();
  else {
    const key = JSON.stringify([kind, m.floors, m.ftf, m.base, top, F, U, same, above]);
    if (!freeCache.has(key)) { if (freeCache.size > 60) freeCache.clear(); freeCache.set(key, make()); }
    free = ownLayout(freeCache.get(key));
  }
  return ground && m.floors > 1 && kind !== 'office' && kind !== 'retail' ? homeLobby(free, streetsOf(project.site), quick_plans ? null : misfits) : free;
}
const freeCache = new Map();
/** A layout of one's own: its homes, mix and core can be changed without touching the plan it was made from. */
export const ownLayout = (L) => ({ ...L, units: (L.units || []).map((u) => ({ ...u })), mix: { ...L.mix }, core: L.core && { ...L.core } });
/** The freer method: homes tiled from a corridor drawn along the middle of the plate, for outlines set-out.js cannot plan. */
function freeLayout(m, project, floor, { above, base, kind, F, Fs, hw, top, U, c, mix, wantDepth, rules, gross, kept, clear }) {
  const out = { ...base };
  // depth of the facade zone: as deep as the brief asks, but leave room for a corridor
  let d = Math.min(wantDepth, hw - c / 2 - 0.05);
  // the widest point decides hw; make sure the depth also leaves a corridor in the TYPICAL wings
  // (morphological opening: the parts of the plate at least 2d + c wide must still be most of it)
  if (d >= 4.5) {
    const A0 = P.regionArea(Fs);
    for (let dd = d; dd >= 4.5; dd -= 0.25) {
      const r = dd + c / 2, op = P.offset(P.offset(Fs, -r), r);
      if (P.regionArea(op) >= 0.9 * A0) { d = dd; break; }
      if (dd - 0.25 < 4.5) d = Math.max(4.5, Math.min(d, dd - 0.25 + 0.25));
    }
  }
  let singleAspect = false;
  if (d < 4.5) { d = Math.max(3, 2 * hw - 0.05); singleAspect = true; }
  let I = singleAspect ? [] : P.offset(Fs, -d);
  let R = I.length ? P.offset(I, -c) : [];

  // first estimate of the cores (needs the number of homes, which depends on the cores: two passes)
  const perim = F.reduce((t, s) => t + [s.outer, ...(s.holes || [])].reduce((u, r) => u + r.reduce((v, p, i) => v + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0), 0), 0);
  const avgArea = Object.values(mix).reduce((t, v) => t + (v.share || 0) * (v.area || 0), 0) / (Object.values(mix).reduce((t, v) => t + (v.share || 0), 0) || 1);
  let estUnits = (kind === 'residential' || kind === 'hotel') ? Math.max(1, Math.floor((perim * d * 0.85) / avgArea)) : 0;
  let need = kept ? needOf(kind, m, estUnits, gross, top, rules) : coreNeed(kind, m.floors, estUnits, gross, top, rules);
  if (kept && above?.core) need = atLeast(need, above.core);

  // deep plates: deepen the homes (up to 12 m) so the leftover centre is close to the core size
  if ((kind === 'residential' || kind === 'hotel') && R.length && P.regionArea(R) > 2.2 * need.area) {
    let lo = d, hi = Math.min(12, hw - c / 2 - 1);
    if (hi > lo) {
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2, r = P.offset(P.offset(Fs, -mid), -c);
        if (P.regionArea(r) > 1.6 * need.area) lo = mid; else hi = mid;
      }
      d = lo; I = P.offset(Fs, -d); R = P.offset(I, -c);
    }
  }
  // compact plates (towers): shallower homes so a central core fits, instead of cores cutting across
  if (!singleAspect && !(R.length && P.regionArea(R) >= 0.6 * need.area)) {
    const mr = P.mrr(P.regionPts(F));
    const convex = gross / Math.max(1, P.ringArea(P.convexHull(P.regionPts(F)))) > 0.85;
    if (convex && mr.w / Math.max(1, mr.d) < 2.2 && !F.some((s) => (s.holes || []).length)) {
      let found = false;
      for (let dd = d; dd >= 6; dd -= 0.25) {
        const i2 = P.offset(Fs, -dd), r2 = i2.length ? P.offset(i2, -c) : [];
        if (P.regionArea(r2) >= 0.9 * need.area) { d = dd; I = i2; R = r2; found = true; break; }
      }
      if (!found) {
        const i2 = P.offset(Fs, -6), r2 = i2.length ? P.offset(i2, -c) : [];
        if (P.regionArea(r2) >= 0.45 * need.area) { d = 6; I = i2; R = r2; }
      }
    }
  }
  out.depth = d;
  if (I.length) { I = P.intersect(I, F); R = R.length ? P.intersect(R, F) : R; }
  // escape: a building that needs two stairs gets them apart, with no dead end longer than the rule allows
  const esc = { dead: rules.max_dead_end ?? 15, twoWays: need.stairs >= 2, axis: plateAxis(Fs) };
  let cores = [], corridor = [];
  // cores of the buildings standing on this one: the corridor zone here grows to take in theirs, so homes keep off both
  const through = above ? P.clean(P.intersect(above.cores, F)) : [], carries = P.regionArea(through) > 0.5;
  if (carries && !singleAspect && I.length) {
    const own = I;
    let zone = P.intersect(P.union(above.zone, through), F);
    // a zone standing clear of the corridor here is linked to it
    for (const z of zone) if (P.regionDistance([z], own) > 0.05) {
      const a = P.centroid(z.outer), pts = gridIn(own, 0.9), b = pts.reduce((t, q) => (Math.hypot(q[0] - a[0], q[1] - a[1]) < Math.hypot(t[0] - a[0], t[1] - a[1]) ? q : t), pts[0] || a);
      if (b !== a) zone = P.union(zone, P.intersect(P.strip([a, b], c), F));
    }
    I = P.union(own, zone);
    R = R.length ? P.offset(P.offset(P.difference(R, zone), -0.9), 0.9) : [];   // what the middle of a deep floor still has to spare
  }
  const central = R.length && P.regionArea(R) >= 0.45 * need.area;
  let made = null;
  const sideCoresHere = () => { const pts = gridIn(I, 1.2); return I.length ? addSideCores(I, F, { need, d, ftf: m.ftf, limit: esc.dead, dead: (cs, shapes) => (esc.twoWays ? deadEndLength(pts, cs, { step: 1.2, stairShapes: shapes }) : 0) }) : null; };
  // nothing fits beside a corridor: one core with both stairs in the middle, and a corridor all round it
  const lastCore = () => { const one = cleanCore(P.offset(Fs, -(3.6 + c)), need, esc.twoWays ? Math.hypot(P.mrr(P.regionPts(F)).w, P.mrr(P.regionPts(F)).d) / 3 : 0, m.ftf, esc.axis); if (!one) return null; I = P.intersect(P.offset([one.shape], c), F); singleAspect = false; return [one]; };
  if (!kept && singleAspect || carries && singleAspect) {
    // thin wing: homes span the full depth, cores cut across it
    const pts = placeCores(P.offset(F, -Math.max(0.2, hw - 0.6)), rules.max_travel, 1, esc);
    for (const q of pts) cores.push(...P.intersect(F, [P.orientedRect(q.c, Math.max(7, need.area / Math.max(1, pts.length) / (2 * hw)), 2 * hw + 2, q.a)]));
  } else if (carries && clear && kept && above.corePlans?.length && I.length) {
    // the cores from above, with their stairs and lifts, and more stairs only where those are out of reach
    const inPlan = above.corePlans.map((q) => q.shape), loose = P.difference(through, inPlan).filter((s) => P.shapeArea(s) > 0.5), pts = gridIn(I, 1.2);
    const more = kind === 'residential' || kind === 'hotel' ? addSideCores(I, F, { need, d, ftf: m.ftf, limit: esc.dead, have: above.corePlans, keep: through, dead: (cs, shapes) => (esc.twoWays ? deadEndLength(pts, cs, { step: 1.2, stairShapes: shapes }) : 0) }) || [] : [];
    const spare = P.offset(P.offset(P.difference(R, P.unionAll([through, more.map((q) => q.shape)])), -0.9), 0.9).filter((s) => P.shapeArea(s) > 6).map((s) => ({ shape: s, rect: null, kind: 'side', stairs: 0, lifts: 0, parts: [{ kind: 'store', label: 'Stores and plant', shape: s, rect: null, door: null }] }));
    out.corePlans = [...above.corePlans, ...more, ...spare]; out.stairs = stairsOf(out.corePlans);
    cores = [...out.corePlans.map((q) => q.shape), ...loose]; corridor = P.difference(I, cores);
  } else if (!carries && clear && kept && (made = (central && I.length && cleanCore(R, need, esc.twoWays ? Math.hypot(P.mrr(P.regionPts(F)).w, P.mrr(P.regionPts(F)).d) / 3 : 0, m.ftf, esc.axis)) || null, made = made && [made] || sideCoresHere() || lastCore())) {
    out.corePlans = made; out.stairs = stairsOf(made); cores = made.map((q) => q.shape); corridor = P.difference(I, cores);
  } else if (singleAspect) {
    const pts = placeCores(P.offset(F, -Math.max(0.2, hw - 0.6)), rules.max_travel, 1, esc);
    for (const q of pts) cores.push(...P.intersect(F, [P.orientedRect(q.c, Math.max(7, need.area / Math.max(1, pts.length) / (2 * hw)), 2 * hw + 2, q.a)]));
  } else if (central) {
    const one = !clear || carries ? null : cleanCore(R, need, esc.twoWays ? Math.hypot(P.mrr(P.regionPts(F)).w, P.mrr(P.regionPts(F)).d) / 3 : 0, m.ftf, esc.axis);
    if (one) { cores = [one.shape]; out.corePlans = [one]; out.stairs = stairsOf([one]); } else cores = R;
    corridor = P.difference(I, cores);
  } else {
    const corr = I;
    // Compact cores: as few as the travel distance allows (one is normal for a block of this size),
    // each sitting on ONE side of the corridor so the homes opposite keep their facade.
    const pts = placeCores(corr, Math.max(8, rules.max_travel - d / 2), 1, esc);
    const per = need.area / Math.max(1, pts.length);
    const frameA = plateAxis(Fs);
    let liftsLeft = need.lifts + need.service; const clean = clear ? [] : null;
    for (const [qi, q] of pts.entries()) {
      const a = snapAngle(q.a, frameA);
      if (clean) {
        // one rectangle on one side of the corridor, with a stair and its share of the lifts
        const k = Math.min(4, Math.ceil(liftsLeft / (pts.length - qi))), w = sideCoreWidth(k), stairs = Math.ceil((need.stairs - clean.length) / (pts.length - qi)), ux = Math.cos(a), uy = Math.sin(a);
        const one = d >= stairDepth(m.ftf) && stairs <= 1 ? [1, -1].map((sg) => sideCore({ w, d, lifts: k, fire: need.fire, no: qi + 1 }, ([x, y]) => [q.c[0] + (x - w / 2) * ux - sg * uy * (c / 2 + y), q.c[1] + (x - w / 2) * uy + sg * ux * (c / 2 + y)]))
          .find((o) => P.regionArea(P.difference([o.shape], F)) < 0.3 && !clean.some((p) => P.regionDistance([p.shape], [o.shape]) < 0.1)) : null;
        if (one) { clean.push(one); liftsLeft -= k; cores.push(one.shape); continue; }
      }
      // with several cores each holds one stair, which can stand across the home depth: the core need not be a full stair length long
      const len = Math.max(pts.length > 1 && d >= STAIR_LEN ? 3.4 : STAIR_LEN, per / d);
      const nx = -Math.sin(a), ny = Math.cos(a), off = c / 2 + d / 2;
      // try both sides of the corridor and keep the one that sits fully inside the plate
      const sides = [1, -1].map((sg) => P.intersect(F, [P.orientedRect([q.c[0] + sg * nx * off, q.c[1] + sg * ny * off], len, d + 0.4, a)]));
      const pick = sides.map((r) => P.regionArea(r)).reduce((bi, A, i, arr) => (A > arr[bi] + 0.5 ? i : bi), 0);
      // and the corridor bay alongside it, so the core opens straight off the corridor
      const bay = P.intersect(corr, [P.orientedRect(q.c, len, c + 0.4, a)]);
      if (P.regionArea(sides[pick]) >= 0.8 * len * d) cores.push(...sides[pick], ...bay);
      else cores.push(...P.intersect(F, [P.orientedRect(q.c, Math.max(6.5, per / (2 * d + c)), 2 * d + c + 1, a)]));
    }
    if (clean?.length === pts.length && clean.length) { out.corePlans = clean; out.stairs = stairsOf(clean); } else cores = P.union(cores);
    corridor = P.difference(corr, cores);
  }
  if (carries && !out.corePlans) {
    // the cores from above serve this building too; its own are kept only where theirs are out of reach
    const pts = gridIn(I.length ? I : F, I.length ? 0.9 : 4), mid = through.map((s) => P.centroid(s.outer));
    const reach = Math.max(8, rules.max_travel - (I.length ? d / 2 : 0)), near = (q) => Math.min(...through.map((s) => (P.inShape(q, s) ? 0 : P.ringDist(q, s.outer))));
    const short = pts.some((q) => near(q) > reach) || (kind !== 'retail' && kind !== 'office' && esc.twoWays && I.length && mid.length > 1 && deadEndLength(pts, mid, { step: 0.9, stairShapes: through }) > esc.dead + 0.05);
    const own = central ? R : short ? cores.filter((s) => P.regionDistance([s], through) > 2 * CORE_HALF) : [];
    cores = P.union(through, own); delete out.corePlans; delete out.stairs;
    corridor = I.length ? P.difference(I, cores) : [];
  }
  if(m.details) {
    const cfg=detailsOf(m);
    if(!cfg.cores) cores=[];
    else if(cfg.custom_cores) {
      const frame=P.mrr(P.regionPts(F)),count=Math.max(1,Math.ceil(frame.w/cfg.core_spacing));
      cores=[];
      const centers=[];
      for(let i=0;i<count;i++) {
        const c=P.rot([frame.c[0]+frame.w*((i+.5)/count-.5),frame.c[1]],frame.c,frame.angle);
        const r=[P.orientedRect(c,cfg.core_w,cfg.core_d,frame.angle)];
        if(P.regionArea(P.difference(r,F))<.01) { cores.push(...r); centers.push(c); }
      }
      cores=P.union(cores);
      if(centers.length>1) corridor=P.difference(P.intersect(P.strip(centers,U.corridor_w),F),cores);
      else corridor=P.difference(corridor,cores);
    }
  }
  if(m.corePlan) {
    const access=coreGeometry(m.corePlan,floor,F);cores=access.cores;corridor=access.corridor;out.access=access;
  }
  if(!m.corePlan&&m.details&&detailsOf(m).cores&&detailsOf(m).core_access!=='legacy'){
    const access=automaticAccess(F,detailsOf(m),U.corridor_w,need,floor,m.requestedEntry);cores=access.cores;corridor=access.corridor;out.access=access;
  }
  const explicitAccess=!!m.corePlan||!!out.access?.automatic;
  if (out.corePlans && (explicitAccess || !cores.length || !kept)) { delete out.corePlans; delete out.stairs; }
  out.cores = cores;
  out.corridor = corridor;
  if (out.corePlans) out.walk = walkOf(corridor, out.corePlans);

  const unitZone = explicitAccess?P.difference(P.difference(F,cores),corridor):P.difference(P.difference(F,I),cores);
  if (kind === 'office' || kind === 'retail') {
    out.nia = Math.max(0, gross - P.regionArea(cores) - (explicitAccess?P.regionArea(corridor):0));
    out.eff = out.nia / gross;
    out.core = out.access?.core||atLeast(need, carries && above.core);
    out.maxTravel = travel(out, F, rules);
    return out;
  }

  // point towers: when two stairs are needed and the single central core puts them too close together, split the
  // stairs into opposite corners of I BEFORE laying out homes so the floor generator tiles from the actual walkable
  // corridor and every corner home gets a door onto the corridor.
  let earlySplit = null;
  if (central && esc.twoWays && !explicitAccess && cores === R && !clear) {
    earlySplit = splitTowerStairs(I, R, F, [], corridor);
    if (earlySplit) {
      cores = [...P.difference(R, earlySplit.shapes), ...earlySplit.shapes];
      corridor = P.difference(I, P.union(R, earlySplit.shapes));
      out.cores = cores; out.corridor = corridor; out.stairs = earlySplit;
    }
  }

  // ---- homes: tile directly from the walkable corridor (including central-core point towers with a corridor ring)
  //      so every home — including corner homes — gets a front door on the corridor; fall back to facade strips only
  //      when the corridor cannot tile the plate.
  const corrForTiling = corridor.length ? corridor : I;
  let units = (!singleAspect && !explicitAccess && corrForTiling.length && (kind === 'residential' || kind === 'hotel'))
    ? tiledHomes(corrForTiling, unitZone, d, mix, cores) : null;
  const tiled = !!units;
  if (!units) {
    // ---- homes along the facade
    const strips = [];
    let taken = [];
    for (const s of F) {
      for (const ring0 of [s.outer, ...(s.holes || [])]) {
        const ring = simplifyRing(ring0, 1.2);
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 0.5) continue;
          const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;           // inward (left) normal
          const dd = (singleAspect ? 2 * hw : d) + 0.3;
          const quad = [{ outer: [a, b, [b[0] + nx * dd, b[1] + ny * dd], [a[0] + nx * dd, a[1] + ny * dd]], holes: [] }];
          let st = P.intersect(quad, unitZone);
          if (taken.length) st = P.difference(st, taken);
          const A = P.regionArea(st);
          if (A < 6) continue;
          let s0 = Infinity, s1 = -Infinity;
          for (const p of P.regionPts(st)) { const t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy; s0 = Math.min(s0, t); s1 = Math.max(s1, t); }
          strips.push({ st, a, ux, uy, nx, ny, s0, s1, len: A / (singleAspect ? 2 * hw : d) });
          taken = P.union(taken, st);
        }
      }
    }
    const depthEff = singleAspect ? 2 * hw : d;
    const frontage = strips.reduce((t, s) => t + s.len, 0);
    const { counts, widths } = optimiseMix(frontage, depthEff, mix);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    // share the homes between strips by length, then fill each strip exactly
    const seq = sequence(counts, widths);
    const avgW = seq.reduce((t, k) => t + widths[k], 0) / (seq.length || 1);
    let qi = 0;
    units = [];
    strips.sort((p, q) => q.len - p.len);
    let remaining = total;
    strips.forEach((sp, si) => {
      const left = strips.slice(si).reduce((t, s) => t + s.len, 0);
      let k = Math.round((sp.len / left) * remaining);
      if (sp.len >= avgW * 0.75) k = Math.max(1, k);
      k = Math.min(k, remaining);
      if (k <= 0) { sp.leftover = true; return; }
      const types = [];
      for (let j = 0; j < k; j++) types.push(seq[(qi++) % (seq.length || 1)]);
      // the biggest homes take the ends of the strip (corners)
      types.sort((p, q) => widths[q] - widths[p]);
      const ends = types.splice(0, Math.min(2, types.length));
      const ordered = ends.length === 2 ? [ends[0], ...types, ends[1]] : [...ends, ...types];
      remaining -= k;
      const sum = ordered.reduce((t, k2) => t + widths[k2], 0);
      let s = sp.s0;
      ordered.forEach((t, j) => {
        const w = j === ordered.length - 1 ? sp.s1 - s : (widths[t] / sum) * (sp.s1 - sp.s0);
        const x0 = s - (j === 0 ? 2 : 0), x1 = s + w + (j === ordered.length - 1 ? 2 : 0);
        const band = { outer: [[sp.a[0] + sp.ux * x0 - sp.nx * 3, sp.a[1] + sp.uy * x0 - sp.ny * 3], [sp.a[0] + sp.ux * x1 - sp.nx * 3, sp.a[1] + sp.uy * x1 - sp.ny * 3],
          [sp.a[0] + sp.ux * x1 + sp.nx * 40, sp.a[1] + sp.uy * x1 + sp.ny * 40], [sp.a[0] + sp.ux * x0 + sp.nx * 40, sp.a[1] + sp.uy * x0 + sp.ny * 40]], holes: [] };
        const piece = P.intersect(sp.st, [band]);
        const A = P.regionArea(piece);
        const mid = s + w / 2;
        if (A > 0.5) units.push({ shape: piece, area: A, planned: t, facade: { p: [sp.a[0] + sp.ux * mid, sp.a[1] + sp.uy * mid], n: [-sp.nx, -sp.ny], w } });
        s += w;
      });
    });
  }
  // leftovers (concave corners, short strips) join the neighbouring home
  const rest = P.difference(unitZone, units.flatMap((u) => u.shape));
  // A leftover can be a compact corner piece with thin slivers attached that run on along the facade or the corridor
  // (residue of the offsets). Joined whole to one home, the slivers stretch that home's outline across the floor.
  // So: the compact parts (thicker than 0.8 m) go whole to the nearest home, as before; each sliver is shared
  // among the homes it actually runs beside.
  const chunks = rest.length ? P.offset(P.offset(rest, -0.4), 0.4) : [], slivers = chunks.length ? P.difference(rest, chunks) : rest;
  for (const piece of chunks.length ? P.intersect(chunks, rest) : []) {
    const a = P.shapeArea(piece);
    if (a < 0.5 || !units.length) continue;
    let bi = 0, bd = Infinity;
    units.forEach((u, i) => { const d0 = P.regionDistance([piece], u.shape); if (d0 < bd) { bd = d0; bi = i; } });
    if (bd < 0.3) { units[bi].shape = P.union(units[bi].shape, [piece]); units[bi].area = P.regionArea(units[bi].shape); }
  }
  if (units.length && P.regionArea(slivers) > 0.05) {
    let left = slivers;
    const before = units.map((u) => u.shape);
    units.forEach((u, i) => {
      if (!left.length) return;
      const part = P.intersect(left, P.offset(before[i], 0.45));
      if (P.regionArea(part) < 0.02) return;
      u.shape = P.union(u.shape, part); u.area = P.regionArea(u.shape);
      left = P.difference(left, part);
    });
  }
  // tiny pieces merge into a neighbour
  for (let i = units.length - 1; i >= 0; i--) {
    if (units[i].area >= (tiled ? Math.max(22, 0.6 * minActiveArea(mix)) : 22) || units.length < 2) continue;
    // a tiny piece that is only a thin strip (no part thicker than 0.8 m) running beside several homes is shared
    // among them; joined whole to one home it would stretch that home's outline along the floor
    const tiny = units[i], thick = P.offset(P.offset(tiny.shape, -0.4), 0.4);
    if (P.regionArea(thick) < 0.25 * tiny.area) {
      let left = tiny.shape;
      const others = units.filter((_, j) => j !== i), grown = others.map((u) => P.offset(u.shape, 0.45));
      others.forEach((u, j) => {
        if (!left.length) return;
        const part = P.intersect(left, grown[j]);
        if (P.regionArea(part) < 0.02) return;
        u.shape = P.union(u.shape, part); u.area = P.regionArea(u.shape);
        left = P.difference(left, part);
      });
      units.splice(i, 1);
      continue;
    }
    let bj = -1, bd = Infinity;
    units.forEach((u, j) => { if (j === i) return; const d0 = P.regionDistance(units[i].shape, u.shape); if (d0 < bd) { bd = d0; bj = j; } });
    if (bj >= 0 && bd < 0.3) { units[bj].shape = P.union(units[bj].shape, units[i].shape); units[bj].area = P.regionArea(units[bj].shape); units.splice(i, 1); }
  }
  if(out.access?.automatic)out.access.unitMerges=repairUnitAccess(units,[...cores,...corridor],mix);
  // point towers: if stairs were not split earlier (e.g. central core kept both stairs), record assumed stair ends
  // so escape walk and dead-end checks measure to the stairs, not just the lift lobby face.
  if (central && esc.twoWays && !explicitAccess && !earlySplit && out.cores === R && R.length === 1) {
    const k = P.mrr(R[0].outer), w = Math.min(STAIR_W, k.w / 2), dep = Math.min(STAIR_LEN, k.d);
    const ends = [1, -1].map((sg) => P.rot([k.c[0] + sg * (k.w / 2 - w / 2), k.c[1]], k.c, k.angle));
    out.stairs = { centres: ends, shapes: ends.map((c) => P.orientedRect(c, w, dep, k.angle)), split: false, assumed: true };
  }
  // Ensure every home on a corridor plate touches the corridor/lobby (repair stranded corner homes when possible,
  // or flag any remaining home without a corridor door explicitly).
  if (corridor.length && !explicitAccess && units.length > 1) {
    const maxTargetArea = Math.max(...Object.values(mix).filter((v) => v.share > 0 && v.area > 0).map((v) => v.area), 120);
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = units.length - 1; i >= 0; i--) {
        if (P.regionDistance(units[i].shape, corridor) < 0.3) continue;
        // Find adjacent neighbour that DOES have a corridor door and can absorb this trapped corner home
        let bj = -1, bestArea = Infinity;
        for (let j = 0; j < units.length; j++) {
          if (j === i) continue;
          if (P.regionDistance(units[j].shape, corridor) >= 0.3) continue;
          if (P.regionDistance(units[i].shape, units[j].shape) > 0.3) continue;
          const comb = units[i].area + units[j].area;
          if (comb <= 2.2 * maxTargetArea && comb < bestArea) { bestArea = comb; bj = j; }
        }
        if (bj >= 0) {
          units[bj].shape = P.union(units[bj].shape, units[i].shape);
          units[bj].area = P.regionArea(units[bj].shape);
          units.splice(i, 1);
          merged = true;
          break;
        }
      }
    }
  }
  // the type of each home, from its built size: as close to the asked mix as the sizes allow
  assignTypes(units, mix).forEach((type, i) => { units[i].type = type; units[i].id = i + 1; });
  out.units = units;
  out.mix = units.reduce((t, u) => ((t[u.type] = (t[u.type] || 0) + 1), t), {});
  out.nia = units.reduce((t, u) => t + u.area, 0);
  out.eff = out.nia / gross;
  out.core = out.access?.core||atLeast((kept ? needOf(kind, m, units.length, gross, top, rules) : coreNeed(kind, m.floors, units.length, gross, top, rules)), carries && above.core);
  if (carries && !explicitAccess && above.stairs && !out.stairs && above.stairs.shapes.every((q) => P.regionArea(P.difference([q], cores)) < 0.5)) out.stairs = above.stairs;
  if (out.corePlans) { const n = out.corePlans.reduce((t, q) => t + q.stairs, 0); if (n > out.core.stairs) out.core = { ...out.core, stairs: n }; }
  Object.assign(out, walkTravel(out, F));
  Object.assign(out, escape(out, F));
  return out;
}
/** A floor whose homes were changed by hand (plan-edits.js), measured like any other. `was`: the automatic floor. */
export function measureEdited(L, was, m, project) {
  const F = m.details ? innerRegion(m) : m.shapes, nia = L.units.reduce((t, u) => t + u.area, 0);
  L.mix = L.units.reduce((t, u) => ((t[u.type] = (t[u.type] || 0) + 1), t), {});
  L.eff = was.nia ? was.eff * nia / was.nia : nia / (was.gross || 1); L.nia = nia;
  if (L.units.length > was.units.length && L.core && !L.access) L.core = atLeast(needOf(L.kind, m, L.units.length, was.gross, m.base + bodyHeight(m), project.rules), was.core);
  Object.assign(L, walkTravel(L, F));
  return Object.assign(L, escape(L, F));
}
const misfits = (L) => roomsForLayout(L).units.filter((u) => !u.ok).length;
/** Directions from the plot towards its roads (unit vectors). */
function streetsOf(site) {
  const r = site?.plot || [], sg = r.length > 2 && P.area2(r) < 0 ? -1 : 1;
  return (site?.frontEdges || []).filter((i) => r[i]).map((i) => { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [sg * (b[1] - a[1]) / l, -sg * (b[0] - a[0]) / l]; });
}

/**
 * One rectangular core in the middle zone R of a deep floor: the shortest whose two stairs stand `sep` metres apart, else the
 * one with the stairs furthest apart (the check then reports the distance). null when no core with its stairs and lifts fits.
 */
function cleanCore(R, need, sep, ftf, axis) {
  const key = JSON.stringify([R, need, sep, ftf, axis]);
  if (!cleanCores.has(key)) { if (cleanCores.size > 200) cleanCores.clear(); cleanCores.set(key, cleanCoreOnce(R, need, sep, ftf, axis)); }
  const made = cleanCores.get(key);
  return made && structuredClone(made);
}
const cleanCores = new Map();
function cleanCoreOnce(R, need, sep, ftf, axis) {
  const lifts = need.lifts + need.service, o = P.regionCentroid(R); let best = null;
  for (const turn of [0, Math.PI / 2]) {
    const L = P.mapRegion(R, (p) => P.rot(p, o, -axis - turn)), b = P.bbox(P.regionPts(L));
    for (const d of [stairDepth(ftf), 6.4, 7.8]) {
      const least = centralCoreWidth(lifts, d);
      // the shortest core with the stairs far enough apart; where it does not fit no longer one does, so then the next shorter ones
      const enough = Math.ceil(Math.max(least, need.stairs > 1 ? sep + 3 : 0) * 2 - 1e-9) / 2;
      let done = false;
      for (let w = Math.min(enough, Math.floor((b.w - 0.01) * 2) / 2); w >= least && !done; w -= 0.5) {
        const apart = need.stairs > 1 ? w - 3 : 0, good = apart >= sep, value = good ? 1e4 - w * d : apart;
        if (best && value <= best.value) break;
        let at = null, near = Infinity;
        for (let x = b.x0; x + w <= b.x1 + 1e-6; x += 0.5) for (let y = b.y0; y + d <= b.y1 + 1e-6; y += 0.5) {
          const q = Math.hypot(x + w / 2 - o[0], y + d / 2 - o[1]);
          if (q < near && [[x, y], [x + w, y], [x, y + d], [x + w, y + d], [x + w / 2, y], [x + w / 2, y + d]].every((p) => P.inRegion([p[0] * 0.999 + (x + w / 2) * 0.001, p[1] * 0.999 + (y + d / 2) * 0.001], L)) && P.regionArea(P.difference(P.rect(x, y, x + w, y + d), L)) < 0.05) { near = q; at = [x, y]; }
        }
        if (at) { best = { value, w, d, at, turn }; done = true; }
      }
    }
  }
  if (!best) return null;
  const { w, d, at, turn } = best;
  return centralCore({ w, d, lifts: need.lifts, service: need.service, fire: need.fire, stairs: Math.min(2, need.stairs) }, (p) => P.rot([at[0] + p[0], at[1] + p[1]], o, axis + turn));
}

/**
 * True for buildings planned by set-out.js: generated ones (marked in column-grid.js, so an edit keeps the plan) and plain
 * outlines. A building drawn by hand (details) or saved earlier with its own column lines keeps the plan and figures it had.
 */
const setOutKept = (m) => !!m.setOut || (!m.details && !m.columnGrid);

/** A floor set out by set-out.js, measured like any other; null when that method does not fit the outline. */
function setOutFloor(m, kind, F, Fs, opt) {
  // the ground floor and the floors above ask for the same plan
  const key = JSON.stringify([kind, m.floors, m.ftf, F, opt.mix, opt.c, opt.top, opt.rules, opt.above]);
  if (!setOutCache.has(key)) {
    if (setOutCache.size > 60) setOutCache.clear();
    setOutCache.set(key, setOutOnce(m, kind, F, Fs, opt));
  }
  const L = setOutCache.get(key);
  return L && ownLayout(L);
}
const setOutCache = new Map(), setOutPlans = new Map();
function setOutOnce(m, kind, F, Fs, { mix, c, rules, top, gross, above }) {
  if (kind === 'retail' || (kind === 'office' && above)) return null;            // open floors keep the cores that come down through them
  const lost = P.difference(F, Fs), jogs = P.regionArea(P.difference(Fs, F)) + P.regionArea(lost);
  if (jogs > 0.03 * gross) return null;
  const homesOf = (o) => (kind === 'residential' || kind === 'hotel' ? Math.max(1, Math.round((0.8 * gross) / o)) : 0);
  const active = Object.values(mix).filter((v) => v.share > 0 && v.area > 0), avg = active.reduce((t, v) => t + v.share * v.area, 0) / (active.reduce((t, v) => t + v.share, 0) || 1);
  const need = atLeast(needOf(kind, m, homesOf(avg), gross, top, rules), above?.core);
  const through = above ? P.clean(P.intersect(above.cores, F)) : [], carries = P.regionArea(through) > 0.5;
  if (above && !carries) return null;
  const floor = (plan) => {
    const L = { kind, gross, units: plan.units, cores: plan.cores, corridor: plan.corridor, walk: plan.walk, corePlans: plan.corePlans, stairs: plan.stairs, nia: 0, eff: 0, mix: {}, core: need, depth: plan.depth, setOut: plan.kind };
    if (kind === 'office') { L.nia = Math.max(0, gross - P.regionArea(plan.cores)); L.eff = L.nia / gross; L.maxTravel = travel(L, F, rules); return L; }
    if (jogs > 0.01) {
      for (const u of L.units) { u.shape = P.intersect(u.shape, F); u.area = P.regionArea(u.shape); }
      for (const q of lost) { let b = null, bd = 0.3; for (const u of L.units) { const d = P.regionDistance([q], u.shape); if (d < bd) { bd = d; b = u; } } if (b) { b.shape = P.union(b.shape, [q]); b.area = P.regionArea(b.shape); } }
      L.cores = P.intersect(L.cores, F); L.corridor = P.intersect(L.corridor, F);
    }
    L.units.forEach((u, i) => { u.id = i + 1; L.mix[u.type] = (L.mix[u.type] || 0) + 1; });
    L.nia = L.units.reduce((t, u) => t + u.area, 0); L.eff = L.nia / gross;
    Object.assign(L, walkTravel(L, F)); Object.assign(L, escape(L, F));
    return L;
  };
  // `beats(cost)`: whether a plan of that cost would still be the best; the rooms, the slow part, are only looked at while it could be
  const rate = (plan, beats) => {
    const L = plan.L ||= floor(plan), n = L.units.length || 1;
    const cost = (misfit) => (L.exitSep && L.exitSep.dist < L.exitSep.need - 0.05 ? 60 : 0) + 8 * Math.max(0, L.deadEnd - (rules.max_dead_end ?? 15)) + 5 * Math.max(0, L.maxTravel - rules.max_travel) + 30 * (L.homesOffCorridor || 0) + 90 * ((L.reach?.oneStair || 0) + (L.reach?.noLift || 0) > 0) + 40 * misfit / n;
    let misfit = 0;
    if (!rules.quick_plans) roomsOK(L, (ok) => { if (!ok) misfit++; return beats(cost(misfit)); });
    return cost(misfit);
  };
  // the number of floors matters to the plan only through the stairs and lifts it needs: a building a few floors lower, and the
  // quick look followed by the full plan (which also looks at the rooms), choose from the same finished plans
  const { quick_plans, ...same } = rules, key = JSON.stringify([kind, m.ftf, F, mix, c, same, need, above]);
  let made = setOutPlans.get(key);
  if (!made) { if (setOutPlans.size > 60) setOutPlans.clear(); setOutPlans.set(key, made = {}); }
  const plan = setOutPlan(Fs, { kind, mix, c, need, rules, ftf: m.ftf, axis: plateAxis(Fs), carried: carries ? { cores: through, zone: above.zone, plans: above.corePlans || above.stairs?.plans } : null }, kind === 'office' ? null : rate, made);
  if (!plan) return null;
  const L = ownLayout(plan.L ||= floor(plan));
  if (!globalThis.KEEP && L.reach && L.reach.oneStair + L.reach.noLift > 0) return null;             // homes cut off from a stair or the lift: not a plan
  // the lifts follow the homes really built; the core was sized for the estimate and is never smaller
  L.core = kind === 'office' ? need : atLeast(needOf(kind, m, L.units.length, gross, top, rules), above?.core);
  const drawn = L.corePlans.reduce((t, q) => t + q.stairs, 0); if (drawn > L.core.stairs) L.core = { ...L.core, stairs: drawn };
  Object.assign(L, kind === 'office' ? {} : escape(L, F));
  return L;
}

/**
 * Escape measures of a finished floor: the longest dead end, and how far apart the stairs are against a third of the
 * floor diagonal (exits of a sprinklered floor are to be at least that far apart: IBC 1007.1.1, UAE FLS Table 3.15.a).
 * With one core, its two stairs are taken to stand at the two ends of the core zone.
 */
function escape(L, F) {
  if (!L.cores.length) return { deadEnd: Infinity, deadEndMethod: 'no core', exitSep: null };
  const stairShapes = L.stairs ? L.stairs.shapes : L.cores;
  // cores drawn by hand that touch are one shape: each keeps its own stair in the middle
  const drawn = (L.access?.definitions || []).filter((c) => c.stairs > 0), centres = L.stairs ? L.stairs.centres : drawn.length > 1 ? drawn.map((c) => P.centroid(coreShape(c).outer)) : L.cores.map((s) => P.centroid(s.outer));
  const pts = L.corridor.length ? gridIn(L.walk || L.corridor, 0.9) : [];
  const fr = P.mrr(P.regionPts(F)), need = Math.hypot(fr.w, fr.d) / 3;
  let dist = 0;
  if (centres.length > 1) { for (let i = 0; i < centres.length; i++) for (let j = i + 1; j < centres.length; j++) dist = Math.max(dist, Math.hypot(centres[i][0] - centres[j][0], centres[i][1] - centres[j][1])); }
  else { const cr = P.mrr(L.cores[0].outer); dist = Math.max(0, Math.max(cr.w, cr.d) - 2); }
  if (L.stairs && centres.length === 1) dist = 0;                               // two stairs asked, one drawn
  if (L.stairs && L.stairs.split) dist = Math.hypot(centres[0][0] - centres[1][0], centres[0][1] - centres[1][1]);
  const deadEnd = pts.length ? deadEndLength(pts, centres, { step: 0.9, stairShapes }) : 0;
  return {
    deadEnd,
    deadEndMethod: pts.length ? 'along the corridor walk' : 'no corridor',
    exitSep: (L.core?.stairs ?? 0) >= 2 ? { dist, need } : null,
  };
}

/** Longest straight-line distance from any work place to the nearest core (offices and shops: open floors). */
function travel(L, F, rules) {
  if (!L.cores.length) return Infinity;
  const coreC = L.cores.map((s) => P.centroid(s.outer));
  const pts = L.units.length ? L.units.map((u) => { const c = P.regionCentroid(u.shape); return c; }) : gridIn(F, 4);
  let worst = 0;
  for (const p of pts) worst = Math.max(worst, Math.min(...coreC.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1]))));
  return worst;
}

/**
 * Point towers: the two stairs of a single central core stand too close together. Places one stair at each of two
 * opposite corners of the core-and-corridor zone I (diagonally), trying both diagonals and both stair orientations,
 * and keeps the placement with the stairs furthest apart that fits inside I. Returns null when the central core already
 * keeps its stairs a third of the floor diagonal apart, or no placement fits.
 */
function splitTowerStairs(I, R, F, units, corridor0) {
  const fr = P.mrr(P.regionPts(F)), need = Math.hypot(fr.w, fr.d) / 3;
  const cr = P.mrr(P.regionPts(R)), now = Math.max(0, Math.max(cr.w, cr.d) - 2);
  if (now >= need - 0.5) return null;
  const m = P.mrr(P.regionPts(I)), a = m.angle, hx = m.w / 2, hy = m.d / 2;
  const toW = (x, y) => P.rot([m.c[0] + x, m.c[1] + y], m.c, a);
  const onCorridor = (C) => units.filter((u) => P.regionDistance(u.shape, C) < 0.3).length;
  const before = onCorridor(corridor0);
  const cands = [];
  for (const turn of [0, Math.PI / 2]) {
    const sx = turn ? STAIR_W / 2 : STAIR_LEN / 2, sy = turn ? STAIR_LEN / 2 : STAIR_W / 2;
    if (sx > hx || sy > hy) continue;
    for (const sg of [1, -1]) {
      const c1 = toW(hx - sx, sg * (hy - sy)), c2 = toW(-(hx - sx), -sg * (hy - sy));
      const shapes = [c1, c2].map((c) => P.orientedRect(c, STAIR_LEN, STAIR_W, a + turn));
      if (shapes.some((r) => P.regionArea(P.difference([r], I)) > 0.5)) continue;
      const dist = Math.hypot(c1[0] - c2[0], c1[1] - c2[1]);
      if (dist <= now + 1) continue;
      const lost = before - onCorridor(P.difference(I, P.union(R, shapes)));
      cands.push({ dist, centres: [c1, c2], shapes, lost });
    }
  }
  // fewest homes cut off from the corridor first, then stairs furthest apart
  cands.sort((p, q) => p.lost - q.lost || q.dist - p.dist);
  return cands.length ? { ...cands[0], need, split: true } : null;
}

/**
 * Escape distance walked along the corridor: from each home's door (the middle of its frontage on the corridor) to the
 * nearest stair, over a 0.9 m grid of the corridor floor (8 neighbours, shortest path). Homes with no corridor beside
 * them (they open straight onto a core, or the plate has no corridor) fall back to the straight line from the home's
 * centre to the nearest stair, and the method says so.
 */
function walkTravel(L, F) {
  if (!L.cores.length) return { maxTravel: Infinity, travelMethod: 'no core' };
  const stairShapes = L.stairs ? L.stairs.shapes : L.cores;
  const stairC = L.stairs ? L.stairs.centres : L.cores.map((s) => P.centroid(s.outer));
  const shapeDist = (p, R) => Math.min(...R.map((s) => (P.inShape(p, s) ? 0 : Math.min(P.ringDist(p, s.outer), ...(s.holes || []).map((h) => P.ringDist(p, h))))));
  const straight = (p) => Math.min(...stairC.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1])));
  if (!L.units.length) return { maxTravel: travel(L, F), travelMethod: 'straight line' };
  const STEP = 0.9, pts = L.corridor.length ? gridIn(L.walk || L.corridor, STEP) : [];
  let dist = null;
  if (pts.length) {
    const { adj } = buildCorridorGraph(pts, STEP);
    const init = pts.map((p) => { const d = shapeDist(p, stairShapes); return d <= 1.2 ? d : Infinity; });
    dist = dijkstraMulti(adj, init);
    if (L.corePlans) L.reach = homesReach(L, Math.min(2, L.core?.stairs ?? 1), (L.core?.lifts ?? 0) > 0);
  }
  let worst = 0, walked = 0, fallback = 0, noDoor = 0;
  const per = [];
  const homesWithoutCorridorDoor = [];
  for (const u of L.units) {
    // the door is not drawn at concept stage: it is taken at the middle of the home's frontage on the corridor
    let best = Infinity;
    let doorPt = null;
    if (dist) {
      const adjPts = [];
      const b = P.bbox(P.regionPts(u.shape));
      for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (p[0] > b.x0 - 1.3 && p[0] < b.x1 + 1.3 && p[1] > b.y0 - 1.3 && p[1] < b.y1 + 1.3 && shapeDist(p, u.shape) <= 1.2) adjPts.push(i); }
      if (adjPts.length) {
        const m = adjPts.reduce((t, i) => [t[0] + pts[i][0] / adjPts.length, t[1] + pts[i][1] / adjPts.length], [0, 0]);
        const door = adjPts.reduce((b, i) => (Math.hypot(pts[i][0] - m[0], pts[i][1] - m[1]) < Math.hypot(pts[b][0] - m[0], pts[b][1] - m[1]) ? i : b), adjPts[0]);
        best = dist[door];
        doorPt = pts[door];
      }
    }
    const lacksDoor = L.corridor.length > 0 && P.regionDistance(u.shape, L.corridor) >= 0.3;
    if (lacksDoor) {
      noDoor++;
      u.corridorDoor = false;
      u.noCorridorDoor = true;
      u.doorIssue = 'No door onto corridor or lobby';
      homesWithoutCorridorDoor.push({ id: u.id, type: u.type, area: Math.round(u.area * 10) / 10, issue: u.doorIssue });
    } else {
      u.corridorDoor = true;
      u.noCorridorDoor = false;
      u.doorIssue = null;
      if (doorPt) u.doorPoint = doorPt;
    }
    let t;
    if (best < Infinity) { t = best; walked++; }
    else if (P.regionDistance(u.shape, stairShapes) < 0.5) { t = 0; walked++; }   // opens straight onto a stair core
    else { t = straight(P.regionCentroid(u.shape)); fallback++; }
    per.push(t);
    worst = Math.max(worst, t);
  }
  return { maxTravel: worst, travelMethod: fallback ? (walked ? 'along the corridor (some homes straight line)' : 'straight line') : 'along the corridor', travelByHome: per.map((t) => Math.round(t * 10) / 10),
    homesOffCorridor: L.corridor.length ? noDoor : null,
    homesWithoutCorridorDoor };
}

export const unitLabel = (k) => (UNIT_TYPES.find((t) => t.key === k) || { label: k === 'key' ? 'Key' : k }).label;
