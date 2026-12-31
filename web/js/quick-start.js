// "Quick start": one short form from an empty plot to the Money screen. The first half has no page code (tested in Node);
// it only turns what the person typed into project settings and runs the app's own generators, checks and measures.
import { H, N, $, $$, toast } from './util.js';
import { newProject, HOME_BAYS } from './model.js';
import { buildable, plotArea } from './sitecalc.js';
import { plotFromDimensions } from './plot-edit.js';
import { extractPdfPlainText, parseAffectionPlanText } from './affection-plan.js';
import { readPdfText } from './pdf-text.js';
import { regionArea } from './poly.js';
import { runJob, cancelled } from './design-jobs.js';
import { closest, tick } from './quick-options.js';
import { gfaShareOfBuiltUp, BUA_ASSUMED } from './area-ledger.js';
import { blockingFails } from './check-words.js';
import { elementRates } from './feasibility.js';
export { makeOptions, whatStops } from './quick-options.js';
import { tr, tx, ltr, onLocaleChange, designName } from './i18n.js';

export const SQFT = 0.09290304, FOOT = 0.3048;
export const HOME_TYPES = ['studio', 'b1', 'b2', 'b3', 'b4'];
/** Shares in %. Starting points to change, not advice on what sells. */
export const MIXES = {
  small: { studio: 35, b1: 45, b2: 20, b3: 0, b4: 0 },
  balanced: { studio: 15, b1: 40, b2: 35, b3: 10, b4: 0 },
  family: { studio: 0, b1: 20, b2: 45, b3: 30, b4: 5 },
};
/** Concept assumptions for villas: ground + one floor, 4 m between houses, room for a car in front. */
const VILLA_FLOORS = 2, VILLA_GAP = 4, VILLA_FAR = 1;         // starting values for villas: concept assumptions
import { setVisitors } from './visitor-parking.js';
/** % of the floor area that is shops when they are asked for. Concept assumption. */
const SHOP_SHARE = 15;
/** form field -> [brief field, lowest, highest, whole number] ; metres except coverage, far and floors */
const LIMITS = {
  far: ['max_far', 0.05, 40], gfa: ['target_gfa', 20, 5e6], floors: ['max_floors', 1, 250, true], height: ['max_height', 3, 1000], coverage: ['max_coverage', 1, 100],
  front: ['setback_front', 0, 200], side: ['setback_side', 0, 200], rear: ['setback_rear', 0, 200],
};
const MONEY = { sale: 'sale_price', cost: 'build_cost', land: 'land_cost' };
const blank = () => ({
  v: 1, area_unit: 'm2', len_unit: 'm', plot_mode: 'size', width: '', depth: '', area: '',
  far: '', gfa: '', floors: '', height: '', coverage: '', front: '', side: '', rear: '', gap: '',
  area_kind: 'gfa', bua_share: '', build: 'homes', visitors: '', beds: '4', mix: 'balanced', own: {}, sale: '', cost: '', land: '', papers: null,
});

/** A typed number: thousands commas, spaces and Arabic digits are fine. '' -> null, not a number -> NaN. */
export function num(s) {
  const t = String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[\s,٬]/g, '');
  return t === '' ? null : /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}
const show = (v, d = 2) => String(Math.round(v * 10 ** d) / 10 ** d);
const ringKey = (r) => JSON.stringify((r || []).map((p) => p.map((v) => Math.round(v * 1000) / 1000)));

/** A project nobody has worked on: no design, and still the plot every new project starts with. */
export function isNewEmpty(p) {
  return !!p && !p.is_demo && !p.alternatives?.length && !p.quickStart?.done && !p.site?.origin && !p.site?.terrain && !p.site?.underlay
    && !p.site?.plotHoles?.length && ringKey(p.site?.plot) === ringKey(newProject().site.plot);
}

/** What the form shows when it opens: what was typed before, with values changed elsewhere in the app since then. */
export function openingInput(project) {
  const base = newProject(), saved = project.quickStart || {}, input = { ...blank(), ...saved.input, own: { ...saved.input?.own } };
  if (!saved.input && project.display?.area_unit === 'sqft') input.area_unit = 'sqft';
  if (!saved.input && ringKey(project.site.plot) !== ringKey(base.site.plot)) input.plot_mode = 'project';
  if (saved.done && saved.ring !== ringKey(project.site.plot)) input.plot_mode = 'project';
  const area = input.area_unit === 'sqft' ? SQFT : 1, was = saved.applied || {};
  input.kept = {};
  if (project.parking && project.parking.visitor_asked !== false) input.visitors = project.parking.visitor_pct > 0 ? 'yes' : 'no';
  const take = (k, now, start, toForm) => {
    if (now === null || now === undefined || now === start || (k in was && Math.abs(now - was[k]) < 1e-6)) return;
    input[k] = input.kept[k] = toForm(now);
  };
  for (const [k, [field]] of Object.entries(LIMITS)) take(k, project.brief[field], base.brief[field], (v) => show(k === 'gfa' ? v / area : v));
  for (const k of ['sale', 'cost']) take(k, project.feasibility[MONEY[k]], base.feasibility[MONEY[k]], (v) => show(v * area));
  if ('gfa' in input.kept) input.area_kind = 'gfa';   // the project holds GFA
  take('land', project.feasibility.land_cost, 0, (v) => show(v));
  return input;
}

/** Same figures in the other area unit: the plot area, the floor area, prices per area and home sizes. */
export function switchUnit(input, unit) {
  if (input.area_unit === unit) return input;
  const f = unit === 'sqft' ? 1 / SQFT : SQFT, out = { ...input, area_unit: unit, own: {} };
  const turn = (s, k, d) => { const v = num(s); return v === null || Number.isNaN(v) ? s : show(v * k, d); };
  for (const k of ['area', 'gfa']) out[k] = turn(input[k], f, 0);
  for (const k of ['sale', 'cost']) out[k] = turn(input[k], 1 / f, 0);
  for (const [k, v] of Object.entries(input.own || {})) out.own[k] = { ...v, area: turn(v.area ?? '', f, 0) };
  if (input.papers) { out.papers = { ...input.papers, values: { ...input.papers.values } }; for (const k of ['area', 'gfa']) if (out.papers.values[k]) out.papers.values[k] = turn(out.papers.values[k], f, 0); }
  if (input.kept) { out.kept = { ...input.kept }; for (const k of ['gfa', 'sale', 'cost']) if (k in out.kept) out.kept[k] = out[k]; }
  return out;
}

/** Fill the form from the text of an affection plan. Only figures found in the text are used. */
export function readPapers(input, text, name) {
  const { extracted, metadata } = parseAffectionPlanText(text), area = input.area_unit === 'sqft' ? SQFT : 1, d = area === 1 ? 2 : 0;
  const out = { ...input }, values = {}, unused = [];
  const byField = Object.fromEntries(Object.entries(LIMITS).map(([k, [f]]) => [f, k]));
  for (const it of extracted) {
    const k = byField[it.key];
    if (k) values[k] = k === 'gfa' ? show(it.value / area, d) : show(it.value); else unused.push(it.label);
  }
  if (metadata.plotAreaM2) values.area = show(metadata.plotAreaM2 / area, d);
  Object.assign(out, values);
  if (values.gfa) out.area_kind = 'gfa';
  if (metadata.plotAreaM2 && !(num(input.width) > 0 && num(input.depth) > 0) && input.plot_mode !== 'project') out.plot_mode = 'area';
  out.papers = { name: String(name || '').slice(0, 120), plot: metadata.plotNumber, use: metadata.landUse, values, unused };
  return out;
}

/** Where a figure came from: 'typed', 'papers', 'kept' (already in the project) or 'start'. */
export function sourceOf(input, k) {
  if (num(input[k]) === null) return 'start';
  if (input.papers?.values?.[k] === input[k]) return 'papers';
  return input.kept?.[k] === input[k] ? 'kept' : 'typed';
}

/** Share of a built-up area that counts as GFA with this mix of homes, worked out from the stated concept assumptions. */
export function builtUpShare(project, input) {
  const own = input.mix === 'own', shares = MIXES[input.mix] || MIXES.balanced, areaK = input.area_unit === 'sqft' ? SQFT : 1, pk = project.parking || {};
  const mix = HOME_TYPES.map((k) => {
    const o = (own && input.own?.[k]) || {}, size = own ? num(o.area) : null;
    return { share: Math.max(0, own ? num(o.share) || 0 : shares[k]), area: size > 0 ? size * areaK : project.units.mix[k]?.area || 0, bays: Number.isFinite(Number(pk[k] ?? NaN)) ? Number(pk[k]) : HOME_BAYS[k] ?? 1 };
  });
  return gfaShareOfBuiltUp({ mix, visitors: Number(pk.visitor_pct) || 0, shops: input.build === 'shops' ? SHOP_SHARE : input.build === 'offices' ? 100 : 0, shopArea: Number(input.build === 'offices' ? pk.office_m2_per_bay : pk.retail_m2_per_bay) || 0, villas: input.build === 'villas' });
}

/**
 * The form as project settings (m², metres, AED per m²). Returns { project (a changed copy), errors: [{field, text}], limits:
 * {key: {value, source}}, ring }. An empty limit takes a starting value and says so; an empty price stays empty.
 */
export function quickStartToProject(project, input) {
  const errors = [], base = newProject().brief, { site, brief, units, rules, feasibility, display, compliance, parking } = project;
  const p = { ...project, alternatives: [], ...structuredClone({ site, brief, units, rules, feasibility, display, compliance, parking }) }, B = p.brief, villas = input.build === 'villas';
  const areaK = input.area_unit === 'sqft' ? SQFT : 1, lenK = input.len_unit === 'ft' ? FOOT : 1;
  const bad = (field, text) => { errors.push({ field, text }); return null; };
  const range = (field, v, lo, hi, whole) => (v === null ? null : !Number.isFinite(v) ? bad(field, tr('qs.err_number', 'Type a number here.'))
    : v < lo || v > hi ? bad(field, tr('qs.err_range', 'Use a number from {min} to {max}.', { min: N(lo, 2), max: N(hi, 2) }))
      : whole && !Number.isInteger(v) ? bad(field, tr('qs.err_whole', 'Use a whole number.')) : v);

  // plot
  let ring = null;
  if (input.plot_mode === 'project') ring = p.site.plot;
  else if (input.plot_mode === 'area') {
    const v = num(input.area);
    if (v === null) bad('area', tr('qs.err_area', 'Type the plot area.'));
    else { const a = range('area', v, 50 / areaK, 4e6 / areaK); if (a !== null) { const s = Math.sqrt(a * areaK); ring = plotFromDimensions('rectangle', { w: s, d: s }); } }
  } else {
    const d = ['width', 'depth'].map((k) => { const v = num(input[k]); return v === null ? bad(k, k === 'width' ? tr('qs.err_width', 'Type the plot width.') : tr('qs.err_depth', 'Type the plot depth.')) : range(k, v, 5 / lenK, 5000 / lenK); });
    if (d[0] !== null && d[1] !== null) ring = plotFromDimensions('rectangle', { w: d[0] * lenK, d: d[1] * lenK });
  }
  const sameRing = ringKey(ring) === ringKey(p.site.plot);
  if (ring && !sameRing) Object.assign(p.site, { plot: ring, plotHoles: [], frontEdges: [0], edgeSetbacks: {}, villaRoads: [], villaSubPlots: [] });
  const A = ring ? plotArea(p.site) : 0;

  // limits
  const limits = {};
  for (const [k, [field, lo, hi, whole]] of Object.entries(LIMITS)) {
    const scale = k === 'gfa' ? areaK : 1, v = range(k, num(input[k]), lo / scale, hi / scale, whole);
    limits[k] = { value: v === null ? base[field] : v * scale, source: v === null ? 'start' : sourceOf(input, k) };
  }
  // the plot limit is on GFA: a total built-up area is turned into GFA first, or the parking and balconies in it become homes
  const kindBua = input.area_kind === 'bua', typedShare = kindBua ? range('bua_share', num(input.bua_share), 10, 100) : null;
  const buaShare = !kindBua ? 1 : typedShare === null ? builtUpShare(project, input) : typedShare / 100;
  if (kindBua && limits.gfa.source !== 'start') limits.gfa = { ...limits.gfa, value: limits.gfa.value * buaShare, bua: limits.gfa.value, share: buaShare, shareTyped: typedShare !== null };
  // floors and height are one limit said twice: a missing one follows the other, so a starting value never cuts a typed one
  // offices need more height than homes: 4 m floors and a 6 m lobby (concept assumptions); homes get their own height back
  const offices = input.build === 'offices';
  if (offices) { if (B.typical_ftf < 4) { B.home_ftf = B.typical_ftf; B.typical_ftf = 4; } } else if (B.home_ftf) { B.typical_ftf = B.home_ftf; delete B.home_ftf; }
  const ground = offices ? 6 : B.podium_ftf, upper = B.typical_ftf, L = limits;
  if (villas && L.floors.source === 'start' && L.height.source === 'start') L.floors.value = VILLA_FLOORS;
  if (L.height.source === 'start' && (L.floors.source !== 'start' || villas)) L.height = { value: Math.ceil(ground + (L.floors.value - 1) * upper), source: 'start', follows: 'floors' };
  else if (L.floors.source === 'start' && L.height.source !== 'start') L.floors = { value: 1 + Math.max(0, Math.floor((L.height.value - ground) / upper + 1e-9)), source: 'start', follows: 'height' };
  if (villas && L.far.source === 'start') L.far = { value: VILLA_FAR, source: 'start' };
  // FAR and total floor area: the lower one counts; with one typed, the other is worked out
  if (L.gfa.source === 'start') L.gfa = { value: L.far.value * A, source: L.far.source, follows: 'far' };
  else if (L.far.source === 'start') L.far = { value: A ? L.gfa.value / A : L.far.value, source: L.gfa.source, follows: 'gfa' };
  const allowed = Math.min(L.gfa.value, L.far.value * A);
  for (const [k, [field]] of Object.entries(LIMITS)) B[field] = L[k].value;
  if (A) B.max_far = Math.min(L.far.value, Math.floor((allowed / A) * 1e4 + 1e-6) / 1e4);
  B.target_gfa = Math.round(allowed * 100) / 100;
  B.max_bua = L.gfa.bua || null;                 // a typed built-up area stays a limit of its own, checked on the finished design

  // what to build
  const shops = input.build === 'shops';
  if (offices) Object.assign(B, { res_share: 0, retail_share: 0, office_share: 100, podium_floors: 1 });
  else if (!villas) {
    Object.assign(B, shops ? { res_share: 100 - SHOP_SHARE, retail_share: SHOP_SHARE, office_share: 0, podium_floors: 1 } : { res_share: 100, retail_share: 0, office_share: 0, podium_floors: 1 });
    const own = input.mix === 'own', shares = MIXES[input.mix] || MIXES.balanced;
    let total = 0, ok = true;
    for (const k of HOME_TYPES) {
      const row = p.units.mix[k], o = (own && input.own?.[k]) || {};
      const share = own ? range(`own.${k}.share`, num(o.share) ?? 0, 0, 100) : shares[k];
      const size = own ? range(`own.${k}.area`, num(o.area), 10 / areaK, 1000 / areaK) : null;
      if (share === null) ok = false;
      total += share || 0;
      p.units.mix[k] = { share: share || 0, area: size === null ? row.area : Math.round(size * areaK * 100) / 100 };
    }
    if (own && ok && Math.abs(total - 100) > 1e-4) bad('own.studio.share', tr('qs.err_mix', 'The shares must add up to 100%. Now they add up to {n}%.', { n: N(total, 1) }));
  } else {
    p.units.villa_beds = [3, 4, 5, 6].includes(Number(input.beds)) ? Number(input.beds) : 4;
    const gap = range('gap', num(input.gap), 0, 50);
    limits.gap = { value: gap === null ? VILLA_GAP : gap, source: gap === null ? 'start' : 'typed' };
    p.rules.min_separation = limits.gap.value;
  }

  // visitor bays: only when the person says so
  if (p.parking && ['yes', 'no'].includes(input.visitors)) setVisitors(p, input.visitors === 'yes');

  // money: nothing is filled in for the person
  const F = p.feasibility, price = {};
  for (const k of ['sale', 'cost']) { const v = range(k, num(input[k]), 0.01, 1e7); price[k] = v; F[MONEY[k]] = v === null ? null : Math.round((v / areaK) * 100) / 100; }
  F.entered = { ...F.entered, sale_price: price.sale !== null, build_cost: price.cost !== null };      // typed by the person, even when equal to a starting value
  F.land_cost = range('land', num(input.land), 0, 1e12) || 0;
  p.display = { ...p.display, area_unit: input.area_unit === 'sqft' ? 'sqft' : 'm2' };
  if (input.papers?.plot && !p.compliance.reference) p.compliance.reference = `Affection Plan ${input.papers.plot}`;
  const applied = { ...Object.fromEntries(Object.entries(LIMITS).map(([k, [f]]) => [k, B[f]])), sale: F.sale_price, cost: F.build_cost, land: F.land_cost };
  return { project: p, errors, limits, buaShare, ring, sameRing, area: A, allowed, applied, priced: price.sale !== null && price.cost !== null };
}

/** Limits still on a starting value, as [name, value]; `project` leaves out those changed in the app afterwards. */
export function startingLimits(limits, area_unit, project = null) {
  const u = area_unit === 'sqft', names = {
    far: [tr('qs.far', 'FAR (plot ratio)'), (v) => N(v, 2)], gfa: [tr('qs.gfa_short', 'floor area'), (v) => `${N(u ? v / SQFT : v)} ${u ? tr('qs.sqft', 'sq ft') : 'm²'}`],
    floors: [tr('qs.floors_short', 'floors'), (v) => N(v)], height: [tr('qs.height_short', 'height'), (v) => `${N(v, 1)}\u00a0m`], coverage: [tr('qs.coverage_short', 'ground covered'), (v) => `${N(v)}%`],
    front: [tr('qs.front_short', 'front setback'), (v) => `${N(v, 1)}\u00a0m`], side: [tr('qs.side_short', 'side setback'), (v) => `${N(v, 1)}\u00a0m`], rear: [tr('qs.rear_short', 'rear setback'), (v) => `${N(v, 1)}\u00a0m`],
    gap: [tr('qs.gap_short', 'space between villas'), (v) => `${N(v, 1)}\u00a0m`],
  };
  return Object.entries(limits).filter(([k, l]) => l.source === 'start' && !(k === 'gfa' && l.follows)
    && !(project && LIMITS[k] && Math.abs(project.brief[LIMITS[k][0]] - l.value) > 1e-3)).map(([k, l]) => [names[k][0], names[k][1](l.value)]);
}

/** Whether a design made here is untouched since, so that running again may replace it. */
export const massKey = (masses) => JSON.stringify((masses || []).map((m) => [m.use, m.floors, m.ftf, ringKey(m.shapes?.[0]?.outer), m.shapes?.length, m.details || null, m.floorOverrides || null, ...(m.planEdits ? [m.planEdits] : [])]));

// ------------------------------------------------------------------------------------------------ page
const CSS = `
#quick-start{position:fixed;top:74px;left:76px;right:76px;margin:0 auto;max-width:1060px;max-height:calc(100dvh - 86px);z-index:75;display:flex;flex-direction:column;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:12px;box-shadow:0 18px 50px rgba(15,35,40,.22)}
#quick-start *{box-sizing:border-box}
.qs-h{display:flex;gap:16px;align-items:flex-start;padding:16px 20px 10px}.qs-h>div:first-child{flex:1;min-width:0}
.qs-h h2{font-size:20px;line-height:1.2;margin:0 0 3px;color:#0f4c4a;outline:none}.qs-h p{margin:0;color:var(--muted);max-width:70ch}
.qs-b{overflow:auto;padding:4px 20px 12px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 32px;align-content:start}
.qs-b fieldset{border:0;padding:0;margin:0 0 14px;min-width:0}.qs-b legend{font-size:14px;font-weight:650;padding:0;margin:0 0 7px}
.qs-papers{grid-column:1/-1;display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:14px}
.qs-papers p{margin:0;flex:1;min-width:200px;color:var(--muted)}.qs-papers p b{color:var(--text)}
.qs-seg{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 9px}.qs-seg label{position:relative;display:block}
.qs-seg input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.qs-seg span{display:block;padding:6px 11px;border:1px solid #cfd6da;border-radius:7px;background:#fff}
.qs-seg input:checked+span{background:#e6f0ee;border-color:#0f4c4a;color:#0f4c4a;font-weight:600}
.qs-seg input:focus-visible+span,#quick-start :is(button,.btn):focus-visible,.qs-file:focus-within{outline:2px solid #0f4c4a;outline-offset:2px}
.qs-row{display:grid;gap:9px 10px;margin:0 0 9px}.qs-2{grid-template-columns:repeat(2,minmax(0,1fr))}.qs-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.qs-f{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:12.5px;justify-content:flex-end}.qs-f>span:first-child .u{color:var(--muted)}
.qs-f input,.qs-f select{font-size:14px;padding:6px 8px;border-color:#cfd6da}.qs-f select.qs-kind{font-size:12.5px;padding:0 2px;border:0;border-bottom:1px dashed #8a979c;border-radius:0;background:transparent;width:fit-content;max-width:100%;color:inherit}.qs-f input::placeholder{color:#6b7380;opacity:1}
.qs-f input[aria-invalid=true]{border-color:var(--bad);background:#fff7f6}
.qs-tag{font-size:11.5px;color:#0f4c4a;min-height:16px}.qs-row:not(:has(.qs-tag:not(:empty))) .qs-tag,.qs-tag:empty:only-child{min-height:0}.qs-tag.start{color:#855a05}.qs-tag.err{color:#a8322a;font-weight:600}
.qs-note{margin:0 0 9px;color:var(--muted);font-size:12.5px}
.qs-plot{display:grid;grid-template-columns:minmax(0,1fr) 128px;gap:14px;align-items:center}.qs-plot svg{width:128px;height:104px}
.qs-own{width:100%;border-collapse:collapse;margin:0 0 6px}.qs-own th{font-weight:500;text-align:start;font-size:12px;color:var(--muted);padding:0 6px 3px 0}.qs-own td{padding:0 6px 4px 0}.qs-own td:first-child{width:36%}
.qs-own input{padding:4px 7px;border-color:#cfd6da}
.qs-foot{border-top:1px solid var(--line);padding:11px 20px;display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap}
.qs-sum{flex:1;min-width:220px}.qs-sum b{font-variant-numeric:tabular-nums}.qs-sum>span{display:block}.qs-ready{color:#0f4c4a;font-weight:600}
#qsGo{background:#0f4c4a;border-color:#0f4c4a;color:#fff;font-size:14px;font-weight:650;padding:9px 18px}
.qs-stop{grid-column:1/-1;background:var(--bad-weak);border:1px solid #eec1bd;border-radius:8px;padding:10px 13px;margin:0 0 14px;outline:none}.qs-stop h3{font-size:14px;margin:0 0 4px;color:#8c2620}.qs-stop p,.qs-stop ul{margin:0 0 5px}.qs-stop ul{padding-inline-start:18px}
.qs-result{border-inline-start:3px solid #0f4c4a;padding:1px 0 1px 11px;margin:0 0 14px;max-width:86ch}html[dir=rtl] .qs-result{padding:1px 11px 1px 0}.qs-result p{margin:0 0 4px}.qs-result .btn{margin-top:3px}
@media(max-width:900px){#quick-start{left:8px;right:8px}.qs-b{grid-template-columns:minmax(0,1fr)}}
@media(max-width:560px){.qs-h{padding:12px 14px 8px;flex-wrap:wrap;gap:8px}.qs-h>div:first-child{flex-basis:70%}.qs-h .qs-seg{order:3;margin:0}.qs-b{padding:2px 14px 10px}.qs-foot{padding:10px 14px}.qs-sum{min-width:100%}#qsGo{flex:1}.qs-f input,.qs-f select,.qs-own input{font-size:16px}.qs-plot{display:block}#qsPlan,.qs-h p{display:none}.qs-seg{gap:5px}.qs-seg span{padding:6px 9px}}`;

const typeName = (k) => ({ studio: tr('qs.studio', 'Studio'), b1: tr('qs.b1', '1 bed'), b2: tr('qs.b2', '2 beds'), b3: tr('qs.b3', '3 beds'), b4: tr('qs.b4', '4 beds') })[k];
const listed = (a) => a.join(tr('common.comma', ', '));
let box = null, returnTo = null, input = null, busy = false, session = null;

/**
 * deps: { state: () => S, changed: () => void, credit?: , apply: (result, options, input) => void, drawPlot: () => void, money: () => void }
 */
export function setupQuickStart(deps) {
  session = deps;
  const st = document.createElement('style'); st.id = 'qs-css'; st.textContent = CSS; document.head.append(st);
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-open-quick]')) openQuickStart(); });
  // choosing any other tool puts the form away; what was typed stays in the project
  document.addEventListener('pointerdown', (e) => {
    if (!box || busy || box.contains(e.target) || !e.target.closest?.('button,a,[data-drawer]') || e.target.closest('[data-open-quick],#spacio-lang-toggle,#btn-all-tools,#at-close,#tools-more,.modal-bg')) return;
    closeQuickStart({ focus: false });
  }, true);
  onLocaleChange(() => { if (box) paint(); });
}
export const quickStartOpen = () => !!box;

export function closeQuickStart({ skip = false, focus = true } = {}) {
  if (!box || busy) return;
  box.remove(); box = null;
  if (skip && !session.state().project.quickStart?.done) { keep({ skipped: true }); }
  if (focus) (returnTo?.isConnected && returnTo !== document.body ? returnTo : document.getElementById('btn-quick-start'))?.focus();
}
function keep(more = {}) {
  const p = session.state().project, { kept, ...typed } = input;
  p.quickStart = { ...p.quickStart, input: typed, ...more };
  session.changed();
}

export function openQuickStart() {
  if (box) { $('#qsTitle', box).focus(); return; }
  returnTo = document.activeElement;
  input = openingInput(session.state().project);
  box = document.createElement('section');
  box.id = 'quick-start'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'qsTitle');
  document.body.append(box);
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); closeQuickStart({ skip: true }); } });
  box.addEventListener('input', onInput); box.addEventListener('change', onChange); box.addEventListener('click', onClick);
  box.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  paint();
  // on a phone the keyboard would hide the form, so start at the title there
  (innerWidth > 760 && $('#qs-width', box) ? $('#qs-width', box) : $('#qsTitle', box)).focus();
}

const seg = (name, value, list, label) => `<div class="qs-seg" role="radiogroup" aria-label="${H(label)}">${list.map(([v, t]) => `<label><input type="radio" name="qs-${name}" data-qs-set="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${H(t)}</span></label>`).join('')}</div>`;
const fld = (k, label, unit = '') => `<label class="qs-f"><span>${H(label)}${unit ? ` <span class="u">(${H(tx('unit', unit))})</span>` : ''}</span><input type="text" inputmode="decimal" autocomplete="off" id="qs-${k}" data-qs="${k}" value="${H(input[k])}" aria-describedby="qst-${k}"><span class="qs-tag" id="qst-${k}"></span></label>`;

/** The floor area, with the kind of area it is in its label: only GFA is what the plot limit counts. */
const areaField = (au) => `<div class="qs-f"><select data-qs-set="area_kind" id="qs-area_kind" class="qs-kind" aria-label="${H(tr('qs.area_kind', 'Kind of floor area'))}"><option value="gfa" ${input.area_kind === 'bua' ? '' : 'selected'}>${H(tr('qs.kind_gfa', 'or total GFA'))} (${H(au)})</option><option value="bua" ${input.area_kind === 'bua' ? 'selected' : ''}>${H(tr('qs.kind_bua', 'or total built-up area'))} (${H(au)})</option></select><input type="text" inputmode="decimal" autocomplete="off" id="qs-gfa" data-qs="gfa" value="${H(input.gfa)}" aria-label="${H(input.area_kind === 'bua' ? tr('qs.bua', 'Total built-up area') : tr('qs.gfa_full', 'Total GFA'))}" aria-describedby="qst-gfa"><span class="qs-tag" id="qst-gfa"></span></div>`;

function paint(focus = null) {
  const S = session.state(), sq = input.area_unit === 'sqft', au = sq ? tr('qs.sqft', 'sq ft') : 'm²', villas = input.build === 'villas', P = input.papers;
  const drawn = input.plot_mode === 'project' || ringKey(S.project.site.plot) !== ringKey(newProject().site.plot), has = S.project.alternatives.filter((a) => a.masses.length).length;
  const scroll = $('.qs-b', box)?.scrollTop || 0;
  box.innerHTML = `<form novalidate style="display:contents"><div class="qs-h"><div><h2 id="qsTitle" tabindex="-1">${tr('qs.title', 'What is my plot worth?')}</h2>
      <p>${tr('qs.lead', 'Type what you know about the plot. You get up to three buildings that fit it, and what the land is worth with each.')}</p></div>
      ${seg('area_unit', input.area_unit, [['m2', 'm²'], ['sqft', tr('qs.sqft', 'sq ft')]], tr('qs.unit', 'Areas and prices in'))}
      <button type="button" class="btn ghost" id="qsClose" aria-label="${tr('common.close', 'Close')}">✕</button></div>
    <div class="qs-b"><div id="qsStop" style="display:contents"></div>
      <div class="qs-papers"><label class="btn qs-file" style="position:relative">${P ? tr('qs.papers_other', 'Read another PDF') : tr('qs.papers', "Read the plot's papers (PDF)")}<input type="file" id="qsPdf" accept=".pdf,.txt" style="position:absolute;inset:0;opacity:0;cursor:pointer;width:100%"></label><p id="qsPapers" role="status">${papersText()}</p></div>
      <div><fieldset><legend>${tr('qs.plot', 'Plot')}</legend>
        ${seg('plot_mode', input.plot_mode, [['size', tr('qs.by_size', 'Width and depth')], ['area', tr('qs.by_area', 'Area only')], ...(drawn ? [['project', tr('qs.by_project', 'Plot in this project')]] : [])], tr('qs.plot', 'Plot'))}
        <div class="qs-plot"><div>${input.plot_mode === 'size' ? `<div class="qs-row qs-3">${fld('width', tr('qs.width', 'Width at the road'))}${fld('depth', tr('qs.depth', 'Depth'))}<label class="qs-f"><span>${tr('qs.len_unit', 'Measured in')}</span><select data-qs-set="len_unit" id="qs-len_unit"><option value="m" ${input.len_unit === 'm' ? 'selected' : ''}>${tr('qs.metres', 'metres')}</option><option value="ft" ${input.len_unit === 'ft' ? 'selected' : ''}>${tr('qs.feet', 'feet')}</option></select><span class="qs-tag"></span></label></div>`
    : input.plot_mode === 'area' ? `<div class="qs-row">${fld('area', tr('qs.area', 'Plot area'), au)}</div><p class="qs-note">${tr('qs.square', 'The shape is unknown, so a square plot is assumed. Width and depth give a better answer.')}</p>`
      : `<p class="qs-note">${tr('qs.drawn', 'The plot that is drawn in this project is used, with its road side and its own setbacks.')}</p>`}
          <button type="button" class="btn sm" id="qsDraw">${tr('qs.draw', 'Draw it or import a file instead')}</button></div><div id="qsPlan"></div></div></fieldset>
      <fieldset><legend>${tr('qs.limits', 'What the plot allows')}</legend>
        <div class="qs-row qs-2">${fld('far', tr('qs.far', 'FAR (plot ratio)'))}${areaField(au)}</div>
        ${input.area_kind === 'bua' ? `<div class="qs-row" style="grid-template-columns:150px minmax(0,1fr);align-items:start">${fld('bua_share', tr('qs.bua_share', 'Part that is GFA'), '%')}<p class="qs-note" id="qsBua" style="margin:0"></p></div>` : ''}
        <div class="qs-row qs-3">${fld('floors', tr('qs.floors', 'Floors with ground'))}${fld('height', tr('qs.height', 'Height'), 'm')}${fld('coverage', tr('qs.coverage', 'Ground covered'), '%')}</div>
        <div class="qs-row qs-3" style="margin:0">${fld('front', tr('qs.front', 'Road setback'), 'm')}${fld('side', tr('qs.side', 'Side setback'), 'm')}${fld('rear', tr('qs.rear', 'Back setback'), 'm')}</div></fieldset></div>
      <div><fieldset><legend>${tr('qs.build', 'What to build')}</legend>
        ${seg('build', input.build, [['homes', tr('qs.homes', 'Apartments')], ['shops', tr('qs.shops', 'Apartments with shops below')], ['villas', tr('qs.villas', 'Villas')], ['offices', tr('qs.offices', 'Offices')]], tr('qs.build', 'What to build'))}
        ${villas ? `<div class="qs-row qs-2" style="margin:0">${fld('gap', tr('qs.gap', 'Space between villas'), 'm')}<label class="qs-f"><span>${tr('plans.h_beds', 'Bedrooms')}</span><select data-qs-set="beds" id="qs-beds">${[3, 4, 5, 6].map((b) => `<option ${String(input.beds || 4) === String(b) ? 'selected' : ''}>${b}</option>`).join('')}</select><span class="qs-tag"></span></label></div><p class="qs-note" style="margin:0">${tr('qs.villa_note', 'You get detached villas, twin villas and townhouses with their rooms on every floor. Five and six bedrooms may need a third floor.')}</p>`
    : input.build === 'offices' ? `<p class="qs-note" style="margin:0">${tr('qs.office_note', 'You get office buildings with a core, toilets, tenants and desks on every floor. Floors of 4 m, a 6 m lobby and 10 m² of net area a person are starting values.')}</p>`
    : `<label class="qs-f"><span>${tr('qs.mix', 'Home sizes')}</span><select data-qs-set="mix" id="qs-mix">${[['small', tr('qs.mix_small', 'Mostly small homes')], ['balanced', tr('qs.mix_balanced', 'A bit of everything')], ['family', tr('qs.mix_family', 'Mostly family homes')], ['own', tr('qs.mix_own', 'My own mix')]].map(([v, t]) => `<option value="${v}" ${v === input.mix ? 'selected' : ''}>${H(t)}</option>`).join('')}</select><span class="qs-tag" id="qst-mix"></span></label>${input.mix === 'own' ? ownTable(au, S.project) : ''}`}</fieldset>
      ${input.build === 'offices' ? '' : `<fieldset style="margin-top:14px" id="qsVisitors"><legend>${tr('visitors.title', 'Visitor parking')}</legend><p class="qs-note">${tr('visitors.ask', 'Add 10% visitor parking for the homes?')} ${tr('visitors.short', 'The Dubai Building Code lists none for homes. The papers of the plot may ask for it.')}</p>${seg('visitors', input.visitors, [['yes', tr('visitors.yes', 'Yes, add 10%')], ['no', tr('visitors.no', 'No visitor bays')]], tr('visitors.ask', 'Add 10% visitor parking for the homes?'))}<span class="qs-tag" id="qst-visitors" role="status"></span></fieldset>`}
      <fieldset style="margin-top:14px"><legend>${tr('qs.money', 'Money')}</legend>
        <div class="qs-row qs-2">${fld('sale', tr('qs.sale', 'Sale price, net area'), sq ? tr('qs.aed_sqft', 'AED per sq ft') : tr('qs.aed_m2', 'AED per m²'))}${fld('cost', tr('qs.cost', 'Building cost, gross area'), sq ? tr('qs.aed_sqft', 'AED per sq ft') : tr('qs.aed_m2', 'AED per m²'))}</div>
        <div class="qs-row qs-2" style="margin:0">${fld('land', tr('qs.land', 'Land price, if you know it'), 'AED')}</div>
        <p class="qs-note" id="qsMoney" style="margin:0"></p></fieldset></div>
    </div>
    <div class="qs-foot"><div class="qs-sum" id="qsSum" role="status"></div>
      ${has ? `<p class="qs-note" style="margin:0;flex-basis:100%">${tr('qs.has', 'This project has designs. They stay, but are checked against the plot and limits above. Unchanged Quick start options are replaced. Ctrl+Z goes back.')}</p>` : ''}
      <button type="button" class="btn ghost" id="qsSkip">${tr('qs.skip', 'Skip')}</button><button type="submit" class="btn" id="qsGo">${tr('qs.go', 'Show me the options')}</button></div></form>`;
  $('.qs-b', box).scrollTop = scroll;
  update();
  if (focus) box.querySelector(focus)?.focus();
}

function ownTable(au, project) {
  const start = MIXES.balanced;
  return `<table class="qs-own"><tr><th></th><th>${tr('qs.share', 'Share, %')}</th><th>${tr('qs.home_size', 'Size')}, ${au}</th></tr>${HOME_TYPES.map((k) => {
    const o = input.own[k] || {}, size = project.units.mix[k]?.area || 0, cell = (f, ph) => `<td><input type="text" inputmode="decimal" autocomplete="off" id="qs-own.${k}.${f}" data-own="${k}.${f}" value="${H(o[f] ?? '')}" placeholder="${ph}" aria-label="${H(`${typeName(k)}, ${f === 'share' ? tr('qs.share', 'Share, %') : `${tr('qs.home_size', 'Size')}, ${au}`}`)}"></td>`;
    return `<tr><td>${typeName(k)}</td>${cell('share', '0')}${cell('area', N(input.area_unit === 'sqft' ? size / SQFT : size))}</tr>`;
  }).join('')}</table><p class="qs-tag" id="qst-own" role="status" data-start="${start.studio}"></p>`;
}

function papersText() {
  const P = input.papers;
  if (P?.problem) return H(P.problem);
  if (!P) return tr('qs.papers_help', 'An affection plan or site plan with real text in it. It is read on this computer and fills in the limits below.');
  const n = Object.keys(P.values).length;
  const parts = [n ? tr('qs.papers_read', 'Read {name}: {n} figures filled in.', { name: `<b>${H(P.name)}</b>`, n }) : tr('qs.papers_none', 'No limits were found in {name}. Type them below.', { name: `<b>${H(P.name)}</b>` })];
  if (P.plot) parts.push(tr('qs.papers_plot', 'Plot {n}.', { n: H(P.plot) }));
  if (P.use) parts.push(tr('qs.papers_use', 'Land use in the papers: {use}.', { use: H(P.use) }));
  if (P.unused?.length) parts.push(tr('qs.papers_unused', 'Read but not used here: {list}.', { list: H(listed(P.unused)) }));
  return parts.join(' ');
}

/** Tags, starting values, the small plan and the summary line; the inputs are left alone so typing is never interrupted. */
function update(errors = []) {
  const S = session.state(), q = quickStartToProject(S.project, input), sq = input.area_unit === 'sqft', shown = new Map(errors.map((e) => [e.field, e.text]));
  const tag = (k, text, cls = '') => { const t = $(`#qst-${k}`, box); if (t) { t.textContent = text; t.className = `qs-tag ${cls}`; } };
  for (const el of $$('[data-qs]', box)) {
    const k = el.dataset.qs, l = q.limits[k], err = shown.get(k);
    el.toggleAttribute('aria-invalid', false);
    if (l) {
      const v = k === 'gfa' ? l.value / q.buaShare / (sq ? SQFT : 1) : l.value, empty = num(input[k]) === null;
      el.placeholder = empty && (q.area || !['gfa'].includes(k)) && Number.isFinite(v) ? N(v, k === 'gfa' ? 0 : 2) : '';
      const src = empty ? 'start' : l.source;
      if (l.follows === 'far' || l.follows === 'gfa') tag(k, l.follows === 'far' ? tr('qs.from_far', 'from the FAR') : tr('qs.from_gfa', 'from the floor area'), l.source === 'start' ? 'start' : '');
      else if (l.follows) tag(k, l.follows === 'floors' ? tr('qs.from_floors', 'start, from the floors') : tr('qs.from_height', 'start, from the height'), 'start');
      else tag(k, { start: tr('qs.src_start', 'starting value'), papers: tr('qs.src_papers', "from the plot's papers"), kept: tr('qs.src_kept', 'from this project'), typed: '' }[src], src === 'start' ? 'start' : '');
    } else tag(k, k === 'area' && sourceOf(input, k) === 'papers' ? tr('qs.src_papers', "from the plot's papers") : '');
    // the plot is typed in feet, these are not: the value in feet stands beside it, so that 75 is never taken for feet
    if (input.len_unit === 'ft' && ['height', 'front', 'side', 'rear', 'gap'].includes(k) && num(input[k]) > 0) tag(k, tr('qs.in_feet', 'metres: {n} ft', { n: N(num(input[k]) / FOOT, 1) }), 'start');
    if (err) { el.setAttribute('aria-invalid', 'true'); tag(k, err, 'err'); }
  }
  if (!['villas', 'offices'].includes(input.build) && input.mix !== 'own') tag('mix', listed(HOME_TYPES.filter((k) => MIXES[input.mix][k]).map((k) => `${ltr(`${MIXES[input.mix][k]}%`)} ${typeName(k)}`)), 'start');
  const vt = $('#qst-visitors', box), ve = shown.get('visitors');
  if (vt) { vt.textContent = ve || ''; vt.className = `qs-tag ${ve ? 'err' : ''}`; for (const r of $$('[name="qs-visitors"]', box)) { if (ve) r.setAttribute('aria-invalid', 'true'); else r.removeAttribute('aria-invalid'); } }
  const own = $('#qst-own', box);
  if (own) {
    const sum = HOME_TYPES.reduce((t, k) => t + (num(input.own[k]?.share) || 0), 0), e = errors.find((x) => x.field.startsWith('own.'));
    own.textContent = e ? e.text : tr('qs.own_total', 'Total {n}%. Empty sizes keep the grey starting size.', { n: N(sum, 1) });
    own.className = `qs-tag ${e ? 'err' : Math.abs(sum - 100) < 1e-4 ? '' : 'start'}`;
  }
  if (input.area_kind === 'bua') {
    const g = q.limits.gfa, fixed = num(input.bua_share) !== null, size = (v) => `${N(sq ? v / SQFT : v)} ${sq ? tr('qs.sqft', 'sq ft') : 'm²'}`;
    $('#qs-bua_share', box).placeholder = N(100 * q.buaShare);
    if (!shown.get('bua_share')) tag('bua_share', fixed ? '' : tr('qs.bua_assumed', 'worked out'), fixed ? '' : 'start');
    $('#qsBua', box).textContent = [g.bua ? tr('qs.bua_is', '{bua} built-up is taken as {gfa} of GFA.', { bua: size(g.bua), gfa: size(g.value) }) : '',
      tr('qs.bua_why', 'Built-up area also counts covered parking, basements and balconies (Dubai Building Code 2021, A.5.2.2).'),
      fixed ? '' : input.build === 'villas' ? tr('qs.bua_how_villas', 'Concept assumption: balconies and terraces are {balcony}% of GFA, cars stand in the open.', { balcony: BUA_ASSUMED.balcony })
        : tr('qs.bua_how', 'Concept assumptions: {net}% of GFA is inside homes, a parking bay takes {bay} m² under cover, balconies are {balcony}% of GFA.', BUA_ASSUMED)].filter(Boolean).join(' ');
  }
  const missing = num(input.sale) === null || (num(input.cost) === null && !elementRates(S.project).used);
  $('#qsMoney', box).textContent = missing ? tr('qs.no_price', 'Add your sale price and building cost to see the money. Left empty they stay empty: this app has no market prices.') : '';

  const left = q.ring ? regionArea(buildable(q.project.site, q.project.brief).region) : 0, A = (v) => `${N(sq ? v / SQFT : v)} ${sq ? tr('qs.sqft', 'sq ft') : 'm²'}`;
  let sum = tr('qs.need_plot', 'Start with the size of the plot.');
  if (q.ring) {
    sum = tr('qs.sum', 'Plot {plot}. Up to {gfa} of floor area.', { plot: `<b>${A(q.area)}</b>`, gfa: `<b>${A(q.allowed)}</b>` });
    const paper = num(input.papers?.values?.area), off = paper && input.plot_mode === 'size' ? Math.abs(paper * (sq ? SQFT : 1) - q.area) / q.area : 0;
    if (off > 0.02) sum += ` ${tr('qs.papers_differ', 'The papers say {area}.', { area: `<b>${H(N(paper))} ${sq ? tr('qs.sqft', 'sq ft') : 'm²'}</b>` })}`;
  }
  $('#qsSum', box).innerHTML = sum;
  $('#qsPlan', box).innerHTML = q.ring ? plan(q.project, left, A(left)) : '';
  return q;
}

/** The plot with its road and the part left to build on. */
function plan(p, left, leftText) {
  const ring = p.site.plot, xs = ring.map((r) => r[0]), ys = ring.map((r) => r[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const k = Math.min(118 / w, 84 / h), ox = (128 - w * k) / 2, oy = (90 - h * k) / 2, pt = (r) => `${(ox + (r[0] - x0) * k).toFixed(1)},${(oy + (y0 + h - r[1]) * k).toFixed(1)}`;
  const f = p.site.frontEdges?.[0] || 0, a = pt(ring[f % ring.length]).split(','), b = pt(ring[(f + 1) % ring.length]).split(',');
  return `<svg viewBox="0 0 128 106" role="img" aria-label="${H(tr('qs.plan_label', 'Plot plan. {area} is left to build on inside the setbacks.', { area: leftText }))}">
    <polygon points="${ring.map(pt).join(' ')}" fill="#f3f6f5" stroke="#5b6b72"/>${left ? buildable(p.site, p.brief).region.map((s) => `<polygon points="${s.outer.map(pt).join(' ')}" fill="#cfe3df" stroke="#0f4c4a" stroke-dasharray="3 2"/>`).join('') : ''}
    <line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#17252b" stroke-width="3"/><text x="64" y="103" text-anchor="middle" font-size="10" fill="#4a5a61">${tr('qs.road', 'Thick line: road')}</text></svg>`;
}

function onInput(e) {
  const el = e.target;
  if (el.dataset.qs) { input[el.dataset.qs] = el.value; keep(); update(); }
  if (el.dataset.own) { const [k, f] = el.dataset.own.split('.'); input.own[k] = { ...input.own[k], [f]: el.value }; keep(); update(); }
}
async function onChange(e) {
  const el = e.target, k = el.dataset.qsSet;
  if (el.id === 'qsPdf') { await readFile(el.files?.[0]); return; }
  if (!k) return;
  if (k === 'area_unit') input = switchUnit(input, el.value);
  else if (k === 'mix' && el.value === 'own' && !Object.keys(input.own).length) { const from = MIXES[input.mix] || MIXES.balanced; input.mix = 'own'; input.own = Object.fromEntries(HOME_TYPES.map((t) => [t, { share: String(from[t]), area: '' }])); }
  else input[k] = el.value;
  keep();
  paint(el.type === 'radio' ? `[name="${el.name}"][value="${el.value}"]` : `#${el.id}`);
}
async function onClick(e) {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'qsClose' || t.id === 'qsSkip') closeQuickStart({ skip: true });
  if (t.id === 'qsDraw') { closeQuickStart({ skip: true, focus: false }); session.drawPlot(); }
  if (t.id === 'qsAnyway') finish(pending);
  if (t.id === 'qsCancel') working?.abort();
}
async function readFile(f) {
  if (!f) return;
  try {
    const buf = new Uint8Array(await f.arrayBuffer()), pdf = String.fromCharCode(...buf.slice(0, 5)) === '%PDF-';
    const text = pdf ? (await readPdfText(buf)).text : extractPdfPlainText(buf);
    if (!box) return;
    if (text.trim().length < 10) input.papers = { name: f.name, values: {}, problem: tr('qs.papers_scan', '{name} is a scan without text, so nothing could be read. Type the figures below.', { name: f.name }) };
    else input = readPapers(input, text, f.name);
  } catch (err) { if (!box) return; input.papers = { name: f.name, values: {}, problem: `${f.name}: ${err.message}` }; }
  keep(); paint('#qsPdf');
}

let pending = null, working = null;
function stop(title, html) {
  $('#qsStop', box).innerHTML = `<div class="qs-stop" role="alert" tabindex="-1" id="qsStopBox"><h3>${title}</h3>${html}</div>`;
  $('.qs-b', box).scrollTop = 0; $('#qsStopBox', box).focus();
}
async function run() {
  if (busy) return;
  const S = session.state(), q = quickStartToProject(S.project, input);
  $('#qsStop', box).innerHTML = '';
  if (input.build !== 'offices' && !['yes', 'no'].includes(input.visitors)) q.errors.push({ field: 'visitors', text: tr('visitors.choose', 'Choose yes or no: visitor bays change the basement and the cost.') });
  update(q.errors);
  if (q.errors.length) { (document.getElementById(`qs-${q.errors[0].field}`) || $(`[name="qs-${q.errors[0].field}"]`, box))?.focus(); return; }
  const go = $('#qsGo', box), label = go.textContent, skip = $('#qsSkip', box), sum = $('#qsSum', box), ready = [], size = (v) => (input.area_unit === 'sqft' ? `${N(v / SQFT)} ${tr('qs.sqft', 'sq ft')}` : `${N(v)} m²`);
  // the line that says what is being done, and under it the options whose figures are final
  const say = (t) => { sum.innerHTML = `<span>${H(t)}</span>${ready.map((o) => `<span class="qs-ready">${H(!o.units ? tr('qs.ready_office', 'Ready: {name}, {gfa} of floor area', { name: designName(o.name), gfa: size(o.gfa) }) : tr('qs.ready', 'Ready: {name}, {homes} homes, {gfa} of floor area', { name: designName(o.name), homes: N(o.units), gfa: size(o.gfa) }))}</span>`).join('')}`; };
  const heard = (i, of, name, done) => { if (done) { ready.push({ name, ...done }); say(ready.length < of ? tr('qs.more_ready', 'Working out the rooms of the other options…') : tr('qs.nearly', 'Nearly done…')); } else say(tr('qs.measuring', 'Measuring building {i} of {of}: {name}', { i: i + 1, of, name: designName(name) })); };
  working = new AbortController(); const { signal } = working;
  const stopper = document.createElement('button'); Object.assign(stopper, { type: 'button', id: 'qsCancel', className: 'btn ghost', textContent: tr('common.cancel', 'Cancel') });
  busy = true; box.setAttribute('aria-busy', 'true'); $$('input,select,button', box).forEach((el) => { el.disabled = true; }); skip.replaceWith(stopper); stopper.focus();
  let after = null;
  try {
    go.textContent = tr('qs.working', 'Working…');
    say(tr('qs.drawing', 'Drawing the buildings that could fit…'));
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const options = await runJob({ type: 'quick', project: q.project, build: input.build }, heard, { signal });
    if (options.some((o) => !o.fails.length)) after = () => finish({ q, options });
    else {
      say(tr('qs.why', 'Nothing fits yet. Finding out which limit stops it…')); await tick();
      const free = await runJob({ type: 'quick-why', project: q.project, build: input.build, options }, undefined, { signal });
      after = () => explain(q, options, free);
    }
  } catch (err) {
    if (!cancelled(err)) console.error(err);
    after = cancelled(err) ? () => go.focus() : () => stop(tr('qs.failed', 'The options could not be made'), `<p>${H(err.message)}</p>`);
  } finally {
    busy = false; working = null; stopper.replaceWith(skip); box.removeAttribute('aria-busy'); $$('input,select,button', box).forEach((el) => { el.disabled = false; });
    go.textContent = label; update();
  }
  after();
}

/** Nothing fits: name the limit, show what is left, and say what would make it fit. */
function explain(q, options, free) {
  const b = q.project.brief, sq = input.area_unit === 'sqft', A = (v) => `${N(sq ? v / SQFT : v)} ${sq ? tr('qs.sqft', 'sq ft') : 'm²'}`, left = regionArea(buildable(q.project.site, b).region);
  const n = (v) => N(v, 2), lines = [];
  if (!left) lines.push(tr('qs.stop_nothing_left', 'The setbacks ({front} m, {side} m and {rear} m) take the whole plot. Nothing is left to build on.', { front: n(b.setback_front), side: n(b.setback_side), rear: n(b.setback_rear) }));
  else if (!options.length) lines.push(input.build === 'offices' ? tr('qs.stop_left_office', 'After the setbacks {left} of the {plot} plot is left. No office building with a core fits there within the limits.', { left: A(left), plot: A(q.area) }) : tr('qs.stop_left', 'After the setbacks {left} of the {plot} plot is left. No building with homes fits there within the limits.', { left: A(left), plot: A(q.area) }));
  else {
    const near = closest(options);
    lines.push(tr('qs.stop_near', 'Every building breaks a limit. The closest one, {name}, breaks:', { name: H(near.name) }) + `<ul>${near.fails.map((c) => `<li><b>${H(tx('checks.rule', c.rule))}</b>: ${H(c.value)} (${H(c.limit)})</li>`).join('')}</ul>`);
  }
  const say = {
    setbacks: ({ brief: c }) => tr('qs.ease_setbacks', 'Setbacks: something fits with {front} m at the road, {side} m at the sides and {rear} m at the back.', { front: n(c.setback_front), side: n(c.setback_side), rear: n(c.setback_rear) }),
    coverage: ({ brief: c }) => tr('qs.ease_coverage', 'Ground covered: something fits when {n}% of the plot may be covered.', { n: n(c.max_coverage) }),
    floors: ({ brief: c }) => tr('qs.ease_floors', 'Floors and height: something fits with {n} floors and {h} m.', { n: c.max_floors, h: n(c.max_height) }),
    far: ({ brief: c }) => tr('qs.ease_far', 'Floor area: something fits with a FAR of {n}, which is {gfa}.', { n: N(c.max_far, 2), gfa: A(c.target_gfa) }),
    basements: ({ rules }) => tr('qs.ease_basements', 'Parking: something fits with {n} basement levels. The limit of {max} is a starting value of this app.', { n: rules.max_basements, max: q.project.rules.max_basements }),
  };
  if (free.length) lines.push(`${tr('qs.stop_change', 'Check these against the papers. Changing one of them is enough:')}<ul>${free.map((f) => `<li>${say[f.limit](f)}</li>`).join('')}</ul>`);
  else if (!options.length) lines.push(input.build === 'villas' ? tr('qs.stop_villas', 'Changing one limit alone does not help. The plot is too small for these villas: try apartments, or check its size.') : tr('qs.stop_small', 'Changing one limit alone does not help. The plot may be too small for apartments: try villas, or check its size.'));
  pending = { q, options };
  stop(tr('qs.stop_title', 'Nothing fits these limits'), lines.map((l) => `<div style="margin-bottom:4px">${l}</div>`).join('') + (options.length ? `<button type="button" class="btn sm" id="qsAnyway">${tr('qs.anyway', 'Show them anyway')}</button>` : ''));
}

function finish({ q, options }) {
  const p = session.state().project, { kept, ...typed } = input;
  const record = { v: 1, input: typed, done: true, ring: ringKey(q.project.site.plot), applied: q.applied, limits: q.limits, made: options.length, meet: options.filter((o) => !blockingFails(o.D).length).length,
    used: Math.max(...options.map((o) => o.D.gfa)) / q.allowed, left: regionArea(buildable(q.project.site, q.project.brief).region), area: q.area, basements: options.some((o) => o.D.parking.basements > 0) };
  box.remove(); box = null;
  p.quickStart = record;
  session.apply(q, options);
  // villas are looked at first: the answer about money stays one press away in the bar below
  if (typed.build === 'villas') toast(tr('qs.villas_ready', 'Your villas are on the plot. Press Money to see what the land is worth.'), 6000); else session.money();
}

/** Shown on the Money screen under the answer: how many options there are and which figures still need the plot's papers. */
export function quickStartNote(project, meetNow = null) {
  const r = project.quickStart;
  if (!r?.done || !r.limits || !project.alternatives.some((a) => a.quick)) return '';
  const start = startingLimits(r.limits, r.input.area_unit, project), F = project.feasibility, lines = [];
  const size = (v) => (r.input.area_unit === 'sqft' ? `${N(v / SQFT)} ${tr('qs.sqft', 'sq ft')}` : `${N(v)} m²`);
  if (r.made < 3) lines.push(r.made === 1 ? tr('qs.only_one', 'Only 1 kind of building fits this plot and these limits.') : tr('qs.only_two', 'Only 2 kinds of building fit this plot and these limits.'));
  // counted on the designs as they are now, not as they were made
  if (meetNow != null ? meetNow < r.made : r.meet < r.made) lines.push(tr('qs.some_pass', 'Options that meet the plot limits and the escape rules: {n} of {of}. The list below says what fails in each.', { n: meetNow ?? r.meet, of: r.made }));
  const g = r.limits.gfa;
  if (g?.bua) lines.push(g.shareTyped ? tr('qs.bua_used_typed', 'Your {bua} of built-up area is taken as {gfa} of GFA ({n}%, your figure).', { bua: size(g.bua), gfa: size(g.value), n: N(100 * g.share) })
    : tr('qs.bua_used', 'Your {bua} of built-up area is taken as {gfa} of GFA ({n}%). That is a concept assumption about parking and balconies.', { bua: size(g.bua), gfa: size(g.value), n: N(100 * g.share) }));
  if (r.used < 0.9 && (r.limits.far.source !== 'start' || r.limits.gfa.source !== 'start')) lines.push(tr('qs.used', 'The largest option uses {n}% of the floor area allowed. The setbacks leave {left} of the {plot} plot to build on.', { n: N(r.used * 100), left: size(r.left), plot: size(r.area) }));
  const noSale = !(F.sale_price > 0) && !Object.keys(F.sale_rates || {}).length, noCost = !(F.build_cost > 0) && !elementRates(project).used;
  if (project.feasibility.appraisal?.mode !== 'rent' && (noSale || noCost)) lines.push(`<b>${noSale && noCost ? tr('qs.add_both', 'Add your sale price and construction cost under Prices to see the money.') : noSale ? tr('qs.add_sale', 'Add your sale price under Prices to see the money.') : tr('qs.add_cost', 'Add your construction cost under Prices to see the money.')}</b>`);
  if (start.length) lines.push(tr('qs.check_limits', "Starting values, not from the plot's papers: {list}. Check them before you rely on this.", { list: listed(start.map(([n, v]) => `${H(n)} ${ltr(H(v))}`)) }));
  if (!noCost && !elementRates(project).used && r.basements && F.basement_cost === newProject().feasibility.basement_cost) lines.push(tr('qs.basement', 'Basements are priced at a starting value of AED {n} per m². Change it in the brief.', { n: N(F.basement_cost) }));
  return `<div class="qs-result" id="qsResult">${lines.map((l) => `<p>${l}</p>`).join('')}<button type="button" class="btn sm" data-open-quick>${tr('qs.change', 'Change the plot or limits')}</button></div>`;
}
