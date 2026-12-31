// Facts about a design that more than one screen and the client report say in the same way: where the limits come from, what
// limits the design, how the parking is counted, what the basement takes, the area of the shops, and how many buildings there are.
// say(key, english, vars) translates; without it the text is English (the PDF).
import * as P from './poly.js';
import { newProject, massTop, UNIT_TYPES, HOME_BAYS } from './model.js';
import { FEASIBILITY_DEFAULTS, computeRevenue, elementRates } from './feasibility.js';

const inEnglish = (key, english, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v)), english);
const n0 = (v, d = 0) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const trim = (v, d = 2) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d });
let starting = null;
const start = () => (starting ??= newProject());

// quick start's name of each limit
const QUICK = { max_far: 'far', target_gfa: 'gfa', max_floors: 'floors', max_height: 'height', max_coverage: 'coverage', setback_front: 'front', setback_side: 'side', setback_rear: 'rear' };
/**
 * 'entered' (typed, read from a plan or imported) or 'assumed' (the app's own starting value, or worked out from one). A value
 * that quick start filled in stays assumed until it is changed; without quick start, one still equal to the starting value is.
 */
export function limitSource(project, field) {
  const v = Number(project?.brief?.[field]), q = project?.quickStart?.limits?.[QUICK[field]];
  if (q && Math.abs(v - q.value) < 1e-3) return q.source === 'start' ? 'assumed' : 'entered';
  if (q && field === 'max_far' && project.quickStart.limits.gfa?.source !== 'start') return 'entered';       // the lower of FAR and floor area counts
  return Math.abs(v - Number(start().brief[field])) < 1e-9 ? 'assumed' : 'entered';
}
const limitList = (say) => [
  ['max_far', say('facts.far', 'FAR'), (v) => trim(v)], ['max_coverage', say('facts.coverage', 'ground covered'), (v) => `${trim(v)}%`],
  ['max_height', say('facts.height', 'height'), (v) => say('facts.m', '{n} m', { n: trim(v, 1) })], ['max_floors', say('facts.floors', 'floors'), (v) => trim(v)],
  ['setback_front', say('facts.front', 'front setback'), (v) => say('facts.m', '{n} m', { n: trim(v, 1) })], ['setback_side', say('facts.side', 'side setback'), (v) => say('facts.m', '{n} m', { n: trim(v, 1) })], ['setback_rear', say('facts.rear', 'rear setback'), (v) => say('facts.m', '{n} m', { n: trim(v, 1) })],
];
/** The planning limits in words, those that were entered apart from those the app assumed. */
export function limitsInWords(project, say = inEnglish) {
  const out = { entered: [], assumed: [] };
  for (const [k, name, show] of limitList(say)) if (Number.isFinite(Number(project?.brief?.[k]))) out[limitSource(project, k)].push(`${name} ${show(project.brief[k])}`);
  return out;
}

/**
 * The limit that stops the design from growing: the one it uses most of, when that is at least 97%.
 * { key, over, assumed, used, text }
 */
export function limitedBy(project, D, say = inEnglish) {
  const b = project?.brief || {}, rows = [
    { key: 'max_far', used: D.far, max: b.max_far, name: say('facts.far', 'FAR'), show: (v) => trim(v) },
    { key: 'max_height', used: D.height, max: b.max_height, name: say('facts.height', 'height'), show: (v) => say('facts.m', '{n} m', { n: trim(v, 1) }) },
    { key: 'max_floors', used: D.storeys, max: b.max_floors, name: say('facts.floors', 'floors'), show: (v) => trim(v) },
    { key: 'max_coverage', used: D.coverage, max: b.max_coverage, name: say('facts.coverage', 'ground covered'), show: (v) => `${trim(v, 1)}%` },
  ].filter((r) => r.max > 0 && Number.isFinite(r.used)).map((r) => ({ ...r, share: r.used / r.max, assumed: limitSource(project, r.key) === 'assumed' }));
  if (!rows.length || !D.masses?.length) return null;
  const use = (r) => `${r.name} ${say('facts.of', '{a} of {b}', { a: r.show(r.used), b: r.show(r.max) })}`;
  // close to the limit but not at it: both figures, so that a plot that grew does not read as used up
  const full = (r) => `${r.share < 0.985 ? use(r) : `${r.name} ${r.show(r.max)}`}${r.assumed ? ` (${say('facts.assumed', 'assumed')})` : ''}`;
  const over = rows.filter((r) => r.share > 1 + 1e-4), at = rows.filter((r) => r.share >= 0.97 && r.share <= 1 + 1e-4).sort((p, q) => q.share - p.share), room = rows.filter((r) => r.share < 0.97);
  if (over.length) return { key: over[0].key, over: true, assumed: over[0].assumed, text: say('facts.over', 'Over the limit: {list}.', { list: over.map((r) => `${use(r)}${r.assumed ? ` (${say('facts.assumed', 'assumed')})` : ''}`).join(', ') }) };
  // the height or the floors can stop the design although some of it is left: no further floor fits
  const tall = (D.masses || []).reduce((t, x) => (!t || x.top > t.top ? x : t), null), more = tall?.m?.ftf || b.typical_ftf;
  if (!at.length) for (const r of rows) if ((r.key === 'max_height' && more > 0 && D.height + more > r.max + 1e-6) || (r.key === 'max_floors' && D.storeys + 1 > r.max)) {
    return { key: r.key, over: false, assumed: r.assumed, text: say('facts.no_floor_more', 'Limited by the {what}: no further floor fits. {list}.', { what: r.name, list: rows.map(use).join(', ') }) };
  }
  if (!at.length) return { key: null, over: false, assumed: false, text: say('facts.no_limit', 'No planning limit is reached: {list}.', { list: rows.map(use).join(', ') }) };
  const free = room.find((r) => r.key === 'max_height') || room[0];
  return { key: at[0].key, over: false, assumed: at.some((r) => r.assumed), text: free
    ? say('facts.limited_not', 'Limited by {what}, not by {other}.', { what: at.map(full).join(', '), other: use(free) })
    : say('facts.limited', 'Limited by {what}.', { what: at.map(full).join(', ') }) };
}

/** What the basement takes: whole levels are built and priced, however many bays are needed. null without a basement. */
export function basementFacts(project, D) {
  const pk = D?.parking, levels = pk?.basements;
  if (!(levels > 0) || !Number.isFinite(levels) || !pk.layout?.region) return null;
  const area = D.feasibility?.basementArea ?? levels * P.regionArea(pk.layout.region), rate = Number({ ...FEASIBILITY_DEFAULTS, ...project.feasibility }.basement_cost);
  return { levels, area, extra: pk.provided - pk.required, own: !!project.parking?.basement_boundary?.length, cost: elementRates(project).used || !(rate >= 0) ? null : area * rate, perLevel: pk.perLevel,
    large: pk.provided - pk.required > Math.max(20, 0.25 * pk.required) };
}
export function basementText(project, D, say = inEnglish, { money = true } = {}) {
  const b = basementFacts(project, D); if (!b) return '';
  const where = b.own ? (b.levels === 1 ? say('facts.base_own1', 'Basement: 1 level inside the outline you set') : say('facts.base_own', 'Basement: {n} levels inside the outline you set', { n: b.levels }))
    : b.levels === 1 ? say('facts.base_1', 'Basement: 1 level over the whole plot') : say('facts.base_n', 'Basement: {n} levels over the whole plot', { n: b.levels });
  return `${where}, ${say('facts.m2', '{n} m²', { n: n0(b.area) })}${b.cost === null || !money ? '' : `, ${b.cost >= 1e6 ? say('facts.aed_m', 'AED {n} M', { n: n0(b.cost / 1e6, 1) }) : say('facts.aed', 'AED {n}', { n: n0(b.cost) })}`}; ${b.extra > 0 ? say('facts.base_more', '{n} bays more than required', { n: n0(b.extra) }) : say('facts.base_just', 'no bays to spare')}.`;
}

/**
 * The bays required, one row for each kind: { rows: [{ key, label, amount, rate, bays, source }], sum, required }.
 * The same arithmetic as metrics.js: homes with their visitors, then floor area, then hotel rooms, rounded up at the end.
 */
export function parkingSum(project, D, say = inEnglish, unitName = (label) => label) {
  const pk = project.parking || {}, first = start().parking, rows = [];
  const source = (k, rate) => (Number(rate) === Number(first[k]) ? say('facts.start_rate', 'starting value of the app') : say('facts.own_rate', 'entered in the brief'));
  let homes = 0;
  for (const [k, n] of Object.entries(D.mix || {})) {
    if (!n) continue;
    const given = k in pk && pk[k] != null && Number.isFinite(+pk[k]), rate = given ? Number(pk[k]) : HOME_BAYS[k] ?? 1;
    homes += n * rate;
    rows.push({ key: k, label: unitName(UNIT_TYPES.find((t) => t.key === k)?.label || k), amount: say('facts.n_homes', '{n} homes', { n: n0(n) }), rate: say('facts.per_home', '{r} per home', { r: trim(rate) }), bays: n * rate, source: source(k, rate) });
  }
  if (homes && pk.visitor_pct) rows.push({ key: 'visitors', label: say('facts.visitors', 'Visitors'), amount: say('facts.n_bays', '{n} bays', { n: trim(homes) }), rate: `${trim(pk.visitor_pct)}%`, bays: (homes * pk.visitor_pct) / 100, source: source('visitor_pct', pk.visitor_pct) });
  for (const [use, k, label] of [['office', 'office_m2_per_bay', say('facts.offices', 'Offices')], ['retail', 'retail_m2_per_bay', say('facts.shops', 'Shops')]]) {
    const a = D.gfaByUse?.[use] || 0; if (!a || !pk[k]) continue;
    rows.push({ key: use, label, amount: say('facts.m2_gfa', '{n} m² GFA', { n: n0(a) }), rate: say('facts.per_m2', '1 per {r} m²', { r: trim(pk[k]) }), bays: a / pk[k], source: source(k, pk[k]) });
  }
  if (D.keys && pk.hotel_keys_per_bay) rows.push({ key: 'hotel', label: say('facts.hotel', 'Hotel rooms'), amount: say('facts.n_rooms', '{n} rooms', { n: n0(D.keys) }), rate: say('facts.per_rooms', '1 per {r} rooms', { r: trim(pk.hotel_keys_per_bay) }), bays: D.keys / pk.hotel_keys_per_bay, source: source('hotel_keys_per_bay', pk.hotel_keys_per_bay) });
  return { rows, sum: rows.reduce((t, r) => t + r.bays, 0), required: D.parking.required };
}

/** Shops of a design: { gfa, net, floors, rate, basis, own } or null. `own` is false when the one price for everything is used for them. */
export function shopFacts(project, D) {
  const gfa = D?.gfaByUse?.retail || 0; if (!(gfa > 0)) return null;
  const floors = new Set((D.masses || []).flatMap((x) => (x.floorData || []).filter((f) => f.use === 'retail').map((f) => Math.round(f.base * 10)))), row = computeRevenue(project, D).breakdown.find((r) => r.key === 'retail');
  return { gfa, net: row?.area || 0, floors: floors.size, ground: floors.has(0), rate: row?.rate ?? null, basis: row?.basis ?? null, income: row?.amount ?? null, own: /unit-type/.test(row?.source || '') };
}
export function shopPriceText(project, D, say = inEnglish) {
  const s = shopFacts(project, D); if (!s) return '';
  if (s.rate === null) return say('facts.shop_none', 'No price is set for the shops, so there is no income figure.');
  const rate = `${say('facts.aed', 'AED {n}', { n: n0(s.rate) })} ${s.basis === 'per_unit' ? say('facts.a_unit', 'per unit') : say('facts.a_m2', 'per m² net')}`;
  return s.own ? say('facts.shop_own', 'The shops are priced at {rate}, their own price.', { rate }) : say('facts.shop_same', 'The shops are priced like the homes, at {rate}: no price of their own is entered.', { rate });
}

/**
 * The masses that make up each building: parts that stand on one another, are joined, or touch side by side are one building.
 * Houses (a villa or townhouse each) stay apart; the upper floors of a house belong to it.
 */
export function buildingsOf(masses) {
  const ms = (masses || []).map((x) => x.m || x).filter((m) => P.regionArea(m.shapes) > 0.5), root = ms.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const link = (a, c) => (a.buildingId && a.buildingId === c.buildingId) || a.homeOf === c.id || c.homeOf === a.id || [a.connectedTo, a.connected_to].includes(c.id) || [c.connectedTo, c.connected_to].includes(a.id);
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
    const a = ms[i], c = ms[j];
    if (find(i) === find(j)) continue;
    const joined = () => {
      if (link(a, c)) return true;
      const p = P.bbox(P.regionPts(a.shapes)), q = P.bbox(P.regionPts(c.shapes)), g = 0.05;
      if (p.x0 > q.x1 + g || q.x0 > p.x1 + g || p.y0 > q.y1 + g || q.y0 > p.y1 + g) return false;
      const low = Math.max(a.base || 0, c.base || 0), high = Math.min(massTop(a), massTop(c));
      if (Math.abs(high - low) < 0.06) return P.regionArea(P.intersect(a.shapes, c.shapes)) > 0.5;               // one on top of the other
      if (high < low || a.wholeHome || c.wholeHome) return false;
      return P.regionArea(P.intersect(a.shapes, c.shapes)) < 0.05 && P.regionArea(P.intersect(P.offset(a.shapes, g), c.shapes)) > g;   // wall to wall over at least a metre
    };
    if (joined()) root[find(j)] = find(i);
  }
  const by = new Map();
  ms.forEach((m, i) => { const k = find(i); by.set(k, [...(by.get(k) || []), m]); });
  return [...by.values()];
}

/**
 * Homes that came out clearly smaller or larger than the size asked for: a floor holds a whole number of homes, so on a small floor the
 * sizes move. [{ type, asked, built, n }] for types more than 10% off, and the words for the Money screen and the report ('' when none).
 */
export function sizesOff(project, D) {
  const sum = {};
  for (const x of D?.masses || []) { if (x.m.wholeHome || x.m.modulePlan) continue; for (const f of x.floorData || []) if (f.use === 'residential') for (const u of f.layout?.units || []) { const t = sum[u.type] ||= { n: 0, a: 0 }; t.n++; t.a += u.areas?.net ?? u.area ?? 0; } }
  return Object.entries(sum).map(([type, t]) => ({ type, n: t.n, built: t.a / t.n, asked: Number(project?.units?.mix?.[type]?.area) || 0 })).filter((r) => r.asked > 0 && Math.abs(r.built / r.asked - 1) > 0.1);
}
export function sizesOffText(project, D, say = inEnglish, label = (k) => k, area = (v) => `${Math.round(v)} m²`) {
  const list = sizesOff(project, D); if (!list.length) return '';
  return say('facts.sizes_off', 'Homes do not have the size you asked for: {list}. The number of homes and the income follow the built sizes.', { list: list.map((r) => say('facts.size_off', '{type} {built} instead of {asked}', { type: label(r.type), built: area(r.built), asked: area(r.asked) })).join(', ') });
}
