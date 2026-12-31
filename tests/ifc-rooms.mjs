// IFC: the rooms of every home as parts of its space, partitions with inner doors, the column grid, a house as one zone,
// and only areas that are known. Excel: names, rounded figures, no empty columns, a sheet of rooms that adds up.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
for (const f of ['clipper.js', 'xlsx.full.min.js']) vm.runInThisContext(fs.readFileSync(new URL(`../web/vendor/${f}`, import.meta.url), 'utf8'));
globalThis.window = { XLSX: globalThis.XLSX };
const P = await import('../web/js/poly.js'), { newProject } = await import('../web/js/model.js'), { computeDesign } = await import('../web/js/metrics.js'), { floorLayout } = await import('../web/js/parametric.js');
const { toIFC, toXLSX, toDotBIM } = await import('../web/js/exports.js'), { assertIFC } = await import('../web/js/ifc-validate.js'), { homeRooms } = await import('../web/js/plan-geometry.js'), { buildingGrid } = await import('../web/js/structure.js');
const box = (x, y, w, d) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];
const flats = { id: 'f35v2kxo', name: '', use: 'residential', floors: 4, ftf: 3.2, base: 0, shapes: box(10, 10, 44, 18) };
const villa = { id: 'v1', name: 'Villa 1', use: 'residential', wholeHome: true, floors: 2, ftf: 3.5, base: 0, plotBays: 3, shapes: box(70, 10, 12, 14), homePlan: { v: 1, beds: 4, front: 0, maid: true, front_m: 5, rear_m: 5, of: 2, edits: [{ f: 0, r: 'majlis', s: 'y1', v: 0.25 }] } };
const p = newProject('Rooms'); p.site.plot = [[0, 0], [100, 0], [100, 60], [0, 60]];
const D = computeDesign(p, { id: 'a', name: 'A', masses: [flats, villa] }), text = toIFC(p, D, 'A'), F = assertIFC(text), R = [...F.records.values()], of = (t) => R.filter((r) => r.type === t), refs = (s) => [...String(s).matchAll(/#(\d+)/g)].map((m) => F.records.get(+m[1]));

// rooms: one space for each room the drawings show, under the space of its home
let rooms = 0, area = 0; for (const x of D.masses) for (let k = 0; k < x.m.floors; k++) { const L = floorLayout(x, k); for (const u of L.planUnits || L.units) for (const r of homeRooms(u, L).rooms) { rooms += 1; area += r.area; } }
const homes = of('IFCSPACE').filter((r) => r.args[8] === '.COMPLEX.'), kids = new Map(of('IFCRELAGGREGATES').map((r) => [refs(r.args[4])[0], refs(r.args[5])]));
assert.ok(rooms > 80); assert.equal(homes.length, D.masses[0].units + 2, 'every flat, and each floor of the villa'); assert.equal(homes.reduce((t, h) => t + kids.get(h).length, 0), rooms);
const names = kids.get(homes.at(-2)).map((r) => r.args[7]); assert.ok(names.includes("'Majlis'") && names.includes("'Main kitchen'"), names.join());
assert.match(text, /IFCSPACE\([^;]*'B2-L00-U001 Majlis'/);
// partitions with a hole for every inner door
const walls = of('IFCWALL').filter((r) => /^'Partition/.test(r.args[2])), inner = of('IFCDOOR').filter((r) => /^'Inner door/.test(r.args[2])); let doors = 0;
for (const x of D.masses) for (let k = 0; k < x.m.floors; k++) { const L = floorLayout(x, k); for (const u of L.planUnits || L.units) { const q = homeRooms(u, L); doors += (q.doors || []).filter((d) => q.walls?.[d.wall]?.kind === 'partition' && d.kind !== 'entry').length; } }
assert.ok(walls.length > 60); assert.equal(inner.length, doors, 'one door for each inner door of the plans'); assert.ok(doors > 60);
// the grid of the drawings
const grids = of('IFCGRID'), g = buildingGrid(D.masses[0], p).grid; assert.equal(grids.length, 2); assert.equal(refs(grids[0].args[7]).length, g.xs.length); assert.equal(refs(grids[0].args[8]).length, g.ys.length); assert.equal(refs(grids[0].args[7])[0].args[0], "'A'"); assert.equal(refs(grids[0].args[8])[0].args[0], "'1'");
// the villa is one home on two floors
assert.equal(of('IFCZONE').length, 1); assert.equal(refs(of('IFCRELASSIGNSTOGROUP')[0].args[4]).length, 2);
// no gross or net area where only the outline is known; the name of the product in the header; the names Masterplan Twin reads stay
assert.ok(!/SINGLEVALUE\('(GrossArea|NetArea)'|'GrossFloorArea'/.test(text)); assert.match(text, /'Siteform_Unit'/); assert.match(text.slice(0, 600), /'ArchiTwin Concept','ArchiTwin Concept'/); assert.ok(!/'Siteform'/.test(text));
assert.equal(JSON.parse(toDotBIM(p, D)).info.Generator, 'ArchiTwin Concept');
const lean = toIFC(p, D, 'A', { rooms: false }); assertIFC(lean); assert.ok(!/Inner door/.test(lean) && !/\.COMPLEX\./.test(lean), 'rooms can be left out');

// ---- Excel
const X = globalThis.XLSX, wb = X.read(toXLSX(p, D, 'A', {}), { type: 'array' }), rows = (n) => X.utils.sheet_to_json(wb.Sheets[n], { header: 1 });
const all = wb.SheetNames.filter((n) => !['Feasibility', 'Cash flow'].includes(n)).flatMap((n) => rows(n).flat().map((v) => [n, v]));
assert.ok(!all.some(([, v]) => String(v).includes('f35v2kxo')), 'no internal ids'); assert.deepEqual(all.filter(([, v]) => typeof v === 'number' && Math.abs(v * 1000 - Math.round(v * 1000)) > 1e-6), [], 'rounded');
const list = rows('Rooms'); assert.deepEqual(list[0].slice(0, 5), ['Building', 'Level', 'Home number', 'Home type', 'Room']); assert.equal(list.length - 1, rooms); assert.ok(Math.abs(list.slice(1).reduce((t, r) => t + r[7], 0) - area) < 0.01 * rooms); assert.equal(list[1][0], 'Building 1'); assert.ok(list.some((r) => r[0] === 'Villa 1' && r[4] === 'Majlis'));
const mix = rows('Homes'), at = mix.findIndex((r) => r[0] === 'Building'), head = mix[at], body = mix.slice(at + 1); for (let c = 0; c < head.length; c++) assert.ok(body.some((r) => r[c] !== undefined && r[c] !== ''), `column ${head[c]} holds something`); assert.ok(!head.includes('Walls (m²)'));
console.log(`ifc rooms: ${rooms} rooms, ${walls.length} partitions, ${doors} inner doors, ${grids.length} grids`);
