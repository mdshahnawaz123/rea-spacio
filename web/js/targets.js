// Targets a user sets for a project, and how one design measures up against them. No page code: runs in the background
// worker and in Node. Nothing is set until the user types it, and a target never changes a figure or a check.
import { appraise } from './appraisal.js';
import { blockingFails } from './check-words.js';
import { failCount } from './checks.js';

const MIX = ['studio', 'b1', 'b2', 'b3', 'b4'];
/**
 * key -> [direction, how far off still counts as close, is that a share of the target (else in the target's own unit), lowest, highest].
 * 'least': at least; 'most': at most; 'about': close to. How far off counts as close is a concept assumption, stated on the panel.
 */
export const TARGETS = {
  homes: ['least', 0.05, true, 1, 100000], avg_home: ['about', 0.08, true, 10, 5000], gfa: ['least', 0.05, true, 1, 1e8], sellable: ['least', 0.05, true, 1, 1e8],
  parking_spare: ['least', 5, false, -10000, 100000], profit_pct: ['least', 2, false, -100, 100], land_value: ['least', 0.05, true, 0, 1e13], irr: ['least', 2, false, -50, 1000],
  height: ['most', 0.05, true, 1, 1000], coverage: ['most', 2, false, 1, 100],
  ...Object.fromEntries(MIX.map((k) => [`mix_${k}`, ['about', 8, false, 0, 100]])),
};
/** An 'about' target counts as met inside this much of what still counts as close. */
const ABOUT_MET = 0.375;       // 3 points of 8 for the mix, 3% of 8% for the size
export const TARGET_KEYS = Object.keys(TARGETS);

/** The targets in use: { key: number }. Anything that is not a number inside its range counts as not set. */
export function readTargets(project) {
  const own = project?.targets, out = {};
  if (!own || typeof own !== 'object' || Array.isArray(own)) return out;
  for (const k of TARGET_KEYS) { const v = own[k]; if (typeof v === 'number' && Number.isFinite(v) && v >= TARGETS[k][3] && v <= TARGETS[k][4]) out[k] = v; }
  return out;
}

const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The figures of one design that targets, the option finder and its table use. All come from computeDesign() and
 * appraise(), so they are the ones Money, Compare and the checks show. Money figures are null while prices are missing.
 */
export function designFigures(project, D) {
  const empty = !D?.masses?.length, r = empty ? { status: 'needs_rates' } : appraise(project, D), ready = r.status === 'ready', pk = D.parking || {};
  const out = {
    homes: D.units, avg_home: D.units ? fin(D.avgUnit) : null, gfa: D.gfa, sellable: fin(D.areas?.sellable), parking_spare: fin(pk.provided) === null ? null : pk.provided - pk.required,
    // without a land price the app buys the land at what the target profit leaves for it, so the profit share would only repeat that target
    profit_pct: ready && r.landKnown ? fin(r.marginPct) : null, profit: ready ? fin(r.profit) : null,
    land_value: ready ? (r.reachable ? r.residualLand : 0) : null, irr: ready ? fin(r.irrPct) : null, land_known: ready && r.landKnown, priced: ready,
    height: D.height, coverage: D.coverage, storeys: D.storeys, efficiency: 100 * D.efficiency, far: D.far,
    parking_provided: fin(pk.provided), parking_required: pk.required, basements: fin(pk.basements),
    failed: failCount(D.checks || []), blocking: blockingFails(D).length,
  };
  for (const k of MIX) out[`mix_${k}`] = D.units ? (100 * (D.mix?.[k] || 0)) / D.units : null;
  return out;
}

/** 'met' | 'close' | 'missed' | 'unknown' (the figure cannot be worked out yet). */
export function judge(key, value, target) {
  if (fin(value) === null || fin(target) === null) return 'unknown';
  const [way, slack, share] = TARGETS[key], near = share ? Math.abs(target) * slack : slack, eps = 1e-6 * Math.max(1, Math.abs(target));
  const off = way === 'least' ? target - value : way === 'most' ? value - target : Math.abs(value - target);
  if (off <= (way === 'about' ? near * ABOUT_MET : 0) + eps) return 'met';
  return off <= near + eps ? 'close' : 'missed';
}

/** Every target that is set, against the figures: { rows: [{ key, target, value, state }], met, set }. */
export function againstTargets(targets, figures) {
  const rows = Object.entries(targets).map(([key, target]) => ({ key, target, value: figures[key] ?? null, state: judge(key, figures[key], target) }));
  return { rows, met: rows.filter((r) => r.state === 'met').length, close: rows.filter((r) => r.state === 'close').length, set: rows.length };
}
