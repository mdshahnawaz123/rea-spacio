// 3D Legal Zoning Envelope & Sky-Exposure Plane geometry + per-floor compliance check.
// Computes the maximum legal 3D buildable volume from the plot's buildable setback region,
// maximum height limit, and optional angular sky-exposure (daylight) plane step-back.
import * as P from './poly.js';
import { buildable } from './sitecalc.js';
import { massTop } from './model.js';

const r2 = (v) => Math.round(v * 100) / 100;

export const ENVELOPE_DEFAULTS = {
  enabled: false,
  skyPlane: false,
  skyPlaneBaseH: 15,   // m above ground where angular setback begins
  skyPlaneAngle: 60,   // degrees from horizontal (e.g. 45°, 60°, 70°)
};

/** Allowable horizontal buildable region at elevation `z` (m) under optional sky-exposure plane. */
export function envelopeRegionAt(baseBuildable, z, brief, opts = {}) {
  if (!baseBuildable?.length) return [];
  const maxH = Number.isFinite(Number(brief?.max_height)) ? Math.max(0, Number(brief.max_height)) : 90;
  if (z > maxH + 0.05) return [];
  if (!opts.skyPlane) return baseBuildable;
  const baseH = Math.max(0, Number(opts.skyPlaneBaseH) || 0);
  const angDeg = Math.max(15, Math.min(85, Number(opts.skyPlaneAngle) || 60));
  if (z <= baseH + 0.01) return baseBuildable;
  const inset = (z - baseH) / Math.tan((angDeg * Math.PI) / 180);
  if (inset <= 0.01) return baseBuildable;
  return P.clean(P.offset(baseBuildable, -inset, 'miter'), 0.05);
}

/**
 * Build ordered horizontal slices `[{ z, region }]` describing the 3D legal zoning envelope
 * from ground (`z = 0`) up to `brief.max_height` (or apex where sky-exposure plane closes).
 */
export function buildZoningEnvelope(site, brief, opts = {}) {
  const { region: baseB } = buildable(site, brief);
  const maxH = Number.isFinite(Number(brief?.max_height)) ? Math.max(1, Number(brief.max_height)) : 90;
  if (!baseB.length) {
    return { slices: [], maxHeight: maxH, baseArea: 0, maxVolume: 0, skyPlane: !!opts.skyPlane };
  }

  const slices = [{ z: 0, region: baseB }];
  if (!opts.skyPlane) {
    slices.push({ z: r2(maxH), region: baseB });
  } else {
    const baseH = Math.max(0, Math.min(maxH, Number(opts.skyPlaneBaseH) || 0));
    const angDeg = Math.max(15, Math.min(85, Number(opts.skyPlaneAngle) || 60));
    if (baseH > 0.1 && baseH < maxH - 0.1) {
      slices.push({ z: r2(baseH), region: baseB });
    }
    const steps = Math.max(2, Math.min(8, Math.ceil((maxH - baseH) / 10)));
    for (let k = 1; k <= steps; k++) {
      const z = baseH + ((maxH - baseH) * k) / steps;
      const reg = envelopeRegionAt(baseB, z, brief, { ...opts, skyPlane: true, skyPlaneBaseH: baseH, skyPlaneAngle: angDeg });
      if (!reg.length || P.regionArea(reg) < 1) {
        // Binary search approximate apex where region closes
        let lo = slices[slices.length - 1].z, hi = z;
        for (let it = 0; it < 12; it++) {
          const mid = (lo + hi) / 2;
          const rMid = envelopeRegionAt(baseB, mid, brief, { ...opts, skyPlane: true, skyPlaneBaseH: baseH, skyPlaneAngle: angDeg });
          if (rMid.length && P.regionArea(rMid) >= 1) lo = mid; else hi = mid;
        }
        const rApex = envelopeRegionAt(baseB, lo, brief, { ...opts, skyPlane: true, skyPlaneBaseH: baseH, skyPlaneAngle: angDeg });
        if (rApex.length && lo > slices[slices.length - 1].z + 0.1) slices.push({ z: r2(lo), region: rApex });
        break;
      }
      slices.push({ z: r2(z), region: reg });
    }
  }

  // Approximate enclosed envelope volume (m³) by trapezoidal integration of slice areas
  let maxVolume = 0;
  for (let i = 0; i < slices.length - 1; i++) {
    const a0 = P.regionArea(slices[i].region), a1 = P.regionArea(slices[i + 1].region);
    maxVolume += 0.5 * (a0 + a1) * (slices[i + 1].z - slices[i].z);
  }

  return {
    slices,
    maxHeight: r2(slices[slices.length - 1].z),
    baseArea: r2(P.regionArea(baseB)),
    maxVolume: Math.round(maxVolume),
    skyPlane: !!opts.skyPlane,
    skyPlaneBaseH: opts.skyPlane ? r2(Number(opts.skyPlaneBaseH) || 0) : null,
    skyPlaneAngle: opts.skyPlane ? r2(Number(opts.skyPlaneAngle) || 60) : null,
  };
}

/**
 * Check every building mass against the 3D legal zoning envelope (setbacks, max_height, and optional sky-exposure plane).
 * Returns `{ compliant, violations, exceedingIds, totalEncroachmentM2, maxHeightOverM }`.
 */
export function checkZoningEnvelope(masses, site, brief, opts = {}) {
  const { region: baseB } = buildable(site, brief);
  const maxH = Number.isFinite(Number(brief?.max_height)) ? Math.max(0, Number(brief.max_height)) : 90;
  const tolB = baseB.length ? P.offset(baseB, 0.05, 'miter') : [];

  const violations = [];
  const exceedingIds = new Set();
  let totalEncroachmentM2 = 0;
  let maxHeightOverM = 0;

  for (const m of masses || []) {
    if (!m?.shapes?.length) continue;
    const top = massTop(m);
    const heightOver = Math.max(0, top - maxH);
    const setbackOut = tolB.length ? P.regionArea(P.difference(m.shapes, tolB)) : P.regionArea(m.shapes);

    let skyPlaneOut = 0;
    let worstFloor = null;
    if (opts.skyPlane && top > (Number(opts.skyPlaneBaseH) || 0) + 0.05) {
      const nFloors = Math.max(1, m.floors || 1);
      const ftf = m.ftf || 3.2;
      for (let f = 0; f < nFloors; f++) {
        const zTop = (m.base || 0) + (f + 1) * ftf;
        if (zTop > maxH + 0.05) continue;
        const allow = envelopeRegionAt(baseB, zTop, brief, opts);
        const allowTol = allow.length ? P.offset(allow, 0.05, 'miter') : [];
        const outArea = allowTol.length ? P.regionArea(P.difference(m.shapes, allowTol)) : P.regionArea(m.shapes);
        if (outArea > skyPlaneOut) {
          skyPlaneOut = outArea;
          worstFloor = f + 1;
        }
      }
    }

    if (heightOver > 0.05 || setbackOut > 0.5 || skyPlaneOut > 0.5) {
      exceedingIds.add(m.id);
      totalEncroachmentM2 += Math.max(setbackOut, skyPlaneOut);
      maxHeightOverM = Math.max(maxHeightOverM, heightOver);
      violations.push({
        id: m.id,
        name: m.name || 'Building',
        heightOver: r2(heightOver),
        setbackOut: r2(setbackOut),
        skyPlaneOut: r2(skyPlaneOut),
        worstFloor,
      });
    }
  }

  return {
    compliant: violations.length === 0,
    violations,
    exceedingIds: [...exceedingIds],
    totalEncroachmentM2: r2(totalEncroachmentM2),
    maxHeightOverM: r2(maxHeightOverM),
  };
}
