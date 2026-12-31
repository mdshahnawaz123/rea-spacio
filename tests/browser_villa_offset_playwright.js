// Browser check for Per-Edge Setbacks, Building Footprint Offset, Upper Step-back, Live Clearances,
// Villa Line Tool, and Masterplan Villa Plot Subdivision.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8820 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_villa_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('Villa & Offset Browser Check');
    p.site.plot = [[0, 0], [140, 0], [140, 100], [0, 100]];
    p.brief.setback_front = 5; p.brief.setback_side = 4; p.brief.setback_rear = 5;
    p.alternatives = [];
    process.stdout.write(JSON.stringify(p));
  `], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(payload) });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => {
      document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel,#spacio-first-run-guide').forEach((e) => e.remove());
    });

    // 1. Per-edge zero-lot-line setback override in Plot drawer -> buildable area increases
    await page.click('#btn-all-tools'); await page.click('[data-drawer="plot"]');
    await page.waitForSelector('#plot-edit-card input[data-edge-sb="1"]');
    const buildBefore = await page.evaluate(() => window.S.D.buildable.reduce((t, s) => t + Math.abs(s.outer.reduce((a, p, i, r) => a + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2), 0));
    await page.fill('#plot-edit-card input[data-edge-sb="1"]', '0');
    await page.locator('#plot-edit-card input[data-edge-sb="1"]').dispatchEvent('change');
    await page.waitForFunction(() => window.S?.project?.site?.edgeSetbacks?.[1] === 0, null, { timeout: 10000 });
    const buildAfter = await page.evaluate(() => window.S.D.buildable.reduce((t, s) => t + Math.abs(s.outer.reduce((a, p, i, r) => a + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2), 0));
    check(buildAfter > buildBefore + 300, `expected buildable area to grow with 0 m East setback (${buildBefore} -> ${buildAfter})`);

    // 2. Open Studio -> Building -> Subdivide plot into villas
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="building"]');
    await page.click('#rail button[data-k="building"]');
    await page.waitForSelector('#subdivideVillas');
    await page.click('#subdivideVillas');
    await page.waitForFunction(() => (window.S?.D?.masses?.length || 0) >= 12, null, { timeout: 15000 });

    const mpState = await page.evaluate(() => ({
      villas: window.S.D.masses.length,
      subPlots: window.S.project.site.villaSubPlots?.length || 0,
      roads: window.S.project.site.villaRoads?.length || 0,
      subLines3D: window.S.scene.villaSubPlotLines?.length || 0,
    }));
    check(mpState.villas >= 12 && mpState.subPlots >= 12 && mpState.subLines3D >= 12, `expected >= 12 villas & 3D sub-plots, got ${JSON.stringify(mpState)}`);
    check(mpState.roads >= 1, `expected >= 1 internal access road, got ${mpState.roads}`);

    // Re-running "Subdivide plot into villas" must NOT duplicate villas, and building list must not show "Villa 1 1"
    await page.click('#subdivideVillas');
    await page.waitForTimeout(400);
    const afterRerun = await page.evaluate(() => ({
      villas: window.S.D.masses.length,
      firstBtnText: document.querySelector('[data-building-id]')?.textContent || '',
    }));
    check(afterRerun.villas === mpState.villas, `re-running subdivision must not double villas (${mpState.villas} -> ${afterRerun.villas})`);
    check(!afterRerun.firstBtnText.includes('Villa 1 1'), `building list must not double-number Villa 1, got: ${afterRerun.firstBtnText}`);

    // 3. Select first villa -> check live clearances, apply -1 m footprint offset, add stepped upper floor
    await page.evaluate(() => window.S.selectBuilding(window.S.D.masses[0].m.id));
    await page.waitForSelector('#bldgClearances');
    const clText = await page.locator('#bldgClearances').textContent();
    check(clText.includes('Front clearance') && clText.includes('Side clearance'), `expected live clearances, got: ${clText}`);

    const areaBefore = await page.evaluate(() => window.S.D.masses[0].area);
    await page.fill('#bldgOffsetDist', '-1');
    await page.click('#applyBldgOffset');
    await page.waitForFunction((prev) => (window.S?.D?.masses?.[0]?.area || 0) < prev - 20, areaBefore, { timeout: 10000 });
    const areaAfter = await page.evaluate(() => window.S.D.masses[0].area);

    const countBeforeUpper = await page.evaluate(() => window.S.D.masses.length);
    await page.click('#addSteppedUpper');
    await page.waitForFunction((prev) => (window.S?.D?.masses?.length || 0) === prev + 1, countBeforeUpper, { timeout: 10000 });

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser villa & offset: all checks passed', { ...mpState, areaBefore: Math.round(areaBefore), areaAfter: Math.round(areaAfter) });
    ok = true;
  } catch (err) {
    console.error('browser villa & offset FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
