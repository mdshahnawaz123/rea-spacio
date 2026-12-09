// Community experience figures for a design option: how much shared open space the homes get, how green the plot
// is by the Green Space Factor method, and how close play is to every building.
// The measures come from well-regarded residential communities in Europe and the US (docs/COMMUNITY_PRECEDENTS.md
// lists the sources). They are reported as figures; the targets are the user's own.
import * as P from './poly.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Green Space Factor, the method used at Bo01 in Malmö: each surface area × its factor, summed, divided by the plot
 * area. Factors from the published Malmö description: vegetation on the ground 1, open water 1, sealed surfaces 0,
 * green roofs 0.6 (0.8 in the first version). Gravel mulch and wadi beds are not in that list: null means "set your
 * own", and until then they count as 0 and are named in `missing`.
 */
export const GSF_DEFAULTS = { lawn: 1, planting: 1, water: 1, paving: 0, road: 0, play: 0, pool: 0, gravel: null, wadi: null, roof: 0.6 };
export const GSF_FIELDS = [['lawn', 'Lawn'], ['planting', 'Planting bed'], ['water', 'Water'], ['gravel', 'Gravel / desert mulch'], ['wadi', 'Wadi / bioswale'],
  ['paving', 'Paving'], ['road', 'Road'], ['play', 'Play area'], ['pool', 'Pool deck'], ['roof', 'Roof garden']];
export const GSF_PRECEDENT = 0.5; // the minimum asked of each lot at Bo01, Malmö

export function gsfSettings(saved) {
  const out = { ...GSF_DEFAULTS };
  for (const k of Object.keys(out)) if (fin(saved?.[k]) && saved[k] >= 0 && saved[k] <= 1) out[k] = saved[k];
  return out;
}

/** Open space people can use: everything landscaped on the ground except roads. */
const SHARED_KINDS = ['lawn', 'planting', 'gravel', 'wadi', 'water', 'play', 'pool', 'paving'];

/**
 * LF: landscape figures (zones with kind, level, area, region; byKind; roofSoft; plotArea). D: design (masses, units).
 */
export function communityFigures(LF, D, savedGsf) {
  const f = gsfSettings(savedGsf);
  const plotA = LF.plotArea || 0;
  // Green Space Factor
  let weighted = 0;
  const missing = [];
  for (const [k, a] of Object.entries(LF.byKind || {})) {
    if (!(a > 0)) continue;
    if (f[k] == null) { missing.push(k); continue; }
    weighted += a * f[k];
  }
  weighted += (LF.roofSoft || 0) * (f.roof ?? 0);
  const gsf = plotA ? weighted / plotA : 0;
  // shared open space
  const shared = SHARED_KINDS.reduce((t, k) => t + (LF.byKind?.[k] || 0), 0);
  const homes = D.units || 0;
  // play: area, and the distance from every building to the nearest play area
  const playZones = (LF.zones || []).filter((z) => z.kind === 'play' && z.level !== 'roof' && z.area > 0);
  const playRegion = playZones.flatMap((z) => z.region || []);
  const buildings = (D.masses || []).map((x) => {
    const shapes = x.m?.shapes || [];
    let d = null;
    if (playRegion.length && shapes.length) {
      d = Infinity;
      for (const s of shapes) for (const p of s.outer) for (const q of playRegion) d = Math.min(d, P.inShape(p, q) ? 0 : P.ringDist(p, q.outer));
      for (const q of playRegion) for (const p of q.outer) for (const s of shapes) d = Math.min(d, P.ringDist(p, s.outer));
    }
    return { id: x.m?.id, name: x.m?.name || 'Building', playDistance: d };
  });
  const worst = buildings.reduce((m, b) => (b.playDistance != null && b.playDistance > (m?.playDistance ?? -1) ? b : m), null);
  return {
    gsf, gsfMissing: missing, gsfFactors: f,
    shared, sharedPct: plotA ? (100 * shared) / plotA : 0,
    homes, sharedPerHome: homes ? shared / homes : null,
    playArea: LF.byKind?.play || 0, playPerHome: homes ? (LF.byKind?.play || 0) / homes : null,
    buildings, worstPlay: worst, hasPlay: playRegion.length > 0,
  };
}

/** Check rows against the user's own community targets. */
export function communityChecks(CF, targets) {
  const t = targets || {}, rows = [];
  const f = (v, d = 1) => (fin(v) ? v.toFixed(d) : '—');
  if (fin(t.min_gsf)) rows.push(['Green Space Factor', `≥ ${f(t.min_gsf, 2)}`, `${f(CF.gsf, 2)}${CF.gsfMissing.length ? ' (some surfaces have no factor yet)' : ''}`, CF.gsf >= t.min_gsf]);
  if (fin(t.min_shared_open_pct)) rows.push(['Shared open space', `≥ ${f(t.min_shared_open_pct, 0)}% of plot`, `${f(CF.sharedPct)}%`, CF.sharedPct >= t.min_shared_open_pct]);
  if (fin(t.min_open_per_home)) rows.push(['Open space per home', `≥ ${f(t.min_open_per_home, 0)} m²`, CF.sharedPerHome == null ? 'no homes' : `${f(CF.sharedPerHome)} m²`, CF.sharedPerHome != null && CF.sharedPerHome >= t.min_open_per_home]);
  if (fin(t.max_play_distance_m)) {
    const w = CF.worstPlay;
    rows.push(['Play area near every building', `≤ ${f(t.max_play_distance_m, 0)} m`, !CF.hasPlay ? 'no play area' : `${f(w.playDistance, 0)} m (${w.name})`, CF.hasPlay && w.playDistance <= t.max_play_distance_m]);
  }
  return rows;
}
