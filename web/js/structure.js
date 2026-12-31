// Structural column-grid screen (concept stage).
//
// For each building: a regular column grid set out on the typical occupied floor plate (its minimum rotated
// rectangle), with as few bays as keep every span within the chosen limit; then four checks a structural engineer
// asks first: largest span against the limit, columns standing inside homes, cores off the grid, and towers whose
// columns do not land on the grid of the building below (a transfer structure). Indicative only: it does not size
// anything, and the real grid follows the architecture and the engineer's design.
//
// A generated building brings its own grid lines (m.columnGrid, column-grid.js), set out on its party walls, corridor and
// core walls. They are tested here with the same limits; once the outline changes, the even grid is used again.
//
// Span limits are the economic spans in The Concrete Centre's "Economic Concrete Frame Elements to Eurocode 2"
// (Goodchild, Webster and Elliott, 2009): in-situ RC flat slabs up to about 8-9 m, post-tensioned flat slabs up to
// 12-13 m, ribbed slabs 8-12 m. The default limit is 9 m (RC flat slab); the rule set's 'max_span' changes it.
import * as P from './poly.js';

export const SPAN_SOURCE = 'Economic spans from The Concrete Centre, "Economic Concrete Frame Elements to Eurocode 2" (2009): RC flat slab up to about 8–9 m, post-tensioned flat slab 12–13 m, ribbed slab 8–12 m.';
export const SYSTEMS = [
  { key: 'rc_flat_slab', label: 'RC flat slab', max: 9 },
  { key: 'rc_ribbed', label: 'RC ribbed slab', max: 12 },
  { key: 'pt_flat_slab', label: 'Post-tensioned flat slab', max: 13 },
];
export const DEFAULT_SPAN = 9;
export const ON_LINE = 0.75;      // a core wall within this of a grid line counts as on the grid
const LAND = 0.6;          // an upper column within this of a lower column lands on it
export const IN_HOME = 0.45;      // a column further than this inside a home stands in the room, not in its walls

function largestShape(F) {
  return (F || []).reduce((b, s) => (!b || P.shapeArea(s) > P.shapeArea(b) ? s : b), null);
}

// grid on one plate: lines in the plate's own frame, columns inside the plate
export function plateGrid(F, maxSpan = DEFAULT_SPAN, own = null) {
  const s = largestShape(F);
  if (!s || s.outer.length < 3) return null;
  const k = P.mrr(s.outer);
  const given = own && Math.abs(own.w - k.w) < 0.05 && Math.abs(own.d - k.d) < 0.05 && Math.abs(own.area - P.regionArea(F)) < 1 && [own.xs, own.ys].every((l) => Array.isArray(l) && l.length > 1 && l.every(Number.isFinite)) ? own : null;
  let nx = Math.max(1, Math.ceil(k.w / maxSpan - 1e-6)), ny = Math.max(1, Math.ceil(k.d / maxSpan - 1e-6));
  let sx = k.w / nx, sy = k.d / ny;
  const toWorld = (x, y) => P.rot([k.c[0] + x, k.c[1] + y], k.c, k.angle);
  let xs = Array.from({ length: nx + 1 }, (_, i) => -k.w / 2 + i * sx), ys = Array.from({ length: ny + 1 }, (_, j) => -k.d / 2 + j * sy);
  if (given) {
    // the largest gap counts, also between the last line and the edge of the plate
    const widest = (l, h) => [-h, ...l, h].reduce((t, v, i, a) => (i ? Math.max(t, v - a[i - 1]) : t), 0);
    xs = [...given.xs].sort((a, b) => a - b); ys = [...given.ys].sort((a, b) => a - b);
    nx = xs.length - 1; ny = ys.length - 1; sx = widest(xs, k.w / 2); sy = widest(ys, k.d / 2);
  }
  // under a smaller tower its own lines hold only below it; the floor round it has an even set (column-grid.js)
  const out = given?.outer?.box?.length === 4 && [given.outer.xs, given.outer.ys].every((l) => Array.isArray(l) && l.length > 1 && l.every(Number.isFinite)) ? given.outer : null;
  const within = (x, y) => x > out.box[0] - 0.05 && x < out.box[2] + 0.05 && y > out.box[1] - 0.05 && y < out.box[3] + 0.05, at = [];
  for (const x of xs) for (const y of ys) if (!out || within(x, y)) at.push([x, y]);
  if (out) for (const x of out.xs) for (const y of out.ys) if (!within(x, y)) at.push((out.moved || []).find((q) => Math.abs(q[0] - x) < 0.01 && Math.abs(q[1] - y) < 0.01)?.slice(2) || [x, y]);
  const columns = [], dropped = [];
  for (const [x, y] of at) {
    const p = toWorld(x, y);
    (P.inRegion(p, F) || P.ringDist(p, s.outer) < 0.3 ? columns : dropped).push(p);
  }
  const all = (X, Y, x0 = -k.w / 2, x1 = k.w / 2, y0 = -k.d / 2, y1 = k.d / 2) => [...X.map((x) => [toWorld(x, y0), toWorld(x, y1)]), ...Y.map((y) => [toWorld(x0, y), toWorld(x1, y)])];
  const extra = (l, o) => l.filter((v) => !o.some((q) => Math.abs(q - v) < 0.01));
  const lines = out ? [...all(out.xs, out.ys), ...all(extra(xs, out.xs), extra(ys, out.ys), ...[out.box[0], out.box[2], out.box[1], out.box[3]])] : all(xs, ys);
  const fill = P.regionArea(F) / (k.w * k.d || 1);
  return { frame: k, nx, ny, spans: [sx, sy], xs: out ? out.xs : xs, ys: out ? out.ys : ys, ...(out ? { inner: { xs, ys } } : {}), columns, dropped: dropped.length, lines, irregular: fill < 0.85 || dropped.length > 0, maxSpan, fitted: !!given };
}

function local(g, p) {
  const q = P.rot(p, g.frame.c, -g.frame.angle);
  return [q[0] - g.frame.c[0], q[1] - g.frame.c[1]];
}

function coreOnGrid(g, core) {
  const pts = core.outer.map((p) => local(g, p));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const near = (vals, lines) => [Math.min(...vals), Math.max(...vals)].some((v) => lines.some((l) => Math.abs(l - v) <= ON_LINE));
  return near(xs, [...g.xs, ...(g.inner?.xs || [])]) && near(ys, [...g.ys, ...(g.inner?.ys || [])]);
}

export function buildingGrid(x, project) {
  const maxSpan = Number(project?.rules?.max_span) > 0 ? Number(project.rules.max_span) : DEFAULT_SPAN;
  const floor = (x.floorData || [{ layout: x.layout, use: x.m?.use }]).find((f) => ['residential', 'office', 'hotel'].includes(f.use) && f.layout?.gross) ||
    (x.floorData || [])[0] || { layout: x.layout };
  const L = floor.layout || x.layout || {};
  const F = x.m?.shapes || [];
  const g = plateGrid(F, maxSpan, x.m?.columnGrid || L.columnGrid);
  if (!g) return null;
  // stairs, lift shafts and lobbies keep clear of columns: the core walls carry the floor there
  const solid = L.corePlans?.length ? L.cores || [] : [];
  if (solid.length) g.columns = g.columns.filter((c) => !solid.some((s) => P.inShape(c, s) && P.ringDist(c, s.outer) > 0.05));
  const homes = (L.housePlan?.ok ? L.planUnits[0].rooms : L.units || []).flatMap((u) => (Array.isArray(u.shape) ? u.shape : [u.shape])).filter((h) => h && h.outer);
  const homeCount = (L.units || []).length;
  let inHomes = 0;
  for (const c of g.columns) {
    const h = homes.find((s) => P.inShape(c, s));
    if (h && P.ringDist(c, h.outer) > IN_HOME) inHomes++;
  }
  const cores = (L.stairs?.shapes?.length && !L.corePlans ? [] : (L.cores || [])).filter((c) => P.shapeArea(c) > 4);
  const offGrid = cores.filter((c) => !coreOnGrid(g, c)).length;
  return { id: x.m?.id, name: x.m?.name || 'Building', base: x.m?.base || 0, top: x.top, shapes: F, grid: g, maxSpan,
    largestSpan: Math.max(...g.spans), columnsInHomes: inHomes, homes: homeCount, cores: cores.length, coresOffGrid: offGrid };
}

// all buildings, plus transfers where a building stands on another
export function structureScreen(D, project) {
  const list = (D?.masses || []).filter((x) => x.m && x.m.use !== 'parking').map((x) => buildingGrid(x, project)).filter(Boolean);
  for (const up of list) {
    if (!(up.base > 0.5)) continue;
    const below = list.find((lo) => lo !== up && Math.abs((lo.top ?? 0) - up.base) < 0.6 && P.regionArea(P.intersect(lo.shapes, up.shapes)) > 1);
    if (!below) continue;
    const over = up.grid.columns.filter((c) => P.inRegion(c, below.shapes));
    const miss = over.filter((c) => !below.grid.columns.some((d) => Math.hypot(c[0] - d[0], c[1] - d[1]) <= LAND));
    up.transfer = { below: below.name, columns: over.length, notLanding: miss.length };
  }
  return { buildings: list, source: SPAN_SOURCE,
    method: 'Regular grid on each typical floor plate, fewest bays within the span limit. Indicative: no member sizing, loads or engineering design.' };
}
