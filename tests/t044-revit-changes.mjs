// Revit → REA Spacio: changes made in Revit are offered here; accepting changes the design, keeping asks Revit to undo.
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));
const { facadeEdges, moveFacadeEdge, applyLevelMove, applyRevitChange } = await import('../web/js/revit-changes.js');
const { RevitLiveLink } = await import('../web/js/send-to-revit.js');
const { buildRevitHandoff } = await import('../web/js/revit-handoff.js');
const { floorBase, storeyHeight } = await import('../web/js/parametric.js');
const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');

let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } n++; };
const near = (a, b, t = 0.002) => Math.abs(a - b) <= t;

// a 40 × 20 m block, CCW, 4 floors of 3.2 m
const mass = () => ({ id: 'mA', name: 'Block A', use: 'residential', floors: 4, ftf: 3.2, base: 0, shapes: [{ outer: [[0, 0], [40, 0], [40, 20], [0, 20]], holes: [] }] });

// 1. edges are numbered as the Revit handoff numbers its exterior walls
{
  const m = mass();
  const e = facadeEdges(m.shapes);
  ok(e.length === 4 && e[0].id === 'W1' && e[0].a[0] === 0 && e[0].b[0] === 40, 'W1 is the south edge (0,0)-(40,0)');
  const cwShapes = [{ outer: [[0, 0], [0, 20], [40, 20], [40, 0]], holes: [] }];      // stored clockwise
  const e2 = facadeEdges(cwShapes);
  ok(e2[0].reversed && e2[0].a[0] === 40 && e2[0].a[1] === 0 && e2[0].b[1] === 20 && e2[3].a[0] === 0 && e2[3].b[0] === 40, 'clockwise outlines are read counter-clockwise like the handoff (south edge is W4)');
}

// 2. south facade pushed out 0.6 m: neighbours stretch, the outline stays closed and the rest is untouched
{
  const m = mass();
  const c = { kind: 'facade_moved', building_id: 'mA', wall_id: 'W1', old_outer_start: [0, 0], old_outer_end: [40, 0], new_outer_start: [0, -0.6], new_outer_end: [40, -0.6] };
  const s = moveFacadeEdge(m.shapes, c);
  ok(JSON.stringify(s[0].outer) === JSON.stringify([[0, -0.6], [40, -0.6], [40, 20], [0, 20]]), 'south edge moved to y = -0.6, corners follow');
  ok(m.shapes[0].outer[0][1] === 0, 'the input outline is not changed until the user accepts');
  const msg = applyRevitChange([m], { ...c, building_tag: 'B1', all_levels: true });
  ok(m.shapes[0].outer[0][1] === -0.6 && /facade W1 moved/.test(msg), 'accepting writes it into the mass');
}

// 3. the same change on a clockwise-stored outline keeps the stored direction
{
  const shapes = [{ outer: [[0, 0], [0, 20], [40, 20], [40, 0]], holes: [] }];
  const s = moveFacadeEdge(shapes, { wall_id: 'W4', old_outer_start: [0, 0], old_outer_end: [40, 0], new_outer_start: [0, -1], new_outer_end: [40, -1] });
  ok(JSON.stringify(s[0].outer) === JSON.stringify([[0, -1], [0, 20], [40, 20], [40, -1]]), 'clockwise outline updated in place');
}

// 4. a turned wall: corners land where the neighbours meet the new line
{
  const s = moveFacadeEdge(mass().shapes, { wall_id: 'W2', old_outer_start: [40, 0], old_outer_end: [40, 20], new_outer_start: [41, 0], new_outer_end: [42, 20] });
  ok(near(s[0].outer[1][0], 41) && near(s[0].outer[2][0], 42), 'east wall turned: (41,0) and (42,20)');
}

// 5. refusals in plain language
{
  const m = mass();
  let msg = '';
  try { moveFacadeEdge(m.shapes, { wall_id: 'W1', old_outer_start: [5, 0], old_outer_end: [40, 0], new_outer_start: [0, -1], new_outer_end: [40, -1] }); } catch (e) { msg = e.message; }
  ok(/changed in ArchiTwin Concept since/.test(msg), 'refuses when the design moved on since Revit got it');
  msg = '';
  try { moveFacadeEdge(m.shapes, { wall_id: 'W9', old_outer_start: [0, 0], old_outer_end: [1, 0], new_outer_start: [0, 0], new_outer_end: [1, 0] }); } catch (e) { msg = e.message; }
  ok(/no longer in this building/.test(msg), 'refuses an unknown wall');
  msg = '';
  try { moveFacadeEdge(m.shapes, { wall_id: 'W1', old_outer_start: [0, 0], old_outer_end: [40, 0], new_outer_start: [0, 25], new_outer_end: [40, 25] }); } catch (e) { msg = e.message; }
  ok(/fold the building outline/.test(msg), 'refuses a move that folds the outline');
}

// 6. levels: Level 2 moved up 0.3 m → floor 1 grows, floor 2 shrinks, levels above stay
{
  const m = mass();
  applyLevelMove([m], { old_elevation_m: 6.4, new_elevation_m: 6.7 });
  ok(near(storeyHeight(m, 1), 3.5) && near(storeyHeight(m, 2), 2.9) && near(floorBase(m, 3), 9.6), 'storeys below/above adjusted, Level 3 unchanged');
  const g = mass();
  applyLevelMove([g], { old_elevation_m: 0, new_elevation_m: 0.15 });
  ok(near(g.base, 0.15) && near(floorBase(g, 1), 3.2), 'ground level raised: base up, Level 1 stays');
  const r = mass();
  applyLevelMove([r], { old_elevation_m: 12.8, new_elevation_m: 13.4 });
  ok(near(storeyHeight(r, 3), 3.8), 'roof level raised: top floor taller');
  let msg = '';
  try { applyLevelMove([mass()], { old_elevation_m: 6.4, new_elevation_m: 8.0 }); } catch (e) { msg = e.message; }
  ok(/at least 2.4 m/.test(msg), 'refuses a storey lower than 2.4 m');
}

// 7. round trip with the real design engine: Revit's change, accepted, comes back in the next handoff
{
  const project = newProject('T044 Round Trip');
  project.site.plot = [[0, 0], [110, 0], [110, 80], [0, 80]];
  const b = createBuilding([[15, 15], [55, 15], [55, 35], [15, 35]], { name: 'North Block', use: 'residential', floors: 4, ftf: 3.2 });
  let D = computeDesign(project, { id: 'opt1', name: 'A', masses: [b] });
  const h1 = buildRevitHandoff(project, D, { wallThickness: 0.3 });
  const hb = h1.buildings[0];
  const south = hb.levels[0].exterior_walls.find((w) => w.orientation === 'S');
  ok(south && Math.abs(south.outer_start[1] - 15) < 1e-6, 'the handoff has a south facade on y = 15');
  // what REA for Revit reports when the south wall is moved 1.2 m outwards in Revit
  const change = { kind: 'facade_moved', building_id: hb.id, building_tag: hb.tag, wall_id: south.id, all_levels: true,
    old_outer_start: south.outer_start, old_outer_end: south.outer_end,
    new_outer_start: [south.outer_start[0], south.outer_start[1] - 1.2], new_outer_end: [south.outer_end[0], south.outer_end[1] - 1.2] };
  applyRevitChange([b], change);
  D = computeDesign(project, { id: 'opt1', name: 'A', masses: [b] });
  const h2 = buildRevitHandoff(project, D, { wallThickness: 0.3 });
  const s2 = h2.buildings[0].levels[2].exterior_walls.find((w) => w.id === south.id);
  ok(s2 && Math.abs(s2.outer_start[1] - 13.8) < 0.002 && Math.abs(s2.start[1] - 13.95) < 0.002, 'next handoff: south facade at y = 13.8, wall centre at 13.95 on every level');
  ok(h2.buildings[0].levels[0].floor_outlines[0].outer.some((p) => Math.abs(p[1] - 13.8) < 0.002), 'the floor outline grew with it');
  // a level move round trip
  const lvl2 = h2.levels.find((l) => Math.abs(l.elevation_m - 6.4) < 0.002);
  applyRevitChange([b], { kind: 'level_moved', level_id: lvl2.id, level_name: lvl2.name, old_elevation_m: 6.4, new_elevation_m: 6.6 });
  D = computeDesign(project, { id: 'opt1', name: 'A', masses: [b] });
  const h3 = buildRevitHandoff(project, D, { wallThickness: 0.3 });
  ok(h3.levels.some((l) => Math.abs(l.elevation_m - 6.6) < 0.002) && h3.levels.some((l) => Math.abs(l.elevation_m - 9.6) < 0.002), 'next handoff: that level at +6.60 m, the one above still at +9.60 m');
}

// 8. the live link reads and answers Revit's changes with the session key, never without it
{
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.endsWith('/rea/changes')) return { ok: true, status: 200, json: async () => ({ ok: true, changes: [{ id: 'level:LVL-02', kind: 'level_moved' }] }) };
    if (url.endsWith('/rea/changes/restore')) return { ok: true, status: 202, json: async () => ({ ok: true }) };
    if (url.endsWith('/rea/status')) return { ok: true, status: 200, json: async () => ({ ok: true, changes: 2 }) };
    return { ok: true, status: 202, json: async () => ({ ok: true }) };
  };
  let seen = -1;
  const link = new RevitLiveLink({ fetchImpl, pollIntervalMs: 0, debounceMs: 0, getHandoff: () => null, onRevitChanges: (k) => { seen = k; } });
  const off = await link.fetchRevitChanges();
  ok(!off.ok && calls.length === 0, 'not linked: nothing is asked');
  link.startSession({ baseUrl: 'http://127.0.0.1:47110', port: 47110, session: 'k'.repeat(64), initialHandoff: null });
  const r = await link.fetchRevitChanges();
  ok(r.ok && r.changes.length === 1 && calls.at(-1).opts.headers['X-REA-Session'] === 'k'.repeat(64), 'changes read with the session key');
  const k = await link.restoreRevitChanges(['level:LVL-02']);
  ok(k.ok && JSON.parse(calls.at(-1).opts.body).ids[0] === 'level:LVL-02', 'keep REA version sends the ids');
  await link.pollStatus();
  ok(seen === 2 && link.revitChangeCount === 2, 'status poll tells the app how many changes wait');
  link.stop();
}

console.log(`t044-revit-changes: ${n} checks passed`);
