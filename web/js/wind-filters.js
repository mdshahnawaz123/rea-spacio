// T-065: Wind comfort filters (8/12/16 directions, months, hours, speed, temperature),
// ready presets, filtered wind rose, and point exceedance breakdown by direction.
export const WIND_SECTOR_OPTIONS = Object.freeze([8, 12, 16]);
export const MIN_FAIR_HOURS = 200;

export const WIND_PRESETS = Object.freeze({
  year: { id: 'year', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], hourStart: 0, hourEnd: 23 },
  winter_evenings: { id: 'winter_evenings', months: [11, 12, 1, 2, 3], hourStart: 16, hourEnd: 22 },
  summer: { id: 'summer', months: [6, 7, 8], hourStart: 0, hourEnd: 23 },
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** True if any non-default wind filter or sector count is set. */
export function hasWindFilter(f) {
  if (!f || typeof f !== 'object') return false;
  if (f.sectors && f.sectors !== 8) return true;
  if (Array.isArray(f.months) && f.months.length > 0 && f.months.length < 12) return true;
  if ((f.hourStart ?? 0) !== 0 || (f.hourEnd ?? 23) !== 23) return true;
  if (fin(f.minWs) || fin(f.maxWs) || fin(f.minT) || fin(f.maxT)) return true;
  return false;
}

/** Validate and normalize a wind filter object. Returns null when completely default. */
export function normalizeWindFilter(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const sectors = WIND_SECTOR_OPTIONS.includes(Number(raw.sectors)) ? Number(raw.sectors) : 8;
  const months = Array.isArray(raw.months) && raw.months.length
    ? [...new Set(raw.months.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b)
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const hourStart = Number.isInteger(Number(raw.hourStart)) ? Math.max(0, Math.min(23, Number(raw.hourStart))) : 0;
  const hourEnd = Number.isInteger(Number(raw.hourEnd)) ? Math.max(0, Math.min(23, Number(raw.hourEnd))) : 23;
  const optNum = (v, lo, hi) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    if (!fin(n) || n < lo || n > hi) throw new Error(`Filter value must be between ${lo} and ${hi}.`);
    return n;
  };
  const minWs = optNum(raw.minWs, 0, 60);
  const maxWs = optNum(raw.maxWs, 0, 60);
  const minT = optNum(raw.minT, -50, 65);
  const maxT = optNum(raw.maxT, -50, 65);
  if (minWs != null && maxWs != null && minWs > maxWs) throw new Error('Min wind speed must be <= max wind speed.');
  if (minT != null && maxT != null && minT > maxT) throw new Error('Min temperature must be <= max temperature.');
  const comfortSpeed = optNum(raw.comfortSpeed, 0.5, 25) ?? 4.0;
  const out = {
    sectors,
    months,
    hourStart,
    hourEnd,
    ...(minWs != null ? { minWs } : {}),
    ...(maxWs != null ? { maxWs } : {}),
    ...(minT != null ? { minT } : {}),
    ...(maxT != null ? { maxT } : {}),
    comfortSpeed,
  };
  return hasWindFilter(out) || comfortSpeed !== 4 ? out : null;      // an own comfort speed is kept too
}

/** Check if clock hour h falls inside [hourStart, hourEnd] (supports wrap-around e.g. 22..4). */
export function hourInRange(h, start, end) {
  if (start <= end) return h >= start && h <= end;
  return h >= start || h <= end;
}

/**
 * Compute a wind rose from hourly climate data using an optional T-065 filter.
 * With filter == null (or default 8 sectors, all months, 0..23, no speed/temp limits),
 * results are bit-identical to climate.js windRose(clim, 8).
 */
export function filteredWindRose(clim, filter = null, bin = 0.5, maxU = 30) {
  const sectors = filter?.sectors && WIND_SECTOR_OPTIONS.includes(filter.sectors) ? filter.sectors : 8;
  const monthSet = Array.isArray(filter?.months) && filter.months.length && filter.months.length < 12 ? new Set(filter.months) : null;
  const hStart = filter?.hourStart ?? 0;
  const hEnd = filter?.hourEnd ?? 23;
  const checkHours = hStart !== 0 || hEnd !== 23;
  const minWs = fin(filter?.minWs) ? filter.minWs : null;
  const maxWs = fin(filter?.maxWs) ? filter.maxWs : null;
  const minT = fin(filter?.minT) ? filter.minT : null;
  const maxT = fin(filter?.maxT) ? filter.maxT : null;

  const nb = Math.ceil(maxU / bin) + 1;
  const counts = Array.from({ length: sectors }, () => new Float64Array(nb));
  const tot = new Float64Array(sectors);
  let n = 0, sum = 0, totalValid = 0;

  for (let i = 0; i < clim.ws.length; i++) {
    const u = clim.ws[i], d = clim.wd[i];
    if (u == null || d == null) continue;
    totalValid++;
    if (monthSet || checkHours) {
      const ts = clim.time?.[i];
      if (!ts) continue;
      if (monthSet && !monthSet.has(+ts.slice(5, 7))) continue;
      if (checkHours && !hourInRange(+ts.slice(11, 13), hStart, hEnd)) continue;
    }
    if (minWs != null && u < minWs) continue;
    if (maxWs != null && u > maxWs) continue;
    if (minT != null || maxT != null) {
      const tv = clim.t?.[i];
      if (tv == null) continue;
      if (minT != null && tv < minT) continue;
      if (maxT != null && tv > maxT) continue;
    }
    const s = Math.round(((d % 360) + 360) % 360 / (360 / sectors)) % sectors;
    counts[s][Math.min(nb - 1, Math.floor(u / bin))]++;
    tot[s]++;
    n++;
    sum += u;
  }

  const out = [];
  for (let s = 0; s < sectors; s++) {
    const ex = new Float32Array(nb);
    let acc = 0;
    for (let k = nb - 1; k >= 0; k--) {
      acc += counts[s][k];
      ex[k] = tot[s] ? acc / tot[s] : 0;
    }
    let mean = 0;
    for (let k = 0; k < nb; k++) mean += counts[s][k] * (k + 0.5) * bin;
    mean = tot[s] ? mean / tot[s] : 0;
    out.push({ dir: (s * 360) / sectors, freq: n ? tot[s] / n : 0, hours: tot[s], mean, ex: Array.from(ex) });
  }
  return {
    sectors: out,
    bin,
    mean: n ? sum / n : 0,
    hours: n,
    totalHours: totalValid,
    tooFewHours: n < MIN_FAIR_HOURS,
    sectorCount: sectors,
  };
}

/** Exceedance probability P(U10 > u) for a sector from its exceedance table. */
export function sectorExceed(sec, bin, u) {
  if (u <= 0) return 1;
  const f = u / bin, k = Math.floor(f);
  if (k >= sec.ex.length - 1) return 0;
  return sec.ex[k] + (sec.ex[k + 1] - sec.ex[k]) * (f - k);
}

/** Sample LBM speed-up ratio at plan point (x, y) in a single direction grid. */
export function sampleGridRatio(g, x, y) {
  const cs = Math.cos(-g.ang), sn = Math.sin(-g.ang);
  const xr = g.cx + (x - g.cx) * cs - (y - g.cy) * sn;
  const yr = g.cy + (x - g.cx) * sn + (y - g.cy) * cs;
  const i = Math.floor((xr - g.X0) / g.dx), j = Math.floor((yr - g.Y0) / g.dx);
  if (i < 0 || j < 0 || i >= g.NX || j >= g.NY) return 1;
  return g.ratio[j * g.NX + i];
}

/**
 * Ask a ground point (x, y): how often pedestrian wind exceeds comfortSpeed (m/s),
 * broken down by wind direction.
 */
export function askWindPoint(x, y, dirs, grids, rose, comfortSpeed = 4.0) {
  if (!dirs?.length || !grids?.length || !rose) return null;
  const pf = Math.pow(1.5 / 10, 0.22);
  const freqSum = dirs.reduce((t, s) => t + s.freq, 0) || 1;
  let totalProb = 0;
  const byDirection = [];
  for (let k = 0; k < dirs.length; k++) {
    const sec = dirs[k], g = grids[k];
    const r = sampleGridRatio(g, x, y);
    if (!Number.isFinite(r)) return { blocked: true, totalExceedPct: 0, comfortSpeed, byDirection: [] };
    const pExceed = sectorExceed(sec, rose.bin, comfortSpeed / Math.max(0.02, r * pf));
    const contrib = (sec.freq / freqSum) * pExceed;
    totalProb += contrib;
    byDirection.push({
      dir: Math.round(sec.dir),
      freqPct: (100 * sec.freq) / freqSum,
      ratio: r,
      exceedPct: 100 * pExceed,
      contribPct: 100 * contrib,
    });
  }
  byDirection.sort((a, b) => b.contribPct - a.contribPct);
  return {
    blocked: false,
    totalExceedPct: 100 * totalProb,
    comfortSpeed,
    hours: rose.hours,
    tooFewHours: rose.hours < MIN_FAIR_HOURS,
    byDirection,
  };
}
