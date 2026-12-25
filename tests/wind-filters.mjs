// T-065 unit tests: 8 directions unfiltered bit-identical to windRose(clim, 8),
// 12 single months weighted by hours sum to whole year, 1,000 seeded random filters
// proving direction shares add up to 100%, <200h flag, and askWindPoint direction breakdown.
import assert from 'node:assert/strict';
import {
  filteredWindRose,
  normalizeWindFilter,
  askWindPoint,
  WIND_PRESETS,
  MIN_FAIR_HOURS,
} from '../web/js/wind-filters.js';
import { windRose } from '../web/js/sim/climate.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeYearWindClimate() {
  const rnd = mulberry32(65000);
  const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const time = [], ws = [], wd = [], t = [];
  for (let mo = 1; mo <= 12; mo++) {
    const seasonT = 22 + 12 * Math.sin(((mo - 4) * Math.PI) / 6);
    for (let d = 1; d <= days[mo - 1]; d++) {
      for (let h = 0; h < 24; h++) {
        time.push(`2025-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`);
        ws.push(0.5 + rnd() * 11.5);
        wd.push((rnd() * 360) % 360);
        t.push(seasonT + 4 * Math.sin(((h - 9) * Math.PI) / 12) + (rnd() - 0.5) * 3);
      }
    }
  }
  return { time, ws, wd, t };
}

const clim = makeYearWindClimate();

// 1. 8 directions with no filter give bit-identical results to windRose(clim, 8)
{
  const r0 = windRose(clim, 8);
  const r1 = filteredWindRose(clim, null);
  const r2 = filteredWindRose(clim, normalizeWindFilter({ sectors: 8, months: [1,2,3,4,5,6,7,8,9,10,11,12], hourStart: 0, hourEnd: 23 }));
  assert.equal(r1.hours, r0.hours);
  assert.equal(r1.mean, r0.mean);
  assert.equal(r1.sectors.length, 8);
  for (let s = 0; s < 8; s++) {
    assert.equal(r1.sectors[s].freq, r0.sectors[s].freq, `sector ${s} freq mismatch`);
    assert.equal(r1.sectors[s].mean, r0.sectors[s].mean, `sector ${s} mean mismatch`);
    assert.deepEqual(r1.sectors[s].ex, r0.sectors[s].ex, `sector ${s} ex mismatch`);
    assert.equal(r2.sectors[s].freq, r0.sectors[s].freq);
  }
}

// 2. 12 single months weighted by hours add up to the whole year (for 8, 12, and 16 sectors)
for (const sectors of [8, 12, 16]) {
  const whole = filteredWindRose(clim, { sectors });
  const monthRoses = Array.from({ length: 12 }, (_, idx) => filteredWindRose(clim, { sectors, months: [idx + 1] }));
  const sumHours = monthRoses.reduce((s, r) => s + r.hours, 0);
  assert.equal(sumHours, whole.hours, `12 months hours ${sumHours} != whole ${whole.hours}`);

  for (let s = 0; s < sectors; s++) {
    const weightedFreq = monthRoses.reduce((acc, r) => acc + (r.hours / whole.hours) * r.sectors[s].freq, 0);
    assert.ok(Math.abs(weightedFreq - whole.sectors[s].freq) < 1e-12, `sector ${s} weighted monthly freq mismatch`);
  }
}

// 3. Ready presets work and < 200 hours flag triggers accurately
{
  const we = filteredWindRose(clim, WIND_PRESETS.winter_evenings);
  assert.ok(we.hours > 500 && we.hours < 1500, `winter evenings hours=${we.hours}`);
  assert.equal(we.tooFewHours, false);
  const tiny = filteredWindRose(clim, { months: [1], hourStart: 12, hourEnd: 13 });
  assert.ok(tiny.hours < MIN_FAIR_HOURS);
  assert.equal(tiny.tooFewHours, true);
}

// 4. 1,000 seeded random filters: direction shares ALWAYS add up to 100% whenever hours > 0
{
  const rnd = mulberry32(65001);
  const secOpts = [8, 12, 16];
  for (let i = 0; i < 1000; i++) {
    const sectors = secOpts[Math.floor(rnd() * 3)];
    const mCount = 1 + Math.floor(rnd() * 12);
    const months = [];
    for (let k = 0; k < mCount; k++) months.push(1 + Math.floor(rnd() * 12));
    const hourStart = Math.floor(rnd() * 24);
    const hourEnd = Math.floor(rnd() * 24);
    const minWs = rnd() < 0.4 ? rnd() * 5 : undefined;
    const maxWs = rnd() < 0.4 ? (minWs || 0) + 2 + rnd() * 10 : undefined;
    const rose = filteredWindRose(clim, { sectors, months, hourStart, hourEnd, minWs, maxWs });
    assert.equal(rose.sectors.length, sectors);
    assert.equal(rose.tooFewHours, rose.hours < MIN_FAIR_HOURS);
    if (rose.hours > 0) {
      const sumFreq = rose.sectors.reduce((s, x) => s + x.freq, 0);
      assert.ok(Math.abs(sumFreq - 1.0) < 1e-9, `case ${i}: sector shares sum to ${sumFreq} != 1`);
    }
  }
}

// 5. Ask a point: exceedance contributions by direction sum to totalExceedPct
{
  const rose = filteredWindRose(clim, { sectors: 12 });
  const dirs = rose.sectors.filter((s) => s.freq >= 0.02);
  const grids = dirs.map(() => ({
    NX: 4, NY: 4, X0: -10, Y0: -10, dx: 10, ang: 0, cx: 0, cy: 0,
    ratio: new Float32Array(16).fill(1.15),
  }));
  const pt = askWindPoint(5, 5, dirs, grids, rose, 4.0);
  assert.equal(pt.blocked, false);
  const sumContrib = pt.byDirection.reduce((s, d) => s + d.contribPct, 0);
  assert.ok(Math.abs(sumContrib - pt.totalExceedPct) < 1e-6, `direction sum ${sumContrib} != total ${pt.totalExceedPct}`);
}

console.log('wind-filters.mjs PASS (8-dir parity, 12-month sum, 1,000 random filters 100% shares, ask-a-point)');
