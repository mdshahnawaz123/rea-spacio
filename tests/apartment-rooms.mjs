// Rooms inside apartments (web/js/apartment-rooms.js): hand-checked on rectangles, then on real generated plans.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { roomsForUnit, roomsForLayout, DBC_ROOMS, ROOM_MODULES } = await import('../web/js/apartment-rooms.js');
const { parsePlanPrompt, planOptions, planSvg } = await import('../web/js/floor-plan-prompt.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const rect = (x0, y0, x1, y1) => [{ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] }];
const unit = (type, x0, y0, x1, y1) => ({ type, shape: rect(x0, y0, x1, y1), area: (x1 - x0) * (y1 - y0) });
const corridorBelow = rect(-50, -2, 50, 0);   // corridor along y = 0, homes above it
const by = (r, kind) => r.rooms.filter((x) => x.kind === kind);
const sumArea = (r) => r.rooms.reduce((t, x) => t + x.area, 0);

// 1. a 2-bed home 10 m wide × 9 m deep, corridor at the bottom. By hand:
//    service band 0.33 × 9 = 2.97 m; facade band 6.03 m deep; bedroom width max(3, 10.5/6.03) = 3 m;
//    living 10 − 2×3 = 4 m wide (24.12 m²); bedrooms 3 × 6.03 = 18.09 m²; hall 1.4 m; two baths 1.9 m; kitchen 10 − 1.4 − 3.8 = 4.8 m
{
  const r = roomsForUnit(unit('b2', 0, 0, 10, 9), corridorBelow);
  eq(r.frame.side, 'bottom', 'the corridor side is found');
  eq(r.rooms.map((x) => x.label), ['Living', 'Bed 1', 'Bed 2', 'Entry', 'Kitchen', 'Bath 1', 'Bath 2'], 'rooms');
  near(by(r, 'living')[0].area, 4 * 6.03, 0.02, 'living area'); near(by(r, 'bedroom')[0].area, 3 * 6.03, 0.02, 'bedroom area');
  near(by(r, 'kitchen')[0].area, 4.8 * 2.97, 0.02, 'kitchen area'); near(by(r, 'bath')[0].area, 1.9 * 2.97, 0.02, 'bath area');
  near(sumArea(r), 90, 0.05, 'the rooms tile the whole home: no gap, no overlap');
  ok(r.ok && r.checks.every((c) => c.ok && c.clause.startsWith('DBC')), 'all DBC checks pass, each with its clause');
  // living and bedrooms touch the facade (y = 9); hall, kitchen, baths touch the corridor (y = 0)
  const ys = (x) => P.regionPts(x.shape).map((p) => p[1]);
  ok([...by(r, 'living'), ...by(r, 'bedroom')].every((x) => Math.max(...ys(x)) > 8.99), 'living room and bedrooms are on the facade');
  ok([...by(r, 'hall'), ...by(r, 'kitchen'), ...by(r, 'bath')].every((x) => Math.min(...ys(x)) < 0.01 && Math.max(...ys(x)) < 3), 'entry, kitchen and baths are on the corridor side');
}
// 2. the same home turned: corridor on the right, or on top; rotated 30°: same room areas
{
  const base = roomsForUnit(unit('b2', 0, 0, 10, 9), corridorBelow).rooms.map((x) => x.area).sort();
  const right = roomsForUnit(unit('b2', 0, 0, 9, 10), rect(9, -50, 11, 50));
  eq(right.rooms.map((x) => x.area).sort(), base, 'corridor on the right: same rooms');
  const xs = (x) => P.regionPts(x.shape).map((p) => p[0]);
  ok(right.rooms.filter((x) => x.kind === 'bath').every((x) => Math.max(...xs(x)) > 8.99), 'baths against the corridor on the right');
  const rot = (p) => P.rot(p, [0, 0], Math.PI / 6);
  const turned = { type: 'b2', area: 90, shape: [{ outer: [[0, 0], [10, 0], [10, 9], [0, 9]].map(rot), holes: [] }] };
  const corr = [{ outer: [[-50, -2], [50, -2], [50, 0], [-50, 0]].map(rot), holes: [] }];
  const t = roomsForUnit(turned, corr);
  ok(t.rooms.map((x) => x.area).sort().every((v, i) => Math.abs(v - base[i]) < 0.03), 'rotated 30°: same room areas');
}
// 3. types: studio, 1-bed, 3-bed
{
  const st = roomsForUnit(unit('studio', 0, 0, 5, 8), corridorBelow);
  eq(st.rooms.map((x) => x.kind), ['studio', 'hall', 'kitchen', 'bath'], 'studio: one room, entry, kitchen, bath');
  ok(st.checks.some((c) => c.rule === 'Studio size' && c.ok && c.value === '40 m²'), 'studio 40 m² ≥ 21 m²');
  ok(!roomsForUnit(unit('studio', 0, 0, 4, 5), corridorBelow).ok, 'a 20 m² studio fails the 21 m² minimum');
  const b1 = roomsForUnit(unit('b1', 0, 0, 7, 9), corridorBelow);
  eq(by(b1, 'bedroom').length, 1, 'one bedroom'); eq(by(b1, 'bath').length, 1, 'one bath');
  const b3 = roomsForUnit(unit('b3', 0, 0, 14, 9.5), corridorBelow);
  eq([by(b3, 'bedroom').length, by(b3, 'bath').length], [3, 2], '3 bedrooms, 2 baths');
  near(sumArea(b3), 14 * 9.5, 0.05, 'rooms tile the home');
}
// 4. honest failures
{
  // a 2-bed only 7 m wide: 3 m living + only one 3 m bedroom fits
  // (it stands between two neighbours, so only its top wall is an outside wall)
  const neighbours = [...rect(-10, 0, 0, 9), ...rect(7, 0, 17, 9)];
  const narrow = roomsForUnit(unit('b2', 0, 0, 7, 9), corridorBelow, neighbours);
  eq(by(narrow, 'bedroom').length, 1, 'only one bedroom is drawn');
  const c = narrow.checks.find((x) => x.rule === 'Bedrooms that fit');
  eq([c.ok, c.value], [false, '1 of 2'], 'and the shortfall is reported, not hidden');
  ok(!narrow.ok, 'the home is marked as not meeting the code');
  // a very deep home: facade band 13.4 m deep with 3 m rooms breaks the 3 × depth rule (13.4 > 9)
  const deep = roomsForUnit(unit('b1', 0, 0, 6, 20), corridorBelow, [...rect(-10, 0, 0, 20), ...rect(6, 0, 16, 20)]);
  ok(deep.checks.some((x) => x.rule.endsWith('depth') && !x.ok), 'room depth over 3 × its width fails B.6.5.2.2');
  // a small home 5 × 5 m: the kitchen zone is 5 − 1.4 − 1.9 = 1.7 m wide, under the 1.8 m of an enclosed kitchen -> open kitchen
  const small = roomsForUnit(unit('b1', 0, 0, 5, 5), corridorBelow);
  const k = by(small, 'kitchen')[0];
  ok(k && k.label === 'Open kitchen' && !small.checks.some((x) => x.rule === 'Kitchen size'), 'a small kitchen zone is an open kitchen (the enclosed-kitchen minimum does not apply)');
  // an L-shaped home (corner home wrapping the corridor end): 10 × 4 m leg + 4 × 6 m leg = 64 m².
  // Its largest rectangle (10 × 4 = 40 m²) is the main part; the other leg (4 × 6 = 24 m², 4 m wide) is a code-size bedroom.
  const L = { type: 'b2', shape: [{ outer: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], holes: [] }], area: 64 };
  const lr = roomsForUnit(L, corridorBelow);
  ok(lr.lShaped && !lr.irregular && lr.rooms.length >= 4, 'an L-shaped home is set out as a main part plus its leg');
  const legRoom = lr.rooms.find((x) => Math.abs(x.area - 24) < 0.1);
  ok(legRoom && legRoom.kind === 'bedroom', 'the 24 m² leg is a bedroom');
  near(lr.rooms.reduce((t, x) => t + x.area, 0), 64, 0.3, 'main part and leg together cover the home');
  ok(lr.checks.some((x) => x.rule === 'Bedrooms that fit'), 'bedroom count is still checked');
  // a leg too narrow for a bedroom (2 m wide) is a store, not a bedroom
  const thin = roomsForUnit({ type: 'b2', shape: [{ outer: [[0, 0], [10, 0], [10, 8], [2, 8], [2, 14], [0, 14]], holes: [] }], area: 92 }, corridorBelow);
  ok(thin.rooms.some((x) => x.kind === 'store' && Math.abs(x.area - 12) < 0.1), 'a 2 m wide leg is a store');
  // a triangle has no usable rectangle: flagged, and no rooms are made up
  const tri = roomsForUnit({ type: 'studio', shape: [{ outer: [[0, 0], [9, 0], [0, 9]], holes: [] }], area: 40.5 }, corridorBelow);
  ok(tri.irregular && tri.rooms.length === 0 && tri.checks.some((x) => x.rule === 'Regular outline' && !x.ok), 'a triangular home gets no made-up rooms and is flagged');
  eq([DBC_ROOMS.habitable.area, DBC_ROOMS.habitable.dim, DBC_ROOMS.studio.area, DBC_ROOMS.kitchen.area, DBC_ROOMS.kitchen.dim], [10.5, 3, 21, 5.4, 1.8], 'DBC Table B.3 values');
  ok(ROOM_MODULES.hall > 1 && ROOM_MODULES.bath > 1.5, 'modules');
}
// 4b. an end home has outside walls on three sides: it may be set out the other way so both bedrooms fit;
//     the same home between two neighbours may not (its side walls are party walls)
{
  const corridorEnd = rect(-30, 3.6, 0, 5.4);        // the corridor ends at the home's left wall
  const end = roomsForUnit(unit('b2', 0, 0, 9, 12), corridorEnd, []);
  eq(by(end, 'bedroom').length, 2, 'end home: both bedrooms fit when the rooms face the long outside wall');
  ok(end.ok, 'and it meets the code sizes');
  ok(end.rooms.find((x) => x.kind === 'hall') && P.regionDistance(end.rooms.find((x) => x.kind === 'hall').shape, corridorEnd) < 0.6, 'its entry hall is at the corridor');
  const boxed = roomsForUnit(unit('b2', 0, 0, 9, 12), corridorEnd, [...rect(0, 12, 9, 20), ...rect(0, -8, 9, 0)]);
  ok(by(boxed, 'living').length === 1 && [...by(boxed, 'living'), ...by(boxed, 'bedroom')].every((x) => Math.max(...P.regionPts(x.shape).map((p) => p[0])) > 8.99), 'with neighbours above and below, living room and bedrooms stay on the one outside wall');
}

// 5. on a real generated plan: every home gets rooms inside its own outline; areas add up; summary counts
{
  const project = newProject('Rooms');
  project.site.plot = [[0, 0], [160, 0], [160, 120], [0, 120]];
  const slab = createBuilding([[20, 20], [92, 20], [92, 41], [20, 41]], { name: 'Slab', use: 'residential', floors: 8, ftf: 3.2 });
  const o = planOptions(slab, project, parsePlanPrompt('mostly 2-bed with some 1-bed', project.units)).options[0];
  const R = o.rooms;
  ok(R && R.units.length === o.layout.units.length && R.summary.homes === o.measures.homes, 'rooms for every home of the option');
  for (const u of R.units) {
    const home = o.layout.units.find((x) => x.id === u.id);
    if (u.irregular) { ok(u.rooms.length === 0 && !u.ok, `home ${u.id}: irregular, flagged, no rooms drawn`); continue; }
    const outside = u.rooms.reduce((t, r) => t + P.regionArea(P.difference(r.shape, P.offset(home.shape, 0.02))), 0);
    ok(outside < 0.1, `home ${u.id}: rooms inside the home`);
    ok(sumArea(u) <= home.area + 0.1 && sumArea(u) >= home.area * 0.97, `home ${u.id}: rooms cover the home (${sumArea(u).toFixed(1)} of ${home.area.toFixed(1)} m²)`);
    ok(by(u, 'bath').length >= 1 && by(u, 'hall').length === 1 && (by(u, 'living').length === 1 || u.type === 'studio'), `home ${u.id}: entry, bath and living room`);
  }
  eq(R.summary.irregular, R.units.filter((u) => u.irregular).length, 'irregular homes are counted');
  ok(R.units.filter((u) => !u.irregular).length >= R.units.length / 2, 'most homes get a room layout');
  eq(R.summary.homesOK, R.units.filter((u) => u.ok).length, 'summary counts homes that pass');
  ok(R.summary.homesOK >= 1 && R.summary.rooms > (R.summary.homes - R.summary.irregular) * 4, `${R.summary.homesOK} of ${R.summary.homes} homes meet the room sizes; ${R.summary.rooms} rooms in the ${R.summary.homes - R.summary.irregular} regular homes`);
  eq(Object.values(R.summary.failed).reduce((a, b) => a + b, 0) > 0, R.summary.homesOK < R.summary.homes, 'failures are listed exactly when a home fails');
  const svg = planSvg(slab, o, { title: 'Slab' });
  ok(svg.includes('Living') && svg.includes('Bed') && svg.includes(`${R.summary.homesOK} of ${R.summary.homes} homes meet`), 'the drawing shows the rooms and the code result');
  ok(!/NaN|undefined/.test(svg), 'no broken numbers');
  eq(roomsForLayout({ units: [], corridor: [], cores: [] }).summary, { homes: 0, homesOK: 0, irregular: 0, rooms: 0, failed: {} }, 'empty layout');
}
console.log(`apartment-rooms: ${checks} checks passed`);
