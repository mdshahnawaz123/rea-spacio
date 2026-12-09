import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

import { simulate } from '../web/js/sim/energy.js';
import { DETAIL_DEFAULTS } from '../web/js/parametric.js';

console.log('--- Testing Energy Glazing Sensitivity (F06 Regression) ---');

// Synthetic weather: 24 hours of sunny warm weather
const weather = {
  source: 'Synthetic Weather',
  year: 2023,
  time: Array.from({ length: 24 }, (_, i) => `2023-07-15T${String(i).padStart(2, '0')}:00:00Z`),
  t: Array.from({ length: 24 }, (_, i) => 32 + 6 * Math.sin((i - 8) * Math.PI / 12)), // 26°C to 38°C
  ghi: Array.from({ length: 24 }, (_, i) => (i >= 6 && i <= 18 ? 600 * Math.sin((i - 6) * Math.PI / 12) : 0)),
  dni: Array.from({ length: 24 }, (_, i) => (i >= 6 && i <= 18 ? 700 * Math.sin((i - 6) * Math.PI / 12) : 0)),
  dhi: Array.from({ length: 24 }, (_, i) => (i >= 6 && i <= 18 ? 150 : 0)),
  utc_offset_s: 0,
  lon: 55.0
};

const project = {
  units: { wwr: 45 }, // Global fallback
  energy: { heat_sp: 20, cool_sp: 24 }
};

const mLowGlazing = {
  id: 'bld_low',
  name: 'Low Glazing Building',
  base: 0,
  floors: 5,
  ftf: 3.5,
  shapes: [{ outer: [[0, 0], [30, 0], [30, 20], [0, 20]], holes: [] }],
  details: { ...DETAIL_DEFAULTS, wwr: 0.10 } // 10% glazing
};

const mHighGlazing = {
  id: 'bld_high',
  name: 'High Glazing Building',
  base: 0,
  floors: 5,
  ftf: 3.5,
  shapes: [{ outer: [[0, 0], [30, 0], [30, 20], [0, 20]], holes: [] }],
  details: { ...DETAIL_DEFAULTS, wwr: 0.90 } // 90% glazing
};

const resLow = simulate([mLowGlazing], weather, project, 25.0);
const resHigh = simulate([mHighGlazing], weather, project, 25.0);

console.log(`Low Glazing (10%): Cooling = ${resLow.cooling.toFixed(4)} kWh/m², WWR = ${resLow.buildings[0].wwr}%`);
console.log(`High Glazing (90%): Cooling = ${resHigh.cooling.toFixed(4)} kWh/m², WWR = ${resHigh.buildings[0].wwr}%`);

// F06: Changing m.details.wwr from 0.10 to 0.90 MUST change cooling energy demand!
assert.notStrictEqual(
  resLow.cooling,
  resHigh.cooling,
  `Glazing change from 10% to 90% had no effect on cooling energy: ${resLow.cooling} == ${resHigh.cooling}`
);
assert.ok(
  resHigh.cooling > resLow.cooling * 1.05,
  `High glazing building should require more cooling than low glazing building under solar irradiance`
);
assert.strictEqual(resLow.buildings[0].wwr, 10, 'Reported WWR for low-glazing building should be 10%');
assert.strictEqual(resHigh.buildings[0].wwr, 90, 'Reported WWR for high-glazing building should be 90%');

console.log('Energy glazing sensitivity test passed successfully!');
