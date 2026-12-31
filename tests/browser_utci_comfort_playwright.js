// Browser check for Outdoor Thermal Comfort (UTCI — Bröde et al. 2012):
// opens Analyse panel, runs UTCI study on a courtyard massing, verifies 3D ground heatmap,
// legend, shaded share, and shade cooling benefit.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8800 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_utci_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const P = await import('./web/js/poly.js');
    const p = newProject('UTCI Browser Check');
    p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
    p.analysis = { ...p.analysis, month: 3, day: 21, hour: 14, utci_ta: 24, utci_rh: 45, wind_speed: 3 };
    p.alternatives = [{
      id: uid(),
      name: 'Shaded Courtyard',
      created: Date.now(),
      masses: [
        { id: uid(), name: 'South Wing', use: 'residential', floors: 8, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(10, 10, 90, 26) },
        { id: uid(), name: 'West Wing', use: 'residential', floors: 6, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(10, 26, 26, 70) },
      ],
    }];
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

    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="analyse"]');
    await page.click('#rail button[data-k="analyse"]');
    await page.waitForSelector('button[data-run="utci"]');
    await page.click('button[data-run="utci"]');
    await page.waitForFunction(() => window.S?.overlay === 'utci' && !!window.S?.analysis?.utci?.result, null, { timeout: 20000 });

    const state = await page.evaluate(() => {
      const r = window.S.analysis.utci.result;
      return {
        groundCount: r.groundCount,
        meanUtci: r.meanUtci,
        comfortableShare: Math.round(r.comfortableShare),
        shadedShare: Math.round(r.shadedShare),
        shadeCooling: r.shadeCooling,
        hasOverlay: !!(window.S.scene.overlayOn && window.S.scene.gOverlay?.children?.length > 0),
        legendText: document.querySelector('.vp-legend')?.textContent || '',
      };
    });
    check(state.groundCount > 50, `expected > 50 ground samples, got ${state.groundCount}`);
    check(state.shadedShare > 5, `expected > 5% shaded open space, got ${state.shadedShare}%`);
    check(state.shadeCooling != null && state.shadeCooling > 2, `expected shade cooling > 2°C, got ${state.shadeCooling}`);
    check(state.hasOverlay, 'expected 3D UTCI heatmap overlay mesh');
    check(state.legendText.includes('UTCI') && state.legendText.includes('Bröde'), `expected UTCI + Bröde citation in legend, got: ${state.legendText}`);

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser utci comfort: all checks passed', state);
    ok = true;
  } catch (err) {
    console.error('browser utci comfort FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
