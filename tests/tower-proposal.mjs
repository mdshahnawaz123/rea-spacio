// Multi-tower proposals (web/js/tower-proposal.js): fit, separation, floors, podium, coverage, rotation, L-shape.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const { newProject } = await import('../web/js/model.js');
const { proposeTowers, towerCapacity } = await import('../web/js/tower-proposal.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`); checks++; };
const base = newProject('T').brief;
const mk = (o = {}) => ({ ...JSON.parse(JSON.stringify(base)), podium_floors: 0, retail_share: 0, res_share: 100, office_share: 0, max_coverage: 100, max_far: 50, max_floors: 60, max_height: 400, typical_ftf: 3.5, podium_ftf: 5, tower_floorplate: 900, ...o });
const rectB = (w, h) => [{ outer: [[0, 0], [w, 0], [w, h], [0, h]], holes: [] }];
const inside = (R, t) => P.regionArea(P.difference(t, R)) < 0.05;
// independent distance between two (possibly rotated) rectangles: min over vertex-to-edge distances, 0 if they overlap
const dist = (A, B) => {
  let d = Infinity;
  const ra = A[0].outer, rb = B[0].outer;
  for (const p of ra) for (let i = 0; i < 4; i++) d = Math.min(d, P.segDist(p, rb[i], rb[(i + 1) % 4]));
  for (const p of rb) for (let i = 0; i < 4; i++) d = Math.min(d, P.segDist(p, ra[i], ra[(i + 1) % 4]));
  return d;
};
const minGapOf = (ts) => { let g = Infinity; for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) g = Math.min(g, dist(ts[i], ts[j])); return g; };
const geom = (r) => JSON.stringify(r, (k, v) => (k === 'id' ? undefined : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));

// 1. small buildable: only one tower
{
  const brief = mk(), B = rectB(40, 40);
  const r = proposeTowers({ B, plotArea: 2500, brief }, { separation: 12 });
  eq(r.maxCount, 1, 'one tower fits'); eq(r.options.length, 1, 'one option');
  eq(r.options[0].name, '1 tower', 'name'); eq(r.options[0].minGap, null, 'no gap for one tower');
  ok(inside(B, r.options[0].towers[0]), 'inside');
  eq(towerCapacity({ B, plotArea: 2500, brief }, { separation: 12 }), 1, 'capacity 1');
  const none = proposeTowers({ B: rectB(20, 20), plotArea: 900, brief }, { separation: 12 });
  eq([none.maxCount, none.recommended, none.options.length], [0, -1, 0], 'nothing fits');
  ok(none.notes.includes('No tower of this floor plate fits inside the setbacks.'), 'note when nothing fits');
}

// 2. large buildable, several options
{
  const brief = mk({ target_gfa: 100000 }), B = rectB(200, 120), plotArea = 30000;
  const r = proposeTowers({ B, plotArea, brief }, { separation: 24 });
  ok(r.maxCount >= 4, 'several towers fit: ' + r.maxCount);
  eq(r.options.map((o) => o.count), Array.from({ length: r.maxCount }, (_, i) => i + 1), 'options in increasing count');
  const o1 = r.options[0];
  ok(!o1.meetsTarget, 'one tower under the cap cannot meet the target');
  const first = r.options.findIndex((o) => o.meetsTarget);
  ok(first > 0, 'some option meets the target'); eq(r.recommended, first, 'recommended is the fewest towers meeting the target');
  for (const o of r.options) {
    const fl = o.masses[0].floors;
    ok(o.masses.every((m) => m.floors === fl && m.base === 0 && m.autoBase === false), 'equal floors, no podium base');
    ok(o.towers.every((t) => inside(B, t)), 'every tower inside the buildable region');
    near(o.gfa, o.towers.reduce((t, x) => t + P.regionArea(x), 0) * fl, o.gfa * 1e-3, 'gfa = footprint x floors');
    near(o.far, o.gfa / plotArea, 1e-9, 'far'); near(o.coverage, o.towers.length * 900 / plotArea * 100, 1e-3, 'coverage');
    eq(o.storeys, fl, 'storeys without podium');
    if (o.count > 1) { const g = minGapOf(o.towers); ok(g >= 24 - 1e-3, `gap ${g} >= 24 for ${o.name}`); near(g, o.minGap, 0.01, 'reported gap matches measured'); }
  }
  ok(r.options[first].gfa >= 0.97 * 100000, 'recommended gfa meets the target');
  ok(first === 0 || !r.options[first - 1].meetsTarget, 'the one before does not');
}

// 3. separation changes capacity
{
  const brief = mk(), B = rectB(200, 120), ctx = { B, plotArea: 30000, brief };
  const a = proposeTowers(ctx, { separation: 12 }), b = proposeTowers(ctx, { separation: 60 });
  ok(b.maxCount < a.maxCount, `${b.maxCount} < ${a.maxCount}`);
  eq(towerCapacity(ctx, { separation: 12 }), a.maxCount, 'capacity agrees (12)'); eq(towerCapacity(ctx, { separation: 60 }), b.maxCount, 'capacity agrees (60)');
  ok(b.notes.some((n) => n.includes('separation')), 'note about separation limit');
  eq(towerCapacity(ctx, { separation: 12, maxTowers: 3 }), 3, 'maxTowers respected');
  const t = proposeTowers(ctx, { separation: 12, plate: 1600, aspect: 1 });
  ok(t.options.length > 0, 'plate option gives options');
  for (const o of t.options) for (const x of o.towers) near(P.regionArea(x), 1600, 1, 'plate option area');
}

// 4. height cap
{
  const brief = mk({ target_gfa: 900000, max_floors: 10 }), B = rectB(200, 120);
  const r = proposeTowers({ B, plotArea: 30000, brief }, { separation: 24 });
  ok(r.options.every((o) => !o.meetsTarget), 'nothing meets the huge target');
  ok(r.options.every((o) => o.notes.includes('Height limit reached: the target GFA cannot be fully met.')), 'height note');
  ok(r.options.every((o) => o.storeys === 10), 'capped at 10 storeys');
  eq(r.recommended, r.options.length - 1, 'recommended = largest gfa');
  ok(r.options.every((o, i) => i === 0 || o.gfa > r.options[i - 1].gfa), 'gfa grows with count');
  const h = proposeTowers({ B, plotArea: 30000, brief: mk({ target_gfa: 900000, max_height: 70 }) }, { separation: 24 });
  ok(h.options.every((o) => o.storeys === 20), 'height cap: 70 / 3.5 = 20');
}

// 5. podium
{
  const brief = mk({ podium_floors: 2, retail_share: 15, res_share: 85, target_gfa: 60000 }), B = rectB(200, 120), plotArea = 30000;
  const r = proposeTowers({ B, plotArea, brief }, { separation: 24 });
  ok(r.options.length >= 2, 'options with podium');
  for (const o of r.options) {
    const pods = o.masses.filter((m) => m.use === 'retail');
    eq(pods.length, 1, 'one retail podium'); eq([pods[0].floors, pods[0].base, pods[0].ftf], [2, 0, brief.podium_ftf], 'podium mass');
    const tw = o.masses.filter((m) => m !== pods[0]);
    eq(tw.length, o.count, 'tower masses');
    ok(tw.every((m) => m.base === 2 * brief.podium_ftf && m.autoBase === true), 'towers on the podium');
    ok(o.towers.every((t) => inside(pods[0].shapes, t)), 'towers inside the podium');
    eq(o.storeys, tw[0].floors + 2, 'storeys = tower floors + 2');
    near(o.coverage, P.regionArea(pods[0].shapes) / plotArea * 100, 1e-6, 'coverage = podium footprint');
  }
  // podium scaled down by the coverage cap: towers still inside it
  const cb = mk({ podium_floors: 2, retail_share: 15, res_share: 85, max_coverage: 40, target_gfa: 60000 });
  const c = proposeTowers({ B, plotArea, brief: cb }, { separation: 24 });
  ok(c.options.length > 0, 'podium case with coverage cap has options');
  for (const o of c.options) {
    const pod = o.masses.find((m) => m.use === 'retail');
    ok(P.regionArea(pod.shapes) <= 0.4 * plotArea + 1, 'podium within coverage cap');
    ok(o.towers.every((t) => inside(pod.shapes, t)), 'towers inside the reduced podium');
  }
  const np = proposeTowers({ B, plotArea, brief }, { separation: 24, podium: false });
  ok(np.options.every((o) => o.masses.every((m) => m.base === 0)), 'podium can be switched off');
}

// 6. coverage cap without podium
{
  const B = rectB(200, 120), plotArea = 30000;
  const open = proposeTowers({ B, plotArea, brief: mk() }, { separation: 24 });
  const low = proposeTowers({ B, plotArea, brief: mk({ max_coverage: 10 }) }, { separation: 24 });   // 3000 m2 -> 3 towers
  ok(low.maxCount < open.maxCount, 'coverage cap lowers the count'); eq(low.maxCount, 3, 'cap allows 3 towers');
  ok(low.options.every((o) => o.coverage <= 10 + 1e-9), 'coverage within cap');
  ok(low.notes.some((n) => n.includes('coverage')), 'coverage note');
}

// 7. rotated plot gives the same capacity and towers inside
{
  const a = 30 * Math.PI / 180, c = [100, 60];
  const R = P.mapRegion(rectB(200, 120), (p) => P.rot(p, c, a));
  const brief = mk({ target_gfa: 100000 });
  for (const sep of [12, 24, 60]) {
    const u = proposeTowers({ B: rectB(200, 120), plotArea: 30000, brief }, { separation: sep });
    const r = proposeTowers({ B: R, plotArea: 30000, brief }, { separation: sep });
    eq(r.maxCount, u.maxCount, 'same maxCount rotated, sep ' + sep);
    ok(r.options.every((o) => o.towers.every((t) => inside(R, t))), 'rotated towers inside');
    ok(r.options.every((o) => o.count < 2 || minGapOf(o.towers) >= sep - 1e-3), 'rotated gaps');
  }
}

// 8. L-shaped region: nothing in the notch
{
  const Lr = [{ outer: [[0, 0], [200, 0], [200, 60], [80, 60], [80, 140], [0, 140]], holes: [] }];
  const notch = P.rect(80, 60, 200, 140);
  const r = proposeTowers({ B: Lr, plotArea: 20000, brief: mk({ target_gfa: 50000 }) }, { separation: 20 });
  ok(r.maxCount >= 2, 'L shape holds several towers: ' + r.maxCount);
  for (const o of r.options) for (const t of o.towers) {
    ok(inside(Lr, t), 'inside the L'); ok(P.regionArea(P.intersect(t, notch)) < 0.05, 'not in the notch');
  }
}

// 9. bad separation
{
  const ctx = { B: rectB(100, 100), plotArea: 10000, brief: mk() };
  for (const s of [0, -5, NaN, Infinity, undefined, '12']) {
    assert.throws(() => proposeTowers(ctx, { separation: s }), /separation/); checks++;
    assert.throws(() => towerCapacity(ctx, { separation: s }), /separation/); checks++;
  }
}

// 10. deterministic and pure
{
  const brief = mk({ podium_floors: 2, retail_share: 10, target_gfa: 80000 }), B = rectB(200, 120);
  const before = JSON.stringify([brief, B]);
  const a = proposeTowers({ B, plotArea: 30000, brief }, { separation: 24 }), b = proposeTowers({ B, plotArea: 30000, brief }, { separation: 24 });
  eq(geom(a), geom(b), 'same input, same geometry');
  eq(JSON.stringify([brief, B]), before, 'inputs unchanged');
}

console.log(`tower-proposal: ${checks} checks passed`);
