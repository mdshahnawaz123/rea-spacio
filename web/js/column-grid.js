// Column grids designed together with the plan (concept stage).
//
// structure.js lays an even grid over a plate and tests it: columns inside homes, cores off the grid, tower columns that
// miss the building below. An even grid knows nothing of the plan, so nearly every generated concept failed those tests.
// Here the generator does what an engineer does first: it moves the grid lines to the party walls, the corridor walls and
// the core walls, within the same span limit, and carries a tower's lines down through its podium. The lines are stored on
// the building (m.columnGrid) and tested by structure.js with the same limits as any other grid.
import * as P from './poly.js';
import { carriedCores, typicalLayout, support, settleBases } from './metrics.js';
import { floorUse } from './parametric.js';
import { buildingGrid, DEFAULT_SPAN, IN_HOME, ON_LINE } from './structure.js';

/** Closest two lines may stand unless a building above needs both (m). Concept assumption. */
const MIN_GAP = 1.2;
/** Lines closer than this are only worth it where a home would otherwise get a column in a room (m). Concept assumption. */
const CLOSE = 4.5;
const TILE = 8;                                          // side of a square of plan that homes are looked up by (m)
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Best set of lines from -half to half: cost(position, line before it) summed, no gap over `max`, `fixed` lines always kept. */
function pickLines(cands, half, max, cost, fixed) {
  const list = [...new Set([-half, half, ...fixed, ...cands].map(r3))].filter((v) => v >= -half - 1e-3 && v <= half + 1e-3).sort((a, b) => a - b);
  const keep = new Set(fixed.map(r3)), n = list.length, best = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1);
  best[0] = 0;
  for (let j = 1; j < n; j++) {
    const must = keep.has(list[j]) || j === n - 1;
    for (let i = j - 1; i >= 0; i--) {
      const gap = list[j] - list[i];
      if (gap > max + 1e-6) break;
      if (best[i] < Infinity && (gap >= MIN_GAP || (must && (i === 0 || keep.has(list[i]))))) {
        const c = best[i] + cost(list[j], list[i]) + 1 + 0.3 * (gap / max) ** 2 + (gap < CLOSE && !must ? 18 : 0);
        if (c < best[j] - 1e-9) { best[j] = c; from[j] = i; }
      }
      if (keep.has(list[i])) break;                    // a kept line is never skipped
    }
  }
  if (best[n - 1] === Infinity) return null;
  const out = [];
  for (let j = n - 1; j >= 0; j = from[j]) { out.unshift(list[j]); if (!j) break; }
  return out;
}

/** Lines fitted to one plate; `above` = grids of the buildings standing on it. Returns {w, d, area, xs, ys} or null. */
function planGrid(m, x, project, above) {
  const plain = buildingGrid(x, project), g = plain?.grid;
  if (!g) return null;
  const max = plain.maxSpan || DEFAULT_SPAN, k = g.frame, hx = k.w / 2, hy = k.d / 2, L = x.layout;
  const loc = (p) => { const q = P.rot(p, k.c, -k.angle); return [q[0] - k.c[0], q[1] - k.c[1]]; };
  const local = (R) => P.mapRegion(R, loc), plate = local(m.shapes);
  const homes = L.units.flatMap((u) => local(Array.isArray(u.shape) ? u.shape : [u.shape])).map((s) => ({ s, b: P.bbox(s.outer) }));
  const cores = (L.stairs?.shapes?.length && !L.corePlans ? [] : L.cores).filter((c) => P.shapeArea(c) > 4).map((c) => P.bbox(local([c])[0].outer));
  // lines of the building above, where the two stand parallel or square to each other
  const fx = [], fy = [];
  for (const a of above) {
    const t = ((a.frame.angle - k.angle) / (Math.PI / 2)), square = Math.abs(t - Math.round(t)) < 0.006;
    if (!square) continue;
    const at = (px, py) => loc(P.rot([a.frame.c[0] + px, a.frame.c[1] + py], a.frame.c, a.frame.angle)), swap = Math.abs(Math.round(t)) % 2 === 1;
    for (const v of a.xs) { const q = at(v, 0); (swap ? fy : fx).push(q[swap ? 1 : 0]); }
    for (const v of a.ys) { const q = at(0, v); (swap ? fx : fy).push(q[swap ? 0 : 1]); }
  }
  const snap = (list, h) => list.map((v) => (Math.abs(Math.abs(v) - h) < 0.3 ? Math.sign(v) * h : v)).filter((v) => Math.abs(v) < h - 1e-3);
  const fixX = snap(fx, hx), fixY = snap(fy, hy);
  const pts = [...homes.map((h) => h.s.outer), ...local([...L.cores, ...L.corridor]).flatMap((s) => [s.outer, ...(s.holes || [])]), ...plate.map((s) => s.outer)].flat();
  const cands = (i, h) => [...pts.map((p) => Math.round(p[i] * 20) / 20), ...Array.from({ length: Math.floor(4 * h) + 1 }, (_, n) => -h + n * 0.5)];
  const cx = [...new Set(cands(0, hx))], cy = [...new Set(cands(1, hy))], memo = new Map(), tiles = new Map(), tile = (v) => Math.floor(v / TILE);
  // the homes by the tiles they touch, in their own order, so a point is only tested against homes near it
  for (const h of homes) for (let i = tile(h.b.x0); i <= tile(h.b.x1); i++) for (let j = tile(h.b.y0); j <= tile(h.b.y1); j++) { const k = i * 1e5 + j; if (tiles.has(k)) tiles.get(k).push(h); else tiles.set(k, [h]); }
  const bad = (px, py) => {
    const key = Math.round(px * 1000) * 1e6 + Math.round(py * 1000);
    let v = memo.get(key);
    if (v === undefined) {
      const h = tiles.get(tile(px) * 1e5 + tile(py))?.find((q) => px > q.b.x0 && px < q.b.x1 && py > q.b.y0 && py < q.b.y1 && P.inShape([px, py], q.s));
      v = h && P.ringDist([px, py], h.s.outer) > IN_HOME - 0.05 ? 1 : 0; memo.set(key, v);
    }
    return v;
  };
  const near = (v, lo, hi) => Math.abs(v - lo) <= ON_LINE - 0.05 || Math.abs(v - hi) <= ON_LINE - 0.05;
  // a column in a home counts most; a line on a core wall is worth moving for, once per core
  // a core that a line from the building above already meets asks for no line of its own
  const free = { x0: cores.filter((c) => !fixX.some((v) => near(v, c.x0, c.x1))), y0: cores.filter((c) => !fixY.some((v) => near(v, c.y0, c.y1))) };
  const inHomes = (others, swap) => { const seen = new Map(); return (v) => { let n = seen.get(v); if (n === undefined) { n = 0; for (const o of others) n += swap ? bad(o, v) : bad(v, o); seen.set(v, n); } return n; }; };
  const cost = (others, lo, hi, swap, col, count = inHomes(others, swap)) => (v, prev) => col * count(v)
    - free[lo].reduce((t, c) => t + (near(v, c[lo], c[hi]) && !near(prev, c[lo], c[hi]) ? 25 : 0), 0);
  const score = (xs, ys) => 2 * xs.reduce((t, a) => t + ys.reduce((u, b) => u + bad(a, b), 0), 0)
    + 3 * cores.filter((c) => !xs.some((v) => near(v, c.x0, c.x1)) || !ys.some((v) => near(v, c.y0, c.y1))).length + 0.001 * xs.length * ys.length;
  let best = null;
  for (const col of [40, 15]) for (const start of ['y', 'x']) {
    if (best && best.s < 1) break;                     // nothing in a home and every core on a line
    const X = (ys) => pickLines(cx, hx, max, cost(ys, 'x0', 'x1', false, col), fixX), Y = (xs) => pickLines(cy, hy, max, cost(xs, 'y0', 'y1', true, col), fixY);
    let xs = start === 'y' ? cx.filter((_, i) => i % 3 === 0) : null, ys = start === 'x' ? cy.filter((_, i) => i % 3 === 0) : null;
    for (let i = 0; i < 4; i++) {
      if (start === 'y') { ys = Y(xs); if (!ys) return null; xs = X(ys); } else { xs = X(ys); if (!xs) return null; ys = Y(xs); }
      if (!xs || !ys) return null;
      const s = score(xs, ys);
      if (!best || s < best.s - 1e-9) best = { s, xs, ys }; else if (i > 1) break;
    }
  }
  if (!best || (!above.length && best.s >= score(g.xs, g.ys))) return null;
  const own = { w: r3(k.w), d: r3(k.d), area: r3(P.regionArea(m.shapes)), xs: best.xs, ys: best.ys };
  const outer = above.length === 1 ? besideTower(own, P.bbox(above[0].outline.map(loc)), max, local([...(L.entrance?.shape || []), ...(L.exits || []).flatMap((q) => q.shape)])) : null;
  return outer ? { ...own, outer } : own;
}

/** Tower lines nearer than this to the next one are not carried on outside the tower's footprint (m). Concept assumption. */
const APART = 4;
/**
 * Column lines of a floor outside the footprint `b` of the one tower on it: the same lines, but where two tower lines stand close
 * together (the walls of a corridor) the bay round them is divided evenly. Columns that would stand in a lobby or exit passage
 * move to its side. Returns { box, xs, ys, moved: [[x, y, new x, new y]] }, or null where the tower covers the floor or no lines are close.
 */
function besideTower(g, b, max, ways) {
  if (b.w * b.h > 0.85 * g.w * g.d) return null;
  const even = (list, lo, hi) => {
    const out = [...list];
    for (let i = 1; i < out.length; i++) {
      if (out[i] - out[i - 1] >= APART) continue;
      // the pair and the lines beside it, as far as lines that must stay (tower faces, outside walls)
      const stay = (v) => [out[0], out.at(-1), lo, hi].some((q) => Math.abs(q - v) < 0.05); let p = i - 1, n = i;
      if (!stay(out[p])) p--; if (!stay(out[n])) n++;
      const gap = out[n] - out[p], parts = Math.max(1, Math.ceil(gap / max - 1e-6)); if (gap / parts < APART && parts > 1) continue;
      out.splice(p + 1, n - p - 1, ...Array.from({ length: parts - 1 }, (_, q) => r3(out[p] + (gap * (q + 1)) / parts))); i = p + 1;
    }
    return out;
  };
  const xs = even(g.xs, b.x0, b.x1), ys = even(g.ys, b.y0, b.y1), moved = [], inside = (x, y) => x > b.x0 - 0.05 && x < b.x1 + 0.05 && y > b.y0 - 0.05 && y < b.y1 + 0.05;
  for (const x of xs) for (const y of ys) {
    if (inside(x, y)) continue;
    const s = ways.find((q) => P.inShape([x, y], q)); if (!s) continue;
    // sideways to the nearest free place, clear of the passage by half a column
    let best = null; const free = (v) => !ways.some((q) => P.inShape(v, q) || P.ringDist(v, q.outer) < 0.3);
    for (let d = 0.1; d <= 2.6 && !best; d += 0.1) best = [[x - d, y], [x + d, y], [x, y - d], [x, y + d]].find((v) => Math.abs(v[0]) <= g.w / 2 && Math.abs(v[1]) <= g.d / 2 && free(v) && (Math.abs(x) < g.w / 2 - 0.1 || v[0] === x) && (Math.abs(y) < g.d / 2 - 0.1 || v[1] === y)) || null;
    if (best) moved.push([x, y, r3(best[0]), r3(best[1])]);
  }
  return moved.length || xs.join() !== g.xs.join() || ys.join() !== g.ys.join() ? { box: [b.x0, b.y0, b.x1, b.y1].map(r3), xs, ys, moved } : null;
}

/** Gives every building of a generated design a column grid that follows its plan. Changes and returns `masses`. */
export function fitColumnGrids(masses, project) {
  settleBases(masses);
  const carried = carriedCores(masses, project), lines = new Map();
  for (const m of [...masses].sort((a, b) => b.base - a.base)) {
    if (m.use === 'parking' || !m.shapes?.length) continue;
    delete m.columnGrid; m.setOut = true;                 // planned by set-out.js, also after it is edited
    const use = floorUse(m, 0), layout = typicalLayout({ ...m, use }, project, 0, carried.get(m) || null), x = { m, layout, floorData: [{ use, layout }] };
    const above = masses.filter((o) => o !== m && support(o, masses) === m && lines.has(o)).map((o) => lines.get(o));
    const grid = planGrid(m, x, project, above);
    if (grid) m.columnGrid = grid;
    const set = buildingGrid(x, project).grid;
    lines.set(m, { ...set, ...(set.inner || {}), outline: P.regionPts(m.shapes) });
  }
  return masses;
}
