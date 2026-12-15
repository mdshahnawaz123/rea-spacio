// Calibrated site image underlay: normalization, fit-to-plot, and exact 2-point scale + alignment math.
// Plan coordinates: +x East, +y North; rotation `rot` is degrees counter-clockwise in plan (matching scene.js).
import * as P from './poly.js';

const r2 = (v) => Math.round(v * 100) / 100;
const normDeg = (deg) => {
  let d = ((deg % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return r2(d);
};

/** Ensure an underlay object has complete, valid fields without altering existing data. */
export function normalizeUnderlay(u, plot) {
  if (!u || !u.src) return null;
  const b = Array.isArray(plot) && plot.length >= 3 ? P.bbox(plot) : { x0: 0, x1: 100, y0: 0, y1: 100, w: 100, h: 100 };
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const aspect = isFinite(u.aspect) && u.aspect > 0 ? u.aspect : 1;
  const w = isFinite(u.w) && u.w > 0.5 ? u.w : Math.max(20, Math.round(Math.max(b.w, b.h) * 2));
  return {
    src: u.src,
    name: u.name || 'Site image',
    aspect,
    w: r2(w),
    rot: isFinite(u.rot) ? r2(u.rot) : 0,
    x: isFinite(u.x) ? r2(u.x) : r2(cx),
    y: isFinite(u.y) ? r2(u.y) : r2(cy),
    opacity: isFinite(u.opacity) ? Math.max(0.05, Math.min(1, u.opacity)) : 0.85,
    visible: u.visible !== false,
    locked: !!u.locked,
    ...(u.calibrated ? { calibrated: u.calibrated } : {}),
  };
}

/** Return the 4 plan corners [x, y] of the underlay image in world metres. */
export function underlayCorners(u) {
  const hw = (u.w || 0) / 2, hh = hw * (u.aspect || 1);
  const rad = ((u.rot || 0) * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
  const cx = u.x || 0, cy = u.y || 0;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) => [
    cx + lx * c - ly * s,
    cy + lx * s + ly * c,
  ]);
}

/** Center and size the underlay cleanly around the plot bounding box. */
export function fitUnderlayToPlot(u, plot, marginFactor = 1.6) {
  if (!u || !u.src) return null;
  const base = normalizeUnderlay(u, plot);
  const b = Array.isArray(plot) && plot.length >= 3 ? P.bbox(plot) : { x0: 0, x1: 100, y0: 0, y1: 100, w: 100, h: 100 };
  const aspect = base.aspect || 1;
  const wByX = Math.max(10, b.w * marginFactor);
  const wByY = Math.max(10, (b.h * marginFactor) / aspect);
  return {
    ...base,
    w: r2(Math.max(wByX, wByY)),
    x: r2((b.x0 + b.x1) / 2),
    y: r2((b.y0 + b.y1) / 2),
  };
}

/**
 * Calibrate underlay scale (and optionally orientation) from two clicked plan points `ptA`, `ptB`
 * whose true real-world separation is `realMeters`.
 *
 * Geometry:
 * - Scales `u.w` by `k = realMeters / dist(ptA, ptB)` while anchoring `ptA` in place
 *   so the user's first reference point stays pinned to the exact same site coordinate.
 * - If `opts.alignAngleDeg` is finite (e.g. `0` for East/horizontal or plot road angle),
 *   rotates the underlay around `ptA` so the vector `ptA -> ptB` aligns with `alignAngleDeg`.
 */
export function calibrateUnderlayTwoPoints(u, ptA, ptB, realMeters, opts = {}) {
  if (!u || !u.src) return { ok: false, error: 'No site image loaded.' };
  if (!Array.isArray(ptA) || !Array.isArray(ptB) || ptA.length < 2 || ptB.length < 2) {
    return { ok: false, error: 'Two reference points are required.' };
  }
  const real = Number(realMeters);
  if (!isFinite(real) || real <= 0.05 || real > 100000) {
    return { ok: false, error: 'Enter a valid real-world distance in metres (greater than 0.05 m).' };
  }
  const dx = ptB[0] - ptA[0], dy = ptB[1] - ptA[1];
  const measured = Math.hypot(dx, dy);
  if (!isFinite(measured) || measured < 0.05) {
    return { ok: false, error: 'Reference points are too close together. Pick two distinct points on the image.' };
  }

  const k = real / measured;
  const newW = u.w * k;
  if (!isFinite(newW) || newW < 1 || newW > 500000) {
    return { ok: false, error: 'Resulting image width is out of range. Check the entered distance.' };
  }

  // Scale center relative to anchor ptA
  const cxScaled = ptA[0] + (u.x - ptA[0]) * k;
  const cyScaled = ptA[1] + (u.y - ptA[1]) * k;

  let newX = cxScaled, newY = cyScaled, newRot = u.rot || 0;
  let alignedTo = null;

  if (opts.alignAngleDeg != null && isFinite(Number(opts.alignAngleDeg))) {
    const curRad = Math.atan2(dy, dx);
    const tgtDeg = Number(opts.alignAngleDeg);
    const tgtRad = (tgtDeg * Math.PI) / 180;
    const dRad = tgtRad - curRad;
    const rx = cxScaled - ptA[0], ry = cyScaled - ptA[1];
    newX = ptA[0] + rx * Math.cos(dRad) - ry * Math.sin(dRad);
    newY = ptA[1] + rx * Math.sin(dRad) + ry * Math.cos(dRad);
    newRot = normDeg(newRot + (dRad * 180) / Math.PI);
    alignedTo = r2(tgtDeg);
  }

  return {
    ok: true,
    measured: r2(measured),
    realMeters: r2(real),
    factor: Math.round(k * 10000) / 10000,
    underlay: {
      ...u,
      w: r2(newW),
      x: r2(newX),
      y: r2(newY),
      rot: r2(newRot),
      visible: true,
      calibrated: {
        measured: r2(measured),
        realMeters: r2(real),
        factor: Math.round(k * 10000) / 10000,
        alignedTo,
        at: Date.now(),
      },
    },
  };
}
