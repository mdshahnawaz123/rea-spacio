// T-064 unit tests: empty fields give exact same results & designHash,
// constant-moisture RH adjustment, night-only city heat, 1,000 random settings proving
// cooling never falls when degrees are added, and hash invalidation on degree changes.
import assert from 'node:assert/strict';
import {
  hasClimateShift,
  normalizeClimateShift,
  adjustRhConstantMoisture,
  applyClimateShift,
  formatClimateShiftBadge,
  shiftUtciInputs,
} from '../web/js/climate-shift.js';
import { simulate } from '../web/js/sim/energy.js';
import { designHash } from '../web/js/metrics.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSubYearClimate() {
  const time = [], t = [], rh = [], ghi = [], dni = [], dhi = [];
  for (let mo = 1; mo <= 12; mo++) {
    for (let d = 1; d <= 3; d++) {
      const season = Math.sin((2 * Math.PI * (mo * 30 - 105)) / 365);
      for (let h = 0; h < 24; h++) {
        time.push(`2025-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`);
        t.push(27 + 9 * season + 5 * Math.sin((2 * Math.PI * (h - 9)) / 24));
        rh.push(55);
        const s = Math.max(0, Math.sin((Math.PI * (h - 6)) / 12));
        const g = (650 + 200 * season) * s;
        ghi.push(g); dni.push(g * 0.7); dhi.push(g * 0.3);
      }
    }
  }
  return { time, t, rh, ghi, dni, dhi, lon: 55.27, utc_offset_s: 14400, source: 'Test', year: 2025 };
}

const clim = makeSubYearClimate();
const mass = { id: 'm1', name: 'Block', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[0, 0], [30, 0], [30, 18], [0, 18]], holes: [] }] };
const proj = { site: { plot: [[0, 0], [80, 0], [80, 60], [0, 60]] }, units: { wwr: 45 }, parking: {}, rules: {}, energy: {}, analysis: {} };
const alt = { masses: [mass] };

// 1. Empty fields give exact same results and exact same study fingerprint (designHash)
{
  assert.equal(normalizeClimateShift({ warmerC: '', cityHeatC: '', source: '' }), null);
  assert.equal(hasClimateShift(null), false);
  assert.equal(hasClimateShift({ warmerC: 0, cityHeatC: 0 }), false);
  const h0 = designHash(proj, alt);
  const hEmpty = designHash({ ...proj, climateShift: { warmerC: 0, cityHeatC: 0 } }, alt);
  assert.equal(h0, hEmpty, 'Empty climateShift must produce identical designHash');
  assert.equal(applyClimateShift(clim, null, 25.2), clim, 'Empty shift returns same climate reference');
}

// 2. Stored study with other degrees has a different designHash (shown out of date)
{
  const h0 = designHash(proj, alt);
  const h2 = designHash({ ...proj, climateShift: normalizeClimateShift({ warmerC: 2, source: '2050' }) }, alt);
  const h4 = designHash({ ...proj, climateShift: normalizeClimateShift({ warmerC: 4, source: '2050' }) }, alt);
  assert.notEqual(h0, h2, '+2 C must change designHash');
  assert.notEqual(h2, h4, '+4 C must differ from +2 C designHash');
}

// 3. Constant-moisture RH adjustment: warmer air lowers RH while keeping vapor pressure constant
{
  const rhNew = adjustRhConstantMoisture(30, 60, 32);
  assert.ok(rhNew < 60 && rhNew > 50, `expected RH ~53.5%, got ${rhNew}`);
  assert.equal(adjustRhConstantMoisture(30, 60, 30), 60);
  const uShift = shiftUtciInputs({ ta: 32, rh: 50, hour: 14, month: 6, day: 21, lat: 25.2 }, { warmerC: 2, cityHeatC: 3 });
  assert.equal(uShift.ta, 34, 'Daytime 14:00 should add warmerC=2 only, not night-only cityHeatC=3');
  assert.ok(uShift.rh < 50, 'RH should drop at higher temp with constant moisture');
  const uNight = shiftUtciInputs({ ta: 28, rh: 60, hour: 2, month: 6, day: 21, lat: 25.2 }, { warmerC: 2, cityHeatC: 3 });
  assert.equal(uNight.ta, 33, 'Nighttime 02:00 should add warmerC+cityHeatC = 5');
}

// 4. Badge wording and validation bounds (0..8)
{
  const cfg = normalizeClimateShift({ warmerC: 2, cityHeatC: 1.5, source: 'Brief' });
  const badge = formatClimateShiftBadge(cfg);
  assert.ok(badge.includes('+2 °C') && badge.includes('typed by you') && badge.includes('Brief'), `unexpected badge: ${badge}`);
  assert.throws(() => normalizeClimateShift({ warmerC: 9 }));
  assert.throws(() => normalizeClimateShift({ cityHeatC: -1 }));
}

// 5. 1,000 seeded random settings: cooling NEVER falls when degrees are added
{
  const rnd = mulberry32(64001);
  for (let i = 0; i < 1000; i++) {
    const warmerC = Math.round(rnd() * 80) / 10; // 0..8
    const cityHeatC = Math.round(rnd() * 80) / 10; // 0..8
    const wwr = 15 + Math.round(rnd() * 65);
    const p = {
      units: { wwr },
      energy: {
        u_wall: 0.15 + rnd() * 1.0,
        g_value: 0.2 + rnd() * 0.5,
        ach: 0.2 + rnd() * 1.2,
        cool_sp: 22 + rnd() * 5,
        mass_kj: 80 + rnd() * 200,
      },
    };
    const lat = 15 + rnd() * 35;
    const baseRes = simulate([mass], clim, p, lat);
    const shiftedClim = applyClimateShift(clim, { warmerC, cityHeatC }, lat);
    const hotRes = simulate([mass], shiftedClim, p, lat);
    assert.ok(hotRes.cooling >= baseRes.cooling - 1e-6, `case ${i}: cooling fell (${hotRes.cooling} < ${baseRes.cooling}) for +${warmerC}C / +${cityHeatC}C night`);
  }
}

console.log('climate-shift.mjs PASS (empty parity, hash invalidation, constant-moisture RH, night-only city heat, 1,000 random cases)');
