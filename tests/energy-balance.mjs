// T-063 unit tests: exact parity when no idea is used, 12 months sum to year,
// monthly heat balance closes within 1%, 1,000 random designs/settings proving lower glass g-value
// never increases cooling, and comfort-by-side output.
import assert from 'node:assert/strict';
import { simulate, ENERGY_DEFAULTS } from '../web/js/sim/energy.js';
import { evaluateEnergyIdeas, monthlyClosureErrorPct, ENERGY_IDEAS, applyIdeaToProject } from '../web/js/energy-ideas.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic synthetic full-year hourly climate (8760 h, warm Gulf-like profile). */
function makeYearClimate(baseTemp = 27, ampSeason = 9, ampDay = 6, solarScale = 1.0) {
  const daysPerMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const time = [], t = [], ghi = [], dni = [], dhi = [];
  let doy = 0;
  for (let mo = 1; mo <= 12; mo++) {
    for (let d = 1; d <= daysPerMonth[mo - 1]; d++) {
      doy++;
      const season = Math.sin((2 * Math.PI * (doy - 105)) / 365);
      for (let h = 0; h < 24; h++) {
        time.push(`2025-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`);
        const dayWave = Math.sin((2 * Math.PI * (h - 9)) / 24);
        t.push(baseTemp + ampSeason * season + ampDay * dayWave);
        const sunElev = Math.max(0, Math.sin((Math.PI * (h - 6)) / 12));
        const g = solarScale * (650 + 250 * season) * sunElev;
        ghi.push(g);
        dni.push(g * 0.72);
        dhi.push(g * 0.28);
      }
    }
  }
  return { time, t, ghi, dni, dhi, lon: 55.3, utc_offset_s: 14400, source: 'Synthetic test year', year: 2025 };
}

function makeMass(w = 30, d = 18, floors = 5, ftf = 3.2) {
  return {
    id: 'm1',
    name: 'Block A',
    use: 'residential',
    base: 0,
    floors,
    ftf,
    shapes: [{ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [] }],
  };
}

const clim = makeYearClimate();
const baseProj = { units: { wwr: 45 }, energy: {} };
const baseMass = [makeMass(30, 18, 5, 3.2)];

// 1. Existing energy results are identical to the last digit when no idea is used
{
  const r1 = simulate(baseMass, clim, baseProj, 25.2);
  const r2 = simulate(baseMass, clim, { units: { wwr: 45 } }, 25.2);
  assert.equal(r1.cooling, r2.cooling, 'cooling must match to last digit');
  assert.equal(r1.heating, r2.heating, 'heating must match to last digit');
  assert.equal(r1.comfort, r2.comfort, 'comfort must match to last digit');
  assert.equal(r1.overheating, r2.overheating, 'overheating must match to last digit');
  assert.equal(r1.peakCooling, r2.peakCooling, 'peakCooling must match to last digit');

  // 2. Twelve months add up to the year
  assert.equal(r1.monthly.length, 12);
  const sumCool = r1.monthly.reduce((s, m) => s + m.cooling, 0);
  const sumHeat = r1.monthly.reduce((s, m) => s + m.heating, 0);
  assert.ok(Math.abs(sumCool - r1.cooling) < 1e-9, `12-month cooling ${sumCool} != annual ${r1.cooling}`);
  assert.ok(Math.abs(sumHeat - r1.heating) < 1e-9, `12-month heating ${sumHeat} != annual ${r1.heating}`);

  // 3. Monthly heat balance closes to within 1% for every month
  const errPct = monthlyClosureErrorPct(r1.monthly);
  assert.ok(errPct < 1.0, `monthly balance closure error ${errPct}% >= 1%`);

  // 4. Comfort without cooling by facade side
  assert.equal(r1.comfortBySide.length, 4, 'rectangular block should report N/E/S/W sides');
  for (const s of r1.comfortBySide) {
    assert.ok(s.hoursAbove >= 0 && s.hoursAbove <= 8760);
    assert.ok(s.hottestMonth >= 1 && s.hottestMonth <= 12);
  }
}

// 5. Evaluate all 7 ideas
{
  const res = evaluateEnergyIdeas(baseMass, clim, baseProj, 25.2);
  assert.equal(res.ideas.length, 7);
  const glassIdea = res.ideas.find((x) => x.id === 'better_glass');
  assert.ok(glassIdea.deltaKwh < 0, 'lower g_value (0.25 vs 0.35) should reduce cooling');
}

// 6. 1,000 seeded random designs/settings: glass with lower g-value NEVER increases cooling
{
  const rnd = mulberry32(63001);
  // Use a 30-day representative multi-season sample (720 h) so 1,000 × 2 simulations run in < 1.5s
  const sampleIdx = [];
  for (let mo = 0; mo < 12; mo++) {
    const start = mo * 730;
    for (let h = 0; h < 60 && start + h < clim.t.length; h++) sampleIdx.push(start + h);
  }
  const subClim = {
    time: sampleIdx.map((i) => clim.time[i]),
    t: sampleIdx.map((i) => clim.t[i]),
    ghi: sampleIdx.map((i) => clim.ghi[i]),
    dni: sampleIdx.map((i) => clim.dni[i]),
    dhi: sampleIdx.map((i) => clim.dhi[i]),
    lon: clim.lon,
    utc_offset_s: clim.utc_offset_s,
    source: clim.source,
    year: clim.year,
  };
  const glassIdea = ENERGY_IDEAS.find((x) => x.id === 'better_glass');

  for (let i = 0; i < 1000; i++) {
    const w = 10 + rnd() * 50;
    const d = 10 + rnd() * 35;
    const floors = 1 + Math.floor(rnd() * 14);
    const wwr = 10 + Math.round(rnd() * 75);
    const gHigh = 0.25 + rnd() * 0.55;
    const gLow = Math.max(0.1, gHigh - (0.05 + rnd() * 0.25));
    const proj = {
      units: { wwr },
      energy: {
        u_wall: 0.15 + rnd() * 1.2,
        u_window: 0.8 + rnd() * 2.5,
        g_value: gHigh,
        shading: 0.2 + rnd() * 0.8,
        ach: 0.2 + rnd() * 1.5,
        cool_sp: 22 + rnd() * 5,
        mass_kj: 80 + rnd() * 240,
      },
    };
    const m = [makeMass(w, d, floors, 3.0 + rnd() * 1.2)];
    const lat = 15 + rnd() * 35;
    const rHigh = simulate(m, subClim, proj, lat);
    const rLow = simulate(m, subClim, applyIdeaToProject(proj, glassIdea, gLow), lat);
    assert.ok(rLow.cooling <= rHigh.cooling + 1e-6, `case ${i}: lower g (${gLow.toFixed(2)}) increased cooling ${rLow.cooling} > ${rHigh.cooling} (g=${gHigh.toFixed(2)})`);
  }
}

console.log('energy-balance.mjs PASS (exact parity, 12-month sum, <1% closure, 1,000 random lower-g cases)');
