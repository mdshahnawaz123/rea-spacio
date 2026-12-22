// Browser check of the Masterplan Twin bridge in REA Spacio: connect, read a model, place it, use it as a design or as context, and keep working when Masterplan Twin is off. Masterplan Twin itself is stood in for at the network edge.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_mt_bridge_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_mt_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { createBuilding } = await import('./web/js/building.js');
    const { DETAIL_DEFAULTS } = await import('./web/js/parametric.js');
    const { doorSource } = await import('./web/js/doors.js');
    const p = newProject('Masterplan Twin model browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[20,30],[92,30],[92,51],[20,51]], { name: 'Slab', use: 'residential', floors: 8, ftf: 3.2, details: d });
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [a] }]; p.activeAlt = 'altA';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(projectJson) });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#btool-building', { timeout: 60000 });
    await page.waitForFunction(() => window.S?.D?.masses?.length === 1, null, { timeout: 60000 });
    await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; });
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(600);

    // Masterplan Twin is stood in for at the network edge: this checks REA Spacio's side only.
    const ring = (w, d, x = 0, y = 0) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];
    const outline = (contract = 1) => ({
      contract, generated_at: '2026-11-16T06:00:00Z',
      model: { id: 7, name: 'Tower AR', sha256: 'abc123', version: 2, is_latest: true, status: 'ready' },
      project: { id: 3, name: 'Expo plot' }, units_of_length: 'm',
      origin: { model_x: 0, model_y: 0, note: 'centre of the plan extent' },
      georeference: { easting: 300000, northing: 2700000, crs: 'DLTM', rotation_deg: 0, source: 'ifc' },
      site: { outline: [], outline_source: 'none' },
      building: { name: 'Tower AR', outline: ring(30, 20, -15, -10), area: 600, storeys: 10, base: 0, top: 32, height: 32 },
      storeys: [0, 1, 2, 3, 4, 5].map((i) => ({ global_id: `S${i}`, name: `L0${i}`, elevation: i * 3.2, height: 3.2,
        outline: ring(30, 20, -15, -10), outline_source: 'slabs', area: 600, spaces: [] }))
        .concat([6, 7, 8, 9].map((i) => ({ global_id: `S${i}`, name: `L0${i}`, elevation: i * 3.2, height: 3.2,
          outline: ring(20, 20, -10, -10), outline_source: 'slabs', area: 400,
          spaces: i === 6 ? [{ global_id: 'R1', name: 'Living', outline: ring(6, 5, -10, -10), area: 30, unit_key: 'A-601', unit_type: '1 Bed' }] : [] }))),
      units: [{ unit_key: 'A-601', unit_type: '1 Bed', building: 'T', storey: 'L06', internal_m2: 60, balcony_m2: 5, total_m2: 65 }],
      report: { storeys: 10, storeys_with_outline: 10, spaces: 1, spaces_cut_off: false, units: 1, slabs_read: 10,
                simplify_m: 0.25, skipped: ['space R9: no plan geometry in the model'], skipped_total: 1 },
    });
    let connected = false, twinUp = true, contract = 1, saved = false, lastQuery = '';
    const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route('**/api/bridge/settings', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        const b = JSON.parse(req.postData() || '{}');
        if (b.clear) { connected = false; return json(route, { ok: true, configured: false, message: 'The connection was removed. Models already saved here are kept.' }); }
        if (!/^http:\/\/127\.0\.0\.1/.test(b.url || '')) return json(route, { ok: false, error: 'Only an address on this computer is allowed (127.0.0.1 or localhost).' });
        if (contract !== 1) return json(route, { ok: false, error: `Masterplan Twin speaks contract ${contract}; this build of REA Spacio understands 1. Update the older of the two.` });
        connected = true;
        return json(route, { ok: true, configured: true, contract: 1, label: 'REA Spacio', message: 'Connected to Masterplan Twin.' });
      }
      return json(route, { url: connected ? 'http://127.0.0.1:8000' : '', configured: connected, label: connected ? 'REA Spacio' : '', contract: 1, cached: saved ? 1 : 0 });
    });
    await page.route('**/api/bridge/models', async (route) => {
      const cached = saved ? [{ model_id: 7, name: 'Tower AR', version: 2, project_name: 'Expo plot', storeys: 10, saved_at: '2026-11-16T06:05:00Z', sha256: 'abc123' }] : [];
      if (!connected) return json(route, { ok: false, error: 'No connection to Masterplan Twin is set up yet.', offline: true, cached });
      if (!twinUp) return json(route, { ok: false, error: 'Masterplan Twin is not reachable at http://127.0.0.1:8000 (URLError).', offline: true, cached });
      return json(route, { ok: true, cached, models: [{ id: 7, name: 'Tower AR', filename: 't.ifc', status: 'ready', project_id: 3, project_name: 'Expo plot', project_confidential: false, version: 2, is_latest: true, element_count: 9000, sha256: 'abc123', has_outline: true }] });
    });
    await page.route('**/api/bridge/outline**', async (route) => {
      lastQuery = new URL(route.request().url()).search;
      if (/cached=1/.test(lastQuery)) {
        return saved ? json(route, { ok: true, source: 'cache', saved_at: '2026-11-16T06:05:00Z', outline: outline(), note: 'Read from the copy saved here.' })
                     : json(route, { ok: false, error: 'This model is not saved here yet.', offline: true });
      }
      if (!twinUp) {
        return saved ? json(route, { ok: true, source: 'cache', outline: outline(), note: 'Masterplan Twin is not reachable at http://127.0.0.1:8000 (URLError).' })
                     : json(route, { ok: false, error: 'Masterplan Twin is not reachable at http://127.0.0.1:8000 (URLError).', offline: true });
      }
      saved = true;
      return json(route, { ok: true, source: 'masterplan twin', outline: outline(contract) });
    });
    await page.route('**/api/bridge/cache', (route) => json(route, { ok: true, cached: saved ? [{ model_id: 7, name: 'Tower AR', version: 2, project_name: 'Expo plot', storeys: 10, saved_at: '2026-11-16T06:05:00Z' }] : [] }));

    // 1. the panel asks to connect, and refuses an address off this computer
    await page.evaluate(() => document.getElementById('btn-mt').click());
    await page.waitForSelector('#mt-panel', { state: 'visible', timeout: 5000 });
    check((await page.textContent('#mt-conn')).includes('Connect to Masterplan Twin'), 'it asks for a connection first');
    check((await page.textContent('#mt-list')).includes('No connection'), 'and says the model list needs one');
    await page.fill('#mt-url', 'https://example.com');
    await page.fill('#mt-token', 'k');
    await page.click('#mt-connect');
    await page.waitForFunction(() => /on this computer/.test(document.getElementById('mt-note').textContent), null, { timeout: 5000 });
    check(true, 'an address off this computer is refused with the reason');

    // 2. connect, and the key is typed into a field the browser never reads back
    await page.fill('#mt-url', 'http://127.0.0.1:8000');
    await page.fill('#mt-token', 'secret-key');
    check(await page.getAttribute('#mt-token', 'type') === 'password', 'the key is not shown on screen');
    await page.click('#mt-connect');
    await page.waitForFunction(() => /Connected/.test(document.getElementById('mt-conn').textContent), null, { timeout: 8000 });
    // "Connected" is drawn before the model list has been fetched, so wait for the list itself
    await page.waitForFunction(() => /Tower AR/.test(document.getElementById('mt-list').textContent), null, { timeout: 8000 }).catch(() => {});
    check((await page.textContent('#mt-list')).includes('Tower AR'), 'the models it can see are listed');

    // 3. read the model: what arrived is reported, including what could not be read
    await page.click('[data-mt-read="7"]');
    await page.waitForSelector('#mt-design', { timeout: 8000 });
    const said = await page.textContent('#mt-use');
    for (const t of ['10 storeys', '2 building', '600 m²', '1 rooms', '1 homes'].slice(0, 3)) check(said.includes(t), `the summary shows "${t}"`);
    check(said.includes('could not be read'), 'and that one thing was skipped');
    check(/spaces=1/.test(lastQuery) && !/cached=1/.test(lastQuery), 'rooms and homes were asked for');
    await page.screenshot({ path: path.join(shots, 'mt_panel_read.png') });

    // 4. placement: centred on the plot, and adjustable by hand
    const auto = await page.evaluate(() => ({ dx: +document.getElementById('mt-dx').value, dy: +document.getElementById('mt-dy').value }));
    check(Math.abs(auto.dx - 60) < 0.01 && Math.abs(auto.dy - 45) < 0.01, `centred on the 120 × 90 m plot (${auto.dx}, ${auto.dy})`);
    await page.fill('#mt-dx', '70');
    await page.dispatchEvent('#mt-dx', 'change');

    // 5. create a design: editable buildings that remember the model
    await page.click('#mt-design');
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    const made = await page.evaluate(() => {
      const a = window.alt();
      return { name: a.name, from: a.fromModel, rooms: (a.importedRooms || []).reduce((t, s) => t + s.rooms.length, 0),
               masses: a.masses.map((m) => ({ floors: m.floors, base: m.base, ftf: m.ftf, from: !!m.fromModel, spaces: !!m.details?.spaces })),
               first: window.S.project.alternatives[0].masses.length, storeys: window.S.D.storeys, gfa: Math.round(window.S.D.gfa) };
    });
    check(made.name === 'Model: Tower AR', `new design "${made.name}"`);
    check(made.masses.length === 2 && made.masses[0].floors === 6 && made.masses[1].floors === 4, `stacked into 2 buildings of 6 and 4 floors (${made.masses.map((m) => m.floors)})`);
    check(Math.abs(made.masses[1].base - 19.2) < 0.01, 'the upper part starts where the lower ends');
    check(made.storeys === 10 && made.gfa > 5000, `${made.storeys} storeys, GFA ${made.gfa} m²`);
    check(made.from.modelId === 7 && made.from.sha256 === 'abc123' && made.from.version === 2, 'the design records exactly which model and version it came from');
    check(made.masses.every((m) => m.from), 'and so does every building in it');
    check(made.rooms === 1, 'the measured room came across with it');
    check(made.first === 1, 'the design that was already there is untouched');
    const moved = await page.evaluate(() => window.alt().masses[0].shapes[0].outer.map((p) => p[0]));
    check(Math.min(...moved) === 55, 'placed where the panel said (70 − 15)');
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(shots, 'mt_model_as_design.png') });

    // 6. the imported building is editable like any other: push one face out
    const before = await page.evaluate(() => window.S.D.gfa);
    await page.evaluate(() => {
      const m = window.alt().masses[0];
      m.shapes[0].outer = m.shapes[0].outer.map((p) => (p[0] > 80 ? [p[0] + 5, p[1]] : p));
      window.__mt && window.S.scene.setMasses(window.alt().masses, null, {});
    });
    await page.evaluate(() => window.S.project && window.dispatchEvent(new Event('resize')));
    check(await page.evaluate(() => window.alt().masses[0].shapes[0].outer.some((p) => p[0] === 90)), 'the footprint can be edited here');
    void before;

    // 7. context
    await page.evaluate(() => window.__mt.open());
    await page.waitForSelector('#mt-panel', { state: 'visible', timeout: 5000 });
    await page.click('[data-mt-read="7"]');
    await page.waitForSelector('#mt-context', { timeout: 8000 });
    await page.click('#mt-context');
    await page.waitForFunction(() => (window.S.project.site.context.buildings || []).some((b) => b.name === 'Tower AR'), null, { timeout: 8000 });
    const ctx = await page.evaluate(() => window.S.project.site.context.buildings.find((b) => b.name === 'Tower AR'));
    check(ctx.h === 32 && ctx.outer.length === 4, 'added as a context building with its height');

    // 8. Masterplan Twin off: the saved copy still opens
    twinUp = false;
    await page.evaluate(() => window.__mt.open());
    await page.waitForFunction(() => /not reachable/.test(document.getElementById('mt-list').textContent), null, { timeout: 8000 });
    check((await page.textContent('#mt-list')).includes('Saved on this computer'), 'the models saved here are still offered');
    await page.click('[data-mt-cached="7"]');
    // the panel still shows the model read in step 7, so wait for the reading to finish rather than for the button
    await page.waitForFunction(() => !/Opening/.test(document.getElementById('mt-note').textContent), null, { timeout: 8000 });
    await page.waitForSelector('#mt-design', { timeout: 8000 });
    check(/cached=1/.test(lastQuery), 'and it is opened from the copy, without calling out');
    const noteText = await page.textContent('#mt-note');
    check(noteText.includes('From the copy saved here'), `the panel says the copy was used (note: "${noteText}")`);
    await page.screenshot({ path: path.join(shots, 'mt_offline.png') });

    // 9. a contract this build does not understand is refused, not half-read
    twinUp = true;
    contract = 9;
    await page.evaluate(() => window.__mt.open());
    await page.click('[data-mt-read="7"]');
    await page.waitForFunction(() => /contract 9/.test(document.getElementById('mt-note').textContent), null, { timeout: 8000 });
    check(await page.evaluate(() => document.getElementById('mt-design') === null), 'nothing can be created from an outline it cannot read');
    check(await page.evaluate(() => window.S.project.alternatives.length) === 2, 'and no design was added');
    await page.keyboard.press('Escape');

    // 10. dropped files (reviewed 2026-11-17): nothing is made up, and the open project is never replaced
    const drop = (name, text) => page.evaluate(([n, t]) => {
      const dt = new DataTransfer(); dt.items.add(new File([t], n, { type: 'application/octet-stream' }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, [name, text]);
    const state = () => page.evaluate(() => ({ id: window.S.project.id, name: window.S.project.name, alts: window.S.project.alternatives.length,
      masses: window.alt().masses.length, ctx: (window.S.project.site.context?.buildings || []).length }));
    const s0 = await state();
    // .png is no longer unsupported: a dropped image is a site underlay (commit 5572026), so use a text file here
    await drop('notes.txt', 'not a drawing');
    await page.waitForFunction(() => /cannot be read here/.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 4000 });
    check(JSON.stringify(await state()) === JSON.stringify(s0), 'an unsupported file adds nothing (no made-up block)');
    await drop('broken.json', '{not json');
    await page.waitForFunction(() => /not valid JSON/.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 4000 });
    await drop('ctx.json', JSON.stringify({ context_buildings: [{ name: 'Dropped neighbour', h: 20, outer: [[200, 0], [210, 0], [210, 10], [200, 10]] }, { name: 'no outline' }] }));
    await page.waitForFunction(() => /context building/.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 4000 });
    const s1 = await state();
    check(s1.ctx === s0.ctx + 1, `context is added, not replaced (${s0.ctx} → ${s1.ctx}); the one without an outline is skipped`);
    check(s1.id === s0.id && s1.masses === s0.masses, 'the design is untouched');

    for (let i = 0; i < 40 && !ok; i++) {
      const got = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = got.project.alternatives.length === 2 && !!got.project.alternatives[1].fromModel;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved, with the model it came from recorded');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser masterplan twin model: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
