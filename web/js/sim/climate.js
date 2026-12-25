// Weather for the site: one year of hourly data (Open-Meteo / ERA5) through the local server,
// reduced to a wind rose and monthly / hourly series for the comfort and energy study.
import { api } from '../util.js';
import { applyClimateShift } from '../climate-shift.js';

const cache = new Map();
export async function loadClimate(origin, opts = null) {
  if (!origin) throw new Error('Set the site on the map first: the weather comes from its location.');
  const year = opts?.year && Number.isInteger(Number(opts.year)) ? Number(opts.year) : null;
  const key = `${origin.lat.toFixed(2)},${origin.lon.toFixed(2)},${year || 'default'}`;
  const qs = `lat=${origin.lat.toFixed(4)}&lon=${origin.lon.toFixed(4)}${year ? `&year=${year}` : ''}`;
  if (!cache.has(key)) cache.set(key, api(`/api/climate?${qs}`).catch((e) => { cache.delete(key); throw e; }));
  const raw = await cache.get(key);
  if (opts?.shift) return applyClimateShift(raw, opts.shift, opts.lat ?? origin.lat);
  return raw;
}

const summaryCache = new Map();
export async function loadTenYearSummary(origin) {
  if (!origin) throw new Error('Set the site on the map first: the weather comes from its location.');
  const key = `${origin.lat.toFixed(2)},${origin.lon.toFixed(2)}`;
  if (!summaryCache.has(key)) {
    summaryCache.set(key, api(`/api/climate?lat=${origin.lat.toFixed(4)}&lon=${origin.lon.toFixed(4)}&years=10`).catch((e) => { summaryCache.delete(key); throw e; }));
  }
  return summaryCache.get(key);
}

/** Wind rose: per sector (direction the wind comes from) its frequency and the speed distribution. */
export function windRose(clim, sectors = 8, bin = 0.5, maxU = 30) {
  const nb = Math.ceil(maxU / bin) + 1;
  const counts = Array.from({ length: sectors }, () => new Float64Array(nb));
  const tot = new Float64Array(sectors);
  let n = 0, sum = 0;
  for (let i = 0; i < clim.ws.length; i++) {
    const u = clim.ws[i], d = clim.wd[i];
    if (u == null || d == null) continue;
    const s = Math.round(((d % 360) + 360) % 360 / (360 / sectors)) % sectors;
    counts[s][Math.min(nb - 1, Math.floor(u / bin))]++; tot[s]++; n++; sum += u;
  }
  const out = [];
  for (let s = 0; s < sectors; s++) {
    // exceedance table: P(U > k·bin | sector)
    const ex = new Float32Array(nb);
    let acc = 0;
    for (let k = nb - 1; k >= 0; k--) { acc += counts[s][k]; ex[k] = tot[s] ? acc / tot[s] : 0; }
    let mean = 0; for (let k = 0; k < nb; k++) mean += counts[s][k] * (k + 0.5) * bin; mean = tot[s] ? mean / tot[s] : 0;
    out.push({ dir: (s * 360) / sectors, freq: n ? tot[s] / n : 0, mean, ex: Array.from(ex) });
  }
  return { sectors: out, bin, mean: n ? sum / n : 0, hours: n };
}
/** P(U10 > u) for a sector, from its exceedance table. */
export function exceed(sec, bin, u) {
  if (u <= 0) return 1;
  const f = u / bin, k = Math.floor(f);
  if (k >= sec.ex.length - 1) return 0;
  return sec.ex[k] + (sec.ex[k + 1] - sec.ex[k]) * (f - k);
}

/** Monthly mean temperatures and the hourly series used by the energy study. */
export function monthly(clim) {
  const m = Array.from({ length: 12 }, () => ({ t: 0, n: 0 }));
  clim.time.forEach((ts, i) => { const mo = +ts.slice(5, 7) - 1; m[mo].t += clim.t[i]; m[mo].n++; });
  return m.map((x) => (x.n ? x.t / x.n : null));
}
