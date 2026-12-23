// Best-fit test for typical floor plans. For every building the same layout engine (layout.js) is run with several
// home depths; each result is measured (homes, net-to-gross efficiency, how close the unit mix is to the target,
// homes outside their size range, escape distance) and ranked. Nothing is estimated: every figure is read from the
// generated plan. The chosen depth is stored on the building as m.planFit and can be changed by the user.
import * as P from './poly.js';
import { typicalLayout, carriedCores } from './metrics.js';
import { DETAIL_DEFAULTS } from './parametric.js';
import { unitBounds } from './unit-program.js';

/** Depths tried, by use (metres from the facade to the corridor). */
export const FIT_DEPTHS = { residential: [6.5, 7.5, 8.5, 9, 9.5, 10.5, 11.5, 12.5], office: [9, 10.5, 12, 13.5, 15] };
export const FIT_KEY = { residential: 'unit_depth', office: 'office_depth' };
/** How the ranking score is built (shown to the user). */
export const FIT_WEIGHTS = { mix: 0.5, size: 0.2 };

const withPlan = (m, key, value) => ({ ...m, planFit: { ...(m.planFit || {}), [key]: value }, ...(m.details ? { details: { ...m.details, spaces: true } } : {}) });      // a plain massing stays one: the plan is measured as the design shows it

/** Measure one generated layout against the unit mix and the escape rule. */
export function measureLayout(L, mix, rules, kind) {
  const homes = L.units.length, gross = L.gross || 0;
  // efficiency here is net home area over the plan area the layout engine worked on (inside the outer wall)
  const row = { homes, eff: gross ? L.nia / gross : 0, nia: L.nia, gross, travel: L.maxTravel, travelOK: Number.isFinite(L.maxTravel) && L.maxTravel <= rules.max_travel + 1e-6,
    deadEnd: L.deadEnd ?? 0, deadEndOK: !(L.deadEnd > (rules.max_dead_end ?? 15) + 0.5), exitSep: L.exitSep || null, exitSepOK: !L.exitSep || L.exitSep.dist >= L.exitSep.need - 0.5,
    offCorridor: L.homesOffCorridor ?? 0, travelMethod: L.travelMethod || '', stairs: L.core?.stairs ?? 0, lifts: (L.core?.lifts ?? 0) + (L.core?.service ?? 0), cores: L.cores.length, depth: L.depth, mix: { ...L.mix }, mixDev: 0, outside: 0 };
  if (kind === 'residential' && homes) {
    const active = Object.entries(mix).filter(([, v]) => v.share > 0), total = active.reduce((t, [, v]) => t + v.share, 0) || 1;
    // mix deviation: half the sum of |built share − target share|, in percentage points (0 = exact, 100 = nothing in common)
    const keys = new Set([...active.map(([k]) => k), ...Object.keys(L.mix)]);
    let dev = 0;
    for (const k of keys) dev += Math.abs((100 * (L.mix[k] || 0)) / homes - (100 * (mix[k]?.share > 0 ? mix[k].share : 0)) / total);
    row.mixDev = dev / 2;
    row.outside = L.units.filter((u) => { const b = mix[u.type] && unitBounds(mix[u.type]); return !b || u.area < b.minArea - 1e-6 || u.area > b.maxArea + 1e-6; }).length;
  }
  row.works = (kind === 'residential' ? homes > 0 : L.nia > 0) && L.cores.length > 0;
  row.score = 100 * row.eff - (kind === 'residential' ? FIT_WEIGHTS.mix * row.mixDev + FIT_WEIGHTS.size * (homes ? (100 * row.outside) / homes : 0) : 0);
  return row;
}

/** Order: plans that work, meet the escape distance, have no over-long dead end and keep the stairs far enough apart first, then by score; ties go to the depth nearest the brief. */
function rank(rows, wanted) {
  return rows.map((r, i) => i).sort((a, b) => {
    const A = rows[a], B = rows[b];
    return (B.works - A.works) || (B.travelOK - A.travelOK) || (B.deadEndOK - A.deadEndOK) || (B.exitSepOK - A.exitSepOK) || (Math.abs(B.score - A.score) > 1e-6 ? B.score - A.score : Math.abs(A.value - wanted) - Math.abs(B.value - wanted));
  });
}

/**
 * Test one building. Returns null for uses with no plan to fit (retail, parking, hotel keeps its fixed room depth).
 * { id, name, use, key, current (value in use now), floor, rows: [{value, ...measures}], order: [row indexes best first], best, currentRow }
 */
export function fitBuilding(m, project, depths, masses = [m]) {
  const key = FIT_KEY[m.use];
  if (!key || !P.regionArea(m.shapes) || m.corePlan) return null;
  const floor = m.floors > 1 ? 1 : 0, U = project.units, above = carriedCores(masses, project).get(m) || null;
  const current = m.planFit?.[key] ?? U[key];
  const values = [...new Set([...(depths || FIT_DEPTHS[m.use]), current])].filter((v) => v > 0).sort((a, b) => a - b);
  const rows = values.map((value) => {
    const L = typicalLayout(withPlan(m, key, value), project, floor, above);
    return { value, ...measureLayout(L, U.mix, project.rules, m.use) };
  });
  const order = rank(rows, U[key]), at = rows.findIndex((r) => r.value === current), safe = (r) => r.works && r.travelOK && r.deadEndOK && r.exitSepOK;
  // never offer less to sell as the "best": a plan that already works and earns more stays first
  if (at >= 0 && order[0] !== at && safe(rows[at]) && rows[at].nia > rows[order[0]].nia * 1.005) { order.splice(order.indexOf(at), 1); order.unshift(at); }
  return { id: m.id, name: m.name || 'Building', use: m.use, key, floors: m.floors, current, floor, rows, order, best: order[0], currentRow: rows.findIndex((r) => r.value === current) };
}

/** Test every building of a design option. */
export function fitDesign(masses, project) {
  const buildings = masses.map((m) => fitBuilding(m, project, undefined, masses)).filter(Boolean);
  const sum = (pick) => buildings.reduce((t, b) => { const r = b.rows[pick(b)]; return { homes: t.homes + r.homes * b.floors, nia: t.nia + r.nia * b.floors, gross: t.gross + r.gross * b.floors }; }, { homes: 0, nia: 0, gross: 0 });
  const now = sum((b) => b.currentRow), best = sum((b) => b.best);
  return { buildings, now: { ...now, eff: now.gross ? now.nia / now.gross : 0 }, best: { ...best, eff: best.gross ? best.nia / best.gross : 0 },
    skipped: masses.filter((m) => !FIT_KEY[m.use] || m.corePlan).map((m) => ({ id: m.id, name: m.name || 'Building', why: m.corePlan && FIT_KEY[m.use] ? 'has a hand-drawn core plan (kept as drawn)' : `${m.use}: no home layout to fit` })) };
}

/** Store the chosen value on the building and switch its plan on. choice: {massId: value}; missing = the best. */
export function applyFit(masses, fit, choice = {}) {
  let changed = 0;
  for (const b of fit.buildings) {
    const m = masses.find((x) => x.id === b.id);
    if (!m) continue;
    const value = choice[b.id] ?? b.rows[b.best].value;
    m.planFit = { ...(m.planFit || {}), [b.key]: value };
    if (m.details) m.details = { ...m.details, spaces: true, cores: true };
    changed++;
  }
  return changed;
}
