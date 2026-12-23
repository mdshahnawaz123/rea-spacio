// Rooms inside apartments (web/js/apartment-rooms.js): hand-checked on rectangles, then on real generated plans.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { roomsForUnit, roomsForLayout, wallPieces, DBC_ROOMS, ROOM_MODULES } = await import('../web/js/apartment-rooms.js');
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

const ys = (x) => P.regionPts(x.shape).map((p) => p[1]);
/** What every plan must keep to: a door to every room, bedrooms never through another bedroom, walls and windows where they belong. */
const sound = (r, name) => {
  const swing = (d) => r.rooms[d.rooms[0]], len = (w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  eq(r.doors.filter((d) => d.kind === 'entry').length, 1, `${name}: one front door`);
  ok(swing(r.doors.find((d) => d.kind === 'entry')).kind === 'hall', `${name}: it opens into the entry hall`);
  const seen = new Set([r.rooms.findIndex((x) => x.kind === 'hall')]);
  for (let k = 0; k < r.rooms.length; k++) {
    for (const o of r.openings) if (o.rooms.some((i) => seen.has(i))) o.rooms.forEach((i) => seen.add(i));
    for (const d of r.doors) if (d.rooms[1] != null && seen.has(d.rooms[1])) seen.add(d.rooms[0]);
  }
  eq(seen.size, r.rooms.length, `${name}: every room can be reached from the front door`);
  for (const d of r.doors) {
    const w = r.walls[d.wall];
    ok(w && [d.a, d.b].every((p) => P.segDist(p, w.a, w.b) < 0.03), `${name}: door on its wall`);
    ok(Math.abs(len(d) - d.w) < 0.01 && d.w >= 0.78 && Math.abs(Math.hypot(d.leaf[1][0] - d.a[0], d.leaf[1][1] - d.a[1]) - d.w) < 0.01, `${name}: door width and leaf`);
    ok(P.inRegion([(d.leaf[1][0] + d.b[0]) / 2, (d.leaf[1][1] + d.b[1]) / 2], swing(d).shape), `${name}: the door swings into its room`);
    if (swing(d).kind === 'bedroom') ok(r.rooms[d.rooms[1]].kind !== 'bedroom', `${name}: no bedroom through another bedroom`);
  }
  for (const w of r.windows) eq(r.walls[w.wall].kind, 'external', `${name}: windows only in outside walls`);
  r.rooms.forEach((x, i) => { if (['bedroom', 'living', 'studio'].includes(x.kind)) ok(r.windows.some((w) => w.room === i), `${name}: ${x.label} has a window`); });
  eq(r.bedsFit, r.rooms.filter((x) => x.kind === 'bedroom').length, `${name}: bedsFit is what stands`);
  ok(r.rooms.every((x) => x.kind !== 'store' || x.area <= 6), `${name}: no oversized store`);
};
// 1. a 2-bed home 10 m wide × 9 m deep between two neighbours, corridor at the bottom: two bedrooms side by side of the
//    living room along the only outside wall (y = 9), so living + 2 bedrooms = the 10 m of it
const sides = [...rect(-10, 0, 0, 9), ...rect(10, 0, 20, 9)];
{
  const r = roomsForUnit(unit('b2', 0, 0, 10, 9), corridorBelow, sides);
  eq(r.frame.side, 'bottom', 'the corridor side is found');
  eq([by(r, 'living').length, by(r, 'bedroom').length, by(r, 'hall').length, by(r, 'kitchen').length], [1, 2, 1, 1], 'rooms');
  ok(by(r, 'bath').length >= 2, 'at least two bathrooms');
  eq([r.bedsWanted, r.bedsFit, r.reason], [2, 2, null], 'both bedrooms stand');
  near(sumArea(r), 90, 0.05, 'the rooms tile the whole home: no gap, no overlap');
  ok(r.ok && r.checks.every((c) => c.ok && c.clause.startsWith('DBC')), 'all DBC checks pass, each with its clause');
  ok([...by(r, 'living'), ...by(r, 'bedroom')].every((x) => Math.max(...ys(x)) > 8.99), 'living room and bedrooms are on the facade');
  ok([...by(r, 'hall'), ...by(r, 'kitchen')].every((x) => Math.min(...ys(x)) < 0.01), 'entry and kitchen are on the corridor side');
  ok(by(r, 'bath').every((x) => Math.max(...ys(x)) < 5.5), 'bathrooms stand away from the window wall');
  ok(by(r, 'bath').some((x) => x.ensuite) && by(r, 'bath').some((x) => !x.ensuite), 'one bathroom for guests, one off a bedroom');
  sound(r, '2-bed');
  // wall data for the drawings: the outer walls add up to the outline, 10 m of it outside, 10 m on the corridor
  const len = (list) => list.reduce((t, w) => t + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 0);
  near(len(r.walls.filter((w) => w.kind === 'external')), 10, 0.01, 'outside wall'); near(len(r.walls.filter((w) => w.to === 'corridor')), 10, 0.01, 'corridor wall'); near(len(r.walls.filter((w) => w.to === 'home')), 18, 0.01, 'party walls');
  near(len(wallPieces(r)), len(r.walls) - len(r.doors) - len(r.windows), 0.02, 'wall pieces are the walls less doors and windows');
}
// 2. the same home turned: corridor on the right, or on top; rotated 30°: same room areas
{
  const base = roomsForUnit(unit('b2', 0, 0, 10, 9), corridorBelow, sides).rooms.map((x) => x.area).sort();
  const right = roomsForUnit(unit('b2', 0, 0, 9, 10), rect(9, -50, 11, 50), [...rect(0, -10, 9, 0), ...rect(0, 10, 9, 20)]);
  eq(right.rooms.map((x) => x.area).sort(), base, 'corridor on the right: same rooms');
  const xs = (x) => P.regionPts(x.shape).map((p) => p[0]);
  ok(right.rooms.filter((x) => x.kind === 'hall' || x.kind === 'kitchen').every((x) => Math.max(...xs(x)) > 8.99), 'entry and kitchen against the corridor on the right');
  const rot = (p) => P.rot(p, [0, 0], Math.PI / 6);
  const turned = { type: 'b2', area: 90, shape: [{ outer: [[0, 0], [10, 0], [10, 9], [0, 9]].map(rot), holes: [] }] };
  const corr = [{ outer: [[-50, -2], [50, -2], [50, 0], [-50, 0]].map(rot), holes: [] }];
  const t = roomsForUnit(turned, corr, sides.map((s) => P.mapShape(s, rot)));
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
  eq(by(b3, 'bedroom').length, 3, '3 bedrooms'); ok(by(b3, 'bath').length >= 2, 'at least 2 baths');
  sound(st, 'studio'); sound(b1, '1-bed'); sound(b3, '3-bed');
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
  const L = { type: 'b2', shape: [{ outer: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], holes: [] }], area: 64 };
  const lr = roomsForUnit(L, corridorBelow);
  ok(lr.lShaped && !lr.irregular && lr.rooms.length >= 4 && lr.bedsFit >= 1, 'a small L-shaped home is set out');
  near(lr.rooms.reduce((t, x) => t + x.area, 0), 64, 0.3, 'the rooms cover the home');
  ok(lr.checks.some((x) => x.rule === 'Bedrooms that fit'), 'bedroom count is still checked');
  // a leg too narrow for a bedroom (2 m wide) is used, not written off as a 12 m² store
  const thin = roomsForUnit({ type: 'b2', shape: [{ outer: [[0, 0], [10, 0], [10, 8], [2, 8], [2, 14], [0, 14]], holes: [] }], area: 92 }, corridorBelow);
  sound(thin, 'home with a narrow leg'); eq(thin.bedsFit, 2, 'both its bedrooms stand');
  // a full-size L-shaped corner home, a shallow home, and one with skewed walls hold their bedrooms
  const corner = roomsForUnit({ type: 'b3', shape: [{ outer: [[0, 0], [9, 0], [9, 7], [16, 7], [16, 16], [0, 16]], holes: [] }], area: 207 }, rect(9, 5.2, 40, 7), [...rect(16, 7, 30, 16), ...rect(-20, -9, 9, 0)]);
  sound(corner, 'L-shaped corner home'); eq(corner.bedsFit, 3, 'three bedrooms in it');
  const shallow = roomsForUnit(unit('b2', 0, 0, 13, 6.2), corridorBelow, [...rect(-10, 0, 0, 6.2), ...rect(13, 0, 20, 6.2)]);
  sound(shallow, 'shallow home'); eq(shallow.bedsFit, 2, 'two bedrooms in 6.2 m of depth');
  const skew = roomsForUnit({ type: 'b2', shape: [{ outer: [[0, 0], [11, 0], [11, 8.6], [0, 9.6]], holes: [] }], area: 100.1 }, corridorBelow, [...rect(-10, 0, 0, 12), ...rect(11, 0, 20, 12)]);
  sound(skew, 'skewed home'); eq(skew.bedsFit, 2, 'two bedrooms behind a skewed window wall');
  // a 5.6 m wide 1-bed keeps its bedroom: the living room narrows to a bay beside it; at 5 m it is said not to fit
  const slim = (w) => roomsForUnit(unit('b1', 0, 0, w, 9), corridorBelow, [...rect(-10, 0, 0, 9), ...rect(w, 0, w + 9, 9)]);
  sound(slim(5.6), 'slim 1-bed'); eq([slim(5.6).bedsFit, slim(5).bedsFit, slim(5).bedsWanted], [1, 0, 1], 'slim homes'); ok(/5 m of outside wall/.test(slim(5).reason), 'and the reason is given');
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
    ok(sumArea(u) <= home.area + 0.1 && sumArea(u) + u.unused.reduce((t, x) => t + x.area, 0) >= home.area * 0.97, `home ${u.id}: rooms cover the home (${sumArea(u).toFixed(1)} of ${home.area.toFixed(1)} m²)`);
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
