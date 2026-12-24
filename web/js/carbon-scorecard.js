// T-052: Unified Whole-Life Carbon & GCC Green-Building Scorecard.
// Early-design screening combining:
//  1) Embodied carbon (A1-A3) from real geometry (GFA, facade area, WWR) using editable screening assumptions
//  2) Operational carbon (B6) strictly from the run Energy study (or explicitly "not run")
//  3) Outdoor thermal comfort (UTCI) strictly from the run UTCI study (or explicitly "not run")
//  4) Indicative Dubai Al Sa'fat screen via evaluateAlSafatScreen()
import { evaluateFacadeStudy } from './facade-study.js';
import { buildingParts, detailsOf, bodyHeight } from './parametric.js';
import { roofWindowArea } from './roof-shapes.js';
import { evaluateAlSafatScreen, AL_SAFAT_LABEL } from './al-safat.js';

export const CARBON_METHOD_NOTE =
  'Early-design whole-life carbon screening. Embodied factors (A1-A3) are screening ' +
  'assumptions per m2, not values read from a product database; replace them with project data. Operational carbon ' +
  'turns the heating and cooling need from Comfort & energy into electricity with an assumed plant efficiency ' +
  '(COP 3.0) and an assumed grid factor (0.404 kgCO2e/kWh); lighting and equipment are not included. ' +
  'Not a certified LCA or regulatory Al Sa\'fat submission.';

export const CARBON_FACTORS_DEFAULT = Object.freeze({
  structureRcKgPerM2Gfa: 210,      // Cast-in-situ RC frame + slabs (assumption)
  glazingKgPerM2: 42,              // Double-glazed unit (assumption)
  aluFrameKgPerM2Glass: 38,        // Aluminium curtain wall / framing (assumption)
  opaqueFacadeKgPerM2: 55,         // Masonry / precast / insulated opaque envelope (assumption)
  gridKgCo2PerKwh: 0.404,          // Grid emission factor (kgCO2e/kWh), assumption
  hvacCop: 3.0,                    // Heat moved per unit of electricity by the cooling / heating plant, assumption
  studyLifeYears: 50,              // RICS / EN 15978 reference study period (years)
});

function numOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Compute unified Whole-Life Carbon & GCC Green-Building Scorecard for design `D`.
 */
export function computeCarbonScorecard(project, D, analysis = null, overrides = {}) {
  const f = {
    structureRcKgPerM2Gfa: numOr(overrides.structureRcKgPerM2Gfa, CARBON_FACTORS_DEFAULT.structureRcKgPerM2Gfa),
    glazingKgPerM2: numOr(overrides.glazingKgPerM2, CARBON_FACTORS_DEFAULT.glazingKgPerM2),
    aluFrameKgPerM2Glass: numOr(overrides.aluFrameKgPerM2Glass, CARBON_FACTORS_DEFAULT.aluFrameKgPerM2Glass),
    opaqueFacadeKgPerM2: numOr(overrides.opaqueFacadeKgPerM2, CARBON_FACTORS_DEFAULT.opaqueFacadeKgPerM2),
    gridKgCo2PerKwh: numOr(overrides.gridKgCo2PerKwh, CARBON_FACTORS_DEFAULT.gridKgCo2PerKwh),
    hvacCop: Math.max(0.5, numOr(overrides.hvacCop, CARBON_FACTORS_DEFAULT.hvacCop)),
    studyLifeYears: Math.max(1, numOr(overrides.studyLifeYears, CARBON_FACTORS_DEFAULT.studyLifeYears)),
  };

  const gfa = Math.max(0, Number(D?.gfa) || 0);
  let totalFacadeArea = 0;
  let totalGlazedArea = 0;
  for (const x of D?.masses || []) {
    if (!x.m) continue;
    const fs = evaluateFacadeStudy(x.m, project, {
      buildingPartsFn: buildingParts,
      detailsOfFn: detailsOf,
      bodyHeightFn: bodyHeight,
    });
    totalFacadeArea += fs.totalFacadeArea || 0;
    totalGlazedArea += fs.totalGlazedArea || 0;
  }
  const opaqueFacadeArea = Math.max(0, totalFacadeArea - totalGlazedArea);
  const wwrPct = totalFacadeArea > 0 ? (100 * totalGlazedArea) / totalFacadeArea : 0;
  const roofGlazedArea = (D?.masses || []).reduce((t, x) => t + (x.m ? roofWindowArea(x.m) : 0), 0);     // roof windows: glass, not facade

  // Embodied carbon (A1-A3) in tonnes CO2e
  const structureTco2 = (gfa * f.structureRcKgPerM2Gfa) / 1000;
  const glazingTco2 = ((totalGlazedArea + roofGlazedArea) * (f.glazingKgPerM2 + f.aluFrameKgPerM2Glass)) / 1000;
  const opaqueTco2 = (opaqueFacadeArea * f.opaqueFacadeKgPerM2) / 1000;
  const embodiedTotalTco2 = structureTco2 + glazingTco2 + opaqueTco2;
  const embodiedIntensityKgM2 = gfa > 0 ? (embodiedTotalTco2 * 1000) / gfa : 0;

  // Operational carbon (B6) — strictly from Energy study if present and not stale
  const energyRes = analysis?.energy || null;
  let operational;
  if (energyRes && Number.isFinite(energyRes.cooling) && Number.isFinite(energyRes.heating) && gfa > 0) {
    // the energy study gives heat to remove or add; the plant uses less electricity than that
    const euiKwhM2Yr = (Math.max(0, energyRes.cooling) + Math.max(0, energyRes.heating)) / f.hvacCop;
    const annualKwh = euiKwhM2Yr * gfa;
    const annualTco2 = (annualKwh * f.gridKgCo2PerKwh) / 1000;
    const lifeTco2 = annualTco2 * f.studyLifeYears;
    operational = {
      status: energyRes.stale ? 'out of date' : 'computed',
      euiKwhM2Yr,
      annualKwh,
      annualTco2,
      lifeTco2,
      lifeIntensityKgM2: (lifeTco2 * 1000) / gfa,
      note: energyRes.stale ? 'Energy study is out of date — re-run Comfort & energy.' : null,
    };
  } else {
    operational = {
      status: 'not run',
      euiKwhM2Yr: null,
      annualKwh: null,
      annualTco2: null,
      lifeTco2: null,
      lifeIntensityKgM2: null,
      note: 'Run Comfort & energy to compute operational carbon.',
    };
  }

  const wholeLifeTco2 = operational.lifeTco2 != null ? embodiedTotalTco2 + operational.lifeTco2 : null;
  const wholeLifeIntensityKgM2 = wholeLifeTco2 != null && gfa > 0 ? (wholeLifeTco2 * 1000) / gfa : null;

  // Outdoor Thermal Comfort (UTCI) — strictly from UTCI study if present
  const utciRes = analysis?.utci || null;
  const utci = utciRes && Number.isFinite(utciRes.comfortableShare)
    ? {
        status: utciRes.stale ? 'out of date' : 'computed',
        comfortableShare: utciRes.comfortableShare,
        shadedShare: utciRes.shadedShare ?? null,
        meanUtci: utciRes.meanUtci ?? null,
        shadeCooling: utciRes.shadeCooling ?? null,
      }
    : {
        status: 'not run',
        comfortableShare: null,
        shadedShare: null,
        meanUtci: null,
        shadeCooling: null,
        note: 'Run Outdoor thermal comfort (UTCI) to include microclimate score.',
      };

  // Indicative Al Sa'fat screen
  const alSafat = evaluateAlSafatScreen(project, D);

  return {
    methodNote: CARBON_METHOD_NOTE,
    alSafatLabel: AL_SAFAT_LABEL,
    factors: f,
    geometry: { gfa, totalFacadeArea, totalGlazedArea, opaqueFacadeArea, wwrPct, ...(roofGlazedArea ? { roofGlazedArea } : {}) },
    embodied: {
      structureTco2,
      glazingTco2,
      opaqueTco2,
      totalTco2: embodiedTotalTco2,
      intensityKgM2: embodiedIntensityKgM2,
    },
    operational,
    wholeLife: {
      studyLifeYears: f.studyLifeYears,
      totalTco2: wholeLifeTco2,
      intensityKgM2: wholeLifeIntensityKgM2,
    },
    utci,
    alSafat,
  };
}

/**
 * Serialize scorecard to RFC-4180 CSV with explicit "not run" / "not checked" strings.
 */
export function carbonScorecardCSV(card) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [
    ['Section', 'Metric', 'Value', 'Unit', 'Status / Source'],
    ['Geometry', 'Gross Floor Area (GFA)', Math.round(card.geometry.gfa), 'm2', 'Computed from masses'],
    ['Geometry', 'Total Facade Area', Math.round(card.geometry.totalFacadeArea), 'm2', 'Computed from masses'],
    ['Geometry', 'Overall WWR', card.geometry.wwrPct.toFixed(1), '%', 'Computed from masses'],
    ['Embodied (A1-A3)', 'Structure (RC Frame & Slabs)', card.embodied.structureTco2.toFixed(1), 'tCO2e', `Assumption (${card.factors.structureRcKgPerM2Gfa} kg/m2)`],
    ['Embodied (A1-A3)', 'Glazing & Aluminium Framing', card.embodied.glazingTco2.toFixed(1), 'tCO2e', `Assumption (${card.factors.glazingKgPerM2 + card.factors.aluFrameKgPerM2Glass} kg/m2 glass)`],
    ['Embodied (A1-A3)', 'Opaque Cladding / Masonry', card.embodied.opaqueTco2.toFixed(1), 'tCO2e', `Assumption (${card.factors.opaqueFacadeKgPerM2} kg/m2)`],
    ['Embodied (A1-A3)', 'Total Upfront Embodied Carbon', card.embodied.totalTco2.toFixed(1), 'tCO2e', 'Screening sum'],
    ['Embodied (A1-A3)', 'Embodied Carbon Intensity', card.embodied.intensityKgM2.toFixed(1), 'kgCO2e/m2 GFA', 'Screening intensity'],
    ['Operational (B6)', 'Annual Operational Carbon', card.operational.annualTco2 != null ? card.operational.annualTco2.toFixed(1) : 'not run', 'tCO2e/yr', card.operational.status === 'not run' ? card.operational.note : `Assumed COP ${card.factors.hvacCop}, grid ${card.factors.gridKgCo2PerKwh} kg/kWh`],
    ['Operational (B6)', `${card.wholeLife.studyLifeYears}-Year Operational Carbon`, card.operational.lifeTco2 != null ? card.operational.lifeTco2.toFixed(1) : 'not run', 'tCO2e', card.operational.status],
    ['Whole-Life', `${card.wholeLife.studyLifeYears}-Year Total (A1-A3 + B6)`, card.wholeLife.totalTco2 != null ? card.wholeLife.totalTco2.toFixed(1) : 'not run', 'tCO2e', card.wholeLife.totalTco2 != null ? 'Screening total' : 'Requires Energy study'],
    ['Outdoor Comfort', 'UTCI Comfortable Open Space (9-26 C)', card.utci.comfortableShare != null ? card.utci.comfortableShare.toFixed(1) : 'not run', '%', card.utci.status],
  ];
  for (const it of card.alSafat?.items || []) {
    rows.push(['Al Safat Screen', it.label, it.measuredDisplay || 'n/a', it.unit || '', `${it.status} (${it.thresholdDisplay || 'threshold not set'})`]);
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}
