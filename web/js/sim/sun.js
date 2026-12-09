// Sun position. Hours are local solar time; plan +y is north, +x east.
// Declination from NOAA's solar calculator algorithm (Meeus, "Astronomical Algorithms", ch. 25) for the actual year,
// within about 0.01° of the ephemeris. Until 2026-12-08 Spencer's 1971 Fourier fit was used, which has drifted by up to
// about 0.4° (tests/sim-benchmarks.mjs). The instant used for the declination is the solar time converted with the
// site longitude (default 55.27° E, Dubai; ±1 h of error moves the declination by less than 0.02°).
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const dayOfYear = (month, day) => DIM.slice(0, month - 1).reduce((a, b) => a + b, 0) + day;
export const daysInMonth = (m) => DIM[m - 1];
const D2R = Math.PI / 180;
let SITE = { lon: 55.27, year: new Date().getFullYear() };
/** Longitude and year used for the declination (the app sets them from the plot's map location). */
export function setSunSite({ lon, year } = {}) {
  if (Number.isFinite(lon)) SITE.lon = lon;
  if (Number.isFinite(year)) SITE.year = year;
}
function julianDay(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}
export function declination(month, day, utHours, year = SITE.year) {
  const T = (julianDay(year, month, day) + utHours / 24 - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const C = Math.sin(M * D2R) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * D2R) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * D2R) * 0.000289;
  const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * D2R);
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * D2R);
  return Math.asin(Math.sin(eps * D2R) * Math.sin(lam * D2R));
}

/** Equation of time in minutes (apparent solar minus mean solar time), NOAA / Meeus. */
export function equationOfTime(month, day, year = SITE.year) {
  const T = (julianDay(year, month, day) + 0.5 - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const om = 125.04 - 1934.136 * T;
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * D2R);
  const y = Math.tan(eps / 2 * D2R) ** 2;
  return 4 / D2R * (y * Math.sin(2 * L0 * D2R) - 2 * e * Math.sin(M * D2R) + 4 * e * y * Math.sin(M * D2R) * Math.cos(2 * L0 * D2R) - 0.5 * y * y * Math.sin(4 * L0 * D2R) - 1.25 * e * e * Math.sin(2 * M * D2R));
}
/** Clock time for a solar time at a longitude in a time zone (hours east of UTC). */
export function clockFromSolar(hour, month, day, lon = SITE.lon, tz = Math.round(lon / 15)) {
  return hour - (lon / 15 - tz) - equationOfTime(month, day) / 60;
}
export function sunPosition(lat, month, day, hour) {
  const decl = declination(month, day, hour - SITE.lon / 15);
  const phi = (lat * Math.PI) / 180, ha = ((hour - 12) * 15 * Math.PI) / 180;
  const sinAlt = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const az = Math.atan2(-Math.sin(ha), Math.tan(decl) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)); // from north, clockwise
  const azN = (az + 2 * Math.PI) % (2 * Math.PI);
  return { alt, az: azN, decl };
}
/** Unit vector towards the sun in world space (x east, y up, z = -north). */
export function sunVector(lat, month, day, hour) {
  const { alt, az } = sunPosition(lat, month, day, hour);
  return { x: Math.sin(az) * Math.cos(alt), y: Math.sin(alt), z: -Math.cos(az) * Math.cos(alt), alt, az };
}
export function sunriseSunset(lat, month, day) {
  const { decl } = sunPosition(lat, month, day, 12);
  const phi = (lat * Math.PI) / 180;
  const c = -Math.tan(phi) * Math.tan(decl);
  if (c <= -1) return [0, 24];
  if (c >= 1) return [12, 12];
  const h = (Math.acos(c) * 180) / Math.PI / 15;
  return [12 - h, 12 + h];
}
