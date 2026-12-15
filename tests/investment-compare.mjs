// T-026: Investment comparison of design options — unit tests.
// Covers: revenue by unit mix (AED/unit & AED/m²), fallback single rate, elemental cost plan vs single rate,
// blank rate -> "rate not set" (never 0), ranking on each measure, confidential handling, Excel sheets & chart SVG.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { ELEMENT_RATE_FIELDS, costPlan } = await import('../web/js/submission.js');
const { INVESTMENT_DISCLAIMER, SALE_RATE_TYPES } = await import('../web/js/feasibility.js');
const IC = await import('../web/js/investment-compare.js');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1; };
const sq = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];

function makeSyntheticProject() {
  const project = newProject('T026 Synthetic');
  project.site.plot = sq(140, 100);
  const altA = {
    id: 'opt-a',
    name: 'Option A — Mid-Rise Residential',
    masses: [
      createBuilding(sq(50, 20, 15, 20), { name: 'Block A', use: 'residential', floors: 6, ftf: 3.2 }),
    ],
  };
  const altB = {
    id: 'opt-b',
    name: 'Option B — Tower + Retail Podium',
    masses: [
      createBuilding(sq(60, 24, 15, 15), { name: 'Podium Retail', use: 'retail', floors: 2, ftf: 4.5 }),
      createBuilding(sq(44, 20, 20, 17), { name: 'Tower B', use: 'residential', floors: 12, ftf: 3.2, base: 9 }),
    ],
  };
  const altC = {
    id: 'opt-c',
    name: 'Option C — Low-Cost Compact',
    masses: [
      createBuilding(sq(36, 18, 20, 25), { name: 'Compact C', use: 'residential', floors: 4, ftf: 3.2 }),
    ],
  };
  project.alternatives = [altA, altB, altC];
  return project;
}

// 1. Revenue by unit mix (AED/unit for residential + AED/m² for retail) vs fallback single rate
{
  const p = makeSyntheticProject();
  p.feasibility.sale_price = null; // explicitly clear fallback to prove per-type rates work alone
  p.feasibility.sale_rates = {
    studio: { rate: 600000, basis: 'per_unit' },
    b1: { rate: 1000000, basis: 'per_unit' },
    b2: { rate: 1500000, basis: 'per_unit' },
    b3: { rate: 2200000, basis: 'per_unit' },
    b4: { rate: 3000000, basis: 'per_unit' },
    retail: { rate: 18000, basis: 'per_m2' },
  };
  const D = computeDesign(p, p.alternatives[1]); // Option B (tower + retail)
  const retailNia = D.masses
    .flatMap((x) => x.floorData)
    .filter((fl) => fl.use === 'retail')
    .reduce((t, fl) => t + fl.nia, 0);
  const expectedRev =
    (D.mix.studio || 0) * 600000 +
    (D.mix.b1 || 0) * 1000000 +
    (D.mix.b2 || 0) * 1500000 +
    (D.mix.b3 || 0) * 2200000 +
    (D.mix.b4 || 0) * 3000000 +
    retailNia * 18000;
  ok(D.units > 0 && retailNia > 0, 'synthetic Option B has both residential units and retail NIA');
  ok(Math.abs(D.feasibility.revenue - expectedRev) < 1, `unit-mix revenue matches exact calculation (${D.feasibility.revenue} vs ${expectedRev})`);
  ok(D.feasibility.revenueMethod === 'unit-mix rates', `revenueMethod is unit-mix rates (got ${D.feasibility.revenueMethod})`);
  ok(D.feasibility.revenueStatus === 'set', 'revenueStatus is set');
}

// 2. Fallback single rate (full fallback and mixed fallback)
{
  const p = makeSyntheticProject();
  p.feasibility.sale_price = 14000;
  p.feasibility.sale_rates = {};
  const D = computeDesign(p, p.alternatives[0]);
  ok(Math.abs(D.feasibility.revenue - D.feasibility.revenueArea * 14000) < 1, 'pure fallback uses revenueArea * sale_price');
  ok(D.feasibility.revenueMethod.includes('single fallback rate'), `fallback method noted: ${D.feasibility.revenueMethod}`);

  // Mixed: studio has explicit AED/m² rate, other unit types fall back to sale_price
  p.feasibility.sale_rates = { studio: { rate: 16500, basis: 'per_m2' } };
  const D2 = computeDesign(p, p.alternatives[0]);
  ok(D2.feasibility.revenueStatus === 'set', 'mixed per-type + fallback resolves revenue');
  if ((D2.mix.studio || 0) > 0) {
    ok(D2.feasibility.revenueMethod === 'unit-mix rates + fallback rate', `mixed method: ${D2.feasibility.revenueMethod}`);
  }
}

// 3. Blank sale rate gives "rate not set", NEVER zero
{
  const p = makeSyntheticProject();
  p.feasibility.sale_price = null;
  p.feasibility.sale_rates = {};
  const D = computeDesign(p, p.alternatives[0]);
  ok(D.feasibility.revenue === null, 'blank sale rate produces null revenue, not 0');
  ok(D.feasibility.revenueStatus === 'rate not set', 'revenueStatus is "rate not set"');
  ok(D.feasibility.profit === null && D.feasibility.margin === null, 'surplus and margin are null when rate is not set');

  // Partial rates without fallback also give "rate not set" rather than silently pricing missing types at 0
  p.feasibility.sale_rates = { studio: { rate: 650000, basis: 'per_unit' } };
  const Dpart = computeDesign(p, p.alternatives[0]);
  if (Dpart.units > (Dpart.mix.studio || 0)) {
    ok(Dpart.feasibility.revenue === null && Dpart.feasibility.revenueStatus === 'rate not set', 'missing unit type rate refuses to assume 0');
    ok(Dpart.feasibility.missingRates.length > 0, 'lists missing rate categories');
  }

  const computed = p.alternatives.map((alt) => ({ alt, D: computeDesign(p, alt) }));
  const rep = IC.compareInvestmentOptions(p, computed, { rankBy: 'surplus' });
  const html = IC.renderInvestmentComparisonHTML(rep);
  ok(html.includes('rate not set'), 'HTML displays "rate not set" for blank rates');
  const { summary } = IC.investmentComparisonSheets(rep);
  ok(summary.some((row) => row.includes('rate not set')), 'Excel sheet writes "rate not set" for blank rates');
}

// 4. Cost-plan (RICS NRM1) versus single-rate cost, saying which method each uses
{
  const pSingle = makeSyntheticProject();
  const Ds = computeDesign(pSingle, pSingle.alternatives[0]);
  ok(Ds.feasibility.costMethod === 'single construction rate', `single rate method: ${Ds.feasibility.costMethod}`);

  // Partial elemental rates -> stays on single rate and says incomplete
  const pPartial = makeSyntheticProject();
  pPartial.feasibility.rate_frame = 900;
  const Dp = computeDesign(pPartial, pPartial.alternatives[0]);
  ok(Dp.feasibility.costMethod.includes('single construction rate') && Dp.feasibility.costMethod.includes('1/8'),
    `partial elemental flags incomplete: ${Dp.feasibility.costMethod}`);

  // All 8 elemental rates entered -> uses elemental cost plan
  const pElem = makeSyntheticProject();
  for (const [k] of ELEMENT_RATE_FIELDS) pElem.feasibility[k] = 500;
  const De = computeDesign(pElem, pElem.alternatives[0]);
  const cp = costPlan(pElem, De);
  const f = pElem.feasibility;
  const expectTotal = (cp.elementalTotal + De.feasibility.surfaceParkingCost + De.feasibility.landscapeCost) * (1 + (f.soft_pct + f.contingency_pct) / 100) + f.land_cost;
  ok(De.feasibility.costMethod === 'elemental cost plan (RICS NRM1)', `elemental cost method: ${De.feasibility.costMethod}`);
  ok(Math.abs(De.feasibility.totalCost - expectTotal) < 5, `elemental total cost matches costPlan (${De.feasibility.totalCost} vs ${expectTotal})`);
  ok(Math.abs(De.feasibility.totalCost - Ds.feasibility.totalCost) > 1000, 'elemental cost differs from single-rate cost');
}

// 5. Ranking across 3 synthetic options + chart SVG + Excel sheets + disclaimer
{
  const p = makeSyntheticProject();
  p.feasibility.sale_price = 15000;
  const computed = p.alternatives.map((alt) => ({ alt, D: computeDesign(p, alt) }));

  const bySurplus = IC.compareInvestmentOptions(p, computed, { rankBy: 'surplus' });
  const maxSurplusOpt = [...bySurplus.options].sort((a, b) => b.surplus - a.surplus)[0];
  ok(bySurplus.bestId === maxSurplusOpt.id, `best by surplus is ${maxSurplusOpt.id} (got ${bySurplus.bestId})`);
  ok(bySurplus.options.filter((o) => o.isBest).length === 1, 'exactly one best option highlighted');

  const byCost = IC.compareInvestmentOptions(p, computed, { rankBy: 'cost' });
  const minCostOpt = [...byCost.options].sort((a, b) => a.cost - b.cost)[0];
  ok(byCost.bestId === minCostOpt.id, `best by lowest cost is ${minCostOpt.id} (got ${byCost.bestId})`);

  const byBreakEven = IC.compareInvestmentOptions(p, computed, { rankBy: 'breakEven' });
  const minBeOpt = [...byBreakEven.options].sort((a, b) => a.breakEven - b.breakEven)[0];
  ok(byBreakEven.bestId === minBeOpt.id, `best by lowest break-even is ${minBeOpt.id} (got ${byBreakEven.bestId})`);

  const svg = IC.renderSurplusBarChartSVG(bySurplus);
  ok(svg.includes('<svg') && svg.includes('inv-surplus-chart') && svg.includes('Option A') && svg.includes('Option B'), 'bar chart SVG renders all options');

  const html = IC.renderInvestmentComparisonHTML(bySurplus);
  ok(html.includes('Estimate from your assumptions'), 'HTML includes assumption disclaimer');
  ok(html.includes('Excludes finance, tax, phasing and transaction costs'), 'HTML includes exclusions wording');
  ok(bySurplus.disclaimer === INVESTMENT_DISCLAIMER, 'report carries exact disclaimer');
  ok(SALE_RATE_TYPES.some((t) => t.key === 'studio') && SALE_RATE_TYPES.some((t) => t.key === 'retail'), 'sale rate types include unit types and retail');
}

// 6. Confidential handling
{
  const p = makeSyntheticProject();
  p.confidential = true;
  p.feasibility.sale_price = 15000;
  const computed = p.alternatives.map((alt) => ({ alt, D: computeDesign(p, alt) }));
  const rep = IC.compareInvestmentOptions(p, computed, { rankBy: 'surplus' });
  ok(rep.confidential === true, 'confidential flag propagated');
  const htmlShown = IC.renderInvestmentComparisonHTML(rep, { hideFinance: false });
  ok(htmlShown.includes('inv-confidential-banner') && htmlShown.includes('Confidential project'), 'confidential banner rendered');
  const htmlHidden = IC.renderInvestmentComparisonHTML(rep, { hideFinance: true });
  ok(htmlHidden.includes('Confidential (hidden)'), 'hideFinance masks financial figures in HTML');
  const { summary } = IC.investmentComparisonSheets(rep, { hideFinance: true });
  ok(summary.some((r) => r.includes('Confidential (hidden)')), 'hideFinance masks financial figures in Excel export');
}

console.log(`investment-compare: ${checks} checks passed`);
