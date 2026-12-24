// Option finder: many building options for one plot, across building types, heights, depths and floor plates, measured with
// the app's own engine. No page code: runs in a background worker and in Node.
// Order of work: draw every candidate (milliseconds each), drop the ones that are the same building, rank the rest on
// quick plans, then set out the homes only of the options that are offered. Only fully set-out options carry figures.
import * as P from './poly.js';
import { uid } from './model.js';
import { buildable, plotArea, plotRegion } from './sitecalc.js';
import { roadFrameAngle } from './plot-edit.js';
import { generateAll, TYPOLOGIES, MIN_WING } from './generate.js';
import { computeDesign, settleBases, support } from './metrics.js';
import { startFacades } from './facade-marks.js';
import { fitColumnGrids } from './column-grid.js';
import { sameBuilding } from './massing-forms.js';
import { readTargets, designFigures, againstTargets } from './targets.js';

export const FIND_KINDS = TYPOLOGIES.map(([k]) => k);
export const FIND_STEP = 12, FIND_MOST = 24;
/** Smallest piece of free ground worth building on beside kept buildings (m²). Concept assumption. */
const MIN_PIECE = 200;
const tick = () => new Promise((r) => setTimeout(r, 0));

// ------------------------------------------------------------------ keeping part of a design
/** The buildings to keep, with everything they stand on and everything that stands on them. */
export function keptWithStack(masses, ids) {
  const keep = new Set(masses.filter((m) => ids.includes(m.id)));
  for (let grew = true; grew;) {
    grew = false;
    for (const m of masses) { const s = support(m, masses); if (s && keep.has(m) !== keep.has(s)) { keep.add(m); keep.add(s); grew = true; } }
  }
  return masses.filter((m) => keep.has(m));
}

/** What is left of the plot and of the limits beside the kept buildings. */
export function roomLeft(project, kept) {
  const { region } = buildable(project.site, project.brief), A = plotArea(project.site), brief = { ...project.brief };
  if (!kept.length) return { B: region, brief, plotArea: A };
  const D = computeDesign({ ...project, rules: { ...project.rules, quick_plans: true } }, { masses: structuredClone(kept) }, undefined, { rooms: false });
  const gap = Math.max(0, Number(project.rules?.min_separation) || 0) + 0.05, taken = P.offset(P.unionAll(kept.map((m) => m.shapes)), gap);
  // slivers beside the kept buildings are no place for a building
  const free = P.intersect(P.offset(P.offset(P.difference(region, taken), -MIN_WING / 2 + 0.05), MIN_WING / 2 - 0.05), P.difference(region, taken));
  brief.max_far = Math.max(0, brief.max_far - D.gfa / A);
  brief.target_gfa = Math.max(0, brief.target_gfa - D.gfa);
  brief.max_coverage = Math.max(0, brief.max_coverage - D.coverage);
  return { B: free.filter((s) => P.regionArea([s]) >= MIN_PIECE), brief, plotArea: A };
}

// ------------------------------------------------------------------ candidates
/** Changes to the brief that give a clearly different building. All stay inside the limits of the project. */
function variants(kind, brief, targets) {
  const tower = kind === 'point_tower' || kind === 'podium_towers', out = [{}], top = brief.max_floors;
  const lower = (k) => ({ max_floors: Math.max(1, Math.round(top * k)), max_height: brief.max_height * k });
  if (tower) out.push({ tower_floorplate: brief.tower_floorplate * 0.75 }, { tower_floorplate: brief.tower_floorplate * 1.3 }, lower(0.7), { gfa: 0.85 });
  else out.push({ bar_depth: Math.max(MIN_WING, brief.bar_depth - 4) }, { bar_depth: brief.bar_depth + 3 }, { cover: 0.75 }, lower(0.6), { gfa: 0.85 });
  if (kind === 'l_block') out.push({ flip: true });
  if (kind === 'slabs') out.push({ bar_spacing: brief.bar_spacing * 1.4 });
  if (brief.retail_share > 0 && brief.podium_floors > 1) out.push({ podium_floors: brief.podium_floors - 1 });
  if (targets.height && targets.height < brief.max_height) out.push({ max_height: targets.height });
  if (targets.coverage && targets.coverage < brief.max_coverage) out.push({ max_coverage: targets.coverage });
  if (targets.gfa && targets.gfa < brief.target_gfa * 0.97) out.push({ target_gfa: targets.gfa });
  out.push({ plain: true });
  return out;
}

/** The same buildings in the same places give the same text, whatever their ids. */
export const signature = (masses) => masses.map((m) => { const c = P.regionCentroid(m.shapes); return [m.use, m.floors, Math.round(m.base), Math.round(P.regionArea(m.shapes) / 5), Math.round(c[0]), Math.round(c[1])].join(':'); }).sort().join('|');

/** Every different building the generator draws for this plot: [{ kind, name, masses, notes, sig }]. */
export function candidates(project, kinds, kept) {
  const { B, brief, plotArea: A } = roomLeft(project, kept);
  if (!P.regionArea(B) || !(brief.target_gfa > 0) || !(brief.max_far > 0) || !(brief.max_coverage > 0)) return [];
  const road = roadFrameAngle(project.site.plot, project.site.frontEdges), targets = readTargets(project), out = [], seen = new Set();
  // beside kept buildings the free ground can lie in several pieces: each large one is also tried alone
  const places = B.length > 1 ? [B, ...B.map((s) => [s]).sort((a, b) => P.regionArea(b) - P.regionArea(a)).slice(0, 2)] : [B];
  for (const kind of FIND_KINDS.filter((k) => !kinds?.length || kinds.includes(k))) for (const place of places) for (const { gfa, cover, flip, plain, ...own } of variants(kind, brief, targets)) {
    const b = { ...brief, ...own };
    if (gfa) { b.max_far *= gfa; b.target_gfa = Math.min(b.target_gfa, b.max_far * A) * gfa; }
    if (cover) b.max_coverage *= cover;
    let o;
    try { [o] = generateAll({ B: place, plot: plotRegion(project.site), plotArea: A, brief: b, project, roadAngle: road == null ? undefined : road, flip, ...(plain && { design: false }) }, [kind]); } catch { continue; }
    if (!o?.masses.length || o.masses.some((m) => !(P.regionArea(m.shapes) > 4))) continue;
    settleBases(o.masses);
    const sig = signature([...kept, ...o.masses]);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ kind, name: o.name, collapsed: !!o.collapsed, masses: o.masses, notes: o.notes || [], sig });
  }
  return out;
}

// ------------------------------------------------------------------ ranking
/** Best first; an option that breaks a limit never comes before one that does not. */
export function rankOptions(a, b) {
  const x = a.figures, y = b.figures;
  if (!x.blocking !== !y.blocking) return x.blocking ? 1 : -1;
  if (x.blocking !== y.blocking) return x.blocking - y.blocking;
  return score(b) - score(a) || (y.land_value ?? 0) - (x.land_value ?? 0) || y.sellable - x.sellable;
}
const score = (o) => { const t = o.against; return t.set ? Math.round((10 * (t.met + 0.5 * t.close)) / t.set) : 0; };

/** Best first, with look-alikes of a better one at the end. */
function inTurn(list) {
  const out = [], later = [];
  for (const o of [...list].sort(rankOptions)) (out.some((q) => q.kind === o.kind && sameBuilding(q, o)) ? later : out).push(o);
  return { out, later };
}

/**
 * job: { project, kinds, keep: [kept masses], count, skip: [signatures already offered or already designs] }.
 * Calls tell({ step, ... }) as it goes: 'drawn' { of }, 'rough' { n, of, kind }, 'full' { n, of, kind }, 'option' { option }.
 * `stopped()` is asked between options. Works one building type at a time, so the first options come early: its forms are
 * ranked on quick plans and the best of them set out; places left over go to the best of what remains.
 * Returns { options, drawn, known, more } ; every option holds { kind, name, masses, D, figures, against, sig, keptIds }.
 */
export async function findOptions(job, tell = () => {}, stopped = () => false) {
  const { project, kinds, count = FIND_STEP, skip = [] } = job, rough = { ...project, rules: { ...project.rules, quick_plans: true } }, targets = readTargets(project);
  const kept = structuredClone(job.keep || []);
  const was = new Map(kept.map((m) => [m.id, m])); for (const m of kept) m.id = uid();
  for (const m of kept) if (was.has(m.homeOf)) m.homeOf = was.get(m.homeOf).id;      // upper floors stay with their house
  const keptIds = kept.map((m) => m.id), all = candidates(project, kinds, kept), list = all.filter((o) => !skip.includes(o.sig)), options = [], rest = [];
  tell({ step: 'drawn', of: all.length });
  const groups = FIND_KINDS.map((k) => list.filter((o) => o.kind === k)).filter((g) => g.length);
  let n = 0;
  const offer = async (o) => {
    tell({ step: 'full', n: options.length + 1, of: Math.min(count, list.length), kind: o.kind });
    await tick();
    const option = { ...setOut(project, o, kept, targets), keptIds };
    options.push(option);
    tell({ step: 'option', option });
  };
  for (let g = 0; g < groups.length && !stopped(); g++) {
    for (const o of groups[g]) {
      if (stopped()) break;
      tell({ step: 'rough', n: ++n, of: list.length, kind: o.kind });
      await tick();
      const D = computeDesign(rough, { masses: [...kept, ...o.masses] }, undefined, { rooms: false });
      o.figures = designFigures(project, D); o.against = againstTargets(targets, o.figures);
    }
    const homes = groups[g].filter((o) => o.figures && (o.figures.homes > 0 || !(project.brief.res_share > 0))), { out, later } = inTurn(homes);
    const share = Math.floor(count / groups.length) + (g < count % groups.length ? 1 : 0);
    rest.push(...out.slice(share), ...later);
    for (const o of out.slice(0, share)) { if (stopped()) break; await offer(o); }
  }
  const { out, later } = inTurn(rest), queue = [...out, ...later];
  while (queue.length && options.length < count && !stopped()) await offer(queue.shift());
  return { options, drawn: all.length, known: all.length - list.length, more: queue.length };
}

/** Homes, rooms, columns and checks of one option: exactly what the app works out once it is a design of the project. */
export function setOut(project, o, kept, targets = readTargets(project)) {
  const fresh = structuredClone(o.masses);
  for (const m of fresh) if (m.use === 'residential') m.soldAsDrawn = true;
  fitColumnGrids(fresh, project);
  const masses = JSON.parse(JSON.stringify([...kept, ...fresh]));       // as it is saved
  settleBases(masses); startFacades(masses.filter((m) => !kept.some((k) => k.id === m.id)));
  const D = computeDesign(project, { masses }, {}), figures = designFigures(project, D);
  return { id: uid(), kind: o.kind, name: o.name, notes: o.notes, sig: o.sig, masses, D, figures, against: againstTargets(targets, figures) };
}

/** Is a design still what was measured? Everything the areas and checks depend on; prices are worked out again at once. */
export function measuredOn(project) {
  const { site, brief, units, parking, rules, landscape, energy, feasibility: f = {} } = project;
  // left out: what is only drawn, what the app works out itself, and villa plots, which belong to the design in view
  const { context, underlay, address, origin, landmarks, imported, platformLevel, villaSubPlots, villaRoads, terrain, ...own } = site;
  return JSON.stringify([own, terrain ? [terrain.x0, terrain.y0, terrain.dx, terrain.source, terrain.fetched] : 0, brief, units, parking, rules, landscape, energy, f.wall_pct, f.parking_gfa_pct]);
}
