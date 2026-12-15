// T-033: Views & value per home — landmark visibility (BVH ray-cast), scorecard,
// premium tiers (blank -> "premium not set"), T-026 investment comparison link, and confidential masking.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { feasibility } = await import('../web/js/feasibility.js');
const { compareInvestmentOptions, renderInvestmentComparisonHTML } = await import('../web/js/investment-compare.js');
const { buildSheets, sheetSVG } = await import('../web/js/drawings.js');
const {
  computeHomeScorecard,
  filterAndSortScorecard,
  scorecardSheets,
  renderScorecardHTML,
  formatPremiumPct,
  VIEWS_VALUE_LABEL,
} = await import('../web/js/views-value.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Synthetic project with 12-storey residential tower, a 18 m blocking slab to the North (y=50..65),
//    and a named landmark "Sea View" behind the blocking slab at y=160 (height 14 m).
const project = newProject('T033 Synthetic Landmark & Value');
project.site.origin = { lat: 25.2, lon: 55.27 };
project.site.plot = [[0, 0], [100, 0], [100, 90], [0, 90]];
project.site.context.buildings = [
  { outer: [[0, 48], [100, 48], [100, 62], [0, 62]], base: 0, h: 20, ht: 20 },
];
project.site.landmarks = [
  { id: 'lm_sea', name: 'Sea View', x: 50, y: 160, width: 20, height: 14, base: 0 },
];

// Two user-defined tiers: first with BLANK premium (must be "premium not set"), second with blank too
project.valueTiers = [
  {
    id: 't_sky',
    name: 'Sky Sea View',
    color: '#2563eb',
    premiumPct: null,
    rules: [
      { field: 'landmark:lm_sea', op: 'visible', value: true },
      { field: 'floor', op: '>=', value: 10 },
    ],
  },
  {
    id: 't_sea',
    name: 'Sea View',
    color: '#059669',
    premiumPct: '',
    rules: [
      { field: 'landmark:lm_sea', op: 'visible', value: true },
    ],
  },
];

const tower = createBuilding([[25, 10], [75, 10], [75, 30], [25, 30]], {
  name: 'North View Tower',
  use: 'residential',
  floors: 12,
  ftf: 3.2,
});

const D = computeDesign(project, { id: 'optA', name: 'Tower 12F', masses: [tower] });
const sc = await computeHomeScorecard(project, D, { sunStep: 1.0 });

ok(sc.label === VIEWS_VALUE_LABEL, 'scorecard carries "Early-design estimate" label');
ok(sc.homes.length > 0, `computed scorecard for ${sc.homes.length} homes`);

// Find North-facing homes (window normal pointing +Y in plan -> world n[2] < -0.5)
const northLow = sc.homes.filter((h) => h.floor === 1 && h.n[2] < -0.5);
const northHigh = sc.homes.filter((h) => h.floor === 12 && h.n[2] < -0.5);
ok(northLow.length > 0 && northHigh.length > 0, `found North-facing homes on floor 1 (${northLow.length}) and floor 12 (${northHigh.length})`);

// Low floor behind 20 m blocking slab MUST NOT see the 14 m landmark
for (const h of northLow) {
  ok(h.landmarks.lm_sea.visible === false && h.landmarks.lm_sea.share === 0, `floor 1 North home ${h.unit} blocked from landmark (share=${h.landmarks.lm_sea.share}%)`);
}
// Top floor (elev ~36.8 m) MUST see over the 20 m blocking slab to the landmark
for (const h of northHigh) {
  ok(h.landmarks.lm_sea.visible === true && h.landmarks.lm_sea.share > 0, `floor 12 North home ${h.unit} sees landmark (share=${h.landmarks.lm_sea.share}%)`);
}

// 2. Tier rule counts match exact filters and sum to total homes
const sumTierCounts = sc.tierCounts.reduce((t, x) => t + x.count, 0);
ok(sumTierCounts === sc.homes.length, `tier counts sum (${sumTierCounts}) === total homes (${sc.homes.length})`);
const skyTier = sc.tierCounts.find((t) => t.id === 't_sky');
const expectedSky = sc.homes.filter((h) => h.landmarks.lm_sea.visible && h.floor >= 10).length;
ok(skyTier && skyTier.count === expectedSky && expectedSky > 0, `Sky Sea View tier count (${skyTier?.count}) === expected (${expectedSky})`);
ok(skyTier.premiumPct === null && skyTier.premiumLabel === 'premium not set', 'blank premium is null and labelled "premium not set"');
ok(formatPremiumPct(null) === 'premium not set' && formatPremiumPct('') === 'premium not set', 'formatPremiumPct blank -> "premium not set"');
ok(sc.premiumStatus === 'premium not set', 'overall scorecard premiumStatus is "premium not set" when all blank');

// 3. Link to T-026: blank premium gives 0% uplift and "premium not set"; explicit +15% premium increases revenue
project.feasibility.sale_price = 10000;
const feasBase = feasibility(project, D);
const feasBlank = feasibility(project, D, { unitPremiums: sc.unitPremiumMap });
ok(Math.abs(feasBlank.revenue - feasBase.revenue) < 0.01, 'blank tier premiums keep revenue identical (0% uplift)');
ok(feasBlank.tierPremiumStatus === 'premium not set' && feasBlank.tierPremiumUplift === 0, 'blank tier premiums report "premium not set" in feasibility');

// Set +15% premium on Sky Sea View tier
project.valueTiers[0].premiumPct = 15;
const scPrem = await computeHomeScorecard(project, D, { sunStep: 1.0 });
const feasPrem = feasibility(project, D, { unitPremiums: scPrem.unitPremiumMap });
const skyArea = scPrem.homes.filter((h) => h.tierId === 't_sky').reduce((t, h) => t + h.area, 0);
const expectedUplift = skyArea * 10000 * 0.15;
ok(feasPrem.tierPremiumStatus === 'applied', 'explicit +15% tier premium marks status "applied"');
ok(Math.abs(feasPrem.tierPremiumUplift - expectedUplift) < Math.max(1000, expectedUplift * 0.002), `tier premium uplift (${Math.round(feasPrem.tierPremiumUplift)}) matches 15% of Sky tier NIA (${Math.round(expectedUplift)})`);
ok(feasPrem.revenue > feasBase.revenue, `revenue with +15% tier premium (${Math.round(feasPrem.revenue)}) > base (${Math.round(feasBase.revenue)})`);

// Investment comparison integrates tier counts & premium uplift
const cmp = compareInvestmentOptions(project, [{ alt: { id: 'optA', name: 'Tower 12F' }, D, scorecard: scPrem }]);
ok(cmp.options[0].tierCounts.length === 3, 'investment comparison carries tier counts per option');
ok(Math.abs(cmp.options[0].revenue - feasPrem.revenue) < 0.01, 'investment comparison revenue uses T-033 tier premiums');
const cmpHtml = renderInvestmentComparisonHTML(cmp, { hideFinance: false });
ok(cmpHtml.includes('Sky Sea View') && cmpHtml.includes('Tier uplift'), 'investment comparison HTML shows tier counts and uplift');

// 4. Confidential handling masks premiums and revenue
project.confidential = true;
const cmpConfHtml = renderInvestmentComparisonHTML(cmp, { hideFinance: true });
ok(cmpConfHtml.includes('Confidential (hidden)') && !cmpConfHtml.includes('Tier uplift'), 'confidential hideFinance masks tier uplift in comparison');
const scConfHtml = renderScorecardHTML(scPrem, {}, { confidential: true, hideFinance: true });
ok(scConfHtml.includes('Confidential (hidden)') && !scConfHtml.includes('+15%'), 'confidential hideFinance masks premiums in scorecard HTML');
const { homesSheet } = scorecardSheets(scPrem, project, { hideFinance: true });
ok(homesSheet.some((r) => r.includes('Confidential (hidden)')), 'confidential Excel scorecard masks premiums');

// 5. Filter & sort + floor plan tier colouring in drawings.js
const filtered = filterAndSortScorecard(scPrem.homes, { landmarkId: 'lm_sea', minFloor: 10, sortBy: 'floor', sortDir: 'desc' });
ok(filtered.length === expectedSky && filtered[0].floor >= filtered[filtered.length - 1].floor, 'scorecard filter & sort works');
const sheets = buildSheets(project, D, { unitTierColors: scPrem.unitTierMap });
const fpSheet = sheets.find((s) => s.num === 'A-110' || s.title.startsWith('Floor plan'));
ok(Boolean(fpSheet) && sheetSVG(fpSheet).includes('#'), 'floor plan builds cleanly with unitTierColors');

console.log(`t033-views-value: ${checks} checks passed`);
