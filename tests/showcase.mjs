// Showcase mode figures (web/js/showcase.js): the card shows the design's own computed figures, nothing else.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { showcaseFigures, SHOWCASE_TIMING } = await import('../web/js/showcase.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

// 1. by hand
{
  const D = { gfa: 30383, far: 3.4526, units: 212, storeys: 20, height: 66.6, coverage: 49.6, openSpace: 50.4,
    checks: [{ status: 'ok' }, { status: 'ok' }, { status: 'fail' }, { status: 'na' }, { status: 'unverified' }] };
  const F = showcaseFigures(D);
  eq(F.rows.map((r) => r[0]), ['GFA', 'FAR', 'Homes', 'Storeys', 'Height', 'Site coverage', 'Open plot area'], 'rows in order');
  eq(F.rows.map((r) => r[1]), [30383, 3.4526, 212, 20, 66.6, 49.6, 50.4], 'values are the design values, unrounded');
  eq(F.checks, { passed: 2, total: 3 }, 'only decided checks are counted: not-applicable and unverified are left out');
  eq(showcaseFigures({ ...D, units: 0 }).rows.some((r) => r[0] === 'Homes'), false, 'no homes row for a design without homes');
  eq(showcaseFigures({ gfa: 100, far: NaN, storeys: 1, height: 4, coverage: 10, openSpace: 90 }).rows.some((r) => r[0] === 'FAR'), false, 'a figure that is not a number is left out, not shown as 0');
  eq(showcaseFigures({ gfa: 1, far: 1, storeys: 1, height: 1, coverage: 1, openSpace: 1 }).checks, { passed: 0, total: 0 }, 'no checks: none claimed');
}
// 2. on a real computed design the card equals the design panel figures
{
  const p = newProject('Showcase');
  const m = createBuilding([[20, 20], [60, 20], [60, 45], [20, 45]], { name: 'Block', use: 'residential', floors: 8, ftf: 3.2 });
  const D = computeDesign(p, { id: 'a', name: 'A', masses: [m] });
  const F = showcaseFigures(D), get = (l) => F.rows.find((r) => r[0] === l)[1];
  eq([get('GFA'), get('FAR'), get('Storeys'), get('Height'), get('Site coverage')], [D.gfa, D.far, D.storeys, D.height, D.coverage], 'same numbers as the design');
  const decided = D.checks.filter((c) => c.status === 'ok' || c.status === 'fail');
  eq(F.checks, { passed: decided.filter((c) => c.status === 'ok').length, total: decided.length }, 'check count matches the checks panel');
  ok(F.checks.total > 5 && F.checks.passed <= F.checks.total, 'counts are sane');
}
ok(SHOWCASE_TIMING.rise > 1 && SHOWCASE_TIMING.sun > 3 && SHOWCASE_TIMING.orbit < 0.3, 'calm timing');
console.log(`showcase: ${checks} checks passed`);
