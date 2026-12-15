// Corridor-plate tiling: calibrated against SSH's C3045 Expo Valley Views L-blocks (10 homes per typical floor
// on a ~1,400 m2 L plate, 3 x 1BR / 5 x 2BR / 2 x 3BR, balcony-inclusive sizes 83 / 131 / 171 m2).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { layoutMass } = await import('../web/js/layout.js');

const p = newProject('Corridor tiling');
p.units.mix = { studio: { share: 0, area: 40 }, b1: { share: 28, area: 83 }, b2: { share: 53, area: 131 }, b3: { share: 19, area: 171 }, b4: { share: 0, area: 170 } };
p.units.unit_depth = 10;
const mass = (outer, floors = 11) => ({ id: 'm', name: 'm', use: 'residential', floors, ftf: 3.2, base: 0, shapes: [{ outer: P.ccw(outer), holes: [] }] });

function check(label, m, minHomes) {
  const L = layoutMass(m, p, 2);
  assert.ok(L.units.length >= minHomes, `${label}: ${L.units.length} homes, expected at least ${minHomes}`);
  for (const u of L.units) {
    assert.ok(P.regionArea(P.difference(u.shape, m.shapes)) < 0.05, `${label}: home inside the plate`);
    assert.ok(P.regionArea(P.intersect(u.shape, L.cores)) < 0.05, `${label}: home clear of the cores`);
    assert.ok(P.regionArea(P.intersect(u.shape, L.corridor)) < 0.05, `${label}: home clear of the corridor`);
    assert.ok(Math.abs(u.area - P.regionArea(u.shape)) < 0.5, `${label}: declared area matches the polygon`);
    assert.ok(u.facade && u.facade.w > 2, `${label}: every home has an outside wall`);
    assert.ok(u.area < 1.6 * 171, `${label}: no oversized home (${u.area.toFixed(0)} m2)`);
  }
  for (let i = 0; i < L.units.length; i++) for (let j = i + 1; j < L.units.length; j++)
    assert.ok(P.regionArea(P.intersect(L.units[i].shape, L.units[j].shape)) < 0.05, `${label}: homes must not overlap`);
  const nia = L.units.reduce((t, u) => t + u.area, 0);
  assert.ok(nia / P.regionArea(m.shapes) > 0.8, `${label}: efficiency ${(nia / P.regionArea(m.shapes) * 100).toFixed(0)}% (SSH: ~89%)`);
  return L;
}

// the real SSH plate of building 2954 (Level 01, outline of the walls)
const plate2954 = [[42.94, 9.82], [42.94, 12.52], [44.74, 13.6], [44.74, 20.14], [60.91, 20.14], [61.99, 21.94], [62.29, 21.94], [62.29, 20.14], [76.43, 20.14], [78.34, 23.32], [78.34, 36.99], [86.89, 36.99], [86.89, 38.49], [87.79, 39.99], [92.37, 39.99], [93.45, 38.19], [97.84, 38.19], [97.84, 18.51], [99.64, 17.13], [97.84, 17.13], [97.84, 10.69], [99.64, 10.69], [99.64, 10.39], [97.84, 9.31], [97.84, 0.64], [79.72, 0.64], [78.64, -1.16], [75.84, -1.16], [74.76, 0.64], [53.77, 0.64], [53.77, -1.16], [53.47, -1.16], [52.57, 0.34], [52.57, 2.19], [44.74, 2.19], [44.74, 8.74]];
const L1 = check('C3045 2954 plate', mass(plate2954), 9);
const mix = L1.units.reduce((t, u) => ((t[u.type] = (t[u.type] || 0) + 1), t), {});
assert.ok((mix.b2 || 0) >= 4 && (mix.b1 || 0) >= 2 && (mix.b3 || 0) >= 1, `mix close to SSH 3/5/2, got ${JSON.stringify(mix)}`);
assert.ok(P.regionArea(L1.cores) < 160, 'one compact core, not two full-depth slices');

// a clean L of the same size and a 60 x 20 m slab
check('clean L', mass([[44.7, 0.6], [97.8, 0.6], [97.8, 40], [78.3, 40], [78.3, 20.1], [44.7, 20.1]]), 9);
check('60 x 20 slab', mass([[0, 0], [60, 0], [60, 20], [0, 20]]), 7);

// the same plate moved and turned gives the same homes
const turned = plate2954.map(([x, y]) => [-y + 300, x - 120]);
const a = layoutMass(mass(plate2954), p, 2), b = layoutMass(mass(turned), p, 2);
assert.equal(a.units.length, b.units.length, 'rotation must not change the number of homes');
assert.ok(Math.abs(a.units.reduce((t, u) => t + u.area, 0) - b.units.reduce((t, u) => t + u.area, 0)) < 0.5, 'rotation must not change the floor area of homes');
console.log(`PASS corridor tiling: 2954 plate ${L1.units.length} homes ${JSON.stringify(mix)}`);
