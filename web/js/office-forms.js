// Office buildings to start from on a plot: a tower round a middle core, a building with its core at the back, and a long
// building with a core at each end. Sizes run over a list of plates on the 1.5 m planning grid; each form keeps the one that
// comes nearest to the floor area allowed with a floor that works as an office. Runs in the background worker and in Node.
import * as P from './poly.js';
import { uid } from './model.js';
import { plotArea, plotRegion } from './sitecalc.js';
import { roadFrameAngle } from './plot-edit.js';
import { startOffice, ASSUMED } from './office-plan.js';

const range = (a, b, step = 3) => Array.from({ length: Math.floor((b - a) / step + 1e-6) + 1 }, (_, i) => a + i * step);
/** Plates tried (m, all on a 1.5 m grid). usual: a plate area to prefer, m². Concept assumptions. */
const FORMS = [
  { kind: 'office_tower', name: 'Office tower, middle core', core: 'central', widths: range(27, 60), depths: [27, 28.5, 30, 31.5, 33, 36], usual: 1500 },
  { kind: 'office_side', name: 'Office building, core at the back', core: 'side', widths: range(24, 54), depths: [15, 16.5, 18, 19.5, 21], usual: 800 },
  { kind: 'office_ends', name: 'Long office building, two cores', core: 'ends', widths: range(42, 72), depths: [15, 16.5, 18], usual: 1000 },
];
export function officeForms(p, B) {
  const b = p.brief, A = plotArea(p.site), target = Math.min(b.target_gfa || Infinity, b.max_far * A), cover = (b.max_coverage / 100) * A, turn = roadFrameAngle(p.site.plot, p.site.frontEdges) ?? 0, c = P.regionCentroid(plotRegion(p.site));
  const L = P.mapRegion(B, (q) => P.rot(q, c, -turn)), box = P.bbox(P.regionPts(L)), ftf = Math.max(ASSUMED.floorHeight, b.typical_ftf || 0), gap = Math.max(6, p.rules?.min_separation || 0);
  // a lobby as tall as an upper floor where the height limit leaves nothing more
  const most = Math.max(0, Math.min(b.max_floors, Math.floor(b.max_height / ftf + 1e-6))), out = [];
  if (most < 1) return out;
  for (const f of FORMS) {
    const tries = [];
    for (const w of f.widths) for (const d of f.depths) for (const [x, y] of [[w, d], [d, w]]) for (let n = 1; n <= 4; n++) {
      if (x > box.w || y > box.h || w * d * n > cover + 0.5) continue;
      const floors = Math.min(most, Math.floor(target / (w * d * n) + 1e-6)); if (floors < 1) continue;
      const got = (w * d * n * floors) / target; tries.push({ x, y, n, floors, v: 10 * Math.round(got * 50) / 50 - 0.6 * (n - 1) - 0.8 * Math.abs(w * d - f.usual) / f.usual - (x < y ? 0.3 : 0) - (floors === 1 && most > 1 ? 1 : 0) });
    }
    tries.sort((q, r) => r.v - q.v);
    for (const t of tries.slice(0, 60)) { const at = place(L, box, t, gap); if (at) { out.push({ kind: f.kind, name: f.name, masses: at.map((q, i) => startOffice({ id: uid(), name: at.length > 1 ? `Offices ${i + 1}` : 'Offices', use: 'office', floors: t.floors, ftf, base: 0, autoBase: false, shapes: P.clean(P.mapRegion(P.rect(q[0], q[1], q[0] + t.x, q[1] + t.y), (z) => P.rot(z, c, turn))) }, { maxHeight: b.max_height, options: { core: f.core } })) }); break; } }
  }
  return out;
}
/** Places for n equal rectangles, the first near the middle of the road side; null when they do not fit. */
function place(L, box, { x, y, n }, gap) {
  const at = [], step = Math.max(1.5, Math.min(6, Math.max(box.w - x, box.h - y) / 24)), ys = range(box.y0, box.y1 - y + 1e-6, step), xs = range(box.x0, box.x1 - x + 1e-6, step), mid = (box.x0 + box.x1 - x) / 2; if (n === 1) xs.unshift(mid);
  const clear = (u, v) => at.every(([a, b]) => Math.max(a - (u + x), u - (a + x), b - (v + y), v - (b + y)) >= gap - 1e-6), inside = (u, v) => P.covers(L, [[u, v], [u + x, v], [u + x, v + y], [u, v + y]], x * y - 0.1);
  if (n === 1) xs.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  for (const v of ys) for (const u of xs) { if (clear(u, v) && inside(u, v)) { at.push([u, v]); if (at.length === n) return at; } }
  return null;
}
