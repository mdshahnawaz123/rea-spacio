// What the facade panel does to m.facade, without any screen: which systems and settings are offered, where a change goes,
// single windows, which window a click meets, and how the rules follow a wall that is moved or a building that is cut in two.
import { facadePaths } from './curves.js';
import { hasFacadeStudy, ORIENTATIONS } from './facade-study.js';
import { SYSTEMS, MOST, opening, specAt, facadeCells, defaultFacade } from './facade-system.js';
import { detailsOf } from './parametric.js';
import { refrontHouse } from './villa-plan.js';

const COLOURS = ['wall', 'accent', 'frame', 'glass_color'];
const colours = (s) => Object.fromEntries(COLOURS.filter((k) => s?.[k]).map((k) => [k, s[k]]));
export const useOf = (m) => (m.wholeHome || m.homeOf ? 'villa' : m.use);
/** Systems for the building's own type, and the others. */
export function systemsFor(m) {
  const use = useOf(m), ids = Object.keys(SYSTEMS), first = defaultFacade(m).spec.system, own = ids.filter((id) => SYSTEMS[id].uses.includes(use));
  own.sort((a, b) => (b === first) - (a === first) || (a === 'solid') - (b === 'solid'));
  return { first, own, more: ids.filter((id) => !own.includes(id)) };
}
/** Settings that change something for this system: a storey-high curtain wall has no sill, a solid wall only a colour. */
export function fieldsFor(spec, { use = 'office', where = 'all' } = {}) {
  const kind = SYSTEMS[spec.system].kind, homes = ['residential', 'hotel', 'villa'].includes(use) || !!(spec.balcony && spec.balcony !== 'none'), out = [];
  if (kind === 'solid') return ['wall'];
  if (kind === 'louvres') return ['bay', 'wall', 'accent'];
  out.push('bay', 'glass');
  if (kind !== 'curtain' || spec.system === 'shopfront') out.push('sill');
  if (kind !== 'punched') out.push('mullion');
  out.push('reveal'); if (kind === 'punched') out.push('arch');
  out.push('fin_d'); if (spec.fin_d > 0.02) out.push('fin_n');
  out.push('shade_d'); if (spec.shade_d > 0.02) out.push('shade_n');
  if (homes && where !== 'ground') { out.push('balcony'); if (spec.balcony && spec.balcony !== 'none') { out.push('balcony_d'); if (spec.balcony !== 'continuous') out.push('balcony_every'); if (spec.balcony !== 'none') out.push('rail'); } }
  if (homes || spec.screen) out.push('screen');
  return [...out, ...COLOURS];
}

// ---- where a change goes. t = { where: 'all' | 'ground' | 'wall' | 'floors' | 'N' | 'E' | 'S' | 'W', wall?, from?, through? } (floors from 0)
const sameWall = (r, t) => r.wall === t.wall && (t.where === 'wall' ? r.from == null && r.through == null : (r.from != null || r.through != null) && (r.from ?? 0) === t.from && (r.through ?? 250) === t.through);
export const inTarget = (row, t) => t.where === 'all' || (t.where === 'ground' ? row.floor === 0 : t.where === 'wall' ? row.wall === t.wall : t.where === 'floors' ? row.wall === t.wall && row.floor >= t.from && row.floor <= t.through : row.ori === t.where);
/** The rule stored for exactly this place, or null. */
export const ruleOf = (f, t) => (t.where === 'all' ? f.spec : t.where === 'ground' ? f.ground : ORIENTATIONS.includes(t.where) ? f.dir?.[t.where] : (f.walls || []).find((r) => sameWall(r, t))?.spec) || null;
/** The settings in force there. */
export function specOf(f, t, m) {
  if (t.where === 'all') return { ...SYSTEMS[f.spec.system].spec, ...f.spec };
  if (t.where === 'ground') return specAt(f, { wall: -1, floor: 0, ori: null });
  if (ORIENTATIONS.includes(t.where)) return specAt(f, { wall: -1, floor: Math.min(1, m.floors - 1), ori: t.where });
  const p = facadePaths(m)[t.wall], n = p?.at(p.length / 2).n, ori = n && (Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] >= 0 ? 'N' : 'S') : n[0] >= 0 ? 'E' : 'W');
  return specAt(f, { wall: t.wall, floor: t.where === 'floors' ? t.from : Math.min(1, m.floors - 1), ori });
}
/** Facade with the patch at that place. Another system starts with its own numbers; colours stay. */
export function setSpec(facade, t, patch) {
  const f = structuredClone(facade), put = (old) => (patch.system && patch.system !== old?.system ? { ...colours(old), ...patch } : { ...old, ...patch });
  if (t.where === 'all') f.spec = put(f.spec);
  else if (t.where === 'ground') f.ground = put(f.ground);
  else if (ORIENTATIONS.includes(t.where)) f.dir = { ...f.dir, [t.where]: put(f.dir?.[t.where]) };
  else {
    const old = (f.walls || []).find((r) => sameWall(r, t)), rest = (f.walls || []).filter((r) => r !== old), rule = { wall: t.wall, ...(t.where === 'floors' ? { from: t.from, through: t.through } : {}), spec: put(old?.spec) };
    // whole walls stand before floor ranges, so a range that was set for some floors is not undone by a change to its wall
    f.walls = [...rest, rule].sort((a, b) => (a.from != null) - (b.from != null));
    if (f.walls.length > MOST.walls) throw new Error('Too many wall rules.');
  }
  return f;
}
export function clearSpec(facade, t) {
  const f = structuredClone(facade);
  if (t.where === 'ground') delete f.ground;
  else if (ORIENTATIONS.includes(t.where)) { delete f.dir?.[t.where]; if (f.dir && !Object.keys(f.dir).length) delete f.dir; }
  else if (t.where !== 'all') { f.walls = (f.walls || []).filter((r) => !sameWall(r, t)); if (!f.walls.length) delete f.walls; }
  return f;
}
/** Places with settings of their own. */
export const placesOf = (f) => [...(f.ground ? [{ where: 'ground' }] : []), ...ORIENTATIONS.filter((o) => f.dir?.[o]).map((where) => ({ where })), ...(f.walls || []).map((r) => (r.from == null && r.through == null ? { where: 'wall', wall: r.wall } : { where: 'floors', wall: r.wall, from: r.from ?? 0, through: r.through ?? 250 }))];
/** First facade of a building: the full recommendation when its own system is chosen, else the plain system. */
export function startFacade(m, system = null) {
  const first = defaultFacade(m), f = !system || system === first.spec.system ? first : { v: 1, spec: { system } }, own = m.details || {};
  if ((m.base || 0) > 0.5) delete f.ground;                       // stands on a podium: its lowest floor is no lobby
  if (own.color) f.spec.wall = own.color; if (own.window_frame_color) f.spec.frame = own.window_frame_color;
  return f;
}
/** Earlier facade settings of a building that a facade system would stand in for: [key, values]. */
export function earlierFacade(m) {
  const out = []; if (m.facade) return out;
  if (m.details) {
    const d = detailsOf(m); if (d.windows) out.push(['windows', { w: d.window_w, h: d.window_h, s: d.window_spacing }]);
    if (d.balconies) out.push(['balconies']); if (d.cornices) out.push(['cornices']);
  }
  if (hasFacadeStudy(m)) out.push(['study', { sides: ORIENTATIONS.filter((o) => m.facadeStudy[o]).join(', ') }]);
  if (Object.values(m.floorOverrides || {}).some((o) => o.facade || o.color || o.cornices != null)) out.push(['floors']);
  return out;
}

/** Share of glass reached on the rows of a place, in percent. */
export function glassReached(rows, t = { where: 'all' }) {
  let area = 0, glass = 0;
  for (const r of rows) if (inTarget(r, t)) { area += r.length * r.storey; for (const q of r.bays) if (q.kind === 'glass' || q.kind === 'door') glass += q.w * q.h * (r.spec.arch ? 0.95 : 1); }
  return area ? 100 * glass / area : 0;
}

// ---- single windows. at = { wall, floor, bay }
const sameCell = (c, at) => c.wall === at.wall && c.floor === at.floor && c.bay === at.bay;
export const cellOf = (f, at, of) => (f.cells || []).find((c) => sameCell(c, at) && (of == null || c.of === of)) || null;
export function putCells(facade, list) {        // [{ wall, floor, bay, of, kind, … }] or with kind null: back to automatic
  const f = structuredClone(facade), key = (c) => `${c.wall}|${c.floor}|${c.bay}`, gone = new Set(list.map(key));
  f.cells = [...(f.cells || []).filter((c) => !gone.has(key(c))), ...list.filter((c) => c.kind)];
  if (f.cells.length > MOST.cells) throw new Error('Too many windows changed by hand.');
  if (!f.cells.length) delete f.cells; return f;
}
/** The window at `at` as it is, on every floor in the same place or along its row: { facade, done, missed } (missed: floors where no window stands there). */
export function copyCell(facade, rows, at, to) {
  const row = rows.find((r) => r.wall === at.wall && r.floor === at.floor), q = row?.bays[at.bay]; if (!q) return null;
  const { wall, floor, bay, of, ...rest } = cellOf(facade, at, q.of) || { kind: null }, list = []; let missed = 0;
  if (to === 'row') for (const b of row.bays) list.push({ wall: at.wall, floor: at.floor, bay: b.i, of: b.of, ...rest });
  else for (const r of rows) if (r.wall === at.wall) {
    const b = r.bays.find((v) => Math.abs(v.t - q.t) < 0.3 * Math.min(v.b - v.a, q.b - q.a));
    if (b && (b.kind !== 'louvres' || r === row)) list.push({ wall: at.wall, floor: r.floor, bay: b.i, of: b.of, ...rest }); else missed++;
  }
  return { facade: putCells(facade, list), done: list.length, missed };
}
/** The bay a ray meets first: origin [x, y, z] and direction in plan coordinates, z up. Works through balconies and rails. */
export function cellOnRay(rows, o, d) {
  let best = null;
  for (const r of rows) {
    const { pts, dist } = r.path;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey) || 1, facing = d[0] * ey - d[1] * ex;
      if (facing >= -1e-9) continue;                                        // seen from outside only
      const s = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / facing, z = o[2] + d[2] * s; if (s <= 0 || (best && s >= best.s) || z < r.base || z >= r.base + r.storey) continue;
      const u = ((o[0] + d[0] * s - a[0]) * ex + (o[1] + d[1] * s - a[1]) * ey) / L; if (u < 0 || u > L) continue;
      best = { s, row: r, t: dist[i] + u * (dist[i + 1] - dist[i]) / L };
    }
  }
  if (!best) return null; const bay = Math.max(0, best.row.bays.findIndex((q) => best.t <= q.b + 1e-6));
  return { wall: best.row.wall, floor: best.row.floor, bay, s: best.s };
}

// ---- the facade follows its walls
/** Rules and windows of `before` on the walls of `after`: each new wall takes over from the old wall it stands for. */
export function carryFacade(before, after, { map = (p) => p, flip = false, edge = null } = {}) {
  const f = before.facade; if (!f || (!f.walls?.length && !f.cells?.length)) return f && structuredClone(f);
  const old = facadePaths(before).map((p, i) => { const a = map(p.a), b = map(p.b); return { i, length: p.length, a: flip ? b : a, b: flip ? a : b }; }), now = facadePaths(after);
  const from = now.map((p) => {
    const L = p.chord, u = [(p.b[0] - p.a[0]) / L, (p.b[1] - p.a[1]) / L]; let best = null;
    for (const w of old) {
      const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (((w.b[0] - w.a[0]) * u[0] + (w.b[1] - w.a[1]) * u[1]) / l < 0.97) continue;
      const along = (q) => (q[0] - p.a[0]) * u[0] + (q[1] - p.a[1]) * u[1], over = Math.min(L, along(w.b)) - Math.max(0, along(w.a)); if (over < 0.3) continue;
      const off = Math.abs((w.a[0] - p.a[0]) * u[1] - (w.a[1] - p.a[1]) * u[0]), score = off < 0.05 ? off : w.i === edge ? 0.1 : off + 1;
      if (off < 25 && (!best || score < best.score)) best = { i: w.i, over, score, length: w.length };
    }
    return best;
  });
  const out = structuredClone(f), walls = (f.walls || []).flatMap((r) => from.flatMap((s, j) => (s?.i === r.wall ? [{ ...structuredClone(r), wall: j }] : [])));
  const cells = (f.cells || []).flatMap((c) => { const j = from.reduce((k, s, n) => (s?.i === c.wall && (k < 0 || s.over > from[k].over) ? n : k), -1); return j < 0 ? [] : [{ ...c, wall: j, bay: flip ? c.of - 1 - c.bay : c.bay }]; }).filter((c) => c.bay >= 0);
  if (walls.length) out.walls = walls.slice(0, MOST.walls); else delete out.walls; if (cells.length) out.cells = cells; else delete out.cells; return out;
}
/** After an edit that made a building another outline: wall rules, single windows and the front of a house go to the same walls again. */
export function keepWalls(before, m, opts) {
  if (before.facade) m.facade = carryFacade(before, m, opts); refrontHouse(before, m); return m;
}
/** The facade of floors start (included) to end (not included) as a building of its own. */
export function sliceFacade(facade, start, end) {
  if (!facade) return facade; const f = structuredClone(facade); if (start > 0) delete f.ground;
  const walls = (f.walls || []).flatMap((r) => { if (r.from == null && r.through == null) return [r]; const a = Math.max(start, r.from ?? 0) - start, b = Math.min(end - 1, r.through ?? 250) - start; return b < a ? [] : [{ ...r, from: a, through: b }]; });
  const cells = (f.cells || []).filter((c) => c.floor >= start && c.floor < end).map((c) => ({ ...c, floor: c.floor - start }));
  if (walls.length) f.walls = walls; else delete f.walls; if (cells.length) f.cells = cells; else delete f.cells; return f;
}

// ---- pictures: a small elevation drawn from the system's own numbers
export function facadePicture(id, given = null) {
  const sys = SYSTEMS[id], s = { ...sys.spec, ...given, system: id }, villa = sys.uses.includes('villa') && id !== 'solid', one = id === 'shopfront' || id === 'lobby', floors = one ? 1 : 2, h = one ? 5 : 3.8, top = villa ? 1.5 : 0.7, H = floors * h + top, W = H * 1.5, n = Math.max(2, Math.round(W / s.bay)), bay = W / n, o = opening(s, bay, h), r = (v) => Math.round(v * 100) / 100;
  const box = (x, y, w, q, c, more = '') => `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(q)}" fill="${c}" ${more}/>`, glass = s.glass_color || '#6f93a6', wall = s.wall || (villa ? '#efe6d6' : '#dfd8cc'), dark = s.frame || '#3f4347', accent = s.accent || '#a9825f'; let g = box(0, top, W, H - top, wall);
  for (let k = 0; k < floors; k++) for (let i = 0; i < n; i++) {
    const x = i * bay, y0 = H - k * h, bal = s.balcony && s.balcony !== 'none' && (s.balcony === 'continuous' || (i + k) % (s.balcony_every || 1) === 0);
    if (sys.kind === 'louvres') { for (let v = 0.5; v < h - 0.6; v += 0.42) g += box(x + 0.12, y0 - v - 0.2, bay - 0.24, 0.2, accent); continue; }
    if (!o) continue; const w = o.w, wx = x + (bay - w) / 2, y = y0 - 0.3 - o.sill - o.h;
    if (bal && s.balcony === 'recessed') g += box(x + 0.15, y0 - h + 0.35, bay - 0.3, h - 0.4, '#8d857a');
    if (sys.kind === 'curtain') g += box(wx, y0 - h + 0.12, w, h - 0.2, id === 'windowwall' ? '#b9c2c4' : '#8fa3ab');
    g += s.arch ? `<path d="M${r(wx)} ${r(y + o.h)}V${r(y + w / 2)}A${r(w / 2)} ${r(w / 2)} 0 0 1 ${r(wx + w)} ${r(y + w / 2)}V${r(y + o.h)}Z" fill="${glass}" stroke="${dark}" stroke-width=".12"/>` : box(wx, y, w, o.h, glass, sys.kind === 'punched' ? `stroke="${dark}" stroke-width=".12"` : '');
    if (sys.kind === 'punched' && !s.arch && w > 1) g += box(x + bay / 2 - 0.05, y, 0.1, o.h, dark);
    if (s.screen && (i + k) % 2 === 0) for (let v = wx + 0.1; v < wx + w; v += 0.3) g += box(v, y + (s.arch ? w / 2 : 0), 0.13, o.h - (s.arch ? w / 2 : 0), accent);
    if (bal) { const bw = s.balcony === 'continuous' ? bay : bay - 0.3, bx = x + (bay - bw) / 2; g += box(bx, y0 - 1.4, bw, 1.15, '#d8e8ee', 'fill-opacity=".85"') + box(bx, y0 - 1.5, bw, 0.14, dark) + (s.balcony === 'recessed' ? '' : box(bx, y0 - 0.28, bw, 0.34, '#fbf9f5') + box(bx, y0 + 0.06, bw, 0.5, '#5d564c', 'fill-opacity=".45"')); }
  }
  g += id === 'villa_med' ? `<path d="M${r(-0.2)} ${top}L${r(W * 0.12)} .1H${r(W * 0.88)}L${r(W + 0.2)} ${top}Z" fill="#b5674a"/>` : box(0, top - 0.25, W, 0.35, villa ? '#d9ccb6' : '#b9b2a6');
  return `<svg viewBox="0 0 ${r(W)} ${r(H)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${g}</svg>`;
}
export { facadeCells };
