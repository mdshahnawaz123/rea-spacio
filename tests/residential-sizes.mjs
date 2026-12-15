// T-041: Residential generator blocks scale with plot size and brief (no fixed 90 x 55 m caps).
// Synthetic plots only: 60x50 m, 110x80 m, 250x180 m, and 250x180 m turned 30 deg with frontEdges:[0].
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const P = await import('../web/js/poly.js');
const { ResidentialGenerator: G } = await import('../web/js/residential-generator.js');
const { FloorPlanGenerator: F } = await import('../web/js/floor-plans.js');

const rectRing = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const rotateRing = (ring, deg) => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return ring.map(([x, y]) => [x * c - y * s, x * s + y * c]);
};

function usableOf(ring, setback = 3) {
  const plot = [P.norm({ outer: P.ccw(ring), holes: [] })];
  return setback > 0 ? P.intersect(plot, P.offset(plot, -setback)) : plot;
}

function assertCommonChecks(res, ring, setback, label) {
  const usable = usableOf(ring, setback);
  assert.equal(res.options.length, 3, `${label}: must return 3 options`);
  for (const opt of res.options) {
    assert.ok(opt.feasible, `${label} ${opt.id}: must be feasible (${opt.feasibilityWarnings.join('; ')})`);
    assert.ok(opt.masses.length >= 1, `${label} ${opt.id}: must place at least 1 mass`);
    assert.ok(opt.checks.buildingParkingOverlap < 0.05, `${label} ${opt.id}: building/parking overlap must be 0`);
    assert.ok(
      P.regionArea(P.intersect(opt.residential, opt.parking)) < 0.05,
      `${label} ${opt.id}: geometric residential/parking overlap must be 0`
    );
    let fpSum = 0;
    for (const m of opt.masses) {
      const outside = P.regionArea(P.difference(m.shapes, usable));
      assert.ok(outside < 0.5, `${label} ${opt.id} ${m.name}: outside usable ${outside.toFixed(2)} m² >= 0.5`);
      const fp = F.generateLayout(m);
      assert.ok(fp.supported, `${label} ${opt.id} ${m.name}: FloorPlanGenerator must support placed mass`);
      fpSum += fp.reconciliation.homesPerBuilding;
    }
    assert.equal(opt.counts.homes, fpSum, `${label} ${opt.id}: homes count must match FloorPlanGenerator sum`);
    if (opt.id === '02-pavilions' && opt.masses.length > 1) {
      assert.ok(
        typeof opt.checks.minimumBuildingSeparation === 'number' && opt.checks.minimumBuildingSeparation >= 15.9,
        `${label} ${opt.id}: pavilion separation ${opt.checks.minimumBuildingSeparation} m < 16 m`
      );
    }
    if (opt.id === '03-parking') {
      for (const m of opt.masses) {
        const dim = F.generateLayout(m).dimensions;
        assert.ok(
          Math.max(dim.width, dim.depth) >= 27.9,
          `${label} ${opt.id} ${m.name}: Perimeter block length ${Math.max(dim.width, dim.depth)} m < 28 m minimum`
        );
      }
    }
  }
}

/**
 * Verify Courtyard Living forms a genuine U (or closed ring):
 * - road wing along the frontage + West arm + East arm, both touching the road wing on opposite sides of the courtyard;
 * - zero residential mass inside the courtyard garden's outline.
 */
function assertCourtyardGeometry(res, label) {
  const court = res.options[0];
  const { origin, u, v } = res.frame;
  const southMasses = court.masses.filter((m) => /South/i.test(m.name));
  const westMasses = court.masses.filter((m) => /West/i.test(m.name));
  const eastMasses = court.masses.filter((m) => /East/i.test(m.name));
  assert.ok(southMasses.length >= 1, `${label}: Courtyard must have a road (South) wing`);
  assert.ok(westMasses.length >= 1, `${label}: Courtyard must have a West arm`);
  assert.ok(eastMasses.length >= 1, `${label}: Courtyard must have an East arm`);

  const southRegion = P.unionAll(southMasses.map((m) => m.shapes));
  const westRegion = P.unionAll(westMasses.map((m) => m.shapes));
  const eastRegion = P.unionAll(eastMasses.map((m) => m.shapes));

  // Each arm must touch the road wing
  assert.ok(P.regionDistance(westRegion, southRegion) < 0.15, `${label}: West arm must touch road wing`);
  assert.ok(P.regionDistance(eastRegion, southRegion) < 0.15, `${label}: East arm must touch road wing`);

  // West arm and East arm sit on opposite sides of the courtyard garden
  const wb = G.projectToBounds(westRegion, origin, u, v);
  const eb = G.projectToBounds(eastRegion, origin, u, v);
  assert.ok(wb.maxS < eb.minS + 0.1, `${label}: West and East arms must frame opposite sides of the courtyard`);

  // No residential mass lies inside the courtyard garden's outline
  assert.ok(P.regionArea(court.gardens) > 20, `${label}: Courtyard must frame a communal garden`);
  assert.ok(
    P.regionArea(P.intersect(court.residential, court.gardens)) < 0.05,
    `${label}: Residential mass must not overlap courtyard garden`
  );
  // Also check convex/rectangular interior of the garden: no loose mass inside its bounding frame
  const gb = G.projectToBounds(court.gardens, origin, u, v);
  const xy = (s, t) => [origin[0] + s * u[0] + t * v[0], origin[1] + s * u[1] + t * v[1]];
  const gardenBox = [P.norm({ outer: P.ccw([xy(gb.minS, gb.minT), xy(gb.maxS, gb.minT), xy(gb.maxS, gb.maxT), xy(gb.minS, gb.maxT)]), holes: [] })];
  for (const m of court.masses) {
    // Only inner courtyard garden area (clipped to gardenBox minus 0.5 m tolerance) must be free of any floating block
    const insideGarden = P.regionArea(P.intersect(m.shapes, court.gardens));
    assert.ok(insideGarden < 0.05, `${label}: ${m.name} lies inside courtyard garden (${insideGarden.toFixed(1)} m²)`);
    assert.ok(
      !/Court Wing/i.test(m.name),
      `${label}: No loose inner-court blocks allowed inside courtyard (${m.name})`
    );
    // Any non-perimeter mass whose centroid falls strictly inside the garden bounding box is forbidden
    const c = P.regionCentroid(m.shapes);
    const cs = (c[0] - origin[0]) * u[0] + (c[1] - origin[1]) * u[1];
    const ct = (c[0] - origin[0]) * v[0] + (c[1] - origin[1]) * v[1];
    const strictlyInGardenBox = cs > gb.minS + 0.5 && cs < gb.maxS - 0.5 && ct > gb.minT + 0.5 && ct < gb.maxT - 0.5;
    assert.ok(!strictlyInGardenBox, `${label}: ${m.name} centroid falls inside courtyard garden box`);
  }
}

// 1. Three synthetic plots with plot-appropriate targets (20, 60, 180 homes at G+3)
const plots = [
  { name: '60x50', ring: rectRing(60, 50), targetHomes: 20 },
  { name: '110x80', ring: rectRing(110, 80), targetHomes: 60 },
  { name: '250x180', ring: rectRing(250, 180), targetHomes: 180 },
];

const scaledRuns = plots.map((p) => {
  const res = G.generate(p.ring, { targetHomes: p.targetHomes, maxFloors: 4, setback: 3, frontEdges: [0] });
  assertCommonChecks(res, p.ring, 3, `${p.name} scaled`);
  assertCourtyardGeometry(res, `${p.name} scaled`);
  return { ...p, res };
});

// Footprint must grow monotonically with plot size for every concept (scaled targets)
for (const idx of [0, 1, 2]) {
  const [fpS, fpM, fpL] = scaledRuns.map((r) => r.res.options[idx].counts.buildingFootprint);
  const id = scaledRuns[0].res.options[idx].id;
  assert.ok(
    fpS < fpM && fpM < fpL,
    `${id} footprint must grow with plot size: 60x50=${fpS.toFixed(0)} < 110x80=${fpM.toFixed(0)} < 250x180=${fpL.toFixed(0)}`
  );
}

// Also verify footprint grows monotonically with plot size even under a fixed brief (targetHomes = 60)
const fixedRuns = plots.map((p) => {
  const res = G.generate(p.ring, { targetHomes: 60, maxFloors: 4, setback: 3, frontEdges: [0] });
  assertCommonChecks(res, p.ring, 3, `${p.name} fixed60`);
  return { ...p, res };
});
for (const idx of [0, 1, 2]) {
  const [fpS, fpM, fpL] = fixedRuns.map((r) => r.res.options[idx].counts.buildingFootprint);
  const id = fixedRuns[0].res.options[idx].id;
  assert.ok(
    fpS < fpM && fpM < fpL,
    `${id} footprint (fixed 60 homes) must grow with plot size: 60x50=${fpS.toFixed(0)} < 110x80=${fpM.toFixed(0)} < 250x180=${fpL.toFixed(0)}`
  );
}

// Homes within ±15% of targetHomes wherever the plot allows:
// - 110x80 (t=60) and 250x180 (t=180): all three concepts within ±15%
// - 60x50 (t=20): Courtyard within ±15%; Pavilions (max 2 blocks with >=16 m separation in 54x44 usable -> 14 homes)
//   and Perimeter (single 20 m road-frontage bar leaving rear parking -> 15 homes) are physically plot-capped.
for (const run of scaledRuns.slice(1)) {
  for (const opt of run.res.options) {
    const err = Math.abs(opt.counts.homes - run.targetHomes) / run.targetHomes;
    assert.ok(
      err <= 0.15 + 1e-9,
      `${run.name} ${opt.id}: homes ${opt.counts.homes} vs target ${run.targetHomes} (${(err * 100).toFixed(1)}% > 15%)`
    );
  }
}
const smallCourt = scaledRuns[0].res.options[0];
assert.ok(
  Math.abs(smallCourt.counts.homes - 20) / 20 <= 0.15 + 1e-9,
  `60x50 Courtyard homes ${smallCourt.counts.homes} must be within ±15% of 20`
);
assert.ok(scaledRuns[0].res.options[1].counts.homes >= 14, '60x50 Pavilions physically fits 2 blocks (14 homes)');
assert.ok(scaledRuns[0].res.options[2].counts.homes >= 15, '60x50 Perimeter physically fits 1 frontage bar (15 homes)');

// On 250x180, verify no fixed 90x55 m cap or 4-pavilion cap remains
const [largeCourt, largePav, largePerim] = scaledRuns[2].res.options;
const courtSpan = G.projectToBounds(largeCourt.residential, scaledRuns[2].res.frame.origin, scaledRuns[2].res.frame.u, scaledRuns[2].res.frame.v);
assert.ok(courtSpan.maxS - courtSpan.minS > 110, `250x180 Courtyard width ${(courtSpan.maxS - courtSpan.minS).toFixed(1)} m must exceed old 90 m cap`);
assert.ok(courtSpan.maxT - courtSpan.minT > 70, `250x180 Courtyard depth ${(courtSpan.maxT - courtSpan.minT).toFixed(1)} m must exceed old 55 m cap`);
assert.ok(largePav.masses.length > 4, `250x180 Pavilions count ${largePav.masses.length} must exceed old fixed 4 positions`);
assert.ok(largePerim.masses.length > 2, `250x180 Perimeter block count ${largePerim.masses.length} must exceed old 2-block cap`);

// 2. 250x180 plot turned 30 deg with frontEdges:[0] -> every building square to the 30 deg road
const turnedRing = rotateRing(rectRing(250, 180), 30);
const turnedRes = G.generate(turnedRing, { targetHomes: 180, maxFloors: 4, setback: 3, frontEdges: [0] });
assertCommonChecks(turnedRes, turnedRing, 3, '250x180 rot30');
for (const opt of turnedRes.options) {
  const err = Math.abs(opt.counts.homes - 180) / 180;
  assert.ok(err <= 0.15 + 1e-9, `rot30 ${opt.id}: homes ${opt.counts.homes} vs 180 exceeds ±15%`);
  for (const m of opt.masses) {
    const outer = m.shapes[0].outer;
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i], b = outer[(i + 1) % outer.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
      let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      deg = ((deg % 90) + 90) % 90; // modulo 90 deg: 30 deg for edges parallel/perpendicular to 30 deg road
      const delta = Math.min(Math.abs(deg - 30), Math.abs(deg - 30 - 90), Math.abs(deg - 30 + 90));
      assert.ok(delta < 0.5, `rot30 ${opt.id} ${m.name}: edge angle mod 90 = ${deg.toFixed(2)} deg (expected 30 deg)`);
    }
  }
}

// 3. Respect brief wingDepth (12–18 m) without blowing residential daylight depth
const narrowBrief = G.generate(rectRing(110, 80), { targetHomes: 60, maxFloors: 4, setback: 3, wingDepth: 14, frontEdges: [0] });
assertCommonChecks(narrowBrief, rectRing(110, 80), 3, '110x80 wingDepth=14');
assertCourtyardGeometry(narrowBrief, '110x80 wingDepth=14');
for (const m of narrowBrief.options[0].masses) {
  const fp = F.generateLayout(m);
  assert.ok(fp.dimensions.depth <= 14.5, `wingDepth=14 courtyard mass depth ${fp.dimensions.depth} m > 14.5 m`);
}

// 4. Irregular synthetic plots (trapezoid + L-plot): U with both arms touching road wing, clean courtyard garden, Perimeter >= 28 m
const trapezoidRing = [[0, 0], [200, 0], [160, 150], [30, 140]];
const trapRes = G.generate(trapezoidRing, { targetHomes: 120, maxFloors: 5, setback: 3, frontEdges: [0] });
assertCommonChecks(trapRes, trapezoidRing, 3, 'trapezoid');
assertCourtyardGeometry(trapRes, 'trapezoid');
for (const opt of trapRes.options) {
  const err = Math.abs(opt.counts.homes - 120) / 120;
  assert.ok(err <= 0.15 + 1e-9, `trapezoid ${opt.id}: homes ${opt.counts.homes} vs 120 (${(err * 100).toFixed(1)}% > 15%)`);
}

const lPlotRing = [[0, 0], [160, 0], [160, 70], [75, 70], [75, 160], [0, 160]];
const lRes = G.generate(lPlotRing, { targetHomes: 95, maxFloors: 4, setback: 3, frontEdges: [0] });
assertCommonChecks(lRes, lPlotRing, 3, 'L-plot');
assertCourtyardGeometry(lRes, 'L-plot');
for (const opt of lRes.options) {
  const err = Math.abs(opt.counts.homes - 95) / 95;
  assert.ok(err <= 0.15 + 1e-9, `L-plot ${opt.id}: homes ${opt.counts.homes} vs 95 (${(err * 100).toFixed(1)}% > 15%)`);
}

console.log('PASS: tests/residential-sizes.mjs (all synthetic plot scaling, trapezoid/L-plot U-arms, clean garden, Perimeter >= 28 m, containment, overlap, home target, and 30 deg alignment checks passed)');
