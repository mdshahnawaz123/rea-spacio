// Browser check of the organic landscape concept (themes, shuffle, undo, species, irrigation figures), with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_landscape_organic_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_organic_'));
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
    const p = newProject('Landscape browser check'); p.site.plot = [[0,0],[100,0],[100,80],[0,80]];
    const t = createBuilding([[40,30],[60,30],[60,50],[40,50]], { name: 'Tower', use: 'residential', floors: 10, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4 } });
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [t] }]; p.activeAlt = 'altA';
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
    const land = () => page.evaluate(() => { const L = window.S.D.landscape; return { zones: L.zones.length, trees: L.trees, green: L.greenPct, dry: L.dry, lawn: L.byKind.lawn, water: L.byKind.water,
      native: L.planting.nativePct, m3d: L.planting.irrigation.m3d, complete: L.planting.irrigation.complete, missing: L.planting.irrigation.missing, unspecified: L.planting.unspecified,
      concept: L.concept, blocked: L.treesBlocked, kinds: [...new Set(L.zones.map((z) => z.kind))] }; });
    check((await page.textContent('#ls-list')).includes('No zones yet'), 'empty list');
    check((await page.locator('#ls-theme option').count()) === 3, 'three themes');
    check((await page.locator('#ls-species option').count()) > 5, 'species list filled from the palette');

    // 1. Desert garden: one click gives beds, gravel, a wadi, paths and native trees; no lawn
    await page.selectOption('#ls-theme', 'desert_garden');
    check((await page.textContent('#ls-theme-about')).includes('Ghaf'), 'theme description names its trees');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.trees > 0);
    const d1 = await land();
    check(d1.zones >= 6 && d1.trees >= 5 && d1.blocked === 0, `desert garden generated: ${d1.zones} zones, ${d1.trees} trees`);
    check(d1.lawn === 0 && d1.dry > 0 && d1.kinds.includes('wadi') && d1.kinds.includes('planting') && d1.kinds.includes('paving'), 'no lawn; gravel, wadi, planting and paths');
    check(d1.native === 100 && d1.unspecified === 0, 'all trees native, all with a species');
    check(d1.concept.theme === 'desert_garden' && d1.concept.seed === 1, 'concept remembered');
    check((await page.textContent('#ls-planting')).includes('native trees'), 'planting figures shown');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'organic_desert_garden_top.png') });

    // 2. Shuffle: same theme, another layout; undo returns the first one
    const before = await page.evaluate(() => JSON.stringify(window.alt().landscape.trees.map((t) => [t.x, t.y])));
    await page.click('#ls-shuffle');
    await page.waitForFunction((b) => JSON.stringify(window.alt().landscape.trees.map((t) => [t.x, t.y])) !== b, before);
    check((await land()).concept.seed === 2, 'shuffle moved to the next layout');
    await und();
    check((await page.evaluate(() => JSON.stringify(window.alt().landscape.trees.map((t) => [t.x, t.y])))) === before, 'undo brings back the first layout');

    // 3. Oasis court: lawn, water and palms; the irrigation figure appears and rises with a thirstier theme
    await page.selectOption('#ls-theme', 'oasis_court');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.concept?.theme === 'oasis_court');
    const o1 = await land();
    check(o1.lawn > 0 && o1.water > 0 && o1.trees >= 5, 'oasis: lawn, water, trees');
    check((await page.evaluate(() => window.alt().landscape.trees.some((t) => t.species === 'date_palm'))), 'oasis has date palms');
    check(o1.m3d > 0, `oasis irrigation ${o1.m3d.toFixed(2)} m3/day`);
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'organic_oasis_court_top.png') });
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, 'organic_oasis_court_3d.png') });

    // 4. your own irrigation figure replaces the published one and changes the total
    await page.click('#ls-water summary');
    check((await page.getAttribute('#ls-w-lawn', 'placeholder')) !== 'enter yours', 'lawn shows the published figure as a hint');
    await page.fill('#ls-w-lawn', '0');
    await page.dispatchEvent('#ls-w-lawn', 'change');
    await page.waitForFunction((m) => window.S.D.landscape.planting.irrigation.m3d < m - 1e-9, o1.m3d);
    check((await page.evaluate(() => window.S.project.landscape.water.lawn_lpm2d)) === 0, 'own lawn figure saved in the project');
    await und();

    // 5. Wadi park, then a hand-placed species tree through the same code path the panel uses
    await page.selectOption('#ls-theme', 'wadi_park');
    await page.click('#ls-generate');
    await page.waitForFunction(() => window.S.D.landscape.concept?.theme === 'wadi_park');
    const w1 = await land();
    check(w1.kinds.includes('wadi') && w1.trees >= 5, 'wadi park generated');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, 'organic_wadi_park_top.png') });
    await page.selectOption('#ls-species', 'ghaf');
    check((await page.inputValue('#ls-canopy')) === String(await page.evaluate(async () => (await import('/js/plants-uae.js')).PLANTS.find((p) => p.id === 'ghaf').canopy_m)), 'crown follows the species');
    check((await page.textContent('#ls-species-note')).includes('Native'), 'species note shown');

    // 6. saved with the design option
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      const l = saved.project.alternatives[0].landscape;
      ok = !!l && l.concept?.theme === 'wadi_park' && l.trees.length === w1.trees && l.trees.every((t) => t.species);
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'organic landscape saved with the design option');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser organic landscape: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
