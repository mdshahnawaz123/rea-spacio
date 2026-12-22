// Floor plans from a written prompt, on the building outline you already have.
// "Mostly 2-bed with some studios, about 8 apartments per floor, 2 m corridor."
// The prompt is read by fixed rules on this computer and turned into plan settings (unit mix, sizes, depth, corridor).
// The layout engine (layout.js) then draws real plans inside the outline: homes, corridor and cores with measured
// areas. Several different plans are returned as options. Words that were not understood are listed, never guessed.
import * as P from './poly.js';
import { typicalLayout, carriedCores } from './metrics.js';
import { DETAIL_DEFAULTS } from './parametric.js';
import { UNIT_TYPES } from './model.js';
import { measureLayout, FIT_DEPTHS } from './floor-plan-fit.js';
import { roomsForLayout } from './apartment-rooms.js';

const TYPE_WORDS = [
  ['studio', String.raw`studios?`], ['b1', String.raw`(?:1|one)[- ]?bed(?:room)?s?|1br|1 ?bhk`], ['b2', String.raw`(?:2|two)[- ]?bed(?:room)?s?|2br|2 ?bhk`],
  ['b3', String.raw`(?:3|three)[- ]?bed(?:room)?s?|3br|3 ?bhk`], ['b4', String.raw`(?:4|four)[- ]?bed(?:room)?s?|4br|4 ?bhk`],
];
const label = (k) => UNIT_TYPES.find((t) => t.key === k)?.label || k;
const css = (k) => UNIT_TYPES.find((t) => t.key === k)?.css || '#e5e7eb';
const typeOf = (word) => TYPE_WORDS.find(([, re]) => new RegExp(`^(?:${re})$`).test(word))?.[0];
const ANY = TYPE_WORDS.map(([, re]) => re).join('|');

/**
 * Read the prompt. units: project.units (current mix, depth, corridor width).
 * Returns { mix (full unit mix to plan with), settings: {unit_depth?, corridor_w?}, homesPerFloor?, priority?,
 *           understood: [[label, value]], notUnderstood: [text], empty }
 */
export function parsePlanPrompt(text, units) {
  let t = ' ' + String(text || '').toLowerCase().replace(/m\s*\^?2\b|m²|sq\.?\s*m(?:et(?:er|re)s?)?\b|sqm\b/g, 'm2').replace(/\bbedrooms?\b/g, 'bed') + ' ';
  const used = Array(t.length).fill(false);
  const take = (src, fn) => { const r = new RegExp(src, 'g'); let m, hit = false; while ((m = r.exec(t))) { if (used.slice(m.index, m.index + m[0].length).some(Boolean) || fn(m) === false) continue; for (let i = m.index; i < m.index + m[0].length; i++) used[i] = true; hit = true; } return hit; };
  const out = { mix: JSON.parse(JSON.stringify(units.mix)), settings: {}, homesPerFloor: null, priority: null, understood: [], notUnderstood: [] };
  const shares = {}, sizes = {}, none = new Set(), mentioned = [];
  let mostly = null, only = false;

  // sizes: "2-bed 110 m2", "studios of 35 m2"
  take(String.raw`(${ANY})\s*(?:apartments?|units?|flats?)?\s*(?:of|at|about|around|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*m2`, (m) => { const k = typeOf(m[1]); if (!k || !(+m[2] >= 18 && +m[2] <= 400)) return false; sizes[k] = +m[2]; if (!mentioned.includes(k)) mentioned.push(k); });
  // shares: "60% 2-bed", "2-bed 60%"
  take(String.raw`(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s*)?(${ANY})|(${ANY})\s*(?:apartments?|units?|flats?)?\s*(?:at|=|:)?\s*(\d{1,3}(?:\.\d+)?)\s*%`, (m) => { const k = typeOf(m[2] || m[3]), v = +(m[1] || m[4]); if (!k || !(v >= 0 && v <= 100)) return false; shares[k] = v; if (!mentioned.includes(k)) mentioned.push(k); });
  // "no studios", "without 3-bed"
  take(String.raw`\b(?:no|without|exclude|excluding)\s+(${ANY})`, (m) => { const k = typeOf(m[1]); if (!k) return false; none.add(k); });
  // "mostly 2-bed", "mainly studios"
  take(String.raw`\b(?:mostly|mainly|majority(?: of)?|predominantly|primarily)\s+(${ANY})`, (m) => { const k = typeOf(m[1]); if (!k) return false; mostly = k; if (!mentioned.includes(k)) mentioned.push(k); });
  take(String.raw`\b(?:only|just)\s+(?=(?:${ANY}))`, () => { only = true; });
  // other type words: counted as wanted
  take(String.raw`\b(${ANY})\b`, (m) => { const k = typeOf(m[1]); if (!k) return false; if (!mentioned.includes(k)) mentioned.push(k); });
  // family / compact
  let lean = null;
  take(String.raw`\b(?:family|large|spacious|luxury)\s*(?:apartments?|units?|homes?|flats?)?\b`, () => { lean = 'large'; });
  take(String.raw`\b(?:small|compact|affordable|micro)\s*(?:apartments?|units?|homes?|flats?)?\b`, () => { lean = 'small'; });

  // build the mix
  const keys = UNIT_TYPES.map((u) => u.key);
  let mixChanged = false;
  for (const [k, a] of Object.entries(sizes)) { out.mix[k] = { ...out.mix[k], area: a }; delete out.mix[k].minArea; delete out.mix[k].maxArea; }
  if (Object.keys(shares).length) {
    const given = Object.values(shares).reduce((a, b) => a + b, 0), others = keys.filter((k) => shares[k] == null && !none.has(k) && (only ? false : out.mix[k].share > 0));
    const oldOthers = others.reduce((s, k) => s + out.mix[k].share, 0), rest = Math.max(0, 100 - given);
    for (const k of keys) out.mix[k] = { ...out.mix[k], share: shares[k] != null ? shares[k] : others.includes(k) && oldOthers > 0 ? (rest * out.mix[k].share) / oldOthers : 0 };
    mixChanged = true;
  } else if (mostly || only || (mentioned.length && !Object.keys(sizes).length) || (mentioned.length && only)) {
    // no figures: "mostly X" gives X 60% and the rest shared; a plain list shares equally
    const list = mentioned.filter((k) => !none.has(k));
    if (list.length) {
      const restKeys = list.filter((k) => k !== mostly);
      for (const k of keys) out.mix[k] = { ...out.mix[k], share: 0 };
      if (mostly) { out.mix[mostly].share = restKeys.length ? 60 : 100; for (const k of restKeys) out.mix[k].share = 40 / restKeys.length; }
      else for (const k of list) out.mix[k].share = 100 / list.length;
      if (mostly && !restKeys.length && !only) {
        // "mostly 2-bed" alone: keep the other current types for the remaining 40%
        const cur = keys.filter((k) => k !== mostly && units.mix[k].share > 0 && !none.has(k)), tot = cur.reduce((s, k) => s + units.mix[k].share, 0);
        if (tot > 0) { out.mix[mostly].share = 60; for (const k of cur) out.mix[k].share = (40 * units.mix[k].share) / tot; }
      }
      mixChanged = true;
    }
  }
  if (none.size) {
    const cut = [...none].filter((k) => out.mix[k].share > 0), keep = keys.filter((k) => !none.has(k) && out.mix[k].share > 0), tot = keep.reduce((s, k) => s + out.mix[k].share, 0);
    if (cut.length && tot > 0) { for (const k of cut) out.mix[k].share = 0; for (const k of keep) out.mix[k].share = (100 * out.mix[k].share) / tot; mixChanged = true; }
    else for (const k of none) out.mix[k].share = 0;
  }
  if (lean && !mixChanged) {
    // shift the current mix one step towards larger or smaller homes
    const w = lean === 'large' ? [0.4, 0.7, 1.2, 1.8, 1.8] : [1.8, 1.5, 0.8, 0.4, 0.2], raw = keys.map((k, i) => (units.mix[k].share || (lean === 'large' && k === 'b3' ? 10 : 0)) * w[i]), tot = raw.reduce((a, b) => a + b, 0);
    if (tot > 0) { keys.forEach((k, i) => (out.mix[k].share = (100 * raw[i]) / tot)); mixChanged = true; }
  }
  for (const k of keys) out.mix[k].share = Math.round(out.mix[k].share * 10) / 10;
  if (mixChanged) out.understood.push(['Unit mix', keys.filter((k) => out.mix[k].share > 0).map((k) => `${label(k)} ${Math.round(out.mix[k].share)}%`).join(', ')]);
  if (lean) out.understood.push(['Leaning', lean === 'large' ? 'larger, family homes' : 'smaller, compact homes']);
  for (const [k, a] of Object.entries(sizes)) out.understood.push([`${label(k)} size`, `${a} m²`]);

  // homes per floor, corridor, depth, priority
  take(String.raw`(?:about|around|approx\.?|approximately|~)?\s*(\d{1,3})\s*(?:apartments?|units?|homes?|flats?)\s*(?:per|a|each|on (?:each|every|the))\s*(?:typical\s*)?(?:floor|level|storey)`, (m) => { if (!(+m[1] >= 1 && +m[1] <= 200)) return false; out.homesPerFloor = +m[1]; out.understood.push(['Homes per floor', `about ${m[1]}`]); });
  take(String.raw`corridors?\s*(?:width)?\s*(?:of|is|=|:)?\s*(\d(?:\.\d+)?)\s*m\b|(\d(?:\.\d+)?)\s*m\s*(?:wide\s*)?corridors?`, (m) => { const v = +(m[1] || m[2]); if (!(v >= 1 && v <= 4)) return false; out.settings.corridor_w = v; out.understood.push(['Corridor width', `${v} m`]); });
  take(String.raw`(?:unit|home|apartment)?\s*depth\s*(?:of|is|=|:)?\s*(\d{1,2}(?:\.\d+)?)\s*m\b|(\d{1,2}(?:\.\d+)?)\s*m\s*deep`, (m) => { const v = +(m[1] || m[2]); if (!(v >= 4.5 && v <= 14)) return false; out.settings.unit_depth = v; out.understood.push(['Home depth', `${v} m`]); });
  take(String.raw`\b(?:max(?:imi[sz]e|imum)?|most|as many)\s*(?:number of\s*)?(?:apartments?|units?|homes?|flats?)(?:\s*as possible)?\b`, () => { out.priority = 'homes'; out.understood.push(['Priority', 'most homes']); });
  take(String.raw`\b(?:max(?:imi[sz]e|imum)?|best|high(?:est)?)\s*(?:net[- ]to[- ]gross\s*)?efficien(?:cy|t)\b|\befficient\b`, () => { out.priority = 'efficiency'; out.understood.push(['Priority', 'best efficiency']); });
  take(String.raw`\b(?:good|best|more|max(?:imum)?)\s*(?:natural\s*)?(?:day)?light\b|\bshallow\s*(?:plan|units?|homes?)?\b`, () => { out.priority = 'daylight'; out.understood.push(['Priority', 'shallow homes for daylight']); });
  take(String.raw`\b(?:floor ?plans?|layouts?|typical floor|residential|apartments?|units?|homes?|flats?|building|options?|mix)\b`, () => {});

  const FILLER = /\b(?:i|we|want|need|would|like|please|create|make|design|generate|give|me|us|a|an|the|with|and|of|on|in|for|to|at|is|are|it|that|this|my|our|have|should|be|some|few|also|plus|rest|others?|per|each|about|around|m|m2|bed|wide|size|sized|type|types)\b/g;
  let rest = '';
  for (let i = 0; i < t.length; i++) rest += used[i] ? '|' : t[i];
  out.notUnderstood = rest.split(/[|,.;\n]+/).map((s) => s.replace(FILLER, ' ').replace(/[^a-z0-9%+ ]/g, ' ').replace(/\s+/g, ' ').trim()).filter((s) => s.length > 2 && /[a-z]{3}|\d/.test(s));
  out.mixChanged = mixChanged || Object.keys(sizes).length > 0;
  out.empty = !out.understood.length;
  return out;
}

const withPlan = (m, planFit) => ({ ...m, planFit: { ...(m.planFit || {}), ...planFit }, details: { ...(m.details || { ...DETAIL_DEFAULTS, ground_height: m.ftf }), spaces: true } });

/**
 * Plan options for one residential building from a parsed prompt (or with no prompt: req = null).
 * Returns { options: [{title, why, planFit, layout, measures}], notes: [] }. Up to four different plans.
 */
export function planOptions(m, project, req, masses = [m]) {
  if (m.use !== 'residential') return { options: [], notes: [`${m.name || 'This building'} is ${m.use}: floor plans from a prompt are for residential buildings.`] };
  if (m.corePlan) return { options: [], notes: [`${m.name || 'This building'} has a hand-drawn core plan, which is kept as drawn.`] };
  const U = project.units, mix = req?.mixChanged ? req.mix : U.mix, base = { ...(req?.mixChanged ? { mix } : {}), ...(req?.settings?.corridor_w ? { corridor_w: req.settings.corridor_w } : {}) };
  const floor = m.floors > 1 ? 1 : 0, above = carriedCores(masses, project).get(m) || null;
  const depths = [...new Set([...FIT_DEPTHS.residential, m.planFit?.unit_depth ?? U.unit_depth, ...(req?.settings?.unit_depth ? [req.settings.unit_depth] : [])])].sort((a, b) => a - b);
  const rows = depths.map((d) => {
    const planFit = { ...base, unit_depth: d }, L = typicalLayout(withPlan(m, planFit), project, floor, above);
    const ms = measureLayout(L, mix, project.rules, 'residential');
    return { depth: d, planFit, layout: L, measures: { ...ms, avgArea: ms.homes ? ms.nia / ms.homes : 0 } };
  }).filter((r) => r.measures.works)
    // the engine caps the depth to what the outline allows, so several asked depths can give the very same plan: keep one of each
    .filter((r, i, all) => all.findIndex((x) => Math.abs(x.layout.depth - r.layout.depth) < 0.01 && x.measures.homes === r.measures.homes && Math.abs(x.measures.nia - r.measures.nia) < 0.5) === i);
  const notes = [];
  if (!rows.length) return { options: [], notes: ['No working plan fits this outline: it may be too narrow for homes and a corridor.'] };
  const allOK = rows.filter((r) => r.measures.travelOK && r.measures.deadEndOK && r.measures.exitSepOK);
  const okRows = allOK.length ? allOK : rows.filter((r) => r.measures.travelOK && r.measures.deadEndOK), okTravel = rows.filter((r) => r.measures.travelOK), pool = okRows.length ? okRows : okTravel.length ? okTravel : rows;
  if (!okTravel.length) notes.push(`No plan meets the escape distance of ${project.rules.max_travel} m; the options shown exceed it.`);
  else if (!okRows.length) notes.push(`No plan keeps dead-end corridors within ${project.rules.max_dead_end ?? 15} m; the options shown exceed it.`);
  else if (!allOK.length && rows.some((r) => r.measures.exitSep)) notes.push('No plan keeps the two stairs a third of the floor diagonal apart; the options shown are closer than that.');
  const best = (score) => pool.slice().sort((a, b) => score(b) - score(a) || a.depth - b.depth)[0];
  const picks = [];
  const add = (row, title, why) => { if (row && !picks.some((p) => p.depth === row.depth)) picks.push({ ...row, title, why }); };
  // 1. closest to what was asked
  if (req?.settings?.unit_depth && pool.some((r) => r.depth === req.settings.unit_depth)) add(pool.find((r) => r.depth === req.settings.unit_depth), 'As you asked', `Home depth ${req.settings.unit_depth} m as written`);
  else if (req?.homesPerFloor) {
    // "about N homes" is a target, not a reason to accept a wasteful plan: among the plans within a quarter of N
    // (at least ±2) the best-scoring one is taken; only if none is that close, the nearest count.
    const tol = Math.max(2, 0.25 * req.homesPerFloor), near = pool.filter((r) => Math.abs(r.measures.homes - req.homesPerFloor) <= tol + 1e-9);
    const r = near.length ? near.slice().sort((a, b) => b.measures.score - a.measures.score || a.depth - b.depth)[0] : pool.slice().sort((a, b) => Math.abs(a.measures.homes - req.homesPerFloor) - Math.abs(b.measures.homes - req.homesPerFloor) || b.measures.score - a.measures.score)[0];
    const nearest = pool.slice().sort((a, b) => Math.abs(a.measures.homes - req.homesPerFloor) - Math.abs(b.measures.homes - req.homesPerFloor))[0];
    add(r, 'Closest to your brief', `${r.measures.homes} homes per floor (you asked for about ${req.homesPerFloor})`);
    if (nearest.measures.homes !== r.measures.homes) notes.push(`A plan with ${nearest.measures.homes} homes per floor is nearer the ${req.homesPerFloor} you asked for, but it is ${(100 * (r.measures.eff - nearest.measures.eff)).toFixed(0)} points less efficient, so the ${r.measures.homes}-home plan is put first.`);
  }
  else if (req?.priority === 'homes') add(best((r) => r.measures.homes * 1000 + r.measures.score), 'Closest to your brief', 'Most homes per floor');
  else if (req?.priority === 'efficiency') add(best((r) => r.measures.eff), 'Closest to your brief', 'Highest efficiency');
  else if (req?.priority === 'daylight') add(pool.slice().sort((a, b) => a.depth - b.depth)[0], 'Closest to your brief', 'Shallowest homes that work');
  else add(best((r) => r.measures.score), req && !req.empty ? 'Closest to your brief' : 'Best fit', 'Best balance of efficiency and unit mix');
  // 2–4. different characters
  add(best((r) => -r.measures.mixDev * 10 + r.measures.eff), 'Closest unit mix', 'Built shares nearest the mix asked for');
  add(best((r) => r.measures.homes * 1000 + r.measures.eff), 'Most homes', 'Highest number of homes per floor');
  add(best((r) => r.measures.eff), 'Most efficient', 'Highest net-to-gross efficiency');
  add(best((r) => r.measures.avgArea), 'Largest homes', 'Highest average home size');
  // one plan can win on every count; the next-best different plans are then offered as alternatives
  for (const r of pool.slice().sort((x, y) => y.measures.score - x.measures.score || x.depth - y.depth)) {
    if (picks.length >= 3) break;
    const deeper = r.layout.depth > picks[0].layout.depth;
    add(r, deeper ? 'Deeper homes' : 'Shallower homes', `${deeper ? 'Deeper' : 'Shallower'} homes than the first plan: ${r.measures.homes} homes at ${(100 * r.measures.eff).toFixed(1)}% efficiency`);
  }
  if (req?.homesPerFloor && Math.abs(picks[0].measures.homes - req.homesPerFloor) > Math.max(2, 0.25 * req.homesPerFloor)) notes.push(`About ${req.homesPerFloor} homes per floor were asked for; this outline and mix give ${picks[0].measures.homes}.`);
  // rooms inside every home of the chosen plans, checked against DBC Table B.3 (apartment-rooms.js)
  return { options: picks.slice(0, 4).map(({ title, why, planFit, layout, measures }) => ({ title, why, depth: Math.round(layout.depth * 100) / 100, planFit, layout, measures, rooms: roomsForLayout(layout) })), notes };
}

/** A drawn plan (SVG text) of one option: homes coloured by type with their areas, corridor, cores, outline, scale bar. */
export function planSvg(m, option, { width = 1100, title = '' } = {}) {
  const L = option.layout, pts = P.regionPts(m.shapes), b = P.bbox(pts);
  const pad = 26, head = 92, foot = 46, k = Math.min((width - 2 * pad) / b.w, 640 / b.h), W = width, H = Math.round(b.h * k + head + foot + pad);
  const X = (x) => (pad + (W - 2 * pad - b.w * k) / 2 + (x - b.x0) * k).toFixed(1), Y = (y) => (head + (b.y1 - y) * k).toFixed(1);
  const ring = (r) => `M${r.map((p) => `${X(p[0])},${Y(p[1])}`).join('L')}Z`;
  const shape = (s) => [s.outer, ...(s.holes || [])].map(ring).join('');
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let g = '';
  for (const s of L.corridor) g += `<path d="${shape(s)}" fill="#e7e2d6" fill-rule="evenodd"/>`;
  const R = option.rooms, TINT = { hall: '#ffffff', kitchen: '#ffffff', bath: '#dbe4ee', store: '#f1f5f9' };
  for (const u of L.units) for (const s of u.shape) g += `<path d="${shape(s)}" fill="${css(u.type)}" stroke="#334155" stroke-width="1.2" fill-rule="evenodd"/>`;
  if (R) for (const u of R.units) for (const r of u.rooms) for (const s of r.shape) g += `<path d="${shape(s)}" fill="${TINT[r.kind] || 'none'}" fill-opacity="${TINT[r.kind] ? 0.72 : 0}" stroke="#475569" stroke-width="0.7" fill-rule="evenodd"/>`;
  if (R) for (const u of R.units) if (!u.ok) for (const s of L.units.find((x) => x.id === u.id)?.shape || []) g += `<path d="${shape(s)}" fill="none" stroke="#b91c1c" stroke-width="2" stroke-dasharray="6 4" fill-rule="evenodd"/>`;
  for (const s of L.cores) g += `<path d="${shape(s)}" fill="#475569" stroke="#1e293b" stroke-width="1.2" fill-rule="evenodd"/>`;
  for (const s of m.shapes) g += `<path d="${shape(s)}" fill="none" stroke="#0f172a" stroke-width="3" fill-rule="evenodd"/>`;
  const fs = Math.max(9, Math.min(15, k * 1.5));
  const SHORT = { hall: 'Entry', kitchen: 'Kit.', bath: 'Bath', store: 'Store' };
  if (R) for (const u of R.units) for (const r of u.rooms) {
    const c = P.regionCentroid(r.shape), px = k * Math.min(r.width, r.depth), big = r.kind === 'living' || r.kind === 'bedroom' || r.kind === 'studio';
    if (px < 16) continue;
    const f = Math.max(7, Math.min(big ? 12 : 9.5, px / (big ? 3.4 : 3)));
    g += big && px > 30 ? `<text x="${X(c[0])}" y="${Y(c[1])}" font-size="${f.toFixed(1)}" text-anchor="middle" fill="#0f172a"><tspan x="${X(c[0])}" dy="-0.15em" font-weight="600">${esc(r.label)}</tspan><tspan x="${X(c[0])}" dy="1.2em">${Math.round(r.area)} m²</tspan></text>`
      : `<text x="${X(c[0])}" y="${Y(c[1])}" dy="0.35em" font-size="${f.toFixed(1)}" text-anchor="middle" fill="#334155">${esc(big ? r.label : SHORT[r.kind] || r.label)}</text>`;
  }
  if (!R) for (const u of L.units) { const c = P.regionCentroid(u.shape); if (k * Math.sqrt(u.area) > 34) g += `<text x="${X(c[0])}" y="${Y(c[1])}" font-size="${fs}" text-anchor="middle" fill="#0f172a"><tspan x="${X(c[0])}" dy="-0.2em" font-weight="600">${esc(label(u.type))}</tspan><tspan x="${X(c[0])}" dy="1.25em">${Math.round(u.area)} m²</tspan></text>`; }
  const ms = option.measures, used = UNIT_TYPES.filter((t) => L.mix[t.key]);
  const legend = used.map((t, i) => `<rect x="${pad + i * 132}" y="${H - foot + 14}" width="14" height="14" fill="${t.css}" stroke="#334155"/><text x="${pad + i * 132 + 20}" y="${H - foot + 26}" font-size="13" fill="#0f172a">${esc(t.label)} × ${L.mix[t.key]}</text>`).join('');
  const bar = Math.max(5, Math.round(b.w / 5 / 5) * 5), bx = W - pad - bar * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#ffffff"/>
<text x="${pad}" y="34" font-size="22" font-family="Georgia, serif" fill="#0f172a">${esc(option.title)}${title ? ` · ${esc(title)}` : ''}</text>
<text x="${pad}" y="58" font-size="14" fill="#334155">${ms.homes} homes per floor · efficiency ${(100 * ms.eff).toFixed(1)}% · home depth ${option.depth} m · escape distance ${Number.isFinite(ms.travel) ? ms.travel.toFixed(0) + ' m' : '–'} · dead end ${Number.isFinite(ms.deadEnd) ? ms.deadEnd.toFixed(0) + ' m' : '–'} · ${ms.stairs} stairs in ${ms.cores} core${ms.cores === 1 ? '' : 's'}, ${ms.lifts} lifts</text>
<text x="${pad}" y="78" font-size="12" fill="#64748b">${esc(option.why)} · typical floor · ${R ? `${R.summary.homesOK} of ${R.summary.homes} homes meet the DBC room sizes (Table B.3)${R.summary.homesOK < R.summary.homes ? ', the others are outlined in red' : ''} · ` : ''}concept plan, not for approval</text>
${g}${legend}
<line x1="${bx}" y1="${H - foot + 24}" x2="${W - pad}" y2="${H - foot + 24}" stroke="#0f172a" stroke-width="2"/><text x="${W - pad}" y="${H - foot + 16}" font-size="12" text-anchor="end" fill="#0f172a">${bar} m</text>
</svg>`;
}
