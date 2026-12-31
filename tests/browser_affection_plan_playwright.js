// T-050 Browser check: Affection Plan modal extracts zoning fields from pasted text and applies them to Brief.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8840 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_ap_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('T-050 Affection Plan Check');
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

    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="brief"]');
    await page.click('#rail button[data-k="brief"]');
    await page.waitForSelector('#affectionPlanBtn');
    await page.click('#affectionPlanBtn');
    await page.waitForSelector('#apTextIn');

    await page.fill('#apTextIn', 'Plot No: DM-881\nHeight: G+2P+14\nMax Height: 68 m\nMax FAR: 6.0\nMax Coverage: 55%\nFront Setback: 8 m\nSide Setback: 5 m');
    await page.click('#apParseBtn');
    await page.waitForSelector('#apApply:not([disabled])');
    await page.click('#apApply');

    await page.waitForFunction(() => window.S?.project?.brief?.max_far === 6 && window.S?.project?.brief?.max_floors === 17, null, { timeout: 10000 });
    const state = await page.evaluate(() => ({
      far: window.S.project.brief.max_far,
      floors: window.S.project.brief.max_floors,
      podium: window.S.project.brief.podium_floors,
      height: window.S.project.brief.max_height,
      frontSb: window.S.project.brief.setback_front,
      ref: window.S.project.compliance.reference,
    }));
    check(state.far === 6 && state.floors === 17 && state.podium === 2 && state.height === 68 && state.frontSb === 8, `unexpected brief state: ${JSON.stringify(state)}`);
    check(state.ref.includes('DM-881'), `expected plot reference DM-881, got ${state.ref}`);
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser affection plan: all checks passed', state);
    ok = true;
  } catch (err) {
    console.error('browser affection plan FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
