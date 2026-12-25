// T-064: Hotter years ("Warmer climate"), night-only "City heat", and constant-moisture RH adjustment.
// No built-in climate forecast or invented warming numbers; all degrees are typed by the user (0..8 °C).
import { sunVector } from './sim/sun.js';

export const CLIMATE_SHIFT_LIMITS = Object.freeze({ minC: 0, maxC: 8, maxSourceLen: 160 });

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** True if any non-default climate shift or year override is active. */
export function hasClimateShift(cfg) {
  if (!cfg || typeof cfg !== 'object') return false;
  const w = Number(cfg.warmerC);
  const c = Number(cfg.cityHeatC);
  return (fin(w) && w > 0) || (fin(c) && c > 0) || cfg.yearMode === 'hot' || cfg.yearMode === 'cool';
}

/** Normalize and validate user climate-shift input (0..8 °C). Returns null when completely empty. */
export function normalizeClimateShift(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const parseDeg = (v) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    if (!fin(n) || n < CLIMATE_SHIFT_LIMITS.minC || n > CLIMATE_SHIFT_LIMITS.maxC) {
      throw new Error(`Temperature shift must be between ${CLIMATE_SHIFT_LIMITS.minC} and ${CLIMATE_SHIFT_LIMITS.maxC} °C.`);
    }
    return Math.round(n * 100) / 100;
  };
  const warmerC = parseDeg(raw.warmerC);
  const cityHeatC = parseDeg(raw.cityHeatC);
  const source = String(raw.source || '').trim().slice(0, CLIMATE_SHIFT_LIMITS.maxSourceLen);
  const yearMode = raw.yearMode === 'hot' || raw.yearMode === 'cool' ? raw.yearMode : 'default';
  const year = raw.year != null && Number.isInteger(Number(raw.year)) && Number(raw.year) >= 1940 ? Number(raw.year) : null;
  if (!(warmerC > 0) && !(cityHeatC > 0) && yearMode === 'default') return null;
  return {
    warmerC: warmerC || 0,
    cityHeatC: cityHeatC || 0,
    source,
    yearMode,
    ...(year ? { year } : {}),
  };
}

/** Saturation vapor pressure (hPa) via Magnus-Tetens formula. */
function satVaporPressure(tempC) {
  return 6.1078 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

/**
 * Adjust relative humidity (%) when temperature changes from tOld to tNew
 * while keeping the water content (vapor pressure) of the air constant.
 */
export function adjustRhConstantMoisture(tOld, rhOld, tNew) {
  if (!fin(tOld) || !fin(rhOld) || !fin(tNew)) return rhOld;
  if (Math.abs(tNew - tOld) < 1e-9) return rhOld;
  const e = (Math.max(0, Math.min(100, rhOld)) / 100) * satVaporPressure(tOld);
  const rhNew = (e / satVaporPressure(tNew)) * 100;
  return Math.max(0, Math.min(100, rhNew));
}

/** Format the plain-language badge shown beside figures and in design comparison. */
export function formatClimateShiftBadge(cfg) {
  if (!hasClimateShift(cfg)) return '';
  const parts = [];
  if (cfg.warmerC > 0) parts.push(`+${cfg.warmerC} °C`);
  if (cfg.cityHeatC > 0) parts.push(`+${cfg.cityHeatC} °C night`);
  let label = parts.length ? `${parts.join(', ')}, typed by you` : '';
  if (cfg.yearMode === 'hot' && cfg.year) label = label ? `${label}; hottest year ${cfg.year}` : `Hottest year ${cfg.year}`;
  else if (cfg.yearMode === 'cool' && cfg.year) label = label ? `${label}; coolest year ${cfg.year}` : `Coolest year ${cfg.year}`;
  if (cfg.source) label += ` (${cfg.source})`;
  return label;
}

/**
 * Apply user climate shift (warmerC all hours + cityHeatC sunset-to-sunrise) to an hourly climate object.
 * Returns the exact input object unchanged when no shift is active.
 */
export function applyClimateShift(clim, cfg, lat = 25) {
  if (!clim || !cfg || !(cfg.warmerC > 0 || cfg.cityHeatC > 0)) return clim;
  const warmerC = Number(cfg.warmerC) || 0;
  const cityHeatC = Number(cfg.cityHeatC) || 0;
  const n = clim.t.length;
  const tOut = new Array(n);
  const hasRh = Array.isArray(clim.rh) && clim.rh.length === n;
  const rhOut = hasRh ? new Array(n) : undefined;
  const offset = (clim.utc_offset_s || 0) / 3600;
  const lonCorr = ((clim.lon ?? 0) / 15) - offset;

  for (let i = 0; i < n; i++) {
    let add = warmerC;
    if (cityHeatC > 0 && clim.time?.[i]) {
      const ts = clim.time[i];
      const mo = +ts.slice(5, 7), d = +ts.slice(8, 10), hr = +ts.slice(11, 13) + 0.5 + lonCorr;
      const sun = sunVector(lat, mo, d, hr);
      if (sun.y <= 0) add += cityHeatC; // night only: sunset to sunrise
    }
    const tOld = clim.t[i];
    const tNew = tOld + add;
    tOut[i] = tNew;
    if (hasRh) rhOut[i] = adjustRhConstantMoisture(tOld, clim.rh[i], tNew);
  }
  return {
    ...clim,
    t: tOut,
    ...(hasRh ? { rh: rhOut } : {}),
    climateShift: cfg,
    climateShiftBadge: formatClimateShiftBadge(cfg),
  };
}

/** Adjust a single UTCI design-day input (ta, rh) with constant water content. */
export function shiftUtciInputs({ ta, rh, hour = 14, month = 3, day = 21, lat = 25 }, cfg) {
  if (!cfg || !(cfg.warmerC > 0 || cfg.cityHeatC > 0)) return { ta, rh, badge: formatClimateShiftBadge(cfg) };
  let add = Number(cfg.warmerC) || 0;
  if (cfg.cityHeatC > 0) {
    const sun = sunVector(lat, month, day, hour);
    if (sun.y <= 0) add += Number(cfg.cityHeatC) || 0;
  }
  const newTa = ta + add;
  const newRh = adjustRhConstantMoisture(ta, rh, newTa);
  return { ta: newTa, rh: newRh, badge: formatClimateShiftBadge(cfg) };
}
