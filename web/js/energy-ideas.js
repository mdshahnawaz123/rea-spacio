// T-063: Monthly heat balance helper, "Try an idea" energy comparison, and comfort-by-side.
// Uses the single hourly solver in sim/energy.js — zero solver duplication, no A–G labels.
import { simulate } from './sim/energy.js';
import { hasFacadeSystem } from './facade-system.js';

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Each idea has an editable default value explicitly marked as "assumption". */
export const ENERGY_IDEAS = Object.freeze([
  { id: 'better_glass', labelKey: 'eb.idea_glass', label: 'Better glass (solar factor g)', field: 'g_value', target: 'energy', unit: '', step: 0.05, min: 0.1, max: 0.9, assumption: 0.25 },
  { id: 'more_shading', labelKey: 'eb.idea_shading', label: 'More shading (factor)', field: 'shading', target: 'energy', unit: '0–1', step: 0.05, min: 0.1, max: 1.0, assumption: 0.50 },
  { id: 'less_window', labelKey: 'eb.idea_wwr', label: 'Less window (WWR)', field: 'wwr', target: 'units', unit: '%', step: 5, min: 10, max: 90, assumption: 30 },
  { id: 'better_walls', labelKey: 'eb.idea_walls', label: 'Better walls (U-value)', field: 'u_wall', target: 'energy', unit: 'W/m²K', step: 0.05, min: 0.1, max: 2.0, assumption: 0.20 },
  { id: 'less_leakage', labelKey: 'eb.idea_ach', label: 'Less air leakage (ACH)', field: 'ach', target: 'energy', unit: '/h', step: 0.05, min: 0.1, max: 3.0, assumption: 0.35 },
  { id: 'night_vent', labelKey: 'eb.idea_night', label: 'Night ventilation (extra ACH)', field: 'night_ach', target: 'energy', unit: '/h', step: 0.5, min: 0, max: 8.0, assumption: 2.0 },
  { id: 'heavy_mass', labelKey: 'eb.idea_mass', label: 'More heavy material inside', field: 'mass_kj', target: 'energy', unit: 'kJ/m²K', step: 15, min: 50, max: 450, assumption: 260 },
]);

/**
 * The window share is a setting of the project only for buildings without a facade design. Where every building has its own
 * facade design, this idea cannot be tried here and must not be shown as "no effect".
 */
export const ideaApplies = (idea, masses) => idea.target !== 'units' || !masses?.length || masses.some((x) => !hasFacadeSystem(x.m || x));

/** Return a shallow-cloned project with one idea applied (non-destructive). */
export function applyIdeaToProject(project, idea, value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return project;
  if (idea.target === 'units') {
    return { ...project, units: { ...(project.units || {}), [idea.field]: v } };
  }
  return { ...project, energy: { ...(project.energy || {}), [idea.field]: v } };
}

/** Mutate project in-place for "Use this" (caller calls pushUndo() first). With a design, its own fabric values change, not those of the others. */
export function commitIdeaToProject(project, idea, value, alt = null) {
  const v = Number(value);
  if (!Number.isFinite(v)) return false;
  if (idea.target === 'units') {
    project.units = { ...(project.units || {}), [idea.field]: v };
  } else if (alt) {
    alt.energy = { ...(alt.energy || {}), [idea.field]: v };
  } else {
    project.energy = { ...(project.energy || {}), [idea.field]: v };
  }
  return true;
}

/** Run baseline + all 7 ideas through the single hourly solver in sim/energy.js. */
export function evaluateEnergyIdeas(masses, clim, project, lat, { overrides = {}, comfortLimitC = 28 } = {}) {
  const baseline = simulate(masses, clim, project, lat, { comfortLimitC });
  const ideas = ENERGY_IDEAS.map((idea) => {
    const applies = ideaApplies(idea, masses);
    const val = overrides[idea.id] !== undefined && Number.isFinite(Number(overrides[idea.id]))
      ? Number(overrides[idea.id])
      : idea.assumption;
    const modProj = applyIdeaToProject(project, idea, val);
    const res = simulate(masses, clim, modProj, lat, { comfortLimitC });
    const deltaKwh = res.cooling - baseline.cooling;
    const deltaPct = baseline.cooling > 1e-6 ? (100 * deltaKwh) / baseline.cooling : 0;
    const deltaPeak = res.peakCooling - baseline.peakCooling;
    return {
      ...idea,
      applies,
      partly: applies && idea.target === 'units' && masses.some((x) => hasFacadeSystem(x.m || x)),
      value: val,
      cooling: res.cooling,
      heating: res.heating,
      peakCooling: res.peakCooling,
      deltaKwh,
      deltaPct,
      deltaPeak,
    };
  });
  return { baseline, ideas };
}

/** Check monthly balance closure error (max % of monthly cooling+gains across 12 months). */
export function monthlyClosureErrorPct(monthly) {
  let maxErrPct = 0;
  for (const m of monthly || []) {
    const residual = Math.abs(m.solar + m.envelope + m.internal + m.ventilation + m.heating - m.cooling - m.storage);
    const scale = Math.max(1, Math.abs(m.solar) + Math.abs(m.internal) + Math.abs(m.envelope) + Math.abs(m.ventilation) + Math.abs(m.cooling));
    maxErrPct = Math.max(maxErrPct, (100 * residual) / scale);
  }
  return maxErrPct;
}
