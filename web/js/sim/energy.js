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

/** Irradiance (W/m²) on a vertical surface facing azimuth az (rad from north) and on the roof. */
function irradiance(sun, ghi, dni, dhi, azN) {
  if (sun.y <= 0) return { v: dhi * 0.5 + ghi * 0.2 * 0.5, h: dhi };
  const nx = Math.sin(azN), nz = -Math.cos(azN);
  const cosI = Math.max(0, nx * sun.x + nz * sun.z);
  return { v: dni * cosI + dhi * 0.5 + ghi * 0.2 * 0.5, h: dni * sun.y + dhi };
}

export function simulate(masses, clim, project, lat) {
  const E = { ...ENERGY_DEFAULTS, ...(project.energy || {}) };
  const defaultWwr = (project.units?.wwr ?? 45) / 100;
  const hours = clim.t.length;
  // hourly sun vectors (solar time from the clock time and the longitude offset)
  const offset = (clim.utc_offset_s || 0) / 3600, lonCorr = ((clim.lon ?? 0) / 15) - offset;
  const suns = new Array(hours);
  for (let i = 0; i < hours; i++) {
    const ts = clim.time[i], mo = +ts.slice(5, 7), d = +ts.slice(8, 10), h = +ts.slice(11, 13) + 0.5 + lonCorr;
    suns[i] = sunVector(lat, mo, d, h);
  }
  // running mean outdoor temperature (EN 16798, daily, alpha 0.8)
  const daily = [];
  for (let i = 0; i < hours; i += 24) { let t = 0, n = 0; for (let k = i; k < Math.min(hours, i + 24); k++) { t += clim.t[k]; n++; } daily.push(t / n); }
  const trm = [];
  let r = daily[0];
  for (let dIdx = 0; dIdx < daily.length; dIdx++) { trm.push(r); r = 0.8 * r + 0.2 * daily[dIdx]; }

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
      faces.push({ A: L * height, az: Math.atan2(nx, ny), wwr: own ? own.byOri[orientationFromNormal(nx, ny)].share / 100 : wwr });
    }
    const wall = faces.reduce((t, f) => t + f.A, 0), win = own ? faces.reduce((t, f) => t + f.A * f.wwr, 0) : wall * wwr, opaque = wall - win;
    const roofExposed = x.roofExposed ?? area, groundExposed = m.base < 0.1 ? area : 0;
    const Htr = E.u_wall * opaque + E.u_window * win + E.u_roof * roofExposed + E.u_floor * groundExposed * 0.5;
    const Hve = 0.34 * E.ach * area * Math.max(0,height-m.floors*0.3);
    const H = Htr + Hve;
    const C = E.mass_kj * 1000 * floorArea / 3600;             // Wh/K
    const uses=Array.from({length:m.floors},(_,k)=>floorUse(m,k));
    const occupiedUse=(use,h)=>use==='office'||use==='retail'?h>=8&&h<19:true;
    const occupied = h=>uses.some(use=>occupiedUse(use,h));
    const gains=h=>uses.reduce((t,use)=>t+(use==='office'?E.gains_office:use==='retail'?E.gains_retail:E.gains_res)*area*(occupiedUse(use,h)?1:.3),0);
    let Tf = 22, Tc = 22, heat = 0, cool = 0, comfy = 0, over = 0, peak = 0;
    for (let i = 0; i < hours; i++) {
      const s = suns[i], To = clim.t[i];
      let sol = 0;
      for (const f of faces) sol += f.A * f.wwr * irradiance(s, clim.ghi[i] || 0, clim.dni[i] || 0, clim.dhi[i] || 0, f.az).v;
      sol *= E.g_value * E.shading;
      const hr = +clim.time[i].slice(11, 13);
      const g = sol + gains(hr);
      // free-running zone
      Tf += (g - H * (Tf - To)) / C;
      const band = 0.33 * trm[Math.floor(i / 24)] + 18.8;
      if (occupied(hr)) { if (Tf <= band + 3 && Tf >= band - 3) comfy++; if (Tf > band + 3) over++; }
      // conditioned zone: ideal heating / cooling to stay between the set-points
      let Tn = Tc + (g - H * (Tc - To)) / C;
      if (Tn < E.heat_sp) { const q = (E.heat_sp - Tc) * C - (g - H * (Tc - To)); heat += Math.max(0, q); Tn = E.heat_sp; }
      else if (Tn > E.cool_sp) { const q = (g - H * (Tc - To)) - (E.cool_sp - Tc) * C; cool += Math.max(0, q); peak = Math.max(peak, q); Tn = E.cool_sp; }
      Tc = Tn;
    }
    const occH = Array.from({ length: hours }, (_, i) => occupied(+clim.time[i].slice(11, 13))).filter(Boolean).length;
    out.push({ id: m.id, use: new Set(uses).size>1?'Mixed use':uses[0], floorArea, heating: heat / 1000 / floorArea, cooling: cool / 1000 / floorArea, comfort: (100 * comfy) / occH, overheating: (100 * over) / occH, peakCooling: peak / floorArea, wwr: Math.round(wwr * 100) });
  }
  const tot = out.reduce((t, b) => t + b.floorArea, 0) || 1;
  const w = (k) => out.reduce((t, b) => t + b[k] * b.floorArea, 0) / tot;
  return { buildings: out, heating: w('heating'), cooling: w('cooling'), comfort: w('comfort'), overheating: w('overheating'), peakCooling: Math.max(0, ...out.map((b) => b.peakCooling)), source: clim.source, year: clim.year };
}
