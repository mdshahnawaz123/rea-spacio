// Browser check of the pedestrian pavement designed from the 3D model (doors, routes, shade trees, redesign, saving), with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_landscape_pedestrian_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_pedestrian_'));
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
    const p = newProject('Pedestrian browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[40,15],[70,15],[70,35],[40,35]], { name: 'Block A', use: 'residential', floors: 6, ftf: 3.2, details: d });
    a.doorPlan = { source: doorSource(a), facadeCount: 4, doors: [{ id: 'north', floor: 0, facade: 2, distance: 15, width: 1.6, height: 2.4 }, { id: 'east', floor: 0, facade: 1, distance: 10, width: 1.2, height: 2.2 }] }; a.entryDoorId = 'north';
    const b = createBuilding([[20,55],[50,55],[50,75],[20,75]], { name: 'Block B', use: 'residential', floors: 6, ftf: 3.2, details: d });
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [a, b] }]; p.activeAlt = 'altA';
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
    await page.waitForSelector('#landscape-btn', { state: 'attached', timeout: 60000 });
    await page.click('#btn-all-tools'); await page.click('#landscape-btn');
    await page.waitForSelector('#landscape', { state: 'visible' });
    const und = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await page.waitForTimeout(300); };
    const ped = () => page.evaluate(() => { const L = window.S.D.landscape, P = L.pedestrian; return P && { entrances: P.entrances, connected: P.connected, routes: P.routes.length, length: P.length, shade: P.shadedPct,
      worst: P.worstWalk, stale: P.stale, paving: L.byKind.paving, trees: L.trees, issues: L.issues }; });

    // 1. design the pavement from the model: 3 entrances (2 modelled doors, 1 assumed), all connected
    check((await page.textContent('#ls-ped')).includes('from the 3D model'), 'pedestrian section present');
    await page.click('#ls-ped-design');
    await page.waitForFunction(() => !!window.S.D.landscape.pedestrian);
    const p1 = await ped();
    check(p1.entrances === 3 && p1.connected === 3 && p1.routes >= 3, `3 entrances connected, ${p1.routes} routes`);
    check(p1.paving > 300 && p1.worst > 45 && p1.worst < 80 && !p1.stale, `paving ${Math.round(p1.paving)} m2, longest walk ${Math.round(p1.worst)} m`);
    check(p1.issues.some((i) => i.includes('no ground-floor door')), 'assumed entrance reported');
    const txt = await page.textContent('#ls-ped-result');
    check(txt.includes('3 of 3') && txt.includes('Block A · Door 1') && txt.includes('Block B · Entrance (assumed)') && txt.includes('Sidewalk along the street'), 'result table lists every entrance and the sidewalk');
    check((await page.textContent('#ls-list')).includes('Pedestrian pavement'), 'one summary row in the zone list');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'pedestrian_pavement_top.png') });

    // 2. shade trees beside the routes: shaded share goes up; undo removes them again
    await page.click('#ls-ped-shade');
    await page.waitForFunction(() => window.S.D.landscape.trees > 0);
    const p2 = await ped();
    check(p2.trees >= 8 && p2.shade > 15, `${p2.trees} shade trees, ${p2.shade.toFixed(0)}% shaded`);
    check((await page.evaluate(() => window.alt().landscape.trees.every((t) => t.ped && t.species === 'sidr'))), 'sidr by default, marked as path trees');
    await page.screenshot({ path: path.join(shots, 'pedestrian_pavement_shade_top.png') });
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, 'pedestrian_pavement_3d.png') });
    await und();
    check((await ped()).trees === 0, 'undo removes the shade trees');
    await page.click('#ls-ped-shade');
    await page.waitForFunction(() => window.S.D.landscape.trees > 0);

    // 3. wider paths, straight runs: design again replaces the old pavement (one sidewalk, not two)
    await page.fill('#ls-ped-main', '4');
    await page.selectOption('#ls-ped-style', 'direct');
    await page.click('#ls-ped-design');
    await page.waitForFunction(() => window.S.D.landscape.pedestrian?.settings.main === 4);
    check((await page.evaluate(() => window.alt().landscape.zones.filter((z) => z.role === 'sidewalk').length)) === 1, 'one sidewalk after designing again');
    check((await ped()).paving > p1.paving, 'wider paths, more paving');

    // 4. it works together with an organic concept: the concept replaces ground landscape, then pavement is designed on top
    await page.selectOption('#ls-theme', 'desert_garden');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.concept?.theme === 'desert_garden');
    await page.click('#ls-ped-design');
    await page.waitForFunction(() => !!window.S.D.landscape.pedestrian && window.S.D.landscape.concept);
    const p4 = await ped();
    check(p4.connected === 3 && p4.shade > 0, `over the desert garden: connected, ${p4.shade.toFixed(0)}% of the routes under the concept's trees`);
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'pedestrian_over_desert_garden_top.png') });

    // 5. saved with the design option
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      const l = saved.project.alternatives[0].landscape;
      ok = !!l?.pedestrian && l.pedestrian.connected === 3 && l.zones.some((z) => z.role === 'sidewalk');
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'pedestrian pavement saved with the design option');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser pedestrian pavement: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
