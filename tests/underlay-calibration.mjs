// Unit tests for calibrated site image underlay math (2-point scale + rotation alignment + fit-to-plot)
import assert from 'node:assert/strict';
import {
  normalizeUnderlay,
  fitUnderlayToPlot,
  underlayCorners,
  calibrateUnderlayTwoPoints,
} from '../web/js/underlay.js';

const plot = [[0, 0], [100, 0], [100, 80], [0, 80]];

// Helper: map a normalized local UV point on the underlay to plan (x, y)
function uvToPlan(u, s, t) {
  const lx = s * u.w, ly = t * u.w * u.aspect;
  const rad = ((u.rot || 0) * Math.PI) / 180;
  return [
    u.x + lx * Math.cos(rad) - ly * Math.sin(rad),
    u.y + lx * Math.sin(rad) + ly * Math.cos(rad),
  ];
}

// 1. Normalization & fitToPlot preserve true aspect ratio and center on plot
const raw = normalizeUnderlay({ src: 'data:image/png;base64,AA==', name: 'survey.png', aspect: 0.5 }, plot);
assert.equal(raw.aspect, 0.5);
assert.equal(raw.visible, true);
assert.equal(raw.locked, false);

const fitted = fitUnderlayToPlot(raw, plot, 1.5);
assert.equal(fitted.x, 50);
assert.equal(fitted.y, 40);
assert.equal(fitted.w, 240); // max(100*1.5=150, 80*1.5/0.5=240)
assert.equal(underlayCorners(fitted).length, 4);

// 2. Pure 2-point scale calibration (without rotation change)
// Pick two known local points on the image: (-0.25, -0.1) and (+0.25, -0.1) -> current distance = 0.5 * 240 = 120 m
const u0 = { ...fitted, rot: 20 };
const ptA = uvToPlan(u0, -0.25, -0.1);
const ptB = uvToPlan(u0, 0.25, -0.1);
const distBefore = Math.hypot(ptB[0] - ptA[0], ptB[1] - ptA[1]);
assert.ok(Math.abs(distBefore - 120) < 1e-6);

const res1 = calibrateUnderlayTwoPoints(u0, ptA, ptB, 60);
assert.equal(res1.ok, true);
assert.ok(Math.abs(res1.factor - 0.5) < 1e-4);
assert.ok(Math.abs(res1.underlay.w - 120) < 0.05);
assert.equal(res1.underlay.rot, 20);
// Verify ptA stays pinned and new distance between the same image UV points equals 60 m
const ptA1 = uvToPlan(res1.underlay, -0.25, -0.1);
const ptB1 = uvToPlan(res1.underlay, 0.25, -0.1);
assert.ok(Math.hypot(ptA1[0] - ptA[0], ptA1[1] - ptA[1]) < 0.05, 'anchor point ptA must stay pinned');
assert.ok(Math.abs(Math.hypot(ptB1[0] - ptA1[0], ptB1[1] - ptA1[1]) - 60) < 0.05, 'scaled distance must equal 60 m');

// 3. 2-point scale calibration WITH horizontal alignment (0°)
const res2 = calibrateUnderlayTwoPoints(u0, ptA, ptB, 90, { alignAngleDeg: 0 });
assert.equal(res2.ok, true);
assert.ok(Math.abs(res2.underlay.w - 180) < 0.05);
assert.ok(Math.abs(res2.underlay.rot) < 0.05, `expected rot ~0°, got ${res2.underlay.rot}`);
const ptA2 = uvToPlan(res2.underlay, -0.25, -0.1);
const ptB2 = uvToPlan(res2.underlay, 0.25, -0.1);
assert.ok(Math.hypot(ptA2[0] - ptA[0], ptA2[1] - ptA[1]) < 0.05, 'anchor point ptA must stay pinned after rotate+scale');
assert.ok(Math.abs((ptB2[0] - ptA2[0]) - 90) < 0.05, 'aligned vector dx must be +90 m');
assert.ok(Math.abs(ptB2[1] - ptA2[1]) < 0.05, 'aligned vector dy must be 0 m');

// 4. Error validation
assert.equal(calibrateUnderlayTwoPoints(u0, [10, 10], [10.01, 10], 50).ok, false);
assert.equal(calibrateUnderlayTwoPoints(u0, [0, 0], [10, 0], -5).ok, false);
assert.equal(calibrateUnderlayTwoPoints(u0, [0, 0], [10, 0], NaN).ok, false);
assert.equal(calibrateUnderlayTwoPoints(null, [0, 0], [10, 0], 50).ok, false);

console.log('underlay-calibration tests: PASS');
