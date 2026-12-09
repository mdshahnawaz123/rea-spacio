// Browser check of the 2026-12-08 screens: Structure and Accessibility checks, the grid on the floor plan, the
// elemental rates in the Brief, and the planning data sheet / cost plan downloads.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_planfit_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_sub_'));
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
    const p = newProject('Submission browser check'); p.site.plot = [[0,0],[220,0],[220,140],[0,140]]; p.brief.target_gfa = 90000; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[40,30],[60,30],[60,50],[40,50]], { name: 'Block', use: 'residential', floors: 10, ftf: 3.2, details: d });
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

    // 1. Checks: the Structure group is shown with its rows
    const rail = (k) => page.evaluate((k) => document.querySelector(`#rail button[data-k="${k}"]`).click(), k);
    await rail('checks');
    await page.waitForTimeout(400);
    const left = await page.textContent('#left');
    check(left.includes('Column grid within the span limit') && left.includes('Columns clear of the homes'), 'structure rows in Checks');
    check(left.includes('A lift to every floor with homes'), 'lift row in Checks');
    await page.screenshot({ path: path.join(shots, 'checks_structure.png') });
    // 2. Brief: the span limit and the elemental rates are editable fields
    await rail('brief');
    await page.waitForSelector('[data-k="rules.max_span"]', { state: 'attached', timeout: 5000 });
    check(+(await page.inputValue('[data-k="rules.max_span"]')) === 9, 'max span 9 m by default');
    await page.waitForSelector('[data-k="feasibility.rate_frame"]', { state: 'attached', timeout: 5000 });
    await page.evaluate(() => { const i = document.querySelector('[data-k="feasibility.rate_frame"]'); i.value = '1500'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => window.S.project.feasibility.rate_frame === 1500, null, { timeout: 5000 });
    // 3. Export: data sheet and cost plan download as CSV with the figures
    await rail('export');
    await page.waitForSelector('[data-x="datasheet"]', { state: 'attached', timeout: 5000 });
    const xclick = (k) => page.evaluate((k) => document.querySelector(`[data-x="${k}"]`).click(), k);
    const [d1] = await Promise.all([page.waitForEvent('download'), xclick('datasheet')]);
    const sheet = fs.readFileSync(await d1.path(), 'utf8');
    check(sheet.includes('Section,Item,Value,Unit,Source') && sheet.includes('Plot area') && sheet.includes('not set'), 'data sheet CSV');
    const [d2] = await Promise.all([page.waitForEvent('download'), xclick('costplan')]);
    const plan = fs.readFileSync(await d2.path(), 'utf8');
    check(plan.includes('Frame and upper floors') && plan.includes('not all elements priced (1/8)'), 'cost plan CSV: the frame priced, the rest not');
    await page.screenshot({ path: path.join(shots, 'export_datasheet_costplan.png') });
    // 4. Drawings: the floor plan carries the indicative grid
    const svg = await page.evaluate(async () => { const m = await import('./js/drawings.js'); return m.buildSheets(window.S.project, window.S.D).map(m.sheetSVG).join(''); });
    check(svg.includes('INDICATIVE GRID'), 'grid on the floor plan');
    ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.feasibility.rate_frame === 1500;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser structure, accessibility, data sheet and cost plan: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
