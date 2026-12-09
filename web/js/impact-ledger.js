// Change Impact Ledger: "what happens if we remove two floors?"
// A change is data ({op:'floors'|'set', ...}), validated BEFORE it is applied, whether it comes from the UI or from AI.
// Every number comes from the one engine (computeDesign + feasibility + runChecks): the ledger only compares the design
// before and after the change and says, line by line, what changed and why. No new formulas, no AI, no network.
import { computeDesign, settleBases } from './metrics.js';
import { UNIT_TYPES } from './model.js';

const TOL = 0.01;
const MAX_FLOORS = 120; // the project server refuses more (server.py _validate_project_document)
const clone = (x) => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)));
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// Inputs a change may touch, with their allowed range. Anything else (site, geometry, rules) is refused.
const SETTABLE = {
  'brief.target_gfa': [0, 5e6], 'brief.max_far': [0, 100], 'brief.max_coverage': [0, 100], 'brief.max_height': [0, 1000],
  'brief.max_floors': [1, MAX_FLOORS],
  'parking.studio': [0, 10], 'parking.b1': [0, 10], 'parking.b2': [0, 10], 'parking.b3': [0, 10], 'parking.b4': [0, 10],
  'parking.visitor_pct': [0, 100], 'parking.office_m2_per_bay': [5, 1000], 'parking.retail_m2_per_bay': [5, 1000],
  'parking.hotel_keys_per_bay': [0.5, 50],
  'feasibility.build_cost': [0, 1e6], 'feasibility.basement_cost': [0, 1e6], 'feasibility.surface_parking_cost': [0, 1e6],
  'feasibility.sale_price': [0, 1e7], 'feasibility.land_cost': [0, 1e12], 'feasibility.soft_pct': [0, 100],
  'feasibility.contingency_pct': [0, 100], 'feasibility.wall_pct': [0, 30], 'feasibility.parking_gfa_pct': [0, 100],
};
for (const t of UNIT_TYPES) { SETTABLE[`units.mix.${t.key}.share`] = [0, 100]; SETTABLE[`units.mix.${t.key}.area`] = [15, 1000]; }
for (const k of ['lawn', 'planting', 'paving', 'road', 'water', 'play', 'pool', 'roof_extra']) SETTABLE[`landscape.rates.${k}`] = [0, 1e6];
SETTABLE['landscape.rates.tree'] = [0, 1e7];
SETTABLE['landscape.targets.min_green_pct'] = [0, 100]; SETTABLE['landscape.targets.min_canopy_pct'] = [0, 100];
SETTABLE['landscape.targets.bays_per_tree'] = [1, 100];
export const SETTABLE_PATHS = Object.freeze(Object.keys(SETTABLE));

const label = (m) => m?.name || 'Building';
const unitName = (k) => (UNIT_TYPES.find((t) => t.key === k) || { label: k }).label;

/** Check a change's shape against the project. Returns a list of errors (empty = acceptable shape). */
export function checkChangeShape(project, alt, change) {
  const errs = [];
  if (!change || typeof change !== 'object') return ['A change must be an object.'];
  if (change.op === 'floors') {
    const masses = alt?.masses || [];
    const targets = change.massId === 'all' ? masses : masses.filter((m) => m.id === change.massId);
    if (!targets.length) errs.push(`Unknown building '${change.massId}'.`);
    const hasDelta = change.delta !== undefined, hasValue = change.value !== undefined;
    if (hasDelta === hasValue) errs.push('Give either delta or value for a floors change.');
    const n = hasDelta ? change.delta : change.value;
    if (!Number.isInteger(n)) errs.push('Floors must be a whole number.');
    else for (const m of targets) {
      const next = hasDelta ? m.floors + n : n;
      if (next < 1 || next > MAX_FLOORS) errs.push(`${label(m)} would have ${next} storeys; allowed 1–${MAX_FLOORS}.`);
    }
  } else if (change.op === 'set') {
    const range = SETTABLE[change.path];
    if (!range) errs.push(`'${change.path}' cannot be changed here.`);
    else if (!fin(change.value) || change.value < range[0] || change.value > range[1]) errs.push(`${change.path} must be a number from ${range[0]} to ${range[1]}.`);
  } else errs.push(`Unknown change '${change?.op}'.`);
  return errs;
}

/** Apply a (shape-checked) change to COPIES of the project and alternative. The originals are never modified. */
export function applyChange(project, alt, change) {
  const p = clone(project), a = clone(alt);
  if (change.op === 'floors') {
    for (const m of a.masses) {
      if (change.massId !== 'all' && m.id !== change.massId) continue;
      m.floors = change.delta !== undefined ? m.floors + change.delta : change.value;
    }
    settleBases(a.masses); // buildings standing on a changed podium move with it
  } else {
    const keys = change.path.split('.');
    let o = p;
    for (const k of keys.slice(0, -1)) { o[k] = o[k] ?? {}; o = o[k]; }
    o[keys.at(-1)] = change.value;
  }
  return { project: p, alt: a };
}

function headline(D) {
  const f = D.feasibility || {};
  const failed = (D.checks || []).filter((c) => c.ok === false).length;
  return {
    storeys: D.storeys, height: D.height, gross: D.gross, gfa: D.gfa, gia: D.gia, nia: D.nia, efficiency: D.efficiency * 100,
    far: D.far, coverage: D.coverage, units: D.units, mix: { ...D.mix },
    parking_required: D.parking.required, parking_above: D.parking.aboveGround + (D.parking.surfaceBays || 0),
    parking_per_level: D.parking.perLevel, basements: D.parking.basements, parking_provided: D.parking.provided,
    basement_area: f.basementArea, construction: f.construction, total_cost: f.totalCost, revenue: f.revenue,
    profit: f.profit, margin: f.margin, checks_failed: failed,
    green_pct: D.landscape?.greenPct, canopy_pct: D.landscape?.canopyPct, trees: D.landscape?.trees, landscape_cost: f.landscapeCost,
  };
}

const LINES = [
  // key, label, unit, level, because
  ['storeys', 'Storeys (tallest)', '', 1, 'Tallest building, counting the buildings it stands on.'],
  ['height', 'Height', 'm', 1, 'Base + storey heights + roof of the tallest building.'],
  ['gfa', 'GFA', 'm²', 1, 'Σ floor area of every storey (parking counted at the "above-ground parking in GFA" share).'],
  ['gia', 'GIA', 'm²', 1, 'GFA less the external wall allowance (or the detailed inner outline).'],
  ['nia', 'NIA', 'm²', 1, 'Σ net area of the homes / lettable space laid out on each floor.'],
  ['efficiency', 'Efficiency (NIA / GFA)', '%', 1, 'NIA ÷ GFA: the share of floor area that is saleable or lettable.'],
  ['far', 'FAR', '', 1, 'GFA ÷ plot area (floor area ratio).'],
  ['units', 'Homes', '', 1, 'Σ homes laid out on every residential floor.'],
  ['parking_required', 'Parking required', 'bays', 2, 'ceil((Σ homes × bays per home type) × (1 + visitor %) + office, retail and hotel demand).'],
  ['parking_provided', 'Parking provided', 'bays', 2, 'Above-ground + surface + basement levels × bays per level.'],
  ['basements', 'Basement levels needed', '', 2, 'ceil(max(0, required − above-ground − surface) ÷ bays per basement level).'],
  ['basement_area', 'Basement area', 'm²', 2, 'Basement levels × basement outline area.'],
  ['green_pct', 'Green area', '%', 2, '(Lawn + planting on open ground + roof gardens) ÷ plot area.'],
  ['canopy_pct', 'Tree canopy', '%', 2, 'Area under tree crowns on open ground ÷ open ground (buildings cover the rest).'],
  ['trees', 'Trees counted', '', 2, 'Trees standing on open ground (trees under a building are not counted).'],
  ['landscape_cost', 'Landscape cost', 'AED', 2, 'Σ zone area × your rate per type + trees × your rate per tree (+ roof garden extra).'],
  ['construction', 'Construction cost', 'AED', 2, 'Gross × above-ground rate + basement area × basement rate + surface paving + landscape.'],
  ['total_cost', 'Total cost', 'AED', 2, 'Construction × (1 + soft % + contingency %) + land.'],
  ['revenue', 'Sales value', 'AED', 2, 'Saleable NIA × sale value per m² (your assumption).'],
  ['profit', 'Profit', 'AED', 2, 'Sales value − total cost.'],
  ['margin', 'Margin', '%', 2, 'Profit ÷ sales value.'],
  ['checks_failed', 'Failed checks', '', 2, 'Concept checks that fail (rules are concept assumptions to confirm).'],
];

function ledgerLines(h0, h1) {
  const out = [];
  for (const [key, lbl, unit, level, because] of LINES) {
    const b = h0[key], a = h1[key];
    if (b === a || (fin(b) && fin(a) && Math.abs(a - b) < TOL)) continue;
    out.push({ key, label: lbl, unit, level, before: b ?? null, after: a ?? null,
      delta: fin(a) && fin(b) ? a - b : null, because });
  }
  const types = new Set([...Object.keys(h0.mix), ...Object.keys(h1.mix)]);
  const order = UNIT_TYPES.map((t) => t.key);
  const mixLines = [];
  for (const k of [...types].sort((x, y) => (order.indexOf(x) + 1 || 99) - (order.indexOf(y) + 1 || 99))) {
    const b = h0.mix[k] || 0, a = h1.mix[k] || 0;
    if (a !== b) mixLines.push({ key: `mix.${k}`, label: `Homes: ${unitName(k)}`, unit: '', level: 1, before: b, after: a, delta: a - b,
      because: 'Homes of this type laid out by the floor plans (target mix and depth).' });
  }
  const at = out.findIndex((l) => l.key === 'units');
  out.splice(at >= 0 ? at + 1 : out.length, 0, ...mixLines); // home types right under the homes total
  return out;
}

function invariants(D) {
  const res = [];
  const add = (id, ok, note) => res.push({ id, ok: !!ok, note });
  const nums = [D.gross, D.gfa, D.gia, D.nia, D.units, D.parking.required];
  add('finite', nums.every(fin), 'Headline figures are finite numbers.');
  add('nia_le_gia', D.nia <= D.gia + TOL, 'NIA ≤ GIA.');
  add('gia_le_gross', D.gia <= D.gross + TOL, 'GIA ≤ gross.');
  add('units_nonnegative', D.units >= 0, 'Homes ≥ 0.');
  add('mix_sums', Object.values(D.mix).reduce((t, n) => t + n, 0) === D.units, 'The home-type counts add up to the homes.');
  return res;
}

function parkingOk(project, D) {
  const pk = D.parking, maxB = project.rules?.max_basements;
  return fin(pk.basements) && (!fin(maxB) || pk.basements <= maxB) && pk.provided >= pk.required;
}

function limitWarnings(project, h0, h1) {
  const b = project.brief || {}, w = [];
  const check = (key, lim, name, unit = '') => {
    if (!fin(lim) || !fin(h1[key])) return;
    if (h1[key] > lim + TOL && !(h0[key] > lim + TOL && h1[key] <= h0[key] + TOL))
      w.push(`${name} ${round(h1[key])}${unit} exceeds the brief limit of ${lim}${unit}.`);
  };
  check('height', b.max_height, 'Height', ' m');
  check('storeys', b.max_floors, 'Storeys', '');
  check('far', b.max_far, 'FAR', '');
  check('coverage', b.max_coverage, 'Site coverage', '%');
  return w;
}

const round = (v, d = 2) => (fin(v) ? Math.round(v * 10 ** d) / 10 ** d : v);
const nf = (v, d = 0) => (fin(v) ? Number(v).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '—');
const sign = (v, d = 0) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '±') + nf(Math.abs(v), d) : '—');

/** Plain-language summary built only from the ledger's own numbers (no AI). */
export function explain(change, alt, lines) {
  const get = (k) => lines.find((l) => l.key === k);
  const parts = [];
  if (change.op === 'floors') {
    const who = change.massId === 'all' ? 'every building' : label(alt.masses.find((m) => m.id === change.massId));
    const what = change.delta !== undefined ? `${change.delta < 0 ? 'Removing' : 'Adding'} ${Math.abs(change.delta)} floor${Math.abs(change.delta) === 1 ? '' : 's'}`
      : `Setting ${change.value} floors`;
    parts.push(`${what} on ${who}:`);
  } else parts.push(`Changing ${change.path} to ${nf(change.value, 2)}:`);
  const gfa = get('gfa'), units = get('units');
  if (gfa) parts.push(`GFA ${sign(gfa.delta)} m²`);
  if (units) {
    const mix = lines.filter((l) => l.key.startsWith('mix.')).map((l) => `${sign(l.delta)} ${l.label.replace('Homes: ', '')}`).join(', ');
    parts.push(`${sign(units.delta)} homes${mix ? ` (${mix})` : ''}`);
  }
  let text = parts.length > 1 ? `${parts[0]} ${parts.slice(1).join(', ')}.` : parts[0];
  const req = get('parking_required'), bas = get('basements');
  if (req) text += ` Parking required ${req.delta < 0 ? 'falls' : 'rises'} by ${nf(Math.abs(req.delta))} bays (${nf(req.before)} → ${nf(req.after)}).`;
  if (bas && fin(bas.delta)) text += ` That means ${nf(Math.abs(bas.delta))} basement level${Math.abs(bas.delta) === 1 ? '' : 's'} ${bas.delta < 0 ? 'fewer' : 'more'} (${nf(bas.before)} → ${nf(bas.after)}).`;
  else if (req) text += ' The number of basement levels does not change.';
  const cost = get('total_cost'), rev = get('revenue'), prof = get('profit'), mar = get('margin');
  if (cost || rev) text += ` On your rates: total cost ${cost ? sign(cost.delta) : '±0'} AED, sales value ${rev ? sign(rev.delta) : '±0'} AED`;
  if (prof) text += `, profit ${sign(prof.delta)} AED${mar ? ` (margin ${nf(mar.before, 1)}% → ${nf(mar.after, 1)}%)` : ''}`;
  if (cost || rev) text += '.';
  return text;
}

/**
 * Validate a proposed change and, if acceptable, return the changed copies with the ledger.
 * strict: any NEW planning-limit warning blocks the change (use for AI proposals).
 * Never modifies `project` or `alt`.
 */
export function validateChange(project, alt, change, { strict = false, before = null } = {}) {
  const errors = checkChangeShape(project, alt, change);
  if (errors.length) return { ok: false, errors, warnings: [] };
  const next = applyChange(project, alt, change);
  let D0, D1;
  try {
    D0 = before || computeDesign(project, alt);
    D1 = computeDesign(next.project, next.alt);
  } catch (e) {
    return { ok: false, errors: [`The design could not be calculated after this change: ${e.message}`], warnings: [] };
  }
  const inv = invariants(D1);
  for (const i of inv) if (!i.ok) errors.push(`Invariant failed: ${i.note}`);
  const h0 = headline(D0), h1 = headline(D1);
  const warnings = limitWarnings(next.project, h0, h1);
  const pk0 = parkingOk(project, D0), pk1 = parkingOk(next.project, D1);
  if (pk0 && !pk1) errors.push('Parking would no longer fit: provided bays fall below the requirement or the basement limit is exceeded.');
  else if (!pk1) warnings.push('Parking still does not fit within the basement limit (unchanged by this change).');
  if (strict && warnings.length) errors.push(...warnings.map((w) => `Strict mode: ${w}`));
  const lines = ledgerLines(h0, h1);
  return {
    ok: errors.length === 0, errors, warnings, invariants: inv,
    project: next.project, alt: next.alt, before: h0, after: h1, ledger: lines,
    explanation: explain(change, alt, lines), D: D1,
  };
}
