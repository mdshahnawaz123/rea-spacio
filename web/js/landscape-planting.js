// Planting figures for the landscape layer: species schedule, native share and concept-stage irrigation demand.
// Pure functions: the plant data (web/js/plants-uae.js) and the user's own irrigation figures come in as arguments.
// Rule: a figure is only reported when every rate it needs is known (from the sourced data or entered by the user);
// otherwise the result says which rates are missing instead of guessing.

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const WATER_ORDER = ['very_low', 'low', 'medium', 'high'];
export const DEFAULT_BED_CLASS = 'low'; // a hand-drawn planting bed with no species mix

/** The user's irrigation figures (project.landscape.water); null = use the sourced default, if there is one. */
export const emptyWater = () => ({ lawn_lpm2d: null, bed_lpm2d: { very_low: null, low: null, medium: null, high: null }, tree_lpd: { very_low: null, low: null, medium: null, high: null } });
export function waterSettings(saved) {
  const w = emptyWater(), s = saved || {};
  if (fin(s.lawn_lpm2d) && s.lawn_lpm2d >= 0) w.lawn_lpm2d = s.lawn_lpm2d;
  for (const k of WATER_ORDER) {
    if (fin(s.bed_lpm2d?.[k]) && s.bed_lpm2d[k] >= 0) w.bed_lpm2d[k] = s.bed_lpm2d[k];
    if (fin(s.tree_lpd?.[k]) && s.tree_lpd[k] >= 0) w.tree_lpd[k] = s.tree_lpd[k];
  }
  return w;
}

/** Rates in use: the user's figure where entered, else the sourced default, else null. `own` marks user figures. */
export function effectiveRates(data, saved) {
  const w = waterSettings(saved), C = data?.WATER_CLASSES || {};
  const pick = (own, def) => (fin(own) ? { value: own, own: true } : fin(def) && def > 0 ? { value: def, own: false } : { value: null, own: false });
  return {
    lawn: pick(w.lawn_lpm2d, data?.LAWN_LPM2D?.value),
    bed: Object.fromEntries(WATER_ORDER.map((k) => [k, pick(w.bed_lpm2d[k], C[k]?.lpm2d)])),
    tree: Object.fromEntries(WATER_ORDER.map((k) => [k, pick(w.tree_lpd[k], C[k]?.lpd_tree)])),
  };
}

/** Water class of a planting bed: the most common class (by share) among its mix's shrubs and ground plants. */
export function bedClass(mixId, data) {
  const mix = data?.MIXES?.[mixId];
  if (!mix) return DEFAULT_BED_CLASS;
  const byId = Object.fromEntries((data.PLANTS || []).map((p) => [p.id, p]));
  const share = {};
  for (const [id, s] of [...(mix.shrubs || []), ...(mix.ground || [])]) { const c = byId[id]?.water; if (c) share[c] = (share[c] || 0) + s; }
  const best = WATER_ORDER.filter((c) => share[c]).sort((a, b) => share[b] - share[a])[0];
  return best || DEFAULT_BED_CLASS;
}

/**
 * LF: landscape figures (zones with kind, area, mix; treeList with species). data: plants-uae exports.
 * Returns the species schedule, native share and irrigation demand.
 */
export function plantingFigures(LF, data, savedWater) {
  const byId = Object.fromEntries((data?.PLANTS || []).map((p) => [p.id, p]));
  const rates = effectiveRates(data, savedWater);
  // trees by species
  const rows = new Map();
  for (const t of LF.treeList || []) {
    const p = byId[t.species];
    const key = p ? p.id : '';
    const r = rows.get(key) || { id: key, plant: p || null, count: 0 };
    r.count++;
    rows.set(key, r);
  }
  const schedule = [...rows.values()].sort((a, b) => b.count - a.count || (a.plant?.common || 'zz').localeCompare(b.plant?.common || 'zz'));
  const total = LF.treeList?.length || 0;
  const known = schedule.filter((r) => r.plant).reduce((t, r) => t + r.count, 0);
  const native = schedule.filter((r) => r.plant?.origin === 'native').reduce((t, r) => t + r.count, 0);
  const unspecified = total - known;

  // irrigation
  const missing = new Set();
  let treeLpd = 0, lawnLpd = 0, bedLpd = 0;
  for (const r of schedule) {
    if (!r.plant) continue; // trees with no species: not counted, reported below
    const rate = rates.tree[r.plant.water];
    if (!rate || rate.value == null) missing.add(`trees, ${labelOf(data, r.plant.water)}`); else treeLpd += r.count * rate.value;
  }
  let lawnArea = 0, bedArea = 0;
  const bedAreas = {};
  for (const z of LF.zones || []) {
    if (z.kind === 'lawn') lawnArea += z.area;
    else if (z.kind === 'planting') { const c = bedClass(z.mix, data); bedAreas[c] = (bedAreas[c] || 0) + z.area; bedArea += z.area; }
  }
  if (lawnArea > 0) { if (rates.lawn.value == null) missing.add('lawn'); else lawnLpd = lawnArea * rates.lawn.value; }
  for (const [c, a] of Object.entries(bedAreas)) {
    if (rates.bed[c].value == null) missing.add(`planting beds, ${labelOf(data, c)}`); else bedLpd += a * rates.bed[c].value;
  }
  const complete = missing.size === 0 && unspecified === 0;
  const lpd = treeLpd + lawnLpd + bedLpd;
  const irrigatedArea = lawnArea + bedArea;
  return {
    schedule, trees: total, treesWithSpecies: known, unspecified,
    nativeTrees: native, nativePct: known ? (100 * native) / known : null,
    irrigation: {
      treeLpd, lawnLpd, bedLpd, lpd, m3d: lpd / 1000, complete, missing: [...missing], lawnArea, bedArea, bedAreas, irrigatedArea,
      anyDefault: [rates.lawn, ...Object.values(rates.bed), ...Object.values(rates.tree)].some((r) => r.value != null && !r.own),
    },
    rates,
  };
}
const labelOf = (data, cls) => (data?.WATER_CLASSES?.[cls]?.label || cls).toLowerCase();

/** Check rows against the user's own planting targets. */
export function plantingChecks(PF, targets) {
  const t = targets || {}, rows = [];
  const f1 = (v) => (fin(v) ? v.toFixed(1) : '—');
  if (fin(t.min_native_pct)) {
    rows.push(['Native trees', `≥ ${t.min_native_pct.toFixed(0)}% of trees with a species`, PF.nativePct == null ? 'no species chosen' : `${f1(PF.nativePct)}%`,
      PF.nativePct != null && PF.nativePct >= t.min_native_pct]);
  }
  if (fin(t.max_irrigation_m3d)) {
    const ir = PF.irrigation;
    rows.push(['Irrigation demand', `≤ ${f1(t.max_irrigation_m3d)} m³/day`, ir.complete ? `${f1(ir.m3d)} m³/day` : `${f1(ir.m3d)} m³/day so far (figures missing)`,
      ir.complete && ir.m3d <= t.max_irrigation_m3d]);
  }
  return rows;
}
