/**
 * The generator must give the same designs after a change that is only meant to make it faster. The expected designs in
 * tests/fixtures/design-fingerprints.json were made by commit 630c051, before the generator was made faster (Dec 2026).
 * Compared: names, buildings, floors, areas, homes, bays, checks, and the outline of every home, corridor and core, its rooms and doors, to a millimetre.
 *
 * When a change is meant to give OTHER designs, look at them first, then write the file again and say why in the commit:
 *   WRITE_FINGERPRINTS=1 node --no-warnings --experimental-default-type=module --loader ./tests/vendor-loader.mjs tests/design-fingerprints.mjs
 * SPACIO_ROOT makes the designs with another copy of the app.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
const root = process.env.SPACIO_ROOT ? new URL(`file://${process.env.SPACIO_ROOT}/`) : new URL('../', import.meta.url), file = new URL('./fixtures/design-fingerprints.json', import.meta.url);
vm.runInThisContext(fs.readFileSync(new URL('web/vendor/clipper.js', root), 'utf8'));
const load = (name) => import(new URL(`web/js/${name}`, root));
const { roomsForLayout } = await load('apartment-rooms.js'), { newProject } = await load('model.js'), { plotArea } = await load('sitecalc.js'), { makeOptions } = await load('quick-options.js');

const R = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]], L = (w, d, a, b) => [[0, 0], [w, 0], [w, b], [a, b], [a, d], [0, d]];
// name, plot, FAR, floors, brief: a small tower plot, bars, an L, a crooked plot with an inward corner, a slim L, a triangle, shops below
const PLOTS = [
  ['small', R(30, 30), 5, 20, { setback_front: 3, setback_side: 3, setback_rear: 3 }], ['square', R(50, 50), 3, 12], ['tower', R(60, 40), 9, 40, { max_coverage: 70 }],
  ['L', L(45, 45, 20, 20), 3, 7], ['slim L', L(90, 90, 20, 20), 2.5, 8], ['crooked', [[0, 0], [64, 5], [72, 37], [45, 34], [39, 63], [5, 55]], 3, 8], ['triangle', [[0, 0], [60, 0], [30, 50]], 2, 6],
  ['shops', R(50, 50), 3, 12, { res_share: 80, retail_share: 20 }],
];
// every home's rooms: kind, area, box; and its doors by their jambs
const rooms = (L) => (L.units.length ? roomsForLayout(L).units.map((u) => [u.rooms.map((r) => { const p = r.shape.flatMap((s) => s.outer), x = p.map((q) => q[0]), y = p.map((q) => q[1]); return [r.kind, r.area, ...[Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map(mm)]; }), u.doors.map((d) => [...d.a, ...d.b].map(mm))]) : []);
const mm = (v) => Math.round(v * 1000) / 1000, rings = (Rg) => Rg.map((s) => [s.outer, ...(s.holes || [])].map((r) => r.flat().map(mm)));
const design = (o) => {
  const D = o.D, floors = [], seen = new Map();
  const floor = (f) => {
    if (!seen.has(f.layout)) { seen.set(f.layout, floors.length); floors.push({ homes: f.layout.units.map((u) => [u.type, mm(u.area), rings(u.shape)]), cores: rings(f.layout.cores), corridor: rings(f.layout.corridor), rooms: rooms(f.layout) }); }
    return seen.get(f.layout);
  };
  return { name: o.name, reason: o.reason, buildings: D.masses.map((x) => ({ use: x.m.use, floors: x.m.floors, base: mm(x.m.base), outline: rings(x.m.shapes), columns: x.m.columnGrid ? [x.m.columnGrid.xs, x.m.columnGrid.ys] : null, plans: x.floorData.map(floor) })), floors,
    gfa: mm(D.gfa), nia: mm(D.nia), units: D.units, mix: D.mix, bays: [D.parking.required, D.parking.provided, D.parking.basements], bedrooms: D.homeRooms, checks: D.checks.map((c) => [c.rule, c.status, c.value]) };
};
/** The first place where two values differ by more than a millimetre (or anything else than a number differs), or null. */
const differs = (a, b, at = '') => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 0.00101 ? null : `${at}: ${a} is now ${b}`;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? null : `${at}: ${a} is now ${b}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differs(a[k], b[k], `${at}/${k}`); if (d) return d; }
  return null;
};

const made = {}, t0 = process.cpuUsage();
for (const [name, plot, far, floors, brief] of PLOTS) {
  const p = newProject(name); Object.assign(p.parking, { visitor_pct: 10, visitor_asked: true });     // the designs were recorded with 10% visitor bays
  p.site.plot = plot; p.site.frontEdges = [0];
  Object.assign(p.brief, { max_far: far, target_gfa: Math.round(far * plotArea(p.site)), max_floors: floors, max_height: floors * 3.2 + 4, max_coverage: 60, ...brief });
  const told = [], options = await makeOptions(p, 'flats', (i, of, label, done) => { if (done) told.push([label, done.units, done.gfa]); });
  made[name] = JSON.parse(JSON.stringify(options.map(design)));
  // an option named early, with its figures, is one of those offered in the end, with the same figures
  if (!process.env.SPACIO_ROOT) assert.deepEqual(told.map((t) => t.join()).sort(), options.map((o) => [o.name, o.D.units, o.D.gfa].join()).sort(), `${name}: the options named early`);
}
if (process.env.WRITE_FINGERPRINTS) { fs.writeFileSync(file, `{\n${Object.entries(made).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`); console.log('written'); process.exit(0); }
const expected = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const [name] of PLOTS) { const d = differs(expected[name], made[name]); assert.equal(d, null, `${name}: ${d}`); }
const c = process.cpuUsage(t0);
console.log(`design-fingerprints: ${PLOTS.length} plots, ${Object.values(made).flat().length} designs the same to a millimetre (${((c.user + c.system) / 1e6).toFixed(1)} s of processor time)`);
