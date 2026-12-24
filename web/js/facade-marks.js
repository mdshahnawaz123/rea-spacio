// What stands behind a facade: the party walls and partitions a window may not cross, the kind of room behind each bay,
// walls covered by another building, and the main door. Read from the floor layouts and handed to facade-system.js, so
// the 3D view, drawings, IFC and figures all keep to it. Only for buildings with a facade system (m.facade).
import * as P from './poly.js';
import { facadePaths } from './curves.js';
import { floorBase, storeyHeight, bodyHeight, DETAIL_DEFAULTS } from './parametric.js';
import { hasFacadeSystem, setFacadeMarks, defaultFacade } from './facade-system.js';
import { floorBedrooms } from './home-rooms.js';
import { mainDoors } from './scene-doors.js';

const KIND = { living: 'living', studio: 'living', lounge: 'living', family: 'family', majlis: 'majlis', dining: 'dining', bedroom: 'bedroom', kitchen: 'kitchen', bath: 'bath', toilet: 'bath', hall: 'hall', passage: 'hall', stair: 'stair', store: 'store', dressing: 'store', void: 'core' };
const REACH = 0.75, LEAST = 0.45;     // m: a room this near stands at the wall; a shorter stretch is a wall end, not a room

/** Rooms of one floor as [{ kind, shape }]: the plan's own, else those the room planner gives, else the homes as a whole. */
function roomsOfFloor(L, plan) {
  const out = [];
  if (Array.isArray(L.rooms) && L.rooms.some((r) => r.shape?.length)) out.push(...L.rooms.filter((r) => r.shape?.length));
  else {
    const planned = plan && L.units?.length && !L.house ? new Map(floorBedrooms(L).map((h) => [h.id, h.rooms])) : new Map();
    for (const u of L.planUnits || L.units || []) {       // rooms of a planned house, tenants of an office floor
      const rooms = u.rooms?.some((r) => r.shape?.length) ? u.rooms : planned.get(u.id);
      if (rooms?.length && !L.office) out.push(...rooms.filter((r) => r.shape?.length)); else if (!L.house && u.shape?.length) out.push({ kind: 'home', shape: u.shape });
    }
  }
  for (const w of [L.entrance, ...(L.exits || [])]) if (w?.shape?.length) out.push({ kind: 'corridor', shape: w.shape });
  return [...out, ...(L.cores || []).map((s) => ({ kind: 'core', shape: [s] })), ...(L.corridor || []).map((s) => ({ kind: 'corridor', shape: [s] }))];
}

/** Stretches of a wall that a region stands at: [[from, to]] in metres along the path. */
function along(path, region) {
  const out = [];
  for (let j = 0; j + 1 < path.pts.length; j++) {
    const a = path.pts[j], b = path.pts[j + 1], L = path.dist[j + 1] - path.dist[j]; if (L < 1e-6) continue; const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    for (const s of region) { const r = s.outer; for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < 0.05 || Math.abs(dx * d[1] - dy * d[0]) > 0.12 * l) continue;
      const off = (z) => Math.abs((z[0] - a[0]) * d[1] - (z[1] - a[1]) * d[0]); if (off(p) > REACH || off(q) > REACH) continue;
      const t = [p, q].map((z) => (z[0] - a[0]) * d[0] + (z[1] - a[1]) * d[1]), t0 = Math.max(0, Math.min(...t)), t1 = Math.min(L, Math.max(...t));
      if (t1 - t0 > 0.02) out.push([path.dist[j] + t0, path.dist[j] + t1]);
    } }
  }
  out.sort((x, y) => x[0] - y[0]); const joined = [];
  for (const [a, b] of out) { const z = joined.at(-1); if (z && a - z[1] < 0.25) z[1] = Math.max(z[1], b); else joined.push([a, b]); }
  return joined.filter(([a, b]) => b - a >= LEAST);
}

const seen = new WeakMap();
function floorMarks(paths, key, L, plan) {
  let per = seen.get(L); if (!per) seen.set(L, per = new Map()); const id = `${plan}|${key}`; if (per.has(id)) return per.get(id);
  const rooms = roomsOfFloor(L, plan), boxes = rooms.map((r) => P.bbox(P.regionPts(r.shape))), stops = {}, kinds = {};
  paths.forEach((path, w) => {
    if (path.length < 0.6) return; const b = P.bbox(path.pts), list = [];
    rooms.forEach((r, i) => { const q = boxes[i]; if (q.x0 > b.x1 + 1 || q.x1 < b.x0 - 1 || q.y0 > b.y1 + 1 || q.y1 < b.y0 - 1) return; for (const [from, to] of along(path, r.shape)) list.push([from, to, r.kind === 'home' || r.kind === 'core' || r.kind === 'corridor' ? r.kind : KIND[r.kind] || 'other']); });
    if (!list.length) return; list.sort((x, y) => x[0] - y[0]);
    kinds[w] = list; const cut = [];
    for (let i = 0; i + 1 < list.length; i++) { const at = (list[i][1] + list[i + 1][0]) / 2; if (Math.abs(list[i + 1][0] - list[i][1]) < 1.2 && at > 0.3 && at < path.length - 0.3) cut.push(Math.round(at * 1000) / 1000); }
    if (cut.length) stops[w] = cut;
  });
  const out = { stops, kinds }; per.set(id, out); return out;
}

/** The place on the walls of a building nearest to a door { at, out }: { wall, t }. */
function onWall(paths, door) {
  let best = null;
  paths.forEach((path, wall) => { for (let j = 0; j + 1 < path.pts.length; j++) { const a = path.pts[j], b = path.pts[j + 1], L = path.dist[j + 1] - path.dist[j]; if (L < 1e-6) continue; const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], t = Math.max(0, Math.min(L, (door.at[0] - a[0]) * d[0] + (door.at[1] - a[1]) * d[1])), q = Math.hypot(a[0] + d[0] * t - door.at[0], a[1] + d[1] * t - door.at[1]); if (d[1] * door.out[0] - d[0] * door.out[1] > 0.7 && (!best || q < best.q)) best = { wall, t: path.dist[j] + t, q }; } });
  return best && best.q < 1.5 ? best : null;
}

/** Marks of one building of a design, as plain data. plan: also use the rooms inside the homes (slower). */
function marksOf(x, all, doors, plan) {
  const m = x.m, paths = facadePaths(m), key = JSON.stringify(m.outline || m.shapes), layouts = [], floors = [], shut = {};
  for (let k = 0; k < m.floors; k++) {
    const marks = floorMarks(paths, key, x.floorData[k].layout, plan && x.floorData[k].use !== 'parking'); let i = layouts.indexOf(marks); if (i < 0) i = layouts.push(marks) - 1; floors.push(i);
    const y0 = floorBase(m, k), y1 = y0 + storeyHeight(m, k), near = all.filter((o) => o !== x && (o.m.base || 0) < y1 - 0.3 && (o.m.base || 0) + bodyHeight(o.m) > y0 + 0.3);
    if (near.length) paths.forEach((path, w) => {
      const spots = []; for (let t = 0.25; t < path.length; t += 0.5) { const { p, n } = path.at(t), hit = (q) => near.some((o) => o.m.shapes.some((s) => P.inShape([p[0] + n[0] * q, p[1] + n[1] * q], s))); const kind = hit(0.3) ? 'shut' : hit(1.6) || hit(2.4) ? 'close' : null; if (!kind) continue; const z = spots.at(-1); if (z && z[2] === kind && t - z[1] < 0.6) z[1] = t + 0.25; else spots.push([t - 0.25, t + 0.25, kind]); }
      if (spots.length) shut[`${w}|${k}`] = spots;
    });
  }
  // the lobby and exit doors the ground floor plan was made with, else the side nearest the street
  const L0 = x.floorData[0].layout, own = L0.housePlan?.ok && !m.doorPlan?.doors?.length ? (L0.planUnits?.[0]?.doors || []).filter((d) => d.kind === 'entry').map((d) => { const l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]); return { p: [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], n: [(d.b[1] - d.a[1]) / l, (d.a[0] - d.b[0]) / l], w: l, main: d.name !== 'service' }; }) : [];
  const given = own.length ? own : m.doorPlan?.doors?.length || (m.base || 0) > 0.6 ? [] : [L0.entrance, ...(L0.exits || [])].map((w) => w?.door && { ...w.door, main: w === L0.entrance }).filter(Boolean);
  const place = (d) => onWall(paths, { at: d.p, out: d.n }) || onWall(paths, { at: d.p, out: [-d.n[0], -d.n[1]] }), exits = given.filter((d) => !d.main).map((d) => { const s = place(d); return s && { wall: s.wall, t: Math.round(s.t * 1000) / 1000, door: Math.min(1.8, d.w || 1), h: 2.2 }; }).filter(Boolean), lobby = given.find((d) => d.main);
  const door = doors.find((d) => d.massId === m.id), house = !!(m.wholeHome || m.homeOf), on = (lobby && place(lobby)) || (door && (door.assumed || !m.doorPlan) ? onWall(paths, door) : null), wide = on && paths[on.wall].length;
  const size = house ? [2.6, 1.3, 2.5] : m.use === 'retail' ? [3.2, 2, 2.5] : m.use === 'residential' ? [5.2, 2, 2.5] : [6.4, 3.6, 2.7];
  // the lobby front stays within the lobby, so the rooms beside it keep their windows
  const hall = on && lobby && (layouts[floors[0]].kinds[on.wall] || []).find(([a, b, kind]) => kind === 'corridor' && on.t >= a && on.t <= b);
  if (hall) { size[0] = Math.max(size[1] + 0.2, Math.min(size[0], hall[1] - hall[0])); on.t = Math.max(hall[0] + size[0] / 2, Math.min(hall[1] - size[0] / 2, on.t)); }
  if (own.length && on) size[0] = Math.max(size[1] + 0.2, Math.min(size[0], 2 * (Math.min(on.t, wide - on.t) - 0.2)));      // the door stays where the plan of the house has it
  const entry = on && wide > size[0] + 0.4 && m.use !== 'parking' ? { wall: on.wall, t: Math.round(Math.max(size[0] / 2 + 0.2, Math.min(wide - size[0] / 2 - 0.2, on.t)) * 1000) / 1000, w: size[0], door: size[1], h: Math.min(size[2], storeyHeight(m, 0) - 0.6), house } : null;
  return { key, layouts, floors, shut, entry, exits: entry ? exits.filter((d) => d.wall !== entry.wall || Math.abs(d.t - entry.t) > (entry.w + d.door) / 2) : exits };
}

/** Hands plain marks to the facade of a building; they are used only while its outline is the one they were made for. */
export function useMarks(m, data) {
  if (!data || data.floors.length < m.floors || data.key !== JSON.stringify(m.outline || m.shapes)) return setFacadeMarks(m, null);
  const of = (w, k) => data.layouts[data.floors[k]], pick = (list, t) => list?.find(([a, b]) => t >= a && t <= b)?.[2] || null;
  setFacadeMarks(m, {
    get: (id) => { const [w, k] = id.split('|'), near = data.shut[id], cut = of(w, k)?.stops[w]; return near ? [...(cut || []), ...near.filter((s) => s[2] === 'shut').flatMap((s) => s.slice(0, 2))] : cut; },
    exits: data.exits || [],
    room: (w, k, t) => pick(data.shut[`${w}|${k}`], t) || pick(of(w, k)?.kinds[w], t), entry: data.entry,
  });
}

/** Marks of every building with a facade system, kept on the figures as x.facadeMarks. */
export function markFacades(D, project, { rooms = true } = {}) {
  if (!D.masses.some((x) => hasFacadeSystem(x.m))) return;
  const site = project.site, ring = site.plot || [], roles = site.frontEdges || [], i = Math.max(0, roles[0] ?? 0), a = ring[i], b = ring[(i + 1) % (ring.length || 1)];
  let doors = []; try { if (a && b) doors = mainDoors({ masses: D.masses, parking: D.parking }, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); } catch { doors = []; }
  for (const x of D.masses) if (hasFacadeSystem(x.m)) { x.facadeMarks = marksOf(x, D.masses, doors, rooms); useMarks(x.m, x.facadeMarks); }
}
/** The same marks for other copies of the buildings (a design made in the background, the buildings being shown). */
export function adoptMarks(D, masses = null) {
  for (const x of D?.masses || []) if (x.facadeMarks) for (const m of masses ? masses.filter((v) => v.id === x.m.id) : [x.m]) if (hasFacadeSystem(m)) useMarks(m, x.facadeMarks);
}

const OWN = ['window_w', 'window_h', 'sill', 'window_spacing', 'window_opacity', 'window_depth', 'window_frame_color', 'windows', 'balconies', 'balcony_w', 'balcony_d', 'balcony_every', 'cornices', 'facade'];
/** New buildings start with the facade of their use. One whose windows were already set by hand in its settings keeps those. */
export function startFacades(masses) {
  for (const m of masses || []) if (!m.facade && !(m.facadeStudy && Object.keys(m.facadeStudy).length) && !OWN.some((k) => m.details && m.details[k] !== undefined && m.details[k] !== DETAIL_DEFAULTS[k])) m.facade = defaultFacade(m);
  return masses;
}
/** Another use for a building: a facade nobody has changed follows it. */
export function changeUse(m, use) {
  const untouched = m.facade && JSON.stringify(m.facade) === JSON.stringify(defaultFacade(m)); m.use = use; if (untouched) m.facade = defaultFacade(m);
}
