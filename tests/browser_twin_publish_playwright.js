// T-053 Browser check: Publish to Masterplan Twin modal opens, displays bundle summary, and handles push endpoint.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8870 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_tp_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const p = newProject('T-053 Twin Publish Check');
    p.alternatives = [{
      id: uid(), name: 'Tower Concept', kind: 'point_tower',
      masses: [{ id: uid(), name: 'Tower 1', use: 'residential', floors: 10, ftf: 3.4, base: 0, shapes: [{ outer: [[10,10],[35,10],[35,35],[10,35]], holes: [] }] }],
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

    await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="export"]');
    await page.click('#rail button[data-k="export"]');
    await page.waitForSelector('#btnTwinPublish');
    await page.click('#btnTwinPublish');
    await page.waitForSelector('#tpSummary');

    const info = await page.evaluate(() => ({
      summary: document.querySelector('#tpSummary')?.textContent || '',
      endpoint: document.querySelector('#tpEndpoint')?.value || '',
      hasDownload: !!document.querySelector('#tpDownload'),
      hasPush: !!document.querySelector('#tpPush'),
    }));

    check(info.summary.includes('Tower Concept'), `expected design name in summary, got: ${info.summary}`);
    check(info.summary.includes('tCO₂e'), `expected carbon metric in summary`);
    check(info.endpoint.includes('8810'), `expected default Twin endpoint, got: ${info.endpoint}`);
    check(info.hasDownload && info.hasPush, 'download and push buttons present');

    // Trigger download click and verify status updates cleanly
    await page.click('#tpDownload');
    const dlStatus = await page.textContent('#tpStatus');
    check(dlStatus.includes('Downloaded') && dlStatus.includes('_twin_bundle.json'), `unexpected download status: ${dlStatus}`);
    check(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);

    console.log('browser twin publish: all checks passed', { endpoint: info.endpoint, dlStatus });
    await browser.close();
    ok = true;
  } catch (err) {
    console.error('T-053 Playwright error:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
