// Browser check of "Homes of fixed sizes, fitted to the plot outline" (Towers and floor plans → 3).
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_planfit_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_mf_'));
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
    const p = newProject('Fixed homes browser check'); p.site.plot = [[0,0],[140,0],[140,110],[0,110]]; p.brief.target_gfa = 60000; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[20,30],[80,30],[80,50.4],[20,50.4]], { name: 'Block', use: 'residential', floors: 10, ftf: 3.2, details: d });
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

    await page.click('#btn-all-tools'); await page.click('#btool-planfit');
    await page.waitForSelector('#fit-panel', { state: 'visible', timeout: 5000 });
    // the defaults are the brief's sizes
    const rows = await page.$$eval('#mf-rows tr', (trs) => trs.map((tr) => [tr.querySelector('.mf-label').value, +tr.querySelector('.mf-length').value, +tr.querySelector('.mf-width').value]));
    check(JSON.stringify(rows) === JSON.stringify([['1 Bedroom', 8.5, 9.3], ['2 Bedroom', 12.8, 9.3], ['3 Bedroom', 18, 9.3]]), 'default sizes: ' + JSON.stringify(rows));
    // the user adds a studio of their own
    await page.click('#mf-add');
    const last = '#mf-rows tr:last-child';
    await page.fill(`${last} .mf-label`, 'Studio'); await page.fill(`${last} .mf-length`, '6.2'); await page.fill(`${last} .mf-width`, '9.3');
    await page.selectOption(`${last} .mf-counts`, 'studio');
    // the user's own size for the 1 bedroom
    await page.fill('#mf-rows tr:first-child .mf-length', '8'); await page.fill('#mf-rows tr:first-child .mf-width', '9');
    await page.click('#mf-run');
    await page.waitForSelector('[data-mf-create]', { timeout: 15000 });
    const an = await page.textContent('#mf-analysis');
    check(an.includes('Boundary analysis') && an.includes('Plot area') && an.includes('Plate depth needed') && an.includes('Bar directions tried'), 'the boundary is analysed first');
    const out = await page.textContent('#mf-out');
    check(out.includes('Perimeter block following the plot outline') && out.includes('BEST FIT') && out.includes('Studio'), 'options listed with the new type');
    const day = await page.$$eval('[data-mf-daylight]', (els) => els.map((e) => e.textContent));
    check(day.some((t) => /Daylight across the courtyard \([\d.]+ m\): \d+° at \d+ storeys/.test(t)), 'courtyard daylight screen shown: ' + JSON.stringify(day));
    check(out.includes('Your current buildings'), 'the drawn building is compared too');
    await page.evaluate(() => document.getElementById('mf-analysis').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: path.join(shots, 'fixed_homes_options.png') });
    const saved0 = await page.evaluate(() => window.S.project.units.modules.map((m) => m.label));
    check(saved0.includes('Studio'), 'the sizes are kept with the project');
    await page.click('#mf-best');
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    const res = await page.evaluate(() => ({ name: window.S.project.alternatives[1].name, mp: window.S.project.alternatives[1].masses.every((m) => m.modulePlan),
      units: window.S.D.units, modules: window.S.D.masses[0].layout.units.slice(0, 3).map((u) => u.module) }));
    check(res.name.startsWith('Fixed homes:') && res.mp && res.units > 0 && res.modules.every(Boolean), 'created design uses the fixed homes: ' + JSON.stringify(res));
    const svg = await page.evaluate(async () => { const m = await import('./js/drawings.js'); return m.buildSheets(window.S.project, window.S.D).map(m.sheetSVG).join(''); });
    check(/Bedroom 8×9|Bedroom 8\.5×9\.3|Bedroom 12\.8×9\.3|Bedroom 18×9\.3|Studio 6\.2×9\.3/.test(svg), 'floor plan labels the homes with their sizes');
    await page.evaluate(() => window.sceneView('top'));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(shots, 'fixed_homes_created.png') });
    ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.alternatives.length === 2 && saved.project.alternatives[1].masses.every((m) => m.modulePlan?.homes?.length);
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved with the plan');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser fixed-size homes: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
