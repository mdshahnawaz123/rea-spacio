// The buildings offered by Quick start, and which limit stops them. No page code: runs in the background worker and in Node.
import { buildable, plotArea, plotRegion } from './sitecalc.js';
import { roadFrameAngle } from './plot-edit.js';
import { generateAll, selectThreeConcepts } from './generate.js';
import { computeDesign, settleBases } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { planningFails } from './appraisal.js';
import { VILLA_MODES, subdivideVillaMasterplan, generateVillasAlongPath } from './villa-planner.js';
import { regionArea } from './poly.js';
import { HOUSE_SIZES } from './villa-plan.js';
import { officeForms } from './office-forms.js';

const VILLA_KINDS = ['detached', 'twin', 'townhouse'];
/** Room for a car in front of a villa (m). Concept assumption. */
export const VILLA_FRONT = 5;

/** The figures of a finished option that are shown while the others are still worked out. */
export const readyFigures = (o) => ({ units: o.D.units, gfa: o.D.gfa });

export const tick = () => new Promise((r) => setTimeout(r, 0));

/** Up to three options for the project, measured with the app's own checks. `step(done, of, name)` is told of progress,
 *  and `step(n, of, name, { units, gfa })` of every option whose figures are final. */
export async function makeOptions(p, build, step = null) {
  const { region: B } = buildable(p.site, p.brief);
  if (!regionArea(B)) return [];
  const brief = p.brief, road = roadFrameAngle(p.site.plot, p.site.frontEdges), villas = build === 'villas', offices = build === 'offices';
  const ctx = { B, plotArea: plotArea(p.site), brief, roadAngle: road == null ? undefined : road };
  let options = villas ? villaOptions(p, B) : offices ? officeForms(p, B) : generateAll({ ...ctx, plot: plotRegion(p.site) }).filter((o) => o.masses.length);
  if (!villas && !offices) {
    // the choice measures each form itself, after setting its column lines out on the plan
    options = selectThreeConcepts(options, { ...ctx, plot: plotRegion(p.site), project: p }, step, step && ((n, of, o) => o.D.units > 0 && step(n, of, o.name, readyFigures(o)))).filter((o) => o.D.units > 0);
  } else {
    for (let i = 0; i < options.length; i++) {
      const o = options[i];
      if (step) { step(i, options.length, o.name); await tick(); }
      settleBases(o.masses); startFacades(o.masses);
      o.D = computeDesign(p, { masses: o.masses });
    }
    options = options.filter((o) => o.D.units > 0 || (offices && o.D.nia > 0));
    options.sort((a, b) => planningFails(a.D).length - planningFails(b.D).length || b.D.units - a.D.units || (offices ? b.D.nia - a.D.nia : 0));
  }
  return options.map((o) => ({ ...o, fails: planningFails(o.D) }));
}

/** Villa layouts by the villa planner: rows with an inner road, or one row on the road edge when that holds more homes. */
export function villaOptions(p, B, { modes = VILLA_KINDS, ...wish } = {}) {
  const plotR = plotRegion(p.site), i = p.site.frontEdges?.[0] || 0, n = p.site.plot.length, out = [];
  for (const mode of modes) {
    const beds = Number(p.units.villa_beds) || 4, [unitWidth, unitDepth] = HOUSE_SIZES[mode][beds] || HOUSE_SIZES[mode][4];      // a house size that holds the bedrooms asked for
    const opts = { mode, beds, maid: true, pool: true, ...wish, unitWidth, unitDepth, floors: Math.min(4, p.brief.max_floors), sideGap: p.rules.min_separation, frontOffset: Math.max(VILLA_FRONT, VILLA_MODES[mode].frontOffset) };
    const rows = subdivideVillaMasterplan(p.site, p.brief, opts);
    const edge = generateVillasAlongPath([p.site.plot[i], p.site.plot[(i + 1) % n]], { ...opts, sideGap: Math.max(opts.sideGap, 2 * p.brief.setback_side), frontOffset: Math.max(opts.frontOffset, p.brief.setback_front), clipToBuildable: true, buildableRegion: B, plotRegion: plotR });
    const best = edge.masses.length > rows.masses.length ? { ...edge, roads: [] } : rows;
    // half a twin villa or a lone townhouse is not an option
    if (best.masses.length >= (mode === 'detached' ? 1 : 2)) out.push({ kind: mode, name: VILLA_MODES[mode].label, masses: best.masses, villaSite: { villaSubPlots: best.subPlots, villaRoads: best.roads } });
  }
  return out;
}

/**
 * Which one limit stops everything: each is eased alone, in steps, until something fits. `options` are the ones that break
 * a limit; then only the limits that matter for what the closest one breaks are tried. Stops after `ms`, with what it has.
 */
export async function whatStops(p, build, options = [], ms = 15000) {
  const b = p.brief, until = Date.now() + ms, broken = closest(options)?.fails.map((c) => c.rule) || [];
  const brief = (x) => ({ brief: { ...b, ...x } }), cut = (k) => brief({ setback_front: b.setback_front * k, setback_side: b.setback_side * k, setback_rear: b.setback_rear * k });
  const far = (k) => brief({ max_far: b.max_far * k, target_gfa: b.target_gfa * k }), any = !broken.length, hit = (...r) => any || r.some((x) => broken.includes(x));
  const tries = [
    ['setbacks', any && b.setback_front + b.setback_side + b.setback_rear > 0 ? [0.75, 0.5, 0.25, 0].map(cut) : []],
    ['coverage', hit('Site coverage') && b.max_coverage < 100 ? [1.5, 2, 3, 5].map((k) => brief({ max_coverage: Math.min(100, b.max_coverage * k) })) : []],
    ['floors', hit('Building height', 'Storeys') ? [2, 4, 8].map((n) => brief({ max_floors: b.max_floors + n, max_height: b.max_height + n * b.typical_ftf + 1.5 })) : []],
    ['far', any ? [1.5, 2, 3, 5].map(far) : [0.85, 0.7, 0.5, 0.35].map(far)],
    ['basements', !any && hit('Parking provided') ? [1, 2, 3, 4].map((n) => ({ rules: { ...p.rules, max_basements: p.rules.max_basements + n } })) : []],
  ];
  const found = [];
  for (const [limit, steps] of tries) for (const change of steps) {
    if (Date.now() > until) return found;
    await tick();
    const q = { ...p, ...change };
    if ((await makeOptions(q, build)).some((o) => !o.fails.length)) { found.push({ limit, brief: q.brief, rules: q.rules }); break; }
  }
  return found;
}
export const closest = (options) => [...options].sort((x, y) => x.fails.length - y.fails.length)[0] || null;

