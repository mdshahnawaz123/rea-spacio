// Unit tests for Outdoor Thermal Comfort (UTCI — Bröde et al. 2012 / COST Action 730):
// verifies exact operational polynomial against reference conditions, 10-band stress scale,
// pedestrian Tmrt radiant balance, and full 3D BVH shade + SVF study.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const {
  saturatedVaporPressureHPa,
  computeUTCI,
  utciCategory,
  clearSkyIrradiance,
  computePedestrianTmrt,
  runUtciStudy,
} = await import('../web/js/sim/utci.js');
const { buildBVH, buildSamples } = await import('../web/js/sim/analysis.js');
const { newProject, uid } = await import('../web/js/model.js');
const { computeDesign } = await import('../web/js/metrics.js');
const P = await import('../web/js/poly.js');

// 1. Official UTCI reference point: at reference condition (Tmrt=Ta=20°C, va10m=0.5 m/s, RH=50%), UTCI ≈ 20.0 °C
const uRef = computeUTCI(20, 20, 0.5, 50);
assert.ok(Math.abs(uRef - 20.0) < 0.25, `reference UTCI(20,20,0.5,50) should be ~20.0°C, got ${uRef.toFixed(3)}`);

// Saturation vapour pressure at 20°C is ~23.38 hPa
const es20 = saturatedVaporPressureHPa(20);
assert.ok(Math.abs(es20 - 23.38) < 0.1, `es(20°C) should be ~23.38 hPa, got ${es20.toFixed(3)}`);

// 2. Heat stress & shade response: sunlit vs shaded at Dubai summer Ta=35°C, RH=45%, va=2 m/s
const uSun = computeUTCI(35, 60, 2.0, 45);
const uShade = computeUTCI(35, 36, 2.0, 45);
assert.ok(uSun > 41 && uSun < 47, `sunlit summer UTCI should be ~42-45°C, got ${uSun.toFixed(2)}`);
assert.ok(uShade > 34 && uShade < 38, `shaded summer UTCI should be ~35-37°C, got ${uShade.toFixed(2)}`);
assert.ok(uSun - uShade > 5, `shade should reduce UTCI by > 5°C, got ${(uSun - uShade).toFixed(2)}°C`);

// 3. Official Ladybug / COST 730 benchmark points (must match published values to < 0.01 °C)
const uBench1 = computeUTCI(20, 20, 3, 50);
const uBench2 = computeUTCI(30, 30, 0.5, 90);
const uBench3 = computeUTCI(20, 36.3803, 0.5, 50);
const uBench4 = computeUTCI(26.413594, 26.413594, 5, 50);
assert.ok(Math.abs(uBench1 - 16.24224) < 0.01, `UTCI(20,20,3,50) expected 16.24224, got ${uBench1}`);
assert.ok(Math.abs(uBench2 - 35.511294) < 0.01, `UTCI(30,30,0.5,90) expected 35.511294, got ${uBench2}`);
assert.ok(Math.abs(uBench3 - 25.0) < 0.02, `UTCI(20,36.3803,0.5,50) expected 25.0, got ${uBench3}`);
assert.ok(Math.abs(uBench4 - 22.0) < 0.02, `UTCI(26.4136,26.4136,5,50) expected 22.0, got ${uBench4}`);
const uCold = computeUTCI(0, 0, 5.0, 50);
assert.ok(uCold < -13 && uCold > -16, `0°C at 5 m/s wind must be strong cold stress (~-14.7°C), got ${uCold.toFixed(2)}`);

// 4. Thermal stress category bands
assert.equal(utciCategory(47).key, 'extreme_heat');
assert.equal(utciCategory(41).key, 'very_strong_heat');
assert.equal(utciCategory(35).key, 'strong_heat');
assert.equal(utciCategory(28).key, 'moderate_heat');
assert.equal(utciCategory(20).key, 'comfortable');
assert.equal(utciCategory(5).key, 'slight_cold');
assert.equal(utciCategory(-5).key, 'moderate_cold');
assert.equal(utciCategory(-20).key, 'strong_cold');

// 5. Pedestrian Tmrt: sunlit point must be much warmer than shaded point at midday
const irr = clearSkyIrradiance(Math.PI / 3); // 60° sun altitude
assert.ok(irr.dni > 700 && irr.dhi > 50);
const tmrtSun = computePedestrianTmrt({ ta: 35, svf: 0.8, inShade: false, sunAltRad: Math.PI / 3 });
const tmrtShade = computePedestrianTmrt({ ta: 35, svf: 0.5, inShade: true, sunAltRad: Math.PI / 3 });
assert.ok(tmrtSun > tmrtShade + 12, `sunlit Tmrt (${tmrtSun.toFixed(1)}) should exceed shaded Tmrt (${tmrtShade.toFixed(1)}) by >12°C`);

// 6. Full 3D BVH UTCI study on a courtyard massing (Dubai 25.2°N)
const p = newProject('UTCI Courtyard Test');
p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
const masses = [
  { id: uid(), use: 'residential', floors: 8, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(10, 10, 90, 26) }, // tall south wing casts courtyard shade
  { id: uid(), use: 'residential', floors: 6, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(10, 26, 26, 70) }, // west wing
];
const D = computeDesign(p, { masses });
const bvh = buildBVH(masses, [], null);
const samples = buildSamples(masses, D, { cell: 1e9, groundCell: 4 }).filter((s) => s.kind === 'ground');

// Mild Dubai winter/spring afternoon (21 Mar, 14:00, Ta=22°C, RH=45%, va=3 m/s)
const resMild = await runUtciStudy({ bvh, samples, lat: 25.2, month: 3, day: 21, hour: 14, ta: 22, rh: 45, windSpeed: 3 });
assert.ok(resMild.groundCount > 50);
assert.ok(resMild.shadedShare > 5 && resMild.shadedShare < 95, `expected partial shading, got ${resMild.shadedShare.toFixed(1)}%`);
assert.ok(resMild.shadeCooling > 3, `expected shade cooling > 3°C, got ${resMild.shadeCooling}°C`);
assert.ok(resMild.comfortableShare > 20, `expected comfortable open space in mild spring, got ${resMild.comfortableShare.toFixed(1)}%`);

// Peak Dubai summer afternoon (21 Jun, 14:00, Ta=40°C, RH=45%, va=2.5 m/s)
const resHot = await runUtciStudy({ bvh, samples, lat: 25.2, month: 6, day: 21, hour: 14, ta: 40, rh: 45, windSpeed: 2.5 });
assert.ok(resHot.meanUtci > resMild.meanUtci + 14, 'summer mean UTCI must be much hotter than mild spring');
assert.ok(resHot.comfortableShare < 1, '40°C summer afternoon should not report false comfort');

// Shade at night with every surface at one temperature: mean radiant temperature is that temperature
{
  const { computePedestrianTmrt } = await import('../web/js/sim/utci.js');
  const t = computePedestrianTmrt({ ta: 36, svf: 0, inShade: true, sunAltRad: 0, dni: 0, dhi: 0 });
  assert.ok(Math.abs(t - 37.5) < 0.05, `Tmrt ${t} should equal the 37.5 °C surfaces`);
}

console.log('utci-comfort tests: PASS', {
  uRef: +uRef.toFixed(2),
  mildMean: resMild.meanUtci,
  mildComfortPct: Math.round(resMild.comfortableShare),
  shadedPct: Math.round(resMild.shadedShare),
  shadeCoolingC: resMild.shadeCooling,
  summerMean: resHot.meanUtci,
});
