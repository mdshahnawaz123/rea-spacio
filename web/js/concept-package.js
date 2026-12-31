// Concept Package v0 (docs/CONCEPT_PACKAGE_V0.md §3): the chosen design option, handed to Masterplan Twin.
// One engine: the outputs are computeDesign() on the package's own inputs, so anyone with this engine can re-run the
// inputs and must get the same outputs hash (tools/verify-concept-package.mjs). Analysis results (sun, noise) are
// not part of the package: they depend on simulations the verifier does not run.
import { computeDesign } from './metrics.js';
import { ZONE_KINDS } from './landscape.js';
import { structureScreen } from './structure.js';
import { accessibleRoutes } from './accessibility.js';
import { costPlan } from './submission.js';

export const PACKAGE_SCHEMA = 'concept-package/0';
// engine 2 (2026-11-17): escape walked along the corridor, point-tower stairs set apart, and the package carries the
// escape results and the landscape performance figures. Packages made by engine 1 re-run to different outputs.
// engine 3 (2026-12-08): the package also carries the structural column-grid screen, the accessible-route screen and
// the elemental cost plan quantities (amounts, when rates are entered, go with the confidential finance block).
export const ENGINE_VERSION = 'spacio-engine/3';
const SITE_SKIP = new Set(['context', 'underlay', 'imported']); // display-only; the engine does not read them

const clone = (x) => JSON.parse(JSON.stringify(x));
const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : v === Infinity ? null : v ?? null);
const r0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const ring2 = (ring) => ring.map(([x, y]) => [r2(x), r2(y)]);
const shapes2 = (R) => (R || []).map((s) => ({ outer: ring2(s.outer), holes: (s.holes || []).map(ring2) }));

/** Canonical JSON: keys sorted at every level, no spaces. Same text in the browser and in Node. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Exactly what computeDesign needs to reproduce the design (and nothing display-only). */
export function designInputs(project, alt) {
  const site = Object.fromEntries(Object.entries(project.site || {}).filter(([k]) => !SITE_SKIP.has(k)));
  const p = { name: project.name, site, brief: project.brief, units: project.units, parking: project.parking, rules: project.rules,
    feasibility: project.feasibility, landscape: project.landscape ?? null, buildingTypes: project.buildingTypes || [] };
  const a = { id: alt.id, name: alt.name, masses: alt.masses || [], landscape: alt.landscape ?? null,
    parkingLayout: alt.parkingLayout ?? null };
  return clone({ project: p, alt: a });
}

const tagOf = (i) => `B${i + 1}`;
const unitNia = (u) => (u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : u.area);

/** Deterministic outputs (rounded: areas 0.01 m², money 1 AED) from a computed design. */
export function packageOutputs(D, inputs) {
  const buildings = D.masses.map((x, i) => ({
    id: x.m.id, tag: tagOf(i), name: x.m.name || 'Building', use: x.m.use, floors: x.m.floors, ftf: r2(x.m.ftf), base: r2(x.m.base),
    top: r2(x.top), footprint: shapes2(x.m.shapes), gfa: r2(x.gfa), gia: r2(x.gia), nia: r2(x.nia), units: x.units,
    storeys: x.floorData.map((f) => ({ index: f.k, use: f.use, base: r2(x.m.base + f.base), height: r2(f.height), gfa: r2(f.gfa), gia: r2(f.gia), nia: r2(f.nia), units: f.units })),
    unit_list: x.floorData.flatMap((f) => (f.use === 'residential' ? f.layout.units : []).map((u, j) => ({
      unit_id: `${tagOf(i)}-L${String(f.k).padStart(2, '0')}-U${String(j + 1).padStart(3, '0')}`, type: u.type, floor: f.k, nia: r2(unitNia(u)) }))),
  }));
  const LF = D.landscape;
  const pk = D.parking;
  const rules = inputs?.project?.rules || {};
  return {
    outputs: {
      totals: { gross: r2(D.gross), gia: r2(D.gia), gfa: r2(D.gfa), nia: r2(D.nia), units: D.units, mix: { ...D.mix }, storeys: D.storeys,
        height: r2(D.height), far: r2(D.far), coverage: r2(D.coverage), efficiency_pct: r2(D.efficiency * 100), plot_area: r2(D.plotArea),
        footprint: r2(D.footprint), open_space_pct: r2(D.openSpace) },
      buildings,
      parking: { required: pk.required, above_ground: pk.aboveGround, surface: pk.surfaceBays || 0, per_basement_level: pk.perLevel,
        basements: Number.isFinite(pk.basements) ? pk.basements : null, provided: pk.provided },
      landscape: LF ? {
        green_pct: r2(LF.greenPct), canopy_pct: r2(LF.canopyPct), trees: LF.trees, open_area: r2(LF.openArea), soft: r2(LF.groundSoft),
        hard: r2(LF.hard), water: r2(LF.water), roof: r2(LF.roofSoft), unassigned: r2(LF.unassigned),
        zones: LF.zones.map((z) => ({ id: z.id, kind: z.kind, label: ZONE_KINDS[z.kind]?.label || z.kind, level: z.level, area: r2(z.area),
          top: z.level === 'roof' ? r2(z.top) : 0, region: shapes2(z.region) })),
        tree_list: LF.treeList.map((t) => ({ x: r2(t.x), y: r2(t.y), canopy: r2(t.canopy || 6) })),
        performance: landscapePerformance(LF),
      } : null,
      escape: escapeOutputs(D, rules),
      structure: structureOutputs(D, inputs?.project || {}),
      accessibility: accessibilityOutputs(D, inputs?.project || {}),
      cost_plan: costPlanQuantities(D, inputs?.project || {}),
      plot: shapes2(D.plot),
    },
    finance: { confidential: true, construction: r0(D.feasibility.construction), total_cost: r0(D.feasibility.totalCost),
      revenue: r0(D.feasibility.revenue), profit: r0(D.feasibility.profit), margin_pct: r2(D.feasibility.margin),
      landscape_cost: r0(D.feasibility.landscapeCost), basement_area: r2(D.feasibility.basementArea),
      cost_plan: costPlanAmounts(D, inputs?.project || {}) },
    validation: validationOf(D, inputs),
  };
}

/**
 * Landscape performance as REA Spacio measured it, each figure with its method. A figure that could not be worked out
 * (no species chosen, an irrigation rate missing, no pedestrian design) is null with the reason, never a default.
 */
function landscapePerformance(LF) {
  const C = LF.community || {}, PF = LF.planting || {}, ir = PF.irrigation || {}, PD = LF.pedestrian;
  return {
    green_space_factor: { value: r2(C.gsf), method: 'Green Space Factor (Bo01, Malmö): surface area × factor, summed, ÷ plot area',
      factors: C.gsfFactors || null, not_counted: C.gsfMissing || [], precedent: 0.5, precedent_note: 'minimum asked of each lot at Bo01, Malmö; a reference, not a UAE rule' },
    native_trees: { pct: PF.nativePct == null ? null : r2(PF.nativePct), native: PF.nativeTrees ?? 0, with_species: PF.treesWithSpecies ?? 0, trees: PF.trees ?? 0,
      reason: PF.nativePct == null ? 'no tree has a species chosen' : null, method: 'share of trees with a chosen species that are native to the UAE (plant data in REA Spacio)' },
    irrigation: { m3_per_day: ir.complete ? r2(ir.m3d) : null, partial_m3_per_day: ir.complete ? null : r2(ir.m3d), complete: !!ir.complete, missing: ir.missing || [],
      unspecified_trees: PF.unspecified ?? 0, uses_default_rates: !!ir.anyDefault, method: 'concept-stage demand: lawn and beds by area × rate, trees by count × rate' },
    pedestrian: PD ? { shaded_pct: r2(PD.shadedPct), length_m: r2(PD.length), worst_walk_to_street_m: r2(PD.worstWalk), stale: !!PD.stale,
      method: 'share of the pavement length under tree canopy (sampled along the routes)' } : null,
    shared_open_space: { area: r2(C.shared), per_home: r2(C.sharedPerHome), play_area: r2(C.playArea) },
  };
}

/** Escape results of every occupied building (worst floor), measured by the layout engine, with the project's limits. */
function structureOutputs(D, project) {
  const S = structureScreen(D, project);
  return { source: S.source, method: S.method, buildings: S.buildings.map((b) => ({
    name: b.name, span_limit_m: r2(b.maxSpan), bays: [b.grid.nx, b.grid.ny], spans_m: b.grid.spans.map(r2), largest_span_m: r2(b.largestSpan),
    columns: b.grid.columns.length, irregular_plate: !!b.grid.irregular, columns_in_homes: b.columnsInHomes,
    cores: b.cores, cores_off_grid: b.coresOffGrid,
    transfer: b.transfer ? { below: b.transfer.below, columns_over: b.transfer.columns, not_landing: b.transfer.notLanding } : null })) };
}

function accessibilityOutputs(D, project) {
  const A = accessibleRoutes(project, D);
  return { method: A.method, route_width_m: r2(A.width),
    routes: A.routes.map((x) => ({ lot: x.lot, building: x.building || null, entrance: x.entrance || null, length_m: r2(x.length), passed: x.passed, issues: x.issues })),
    lifts: A.lifts.map((x) => ({ building: x.name, lifts: x.lifts, ok: x.ok })) };
}

function costPlanQuantities(D, project) {
  const cp = costPlan(project, D);
  return { method: cp.method, facade_area_m2: cp.facadeArea, wwr_pct: cp.wwr,
    elements: cp.rows.filter((r) => r.key !== 'external_works').map((r) => ({ key: r.key, element: r.label, quantity: r.quantity, unit: r.unit, mt_boq_sections: r.mt })) };
}

function costPlanAmounts(D, project) {
  const cp = costPlan(project, D);
  return { priced: cp.priced, of: cp.of, elemental_total: r0(cp.elementalTotal), single_rate_total: r0(cp.singleRateTotal),
    elements: cp.rows.map((r) => ({ key: r.key, rate: r.rate, amount: r0(r.amount) })) };
}

function escapeOutputs(D, rules) {
  const occ = ['residential', 'office', 'hotel'];
  const buildings = D.masses.map((x, i) => {
    const floors = (x.floorData || [{ use: x.m.use, layout: x.layout }]).filter((f) => occ.includes(f.use) && f.layout);
    if (!floors.length) return null;
    const worst = (get) => floors.reduce((m, f) => { const v = get(f.layout); return Number.isFinite(v) && v > m ? v : m; }, 0);
    const L = floors.reduce((m, f) => ((f.layout.maxTravel || 0) > (m.maxTravel || 0) ? f.layout : m), floors[0].layout);
    const sep = floors.map((f) => f.layout.exitSep).filter(Boolean).reduce((m, e) => (!m || e.dist / e.need < m.dist / m.need ? e : m), null);
    const travel = worst((l) => l.maxTravel), dead = worst((l) => l.deadEnd), off = worst((l) => l.homesOffCorridor);
    return {
      tag: tagOf(i), name: x.m.name || 'Building', stairs: L.core?.stairs ?? 0, cores: L.cores.length, stairs_split: !!L.stairs?.split,
      stairs_position: L.stairs?.split ? 'opposite corners of the core zone' : L.stairs?.assumed ? 'two ends of the central core (assumed)' : 'in the cores',
      travel_m: r2(travel), travel_method: L.travelMethod || 'straight line', travel_ok: Number.isFinite(rules.max_travel) ? travel <= rules.max_travel + 1e-6 : null,
      dead_end_m: r2(dead), dead_end_ok: dead <= (rules.max_dead_end ?? 15) + 0.5,
      stairs_apart_m: sep ? r2(sep.dist) : null, stairs_apart_needed_m: sep ? r2(sep.need) : null, stairs_apart_ok: sep ? sep.dist >= sep.need - 0.5 : null,
      homes_off_corridor: off,
    };
  }).filter(Boolean);
  return {
    limits: { max_travel_m: rules.max_travel ?? null, max_dead_end_m: rules.max_dead_end ?? 15, stairs_apart: 'one third of the floor diagonal (sprinklered)' },
    method: 'Concept screening on the typical floor plans drawn by the layout engine. Travel is walked along the corridor from each home door to the nearest stair; homes with no corridor beside them are measured in a straight line. Not a fire-engineering assessment.',
    buildings,
  };
}

function validationOf(D, inputs) {
  const inv = [];
  const add = (id, ok, note) => inv.push({ id, ok: !!ok, note });
  add('nia_le_gia', D.nia <= D.gia + 0.01, 'NIA ≤ GIA');
  add('gia_le_gross', D.gia <= D.gross + 0.01, 'GIA ≤ gross');
  add('mix_sums', Object.values(D.mix).reduce((t, n) => t + n, 0) === D.units, 'home types add up to the homes');
  let unitsOk = true;
  for (const x of D.masses) for (const f of x.floorData) {
    if (f.use !== 'residential') continue;
    const s = f.layout.units.reduce((t, u) => t + unitNia(u), 0);
    if (Math.abs(s - f.nia) > 0.05) unitsOk = false;
  }
  add('unit_nia_sums', unitsOk, 'each floor: Σ home NIA = floor NIA');
  const pk = D.parking, maxB = inputs.project.rules?.max_basements;
  add('parking_fits', Number.isFinite(pk.basements) && (!Number.isFinite(maxB) || pk.basements <= maxB) && pk.provided >= pk.required, 'parking provided ≥ required within the basement limit');
  return { invariants: inv, warnings: [...(D.landscape?.issues || [])], rules_note: 'Rules and rates are project assumptions, not authority approvals.' };
}

/** Build the package for one design option. Async because of SHA-256. */
export async function buildConceptPackage(project, alt, { createdBy = '', parentPackageId = null, appVersion = '' } = {}) {
  if (!alt || !(alt.masses || []).length) throw new Error('The design has no buildings.');
  const inputs = designInputs(project, alt);
  const D = computeDesign(inputs.project, inputs.alt);
  const out = packageOutputs(D, inputs);
  const hashOutputs = { outputs: out.outputs, finance: out.finance };
  return {
    schema: PACKAGE_SCHEMA,
    package_id: globalThis.crypto.randomUUID(),
    parent_package_id: parentPackageId,
    created_at: new Date().toISOString(),
    created_by: createdBy,
    source: { app: 'REA Spacio', app_version: appVersion, engine: 'metrics.js computeDesign', engine_version: ENGINE_VERSION },
    project: { name: project.name, alternative_id: alt.id, alternative_name: alt.name, ...(project.confidential === true ? { confidential: true } : {}) },      // the Hub takes a confidential design only into a confidential project
    inputs,
    outputs: out.outputs,
    finance: out.finance,
    validation: out.validation,
    decisions: (alt.decisions || []).slice(-50),
    hashes: { inputs: await sha256(canonical(inputs)), outputs: await sha256(canonical(hashOutputs)) },
  };
}

/**
 * Re-run an existing package's inputs with THIS engine (for packages made by an older engine). The package keeps its
 * identity (id, parent, dates, author, project, decisions); outputs, finance, validation, engine version and both hashes
 * are produced again. The inputs are not changed, so the inputs hash stays the same. Refuses a package whose inputs
 * were altered after export.
 */
export async function rerunConceptPackage(pkg) {
  if (!pkg || pkg.schema !== PACKAGE_SCHEMA || !pkg.inputs || !pkg.hashes) throw new Error('not a concept-package/0 file');
  if ((await sha256(canonical(pkg.inputs))) !== pkg.hashes.inputs) throw new Error('the inputs were changed after export; not re-run');
  const D = computeDesign(clone(pkg.inputs.project), clone(pkg.inputs.alt));
  const out = packageOutputs(D, pkg.inputs);
  return {
    ...pkg,
    source: { ...(pkg.source || {}), engine: 'metrics.js computeDesign', engine_version: ENGINE_VERSION, rerun_from: pkg.source?.engine_version || null },
    outputs: out.outputs, finance: out.finance, validation: out.validation,
    hashes: { inputs: pkg.hashes.inputs, outputs: await sha256(canonical({ outputs: out.outputs, finance: out.finance })) },
  };
}

/** Verify a package with THIS engine: inputs hash, then re-run the inputs and compare the outputs hash. */
export async function verifyConceptPackage(pkg) {
  const res = { ok: false, schema_ok: false, inputs_hash_ok: false, outputs_match: false, engine_version: ENGINE_VERSION, differences: [] };
  if (!pkg || pkg.schema !== PACKAGE_SCHEMA || !pkg.inputs || !pkg.hashes) { res.differences.push('not a concept-package/0 file'); return res; }
  res.schema_ok = true;
  res.inputs_hash_ok = (await sha256(canonical(pkg.inputs))) === pkg.hashes.inputs;
  if (!res.inputs_hash_ok) res.differences.push('inputs were changed after export');
  const D = computeDesign(clone(pkg.inputs.project), clone(pkg.inputs.alt));
  const out = packageOutputs(D, pkg.inputs);
  const again = await sha256(canonical({ outputs: out.outputs, finance: out.finance }));
  res.outputs_match = again === pkg.hashes.outputs && (await sha256(canonical({ outputs: pkg.outputs, finance: pkg.finance }))) === pkg.hashes.outputs;
  if (!res.outputs_match) {
    for (const k of ['gfa', 'gia', 'nia', 'units', 'storeys', 'height']) if (out.outputs.totals[k] !== pkg.outputs?.totals?.[k]) res.differences.push(`${k}: package ${pkg.outputs?.totals?.[k]} vs engine ${out.outputs.totals[k]}`);
    if (out.outputs.parking.required !== pkg.outputs?.parking?.required) res.differences.push(`parking required: package ${pkg.outputs?.parking?.required} vs engine ${out.outputs.parking.required}`);
    if (!res.differences.length) res.differences.push('outputs differ from what the engine produces for these inputs');
  }
  res.ok = res.schema_ok && res.inputs_hash_ok && res.outputs_match;
  return res;
}
