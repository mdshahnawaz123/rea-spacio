// T-031: Per-building, per-orientation facade studies (N, E, S, W):
// WWR %, window module/height/sill, horizontal & vertical shading fins, and live early-design
// solar radiation & BRE average daylight factor (ADF) estimates using sim/sun.js (same clear-sky ASHRAE model as sim/analysis.js).
import * as P from './poly.js';
import { sunVector, daysInMonth } from './sim/sun.js';

export const ORIENTATIONS = ['N', 'E', 'S', 'W'];
export const ORIENTATION_LABELS = { N: 'North', E: 'East', S: 'South', W: 'West' };
export const FACADE_ESTIMATE_LABEL = 'Early-design estimate (clear-sky ASHRAE solar & BRE ADF; not a full dynamic simulation).';

// Same clear-sky ASHRAE constants used in web/js/sim/analysis.js
const ASH = {
  A: [1202, 1187, 1164, 1130, 1106, 1092, 1093, 1107, 1136, 1166, 1190, 1204],
  B: [0.141, 0.142, 0.149, 0.164, 0.177, 0.185, 0.186, 0.182, 0.165, 0.152, 0.144, 0.141],
  C: [0.103, 0.104, 0.109, 0.120, 0.130, 0.137, 0.138, 0.134, 0.121, 0.111, 0.106, 0.103],
};

/**
 * Classify an outward plan normal [nx, ny] into N, E, S, or W.
 * In REA Spacio plan coordinates: +Y = North, +X = East, -Y = South, -X = West.
 */
export function orientationFromNormal(nx, ny) {
  if (Math.abs(ny) >= Math.abs(nx)) return ny >= 0 ? 'N' : 'S';
  return nx >= 0 ? 'E' : 'W';
}

export function hasFacadeStudy(m) {
  const fs = m?.facadeStudy;
  if (!fs || typeof fs !== 'object') return false;
  return ORIENTATIONS.some((ori) => {
    const o = fs[ori];
    if (!o || typeof o !== 'object') return false;
    return [o.wwr, o.window_w, o.window_h, o.window_spacing, o.sill, o.hFinDepth, o.hFinSpacing, o.vFinDepth, o.vFinSpacing]
      .some((v) => v !== null && v !== undefined && v !== '' && Number(v) > 0);
  });
}

/**
 * Resolve effective window & fin parameters for one facade orientation on building `m`.
 * Defaults inherit `details` and project WWR, so untouched buildings stay identical.
 */
export function resolveOrientationSpec(m, ori, details, projectWwrPct = 40, floorH = 3.2) {
  const raw = m?.facadeStudy?.[ori] || {};
  const numOr = (v, fb) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fb);

  const spacing = Math.max(0.8, Math.min(12, numOr(raw.window_spacing, details.window_spacing)));
  const sill = Math.max(0, Math.min(3, numOr(raw.sill, details.sill)));
  const maxWinH = Math.max(0.25, floorH - details.slab - sill - 0.15);
  let winH = Math.min(maxWinH, Math.max(0.25, numOr(raw.window_h, details.window_h)));
  let winW = Math.max(0.3, numOr(raw.window_w, details.window_w));

  const targetWwrPct = numOr(raw.wwr, null);
  if (targetWwrPct !== null) {
    const clamped = Math.max(0, Math.min(90, targetWwrPct));
    const targetAreaPerModule = (clamped / 100) * spacing * floorH;
    // If the user explicitly set wwr (and didn't manually pin window_w), size window_w (and height if needed) to achieve target WWR
    if (raw.window_w === null || raw.window_w === undefined || raw.window_w === '') {
      const maxW = Math.max(0.3, spacing - 0.12);
      if (targetAreaPerModule <= 0.01) {
        winW = 0;
        winH = 0;
      } else {
        winW = Math.min(maxW, targetAreaPerModule / Math.max(0.25, winH));
        // If capped by module width, allow window height to grow up to maxWinH to reach requested WWR
        if (winW >= maxW - 1e-4 && raw.window_h == null) {
          winH = Math.min(maxWinH, Math.max(winH, targetAreaPerModule / maxW));
        }
      }
    }
  }

  const hFinDepth = Math.max(0, Math.min(4, numOr(raw.hFinDepth, 0)));
  const hFinSpacing = Math.max(0, Math.min(10, numOr(raw.hFinSpacing, 0)));
  const vFinDepth = Math.max(0, Math.min(4, numOr(raw.vFinDepth, 0)));
  const vFinSpacing = Math.max(0, Math.min(12, numOr(raw.vFinSpacing, 0)));

  return {
    ori,
    wwrTarget: targetWwrPct,
    projectWwrPct,
    window_w: winW,
    window_h: winH,
    window_spacing: spacing,
    sill,
    hFinDepth,
    hFinSpacing,
    vFinDepth,
    vFinSpacing,
  };
}

/**
 * Compute per-orientation shading transmission factors (direct solar & diffuse sky view)
 * for a vertical facade facing azimuth `azRad` (0 = North, PI/2 = East, PI = South, -PI/2 = West)
 * with horizontal fins (depth hFinDepth, vertical spacing hSpan) and vertical fins (depth vFinDepth, spacing vSpan).
 */
export function finShadingFactors({ hFinDepth = 0, hSpan = 2.0, vFinDepth = 0, vSpan = 2.5 }) {
  const hd = Math.max(0, hFinDepth);
  const vd = Math.max(0, vFinDepth);
  const hs = Math.max(0.35, hSpan);
  const vs = Math.max(0.35, vSpan);

  // Sky view reduction factor for diffuse sky / daylight (horizon to zenith obstruction angle)
  const hAngle = hd > 0 ? Math.atan2(hd, hs) : 0; // rad of zenith blocked by overhang
  const vAngle = vd > 0 ? Math.atan2(vd, vs) : 0; // rad of lateral hemisphere blocked by side fins
  const diffuseFactor = Math.max(0.25, Math.cos(hAngle) * Math.cos(vAngle * 0.7));

  return {
    diffuseFactor,
    /** Fraction of direct sun beam reaching glazing for sun direction [sx, sy, sz] (world: +X E, +Y up, -Z N) and outward normal [nx, nz]. */
    beamTransmittance(sx, sy, sz, nx, nz) {
      if (sy <= 0.01) return 0;
      const cosInc = sx * nx + sz * nz;
      if (cosInc <= 0.01) return 0;
      // Tangent vector along facade in XZ plane
      const tx = -nz, tz = nx;
      const sinHoriz = Math.abs(sx * tx + sz * tz);
      // Profile altitude angle in vertical plane perpendicular to facade
      const tanProfile = sy / Math.max(0.05, cosInc);
      const hShaded = hd > 0 ? Math.min(1, (hd * tanProfile) / hs) : 0;
      // Horizontal shadow angle across facade
      const tanHoriz = sinHoriz / Math.max(0.05, cosInc);
      const vShaded = vd > 0 ? Math.min(1, (vd * tanHoriz) / vs) : 0;
      return Math.max(0, (1 - hShaded) * (1 - vShaded));
    },
  };
}

const ORI_NORMALS_WORLD = {
  // World coords matching sim/sun.js (sunVector): +X = East, +Y = Up, -Z = North, +Z = South
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0],
};

function clearSkySuns(lat) {
  const suns = [];
  for (let mo = 1; mo <= 12; mo++) {
    for (let h = 4.5; h <= 19.5; h += 1) {
      const v = sunVector(lat, mo, 21, h);
      if (v.alt <= 0.02) continue;
      const dni = ASH.A[mo - 1] * Math.exp(-ASH.B[mo - 1] / Math.sin(v.alt));
      suns.push({ x: v.x, y: v.y, z: v.z, dni, dhi: ASH.C[mo - 1] * dni, days: daysInMonth(mo) });
    }
  }
  return suns;
}

/**
 * Compute per-orientation facade study metrics for building `m`:
 * facade area, glazed area, achieved WWR %, annual solar radiation on glazing (unshaded vs with fins),
 * and early-design BRE average daylight factor (ADF) estimate.
 */
// The facade system of a building, given by the modules that own it (parametric.js registers it: they import this file).
let systemOf = null;
export const readFacadeFrom = (fn) => { systemOf = fn; };

export function evaluateFacadeStudy(m, project, { buildingPartsFn, detailsOfFn, bodyHeightFn } = {}) {
  const lat = Number.isFinite(project?.site?.origin?.lat) ? project.site.origin.lat : 25.20;
  const projectWwr = Math.max(0, Math.min(100, Number(project?.units?.wwr) || 40));
  const hTotal = bodyHeightFn ? bodyHeightFn(m) : (m.floors || 1) * (m.ftf || 3.2);
  const d = detailsOfFn ? detailsOfFn(m) : {
    slab: 0.2, sill: 0.6, window_w: 1.3, window_h: 1.8, window_spacing: 3.0,
  };

  // Measure opaque + glazed gross facade area per orientation directly from footprint edges
  const byOri = Object.fromEntries(ORIENTATIONS.map((ori) => [ori, {
    ori,
    label: ORIENTATION_LABELS[ori],
    facadeArea: 0,
    glazedArea: 0,
    windowCount: 0,
    finCount: 0,
    achievedWwr: 0,
    spec: resolveOrientationSpec(m, ori, d, projectWwr, m.ftf || 3.2),
  }]));

  for (const s of m.shapes || []) {
    for (const ring of [P.ccw(s.outer), ...(s.holes || []).map(P.cw)]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.05) continue;
        // Outward normal of CCW outer ring is [dy/L, -dx/L]
        const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
        const ori = orientationFromNormal(nx, ny);
        byOri[ori].facadeArea += L * hTotal;
      }
    }
  }

  // Sum actual glazed area and fin count from buildingParts(m) when detailed or facadeStudy configured
  const system = systemOf?.(m) || null;
  if (system) for (const ori of ORIENTATIONS) {      // a facade system: its own walls, glass and shading
    const row = byOri[ori], g = system.glass.byOri[ori], s = system.shading[ori];
    row.facadeArea = g.area; row.glazedArea = g.glass; row.windowCount = s.windows; row.finCount = s.fins; row.system = true;
    row.spec = { ...row.spec, wwrTarget: null, window_h: s.window_h || row.spec.window_h, window_spacing: s.bay || row.spec.window_spacing, sill: s.sill, hFinDepth: s.hFinDepth, hFinSpacing: s.hFinSpacing, vFinDepth: s.vFinDepth, vFinSpacing: s.vFinSpacing };
  }
  const hasStudy = !system && hasFacadeStudy(m);
  const parts = !system && (m.details || hasStudy) && buildingPartsFn ? buildingPartsFn(m, project) : null;
  if (system) { /* measured above */ } else if (parts && (parts.windows.length > 0 || hasStudy)) {
    for (const w of parts.windows || []) {
      const ori = w.ori || orientationFromNormal(Math.sin(w.angle), -Math.cos(w.angle));
      if (byOri[ori]) {
        byOri[ori].glazedArea += (w.w || 0) * (w.h || 0);
        byOri[ori].windowCount += 1;
      }
    }
    for (const fn of parts.fins || []) {
      const ori = fn.ori || orientationFromNormal(Math.sin(fn.angle), -Math.cos(fn.angle));
      if (byOri[ori]) byOri[ori].finCount += 1;
    }
  } else {
    // Legacy mass without details or facadeStudy: uses project-wide WWR
    for (const ori of ORIENTATIONS) {
      byOri[ori].glazedArea = byOri[ori].facadeArea * (projectWwr / 100);
    }
  }

  const suns = clearSkySuns(lat);
  const roomDepth = Math.max(3, Number(project?.units?.unit_depth) || 9);
  const ftf = Math.max(2.6, Number(m.ftf) || 3.2);
  const T = 0.68, M = 0.9, R = 0.5;
  const vscClear = 39.6; // unobstructed vertical sky component (%)

  let totalFacade = 0, totalGlazed = 0;
  let weightedSolarBase = 0, weightedSolarCurrent = 0;
  let weightedAdfBase = 0, weightedAdfCurrent = 0;

  for (const ori of ORIENTATIONS) {
    const row = byOri[ori];
    row.achievedWwr = row.facadeArea > 0.01 ? (100 * row.glazedArea) / row.facadeArea : 0;
    const sp = row.spec;
    const hSpan = sp.hFinSpacing > 0 ? sp.hFinSpacing : Math.max(0.5, sp.window_h || 1.8);
    const vSpan = sp.vFinSpacing > 0 ? sp.vFinSpacing : Math.max(0.5, sp.window_spacing || 3.0);
    const sf = finShadingFactors({ hFinDepth: sp.hFinDepth, hSpan, vFinDepth: sp.vFinDepth, vSpan });
    const [nx, nz] = ORI_NORMALS_WORLD[ori];

    let whBase = 0, whShaded = 0;
    for (const u of suns) {
      const cosI = u.x * nx + u.z * nz;
      const directBase = cosI > 0.01 ? u.dni * cosI : 0;
      const diffBase = u.dhi * 0.5;
      const beamFrac = directBase > 0 ? sf.beamTransmittance(u.x, u.y, u.z, nx, nz) : 0;
      const diffShaded = diffBase * sf.diffuseFactor;
      whBase += (directBase + diffBase) * u.days;
      whShaded += (directBase * beamFrac + diffShaded) * u.days;
    }
    const solarBase = whBase / 1000; // kWh/m²·yr on glazing
    const solarCurrent = whShaded / 1000;
    const solarDeltaPct = solarBase > 0.01 ? (100 * (solarCurrent - solarBase)) / solarBase : 0;

    // Early-design BRE ADF (same formula as sim/analysis.js): baseline (project WWR, unshaded) vs current (achieved WWR + fin SVF)
    const wMod = Math.max(3, sp.window_spacing);
    const hInt = Math.max(2.2, ftf - 0.35);
    const A_surf = 2 * (wMod * roomDepth + wMod * hInt + roomDepth * hInt);
    const AwBase = (projectWwr / 100) * wMod * hInt;
    const AwCurr = (row.achievedWwr / 100) * wMod * hInt;
    const thetaBase = Math.min(90, (90 * vscClear) / 39.6);
    const thetaCurr = thetaBase * sf.diffuseFactor;
    const adfBase = (T * AwBase * thetaBase * M) / (A_surf * (1 - R * R));
    const adfCurrent = (T * AwCurr * thetaCurr * M) / (A_surf * (1 - R * R));
    const adfDeltaPct = adfBase > 0.001 ? (100 * (adfCurrent - adfBase)) / adfBase : 0;

    row.facadeArea = Math.round(row.facadeArea * 10) / 10;
    row.glazedArea = Math.round(row.glazedArea * 10) / 10;
    row.achievedWwr = Math.round(row.achievedWwr * 10) / 10;
    row.diffuseFactor = Math.round(sf.diffuseFactor * 1000) / 1000;
    row.solarBaselineKwh = Math.round(solarBase);
    row.solarCurrentKwh = Math.round(solarCurrent);
    row.solarDeltaPct = Math.round(solarDeltaPct * 10) / 10;
    row.adfBaseline = Math.round(adfBase * 100) / 100;
    row.adfCurrent = Math.round(adfCurrent * 100) / 100;
    row.adfDeltaPct = Math.round(adfDeltaPct * 10) / 10;

    totalFacade += row.facadeArea;
    totalGlazed += row.glazedArea;
    weightedSolarBase += row.glazedArea * solarBase;
    weightedSolarCurrent += row.glazedArea * solarCurrent;
    weightedAdfBase += row.facadeArea * adfBase;
    weightedAdfCurrent += row.facadeArea * adfCurrent;
  }

  const overallWwr = totalFacade > 0.01 ? (100 * totalGlazed) / totalFacade : 0;
  const avgSolarBase = totalGlazed > 0.01 ? weightedSolarBase / totalGlazed : 0;
  const avgSolarCurr = totalGlazed > 0.01 ? weightedSolarCurrent / totalGlazed : 0;
  const avgAdfBase = totalFacade > 0.01 ? weightedAdfBase / totalFacade : 0;
  const avgAdfCurr = totalFacade > 0.01 ? weightedAdfCurrent / totalFacade : 0;

  return {
    buildingId: m.id,
    buildingName: m.name || 'Building',
    label: FACADE_ESTIMATE_LABEL,
    system: !!system,
    totalFacadeArea: Math.round(totalFacade * 10) / 10,
    totalGlazedArea: Math.round(totalGlazed * 10) / 10,
    overallWwr: Math.round(overallWwr * 10) / 10,
    avgSolarBaselineKwh: Math.round(avgSolarBase),
    avgSolarCurrentKwh: Math.round(avgSolarCurr),
    solarDeltaPct: avgSolarBase > 0.01 ? Math.round(((100 * (avgSolarCurr - avgSolarBase)) / avgSolarBase) * 10) / 10 : 0,
    avgAdfBaseline: Math.round(avgAdfBase * 100) / 100,
    avgAdfCurrent: Math.round(avgAdfCurr * 100) / 100,
    orientations: ORIENTATIONS.map((ori) => byOri[ori]),
    byOrientation: byOri,
  };
}
