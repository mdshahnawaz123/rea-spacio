// Landscape layer: zones (lawn, planting, paving, road, water, play, pool deck, roof garden) and trees, per design option.
// Deterministic: areas come from the zone outlines clipped to the plot and the building footprints; cost uses the
// user's own rates (no defaults pretend to be market prices); checks use the user's own targets (not authority rules).
import * as P from './poly.js';
import { streetZones, streetTrees, streetFigures } from './streets.js';
import * as PLANT_DATA from './plants-uae.js';
import { plantingFigures, plantingChecks, waterSettings } from './landscape-planting.js';
import { pedestrianFigures } from './landscape-pedestrian.js';
import { communityFigures, communityChecks, gsfSettings } from './landscape-community.js';

export const ZONE_KINDS = {
  lawn: { label: 'Lawn', soft: true, color: 0x9fcf7f, css: '#9fcf7f' },
  planting: { label: 'Planting bed', soft: true, color: 0x5f9e57, css: '#5f9e57' },
  paving: { label: 'Paving / plaza', soft: false, color: 0xddd6c6, css: '#ddd6c6' },
  road: { label: 'Road / drop-off', soft: false, color: 0xb7bcc4, css: '#b7bcc4' },
  water: { label: 'Water feature', soft: false, water: true, color: 0x7fbde6, css: '#7fbde6' },
  play: { label: 'Play area', soft: false, color: 0xf1c46a, css: '#f1c46a' },
  pool: { label: 'Pool deck', soft: false, color: 0xc9e6f3, css: '#c9e6f3' },
  gravel: { label: 'Gravel / desert mulch', soft: false, dry: true, color: 0xe3cfa3, css: '#e3cfa3' },
  wadi: { label: 'Wadi / bioswale', soft: false, dry: true, color: 0xc9b08a, css: '#c9b08a' },
};
export const HARD_KINDS = ['paving', 'road', 'play', 'pool'];
/** Dry landscape: permeable, not irrigated lawn or beds, not paved (gravel and sand mulch, dry stream beds). */
export const DRY_KINDS = ['gravel', 'wadi'];

/** Project-level settings: rates (AED) and targets. All start empty: enter your own. */
export const LANDSCAPE_DEFAULTS = {
  rates: { lawn: 0, planting: 0, paving: 0, road: 0, water: 0, play: 0, pool: 0, gravel: 0, wadi: 0, tree: 0, roof_extra: 0 },
  targets: { min_green_pct: null, min_canopy_pct: null, bays_per_tree: null, min_native_pct: null, max_irrigation_m3d: null, max_walk_m: null, min_path_shade_pct: null,
    min_gsf: null, min_shared_open_pct: null, min_open_per_home: null, max_play_distance_m: null },
};
export const RATE_FIELDS = [
  ['lawn', 'Lawn', 'AED/m²'], ['planting', 'Planting bed', 'AED/m²'], ['paving', 'Paving / plaza', 'AED/m²'],
  ['road', 'Road / drop-off', 'AED/m²'], ['water', 'Water feature', 'AED/m²'], ['play', 'Play area', 'AED/m²'],
  ['pool', 'Pool deck', 'AED/m²'], ['gravel', 'Gravel / desert mulch', 'AED/m²'], ['wadi', 'Wadi / bioswale', 'AED/m²'],
  ['tree', 'Tree (each)', 'AED'], ['roof_extra', 'Roof garden extra', 'AED/m²'],
];
export const TARGET_FIELDS = [
  ['min_green_pct', 'Green area (ground + roof)', '% of plot'], ['min_canopy_pct', 'Tree canopy', '% of open ground'],
  ['bays_per_tree', 'One tree per', 'surface bays'],
  ['min_native_pct', 'Native trees', '% of trees'], ['max_irrigation_m3d', 'Irrigation demand, at most', 'm³/day'],
  ['max_walk_m', 'Entrance to street, at most', 'm walk'], ['min_path_shade_pct', 'Shade on pedestrian routes', '% of length'],
  ['min_gsf', 'Green Space Factor, at least', '0–1'], ['min_shared_open_pct', 'Shared open space', '% of plot'],
  ['min_open_per_home', 'Open space per home', 'm²'], ['max_play_distance_m', 'Play area from every building, at most', 'm'],
];

const uid = () => Math.random().toString(36).slice(2, 10);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const emptyLandscape = () => ({ zones: [], trees: [] });
export function settings(project) {
  const L = project.landscape || {};
  return { rates: { ...LANDSCAPE_DEFAULTS.rates, ...(L.rates || {}) }, targets: { ...LANDSCAPE_DEFAULTS.targets, ...(L.targets || {}) },
    water: waterSettings(L.water), gsf: gsfSettings(L.gsf) };
}

/** A new ground zone from a drawn outline. Throws a plain message when the outline is unusable. */
export function makeZone(kind, ring, extra = {}) {
  if (!ZONE_KINDS[kind]) throw new Error('Choose a landscape type.');
  if (!Array.isArray(ring) || ring.length < 3 || ring.some((p) => !Array.isArray(p) || !p.every(fin)) || !P.isSimple(ring) || P.ringArea(ring) < 1)
    throw new Error('Draw a simple outline of at least 1 m².');
  return { id: uid(), kind, ring: P.ccw(ring), level: 'ground', ...extra };
}

/** A roof garden covering a building's roof, set back from the edge. */
export function makeRoofGarden(mass, kind = 'planting', setback = 1.5) {
  if (!mass) throw new Error('Select a building first.');
  if (!ZONE_KINDS[kind]?.soft) throw new Error('A roof garden is lawn or planting.');
  return { id: uid(), kind, level: 'roof', massId: mass.id, setback };
}

/** Trees at the clicked points, or along a line every `spacing` metres. */
export function makeTrees(points, { canopy = 6, spacing = null, species = null } = {}) {
  if (species != null && !PLANT_DATA.PLANTS.some((p) => p.id === species && (p.form === 'tree' || p.form === 'palm'))) throw new Error('Choose a tree or palm species.');
  if (!fin(canopy) || canopy < 1 || canopy > 30) throw new Error('Canopy diameter must be 1–30 m.');
  const pts = (points || []).filter((p) => Array.isArray(p) && p.every(fin));
  if (!pts.length) throw new Error('Click where the trees go.');
  let out = pts;
  if (spacing != null) {
    if (!fin(spacing) || spacing < 2 || spacing > 100) throw new Error('Tree spacing must be 2–100 m.');
    // one tree every `spacing` metres measured along the whole line, starting at its first point
    const seg = pts.slice(1).map((b, i) => ({ a: pts[i], b, len: Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]) }));
    const total = seg.reduce((t, s) => t + s.len, 0);
    out = [];
    for (let d = 0; d <= total + 1e-9; d += spacing) {
      let rest = d, s = seg.find((x) => (rest <= x.len + 1e-9 ? true : ((rest -= x.len), false))) || seg.at(-1);
      if (!s) { out.push(pts[0]); break; }
      const f = s.len ? Math.min(1, rest / s.len) : 0;
      out.push([s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f]);
    }
  }
  return out.map(([x, y]) => ({ id: uid(), x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, canopy, ...(species ? { species } : {}) }));
}

const circle = (x, y, r, n = 20) => [{ outer: Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)]), holes: [] }];

/**
 * Figures for one design option. `D` is the design from computeDesign (plot, footprintRegion, masses, parking).
 * Overlaps: a zone drawn later sits on top of earlier ones (the earlier one loses the overlapped part).
 */
export function landscapeFigures(project, alt, D) {
  const own = alt?.landscape || emptyLandscape(), roads = streetZones(alt);
  // streets lie on top of the drawn landscape; without streets nothing here changes
  const L = roads.length ? { ...own, zones: [...(own.zones || []), ...roads], trees: [...(own.trees || []).filter((t) => !roads.some((z) => z.kind !== 'planting' && P.inShape([t.x, t.y], z.shape))), ...streetTrees(alt, (id) => PLANT_DATA.PLANTS.find((p) => p.id === id)?.canopy_m)] } : own;
  const { rates, targets, water: waterOwn, gsf: gsfOwn } = settings(project);
  const plot = D.plot || [], plotA = D.plotArea || P.regionArea(plot);
  const fp = D.footprintRegion || [];
  const open = fp.length ? P.difference(plot, fp) : plot;
  const openA = P.regionArea(open);
  const issues = [];
  const byKind = Object.fromEntries(Object.keys(ZONE_KINDS).map((k) => [k, 0]));
  const zones = [];
  // ground zones, top-most first so each later zone keeps its full area
  const ground = (L.zones || []).filter((z) => z.level !== 'roof');
  let taken = [];
  for (let i = ground.length - 1; i >= 0; i--) {
    const z = ground[i];
    if (!ZONE_KINDS[z.kind] || (!z.shape && (!Array.isArray(z.ring) || z.ring.length < 3))) { issues.push(`A landscape zone has no usable outline and was skipped.`); continue; }
    const drawn = [z.shape || { outer: z.ring, holes: [] }];
    let region = P.intersect(drawn, open);
    const clippedOut = P.regionArea(drawn) - P.regionArea(region);
    if (taken.length) region = P.difference(region, taken);
    const area = P.regionArea(region);
    if (clippedOut > 0.5 && !z.street) issues.push(`${ZONE_KINDS[z.kind].label}: ${Math.round(clippedOut)} m² outside the open plot (under a building or beyond the boundary) is not counted.`);
    taken = taken.length ? P.union(taken, region) : region;
    byKind[z.kind] += area;
    zones.unshift({ id: z.id, kind: z.kind, level: 'ground', area, region, mix: z.mix, ped: !!z.ped, role: z.role, ...(z.street ? { street: z.street, band: z.band } : {}) });
  }
  // roof gardens
  let roofSoft = 0;
  for (const z of (L.zones || []).filter((v) => v.level === 'roof')) {
    const x = (D.masses || []).find((v) => v.m.id === z.massId);
    if (!ZONE_KINDS[z.kind]?.soft) { issues.push('A roof garden of an unknown type was skipped.'); continue; }
    if (!x) { issues.push('A roof garden sits on a building that no longer exists and was skipped.'); continue; }
    const region = P.offset(x.m.shapes, -(fin(z.setback) ? z.setback : 1.5));
    const area = P.regionArea(region);
    roofSoft += area;
    zones.push({ id: z.id, kind: z.kind, level: 'roof', massId: z.massId, area, region, top: x.top, mix: z.mix });
  }
  // trees: count only those on open ground; canopy clipped to the open plot
  const trees = [], circles = [];
  let blocked = 0, streetList = null;
  for (const t of L.trees || []) {
    if (!fin(t.x) || !fin(t.y)) continue;
    if (!P.inRegion([t.x, t.y], open)) { blocked++; continue; }
    trees.push(t);
    circles.push(circle(t.x, t.y, (fin(t.canopy) ? t.canopy : 6) / 2));
  }
  if (blocked) issues.push(`${blocked} tree${blocked === 1 ? '' : 's'} inside a building or outside the plot ${blocked === 1 ? 'is' : 'are'} not counted.`);
  const canopyRegion = circles.length ? P.intersect(P.unionAll(circles), open) : [];
  const canopyArea = P.regionArea(canopyRegion);

  const groundSoft = byKind.lawn + byKind.planting;
  const hard = HARD_KINDS.reduce((t, k) => t + byKind[k], 0);
  const water = byKind.water;
  const dry = DRY_KINDS.reduce((t, k) => t + byKind[k], 0);
  const assigned = groundSoft + hard + water + dry;
  const unassigned = Math.max(0, openA - assigned);
  const green = groundSoft + roofSoft;
  const zoneCost = zones.reduce((t, z) => t + z.area * (rates[z.kind] || 0) + (z.level === 'roof' ? z.area * (rates.roof_extra || 0) : 0), 0);
  const cost = zoneCost + trees.length * (rates.tree || 0);
  const surfaceBays = (D.parking?.aboveGround || 0) + (D.parking?.surfaceBays || 0);
  // species schedule, native share and concept-stage irrigation (landscape-planting.js; plant data in plants-uae.js)
  const planting = plantingFigures({ zones, treeList: trees }, PLANT_DATA, waterOwn);
  // pedestrian pavement designed from the model (landscape-pedestrian.js): walks, shade, stale check
  const pedestrian = pedestrianFigures(L, D, canopyRegion);
  if (pedestrian) issues.push(...pedestrian.issues);
  if (roads.length) for (const f of (streetList = streetFigures(alt, { zones, treeList: trees }, fp))) if (f.whole - f.area > 0.03 * f.whole) issues.push(`Street${alt.streets.length > 1 ? ` ${alt.streets.findIndex((s) => s.id === f.id) + 1}` : ''}: ${Math.round(f.whole - f.area)} m² lie outside the open plot, under a building or under another street, and are not counted here.`);
  const LF = {
    ...(streetList ? { streets: streetList } : {}), zones, byKind, groundSoft, roofSoft, green, hard, water, dry, assigned, unassigned, openArea: openA, plotArea: plotA,
    greenPct: plotA ? (100 * green) / plotA : 0, softPctOfOpen: openA ? (100 * groundSoft) / openA : 0,
    trees: trees.length, treeList: trees, treesBlocked: blocked, canopyArea, canopyPct: openA ? (100 * canopyArea) / openA : 0, canopyRegion,
    surfaceBays, cost, issues, targets, planting, pedestrian, concept: L.concept || null, ratesEntered: Object.values(rates).some((v) => v > 0),
    empty: !(L.zones?.length || L.trees?.length),
  };
  // community experience: Green Space Factor, shared open space per home, play near every building (landscape-community.js)
  LF.community = communityFigures(LF, D, gsfOwn);
  return LF;
}

/** Concept checks against the user's own targets (rows only when a target is set). */
export function landscapeChecks(LF) {
  const t = LF.targets || {}, rows = [];
  const fmt = (v, d = 1) => (fin(v) ? v.toFixed(d) : '—');
  if (fin(t.min_green_pct)) rows.push(['Green area (ground + roof)', `≥ ${fmt(t.min_green_pct, 0)}% of plot`, `${fmt(LF.greenPct)}%`, LF.greenPct >= t.min_green_pct]);
  if (fin(t.min_canopy_pct)) rows.push(['Tree canopy', `≥ ${fmt(t.min_canopy_pct, 0)}% of open ground`, `${fmt(LF.canopyPct)}%`, LF.canopyPct >= t.min_canopy_pct]);
  if (fin(t.bays_per_tree) && t.bays_per_tree > 0) {
    const need = Math.ceil(LF.surfaceBays / t.bays_per_tree);
    rows.push(['Trees for surface parking', `1 per ${fmt(t.bays_per_tree, 0)} bays (${need} trees)`, `${LF.trees} trees`, LF.trees >= need]);
  }
  if (LF.planting) rows.push(...plantingChecks(LF.planting, t));
  if (LF.community) rows.push(...communityChecks(LF.community, t));
  if (LF.pedestrian) {
    const PF = LF.pedestrian;
    if (fin(t.max_walk_m)) rows.push(['Longest walk from an entrance to the street', `≤ ${fmt(t.max_walk_m, 0)} m`, PF.worstWalk == null ? 'no route' : `${fmt(PF.worstWalk, 0)} m (${PF.worstRoute.building}, ${PF.worstRoute.door})`,
      PF.worstWalk != null && PF.worstWalk <= t.max_walk_m && PF.connected === PF.entrances]);
    if (fin(t.min_path_shade_pct)) rows.push(['Shade on pedestrian routes', `≥ ${fmt(t.min_path_shade_pct, 0)}% of the length`, `${fmt(PF.shadedPct)}%`, PF.shadedPct >= t.min_path_shade_pct]);
  }
  return rows;
}
