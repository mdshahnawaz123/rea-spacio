// Simulation benchmarks against references independent of the app's own code:
//  - sun position: NOAA's solar calculator algorithm (Meeus, "Astronomical Algorithms", ch. 25), written here
//    separately, and the textbook noon altitude 90° − |latitude − declination|;
//  - vertical sky component: BRE 209 (Littlefair, "Site layout planning for daylight and sunlight", 3rd ed. 2022):
//    an unobstructed vertical window has VSC 39.6% (CIE overcast sky), and a continuous obstruction at 25° above
//    the horizontal gives about 27%. The 25° case is also integrated finely here as a second reference.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
const { sunPosition, sunriseSunset, setSunSite, equationOfTime, clockFromSolar } = await import('../web/js/sim/sun.js');
setSunSite({ lon: 55.27, year: 2026 });
const { skyAt } = await import('../web/js/sim/analysis.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const D2R = Math.PI / 180;

// ---- NOAA / Meeus solar position for a local solar time
function meeus(lat, lon, year, month, day, solarHour) {
  const jd0 = (y, m, d) => { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; };
  let ut = solarHour - lon / 15, eot = 0, decl = 0;
  for (let it = 0; it < 3; it++) {                       // solar time → UT needs the equation of time
    const T = (jd0(year, month, day) + ut / 24 - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * D2R) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * D2R) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * D2R) * 0.000289;
    const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * D2R);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60, eps = eps0 + 0.00256 * Math.cos(om * D2R);
    decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lam * D2R));
    const y = Math.tan(eps / 2 * D2R) ** 2;
    eot = 4 / D2R * (y * Math.sin(2 * L0 * D2R) - 2 * e * Math.sin(M * D2R) + 4 * e * y * Math.sin(M * D2R) * Math.cos(2 * L0 * D2R) - 0.5 * y * y * Math.sin(4 * L0 * D2R) - 1.25 * e * e * Math.sin(2 * M * D2R));
    ut = solarHour - lon / 15 - eot / 60;
  }
  const ha = (solarHour - 12) * 15 * D2R, phi = lat * D2R;
  const alt = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha));
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / D2R + 180;
  return { alt: alt / D2R, az: (az + 360) % 360, decl: decl / D2R, eot };
}
const lat = 25.2, lon = 55.27;
let worstAlt = 0, worstAz = 0;
for (const [m, d] of [[1, 15], [3, 21], [5, 10], [6, 21], [8, 5], [9, 22], [11, 1], [12, 21]]) {
  const [sr, ss] = sunriseSunset(lat, m, d);
  for (let h = Math.ceil(sr + 0.5); h <= ss - 0.5; h += 1) {
    const a = sunPosition(lat, m, d, h), r = meeus(lat, lon, 2026, m, d, h);
    const dAlt = Math.abs(a.alt / D2R - r.alt), dAz = Math.abs(((a.az / D2R - r.az + 540) % 360) - 180);
    worstAlt = Math.max(worstAlt, dAlt); if (r.alt > 10) worstAz = Math.max(worstAz, dAz);
  }
}
ok(worstAlt < 0.05, `sun altitude within 0.05° of NOAA/Meeus all day, all year at Dubai (worst ${worstAlt.toFixed(3)}°)`);
ok(worstAz < 0.1, `sun azimuth within 0.1° above 10° altitude (worst ${worstAz.toFixed(3)}°)`);
// noon altitude = 90 − |lat − decl|
for (const [m, d] of [[3, 20], [6, 21], [12, 21]]) {
  const a = sunPosition(lat, m, d, 12), r = meeus(lat, lon, 2026, m, d, 12);
  ok(Math.abs(a.alt / D2R - (90 - Math.abs(lat - r.decl))) < 0.3, `noon altitude ${m}/${d}: ${(a.alt / D2R).toFixed(2)}° vs ${(90 - Math.abs(lat - r.decl)).toFixed(2)}°`);
}
ok(Math.abs(sunPosition(lat, 6, 21, 12).alt / D2R - 88.24) < 0.3 && Math.abs(sunPosition(lat, 12, 21, 12).alt / D2R - 41.36) < 0.3, 'solstice noon altitudes at 25.2° N');

// equation of time against the same reference, and clock time in Dubai (UTC+4, 55.27° E)
let worstEot = 0;
for (const [m, d] of [[2, 11], [5, 14], [7, 26], [11, 3]]) worstEot = Math.max(worstEot, Math.abs(equationOfTime(m, d) - meeus(lat, lon, 2026, m, d, 12).eot));
ok(worstEot < 0.2, `equation of time within 0.2 min (worst ${worstEot.toFixed(3)})`);
ok(equationOfTime(11, 3) > 16 && equationOfTime(2, 11) < -14, 'equation of time extremes (+16 min early November, −14 min mid February)');
const noonClock = clockFromSolar(12, 11, 3, 55.27, 4);    // solar noon on 3 Nov ≈ 12:00 + 18.9 min − 16.4 min
ok(Math.abs(noonClock - (12 + (4 - 55.27 / 15) - equationOfTime(11, 3) / 60)) < 1e-9 && noonClock > 11.9 && noonClock < 12.1, `solar noon ${noonClock.toFixed(3)} h clock time`);

// ---- vertical sky component (CIE overcast)
const normalN = [0, 0, -1];                                // facing north (z = −north)
const free = skyAt(null, [0, 0, 0], normalN).vsc;
ok(Math.abs(free - 39.6) < 0.6, `unobstructed vertical window VSC ${free.toFixed(2)}% (BRE 209: 39.6%)`);
ok(Math.abs(skyAt(null, [0, 0, 0], [0, 1, 0]).vsc - 100) < 0.01, 'horizontal roof sees the whole sky: 100%');
// a 4 km long wall 50 m away, its top 25° above the window
const D = 50, H = D * Math.tan(25 * D2R);
const g = new THREE.BoxGeometry(4000, H + 200, 1); g.translate(0, (H - 200) / 2, -D);
const bvh = new MeshBVH(g);
const obstructed = skyAt(bvh, [0, 0, 0], normalN).vsc;
// fine numerical integration of the same CIE sky above the 25° line, as a second reference
let num = 0, den = 0;
for (let i = 0; i < 900; i++) {
  const th = (i + 0.5) / 900 * Math.PI / 2, dth = Math.PI / 2 / 900;
  for (let j = 0; j < 720; j++) {
    const ph = (j + 0.5) / 720 * 2 * Math.PI, dph = 2 * Math.PI / 720;
    const L = (1 + 2 * Math.sin(th)) / 3, dw = Math.cos(th) * dth * dph;
    den += L * Math.sin(th) * dw;
    const c = Math.cos(th) * Math.cos(ph);                // facing the wall
    if (c <= 0) continue;
    const hor = Math.atan(H / (D / Math.max(1e-9, Math.cos(ph)))); // obstruction altitude in that direction
    if (th > hor) num += L * c * dw;
  }
}
const fine = 100 * num / den;
ok(Math.abs(obstructed - 27) < 1.5, `25° obstruction VSC ${obstructed.toFixed(2)}% (BRE 209: about 27%)`);
ok(Math.abs(obstructed - fine) < 1, `25° obstruction matches fine integration ${fine.toFixed(2)}%`);
console.log(`sim-benchmarks: ${n} checks passed (sun worst ${worstAlt.toFixed(3)}° altitude, ${worstAz.toFixed(3)}° azimuth; VSC ${free.toFixed(2)}% free, ${obstructed.toFixed(2)}% at 25°, fine ${fine.toFixed(2)}%)`);
