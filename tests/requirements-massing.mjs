// Requirements in plain words -> massing (web/js/requirements-massing.js). The text is read by fixed local rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { parseRequirements, massingFromRequirements } = await import('../web/js/requirements-massing.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const proj = newProject('Req');
const brief = proj.brief, units = proj.units;
const parse = (t) => parseRequirements(t, brief, units);
// 110 × 80 m plot with the default setbacks (6 front/rear, 4 side): buildable 102 × 68 m
const ctx = { B: [{ outer: [[4, 6], [106, 6], [106, 74], [4, 74]], holes: [] }], plotArea: 8800, brief };
const build = (t) => { const r = parse(t); return { r, m: massingFromRequirements(r, ctx) }; };

// 1. the sentence from the brief: form, storeys, podium, GFA, uses
{
  const r = parse('I want a 20 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA');
  eq(r.typology, 'podium_towers', 'tower + podium');
  eq([r.floors, r.floorsExact], [20, true], '20 storeys, exact');
  eq(r.brief.podium_floors, 2, 'podium 2');
  eq(r.brief.target_gfa, 30000, 'GFA');
  eq([r.brief.res_share, r.brief.office_share, r.brief.retail_share], [85, 0, 15], 'residential with retail');
  eq(r.notUnderstood, [], 'nothing left over');
  ok(r.understood.some(([l]) => l === 'Building form') && r.understood.some(([l]) => l === 'Target GFA'), 'listed for the user');
}

// 2. figures in other spellings
{
  eq(parse('G+12 office building').floors, 13, 'G+12 is 13 storeys');
  eq(parse('G+12 office building').brief.office_share, 100, 'office only');
  eq([parse('up to 15 storeys').floors, parse('up to 15 storeys').floorsExact], [15, false], 'a cap, not exact');
  eq(parse('twelve floors').floors, 12, 'number words');
  eq(parse('250,000 sq ft built up area').brief.target_gfa, Math.round(250000 * 0.092903), 'square feet converted');
  eq(parse('GFA 45k sqm').brief.target_gfa, 45000, '45k');
  eq(parse('FAR 3.5 and 40% coverage').brief.max_far, 3.5, 'FAR');
  eq(parse('FAR 3.5 and 40% coverage').brief.max_coverage, 40, 'coverage');
  eq(parse('max height 60 m, floor height 3.6 m').brief.max_height, 60, 'height');
  eq(parse('max height 60 m, floor height 3.6 m').brief.typical_ftf, 3.6, 'floor height');
  const s = parse('5 m setback, front setback 8 m').brief;
  eq([s.setback_front, s.setback_side, s.setback_rear], [8, 5, 5], 'setbacks');
  eq(parse('no podium, courtyard block').brief.podium_floors, 0, 'no podium');
  eq(parse('u-shaped block').typology, 'u_block', 'U'); eq(parse('L shape apartments').typology, 'l_block', 'L');
  eq(parse('3 parallel slabs').typology, 'slabs', 'slabs'); eq(parse('a courtyard scheme').typology, 'courtyard', 'courtyard');
  const mix = parse('60% residential, 30% office, 10% retail').brief;
  eq([mix.res_share, mix.office_share, mix.retail_share], [60, 30, 10], 'shares as written');
  eq(parse('hotel tower').use, 'hotel', 'hotel use');
  // homes -> GFA from the project's unit mix, with the assumption stated
  const h = parse('200 apartments');
  const avg = (15 * 40 + 40 * 62 + 35 * 95 + 10 * 130) / 100;
  eq(h.brief.target_gfa, Math.round((200 * avg) / 0.8 / 100) * 100, 'homes to GFA');
  ok(h.assumptions.some((a) => a.includes('80%')), 'the net-to-gross assumption is stated');
  // plot size is never taken from the text
  const pl = parse('plot area 5000 m2, 10 floors');
  eq(pl.brief.target_gfa, undefined, 'plot area is not read as GFA'); ok(pl.assumptions.some((a) => a.includes('plot you drew')), 'and the user is told');
}

// 3. what is not understood is reported, not guessed; an empty text gives nothing
{
  const r = parse('10 floors with a swimming pool on the roof and gold cladding');
  eq(r.floors, 10, 'floors read');
  ok(r.notUnderstood.join(' ').includes('swimming pool') && r.notUnderstood.join(' ').includes('gold cladding'), `left over: ${r.notUnderstood.join(' / ')}`);
  ok(parse('').empty && parse('hello there').empty, 'nothing understood');
  eq(parse('make it nice').brief, {}, 'no brief change invented');
}

// 4. massing: exact storeys are met by slimming the footprint; GFA within 6%
{
  const { m } = build('12 floor residential courtyard block, no podium, 24,000 m2 GFA');
  ok(m.ok && m.kind === 'courtyard', 'courtyard built');
  eq(m.storeys, 12, '12 storeys');
  ok(Math.abs(m.gfa - 24000) / 24000 < 0.06, `GFA ${Math.round(m.gfa)} close to 24,000`);
  ok(m.far <= brief.max_far + 0.01 && m.coverage <= brief.max_coverage + 0.5, 'inside FAR and coverage');
  ok(m.masses.every((x) => P.regionArea(P.difference(x.shapes, ctx.B)) < 0.5), 'inside the buildable area');
}
{
  const { m } = build('20 floor tower with a 2 storey retail podium, 30,000 m2 GFA');
  eq(m.kind, 'podium_towers', 'podium + towers');
  eq(m.storeys, 20, '20 storeys including the podium');
  ok(m.masses.some((x) => x.use === 'retail' && x.floors === 2), 'two-storey retail podium');
  ok(Math.abs(m.gfa - 30000) / 30000 < 0.1, `GFA ${Math.round(m.gfa)}`);
}
// 5. storeys only: as large as the limits allow; hotel use; form chosen when none is named
{
  const { m } = build('8 floor hotel, u shape');
  eq([m.kind, m.storeys], ['u_block', 8], 'U-block, 8 storeys');
  ok(m.masses.some((x) => x.use === 'hotel') && !m.masses.some((x) => x.use === 'residential'), 'hotel use');
  ok(m.notes.some((n) => n.includes('No GFA was given')), 'the user is told how the size was set');
  const { m: any } = build('15,000 m2 of apartments, 6 floors');
  ok(any.ok && any.storeys === 6 && any.notes.some((n) => n.includes('No building form was named')), `form chosen: ${any.name}`);
  ok(Math.abs(any.gfa - 15000) / 15000 < 0.08, `GFA ${Math.round(any.gfa)}`);
}
// 6. impossible asks are reported with the reason, never silently changed
{
  const { m } = build('courtyard block, 3 floors, 60,000 m2 GFA');
  ok(m.ok && m.storeys === 3 && m.gfa < 60000 * 0.5, 'three storeys cannot hold 60,000 m²');
  ok(m.notes.some((n) => n.includes('60,000') && n.includes('fits within the limits')), 'shortfall reported');
  const tiny = massingFromRequirements(parse('tower 10 floors'), { ...ctx, B: [] , plotArea: 8800 });
  ok(!tiny.ok && tiny.notes.some((n) => n.includes('Nothing could be built')), 'no buildable area');
}
// 7. same text, same result; the project brief is not modified by reading or building
{
  const before = JSON.stringify(brief);
  const a = build('12 floor courtyard, 20000 m2'), b = build('12 floor courtyard, 20000 m2');
  const strip = (x) => x.m.masses.map(({ id, ...r }) => r);
  eq(strip(a), strip(b), 'deterministic');
  eq(JSON.stringify(brief), before, 'project brief untouched');
}
console.log(`requirements-massing: ${checks} checks passed`);
