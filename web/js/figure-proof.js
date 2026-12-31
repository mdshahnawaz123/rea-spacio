// How the four figures of the top bar are worked out: the steps, and for each input whether somebody entered it, it is drawn, or
// the app assumed it. Only repeats what metrics.js did, from the same data; tests/figure-proof.mjs holds the two together.
// say(key, english, vars) translates; without it the text is English.
import { UNIT_TYPES, newProject } from './model.js';
import { buildingsOf, limitSource, parkingSum } from './design-facts.js';

const inEnglish = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);
const n = (v, d = 0) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d });
const n2 = (v) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let first = null;
const starting = () => (first ??= newProject());
export const FIGURES = ['gfa', 'homes', 'parking', 'far'];

/** 'assumed' when a value still equals what every new project starts with, otherwise 'set'. */
const since = (value, begin) => (value != null && begin != null && Math.abs(Number(value) - Number(begin)) < 1e-9 ? 'assumed' : 'set');
const limit = (project, field) => (limitSource(project, field) === 'assumed' ? 'assumed' : 'set');

/**
 * { key, title, value, about, steps: [{ label, note, amount, text }], sum: { label, amount, text }, inputs: [{ name, text, source, open }], problem }
 * amount is the unrounded figure of a step, so that the steps can be added up. source: 'drawn' | 'set' | 'assumed'. problem: what stops
 * the figure from being complete, or null. A design without buildings has no steps.
 */
export function explainFigure(key, project, D, say = inEnglish, { typeName = (l) => l, useName = (u) => u } = {}) {
  if (!FIGURES.includes(key)) throw new Error(`No figure is called ${key}`);
  const m2 = (v) => say('figure.m2', '{n} m²', { n: n(v) }), titles = { gfa: say('figure.gfa', 'Floor area (GFA)'), homes: say('figure.homes', 'Homes'), parking: say('figure.parking', 'Parking'), far: say('figure.far', 'FAR') };
  const out = { key, title: titles[key], value: '', about: '', steps: [], sum: null, inputs: [], problem: null };
  if (!D?.masses?.length) return { ...out, problem: say('figure.none', 'This design has no building yet, so there is nothing to work out.') };
  const plot = { name: say('figure.plot', 'Plot area'), text: m2(D.plotArea), source: 'drawn', open: 'plot' };

  if (key === 'gfa') {
    out.value = m2(D.gfa); out.about = say('figure.gfa_about', 'All floors inside their outer walls, added up. Basements and balconies are not in it.');
    const of = new Map(D.masses.map((x) => [x.m, x])), groups = buildingsOf(D.masses);
    groups.forEach((ms, i) => {
      const xs = ms.map((m) => of.get(m)).filter(Boolean);
      for (const x of xs) out.steps.push({ label: `${groups.length > 1 ? say('figure.building_n', 'Building {n}', { n: i + 1 }) : say('figure.building', 'The building')}${xs.length > 1 ? `, ${say('figure.part', 'part {n}', { n: xs.indexOf(x) + 1 })}` : ''}`,
        note: `${x.m.floors === 1 ? say('figure.floor_1', '{a} on 1 floor', { a: m2(x.area) }) : say('figure.floors', '{a} on each of {n} floors', { a: m2(x.area), n: n(x.m.floors) })}; ${[...new Set(x.floorData.map((f) => f.use))].map(useName).join(', ')}`, amount: x.gfa, text: m2(x.gfa) });
    });
    out.sum = { label: say('figure.together', 'Together'), amount: D.gfa, text: m2(D.gfa) };
    out.inputs = [{ name: say('figure.outline', 'Outline and number of floors'), text: say('figure.from_model', 'from the 3D model'), source: 'drawn', open: 'building' }];
    if (D.gfaByUse?.parking !== undefined || D.masses.some((x) => x.floorData.some((f) => f.use === 'parking'))) { const v = project.feasibility?.parking_gfa_pct ?? starting().feasibility.parking_gfa_pct; out.inputs.push({ name: say('figure.park_share', 'Parking floors above ground that count'), text: `${n(v, 1)}%`, source: since(v, starting().feasibility.parking_gfa_pct), open: 'brief' }); }
  }

  if (key === 'far') {
    out.value = n2(D.far); out.about = say('figure.far_about', 'How many times the plot area is built as floor area.');
    out.steps = [{ label: titles.gfa, note: say('figure.see_gfa', 'all floors above ground'), amount: D.gfa, text: m2(D.gfa) }, { label: say('figure.divided', 'divided by the plot area'), note: '', amount: D.plotArea, text: m2(D.plotArea) }];
    out.sum = { label: titles.far, amount: D.far, text: n2(D.far) };
    const max = Number(project.brief?.max_far); out.inputs = [plot];
    if (max > 0) out.inputs.push({ name: say('figure.far_max', 'Highest FAR allowed'), text: n(max, 2), source: limit(project, 'max_far'), open: 'plot' });
    if (max > 0 && D.far > max * 1.0001) out.problem = say('figure.far_over', 'The design is over the FAR of {n} set for this plot.', { n: n(max, 2) });
  }

  if (key === 'homes') {
    out.value = n(D.units); out.about = say('figure.homes_about', 'Homes counted on the floor plans, floor by floor.');
    const mix = project.units?.mix || {}, begin = starting().units.mix, order = Object.keys(D.mix || {}).sort((a, b) => UNIT_TYPES.findIndex((t) => t.key === a) - UNIT_TYPES.findIndex((t) => t.key === b));
    for (const k of order) if (D.mix[k]) out.steps.push({ label: typeName(UNIT_TYPES.find((t) => t.key === k)?.label || k), note: say('figure.share', '{p}% of the homes', { p: n((100 * D.mix[k]) / D.units, 0) }), amount: D.mix[k], text: n(D.mix[k]) });
    const rest = D.units - out.steps.reduce((t, s) => t + s.amount, 0); if (rest) out.steps.push({ label: say('figure.other_homes', 'Other homes'), note: '', amount: rest, text: n(rest) });
    out.sum = { label: say('figure.together', 'Together'), amount: D.units, text: n(D.units) };
    for (const t of UNIT_TYPES) { const q = mix[t.key], b = begin[t.key]; if (!q || !(q.share > 0)) continue;
      out.inputs.push({ name: say('figure.asked', 'Asked for: {type}', { type: typeName(t.label) }), text: say('figure.asked_v', '{p}% at {a}', { p: n(q.share, 1), a: m2(q.area) }), source: since(q.share, b?.share) === 'assumed' && since(q.area, b?.area) === 'assumed' ? 'assumed' : 'set', open: 'mix' }); }
    if (!D.units) out.problem = say('figure.no_homes', 'No homes are on the floor plans of this design.');
  }

  if (key === 'parking') {
    const pk = D.parking, fits = Number.isFinite(pk.basements) && Number.isFinite(pk.provided), q = parkingSum(project, D, say, typeName), begin = starting().parking, own = project.parking || {};
    out.value = fits ? say('figure.park_v', '{a} planned, {b} needed', { a: n(pk.provided), b: n(pk.required) }) : say('figure.park_no', '{b} needed, no room for them', { b: n(pk.required) });
    out.about = say('figure.park_about', 'Needed: the bays each use asks for, added up and rounded up. Planned: the bays that have a place.');
    const place = (r) => { const i = UNIT_TYPES.findIndex((t) => t.key === r.key); return i < 0 ? UNIT_TYPES.length : i; }; q.rows.sort((a, b) => place(a) - place(b));      // smallest home first, then visitors and the other uses
    out.steps = q.rows.map((r) => ({ label: r.label, note: `${r.amount}, ${r.rate}`, amount: r.bays, text: n(r.bays, 1) }));
    out.sum = { label: say('figure.needed', 'Needed, rounded up'), amount: q.sum, text: n(pk.required) };
    if (fits) {
      const base = pk.basements * (pk.perLevel || 0); out.planned = [];
      if (base) out.planned.push({ label: say('figure.basement', 'Basement'), note: pk.basements === 1 ? say('figure.level_1', '1 level with {n} bays', { n: n(pk.perLevel) }) : say('figure.levels', '{k} levels with {n} bays each', { k: n(pk.basements), n: n(pk.perLevel) }), amount: base, text: n(base) });
      if (pk.surfaceBays) out.planned.push({ label: say('figure.surface', 'At ground'), note: '', amount: pk.surfaceBays, text: n(pk.surfaceBays) });
      if (pk.aboveGround) out.planned.push({ label: say('figure.above', 'Parking floors and on house plots'), note: '', amount: pk.aboveGround, text: n(pk.aboveGround) });
      out.plannedSum = { label: say('figure.planned', 'Planned'), amount: pk.provided, text: n(pk.provided) };
    }
    const rateOf = { visitors: 'visitor_pct', office: 'office_m2_per_bay', retail: 'retail_m2_per_bay', hotel: 'hotel_keys_per_bay' };
    out.inputs = q.rows.map((r) => { const k = rateOf[r.key] || r.key; return { name: say('figure.rate', 'Bays: {what}', { what: r.label }), text: r.rate, source: own[k] == null ? 'assumed' : since(own[k], begin[k]), open: 'parking' }; });
    if (!fits) out.problem = say('figure.park_problem', 'The bays do not fit in a basement on this plot, so no number is given for the planned bays.');
    else if (pk.provided < pk.required) out.problem = say('figure.park_short', '{n} bays are missing.', { n: n(pk.required - pk.provided) });
  }
  return out;
}

/** Names of the inputs nobody has confirmed yet. */
export const assumedInputs = (e) => e.inputs.filter((i) => i.source === 'assumed').map((i) => i.name);
