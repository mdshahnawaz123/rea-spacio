// Reading a Masterplan Twin model outline into REA Spacio geometry (web/js/mt-bridge.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const P = await import('../web/js/poly.js');
const B = await import('../web/js/mt-bridge.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const near = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`); checks++; };
const box = (w, d, x = 0, y = 0) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];

// a tower: 6 storeys of 30 × 20 m podium-free plate, then 4 storeys set back to 20 × 20 m
function outline(over = {}) {
  const storey = (i, name, region, h = 3.2, spaces = []) => ({
    global_id: `S${i}`, name, elevation: i * 3.2, height: h, outline: region,
    outline_source: region.length ? 'slabs' : 'none', area: P.regionArea(region), spaces,
  });
  const wide = box(30, 20), narrow = box(20, 20, 5, 0);
  return {
    contract: 1, generated_at: '2026-11-16T06:00:00Z',
    model: { id: 7, name: 'Tower AR', sha256: 'abc123', version: 2, is_latest: true, status: 'ready' },
    project: { id: 3, name: 'Expo plot' },
    units_of_length: 'm',
    origin: { model_x: 100, model_y: 200, note: 'centre of the plan extent' },
    georeference: { easting: 300000, northing: 2700000, crs: 'DLTM', rotation_deg: 0, source: 'ifc' },
    site: { outline: [], outline_source: 'none' },
    building: { name: 'Tower AR', outline: wide, area: 600, storeys: 10, base: 0, top: 32, height: 32 },
    storeys: [
      ...[0, 1, 2, 3, 4, 5].map((i) => storey(i, `L${i < 10 ? '0' : ''}${i}`, wide)),
      ...[6, 7, 8, 9].map((i) => storey(i, `L0${i}`, narrow, 3.2,
        i === 6 ? [{ global_id: 'R1', name: 'Living 1', outline: box(6, 5, 5, 0), area: 30, unit_key: 'A-601', unit_type: '1 Bed' },
                   { global_id: 'R2', name: 'Living 2', outline: box(6, 5, 11, 0), area: 30, unit_key: 'A-602', unit_type: '2 Bed' }] : [])),
    ],
    units: [{ unit_key: 'A-601', unit_type: '1 Bed', building: 'T', storey: 'L06', internal_m2: 60, balcony_m2: 5, total_m2: 65 }],
    report: { storeys: 10, storeys_with_outline: 10, spaces: 2, spaces_cut_off: false, units: 1, slabs_read: 10,
              simplify_m: 0.25, skipped: [], skipped_total: 0 },
    ...over,
  };
}

// 1. the contract is checked before anything is read
{
  eq(B.contractProblem(outline()), null, 'a matching contract is accepted');
  ok(B.contractProblem(outline({ contract: 2 })).includes('Update ArchiTwin Concept'), 'a newer Masterplan Twin says update REA Spacio');
  ok(B.contractProblem(outline({ contract: 0 })).includes('Update ArchiTwin Hub'), 'an older one says update Masterplan Twin');
  ok(B.contractProblem({}).includes('does not say'), 'no contract at all');
  ok(B.contractProblem(null).includes('No outline'), 'nothing returned');
  assert.throws(() => B.outlineToMasses(outline({ contract: 9 })), /Update ArchiTwin Concept/); checks++;
  eq(B.outlineSummary(outline({ contract: 9 })).ok, false, 'the summary refuses it too');
}

// 2. storeys with the same plate become one stack; a setback starts a new one
{
  const st = B.stackStoreys(outline());
  eq(st.map((s) => s.floors), [6, 4], 'six identical floors, then four set back');
  eq([st[0].base, st[1].base], [0, 19.2], 'the second stack starts where the first ends');
  eq([st[0].ftf, st[1].ftf], [3.2, 3.2], 'floor-to-floor from the model');
  near(P.regionArea(st[0].region), 600, 0.01, 'the lower plate is 30 × 20 m');
  near(P.regionArea(st[1].region), 400, 0.01, 'the upper plate is 20 × 20 m');
  // a plate that differs only slightly (a balcony notch) is still the same stack
  const o = outline();
  o.storeys[3].outline = [{ outer: [[0, 0], [30, 0], [30, 20], [0.6, 20], [0, 19.4]], holes: [] }];
  eq(B.stackStoreys(o).map((s) => s.floors), [6, 4], 'a small notch does not split the stack');
  ok(B.plateDifference(box(30, 20), box(20, 20, 5, 0)) > B.SAME_PLATE, 'a real setback is above the threshold');
  eq(B.plateDifference(box(30, 20), box(30, 20)), 0, 'the same plate differs by nothing');
}

// 3. buildings that REA Spacio can edit, carrying where they came from
{
  const { masses, notes, skipped } = B.outlineToMasses(outline(), { place: { dx: 10, dy: 5, rot: 0 }, use: 'residential' });
  eq(masses.length, 2, 'two buildings');
  eq(masses.map((m) => m.floors), [6, 4], 'floors');
  eq(masses.map((m) => m.use), ['residential', 'residential'], 'the use asked for');
  near(P.regionArea(masses[0].shapes), 600, 0.01, 'area kept through the move');
  const b = P.bbox(P.regionPts(masses[0].shapes));
  eq([b.x0, b.y0], [10, 5], 'moved by the placement');
  eq(masses[0].fromModel.modelId, 7, 'the building remembers the model');
  eq(masses[0].fromModel.sha256, 'abc123', 'and the exact file it came from');
  eq(masses[0].fromModel.version, 2, 'and its version');
  eq(masses[0].fromModel.storeys.length, 6, 'and which storeys it stands for');
  ok(masses[0].name.includes('L00') && masses[1].name.includes('L06'), 'named by the storeys it covers');
  eq([notes, skipped], [[], []], 'nothing to report on a complete model');
  eq(new Set(masses.map((m) => m.id)).size, 2, 'each building gets its own id');
}

// 4. rotation, and a model with gaps in it
{
  const turned = B.outlineToMasses(outline(), { place: { dx: 0, dy: 0, rot: 90 } }).masses;
  near(P.regionArea(turned[0].shapes), 600, 0.01, 'turning keeps the area');
  const bb = P.bbox(P.regionPts(turned[0].shapes));
  near(bb.w, 20, 0.01, 'a 30 × 20 m plate turned 90° is 20 m wide'); near(bb.h, 30, 0.01, 'and 30 m deep');

  const gappy = outline();
  gappy.storeys[2].outline = []; gappy.storeys[2].outline_source = 'none';
  gappy.storeys[7].height = null;
  const r = B.outlineToMasses(gappy);
  ok(r.skipped.length === 1 && r.skipped[0].includes('no footprint'), 'a storey without a footprint is reported, not invented');
  eq(r.masses.reduce((t, m) => t + m.floors, 0), 9, 'and it is left out of the buildings');
  ok(r.notes.join(' ').includes('assumed') === false || r.notes.join(' ').includes('3.2 m is assumed'), 'a missing storey height is stated when it is assumed');

  const empty = outline({ storeys: [], building: { outline: [], area: 0, storeys: 0 } });
  const er = B.outlineToMasses(empty);
  eq(er.masses, []); ok(er.notes[0].includes('No storey'), 'an empty model says so');
}

// 5. context and rooms
{
  const ctx = B.outlineToContext(outline(), { place: { dx: 4, dy: 0, rot: 0 } });
  eq(ctx.length, 1, 'one context building');
  eq(ctx[0].h, 32, 'with the height from the model');
  eq(ctx[0].outer[0], [4, 0], 'moved by the placement');
  ok('holes' in ctx[0] && ctx[0].name, 'in the shape the site context list uses');
  assert.throws(() => B.outlineToContext(outline({ building: { outline: [] } })), /no building footprint/); checks++;

  const rooms = B.outlineRooms(outline(), { place: { dx: 1, dy: 1, rot: 0 } });
  eq(rooms.length, 1, 'one storey has rooms');
  eq(rooms[0].rooms.map((r) => [r.unitKey, r.unitType]), [['A-601', '1 Bed'], ['A-602', '2 Bed']], 'rooms carry their home');
  near(P.regionArea(rooms[0].rooms[0].shapes), 30, 0.01, 'and their measured shape');
  eq(rooms[0].rooms[0].shapes[0].outer[0], [6, 1], 'moved with the building');
}

// 6. placement onto the plot, and what it says about why
{
  const plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
  const p = B.autoPlace(outline(), plot);
  const placed = B.outlineToMasses(outline(), { place: p }).masses[0];
  const bb = P.bbox(P.regionPts(placed.shapes));
  near((bb.x0 + bb.x1) / 2, 50, 0.01, 'centred on the plot in x'); near((bb.y0 + bb.y1) / 2, 40, 0.01, 'and in y');
  ok(p.basis.includes('georeferenced') && p.basis.includes('not matched by coordinates'), 'it says it did not use the survey position');
  const noGeo = B.autoPlace(outline({ georeference: { easting: null, northing: null, rotation_deg: 0 } }), plot);
  ok(noGeo.basis.includes('carries no georeference'), 'and says when there is none');
  eq(B.autoPlace(outline(), null).dx, 0, 'no plot: left at the origin');
  const turned = B.autoPlace(outline({ georeference: { rotation_deg: 30, easting: 1, northing: 2 } }), plot);
  eq(turned.rot, 30, 'the model keeps its own rotation');
}

// 7. summary
{
  const s = B.outlineSummary(outline());
  eq([s.storeys, s.withFootprint, s.stacks, s.rooms, s.units], [10, 10, 2, 2, 1], 'what arrived');
  eq([s.model, s.version, s.project], ['Tower AR', 2, 'Expo plot'], 'where it came from');
  eq(s.footprint, 600, 'footprint area');
  eq(s.roomsCut, false, 'the room list was complete');
  const cut = B.outlineSummary(outline({ report: { spaces_cut_off: true, skipped: ['a'], skipped_total: 9 } }));
  eq([cut.roomsCut, cut.skippedTotal], [true, 9], 'and says when it was cut or something was skipped');
}
console.log(`mt-bridge: ${checks} checks passed`);
