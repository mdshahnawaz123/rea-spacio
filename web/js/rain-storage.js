// T-061: Rain storage sizing, before-vs-after runoff comparison, door/basement flood status,
// and calculated "what could help" options. Built on web/js/rain-water.js (single solver).
// First look only — never used in any check, cost, or report. No letter grades or invented limits.
import * as P from './poly.js';
import {
  RUNOFF_ASSUMPTIONS,
  RAIN_HONEST_LIMIT,
  RAIN_FLAT_MESSAGE,
  buildRainGridInput,
  solveRainGrid,
  depthAtPoint,
} from './rain-water.js';
import { mainEntrance, rampTop } from './door-access.js';

export const BARE_GROUND_RUNOFF_DEFAULT = Object.freeze({
  value: 0.25,
  source: 'assumption',
});

export const THRESHOLD_DEFAULT = Object.freeze({
  valueM: 0,
  source: 'assumption',
});

const clamp01 = (v, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb;
};

function surfaceKeyForZone(kind) {
  if (kind === 'road') return 'road';
  if (kind === 'paving' || kind === 'play' || kind === 'pool') return 'paving';
  if (kind === 'lawn') return 'lawn';
  if (kind === 'planting') return 'planting';
  if (kind === 'water') return 'paving';
  return 'gravel';
}

/** Exact flat-ground water balance (no pooling can be shown, but before/after & storage work). */
function flatDesignBalance(D, rainMm, runoff, bareRunoff, pavingToPlantingFrac = 0) {
  const rainM = Math.max(0, Number(rainMm) || 0) / 1000;
  const plotArea = Number.isFinite(D?.plotArea) && D.plotArea > 0 ? D.plotArea : P.regionArea(D?.plot || []);
  const waterInM3 = plotArea * rainM;

  const bareR = clamp01(bareRunoff, BARE_GROUND_RUNOFF_DEFAULT.value);
  const before = {
    waterInM3,
    pooledM3: 0,
    leavingM3: waterInM3 * bareR,
    keptM3: waterInM3 * (1 - bareR),
    maxDepthM: 0,
  };

  const rVals = {
    paving: clamp01(runoff?.paving, RUNOFF_ASSUMPTIONS.paving.value),
    road: clamp01(runoff?.road, RUNOFF_ASSUMPTIONS.road.value),
    roof: clamp01(runoff?.roof, RUNOFF_ASSUMPTIONS.roof.value),
    gravel: clamp01(runoff?.gravel, RUNOFF_ASSUMPTIONS.gravel.value),
    lawn: clamp01(runoff?.lawn, RUNOFF_ASSUMPTIONS.lawn.value),
    planting: clamp01(runoff?.planting, RUNOFF_ASSUMPTIONS.planting.value),
  };
  const effPavingR = rVals.paving * (1 - pavingToPlantingFrac) + rVals.planting * pavingToPlantingFrac;

  const fpArea = Math.min(plotArea, P.regionArea(D?.footprintRegion || []));
  const openArea = Math.max(0, plotArea - fpArea);
  let assignedOpen = 0;
  let leavingM3 = fpArea * rVals.roof * rainM;

  for (const zn of D?.landscape?.zones || []) {
    if (zn.level === 'roof' || !(zn.area > 0)) continue;
    const a = Math.min(zn.area, Math.max(0, openArea - assignedOpen));
    assignedOpen += a;
    const sk = surfaceKeyForZone(zn.kind);
    const rc = sk === 'paving' ? effPavingR : (rVals[sk] ?? rVals.gravel);
    leavingM3 += a * rc * rainM;
  }
  const unassigned = Math.max(0, openArea - assignedOpen);
  leavingM3 += unassigned * rVals.gravel * rainM;
  leavingM3 = Math.max(0, Math.min(waterInM3, leavingM3));

  const after = {
    waterInM3,
    pooledM3: 0,
    leavingM3,
    keptM3: Math.max(0, waterInM3 - leavingM3),
    maxDepthM: 0,
  };
  return { flat: true, before, after };
}

/**
 * Pure grid-level before/after solver (testable on 1,000 random grids directly).
 */
export function solveBeforeAfterGrids(designGridInput, bareRunoff = BARE_GROUND_RUNOFF_DEFAULT.value) {
  const after = solveRainGrid(designGridInput);
  if (after.flat) return { flat: true, before: null, after };

  const bareR = clamp01(bareRunoff, BARE_GROUND_RUNOFF_DEFAULT.value);
  const N = designGridInput.nx * designGridInput.ny;
  const bareInput = {
    ...designGridInput,
    building: new Uint8Array(N), // bare ground: no buildings
    runoff: new Float64Array(N).fill(bareR),
    roofRunoff: bareR,
  };
  const before = solveRainGrid(bareInput);
  return {
    flat: false,
    before,
    after,
    delta: {
      pooledM3: after.pooledM3 - before.pooledM3,
      leavingM3: after.leavingM3 - before.leavingM3,
      keptM3: after.keptM3 - before.keptM3,
    },
  };
}

/**
 * Compute storage size (m³) and optional tank area (m²) for a user-typed allowed outflow limit.
 * Returns null values when allowedLeavingM3 is blank (no invented authority limit).
 */
export function computeStorageSize(leavingDesignM3, allowedLeavingM3, tankDepthM = null) {
  if (allowedLeavingM3 === '' || allowedLeavingM3 === null || allowedLeavingM3 === undefined) {
    return { allowedM3: null, storageM3: null, tankDepthM: null, tankAreaM2: null };
  }
  const allowed = Number(allowedLeavingM3);
  if (!Number.isFinite(allowed) || allowed < 0) {
    return { allowedM3: null, storageM3: null, tankDepthM: null, tankAreaM2: null };
  }
  const leaving = Math.max(0, Number(leavingDesignM3) || 0);
  const storageM3 = Math.max(0, leaving - allowed);
  const depth = Number(tankDepthM);
  const tankAreaM2 = Number.isFinite(depth) && depth > 0 ? storageM3 / depth : null;
  return {
    allowedM3: allowed,
    storageM3,
    tankDepthM: Number.isFinite(depth) && depth > 0 ? depth : null,
    tankAreaM2,
  };
}

/**
 * Evaluate every building entrance and basement ramp entry with editable thresholds.
 * Plain words only: 'dry' | 'at_door' | 'comes_in'. No letter grades or flood ratings.
 */
export function evaluateDoorFloodRisk(project, D, designRes, thresholdsM = {}, extraThresholdM = 0) {
  const entries = [];
  for (const [idx, x] of (D?.masses || []).entries()) {
    const m = x?.m;
    if (!m) continue;
    const way = mainEntrance(x, project?.site), pt = way?.point || null;
    if (pt) {
      entries.push({ id: `door:${m.id || idx}`, kind: 'entrance', label: m.name || `Building ${idx + 1}`, point: pt });
    }
  }
  const ramp = rampTop(D);
  if (ramp) {
    entries.push({ id: 'ramp:basement', kind: 'ramp', label: 'Basement ramp', point: ramp });
  }

  return entries.map((e) => {
    const baseThr = Number(thresholdsM?.[e.id]);
    const thresholdM = Math.max(0, (Number.isFinite(baseThr) ? baseThr : THRESHOLD_DEFAULT.valueM) + extraThresholdM);
    const depthM = designRes && !designRes.flat ? depthAtPoint(designRes, e.point) : 0;
    let status = 'dry';
    if (depthM > 0.005) {
      status = depthM > thresholdM + 1e-6 ? 'comes_in' : 'at_door';
    }
    return {
      ...e,
      depthM,
      thresholdM,
      insideDepthM: status === 'comes_in' ? Math.max(0, depthM - thresholdM) : 0,
      status,
    };
  });
}

/**
 * Full T-061 analysis: before/after, storage size, door/basement flood status, and "what could help".
 * Never mutates the project or design.
 */
export function computeRainStorageStudy(project, D, {
  rainMm,
  runoff = {},
  bareRunoff = BARE_GROUND_RUNOFF_DEFAULT.value,
  allowedLeavingM3 = null,
  tankDepthM = null,
  thresholdsM = {},
  maxCells = 100,
} = {}) {
  const input = buildRainGridInput(project, D, { rainMm, runoff, maxCells });
  let flat = false;
  let before, after;

  if (input.flat) {
    const fb = flatDesignBalance(D, rainMm, runoff, bareRunoff, 0);
    flat = true;
    before = fb.before;
    after = { ...fb.after, flat: true, message: RAIN_FLAT_MESSAGE };
  } else {
    const solved = solveBeforeAfterGrids(input, bareRunoff);
    if (solved.flat) {
      const fb = flatDesignBalance(D, rainMm, runoff, bareRunoff, 0);
      flat = true;
      before = fb.before;
      after = { ...fb.after, flat: true, message: RAIN_FLAT_MESSAGE };
    } else {
      before = solved.before;
      after = solved.after;
    }
  }

  const delta = {
    pooledM3: after.pooledM3 - before.pooledM3,
    leavingM3: after.leavingM3 - before.leavingM3,
    keptM3: after.keptM3 - before.keptM3,
  };

  const storage = computeStorageSize(after.leavingM3, allowedLeavingM3, tankDepthM);
  const doorsNow = evaluateDoorFloodRisk(project, D, after, thresholdsM, 0);

  // "What could help" — calculated, never guessed:
  // (a) Thresholds +15 cm and +30 cm higher
  const doorsPlus15 = evaluateDoorFloodRisk(project, D, after, thresholdsM, 0.15);
  const doorsPlus30 = evaluateDoorFloodRisk(project, D, after, thresholdsM, 0.30);
  const countIn = (list) => list.filter((d) => d.status === 'comes_in').length;

  // (b) 25% of paving changed to planting
  let paving25;
  const rPaving = clamp01(runoff?.paving, RUNOFF_ASSUMPTIONS.paving.value);
  const rPlant = clamp01(runoff?.planting, RUNOFF_ASSUMPTIONS.planting.value);
  const blendedPaving = rPaving * 0.75 + rPlant * 0.25;
  if (flat) {
    const fb25 = flatDesignBalance(D, rainMm, runoff, bareRunoff, 0.25);
    paving25 = {
      pooledM3: 0,
      leavingM3: fb25.after.leavingM3,
      keptM3: fb25.after.keptM3,
      leavingReductionM3: Math.max(0, after.leavingM3 - fb25.after.leavingM3),
    };
  } else {
    const input25 = buildRainGridInput(project, D, { rainMm, runoff: { ...runoff, paving: blendedPaving }, maxCells });
    const res25 = solveRainGrid(input25);
    paving25 = {
      pooledM3: res25.pooledM3 || 0,
      leavingM3: res25.leavingM3 || 0,
      keptM3: res25.keptM3 || 0,
      leavingReductionM3: Math.max(0, after.leavingM3 - (res25.leavingM3 || 0)),
    };
  }

  // (c) Storage of the calculated size
  const withStorage = storage.storageM3 != null
    ? {
        storageM3: storage.storageM3,
        tankAreaM2: storage.tankAreaM2,
        leavingAfterStorageM3: Math.max(0, after.leavingM3 - storage.storageM3),
      }
    : null;

  return {
    flat,
    honestLimit: RAIN_HONEST_LIMIT,
    before,
    after,
    delta,
    storage,
    doors: doorsNow,
    help: {
      thresholds15: { comesInNow: countIn(doorsNow), comesInAfter: countIn(doorsPlus15) },
      thresholds30: { comesInNow: countIn(doorsNow), comesInAfter: countIn(doorsPlus30) },
      paving25,
      withStorage,
    },
  };
}
