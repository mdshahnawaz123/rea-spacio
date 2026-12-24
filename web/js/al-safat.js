// T-031: Indicative Dubai Green Building Regulations (Al Sa'fat, Dubai Municipality) massing screen.
// Covers ONLY items the early-design massing model can answer:
//   1. Window-to-wall ratio (WWR %)
//   2. Shading of glazing (exposed E/S/W orientations)
//   3. Roof solar reflectance index (SRI) input
//   4. EV-ready parking share (%)
//   5. Cycle parking provision (spaces per home or % of bays)
//
// HONESTY RULE: Official Al Sa'fat threshold values are NOT invented from memory or blogs.
// Every threshold ships as null ("not set") until entered from the official Al Sa'fat document
// with its edition and clause beside the value. Any rule with a blank threshold returns "not checked".
import { evaluateFacadeStudy } from './facade-study.js';
import { buildingParts, detailsOf, bodyHeight } from './parametric.js';

export const AL_SAFAT_LABEL = 'Indicative screen, not an Al Sa\'fat assessment.';

export const AL_SAFAT_RULES = Object.freeze([
  {
    key: 'wwr_max',
    label: 'Window-to-wall ratio (overall building WWR)',
    unit: '%',
    comparator: 'lte',
    defaultThreshold: null,
    defaultEdition: 'Al Sa\'fat — Dubai Green Building System (edition not loaded)',
    defaultClause: 'Clause needed: Building Envelope — Maximum Glazing / WWR limit (Silver / Golden / Platinum)',
  },
  {
    key: 'glazing_shading_min',
    label: 'Shading of glazing on exposed orientations (E/S/W solar reduction)',
    unit: '%',
    comparator: 'gte',
    defaultThreshold: null,
    defaultEdition: 'Al Sa\'fat — Dubai Green Building System (edition not loaded)',
    defaultClause: 'Clause needed: Building Envelope — External Shading / Shading Coefficient requirement',
  },
  {
    key: 'roof_sri_min',
    label: 'Roof Solar Reflectance Index (SRI)',
    unit: 'SRI',
    comparator: 'gte',
    defaultThreshold: null,
    defaultEdition: 'Al Sa\'fat — Dubai Green Building System (edition not loaded)',
    defaultClause: 'Clause needed: Urban Heat Island / Roof Solar Reflectance Index (SRI) minimum',
  },
  {
    key: 'ev_parking_min_pct',
    label: 'EV-ready parking share',
    unit: '% of bays',
    comparator: 'gte',
    defaultThreshold: null,
    defaultEdition: 'Al Sa\'fat — Dubai Green Building System (edition not loaded)',
    defaultClause: 'Clause needed: Green / Low-Emitting Vehicle & EV Parking minimum share',
  },
  {
    key: 'cycle_parking_min_pct',
    label: 'Cycle parking provision',
    unit: '% of homes',
    comparator: 'gte',
    defaultThreshold: null,
    defaultEdition: 'Al Sa\'fat — Dubai Green Building System (edition not loaded)',
    defaultClause: 'Clause needed: Bicycle Storage / Cycle Parking minimum provision',
  },
]);

/** Glass the code asks for by glazing share of the external wall, as read in the edition named. */
export const GLASS_RULE = Object.freeze({
  edition: "Al Sa'fat v2.0, 2020", clause: '501.01',
  bands: [
    { key: 'low', upto: 40, silver: { u: 2.1, sc: 0.40 }, gold: { u: 1.9, sc: 0.32 }, light: 0.25 },
    { key: 'mid', upto: 60, silver: { u: 1.9, sc: 0.32 }, gold: { u: 1.9, sc: 0.25 }, light: 0.10 },
    { key: 'high', upto: 100, silver: { u: 1.9, sc: 0.25 }, gold: { u: 1.7, sc: 0.25 }, light: 0.10 },
  ],
});
/** The band for a glazing share in percent: under 40, 40 to 60, over 60. */
export const glassNeeded = (share) => (Number.isFinite(share) ? GLASS_RULE.bands[share < 40 ? 0 : share <= 60 ? 1 : 2] : null);
/** Glass share and the glass it needs, per building and per direction (buildings with openings of their own or a facade system). */
export function glassTable(project, D) {
  return (D?.masses || []).filter((x) => x.m && x.m.use !== 'parking').map((x) => {
    const fs = evaluateFacadeStudy(x.m, project, { buildingPartsFn: buildingParts, detailsOfFn: detailsOf, bodyHeightFn: bodyHeight });
    return { id: x.m.id, name: x.m.name || 'Building', system: fs.system, share: fs.overallWwr, need: glassNeeded(fs.overallWwr), byOri: Object.fromEntries(['N', 'E', 'S', 'W'].map((o) => [o, fs.byOrientation[o].facadeArea > 0 ? fs.byOrientation[o].achievedWwr : null])) };
  });
}

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Evaluate the indicative Al Sa'fat screen for a computed design `D`.
 * Returns { label, items: [{ key, label, unit, measured, measuredDisplay, threshold, thresholdDisplay, edition, clause, status, note }], summary }.
 */
export function evaluateAlSafatScreen(project, D) {
  const gb = project?.greenBuilding || {};
  const userThresholds = gb.thresholds || {};
  const userMeta = gb.clauses || {};

  // Aggregate facade WWR & E/S/W solar shading reduction across non-parking masses
  let totalFacade = 0, totalGlazed = 0;
  let eswBaseSolar = 0, eswCurrSolar = 0;
  for (const x of D?.masses || []) {
    if (!x.m || x.m.use === 'parking') continue;
    const fs = evaluateFacadeStudy(x.m, project, {
      buildingPartsFn: buildingParts,
      detailsOfFn: detailsOf,
      bodyHeightFn: bodyHeight,
    });
    totalFacade += fs.totalFacadeArea;
    totalGlazed += fs.totalGlazedArea;
    for (const ori of ['E', 'S', 'W']) {
      const row = fs.byOrientation[ori];
      if (row && row.glazedArea > 0) {
        eswBaseSolar += row.glazedArea * row.solarBaselineKwh;
        eswCurrSolar += row.glazedArea * row.solarCurrentKwh;
      }
    }
  }

  const wwrMeasured = totalFacade > 0.01 ? Math.round((1000 * totalGlazed) / totalFacade) / 10 : null;
  const shadingReductionPct = eswBaseSolar > 0.01
    ? Math.round((1000 * Math.max(0, eswBaseSolar - eswCurrSolar)) / eswBaseSolar) / 10
    : null;
  const roofSriMeasured = numOrNull(gb.roof_sri);

  // EV parking share across surface + basement allocation
  const providedBays = Number(D?.parking?.provided) || 0;
  const evAllocated = (Number(D?.parking?.surface?.allocation?.ev) || 0)
    + (Number(D?.parking?.layout?.allocation?.ev) || 0)
    * (Number.isFinite(D?.parking?.basements) ? D.parking.basements : 0);
  const evSharePct = providedBays > 0 ? Math.round((1000 * evAllocated) / providedBays) / 10 : null;

  // Cycle parking provision (user-entered spaces divided by total homes)
  const cycleSpaces = numOrNull(gb.cycle_spaces);
  const totalHomes = Number(D?.units) || 0;
  const cyclePct = cycleSpaces !== null && totalHomes > 0
    ? Math.round((1000 * cycleSpaces) / totalHomes) / 10
    : null;

  const measuredByKey = {
    wwr_max: wwrMeasured,
    glazing_shading_min: shadingReductionPct,
    roof_sri_min: roofSriMeasured,
    ev_parking_min_pct: evSharePct,
    cycle_parking_min_pct: cyclePct,
  };

  const items = AL_SAFAT_RULES.map((rule) => {
    const threshold = numOrNull(userThresholds[rule.key] ?? rule.defaultThreshold);
    const measured = measuredByKey[rule.key];
    const edition = userMeta[rule.key]?.edition || gb.edition || rule.defaultEdition;
    const clause = userMeta[rule.key]?.clause || rule.defaultClause;

    let status = 'not checked';
    let note = '';
    if (threshold === null) {
      status = 'not checked';
      note = 'Threshold not set — enter value from official Al Sa\'fat text with edition and clause.';
    } else if (measured === null) {
      status = 'not checked';
      note = 'Project input or geometry not set.';
    } else {
      const ok = rule.comparator === 'lte' ? measured <= threshold + 1e-6 : measured >= threshold - 1e-6;
      status = ok ? 'pass' : 'fail';
      note = `${edition} · ${clause}`;
    }

    return {
      key: rule.key,
      label: rule.label,
      unit: rule.unit,
      comparator: rule.comparator,
      measured,
      measuredDisplay: measured === null ? 'not set' : `${measured} ${rule.unit}`.trim(),
      threshold,
      thresholdDisplay: threshold === null ? 'not set' : `${rule.comparator === 'lte' ? '≤' : '≥'} ${threshold} ${rule.unit}`.trim(),
      edition,
      clause,
      status,
      note,
    };
  });

  return {
    label: AL_SAFAT_LABEL,
    items,
    summary: {
      pass: items.filter((i) => i.status === 'pass').length,
      fail: items.filter((i) => i.status === 'fail').length,
      notChecked: items.filter((i) => i.status === 'not checked').length,
    },
  };
}
