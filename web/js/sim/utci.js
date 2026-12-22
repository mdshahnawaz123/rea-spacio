// Outdoor Thermal Comfort — Universal Thermal Climate Index (UTCI).
// Operational polynomial from COST Action 730 / Bröde et al. (2012),
// "Deriving the operational procedure for the Universal Thermal Climate Index (UTCI)",
// International Journal of Biometeorology 56(3):481–494 (UTCI_a002.f90).
// Mean radiant temperature (Tmrt) uses a pedestrian-level (1.1 m) Stefan–Boltzmann
// radiant balance driven by 3D BVH direct-sun shade + upper-hemisphere Sky View Factor (SVF).
import * as THREE from 'three';
import { sunVector } from './sun.js';

const SIGMA = 5.670374419e-8; // Stefan-Boltzmann constant (W/m²·K⁴)
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Official UTCI saturation vapour pressure (hPa) at air temperature ta (°C). */
export function saturatedVaporPressureHPa(ta) {
  const g = [-2836.5744, -6028.076559, 19.54263612, -0.02737830188, 0.000016261698, 7.0229056e-10, -1.8680009e-13];
  const tk = ta + 273.15;
  let es = 2.7150305 * Math.log(tk);
  for (let i = 0; i < g.length; i++) es += g[i] * Math.pow(tk, i - 2);
  return Math.exp(es) * 0.01;
}

/**
 * Exact Bröde et al. (2012) / COST Action 730 6th-order UTCI operational polynomial.
 * @param {number} ta Air temperature (°C), operational domain [-50, +50]
 * @param {number} tmrt Mean radiant temperature (°C), dTr = tmrt - ta in [-30, +70]
 * @param {number} va10m Wind speed at 10 m height (m/s), clamped to [0.5, 17]
 * @param {number} rh Relative humidity (%), clamped to [5, 100]
 * @returns {number} UTCI equivalent temperature (°C)
 */
export function computeUTCI(ta, tmrt, va10m, rh) {
  const vel = Math.max(0.5, Math.min(17, Number(va10m) || 0.5));
  const rhClamped = Math.max(5, Math.min(100, Number(rh) || 50));
  const ehPa = saturatedVaporPressureHPa(ta) * (rhClamped / 100);
  const pa = ehPa / 10; // kPa
  const dTr = Math.max(-30, Math.min(70, tmrt - ta));

  const ta2 = ta * ta, ta3 = ta2 * ta, ta4 = ta3 * ta, ta5 = ta4 * ta, ta6 = ta5 * ta;
  const v2 = vel * vel, v3 = v2 * vel, v4 = v3 * vel, v5 = v4 * vel, v6 = v5 * vel;
  const d2 = dTr * dTr, d3 = d2 * dTr, d4 = d3 * dTr, d5 = d4 * dTr, d6 = d5 * dTr;
  const p2 = pa * pa, p3 = p2 * pa, p4 = p3 * pa, p5 = p4 * pa, p6 = p5 * pa;

  return (
    ta +
    0.607562052 +
    -0.0227712343 * ta +
    8.06470249e-4 * ta2 +
    -1.54271372e-4 * ta3 +
    -3.24651735e-6 * ta4 +
    7.32602852e-8 * ta5 +
    1.35959073e-9 * ta6 +
    -2.25836520 * vel +
    0.0880326035 * ta * vel +
    0.00216844454 * ta2 * vel +
    -1.53347087e-5 * ta3 * vel +
    -5.72983704e-7 * ta4 * vel +
    -2.55090145e-9 * ta5 * vel +
    -0.751269505 * v2 +
    -0.00408350271 * ta * v2 +
    -5.21670675e-5 * ta2 * v2 +
    1.94544667e-6 * ta3 * v2 +
    1.14099531e-8 * ta4 * v2 +
    0.158137256 * v3 +
    -6.57263143e-5 * ta * v3 +
    2.22697524e-7 * ta2 * v3 +
    -4.16117031e-8 * ta3 * v3 +
    -0.0127762753 * v4 +
    9.66891875e-6 * ta * v4 +
    2.52785852e-9 * ta2 * v4 +
    4.56306672e-4 * v5 +
    -1.74202546e-7 * ta * v5 +
    -5.91491269e-6 * v6 +
    0.398374029 * dTr +
    1.83945314e-4 * ta * dTr +
    -1.73754510e-4 * ta2 * dTr +
    -7.60781159e-7 * ta3 * dTr +
    3.77830287e-8 * ta4 * dTr +
    5.43079673e-10 * ta5 * dTr +
    -0.0200518269 * vel * dTr +
    8.92859837e-4 * ta * vel * dTr +
    3.45433048e-6 * ta2 * vel * dTr +
    -3.77925774e-7 * ta3 * vel * dTr +
    -1.69699377e-9 * ta4 * vel * dTr +
    1.69992415e-4 * v2 * dTr +
    -4.99204314e-5 * ta * v2 * dTr +
    2.47417178e-7 * ta2 * v2 * dTr +
    1.07596466e-8 * ta3 * v2 * dTr +
    8.49242932e-5 * v3 * dTr +
    1.35191328e-6 * ta * v3 * dTr +
    -6.21531254e-9 * ta2 * v3 * dTr +
    -4.99410301e-6 * v4 * dTr +
    -1.89489258e-8 * ta * v4 * dTr +
    8.15300114e-8 * v5 * dTr +
    7.55043090e-4 * d2 +
    -5.65095215e-5 * ta * d2 +
    -4.52166564e-7 * ta2 * d2 +
    2.46688878e-8 * ta3 * d2 +
    2.42674348e-10 * ta4 * d2 +
    1.54547250e-4 * vel * d2 +
    5.24110970e-6 * ta * vel * d2 +
    -8.75874982e-8 * ta2 * vel * d2 +
    -1.50743064e-9 * ta3 * vel * d2 +
    -1.56236307e-5 * v2 * d2 +
    -1.33895614e-7 * ta * v2 * d2 +
    2.49709824e-9 * ta2 * v2 * d2 +
    6.51711721e-7 * v3 * d2 +
    1.94960053e-9 * ta * v3 * d2 +
    -1.00361113e-8 * v4 * d2 +
    -1.21206673e-5 * d3 +
    -2.18203660e-7 * ta * d3 +
    7.51269482e-9 * ta2 * d3 +
    9.79063848e-11 * ta3 * d3 +
    1.25006734e-6 * vel * d3 +
    -1.81584736e-9 * ta * vel * d3 +
    -3.52197671e-10 * ta2 * vel * d3 +
    -3.36514630e-8 * v2 * d3 +
    1.35908359e-10 * ta * v2 * d3 +
    4.17032620e-10 * v3 * d3 +
    -1.30369025e-9 * d4 +
    4.13908461e-10 * ta * d4 +
    9.22652254e-12 * ta2 * d4 +
    -5.08220384e-9 * vel * d4 +
    -2.24730961e-11 * ta * vel * d4 +
    1.17139133e-10 * v2 * d4 +
    6.62154879e-10 * d5 +
    4.03863260e-13 * ta * d5 +
    1.95087203e-12 * vel * d5 +
    -4.73602469e-12 * d6 +
    5.12733497 * pa +
    -0.312788561 * ta * pa +
    -0.0196701861 * ta2 * pa +
    9.99690870e-4 * ta3 * pa +
    9.51738512e-6 * ta4 * pa +
    -4.66426341e-7 * ta5 * pa +
    0.548050612 * vel * pa +
    -0.00330552823 * ta * vel * pa +
    -0.00164119440 * ta2 * vel * pa +
    -5.16670694e-6 * ta3 * vel * pa +
    9.52692432e-7 * ta4 * vel * pa +
    -0.0429223622 * v2 * pa +
    0.00500845667 * ta * v2 * pa +
    1.00601257e-6 * ta2 * v2 * pa +
    -1.81748644e-6 * ta3 * v2 * pa +
    -1.25813502e-3 * v3 * pa +
    -1.79330391e-4 * ta * v3 * pa +
    2.34994441e-6 * ta2 * v3 * pa +
    1.29735808e-4 * v4 * pa +
    1.29064870e-6 * ta * v4 * pa +
    -2.28558686e-6 * v5 * pa +
    -0.0369476348 * dTr * pa +
    0.00162325322 * ta * dTr * pa +
    -3.14279680e-5 * ta2 * dTr * pa +
    2.59835559e-6 * ta3 * dTr * pa +
    -4.77136523e-8 * ta4 * dTr * pa +
    8.64203390e-3 * vel * dTr * pa +
    -6.87405181e-4 * ta * vel * dTr * pa +
    -9.13863872e-6 * ta2 * vel * dTr * pa +
    5.15916806e-7 * ta3 * vel * dTr * pa +
    -3.59217476e-5 * v2 * dTr * pa +
    3.28696511e-5 * ta * v2 * dTr * pa +
    -7.10542454e-7 * ta2 * v2 * dTr * pa +
    -1.24382300e-5 * v3 * dTr * pa +
    -7.38584400e-9 * ta * v3 * dTr * pa +
    2.20609296e-7 * v4 * dTr * pa +
    -7.32469180e-4 * d2 * pa +
    -1.87381964e-5 * ta * d2 * pa +
    4.80925239e-6 * ta2 * d2 * pa +
    -8.75492040e-8 * ta3 * d2 * pa +
    2.77862930e-5 * vel * d2 * pa +
    -5.06004592e-6 * ta * vel * d2 * pa +
    1.14325367e-7 * ta2 * vel * d2 * pa +
    2.53016723e-6 * v2 * d2 * pa +
    -1.72857035e-8 * ta * v2 * d2 * pa +
    -3.95079398e-8 * v3 * d2 * pa +
    -3.59413173e-7 * d3 * pa +
    7.04388046e-7 * ta * d3 * pa +
    -1.89309167e-8 * ta2 * d3 * pa +
    -4.79768731e-7 * vel * d3 * pa +
    7.96079978e-9 * ta * vel * d3 * pa +
    1.62897058e-9 * v2 * d3 * pa +
    3.94367674e-8 * d4 * pa +
    -1.18566247e-9 * ta * d4 * pa +
    3.34678041e-10 * vel * d4 * pa +
    -1.15606447e-10 * d5 * pa +
    -2.80626406 * p2 +
    0.548712484 * ta * p2 +
    -0.00399428410 * ta2 * p2 +
    -9.54009191e-4 * ta3 * p2 +
    1.93090978e-5 * ta4 * p2 +
    -0.308806365 * vel * p2 +
    0.0116952364 * ta * vel * p2 +
    4.95271903e-4 * ta2 * vel * p2 +
    -1.90710882e-5 * ta3 * vel * p2 +
    0.00210787756 * v2 * p2 +
    -6.98445738e-4 * ta * v2 * p2 +
    2.30109073e-5 * ta2 * v2 * p2 +
    4.17856590e-4 * v3 * p2 +
    -1.27043871e-5 * ta * v3 * p2 +
    -3.04620472e-6 * v4 * p2 +
    0.0514507424 * dTr * p2 +
    -0.00432510997 * ta * dTr * p2 +
    8.99281156e-5 * ta2 * dTr * p2 +
    -7.14663943e-7 * ta3 * dTr * p2 +
    -2.66016305e-4 * vel * dTr * p2 +
    2.63789586e-4 * ta * vel * dTr * p2 +
    -7.01199003e-6 * ta2 * vel * dTr * p2 +
    -1.06823306e-4 * v2 * dTr * p2 +
    3.61341136e-6 * ta * v2 * dTr * p2 +
    2.29748967e-7 * v3 * dTr * p2 +
    3.04788893e-4 * d2 * p2 +
    -6.42070836e-5 * ta * d2 * p2 +
    1.16257971e-6 * ta2 * d2 * p2 +
    7.68023384e-6 * vel * d2 * p2 +
    -5.47446896e-7 * ta * vel * d2 * p2 +
    -3.59937910e-8 * v2 * d2 * p2 +
    -4.36497725e-6 * d3 * p2 +
    1.68737969e-7 * ta * d3 * p2 +
    2.67489271e-8 * vel * d3 * p2 +
    3.23926897e-9 * d4 * p2 +
    -0.0353874123 * p3 +
    -0.221201190 * ta * p3 +
    0.0155126038 * ta2 * p3 +
    -2.63917279e-4 * ta3 * p3 +
    0.0453433455 * vel * p3 +
    -0.00432943862 * ta * vel * p3 +
    1.45389826e-4 * ta2 * vel * p3 +
    2.17508610e-4 * v2 * p3 +
    -6.66724702e-5 * ta * v2 * p3 +
    3.33217140e-5 * v3 * p3 +
    -0.00226921615 * dTr * p3 +
    3.80261982e-4 * ta * dTr * p3 +
    -5.45314314e-9 * ta2 * dTr * p3 +
    -7.96355448e-4 * vel * dTr * p3 +
    2.53458034e-5 * ta * vel * dTr * p3 +
    -6.31223658e-6 * v2 * dTr * p3 +
    3.02122035e-4 * d2 * p3 +
    -4.77403547e-6 * ta * d2 * p3 +
    1.73825715e-6 * vel * d2 * p3 +
    -4.09087898e-7 * d3 * p3 +
    0.614155345 * p4 +
    -0.0616755931 * ta * p4 +
    0.00133374846 * ta2 * p4 +
    0.00355375387 * vel * p4 +
    -5.13027851e-4 * ta * vel * p4 +
    1.02449757e-4 * v2 * p4 +
    -0.00148526421 * dTr * p4 +
    -4.11469183e-5 * ta * dTr * p4 +
    -6.80434415e-6 * vel * dTr * p4 +
    -9.77675906e-6 * d2 * p4 +
    0.0882773108 * p5 +
    -0.00301859306 * ta * p5 +
    0.00104452989 * vel * p5 +
    2.47090539e-4 * dTr * p5 +
    0.00148348065 * p6
  );
}

/** Official Bröde et al. (2012) UTCI thermal stress categories. */
export const UTCI_BANDS = [
  { key: 'extreme_heat', min: 46, max: Infinity, label: 'Extreme heat stress (> 46 °C)', color: '#7f1d1d' },
  { key: 'very_strong_heat', min: 38, max: 46, label: 'Very strong heat (38–46 °C)', color: '#dc2626' },
  { key: 'strong_heat', min: 32, max: 38, label: 'Strong heat (32–38 °C)', color: '#f97316' },
  { key: 'moderate_heat', min: 26, max: 32, label: 'Moderate heat (26–32 °C)', color: '#facc15' },
  { key: 'comfortable', min: 9, max: 26, label: 'No thermal stress (9–26 °C)', color: '#22c55e' },
  { key: 'slight_cold', min: 0, max: 9, label: 'Slight cold stress (0–9 °C)', color: '#38bdf8' },
  { key: 'moderate_cold', min: -13, max: 0, label: 'Moderate cold (−13–0 °C)', color: '#2563eb' },
  { key: 'strong_cold', min: -Infinity, max: -13, label: 'Strong/extreme cold (< −13 °C)', color: '#1e3a8a' },
];

export const UTCI_RAMP = [
  [0.00, '#1e3a8a'], // 0 °C
  [0.18, '#38bdf8'], // 9 °C
  [0.42, '#22c55e'], // 21 °C (comfortable peak)
  [0.54, '#84cc16'], // 27 °C
  [0.64, '#facc15'], // 32 °C
  [0.76, '#f97316'], // 38 °C
  [0.92, '#dc2626'], // 46 °C
  [1.00, '#7f1d1d'], // 50 °C
];

export function utciCategory(utci) {
  for (const b of UTCI_BANDS) {
    if (utci > b.min && utci <= b.max) return b;
  }
  return utci > 46 ? UTCI_BANDS[0] : UTCI_BANDS[UTCI_BANDS.length - 1];
}

/** Clear-sky direct normal (DNI) and diffuse horizontal (DHI) irradiance (W/m²) from solar altitude (Meinel/Hottel). */
export function clearSkyIrradiance(altRad) {
  if (!(altRad > 0.02)) return { dni: 0, dhi: 0, ghi: 0 };
  const sinA = Math.sin(altRad);
  const am = 1 / (sinA + 0.50572 * Math.pow(altRad * (180 / Math.PI) + 6.07995, -1.6364));
  const dni = 1353 * Math.pow(0.7, Math.pow(am, 0.678));
  const dhi = 0.12 * dni * sinA;
  return { dni, dhi, ghi: dni * sinA + dhi };
}

/**
 * Pedestrian-level (1.1 m) Mean Radiant Temperature Tmrt (°C) using Stefan–Boltzmann radiant balance
 * for a standing clothed person (Fanger 1970 projection factor, human shortwave absorptance a_k = 0.70,
 * emissivity eps_p = 0.97, urban paving albedo default 0.25).
 */
export function computePedestrianTmrt({ ta, svf = 0.7, inShade = false, sunAltRad = 0, dni, dhi, albedo = 0.25 }) {
  const irr = dni != null && dhi != null ? { dni, dhi, ghi: dni * Math.max(0, Math.sin(sunAltRad)) + dhi } : clearSkyIrradiance(sunAltRad);
  const altDeg = Math.max(0, Math.min(90, (sunAltRad * 180) / Math.PI));
  const fp = sunAltRad > 0.02 ? 0.308 * Math.cos(sunAltRad * (0.998 - (altDeg * altDeg) / 50000)) : 0;
  const direct = inShade ? 0 : irr.dni * fp;
  const groundRefl = (inShade ? irr.dhi * svf : irr.ghi) * albedo;
  const shortwaveAbs = 0.70 * (direct + 0.5 * (irr.dhi * svf + groundRefl));

  const taK = ta + 273.15;
  const epsSky = 0.82;
  const tSurfK = taK + (inShade ? 1.5 : 9.0 * Math.min(1, irr.ghi / 750));
  const longwaveIn = 0.5 * svf * epsSky * SIGMA * Math.pow(taK, 4) + (1 - 0.5 * svf) * SIGMA * Math.pow(tSurfK, 4);
  const tmrtK = Math.pow(Math.max(1, (shortwaveAbs + 0.97 * longwaveIn) / (0.97 * SIGMA)), 0.25);
  return tmrtK - 273.15;
}

/** 24-ray upper hemisphere directions (2 altitude rings × 12 azimuths) for fast pedestrian Sky View Factor. */
function hemisphereRays() {
  const dirs = [];
  for (const [elDeg, nAz] of [[20, 12], [55, 8], [80, 4]]) {
    const el = (elDeg * Math.PI) / 180, ce = Math.cos(el), se = Math.sin(el);
    for (let k = 0; k < nAz; k++) {
      const az = (2 * Math.PI * (k + 0.5)) / nAz;
      dirs.push([Math.sin(az) * ce, se, -Math.cos(az) * ce]);
    }
  }
  return dirs;
}
const HEMI_DIRS = hemisphereRays();
const _ray = new THREE.Ray();

function rayBlocked(bvh, o, d) {
  if (!bvh) return false;
  _ray.origin.set(o[0], o[1], o[2]);
  _ray.direction.set(d[0], d[1], d[2]);
  return !!bvh.raycastFirst(_ray, THREE.DoubleSide, 0.05, 1000);
}

/**
 * Run pedestrian-level (1.1 m) Outdoor Thermal Comfort (UTCI) study over open-space ground samples.
 * Works with or without online climate data (accepts user/ERA5 air temperature, RH, wind speed, date & hour).
 */
export async function runUtciStudy(ctx, onProgress) {
  const {
    bvh,
    samples = [],
    lat = 25.2,
    month = 6,
    day = 21,
    hour = 14,
    ta = 36,
    rh = 40,
    windSpeed = 3.0,
    albedo = 0.25,
    source = 'Design-day inputs',
  } = ctx;

  const sv = sunVector(lat, month, day, hour);
  const sunDir = [sv.x, sv.y, sv.z];
  const sunUp = sv.alt > 0.02;
  const irr = clearSkyIrradiance(sv.alt);

  const vals = new Float32Array(samples.length).fill(NaN);
  const counts = Object.fromEntries(UTCI_BANDS.map((b) => [b.key, 0]));
  let nGround = 0, nShaded = 0, nComfort = 0;
  let sumAll = 0, minUtci = Infinity, maxUtci = -Infinity;
  let sumSun = 0, nSun = 0, sumShade = 0, nShadeCnt = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.kind !== 'ground') continue;
    const pedPt = [s.p[0], (s.quad?.[0]?.[1] || 0) + 1.1, s.p[2]];
    const inShade = !sunUp || rayBlocked(bvh, pedPt, sunDir);
    let openRays = 0;
    for (const d of HEMI_DIRS) if (!rayBlocked(bvh, pedPt, d)) openRays++;
    const svf = openRays / HEMI_DIRS.length;
    const tmrt = computePedestrianTmrt({ ta, svf, inShade, sunAltRad: sv.alt, dni: irr.dni, dhi: irr.dhi, albedo });
    const vaEff = Math.max(0.5, Math.min(17, windSpeed * (0.45 + 0.55 * svf)));
    const u = computeUTCI(ta, tmrt, vaEff, rh);
    vals[i] = u;

    nGround++;
    if (inShade) { nShaded++; sumShade += u; nShadeCnt++; }
    else { sumSun += u; nSun++; }
    if (u >= 9 && u <= 26) nComfort++;
    sumAll += u;
    if (u < minUtci) minUtci = u;
    if (u > maxUtci) maxUtci = u;
    counts[utciCategory(u).key]++;

    if (i % 40 === 0) { onProgress?.(i / Math.max(1, samples.length)); await tick(); }
  }
  onProgress?.(1);

  const meanUtci = nGround ? sumAll / nGround : NaN;
  const meanSunlit = nSun ? sumSun / nSun : null;
  const meanShaded = nShadeCnt ? sumShade / nShadeCnt : null;
  const shadeCooling = meanSunlit != null && meanShaded != null ? Math.round((meanSunlit - meanShaded) * 10) / 10 : null;

  return {
    vals,
    groundCount: nGround,
    meanUtci: isFinite(meanUtci) ? Math.round(meanUtci * 10) / 10 : null,
    minUtci: isFinite(minUtci) ? Math.round(minUtci * 10) / 10 : null,
    maxUtci: isFinite(maxUtci) ? Math.round(maxUtci * 10) / 10 : null,
    comfortableShare: nGround ? (100 * nComfort) / nGround : 0,
    shadedShare: nGround ? (100 * nShaded) / nGround : 0,
    shadeCooling,
    categories: UTCI_BANDS.map((b) => ({
      ...b,
      count: counts[b.key],
      share: nGround ? (100 * counts[b.key]) / nGround : 0,
    })),
    inputs: { ta, rh, windSpeed, month, day, hour, lat, albedo, source, method: 'UTCI (Bröde et al. 2012)' },
  };
}
