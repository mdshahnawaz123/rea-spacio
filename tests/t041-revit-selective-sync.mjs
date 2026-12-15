// Feature 2: Selective sync categories & Pause/Resume auto-sync for RevitLiveLink.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildRevitHandoff, REVIT_HANDOFF_SCHEMA } = await import('../web/js/revit-handoff.js');
const { DEFAULT_SYNC_CATEGORIES, filterHandoffForSync, RevitLiveLink } = await import('../web/js/send-to-revit.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

const project = newProject('Selective Sync Test');
project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
const b = createBuilding([[15, 15], [50, 15], [50, 35], [15, 35]], { name: 'Tower S', use: 'residential', floors: 3, ftf: 3.2 });
const makeHandoff = () => buildRevitHandoff(project, computeDesign(project, { id: 'o1', name: 'Opt S', masses: [b] }), { altName: 'Opt S' });

// 1. filterHandoffForSync strips only unchecked categories and preserves levels/grids without mutating source
const full = makeHandoff();
const origUnits = full.buildings[0].levels[0].units.length;
const origWalls = full.buildings[0].levels[0].exterior_walls.length;
ok(origUnits > 0 && origWalls > 0, 'full handoff contains units and walls');

const shellOnly = filterHandoffForSync(full, { ...DEFAULT_SYNC_CATEGORIES, rooms: false, facade: false });
ok(shellOnly.schema === REVIT_HANDOFF_SCHEMA, 'filtered handoff keeps schema');
ok(shellOnly.levels.length === full.levels.length && JSON.stringify(shellOnly.buildings[0].grids) === JSON.stringify(full.buildings[0].grids), 'levels & grids preserved');
ok(shellOnly.buildings[0].levels[0].units.length === 0, 'rooms=false strips units');
ok(shellOnly.buildings[0].levels[0].openings.length === 0, 'facade=false strips openings');
ok(shellOnly.buildings[0].levels[0].exterior_walls.length === origWalls, 'walls=true keeps exterior walls');
ok(full.buildings[0].levels[0].units.length === origUnits, 'source handoff was not mutated');

// 2. Pause suppresses debounced sends; Resume flushes newest filtered handoff once
const posted = [];
const link = new RevitLiveLink({
  getHandoff: makeHandoff,
  debounceMs: 50,
  pollIntervalMs: 0,
  isDocumentHidden: () => true,
  fetchImpl: async (_url, init) => {
    posted.push(JSON.parse(init.body));
    return { ok: true, status: 202, text: async () => JSON.stringify({ ok: true, received: posted.length + 1 }) };
  },
});

link.startSession({ baseUrl: 'http://127.0.0.1:47110', port: 47110, session: 'f'.repeat(64), initialHandoff: full, received: 1 });
link.setPaused(true);
ok(link.getChipState().text === 'Live · paused' && link.getChipState().tone === 'warn', 'paused chip shows Live · paused');

// Make edits + disable rooms while paused -> 0 sends
b.ftf = 3.9;
link.notifyDesignChanged();
link.setSyncOptions({ rooms: false });
await sleep(120);
ok(posted.length === 0, 'no updates posted while paused');
ok(link.getChipState().text === 'Live · paused (unsent changes)', 'chip indicates unsent changes while paused');

// Resume -> immediately posts 1 filtered handoff with updated height and 0 units
link.setPaused(false);
await sleep(80);
ok(posted.length === 1, `resuming flushed 1 update (got ${posted.length})`);
ok(posted[0].buildings[0].levels[0].units.length === 0, 'flushed payload respects rooms=false');
ok(posted[0].buildings[0].top_m > full.buildings[0].top_m, 'flushed payload carries newest storey height');
ok(posted[0].sync_categories?.rooms === false && posted[0].sync_categories?.walls === true, 'sync_categories recorded on payload');

// Re-enabling rooms while unpaused triggers an automatic debounced update with units restored
link.setSyncOptions({ rooms: true });
await sleep(120);
ok(posted.length === 2 && posted[1].buildings[0].levels[0].units.length > 0, 're-enabling rooms triggers debounced sync with units restored');
link.stop();

console.log(`t041-revit-selective-sync: ${checks} checks passed`);
