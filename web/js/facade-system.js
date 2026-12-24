// The facade of a building as data: one system for the building, its ground floor, single walls or floor ranges, glass per
// compass direction, and single windows changed by hand. Everything that shows or counts a facade reads facadeCells() or
// facadeElements() here: 3D view, plans, elevations, IFC, glass share, checks, cost. Stored as m.facade; without it a
// building is exactly as before.
//   m.facade = { v: 1, spec, ground?: spec, walls?: [{ wall, from?, through?, spec }], dir?: { N|E|S|W: spec },
//                cells?: [{ wall, floor, bay, of, kind, w?, h?, sill? }] }
// `wall` is the index in facadePaths(m); floors count from 0; `of` is the number of bays when the cell was changed, so a cell
// that no longer fits is left out and reported instead of landing on another window. Later rules win: spec, ground, dir, walls.
import { facadePaths } from './curves.js';
import { orientationFromNormal, ORIENTATIONS } from './facade-study.js';

/** kind: how glass is laid out. uses: where the system is offered first. The numbers are starting points, all can be changed. */
export const SYSTEMS = {
  unitised: { label: 'Curtain wall, unitised', uses: ['office', 'hotel'], kind: 'curtain', spec: { bay: 1.5, glass: 55, mullion: 0.06, sill: 0, reveal: 0.05 } },
  stick: { label: 'Curtain wall, stick', uses: ['office', 'retail'], kind: 'curtain', spec: { bay: 1.35, glass: 65, mullion: 0.06, sill: 0, reveal: 0.05 } },
  ribbon: { label: 'Ribbon windows', uses: ['office'], kind: 'ribbon', spec: { bay: 1.5, glass: 45, mullion: 0.06, sill: 0.9, reveal: 0.12 } },
  punched: { label: 'Punched windows', uses: ['residential', 'office', 'hotel'], kind: 'punched', spec: { bay: 3.3, glass: 35, sill: 0.45, reveal: 0.25 } },
  french: { label: 'French windows and balconies', uses: ['residential', 'hotel'], kind: 'punched', spec: { bay: 3.4, glass: 38, sill: 0.05, reveal: 0.2, balcony: 'projecting', balcony_d: 1.8, balcony_every: 2, rail: 'glass' } },
  loggia: { label: 'Recessed balconies', uses: ['residential'], kind: 'punched', spec: { bay: 3.6, glass: 40, sill: 0.05, reveal: 0.2, balcony: 'recessed', balcony_d: 1.8, balcony_every: 2, rail: 'glass' } },
  bands: { label: 'Continuous balconies', uses: ['residential', 'hotel'], kind: 'punched', spec: { bay: 3.3, glass: 45, sill: 0.05, reveal: 0.1, balcony: 'continuous', balcony_d: 1.6, balcony_every: 1, rail: 'glass' } },
  windowwall: { label: 'Window wall', uses: ['residential'], kind: 'curtain', spec: { bay: 1.2, glass: 55, mullion: 0.07, sill: 0, reveal: 0.05 } },
  villa_modern: { label: 'Villa, contemporary', uses: ['villa'], kind: 'punched', spec: { bay: 4.2, glass: 26, sill: 0.1, reveal: 0.3 } },
  villa_arabic: { label: 'Villa, modern Arabic', uses: ['villa'], kind: 'punched', spec: { bay: 3.4, glass: 22, sill: 0.3, reveal: 0.35, arch: true, screen: 35 } },
  villa_med: { label: 'Villa, Mediterranean', uses: ['villa'], kind: 'punched', spec: { bay: 3.6, glass: 20, sill: 0.5, reveal: 0.25, arch: true } },
  shopfront: { label: 'Shopfront', uses: ['retail'], kind: 'curtain', spec: { bay: 3, glass: 70, mullion: 0.08, sill: 0.1, reveal: 0.15 } },
  lobby: { label: 'Tall glazed lobby', uses: ['office', 'hotel'], kind: 'curtain', spec: { bay: 3, glass: 85, mullion: 0.08, sill: 0, reveal: 0.1 } },
  louvres: { label: 'Open louvres (parking)', uses: ['parking'], kind: 'louvres', spec: { bay: 2.4, glass: 0, sill: 1, reveal: 0.05 } },
  solid: { label: 'Solid wall', uses: ['residential', 'office', 'villa', 'retail', 'hotel', 'parking'], kind: 'solid', spec: { bay: 3, glass: 0, sill: 0, reveal: 0 } },
};
/** Colours a system starts with where the person has chosen none, so an office, homes and a house read apart at once. */
const TONES = {
  curtain: { wall: '#7c8b95', accent: '#4d5a62', frame: '#cfd5d8', glass: '#426a84' }, homes: { wall: '#e9e2d6', accent: '#a9825f', frame: '#3f4347', glass: '#5a7688' },
  villa_modern: { wall: '#f1ece2', accent: '#9a7350', frame: '#2f3133', glass: '#55707a' }, villa_arabic: { wall: '#e6d5b8', accent: '#8a5f3c', frame: '#4b3a2c', glass: '#55696d' }, villa_med: { wall: '#efe0c6', accent: '#b0714a', frame: '#6b4d36', glass: '#5a7076' },
};
/** The colours of a spec: what the person chose, else those of its system. */
export function finishOf(spec) {
  const t = TONES[spec.system] || (['unitised', 'stick', 'ribbon', 'lobby', 'louvres'].includes(spec.system) ? TONES.curtain : TONES.homes);
  return { wall: spec.wall || t.wall, accent: spec.accent || t.accent, frame: spec.frame || t.frame, glass: spec.glass_color || t.glass };
}
export const FINISH = Object.freeze({ wall: '#e9e2d6', accent: '#a9825f', frame: '#3f4347', glass: '#5a7688' });
/** Number fields: [least, most]. glass and screen are percentages; fin_n: a fin every n bays; shade_n: rows of shades per storey. */
export const LIMITS = Object.freeze({ bay: [0.6, 8], glass: [0, 95], mullion: [0.03, 0.4], sill: [0, 1.6], head: [0.2, 1.6], reveal: [0, 0.6], fin_d: [0, 1.5], fin_n: [1, 8], shade_d: [0, 2], shade_n: [1, 4], balcony_d: [0.9, 3], balcony_every: [1, 8], screen: [0, 100] });
const BALCONY = ['none', 'projecting', 'recessed', 'continuous'], RAIL = ['glass', 'metal', 'solid'], CELL = ['window', 'door', 'solid'], COLOR = /^#[0-9a-f]{6}$/i, FULL = ['wall', 'accent', 'frame', 'glass_color'];
export const MOST = Object.freeze({ walls: 60, cells: 800 });

export function specIssue(s, partial = true) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return 'Choose a facade system.';
  if (s.system != null ? !Object.hasOwn(SYSTEMS, s.system) : !partial) return 'Choose a facade system from the list.';
  for (const [k, v] of Object.entries(s)) {
    if (k === 'system') continue;
    if (LIMITS[k]) { if (!Number.isFinite(v) || v < LIMITS[k][0] || v > LIMITS[k][1]) return `Facade ${k}: use ${LIMITS[k][0]} to ${LIMITS[k][1]}.`; }
    else if (FULL.includes(k)) { if (!COLOR.test(v)) return 'Use a six-digit colour.'; }
    else if (k === 'balcony') { if (!BALCONY.includes(v)) return 'Unknown balcony type.'; }
    else if (k === 'rail') { if (!RAIL.includes(v)) return 'Unknown railing.'; }
    else if (k === 'arch') { if (typeof v !== 'boolean') return 'Arch is yes or no.'; }
    else return `Unknown facade field ${k}.`;
  }
  return '';
}
const count = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
/** Why m.facade cannot be used, or ''. */
export function facadeIssue(f) {
  if (!f || typeof f !== 'object' || f.v !== 1) return 'Unknown facade data.';
  let e = specIssue(f.spec, false); if (e) return e;
  if (f.ground != null && (e = specIssue(f.ground))) return e;
  for (const [k, s] of Object.entries(f.dir || {})) { if (!ORIENTATIONS.includes(k)) return 'Use N, E, S or W.'; if ((e = specIssue(s))) return e; }
  if (f.walls != null && (!Array.isArray(f.walls) || f.walls.length > MOST.walls)) return 'Too many wall rules.';
  for (const w of f.walls || []) { if (!count(w?.wall, 0, 5000) || (w.from != null && !count(w.from, 0, 250)) || (w.through != null && !count(w.through, 0, 250))) return 'Choose a wall and floors.'; if ((e = specIssue(w.spec))) return e; }
  if (f.cells != null && (!Array.isArray(f.cells) || f.cells.length > MOST.cells)) return 'Too many windows changed by hand.';
  for (const c of f.cells || []) {
    if (!count(c?.wall, 0, 5000) || !count(c.floor, 0, 250) || !count(c.bay, 0, 2000) || !count(c.of, 1, 2000) || !CELL.includes(c.kind)) return 'Unknown window change.';
    for (const [k, lo, hi] of [['w', 0.3, 8], ['h', 0.3, 8], ['sill', 0, 3]]) if (c[k] != null && !(Number.isFinite(c[k]) && c[k] >= lo && c[k] <= hi)) return 'Window size out of range.';
  }
  return '';
}
export const hasFacadeSystem = (m) => !!m?.facade && !facadeIssue(m.facade);

/** What a building of this use starts with. villa: a house of its own (m.wholeHome / m.homeOf). */
export function defaultFacade(m) {
  const villa = !!(m.wholeHome || m.homeOf), use = villa ? 'villa' : m.use, first = { villa: 'villa_modern', residential: 'french', hotel: 'french', office: 'unitised', retail: 'shopfront', parking: 'louvres' }[use] || 'punched';
  const f = { v: 1, spec: { system: first } };
  if (first === 'unitised') { if ((m.base || 0) <= RAISED) f.ground = { system: 'lobby' }; f.dir = { E: { fin_d: 0.4 }, W: { fin_d: 0.4 }, S: { shade_d: 0.6 } }; }
  return f;
}

const merge = (base, s) => (!s ? base : s.system && s.system !== base.system ? { ...SYSTEMS[s.system].spec, ...pick(base), ...s } : { ...base, ...s });
const pick = (s) => Object.fromEntries(FULL.filter((k) => s[k]).map((k) => [k, s[k]]));       // colours go along to another system
/** Above this height (m) the lowest floor of a building is an upper floor: it stands on another building, or on its lower half after a split. */
export const RAISED = 0.6;
/** The settings that apply on one wall of one floor. base: height of that floor; a raised lowest floor does not take the ground floor's rule. */
export function specAt(f, { wall, floor, ori, base = 0 }) {
  let s = { ...SYSTEMS[f.spec.system].spec, ...f.spec };
  if (floor === 0 && base <= RAISED && f.ground) s = merge(s, f.ground);
  if (f.dir?.[ori]) s = merge(s, f.dir[ori]);
  for (const w of f.walls || []) if (w.wall === wall && floor >= (w.from ?? 0) && floor <= (w.through ?? 250)) s = merge(s, w.spec);
  return s;
}

const SLAB = 0.3, HEAD = 0.25, r3 = (v) => Math.round(v * 1000) / 1000;
/** Width and height of the opening of one bay for the glass share asked for; share reached is what fits. */
export function opening(spec, bay, storey) {
  const kind = SYSTEMS[spec.system].kind, want = ((spec.glass ?? 0) / 100) * bay * storey; if (kind === 'solid' || kind === 'louvres' || want < 0.05) return null;
  const head = spec.head ?? HEAD, clear = storey - SLAB;
  if (kind === 'curtain' || kind === 'ribbon') {
    const w = bay - (spec.mullion ?? 0.06), sill = Math.min(spec.sill ?? 0, clear - 0.4), h = Math.min(want / w, clear - sill); if (h < 0.3 || w < 0.3) return null;
    // a curtain wall keeps its glass at eye level: what is not glass is the spandrel, below and above
    const low = kind === 'ribbon' ? sill : Math.max(sill, Math.min((clear - h) * 0.6, 0.9)); return { w: r3(w), h: r3(h), sill: r3(low) };
  }
  const sill = Math.min(spec.sill ?? 0.4, clear - 0.8), most = clear - head - sill, widest = bay - 0.45; let h = Math.min(most, Math.max(0.6, storey * 0.62 + (0.45 - Math.min(0.45, sill)))), w = want / h;
  if (w > widest) { w = widest; h = Math.min(most, want / w); }
  if (w < 0.45) { w = 0.45; h = Math.min(most, want / w); }
  return w > bay - 0.1 || h < 0.3 ? null : { w: r3(w), h: r3(h), sill: r3(sill) };
}

// A house does not repeat one window: large garden openings in the living rooms, tall slots and small high windows elsewhere.
const HOUSE = { living: 2.2, majlis: 1.7, family: 2.2, dining: 1.7, bedroom: 1.1, kitchen: 0.8, hall: 0.6, stair: 0.6, corridor: 0.6, bath: 0.4, store: 0.3 }, PATTERN = [2.1, 0.6, 1.1, 0.45, 1.5];
const FLAT = { bath: 0.35, store: 0.35, hall: 0.6 };         // in a flat a bathroom has a small high window
function roomOpening(spec, width, storey, share, room, low) {
  const house = spec.system.startsWith('villa_'), wide = house && share >= 1.35, sill = wide && low ? 0.02 : room === 'bath' || room === 'store' ? 1.5 : wide ? 0.1 : spec.sill, glass = Math.min(72, (spec.glass || 0) * share);
  const o = opening({ ...spec, glass, sill }, width, storey); return o && { ...o, slide: wide && low };
}
/**
 * Places along a wall where a window may not cross (party walls, partitions), set by the design: "wall|floor" -> [metres].
 * The map may also have room(wall, floor, t), the kind of room behind that place (facade-marks.js), and entry: { wall, t, w, h },
 * the main door. Without them a wall is laid out by its bays alone.
 */
const marks = new WeakMap();
export const setFacadeMarks = (m, map) => { if (map) marks.set(m, map); else marks.delete(m); };
/**
 * Every wall of every floor: [{ wall, floor, path, length, storey, base, ori, use, spec, bays: [{ i, of, a, b, kind, w, h, sill, t, balcony, screen, hand }] }].
 * floors: (k) => { base, height, use }. kind: glass, door, spandrel (no opening), louvres, solid.
 */
export function facadeCells(m, floors) {
  if (!hasFacadeSystem(m)) return [];
  const f = m.facade, out = [], cells = new Map((f.cells || []).map((c) => [`${c.wall}|${c.floor}|${c.bay}`, c])), limit = marks.get(m);
  for (const [wall, path] of facadePaths(m).entries()) {
    if (path.length < 0.6) continue;
    const mid = path.at(path.length / 2), ori = orientationFromNormal(mid.n[0], mid.n[1]);
    for (let k = 0; k < m.floors; k++) {
      const { base, height, use } = floors(k), given = specAt(f, { wall, floor: k, ori, base }), spec = use === 'parking' && !(f.walls || []).some((w) => w.wall === wall && k >= (w.from ?? 0) && k <= (w.through ?? 250)) ? { ...SYSTEMS.louvres.spec, system: 'louvres', ...pick(given) } : given;
      const stops = [0, ...(limit?.get?.(`${wall}|${k}`) || []).filter((v) => v > 0.6 && v < path.length - 0.6).sort((a, b) => a - b), path.length], bays = [];
      for (let s = 0; s + 1 < stops.length; s++) { const L = stops[s + 1] - stops[s]; if (L < 0.05) continue; const n = Math.max(1, Math.min(400, Math.round(L / spec.bay))); for (let j = 0; j < n; j++) bays.push({ a: stops[s] + (L * j) / n, b: stops[s] + (L * (j + 1)) / n }); }
      const of = bays.length, kind = SYSTEMS[spec.system].kind, balcony = spec.balcony && spec.balcony !== 'none' && (k > 0 || base > RAISED) && !path.courtyard ? spec.balcony : null;
      const rooms = bays.map((q) => limit?.room?.(wall, k, (q.a + q.b) / 2) || null), house = spec.system.startsWith('villa_') && spec.glass > 0, every = Math.round(spec.balcony_every || 1), entry = k === 0 && limit?.entry?.wall === wall ? limit.entry : null, exits = k === 0 ? (limit?.exits || []).filter((d) => d.wall === wall) : [];
      // the share of each window in a house, kept to the glass share of the whole wall
      const weigh = house ? bays.map((q, i) => HOUSE[rooms[i]] ?? (of > 1 ? PATTERN[(i + wall * 2 + k * 3) % PATTERN.length] : 1)) : kind === 'punched' && spec.glass > 0 && rooms.some((r) => FLAT[r]) ? rooms.map((r) => FLAT[r] ?? 1) : null, mean = weigh ? weigh.reduce((t, w, i) => t + w * (bays[i].b - bays[i].a), 0) / path.length : 1;
      // balconies start at the bay that gives most living rooms one
      const phase = every > 1 && rooms.some(Boolean) ? Array.from({ length: every }, (_, p) => rooms.filter((r, i) => r === 'living' && i % every === p).length).reduce((b, n, p, all) => (n > all[b] ? p : b), 0) : 0;
      bays.forEach((q, i) => {
        const width = q.b - q.a, way = !!entry && q.b > entry.t - entry.w / 2 + 0.05 && q.a < entry.t + entry.w / 2 - 0.05, shut = way || exits.some((d) => Math.abs(d.t - (q.a + q.b) / 2) < (d.door + width) / 2 - 0.05 && width < 6) || rooms[i] === 'shut' || (rooms[i] === 'core' && kind === 'punched'), o = shut ? null : weigh ? roomOpening(spec, width, height, weigh[i] / mean, rooms[i], base < 0.6) : opening(spec, width, height), c = cells.get(`${wall}|${k}|${i}`), hand = c && c.of === of && !q.entry ? c : null;
        Object.assign(q, { i, of, t: (q.a + q.b) / 2, kind: kind === 'louvres' ? 'louvres' : o ? 'glass' : kind === 'solid' ? 'solid' : 'spandrel', w: o?.w || 0, h: o?.h || 0, sill: o?.sill || 0, room: rooms[i] });
        if (o?.slide) q.slide = true; if (shut) q.kind = 'solid'; if (way) q.entry = true;
        if (hand) { q.hand = true; if (hand.kind === 'solid') Object.assign(q, { kind: 'solid', w: 0, h: 0, sill: 0 }); else { const sill = Math.min(hand.sill ?? (hand.kind === 'door' ? 0.02 : q.sill || 0.4), height - SLAB - 0.5); Object.assign(q, { kind: hand.kind === 'door' ? 'door' : 'glass', w: r3(Math.min(hand.w ?? (q.w || 1.2), width - 0.06)), h: r3(Math.min(hand.h ?? (hand.kind === 'door' ? 2.3 : q.h || 1.5), height - SLAB - sill)), sill: r3(sill) }); } }
        // a balcony cut into the building stays clear of the corners, where the next wall has its own rooms, and out of bedrooms
        const cutIn = balcony !== 'recessed' || of < 3 || (i > 0 && i < of - 1 && (every === 1 || rooms[i] !== 'bedroom'));
        q.balcony = balcony && cutIn && q.kind !== 'solid' && (balcony === 'continuous' || (i % every === phase && !['bath', 'store', 'core', 'close'].includes(rooms[i]))) && (width > 1.8 || balcony === 'continuous') ? balcony : null;
        q.screen = !!spec.screen && q.kind === 'glass' && ((i * 37 + k * 53 + wall * 71) % 100) < spec.screen;
      });
      out.push({ wall, floor: k, path, length: path.length, storey: height, base, ori, use, spec, bays });
    }
  }
  return out;
}
/** Window changes by hand that no longer have their window. */
export const lostCells = (m, rows) => { const n = new Map(rows.map((r) => [`${r.wall}|${r.floor}`, r.bays.length])); return (m.facade?.cells || []).filter((c) => n.get(`${c.wall}|${c.floor}`) !== c.of || c.bay >= c.of); };

/** The same facade as boxes in the form buildingParts() uses, for elevations, IFC and the meshes. */
export function facadeElements(m, floors, doors = []) {
  const out = { windows: [], frames: [], doors: [], balconies: [], rails: [], cornices: [], fins: [], screens: [] };
  const rows = facadeCells(m, floors), entry = marks.get(m)?.entry, exits = marks.get(m)?.exits || [], joint = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`, around = rows.some((r) => r.bays.some((q) => q.balcony === 'continuous')) ? new Map(rows.map((r) => [`${r.floor}|${joint(r.path.a)}`, r])) : null, before = around && new Map(rows.map((r) => [`${r.floor}|${joint(r.path.b)}`, r]));
  // a continuous balcony goes round an outside corner: how far it runs on past the end of its wall
  const past = (r, o, sign) => { if (!o || o === r || o.bays.at(sign > 0 ? 0 : -1).balcony !== 'continuous') return 0; const a = r.path.at(sign > 0 ? r.length : 0).n, b = o.path.at(sign > 0 ? 0 : o.length).n, c = a[0] * b[0] + a[1] * b[1], x = (a[0] * b[1] - a[1] * b[0]) * sign; return x > 0.05 && c > -0.6 ? (o.spec.balcony_d ?? 1.6) * Math.tan(Math.acos(Math.max(-1, Math.min(1, c))) / 2) : 0; };
  for (const r of rows) {
    const { path, spec, wall: facade, floor, ori } = r, entries = doors.filter((d) => d.floor === floor && d.facade === facade), z0 = r.base + SLAB;
    const box = (t, off, z, w, d, h) => { const { p, n, angle } = path.at(t); return { x: p[0] + n[0] * off, y: p[1] + n[1] * off, z, w, d, h, angle, ori, floor, facade }; };
    if (entry && floor === 0 && entry.wall === facade && !entries.length) out.doors.push({ ...box(entry.t, 0.025, z0 + entry.h / 2, entry.door, 0.05, entry.h), distance: entry.t, doorId: 'entrance', entry: true });
    if (floor === 0) for (const [i, d] of exits.entries()) if (d.wall === facade) out.doors.push({ ...box(d.t, 0.025, z0 + d.h / 2, d.door, 0.05, d.h), distance: d.t, doorId: `exit${i + 1}`, exit: true });
    for (const v of entries) out.doors.push({ ...box(v.distance, 0.025, z0 + v.height / 2, v.width, 0.05, v.height), distance: v.distance, doorId: v.id });
    for (const q of r.bays) {
      if (q.w > 0 && (q.kind === 'glass' || q.kind === 'door') && !entries.some((v) => Math.abs(q.t - v.distance) < (v.width + q.w) / 2 + 0.05)) out.windows.push({ ...box(q.t, -Math.max(0.03, spec.reveal ?? 0.1), z0 + q.sill + q.h / 2, q.w, 0.04, q.h), distance: q.t, frames: [], opens: q.kind === 'door' || !!q.slide || (!!q.balcony && q.sill < 0.15), arch: !!spec.arch, bay: q.i, screen: q.screen, ...(q.balcony === 'recessed' ? { back: spec.balcony_d ?? 1.6 } : {}) });
      if (q.screen) out.screens.push({ ...box(q.t, 0.05, z0 + q.sill + q.h / 2, q.w + 0.16, 0.07, q.h + 0.12), kind: 'screen' });
      if (q.kind === 'louvres') { const up = Math.min(1.05, r.storey * 0.36); out.screens.push({ ...box(q.t, -0.06, r.base + (up + r.storey - 0.28) / 2, q.b - q.a - 0.22, 0.16, r.storey - 0.28 - up), kind: 'louvres' }); }
      if (q.balcony === 'recessed') out.rails.push({ ...box(q.t, -0.05, r.base + 0.18 + 0.6, q.b - q.a - 0.5, 0.07, 1.2), kind: spec.rail || 'glass', recessed: true, back: spec.balcony_d ?? 1.6 });
      if (q.balcony && q.balcony !== 'recessed') {
        const w = q.balcony === 'continuous' ? q.b - q.a : Math.min(q.b - q.a - 0.2, 6), d = spec.balcony_d ?? 1.6;
        const run = q.balcony === 'continuous', on = run && q.i === q.of - 1 ? past(r, around.get(`${floor}|${joint(path.b)}`), 1) : 0, back = run && q.i === 0 ? past(r, before.get(`${floor}|${joint(path.a)}`), -1) : 0;
        const slab = box(q.t, d / 2, r.base + 0.09, w + on, d, 0.18), rail = box(q.t, d - 0.035, r.base + 0.18 + 0.6, w + on + back, 0.07, 1.2), shift = (b, k) => { b.x += Math.cos(b.angle) * k; b.y += Math.sin(b.angle) * k; return b; };
        out.balconies.push({ ...shift(slab, on / 2), kind: q.balcony }); out.rails.push({ ...shift(rail, (on - back) / 2), kind: spec.rail || 'glass' });
        const ends = run ? [...(q.i === 0 && !back ? [-1] : []), ...(q.i === q.of - 1 && !on ? [1] : [])] : [-1, 1];
        for (const s of ends) out.rails.push({ ...box(q.t + s * (w / 2 - 0.035), d / 2, r.base + 0.18 + 0.6, 0.07, d, 1.2), kind: spec.rail || 'glass' });
      }
      if (spec.fin_d > 0.02 && !path.courtyard && q.room !== 'shut' && q.i % Math.round(spec.fin_n || 1) === 0) out.fins.push({ ...box(q.a, spec.fin_d / 2, r.base + r.storey / 2, 0.06, spec.fin_d, r.storey), kind: 'vertical', finDepth: spec.fin_d, finSpacing: (q.b - q.a) * Math.round(spec.fin_n || 1) });
      if (spec.shade_d > 0.02 && !path.courtyard && q.w > 0) { const n = Math.round(spec.shade_n || 1), top = z0 + q.sill + (q.h || 1); for (let s = 0; s < n; s++) out.fins.push({ ...box(q.t, spec.shade_d / 2, top - (s * (q.h || 1)) / n, q.b - q.a, spec.shade_d, 0.06), kind: 'horizontal', finDepth: spec.shade_d, finSpacing: (q.h || 1) / n }); }
    }
  }
  return out;
}

/** Shading per direction, as the mean over its walls: { N: { hFinDepth, hFinSpacing, vFinDepth, vFinSpacing, bay, window_h, sill, windows } }. */
export function facadeShading(m, floors) {
  const by = Object.fromEntries(ORIENTATIONS.map((o) => [o, { a: 0, hFinDepth: 0, hFinSpacing: 0, vFinDepth: 0, vFinSpacing: 0, bay: 0, window_h: 0, sill: 0, windows: 0, fins: 0 }]));
  for (const r of facadeCells(m, floors)) {
    const o = by[r.ori], s = r.spec, a = r.length * r.storey, open = r.bays.filter((q) => q.w), h = open.reduce((t, q) => t + q.h, 0) / (open.length || 1), out = !r.path.courtyard, band = s.balcony === 'continuous' && open.some((q) => q.balcony) ? s.balcony_d ?? 1.6 : 0;
    o.a += a; o.bay += a * (r.length / r.bays.length); o.window_h += a * h; o.sill += a * (open[0]?.sill || 0); o.windows += open.length; const hd = out ? Math.max(s.shade_d || 0, band) : 0, vd = out ? s.fin_d || 0 : 0;
    o.hFinDepth += a * hd; o.hFinSpacing += a * ((h || r.storey) / (s.shade_d ? Math.round(s.shade_n || 1) : 1)); o.vFinDepth += a * vd; o.vFinSpacing += a * (r.length / r.bays.length) * Math.round(s.fin_n || 1); o.fins += (hd ? open.length : 0) + (vd ? r.bays.length : 0);
  }
  for (const o of Object.values(by)) { for (const k of ['hFinDepth', 'hFinSpacing', 'vFinDepth', 'vFinSpacing', 'bay', 'window_h', 'sill']) o[k] = o.a ? o[k] / o.a : 0; delete o.a; }
  return by;
}

/** Wall and glass areas of the outside walls (not those against another building), whole and per direction: { area, glass, share, byOri: { N: { area, glass, share } } }; courtyards count. */
export function facadeGlass(m, floors) {
  const byOri = Object.fromEntries(ORIENTATIONS.map((o) => [o, { area: 0, glass: 0 }]));
  for (const r of facadeCells(m, floors)) { const o = byOri[r.ori]; o.area += (r.length - r.bays.reduce((t, q) => t + (q.room === 'shut' ? q.b - q.a : 0), 0)) * r.storey; for (const q of r.bays) if (q.kind === 'glass' || q.kind === 'door') o.glass += q.w * q.h * (r.spec.arch ? 0.95 : 1); }
  const all = Object.values(byOri).reduce((t, o) => ({ area: t.area + o.area, glass: t.glass + o.glass }), { area: 0, glass: 0 }), share = (o) => (o.area > 0 ? (100 * o.glass) / o.area : 0);
  for (const o of Object.values(byOri)) o.share = share(o);
  return { ...all, share: share(all), byOri };
}
