// Requirements in plain words -> massing. "12 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA."
// The text is read on this computer by fixed rules (no AI service, nothing leaves the machine): every value that was
// understood is listed for the user before anything is built, and words that were not understood are listed too.
// The massing itself comes from the same typology generator as the one-click options (generate.js).
import * as P from './poly.js';
import { TYPOLOGIES, buildTypology } from './generate.js';

const SQFT = 0.092903;
const WORDS = { one: 1, two: 2, twin: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const NUM = String.raw`(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|million|m(?=\s*(?:sq|m2|m²|ft|gfa)))?`;
const num = (s, mult) => {
  const v = parseFloat(String(s).replace(/,/g, ''));
  const m = !mult ? 1 : /^k|thousand/i.test(mult) ? 1e3 : 1e6;
  return v * m;
};
const FLOOR = String.raw`(?:floors?|storeys?|stories|story|levels?|flrs?)`;
const TYPE_WORDS = [
  ['podium_towers', /\bpodium\b[^.;]*\btowers?\b|\btowers?\b[^.;]*\bpodium\b|\btwin towers?\b|\b(?:2|3) towers\b/],
  ['point_tower', /\b(?:point |single |one |1 |a )?(?:tower|high[- ]?rise|skyscraper)\b/],
  ['courtyard', /\bcourtyard\b|\bperimeter block\b|\bcourt block\b/],
  ['u_block', /\bu[- ]?(?:shaped?|block|form)\b/],
  ['l_block', /\bl[- ]?(?:shaped?|block|form)\b/],
  ['slabs', /\bslabs?\b|\bbars?\b|\bparallel (?:blocks|buildings)\b|\blinear blocks?\b|\brows? of (?:blocks|buildings)\b/],
];
const USE_WORDS = [
  ['residential', /\bresidential\b|\bapartments?\b|\bflats?\b|\bhousing\b|\bhomes\b/],
  ['office', /\boffices?\b|\bcommercial\b|\bworkspace\b/],
  ['retail', /\bretail\b|\bshops?\b|\bf&b\b|\bshowrooms?\b/],
  ['hotel', /\bhotel\b|\bhospitality\b/],
];
const typeName = (k) => TYPOLOGIES.find(([id]) => id === k)?.[1] || k;
const fmt = (v) => Math.round(v).toLocaleString('en-US');

/**
 * Read the requirement text. Returns
 *   { brief: {changed brief fields}, typology, use, floors, floorsExact, understood: [[label, value]], notUnderstood: [text], assumptions: [text] }
 * `brief` is the project brief (for defaults); `units` is the project unit settings (for "200 apartments").
 */
export function parseRequirements(text, brief = {}, units = null) {
  const raw = String(text || '');
  let t = ' ' + raw.toLowerCase().replace(/ /g, ' ').replace(/m\s*\^?2\b/g, 'm2').replace(/sq\.?\s*m(?:et(?:er|re)s?)?\b|sqm\b|square met(?:er|re)s?/g, 'm2')
    .replace(/sq\.?\s*f(?:ee|oo)?t\.?|sqft\b|square f(?:ee|oo)t|ft2\b|ft²/g, 'sqft').replace(/m²/g, 'm2') + ' ';
  t = t.replace(/\b([a-z]+)\b/g, (w) => (WORDS[w] != null && w !== 'one' ? String(WORDS[w]) : w));
  const used = Array(t.length).fill(false);
  const out = { brief: {}, typology: null, use: null, floors: null, floorsExact: false, understood: [], notUnderstood: [], assumptions: [] };
  const take = (re, fn) => {
    const r = new RegExp(re.source ?? re, 'g');
    let m, hit = false;
    while ((m = r.exec(t))) {
      if (used.slice(m.index, m.index + m[0].length).some(Boolean)) continue;
      if (fn(m) === false) continue;
      for (let i = m.index; i < m.index + m[0].length; i++) used[i] = true;
      hit = true;
    }
    return hit;
  };
  const set = (k, v, label, shown) => { out.brief[k] = v; out.understood.push([label, shown]); };

  // podium: "no podium", "2 storey podium", "podium of 3 floors"
  take(/\b(?:no|without(?: a)?) podium\b/, () => set('podium_floors', 0, 'Podium', 'none'));
  take(new RegExp(String.raw`(\d+)[- ]?${FLOOR}\s+(?:retail |commercial |parking )?podium|podium\s+(?:of\s+)?(\d+)\s*${FLOOR}`), (m) => {
    const n = +(m[1] || m[2]); if (!(n >= 1 && n <= 10)) return false;
    set('podium_floors', n, 'Podium', `${n} storey${n > 1 ? 's' : ''}`);
  });
  // floors: "G+12" (ground + 12 = 13 storeys), "max 20 floors", "12 floors"
  take(/\bg\s*\+\s*(\d+)\b/, (m) => { out.floors = +m[1] + 1; out.floorsExact = true; out.understood.push(['Storeys', `${out.floors} (G+${m[1]})`]); });
  take(new RegExp(String.raw`(max(?:imum)?|up to|not more than|no more than|under|below|at most)\s*(?:of\s*)?(\d+)[- ]?${FLOOR}`), (m) => {
    if (!(+m[2] >= 1 && +m[2] <= 200)) return false;
    out.floors = +m[2]; out.floorsExact = false; out.understood.push(['Storeys', `up to ${m[2]}`]);
  });
  take(new RegExp(String.raw`(\d+)[- ]?${FLOOR}`), (m) => {
    if (!(+m[1] >= 1 && +m[1] <= 200) || out.floors != null) return false;
    out.floors = +m[1]; out.floorsExact = true; out.understood.push(['Storeys', m[1]]);
  });
  // FAR, coverage, height, floor height, setbacks
  take(/\b(?:far|fsi|plot ratio|floor area ratio)\s*(?:of|is|=|:|max(?:imum)?)?\s*(\d+(?:\.\d+)?)\b|(\d+(?:\.\d+)?)\s*(?:far|fsi)\b/, (m) => {
    const v = +(m[1] || m[2]); if (!(v > 0 && v <= 30)) return false; set('max_far', v, 'Max FAR', String(v));
  });
  take(/(\d+(?:\.\d+)?)\s*%\s*(?:site |plot |ground |max(?:imum)? )*coverage|coverage\s*(?:of|is|=|:|max(?:imum)?|up to)*\s*(\d+(?:\.\d+)?)\s*%/, (m) => {
    const v = +(m[1] || m[2]); if (!(v > 0 && v <= 100)) return false; set('max_coverage', v, 'Max site coverage', `${v}%`);
  });
  take(/floor(?:[- ]to[- ]floor)?\s*height\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*m\b|(\d\.\d+)\s*m\s*floor(?:[- ]to[- ]floor)?(?:\s*height)?/, (m) => {
    const v = +(m[1] || m[2]); if (!(v >= 2.4 && v <= 8)) return false; set('typical_ftf', v, 'Floor height', `${v} m`);
  });
  take(/(?:max(?:imum)?\s*)?height\s*(?:limit|of|is|=|:|max(?:imum)?|up to|under|below)*\s*(\d+(?:\.\d+)?)\s*m\b|(\d+(?:\.\d+)?)\s*m(?:et(?:er|re)s?)?\s*(?:high|tall|height|max(?:imum)? height)/, (m) => {
    const v = +(m[1] || m[2]); if (!(v >= 3 && v <= 1000)) return false; set('max_height', v, 'Max height', `${v} m`);
  });
  take(/(front|side|rear|back)?\s*setbacks?\s*(?:of|is|=|:)?\s*(\d+(?:\.\d+)?)\s*m\b|(\d+(?:\.\d+)?)\s*m\s*(front|side|rear|back)?\s*setbacks?/, (m) => {
    const v = +(m[2] || m[3]), side = (m[1] || m[4] || '').replace('back', 'rear'); if (!(v >= 0 && v <= 100)) return false;
    if (side) set(`setback_${side}`, v, `Setback, ${side}`, `${v} m`);
    else { out.brief.setback_front = out.brief.setback_side = out.brief.setback_rear = v; out.understood.push(['Setbacks, all sides', `${v} m`]); }
  });
  // tower floor plate: "900 m2 floor plate"
  take(new RegExp(String.raw`${NUM}\s*(m2|sqft)\s*(?:tower\s*)?floor\s*plates?|floor\s*plates?\s*(?:of|is|=|:)?\s*${NUM}\s*(m2|sqft)`), (m) => {
    const v = m[1] ? num(m[1], m[2]) * (m[3] === 'sqft' ? SQFT : 1) : num(m[4], m[5]) * (m[6] === 'sqft' ? SQFT : 1);
    if (!(v >= 150 && v <= 6000)) return false; set('tower_floorplate', Math.round(v), 'Tower floor plate', `${fmt(v)} m²`);
  });
  // plot size is taken from the drawn plot, never from the text
  take(new RegExp(String.raw`(?:plot|site|land)\s*(?:area|size)?\s*(?:of|is|=|:)?\s*${NUM}\s*(?:m2|sqft)|${NUM}\s*(?:m2|sqft)\s*(?:plot|site|land)`), () => {
    out.assumptions.push('The plot size comes from the plot you drew, not from the text.');
  });
  // GFA: "30,000 m2", "GFA 30000", "250,000 sqft built-up area"
  take(new RegExp(String.raw`(?:gfa|bua|built[- ]?up(?: area)?|gross floor area|floor area|area)\s*(?:of|is|=|:|about|around|approx\.?|target)*\s*${NUM}\s*(m2|sqft)?|${NUM}\s*(m2|sqft)(?:\s*(?:of\s*)?(?:gfa|bua|built[- ]?up(?: area)?|gross floor area|floor area))?`), (m) => {
    const v = m[1] ? num(m[1], m[2]) * (m[3] === 'sqft' ? SQFT : 1) : num(m[4], m[5]) * (m[6] === 'sqft' ? SQFT : 1);
    if (!(v >= 200 && v <= 5e6) || out.brief.target_gfa != null) return false;
    const ft = (m[3] || m[6]) === 'sqft';
    set('target_gfa', Math.round(v), 'Target GFA', `${fmt(v)} m²${ft ? ' (converted from sq ft)' : ''}`);
  });
  // homes: "200 apartments" -> GFA from the project's own unit mix
  take(/(\d[\d,]*)\s*(?:apartments?|units|flats|homes|dwellings)\b/, (m) => {
    const n = num(m[1]); if (!(n >= 1 && n <= 20000)) return false;
    out.homes = n;
    const mix = Object.values(units?.mix || {}).filter((u) => u.share > 0 && u.area > 0);
    const share = mix.reduce((s, u) => s + u.share, 0);
    if (out.brief.target_gfa == null && share > 0) {
      const avg = mix.reduce((s, u) => s + u.share * u.area, 0) / share, gfa = Math.round((n * avg) / 0.8 / 100) * 100;
      out.brief.target_gfa = gfa;
      out.understood.push(['Homes', `${fmt(n)} → target GFA ${fmt(gfa)} m²`]);
      out.assumptions.push(`${fmt(n)} homes × ${Math.round(avg)} m² average home (your unit mix) ÷ 80% net-to-gross = ${fmt(gfa)} m² GFA. The 80% is an assumption: set the target GFA yourself to override it.`);
    } else out.understood.push(['Homes', fmt(n)]);
  });
  // uses, with or without a share: "70% residential", "retail podium", "no retail"
  const shares = {};
  let noRetail = false;
  take(/\b(?:no|without) (?:retail|shops?)\b/, () => { noRetail = true; });
  take(/(\d+(?:\.\d+)?)\s*%\s*(?:of\s*)?(residential|apartments?|flats?|housing|offices?|commercial|retail|shops?|hotel)/, (m) => {
    const u = USE_WORDS.find(([, re]) => re.test(m[2]))?.[0]; if (!u || !(+m[1] <= 100)) return false; shares[u] = +m[1];
  });
  const mentioned = [];
  for (const [u, re] of USE_WORDS) { if (re.test(t) && !(u === 'retail' && noRetail)) mentioned.push(u); take(re, () => {}); }
  for (const u of Object.keys(shares)) if (!mentioned.includes(u)) mentioned.push(u);
  if (mentioned.length || noRetail) {
    const main = ['hotel', 'office', 'residential'].filter((u) => mentioned.includes(u)).sort((a, b) => (shares[b] ?? -1) - (shares[a] ?? -1));
    let retail = noRetail ? 0 : shares.retail ?? (mentioned.includes('retail') ? (main.length ? 15 : 100) : main.length ? 0 : null);
    if (retail != null) {
      const rest = 100 - retail;
      let office = shares.office ?? (main[0] === 'office' && main.length === 1 ? rest : 0);
      if (mentioned.includes('office') && shares.office == null && main.length > 1) office = Math.round(rest / main.length);
      office = Math.min(office, rest);
      Object.assign(out.brief, { retail_share: retail, office_share: office, res_share: Math.max(0, rest - office) });
      if (mentioned.includes('hotel')) out.use = 'hotel';
      const parts = [[out.use === 'hotel' ? 'hotel' : 'residential', out.brief.res_share], ['office', office], ['retail', retail]].filter(([, v]) => v > 0);
      out.understood.push(['Uses', parts.map(([u, v]) => `${u} ${v}%`).join(', ')]);
      if (mentioned.includes('retail') && shares.retail == null && main.length) out.assumptions.push('Retail share set to 15% of the GFA (no figure was given).');
      if (mentioned.includes('hotel') && mentioned.includes('residential')) out.assumptions.push('Hotel and residential are drawn as one use (hotel); split the building afterwards if they need separate floors.');
      if (retail > 0 && main.length && out.brief.podium_floors == null && !(brief.podium_floors > 0)) { out.brief.podium_floors = 1; out.assumptions.push('A one-storey podium was added for the retail.'); }
    }
  }
  // building form
  for (const [k, re] of TYPE_WORDS) if (!out.typology && take(re, () => {})) out.typology = k;
  if (out.typology === 'point_tower' && /\bpodium\b/.test(t) && out.brief.podium_floors !== 0) out.typology = 'podium_towers';
  if (out.typology) out.understood.unshift(['Building form', typeName(out.typology)]);
  take(/\bpodium\b|\bmixed[- ]use\b|\bbuildings?\b|\bblocks?\b|\bdevelopment\b|\bproject\b|\bmassing\b|\bscheme\b/, () => {});
  // storeys -> brief limits
  if (out.floors != null) {
    out.brief.max_floors = out.floors;
    const ftf = out.brief.typical_ftf ?? brief.typical_ftf ?? 3.2, pf = out.brief.podium_floors ?? brief.podium_floors ?? 0, pftf = brief.podium_ftf ?? 4.5;
    const need = Math.ceil(pf * pftf + Math.max(0, out.floors - pf) * ftf + 1);
    if (out.brief.max_height == null && need > (brief.max_height ?? 0)) { out.brief.max_height = need; out.assumptions.push(`Max height raised to ${need} m so ${out.floors} storeys fit.`); }
  }
  // what was left over
  const FILLER = /\b(?:i|we|want|need|would|like|please|create|make|design|generate|build|give|me|us|a|an|the|with|and|of|on|in|for|to|at|is|are|it|that|this|my|our|have|has|should|be|will|total|about|around|approx|approximately|each|per|new|some|only|also|plus|above|top|over|ground|floor|use|uses|type|area|size|max|maximum|minimum|min|up|high|tall|large|big|small|m|m2|sqft)\b/g;
  let rest = '';
  for (let i = 0; i < t.length; i++) rest += used[i] ? '|' : t[i];
  out.notUnderstood = rest.split(/[|,.;\n]+/).map((s) => s.replace(FILLER, ' ').replace(/[^a-z0-9%+ ]/g, ' ').replace(/\s+/g, ' ').trim()).filter((s) => s.length > 2 && /[a-z]{3}|\d/.test(s));
  out.empty = !out.understood.length;
  return out;
}

const upperFloors = (masses) => {
  // storeys of the tallest stack: highest top level counted in floors
  let best = 0;
  for (const m of masses) {
    const below = masses.filter((o) => o !== m && (o.base || 0) < (m.base || 0) - 0.01 && P.regionArea(P.intersect(o.shapes, m.shapes)) > 1).reduce((s, o) => Math.max(s, o.floors), 0);
    best = Math.max(best, below + m.floors);
  }
  return best;
};
const gfaOf = (masses) => masses.reduce((s, m) => s + P.regionArea(m.shapes) * m.floors, 0);

/**
 * Build the massing for parsed requirements.
 * ctx: {B (buildable region), plotArea, brief}. Returns {kind, name, masses, notes, brief (merged), gfa, storeys, coverage, far}.
 */
export function massingFromRequirements(req, ctx) {
  const brief = { ...ctx.brief, ...req.brief };
  const notes = [];
  // no GFA given but storeys given: build to the storeys, as large as the limits allow
  const gfaGiven = req.brief.target_gfa != null;
  if (!gfaGiven && req.floors != null) brief.target_gfa = brief.max_far * ctx.plotArea;
  if (!(P.regionArea(ctx.B || []) > 4)) return { kind: req.typology, name: req.typology ? typeName(req.typology) : '', masses: [], brief, notes: ['Nothing could be built: no buildable area is left on the plot after the setbacks.'], ok: false };
  // a form asked for by name is kept with thinner wings (homes about 5 m deep) before it is given up
  const wing = req.typology ? { minWing: 12 } : {};
  const tryKind = (kind) => {
    let b = { ...brief }, res = buildTypology(kind, { ...ctx, ...wing, brief: b });
    // exact storeys asked for: slim the footprint until the building reaches that many storeys within the GFA
    if (req.floors != null && req.floorsExact) {
      let slim = 0.9;
      for (let i = 0; i < 40 && res.masses.length && upperFloors(res.masses) !== req.floors; i++) {
        const was = b, have = upperFloors(res.masses), capped = res.notes.some((n) => n.includes('Height limit'));
        // the generator reserves the podium storeys even where only one retail floor is drawn: give those back
        if (have > req.floors) b = { ...b, max_floors: b.max_floors - (have - req.floors) };
        else if (capped && b.max_floors < req.floors + (b.podium_floors || 0)) b = { ...b, max_floors: b.max_floors + (req.floors - have) };
        else if (capped) break;
        else b = { ...b, max_coverage: b.max_coverage * slim, tower_floorplate: Math.max(300, b.tower_floorplate * slim) };
        const next = buildTypology(kind, { ...ctx, ...wing, brief: b });
        // a block too slim to stay open round its court: go back and slim it in smaller steps
        if (!next.masses.length && slim < 0.98) { slim = 1 - (1 - slim) / 2; b = was; continue; }
        if (!next.masses.length) break;
        res = next;
      }
    }
    const masses = res.masses.map((m) => (req.use && m.use === 'residential' ? { ...m, use: req.use } : m));
    return { kind, name: typeName(kind), masses, notes: [...res.notes], gfa: gfaOf(masses), storeys: masses.length ? upperFloors(masses) : 0 };
  };
  let pick;
  if (req.typology) pick = tryKind(req.typology);
  else {
    // no form named: the one that lands closest to the storeys and GFA asked for
    const all = TYPOLOGIES.map(([k]) => tryKind(k)).filter((o) => o.masses.length);
    const score = (o) => Math.abs(o.gfa - brief.target_gfa) / Math.max(1, brief.target_gfa) + (req.floors != null && req.floorsExact ? Math.abs(o.storeys - req.floors) / req.floors : 0) + o.notes.length * 0.05;
    pick = all.sort((a, b) => score(a) - score(b))[0] || tryKind('courtyard');
    if (pick.masses.length) notes.push(`No building form was named: “${pick.name}” fits these figures best. Name a form (tower, courtyard, U-block, L-block, slabs, podium and towers) to choose another.`);
  }
  if (!pick.masses.length) return { ...pick, brief, notes: [...pick.notes, ...notes, 'Nothing could be built with these figures on this plot.'], ok: false };
  const ground = P.regionArea(P.union(...pick.masses.filter((m) => !(m.base > 0.01)).map((m) => m.shapes)));
  const out = { ...pick, brief, notes: [...pick.notes, ...notes], coverage: ctx.plotArea ? (100 * ground) / ctx.plotArea : 0, far: ctx.plotArea ? pick.gfa / ctx.plotArea : 0, ok: true };
  if (req.floors != null && req.floorsExact && out.storeys !== req.floors) out.notes.push(`${req.floors} storeys were asked for; ${out.storeys} could be built within the limits (FAR ${brief.max_far}, coverage ${Math.round(brief.max_coverage)}%, height ${brief.max_height} m).`);
  if (gfaGiven && out.gfa < req.brief.target_gfa * 0.95) out.notes.push(`Target GFA ${fmt(req.brief.target_gfa)} m² was asked for; ${fmt(out.gfa)} m² fits within the limits.`);
  if (!gfaGiven && req.floors != null) out.notes.push('No GFA was given: the building is as large as the plot limits allow at this number of storeys.');
  out.notes = [...new Set(out.notes)];
  return out;
}
