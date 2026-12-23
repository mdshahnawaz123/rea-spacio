import { regionArea, union } from './poly.js';
import { costPlan, ELEMENT_RATE_FIELDS } from './submission.js';
import { homePremiums } from './price-premium.js';
import { launchFactor } from './cash-schedule.js';
// Explicit concept assumptions in AED. No market data or AI inference.
export const INVESTMENT_DISCLAIMER =
  'Estimate from your assumptions. Excludes finance, tax, phasing and transaction costs.';

export const FEASIBILITY_DEFAULTS = { wall_pct: 3, parking_gfa_pct: 100,
  build_cost: 4500, basement_cost: 2200, surface_parking_cost: 250, sale_price: 12000, land_cost: 0,
  soft_pct: 12, contingency_pct: 10 };

export const FEASIBILITY_FIELDS = [
  ['wall_pct', 'External wall allowance', '% of gross', 0.5],
  ['parking_gfa_pct', 'Above-ground parking in GFA', '%', 1],
  ['build_cost', 'Above-ground construction', 'AED/m² gross', 100],
  ['basement_cost', 'Basement construction', 'AED/m²', 100],
  ['surface_parking_cost', 'Surface parking paving allowance', 'AED/m² bays and aisles', 50],
  ['sale_price', 'Fallback sale value (optional)', 'AED/m² NIA', 100],
  ['land_cost', 'Land cost', 'AED', 100000],
  ['soft_pct', 'Soft costs', '% construction', 1],
  ['contingency_pct', 'Contingency', '% construction', 1],
];

// Sale rate types entered by the user in the Brief. No default sale rates are invented:
// blank entries stay unset and fall back to sale_price if entered, or show "rate not set".
export const SALE_RATE_TYPES = [
  { key: 'studio', label: 'Studio', kind: 'unit', defaultBasis: 'per_unit' },
  { key: 'b1', label: '1 Bed', kind: 'unit', defaultBasis: 'per_unit' },
  { key: 'b2', label: '2 Bed', kind: 'unit', defaultBasis: 'per_unit' },
  { key: 'b3', label: '3 Bed', kind: 'unit', defaultBasis: 'per_unit' },
  { key: 'b4', label: '4 Bed', kind: 'unit', defaultBasis: 'per_unit' },
  { key: 'retail', label: 'Retail', kind: 'use', defaultBasis: 'per_m2' },
  { key: 'office', label: 'Office', kind: 'use', defaultBasis: 'per_m2' },
  { key: 'hotel', label: 'Hotel', kind: 'use', defaultBasis: 'per_unit' },
];

function validPositiveRate(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Resolve fallback single sale rate (AED/m² NIA).
 * - If project.feasibility explicitly clears sale_price (null or ''), fallback is null ("rate not set").
 * - If sale_price is undefined (legacy project without key), keeps FEASIBILITY_DEFAULTS.sale_price.
 */
export function resolveFallbackSaleRate(project) {
  const pf = project?.feasibility;
  if (pf && Object.prototype.hasOwnProperty.call(pf, 'sale_price')) {
    return validPositiveRate(pf.sale_price);
  }
  return validPositiveRate(FEASIBILITY_DEFAULTS.sale_price);
}

/**
 * Compute revenue breakdown from actual unit mix and non-residential NIA.
 * Uses user-entered per-type sale_rates (AED/unit or AED/m²) with optional fallback sale_price.
 * Blank rates with no fallback are reported as "rate not set" (revenue = null, never 0).
 */
export function computeRevenue(project, D, { unitPremiums = null } = {}) {
  const saleRates = project?.feasibility?.sale_rates || {};
  const fallbackRate = resolveFallbackSaleRate(project);

  // Collect actual residential units (count + NIA) per type and non-residential NIA/keys per use
  const resCounts = { studio: 0, b1: 0, b2: 0, b3: 0, b4: 0 };
  const resNia = { studio: 0, b1: 0, b2: 0, b3: 0, b4: 0 };
  const resUnits = { studio: [], b1: [], b2: [], b3: [], b4: [] };
  const useNia = { retail: 0, office: 0, hotel: 0 };
  const useUnits = { retail: 0, office: 0, hotel: 0 };
  let totalResNiaFromFloors = 0;
  let countedUnitsFromFloors = 0;

  for (const x of D?.masses || []) {
    const massId = x.m?.id || '';
    const floors = x.floorData || [{ k: 0, use: x.m?.use, nia: x.nia || 0, layout: x.layout, units: x.units || 0 }];
    for (let fIdx = 0; fIdx < floors.length; fIdx++) {
      const fl = floors[fIdx];
      const floorK = Number.isInteger(fl.k) ? fl.k : fIdx;
      if (fl.use === 'parking') continue;
      if (fl.use === 'residential') {
        totalResNiaFromFloors += Number(fl.nia) || 0;
        const units = fl.layout?.units || [];
        for (const u of units) {
          const k = u.type;
          if (k in resCounts) {
            const a = u.areas && Number.isFinite(u.areas.internal) ? u.areas.internal : (Number(u.area) || 0);
            resCounts[k] += 1;
            resNia[k] += a;
            const premInfo = unitPremiums ? unitPremiums.get(`${massId}|${floorK}|${u.id}`) : null;
            const premPct = premInfo && premInfo.premiumPct != null && Number.isFinite(Number(premInfo.premiumPct))
              ? Number(premInfo.premiumPct)
              : null;
            resUnits[k].push({ area: a, premiumPct: premPct });
            countedUnitsFromFloors += 1;
          }
        }
      } else if (fl.use in useNia) {
        useNia[fl.use] += Number(fl.nia) || 0;
        useUnits[fl.use] += Number(fl.units) || (fl.layout?.units?.length || 0);
      }
    }
  }

  // Fallback to D.mix when unit polygons were not populated on synthetic fixtures
  if (countedUnitsFromFloors === 0 && D?.mix) {
    const mixCfg = project?.units?.mix || {};
    for (const k of Object.keys(resCounts)) {
      const c = Number(D.mix[k]) || 0;
      if (c > 0) {
        resCounts[k] = c;
        resNia[k] = c * (Number(mixCfg[k]?.area) || 0);
      }
    }
  }

  const revenueArea = (D?.masses || [])
    .flatMap((x) => x.floorData || [{ use: x.m?.use, nia: x.nia || 0 }])
    .filter((fl) => fl.use !== 'parking')
    .reduce((t, fl) => t + (Number(fl.nia) || 0), 0);

  const breakdown = [];
  let usedPerType = false;
  let usedFallback = false;
  const missingRates = [];
  let sumRevenue = 0;
  let tierPremiumUplift = 0;
  let anyTierPremium = false;
  let activeRows = 0;

  for (const spec of SALE_RATE_TYPES) {
    const isUnit = spec.kind === 'unit';
    const count = isUnit ? resCounts[spec.key] : useUnits[spec.key];
    const area = isUnit ? resNia[spec.key] : useNia[spec.key];
    if (count <= 0 && area <= 0.01) continue;
    activeRows += 1;

    const entry = saleRates[spec.key];
    const customRate = validPositiveRate(typeof entry === 'number' || typeof entry === 'string' ? entry : entry?.rate);
    const basis = (entry && typeof entry === 'object' && (entry.basis === 'per_unit' || entry.basis === 'per_m2'))
      ? entry.basis
      : spec.defaultBasis;

    let amount = null;
    let uplift = 0;
    let rateUsed = null;
    let basisUsed = null;
    let source = 'rate not set';

    const unitList = isUnit ? resUnits[spec.key] : [];
    const applyUnitPremiums = (baseUnitFn) => {
      let baseSum = 0;
      let up = 0;
      for (const uRec of unitList) {
        const bv = baseUnitFn(uRec);
        baseSum += bv;
        if (uRec.premiumPct !== null) {
          anyTierPremium = true;
          up += bv * (uRec.premiumPct / 100);
        }
      }
      return { baseSum, up };
    };

    if (customRate !== null) {
      if (basis === 'per_unit' && count > 0) {
        if (isUnit && unitList.length === count) {
          const { baseSum, up } = applyUnitPremiums(() => customRate);
          amount = baseSum + up;
          uplift = up;
        } else {
          amount = count * customRate;
        }
        rateUsed = customRate;
        basisUsed = 'per_unit';
        source = 'unit-type rate (AED/unit)';
        usedPerType = true;
      } else if (basis === 'per_m2' && area > 0) {
        if (isUnit && unitList.length === count) {
          const { baseSum, up } = applyUnitPremiums((uRec) => uRec.area * customRate);
          amount = baseSum + up;
          uplift = up;
        } else {
          amount = area * customRate;
        }
        rateUsed = customRate;
        basisUsed = 'per_m2';
        source = 'unit-type rate (AED/m²)';
        usedPerType = true;
      } else if (area > 0) {
        missingRates.push(spec.label);
      }
    } else if (fallbackRate !== null && area > 0) {
      if (isUnit && unitList.length === count) {
        const { baseSum, up } = applyUnitPremiums((uRec) => uRec.area * fallbackRate);
        amount = baseSum + up;
        uplift = up;
      } else {
        amount = area * fallbackRate;
      }
      rateUsed = fallbackRate;
      basisUsed = 'per_m2';
      source = 'fallback single rate (AED/m² NIA)';
      usedFallback = true;
    } else {
      missingRates.push(spec.label);
    }

    if (amount !== null) {
      sumRevenue += amount;
      tierPremiumUplift += uplift;
    }
    breakdown.push({
      key: spec.key,
      label: spec.label,
      kind: spec.kind,
      count,
      area,
      rate: rateUsed,
      basis: basisUsed,
      source,
      tierPremiumUplift: uplift,
      amount,
      status: amount === null ? 'rate not set' : 'set',
    });
  }

  // Handle any residual residential NIA when floor NIA slightly exceeds summed unit areas
  // only when purely using the single fallback rate so legacy feasibility() stays exact.
  let revenue = null;
  let revenueStatus = 'set';
  let revenueMethod = 'single fallback rate';
  const tierPremiumStatus = anyTierPremium ? 'applied' : 'premium not set';

  if (activeRows === 0) {
    if (revenueArea > 0.01) {
      if (fallbackRate !== null) {
        revenue = revenueArea * fallbackRate;
        revenueMethod = 'single fallback rate (AED/m² NIA)';
      } else {
        revenue = null;
        revenueStatus = 'rate not set';
        revenueMethod = 'rate not set';
        missingRates.push('Sale value');
      }
    } else {
      revenue = fallbackRate !== null || Object.keys(saleRates).length > 0 ? 0 : null;
      revenueStatus = revenue === null ? 'rate not set' : 'set';
      revenueMethod = revenue === null ? 'rate not set' : 'no sellable area';
    }
  } else if (missingRates.length > 0) {
    revenue = null;
    revenueStatus = 'rate not set';
    revenueMethod = usedPerType
      ? `rate not set for: ${missingRates.join(', ')}`
      : 'rate not set';
  } else if (!usedPerType && usedFallback) {
    // Pure fallback mode: keep exact NIA × sale_price identity + any explicit tier premium uplift
    revenue = revenueArea * fallbackRate + tierPremiumUplift;
    revenueMethod = anyTierPremium
      ? 'single fallback rate (AED/m² NIA) + tier premiums'
      : 'single fallback rate (AED/m² NIA)';
  } else if (usedPerType && usedFallback) {
    revenue = sumRevenue;
    revenueMethod = anyTierPremium
      ? 'unit-mix rates + fallback rate + tier premiums'
      : 'unit-mix rates + fallback rate';
  } else {
    revenue = sumRevenue;
    revenueMethod = anyTierPremium ? 'unit-mix rates + tier premiums' : 'unit-mix rates';
  }

  return {
    revenueArea,
    revenue,
    revenueStatus,
    revenueMethod,
    missingRates,
    breakdown,
    fallbackRate,
    tierPremiumUplift,
    tierPremiumStatus,
  };
}

// The union of all surface bays and aisles is slow and feasibility runs on every price typed; a design's
// surface parking does not change once worked out.
const surfaceAreas = new WeakMap();
function surfaceAreaOf(surface) {
  if (!surface) return 0;
  let area = surfaceAreas.get(surface);
  if (area === undefined) surfaceAreas.set(surface, (area = regionArea(union([...(surface.bays || []), ...(surface.aisles || []), ...(surface.accessAisles || [])]))));
  return area;
}

/** How many of the element rates of the cost plan are entered. With all of them, they price the building instead of the single rate. */
export function elementRates(project) {
  const f = project?.feasibility || {}, set = ELEMENT_RATE_FIELDS.filter(([k]) => Number(f[k]) > 0).length;
  return { set, of: ELEMENT_RATE_FIELDS.length, used: set === ELEMENT_RATE_FIELDS.length };
}

/**
 * Cost and income of a design. Every screen, report and export goes through here, so there is one construction cost: from
 * the element rates when all are entered, else from the single rate. A cost plan already at hand can be passed in.
 */
export function feasibility(project, D, { costPlanResult = null, unitPremiums = null } = {}) {
  const f = { ...FEASIBILITY_DEFAULTS, ...project.feasibility };
  const basementArea = Number.isFinite(D.parking.basements)
    ? D.parking.basements * regionArea(D.parking.layout.region)
    : null;
  const surfaceParkingArea = surfaceAreaOf(D.parking.surface);
  const surfaceParkingCost = surfaceParkingArea * f.surface_parking_cost;
  const landscapeCost = D.landscape?.cost || 0; // on the user's landscape rates; 0 when there is no landscape

  if (!costPlanResult && elementRates(project).set) costPlanResult = costPlan(project, { ...D, feasibility: { basementArea, surfaceParkingCost, landscapeCost } });
  const useElemental = Boolean(costPlanResult && Number.isFinite(costPlanResult.elementalTotal));
  let construction = null;
  let costMethod = 'single construction rate';

  if (basementArea !== null && (useElemental || Number(f.build_cost) > 0)) {      // no construction rate: no cost, never a part of it
    if (useElemental) {
      // Elemental total covers RICS NRM1 elements 1–5 (substructure incl. basement through services);
      // add element 8 external works (surface parking + landscape).
      construction = costPlanResult.elementalTotal + surfaceParkingCost + landscapeCost;
      costMethod = 'elemental cost plan (RICS NRM1)';
    } else {
      construction = D.gross * f.build_cost + basementArea * f.basement_cost + surfaceParkingCost + landscapeCost;
      if (costPlanResult && costPlanResult.priced > 0 && costPlanResult.priced < costPlanResult.of) {
        costMethod = `single construction rate (elemental incomplete: ${costPlanResult.priced}/${costPlanResult.of})`;
      } else {
        costMethod = 'single construction rate';
      }
    }
  }

  const totalCost = construction === null
    ? null
    : construction * (1 + (f.soft_pct + f.contingency_pct) / 100) + f.land_cost;

  // the user's price per floor and view level, with any premium tiers passed in on top
  const own = homePremiums(project, D);
  if (own) for (const [k, v] of unitPremiums || []) if (v?.premiumPct != null && Number.isFinite(Number(v.premiumPct))) own.set(k, { premiumPct: (own.get(k)?.premiumPct || 0) + Number(v.premiumPct) });
  const rev = computeRevenue(project, D, { unitPremiums: own || unitPremiums });
  // `revenue` is what the homes sell for with the price changes of the sales launches; `revenueToday` is without them
  const deal = project?.feasibility?.appraisal, launch = launchFactor(deal, deal?.mode === 'rent');
  const revenueToday = rev.revenue, revenue = revenueToday === null ? null : revenueToday * launch;
  const revenueArea = rev.revenueArea;
  const profit = (totalCost === null || revenue === null) ? null : revenue - totalCost;

  return {
    basementArea,
    surfaceParkingArea,
    surfaceParkingCost,
    landscapeCost,
    construction,
    totalCost,
    costMethod,
    revenue,
    revenueToday,
    revenueArea,
    revenueStatus: rev.revenueStatus,
    revenueMethod: launch !== 1 && revenue !== null ? `${rev.revenueMethod}, with launch price changes` : rev.revenueMethod,
    missingRates: rev.missingRates,
    revenueBreakdown: rev.breakdown,
    tierPremiumUplift: rev.tierPremiumUplift,
    tierPremiumStatus: rev.tierPremiumStatus,
    profit,
    margin: revenue && profit !== null ? (100 * profit) / revenue : null,
    breakEven: revenueArea && totalCost !== null ? totalCost / revenueArea : null,
    disclaimer: INVESTMENT_DISCLAIMER,
  };
}
