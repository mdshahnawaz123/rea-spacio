// Browser check of the community layout patterns (courtyard commons, paseo spine) and the community figures, with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_landscape_community_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_community_'));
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
    const p = newProject('Community browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[10,20],[35,20],[35,70],[10,70]], { name: 'West block', use: 'residential', floors: 6, ftf: 3.2, details: d });
    a.doorPlan = { source: doorSource(a), facadeCount: 4, doors: [{ id: 'east', floor: 0, facade: 1, distance: 25, width: 1.6, height: 2.4 }] }; a.entryDoorId = 'east';
    const b = createBuilding([[85,20],[110,20],[110,70],[85,70]], { name: 'East block', use: 'residential', floors: 6, ftf: 3.2, details: d });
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
    const com = () => page.evaluate(() => { const L = window.S.D.landscape, C = L.community; return { gsf: C.gsf, missing: C.gsfMissing, shared: C.sharedPct, perHome: C.sharedPerHome, homes: C.homes, play: C.playArea,
      worst: C.worstPlay?.playDistance ?? null, hasPlay: C.hasPlay, concept: L.concept, trees: L.trees, blocked: L.treesBlocked, kinds: [...new Set(L.zones.map((z) => z.kind))] }; });
    check((await page.locator('#ls-pattern option').count()) === 3, 'three layout patterns');
    check((await page.textContent('#ls-pattern-about')).length > 20, 'pattern description shown');

    // 1. Courtyard commons with oasis planting: a shared court with play between the two blocks
    await page.selectOption('#ls-pattern', 'courtyard');
    check((await page.textContent('#ls-pattern-about')).includes('Vauban'), 'the precedent is named');
    await page.selectOption('#ls-theme', 'oasis_court');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.concept?.pattern === 'courtyard');
    const c1 = await com();
    check(c1.hasPlay && c1.play > 20 && c1.worst < 45 && c1.blocked === 0, `court with play: ${Math.round(c1.play)} m2, farthest block ${Math.round(c1.worst)} m`);
    check(c1.gsf > 0.2 && c1.homes > 0 && c1.perHome > 0, `GSF ${c1.gsf.toFixed(2)}, ${c1.perHome.toFixed(0)} m2 open space per home`);
    const txt = await page.textContent('#ls-community');
    check(txt.includes('Green Space Factor') && txt.includes('open space per home') && txt.includes('Malmö'), 'community figures and precedents shown');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'community_courtyard_top.png') });
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, 'community_courtyard_3d.png') });

    // 2. Paseo spine with desert planting: gravel and wadi have no published factor until you enter one
    await page.selectOption('#ls-pattern', 'paseo');
    await page.selectOption('#ls-theme', 'desert_garden');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.concept?.pattern === 'paseo');
    const c2 = await com();
    check(c2.kinds.includes('play') && c2.trees >= 10 && c2.blocked === 0, `paseo: ${c2.trees} trees, play area`);
    check(c2.missing.includes('gravel'), 'gravel has no factor yet');
    check((await page.textContent('#ls-community')).includes('counts gravel'), 'the panel says so');
    await page.click('#ls-gsf summary');
    await page.fill('#ls-gsf-gravel', '0.3');
    await page.dispatchEvent('#ls-gsf-gravel', 'change');
    await page.waitForFunction((g) => window.S.D.landscape.community.gsf > g + 1e-6, c2.gsf);
    check(JSON.stringify(await page.evaluate(() => window.S.project.landscape.gsf)) === JSON.stringify({ gravel: 0.3 }), 'only the entered factor is saved');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'community_paseo_top.png') });

    // 3. Shuffle keeps the pattern; the pavement can be designed on top
    await page.click('#ls-shuffle');
    await page.waitForFunction(() => window.S.D.landscape.concept?.seed === 2);
    check((await com()).concept.pattern === 'paseo', 'shuffle keeps the pattern');
    await page.click('#ls-ped-design');
    await page.waitForFunction(() => !!window.S.D.landscape.pedestrian);
    check((await page.evaluate(() => window.S.D.landscape.pedestrian.connected)) === 2, 'both blocks connected to the street over the paseo layout');

    // 4. saved
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      const l = saved.project.alternatives[0].landscape;
      ok = l?.concept?.pattern === 'paseo' && saved.project.landscape?.gsf?.gravel === 0.3;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'pattern and own factor saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser community patterns: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
