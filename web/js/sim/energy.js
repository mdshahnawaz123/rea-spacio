import { bodyHeight, floorUse, glassOf } from '../parametric.js';
import { orientationFromNormal } from '../facade-study.js';
// Comfort and energy per building volume: an hourly single-zone model (one resistance, one capacity)
// driven by the site's weather year. Gives free-running comfort hours (adaptive comfort, EN 16798
// category II), overheating hours, and the heating and cooling needed to stay in the set-point band.
import { sunVector } from './sun.js';
import * as P from '../poly.js';

export const ENERGY_DEFAULTS = { u_wall: 0.35, u_window: 1.9, u_roof: 0.25, u_floor: 0.3, g_value: 0.35, shading: 0.8, ach: 0.6, heat_sp: 20, cool_sp: 24, mass_kj: 165, gains_res: 5, gains_office: 12, gains_retail: 15 };
export const ENERGY_FIELDS = [['u_wall', 'Wall U-value', 'W/m²K', 0.05], ['u_window', 'Window U-value', 'W/m²K', 0.1], ['u_roof', 'Roof U-value', 'W/m²K', 0.05], ['g_value', 'Glass solar factor (g)', '', 0.05],
  ['shading', 'Shading factor', '0–1', 0.05], ['ach', 'Air changes', '/h', 0.1], ['heat_sp', 'Heating set-point', '°C', 0.5], ['cool_sp', 'Cooling set-point', '°C', 0.5]];

/** What a project may hold; server.py (_validate_energy_settings) has the same limits. */
export const ENERGY_LIMITS = { u_wall: [0, 6], u_window: [0, 7], u_roof: [0, 6], u_floor: [0, 6], g_value: [0, 1], shading: [0, 1], ach: [0, 10], heat_sp: [0, 30], cool_sp: [10, 40] };

/** The fabric and set-points of one design: its own values over those of the project (older projects hold them there). */
export const energyOf = (project, alt) => (alt?.energy ? { ...(project?.energy || {}), ...alt.energy } : project?.energy);
/** The project as the energy study of one design sees it. */
export const withEnergyOf = (project, alt) => (alt?.energy ? { ...project, energy: energyOf(project, alt) } : project);

/** Irradiance (W/m²) on a vertical surface facing azimuth az (rad from north) and on the roof. */
function irradiance(sun, ghi, dni, dhi, azN) {
  if (sun.y <= 0) return { v: dhi * 0.5 + ghi * 0.2 * 0.5, h: dhi };
  const nx = Math.sin(azN), nz = -Math.cos(azN);
  const cosI = Math.max(0, nx * sun.x + nz * sun.z);
  return { v: dni * cosI + dhi * 0.5 + ghi * 0.2 * 0.5, h: dni * sun.y + dhi };
}

export function simulate(masses, clim, project, lat, opts = {}) {
  const E = { ...ENERGY_DEFAULTS, ...(project.energy || {}) };
  const nightAch = Number(E.night_ach) > 0 ? Number(E.night_ach) : 0;
  const comfortLimitC = Number.isFinite(Number(opts.comfortLimitC))
    ? Number(opts.comfortLimitC)
    : (Number.isFinite(Number(E.comfort_threshold)) ? Number(E.comfort_threshold) : 28);
  const defaultWwr = (project.units?.wwr ?? 45) / 100;
  const hours = clim.t.length;
  // hourly sun vectors (solar time from the clock time and the longitude offset)
  const offset = (clim.utc_offset_s || 0) / 3600, lonCorr = ((clim.lon ?? 0) / 15) - offset;
  const suns = new Array(hours);
  const months = new Uint8Array(hours);
  const clockHours = new Uint8Array(hours);
  for (let i = 0; i < hours; i++) {
    const ts = clim.time[i], mo = +ts.slice(5, 7), d = +ts.slice(8, 10), hr = +ts.slice(11, 13);
    months[i] = Math.max(0, Math.min(11, mo - 1));
    clockHours[i] = hr;
    suns[i] = sunVector(lat, mo, d, hr + 0.5 + lonCorr);
  }
  // running mean outdoor temperature (EN 16798, daily, alpha 0.8)
  const daily = [];
  for (let i = 0; i < hours; i += 24) { let t = 0, n = 0; for (let k = i; k < Math.min(hours, i + 24); k++) { t += clim.t[k]; n++; } daily.push(t / n); }
  const trm = [];
  let r = daily[0];
  for (let dIdx = 0; dIdx < daily.length; dIdx++) { trm.push(r); r = 0.8 * r + 0.2 * daily[dIdx]; }

  // Monthly accumulators across all buildings (Wh)
  const mSolar = new Float64Array(12);
  const mEnv = new Float64Array(12);
  const mInt = new Float64Array(12);
  const mVent = new Float64Array(12);
  const mStor = new Float64Array(12);
  const mHeat = new Float64Array(12);
  const mCool = new Float64Array(12);

  // Per-orientation free-running comfort (N, E, S, W)
  const ORIS = ['N', 'E', 'S', 'W'];
  const oriArea = { N: 0, E: 0, S: 0, W: 0 };
  const oriHoursSum = { N: 0, E: 0, S: 0, W: 0 };
  const oriMonthSum = { N: new Float64Array(12), E: new Float64Array(12), S: new Float64Array(12), W: new Float64Array(12) };

  const out = [];
  for (const x of masses) {
    const m = x.m || x;
    const area = P.regionArea(m.shapes), floorArea = area * m.floors, height = bodyHeight(m);
    const rawWwr = m.details?.wwr != null ? Number(m.details.wwr) : (m.wwr != null ? Number(m.wwr) : defaultWwr);
    const own = glassOf(m);                                     // a facade system: its real glass, wall by wall direction
    const wwr = own ? own.share / 100 : Math.max(0, Math.min(1, Number.isFinite(rawWwr) ? rawWwr : defaultWwr));
    if (!floorArea) continue;
    // facades by orientation
    const faces = [];
    for (const s of m.shapes) for (const ring of [s.outer, ...(s.holes || [])]) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.1) continue;
      const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
      const ori = orientationFromNormal(nx, ny);
      faces.push({ A: L * height, az: Math.atan2(nx, ny), ori, wwr: own ? own.byOri[ori].share / 100 : wwr });
    }
    const wall = faces.reduce((t, f) => t + f.A, 0), win = own ? faces.reduce((t, f) => t + f.A * f.wwr, 0) : wall * wwr, opaque = wall - win;
    const roofExposed = x.roofExposed ?? area, groundExposed = m.base < 0.1 ? area : 0;
    const Htr = E.u_wall * opaque + E.u_window * win + E.u_roof * roofExposed + E.u_floor * groundExposed * 0.5;
    const vol = area * Math.max(0, height - m.floors * 0.3);
    const Hve = 0.34 * E.ach * vol;
    const HveNightExtra = nightAch > 0 ? 0.34 * nightAch * vol : 0;
    const H = Htr + Hve;
    const C = E.mass_kj * 1000 * floorArea / 3600;             // Wh/K
    const uses = Array.from({ length: m.floors }, (_, k) => floorUse(m, k));
    const occupiedUse = (use, h) => use === 'office' || use === 'retail' ? h >= 8 && h < 19 : true;
    const occupied = h => uses.some(use => occupiedUse(use, h));
    const gains = h => uses.reduce((t, use) => t + (use === 'office' ? E.gains_office : use === 'retail' ? E.gains_retail : E.gains_res) * area * (occupiedUse(use, h) ? 1 : .3), 0);

    // Per-side free-running zone state (scales facade solar to a perimeter room facing each side)
    const sideFaces = { N: [], E: [], S: [], W: [] };
    for (const f of faces) if (sideFaces[f.ori]) sideFaces[f.ori].push(f);
    const sideTemp = { N: 22, E: 22, S: 22, W: 22 };
    const sideOver = { N: 0, E: 0, S: 0, W: 0 };
    const sideOverMo = { N: new Uint16Array(12), E: new Uint16Array(12), S: new Uint16Array(12), W: new Uint16Array(12) };
    const sideWallA = { N: 0, E: 0, S: 0, W: 0 };
    for (const o of ORIS) sideWallA[o] = sideFaces[o].reduce((t, f) => t + f.A, 0);

    let Tf = 22, Tc = 22, heat = 0, cool = 0, comfy = 0, over = 0, peak = 0;
    for (let i = 0; i < hours; i++) {
      const s = suns[i], To = clim.t[i], mo = months[i], hr = clockHours[i];
      const ghi = clim.ghi[i] || 0, dni = clim.dni[i] || 0, dhi = clim.dhi[i] || 0;
      let sol = 0;
      const sideSol = { N: 0, E: 0, S: 0, W: 0 };
      for (const f of faces) {
        const fs = f.A * f.wwr * irradiance(s, ghi, dni, dhi, f.az).v;
        sol += fs;
        if (sideSol[f.ori] !== undefined) sideSol[f.ori] += fs;
      }
      sol *= E.g_value * E.shading;
      const qInt = gains(hr);
      const g = sol + qInt;
      const isNight = hr >= 22 || hr < 6;

      // free-running zone (bit-identical when nightAch === 0)
      const Hf = HveNightExtra > 0 && isNight && To < Tf ? H + HveNightExtra : H;
      Tf += (g - Hf * (Tf - To)) / C;
      const band = 0.33 * trm[Math.floor(i / 24)] + 18.8;
      if (occupied(hr)) { if (Tf <= band + 3 && Tf >= band - 3) comfy++; if (Tf > band + 3) over++; }

      // conditioned zone: ideal heating / cooling to stay between the set-points
      const Hc = HveNightExtra > 0 && isNight && To < Tc ? H + HveNightExtra : H;
      const HveC = Hc - Htr;
      let Tn = Tc + (g - Hc * (Tc - To)) / C;
      let qHeat = 0, qCool = 0;
      if (Tn < E.heat_sp) { qHeat = Math.max(0, (E.heat_sp - Tc) * C - (g - Hc * (Tc - To))); heat += qHeat; Tn = E.heat_sp; }
      else if (Tn > E.cool_sp) { qCool = Math.max(0, (g - Hc * (Tc - To)) - (E.cool_sp - Tc) * C); cool += qCool; peak = Math.max(peak, qCool); Tn = E.cool_sp; }

      // Monthly heat balance components (exact hourly conservation: sol + qInt + qEnv + qVent + qHeat - qCool - qStor == 0)
      mSolar[mo] += sol;
      mInt[mo] += qInt;
      mEnv[mo] += Htr * (To - Tc);
      mVent[mo] += HveC * (To - Tc);
      mHeat[mo] += qHeat;
      mCool[mo] += qCool;
      mStor[mo] += (Tn - Tc) * C;
      Tc = Tn;

      // Per-facade-side free-running room estimate (same U, ventilation, mass, scaled to that orientation's solar)
      for (const o of ORIS) {
        const wa = sideWallA[o];
        if (!(wa > 0)) continue;
        const sSol = (sideSol[o] * E.g_value * E.shading) * (wall / wa);
        const sG = sSol + qInt;
        const Hs = HveNightExtra > 0 && isNight && To < sideTemp[o] ? H + HveNightExtra : H;
        sideTemp[o] += (sG - Hs * (sideTemp[o] - To)) / C;
        if (sideTemp[o] > comfortLimitC) {
          sideOver[o]++;
          sideOverMo[o][mo]++;
        }
      }
    }
    for (const o of ORIS) {
      if (!(sideWallA[o] > 0)) continue;
      oriArea[o] += sideWallA[o];
      oriHoursSum[o] += sideOver[o] * sideWallA[o];
      for (let mo = 0; mo < 12; mo++) oriMonthSum[o][mo] += sideOverMo[o][mo] * sideWallA[o];
    }
    const occH = Array.from({ length: hours }, (_, i) => occupied(clockHours[i])).filter(Boolean).length;
    out.push({ id: m.id, use: new Set(uses).size > 1 ? 'Mixed use' : uses[0], floorArea, heating: heat / 1000 / floorArea, cooling: cool / 1000 / floorArea, comfort: (100 * comfy) / occH, overheating: (100 * over) / occH, peakCooling: peak / floorArea, wwr: Math.round(wwr * 100) });
  }
  const tot = out.reduce((t, b) => t + b.floorArea, 0) || 1;
  const w = (k) => out.reduce((t, b) => t + b[k] * b.floorArea, 0) / tot;
  const monthly = Array.from({ length: 12 }, (_, mo) => ({
    month: mo + 1,
    solar: mSolar[mo] / 1000 / tot,
    envelope: mEnv[mo] / 1000 / tot,
    internal: mInt[mo] / 1000 / tot,
    ventilation: mVent[mo] / 1000 / tot,
    storage: mStor[mo] / 1000 / tot,
    heating: mHeat[mo] / 1000 / tot,
    cooling: mCool[mo] / 1000 / tot,
  }));
  const comfortBySide = ORIS.filter((o) => oriArea[o] > 0).map((o) => {
    let bestMo = 0, bestV = -1;
    for (let mo = 0; mo < 12; mo++) {
      const v = oriMonthSum[o][mo] / oriArea[o];
      if (v > bestV) { bestV = v; bestMo = mo + 1; }
    }
    return {
      side: o,
      wallArea: Math.round(oriArea[o]),
      hoursAbove: Math.round(oriHoursSum[o] / oriArea[o]),
      hottestMonth: bestMo,
      hottestMonthHours: Math.round(bestV),
    };
  });
  return {
    buildings: out,
    heating: w('heating'),
    cooling: w('cooling'),
    comfort: w('comfort'),
    overheating: w('overheating'),
    peakCooling: Math.max(0, ...out.map((b) => b.peakCooling)),
    monthly,
    comfortBySide,
    comfortLimitC,
    source: clim.source,
    year: clim.year,
  };
}
