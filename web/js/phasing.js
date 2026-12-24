/**
 * Building in phases: which building belongs to which phase, when each phase starts, and what that does to the money.
 *
 * Pure functions. `alt.phases = { list: [{ id, name, start, build }], of: { massId: phaseId }, basement: 'first' | 'share' }`
 *   start   months from buying the land to the start of construction of the phase
 *   build   months of construction
 * The money uses the same engine, prices, costs and assumptions as the Money screen; only the months move. The land is
 * paid as entered there. Prices and costs are today's: they do not rise for a later phase.
 */
import { computeRevenue, FEASIBILITY_DEFAULTS } from './feasibility.js';
import { homePremiums } from './price-premium.js';
import { buildSchedule } from './cash-schedule.js';
import { cashFlow, residualLand, irrRates, appraise } from './appraisal.js';
import { regionArea, intersect } from './poly.js';

export const MAX_PHASES = 6, MAX_START = 180, MAX_BUILD = 120;
/** Told apart by lightness as well as hue; the panel always writes the phase number too. */
export const PHASE_COLORS = ['#0f5c8c', '#e0912f', '#2f8f6b', '#8c4a86', '#c9b13a', '#6b7580'];
const whole = (v, lo, hi, def) => (v !== '' && v != null && typeof v !== 'boolean' && Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : def);
const top = (m) => (m.base || 0) + (m.floors || 0) * (m.ftf || 0);

/** The phases in use, cleaned, or null when the design is built in one go. */
export function readPhases(alt) {
  const p = alt?.phases, seen = new Set();
  if (!p || !Array.isArray(p.list)) return null;
  const list = p.list.slice(0, MAX_PHASES).filter((q) => q && typeof q.id === 'string' && !seen.has(q.id) && seen.add(q.id))
    .map((q, i) => ({ id: q.id, name: String(q.name || '').slice(0, 60), start: whole(q.start, 0, MAX_START, 0), build: whole(q.build, 1, MAX_BUILD, 24), n: i + 1, color: PHASE_COLORS[i] }));
  if (list.length < 2) return null;
  const of = {};
  for (const m of alt.masses || []) of[m.id] = seen.has(p.of?.[m.id]) && list.some((q) => q.id === p.of[m.id]) ? p.of[m.id] : list[0].id;
  return { list, of, basement: p.basement === 'share' ? 'share' : 'first' };
}

/** Buildings that touch the ground separately; what stands on a building goes with the lowest one under it. */
export function phaseGroups(masses) {
  const under = (m) => masses.find((o) => o !== m && (o.base || 0) < (m.base || 0) - 0.05 && Math.abs(top(o) - (m.base || 0)) < 1.5 && regionArea(intersect(m.shapes, o.shapes)) > 1);
  const root = (m, n = 0) => { const u = n < 20 && under(m); return u ? root(u, n + 1) : m; }, out = new Map();
  for (const m of masses) { const r = root(m); if (!out.has(r.id)) out.set(r.id, []); out.get(r.id).push(m.id); }
  return [...out.values()];
}

/** A first set of `n` phases: whole buildings, spread over the phases by floor area, a year apart. */
export function startPhases(D, { pre = 6, build = 24, n = 2, gap = 12 } = {}) {
  const groups = phaseGroups(D.masses.map((x) => x.m)), size = (ids) => ids.reduce((t, id) => t + (D.masses.find((x) => x.m.id === id)?.gfa || 0), 0);
  const count = Math.max(2, Math.min(MAX_PHASES, n)), all = groups.reduce((t, g) => t + size(g), 0), of = {}; let run = 0;
  groups.forEach((g) => { const k = Math.min(count - 1, Math.floor(((run + size(g) / 2) / (all || 1)) * count)); run += size(g); for (const id of g) of[id] = `p${k + 1}`; });
  return { list: Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: '', start: Math.min(MAX_START, pre + i * gap), build })), of, basement: 'first' };
}

/** Problems a builder would raise, as [key, values]: a tower started before what it stands on is finished to carry it, or an empty phase. */
export function phaseIssues(ph, masses) {
  const out = [], by = Object.fromEntries(ph.list.map((q) => [q.id, q]));
  for (const m of masses) for (const o of masses) {
    if (o === m || !((o.base || 0) < (m.base || 0) - 0.05 && Math.abs(top(o) - (m.base || 0)) < 1.5) || regionArea(intersect(m.shapes, o.shapes)) <= 1) continue;
    const a = by[ph.of[m.id]], b = by[ph.of[o.id]];
    if (a.start < b.start) out.push(['stands', { above: m.name || 'Building', below: o.name || 'Building' }]);
  }
  for (const q of ph.list) if (!Object.values(ph.of).includes(q.id)) out.push(['empty', { n: q.n }]);
  return out;
}

/** What each phase holds: floor area, homes, net area, and its share of income and of construction cost. */
export function phaseFigures(project, D, ph) {
  const f = D.feasibility || {}, prem = homePremiums(project, D), rent = project?.feasibility?.appraisal?.mode === 'rent';
  const rows = ph.list.map((q) => {
    const xs = D.masses.filter((x) => ph.of[x.m.id] === q.id), sum = (k) => xs.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    return { ...q, masses: xs.map((x) => x.m.id), gfa: sum('gfa'), built: sum('gia') || sum('gfa'), homes: xs.reduce((t, x) => t + (x.use === 'hotel' ? 0 : Number(x.units) || 0), 0), nia: sum('nia'), end: q.start + q.build,
      sales: xs.length ? computeRevenue(project, { ...D, masses: xs, mix: null }, { unitPremiums: prem }).revenue || 0 : 0 };
  });
  const total = (k) => rows.reduce((t, r) => t + r[k], 0), income = rent || !total('sales') ? 'nia' : 'sales', S = total(income) || 1, B = total('built') || 1;
  // the basement is one structure: built with the phase that starts first, unless it is split by floor area
  const pf = project?.feasibility || {}, rate = Number(pf.basement_cost ?? FEASIBILITY_DEFAULTS.basement_cost), elemental = /elemental cost/.test(f.costMethod || '');
  const base = !elemental && f.construction > 0 && f.basementArea > 0 ? Math.min(0.9, (f.basementArea * rate) / f.construction) : 0;
  const first = rows.filter((r) => r.masses.length).sort((a, b) => a.start - b.start)[0];
  for (const r of rows) {
    r.incomeShare = r[income] / S;
    r.costShare = ph.basement === 'share' || !base ? r.built / B : (1 - base) * (r.built / B) + (r === first ? base : 0);
  }
  return { rows, basementShare: base, basementKnown: !(elemental && f.basementArea > 0), finish: Math.max(0, ...rows.filter((r) => r.masses.length).map((r) => r.end)) };
}

/** One schedule for all phases: each phase keeps the Money screen's payment rules, moved to its own months. */
export function phasedSchedule(a, rows) {
  const used = rows.filter((r) => r.costShare > 0 || r.incomeShare > 0), move = (t, by) => t && { ...t, ...(t.start == null ? {} : { start: Math.max(0, t.start + by) }) };
  const parts = used.map((r) => {
    const by = r.start - a.pre_months, d = a.deal || {};
    const deal = { ...d, launches: d.launches?.map((l) => move(l, by)) || null, timing: Object.fromEntries(Object.entries(d.timing || {}).map(([k, t]) => [k, move(t, by)])), plan: d.plan?.map((q) => (q.when === 'month' ? { ...q, at: Math.max(0, q.at + by) } : q)) || null };
    return [r, buildSchedule({ ...a, pre_months: r.start, build_months: r.build, deal })];
  });
  const base = buildSchedule(a), n = base.land.length, line = () => new Float64Array(n), s = { last: 0, end: 0, factor: 0, booked: line(), received: line(), available: line(), build: line(), soft: line(), land: base.land, marketing: parts.some(([, q]) => q.marketing) ? line() : null };
  for (const [r, q] of parts) {
    s.last = Math.max(s.last, q.last); s.end = Math.max(s.end, q.end); s.factor += r.incomeShare * q.factor;
    for (let m = 0; m < n; m++) {
      for (const k of ['booked', 'received', 'available']) s[k][m] += r.incomeShare * q[k][m];
      s.build[m] += r.costShare * q.build[m]; s.soft[m] += r.costShare * q.soft[m];
      if (s.marketing) s.marketing[m] += r.incomeShare * q.marketing[m];
    }
  }
  for (let m = n - 1; m > s.end; m--) if (base.land[m]) { s.end = m; break; }
  return s;
}

/**
 * The design built in one go against the same design in phases, at the same land price.
 * null when the Money screen has no result yet (prices missing).
 */
export function phaseMoney(project, D, ph, r = appraise(project, D)) {
  if (r?.status !== 'ready') return null;
  const fig = phaseFigures(project, D, ph), { x, run } = r.basis, s = phasedSchedule(run, fig.rows);
  const cf = cashFlow({ ...x, land: r.landUsed }, run, s), land = residualLand(x, run, s), irr = irrRates(cf.months.map((m) => m.net))[0] ?? null;
  const one = { profit: r.profit, marginPct: r.marginPct, peak: r.peakFunding, peakMonth: r.peakMonth, irr: r.irrPct, land: r.residualLand, end: r.durationMonths, months: r.months };
  return { ...fig, one, phased: { profit: cf.profit, marginPct: (100 * cf.profit) / cf.revenue, peak: cf.peakFunding, peakMonth: cf.peakMonth, irr, land: land.land, end: cf.durationMonths, months: cf.months }, landUsed: r.landUsed, landKnown: r.landKnown, schedule: s };
}

/** 'done', 'building' or 'later' for each building in a month; every building is 'phase' when no month is chosen. */
export function stateAt(ph, month) {
  const by = Object.fromEntries(ph.list.map((q) => [q.id, q]));
  return Object.fromEntries(Object.entries(ph.of).map(([id, p]) => { const q = by[p]; return [id, { color: q.color, n: q.n, state: month == null ? 'phase' : month >= q.start + q.build ? 'done' : month >= q.start ? 'building' : 'later', part: month == null ? 1 : Math.min(1, Math.max(0, (month - q.start) / q.build)) }]; }));
}
