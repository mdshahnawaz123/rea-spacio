// Marking a project confidential after Money was opened leaves money out of the report and of Compare; the floor plan editor
// closes quietly when new options take the place of the design behind it.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9040 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_together_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const post = (u, body) => new Promise((res, rej) => { const q = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (r) => { let s = ''; r.on('data', (d) => (s += d)); r.on('end', () => res(JSON.parse(s))); }); q.on('error', rej); q.end(JSON.stringify(body)); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { fitColumnGrids } = await import('./web/js/column-grid.js');
    const p = newProject('Plan edit check'); p.site.plot = [[0,0],[140,0],[140,90],[0,90]]; p.site.frontEdges = [0]; p.feasibility = { ...p.feasibility, sale_price: 15000 };
    const m = { id: 'slab', name: 'Block A', use: 'residential', base: 0, floors: 8, ftf: 3.2, shapes: [{ outer: [[20,30],[78,30],[78,50],[20,50]], holes: [] }] };
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: fitColumnGrids([m], p) }]; p.activeAlt = 'altA';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(projectJson) });
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [];
    const load = async (page) => {
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.S?.D?.masses?.length === 1 && window.__planEdit, null, { timeout: 90000 });
      await page.waitForTimeout(600); await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };
    const state = (page) => page.evaluate(() => { const x = S.D.masses[0], homes = (k) => x.floorData[k].layout.units.map((u) => [u.id, u.type, u.area, JSON.stringify(u.shape)]); return { units: S.D.units, nia: S.D.nia, bays: S.D.parking.required, revenue: S.D.feasibility?.revenue ?? null, f0: homes(0), f1: homes(1), f5: homes(5), undo: S.undo.length, edits: JSON.stringify(x.m.planEdits || null) }; });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await load(page);
    // money seen first, confidential second
    const reportText = () => page.evaluate(async () => {
      const { makeReport } = await import('/js/appraisal-panel.js');
      const { report } = await makeReport({ state: () => S, rows: () => S.project.alternatives.map((a) => ({ alt: a, D: S.D })), pictures: async () => ({}) }, null, false);
      return JSON.stringify(report.pages);
    });
    await page.evaluate(() => { S.project.feasibility.build_cost = 5000; });
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Money and report/.test(b.textContent)).click());
    await page.waitForSelector('#apAnswer');
    check(!(await page.isChecked('#apHide', { timeout: 6000 })), 'money is in the report of an ordinary project');
    check(/AED/.test(await reportText()), 'and the report has it');
    await page.evaluate(() => document.getElementById('conf-chip').click()); await page.click('.modal .btn.danger'); await page.waitForTimeout(300);
    if (!(await page.locator('#apHide').count())) { await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Money and report/.test(b.textContent)).click()); await page.waitForSelector('#apHide', { timeout: 5000 }); }      // the switch may close the panel
    check(await page.isChecked('#apHide'), 'the tick follows at once');
    check(!/AED/.test(await reportText()), 'no money in the report once confidential');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('conf-chip').click()); await page.waitForTimeout(200);
    check(/AED/.test(await reportText()), 'and back again');

    // new options arrive while the floor plan editor is open
    await page.evaluate(() => window.__planEdit.open()); await page.waitForSelector('#plan-edit .home');
    await page.evaluate(() => { window.__was = S.D; S.D = { ...S.D, masses: [] }; });
    await page.locator('#plan-edit .home').first().dispatchEvent('pointerdown'); await page.waitForTimeout(200);
    check(await page.locator('#plan-edit:visible').count() === 0, 'the editor closes');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser features together: all checks passed');
  } finally { await browser?.close(); server.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
