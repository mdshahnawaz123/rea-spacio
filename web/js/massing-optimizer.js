// Multi-objective Pareto massing optimizer (T-051).
// Pure deterministic parametric sweep over typologies and brief targets,
// scored on real computed design KPIs (profit/surplus, open space, target GFA fit).
import { generateAll } from './generate.js';
import { computeDesign, settleBases } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { failCount } from './checks.js';

export const OPTIMIZER_DEFAULTS = {
  profitWeight: 40,
  openSpaceWeight: 30,
  gfaFitWeight: 30,
};

const EPS = 1e-6;

/**
 * True if candidate `a` Pareto-dominates `b` across profit, openSpace, and gfaFit.
 */
export function dominates(a, b) {
  const ge = (
    a.objectives.profit >= b.objectives.profit - EPS &&
    a.objectives.openSpace >= b.objectives.openSpace - EPS &&
    a.objectives.gfaFit >= b.objectives.gfaFit - EPS
  );
  const gt = (
    a.objectives.profit > b.objectives.profit + EPS ||
    a.objectives.openSpace > b.objectives.openSpace + EPS ||
    a.objectives.gfaFit > b.objectives.gfaFit + EPS
  );
  return ge && gt;
}

/**
 * Extract the non-dominated Pareto frontier from evaluated candidates.
 */
export function paretoFrontier(candidates) {
  return candidates.filter((c, i) => !candidates.some((o, j) => i !== j && dominates(o, c)));
}

function normalizeWeights(w) {
  const pw = Math.max(0, Number(w?.profitWeight ?? OPTIMIZER_DEFAULTS.profitWeight) || 0);
  const ow = Math.max(0, Number(w?.openSpaceWeight ?? OPTIMIZER_DEFAULTS.openSpaceWeight) || 0);
  const gw = Math.max(0, Number(w?.gfaFitWeight ?? OPTIMIZER_DEFAULTS.gfaFitWeight) || 0);
  const sum = pw + ow + gw;
  if (sum <= 0) return { profit: 1 / 3, openSpace: 1 / 3, gfaFit: 1 / 3 };
  return { profit: pw / sum, openSpace: ow / sum, gfaFit: gw / sum };
}

function normVal(v, min, max) {
  if (max - min <= EPS) return 1;
  return (v - min) / (max - min);
}

/**
 * Run a deterministic multi-objective sweep and return the top 3 Pareto-optimal designs.
 * @param {object} project - Full Siteform project (site, brief, rules, feasibility, etc.)
 * @param {object} ctx - { B, plotArea, brief, roadAngle }
 * @param {object} [opts] - { profitWeight, openSpaceWeight, gfaFitWeight, maxResults }
 */
export function optimizeMassing(project, ctx, opts = {}) {
  const brief = ctx.brief || project.brief;
  const maxFar = Number(brief.max_far) > 0 ? Number(brief.max_far) : 1;           // ratio
  const maxCov = Number(brief.max_coverage) > 0 ? Number(brief.max_coverage) : 50; // percent of the plot
  const farGfa = (ctx.plotArea || 1) * maxFar;
  const targetGfa = Math.max(1, Math.min(Number(brief.target_gfa) || farGfa, farGfa));
  const weights = normalizeWeights(opts);
  const maxResults = Math.max(1, Math.min(6, opts.maxResults || 3));

  const podiumSet = [...new Set([
    brief.podium_floors ?? 1,
    Math.max(0, (brief.podium_floors ?? 1) - 1),
  ])];
  // full size, a slimmer building of the same size, and two smaller ones
  const sizes = [[1.0, 1.0], [1.0, 0.82], [0.9, 1.0], [0.8, 1.0]];

  const seen = new Set();
  const evaluated = [];
  // the search compares areas, cost and limits; rooms are set out only in the designs it offers (below)
  const rough = { ...project, rules: { ...project.rules, quick_plans: true } };

  for (const pf of podiumSet) {
    for (const [fs, cs] of sizes) {
      {
        const variantBrief = {
          ...brief,
          podium_floors: pf,
          max_far: +(maxFar * fs).toFixed(3),
          target_gfa: Math.round(targetGfa * fs),
          max_coverage: +(maxCov * cs).toFixed(1),
        };
        const raw = generateAll({ ...ctx, brief: variantBrief });
        for (const opt of raw) {
          if (!opt.masses?.length) continue;
          settleBases(opt.masses); startFacades(opt.masses);
          const D = computeDesign(rough, { masses: opt.masses }, undefined, { rooms: false });
          const fails = failCount(D.checks.filter((k) => k.rule !== 'Target GFA'));  // scored as gfaFit, not a limit
          const profit = Number.isFinite(D.feasibility?.profit) ? D.feasibility.profit : 0;
          const openSpace = Math.max(0, (D.plotArea || 0) - (D.footprint || 0));     // m²
          const gfaFit = Math.max(0, 1 - Math.abs((D.gfa || 0) - targetGfa) / targetGfa);
          const sig = `${opt.kind}|${Math.round(D.gfa)}|${D.storeys}|${Math.round(openSpace)}|${Math.round(profit / 1000)}`;
          if (seen.has(sig)) continue;
          seen.add(sig);
          evaluated.push({
            ...opt,
            D,
            fails,
            objectives: { profit, openSpace, gfaFit },
            variant: { podium_floors: pf, farScale: fs, covScale: cs },
          });
        }
      }
    }
  }

  if (!evaluated.length) {
    return {
      top: [],
      paretoCount: 0,
      evaluatedCount: 0,
      compliantCount: 0,
      weights,
      allFailed: true,
    };
  }

  const compliant = evaluated.filter((c) => c.fails === 0);
  const allFailed = compliant.length === 0;
  const minFails = Math.min(...evaluated.map((c) => c.fails));
  const pool = allFailed ? evaluated.filter((c) => c.fails === minFails) : compliant;

  const front = paretoFrontier(pool);

  const profits = pool.map((c) => c.objectives.profit);
  const opens = pool.map((c) => c.objectives.openSpace);
  const fits = pool.map((c) => c.objectives.gfaFit);
  const minP = Math.min(...profits), maxP = Math.max(...profits);
  const minO = Math.min(...opens), maxO = Math.max(...opens);
  const minG = Math.min(...fits), maxG = Math.max(...fits);

  const scored = front.map((c) => {
    const np = normVal(c.objectives.profit, minP, maxP);
    const no = normVal(c.objectives.openSpace, minO, maxO);
    const ng = normVal(c.objectives.gfaFit, minG, maxG);
    const score = weights.profit * np + weights.openSpace * no + weights.gfaFit * ng;
    return { ...c, score, norm: { profit: np, openSpace: no, gfaFit: ng } };
  }).sort((a, b) => b.score - a.score || b.objectives.gfaFit - a.objectives.gfaFit);

  // Pick top distinct results, preferring distinct typologies first when available
  const top = [];
  const usedKinds = new Set();
  for (const c of scored) {
    if (top.length >= maxResults) break;
    if (!usedKinds.has(c.kind)) {
      usedKinds.add(c.kind);
      top.push(c);
    }
  }
  for (const c of scored) {
    if (top.length >= maxResults) break;
    if (!top.includes(c)) top.push(c);
  }

  for (const c of top) {
    c.D = computeDesign(project, { masses: c.masses });
    c.fails = failCount(c.D.checks.filter((k) => k.rule !== 'Target GFA'));
    c.objectives = { ...c.objectives, profit: Number.isFinite(c.D.feasibility?.profit) ? c.D.feasibility.profit : 0 };
  }
  const formatted = top.map((c, idx) => {
    const pctFit = Math.round(c.objectives.gfaFit * 100);
    const openPct = ctx.plotArea > 0 ? Math.round((c.objectives.openSpace / ctx.plotArea) * 100) : 0;
    const profitStr = c.D.feasibility?.profit != null
      ? `Surplus ${Math.round(c.D.feasibility.profit / 1e6 * 10) / 10}M`
      : 'Surplus n/a';
    const tag = idx === 0 ? 'Pareto #1 (Best weighted)' : `Pareto #${idx + 1}`;
    return {
      ...c,
      paretoRank: idx + 1,
      name: `${c.name} · ${tag}`,
      reason: `${tag} (score ${Math.round(c.score * 100)}%) — ${profitStr} · ${openPct}% open space (${Math.round(c.objectives.openSpace)} m²) · ${pctFit}% target GFA fit`,
    };
  });

  return {
    top: formatted,
    paretoCount: front.length,
    evaluatedCount: evaluated.length,
    compliantCount: compliant.length,
    weights,
    allFailed,
  };
}
