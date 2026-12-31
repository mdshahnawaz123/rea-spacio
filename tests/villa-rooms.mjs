// Rooms of a house changed by a person: a typed size is met or refused with its reason, the outline, the stair and the total
// stay, neighbours keep their least sizes, moves that no longer fit are left out, and a garage that does not fit takes no bay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js'), V = await import('../web/js/villa-plan.js'), R = await import('../web/js/villa-rooms.js'), T = await import('../web/js/villa-room-tools.js');
const { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js');

const house = (w, d, plan = {}, more = {}) => ({ id: 'v', name: 'Villa', use: 'residential', wholeHome: true, floors: 2, ftf: 3.5, base: 0, plotBays: 3, shapes: [{ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [] }], homePlan: { v: 1, beds: 4, front: 0, maid: true, pool: true, front_m: 6, rear_m: 6, of: 2, ...plan }, ...more });
const boxes = (F) => new Map(F.raw.rooms.map((r) => [r.id, R.roomBox(r).map((v) => v.toFixed(4)).join()]));
let asked = 0, met = 0, refused = 0;
for (const [w, d] of [[7.5, 13], [9.5, 13.5], [12, 14], [15, 14.5], [17, 18]]) for (const mirror of [false, true]) {
  const m = house(w, d, { mirror }), H = V.housePlan(m); assert.ok(H.ok, `${w} x ${d}`); assert.ok(!('lost' in H));
  for (let k = 0; k < 2; k++) {
    const F = V.houseFloor(m, k), total = F.raw.rooms.reduce((t, r) => t + R.roomArea(r), 0);
    const p = [1.3, 2.7], q = F.toPlan(F.toWorld(p)); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9, 'plan axes and back');
    for (const r of F.raw.rooms) {
      const b = R.roomBox(r);
      for (const want of [{ w: b[2] - b[0] + 0.4 }, { d: b[3] - b[1] - 0.3 }, { a: R.roomArea(r) * 1.2 }, { a: 500 }]) {
        const res = R.resize(F.raw, F.auto, F.W, F.D, r.id, want, F.test); asked += 1;
        if (!res.ok) { refused += 1; assert.ok(['outside', 'stair', 'small', 'door'].includes(res.why)); assert.ok(T.stopText(res, F.raw.rooms).length > 20); }
        const m2 = structuredClone(m); if (res.moves.length) { assert.equal(T.putMoves([m2], k, res.moves), 1, `${w} ${k} ${r.id} ${JSON.stringify(want)}`); }
        const H2 = V.housePlan(m2), F2 = V.houseFloor(m2, k), r2 = F2.raw.rooms.find((v) => v.id === r.id), c = R.roomBox(r2), size = 'w' in want ? c[2] - c[0] : 'd' in want ? c[3] - c[1] : R.roomArea(r2);
        assert.ok(H2.ok && !H2.lost); assert.ok(Math.abs(size - (res.ok ? Object.values(want)[0] : res.most)) < 0.02, `${r.id} ${JSON.stringify(want)}: ${size}`); if (res.ok) met += 1;
        assert.ok(Math.abs(F2.raw.rooms.reduce((t, v) => t + R.roomArea(v), 0) - total) < 1e-6, 'the floor stays as large'); assert.equal(boxes(F2).get('stair'), boxes(F).get('stair'), 'the stair stays');
        assert.equal(R.tooSmall(F2.raw.rooms, F.auto), null, 'no room under its least size'); assert.equal(H2.cars, H.cars); assert.equal(H2.beds, H.beds);
        for (let i = 0; i < F2.raw.rooms.length; i++) for (let j = i + 1; j < F2.raw.rooms.length; j++) for (const x of F2.raw.rooms[i].rects) for (const y of F2.raw.rooms[j].rects) assert.ok(Math.min(x[2], y[2]) - Math.max(x[0], y[0]) < 1e-6 || Math.min(x[3], y[3]) - Math.max(x[1], y[1]) < 1e-6, 'rooms do not overlap');
      }
    }
  }
}
assert.ok(met > 200 && refused > 100, `${met} met, ${refused} refused of ${asked}`);

// the figures of the design: the room changes, the house does not
const project = newProject('Villa'); project.site.plot = [[-6, -8], [19, -8], [19, 27], [-6, 27]];
const design = (m) => { const p = structuredClone(project); return computeDesign(p, { id: 'a', name: 'A', masses: [m] }); };
const m0 = house(12, 14), F0 = V.houseFloor(m0, 0), m1 = structuredClone(m0), ask = T.askSize(m0, 0, 'majlis', 'a', 30); assert.equal(ask.note, null, 'a majlis of 30 m² fits a villa of 12 x 14 m'); T.putMoves([m1], 0, ask.moves);
const D0 = design(m0), D1 = design(m1), room = (D) => D.masses[0].floorData[0].layout.planUnits[0].rooms.find((r) => r.id === 'majlis').area;
assert.ok(room(D0) < 22 && Math.abs(room(D1) - 30) < 0.02, `${room(D0)} -> ${room(D1)}`); assert.equal(D1.gfa, D0.gfa); assert.equal(D1.nia, D0.nia); assert.equal(D1.units, D0.units);
assert.deepEqual(D1.masses[0].floorData[1].layout.planUnits[0].rooms.map((r) => r.area), D0.masses[0].floorData[1].layout.planUnits[0].rooms.map((r) => r.area), 'the other floor stays');
// a smaller house: the change is left out and counted, the plan still stands
const shrunk = { ...m1, shapes: house(9.5, 13.5).shapes }, S = V.housePlan(shrunk); assert.ok(S.ok); assert.ok(S.lost.length >= 1);
T.dropMoves([m1], 0); assert.deepEqual(m1.homePlan, m0.homePlan); assert.equal(room(design(m1)), room(D0));
// moves of one wall become one, and there and back is nothing
assert.deepEqual(R.joinEdits([{ f: 0, r: 'a', s: 'x1', v: 0.5 }], 0, [{ r: 'a', s: 'x1', v: 0.25 }]), [{ f: 0, r: 'a', s: 'x1', v: 0.75 }]); assert.deepEqual(R.joinEdits([{ f: 0, r: 'a', s: 'x1', v: 0.5 }], 0, [{ r: 'a', s: 'x1', v: -0.5 }]), []);

// a garage that does not fit takes no shaded bay away (it was 2 of 3)
for (const garage of [0, 1, 2]) { const H = V.housePlan(house(12, 14, { garage })); assert.equal(H.cars, 3, `garage ${garage}`); assert.equal(H.missing.includes('garage'), garage > 0); }
assert.ok(V.housePlan(house(15, 14.5, { garage: 1 })).cars >= 3);
// the stair room of the roof stands over the stair of the plan
const roof = V.houseRoof(m0).stair, st = V.housePlan(m0).plans[1].stair; assert.ok(P.regionArea(P.difference([st.shape], [roof])) < 0.01);
console.log(`villa rooms: ${asked} sizes asked, ${met} met, ${refused} refused with a reason`);
