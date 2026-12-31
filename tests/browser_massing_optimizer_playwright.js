// T-051 Browser check: Multi-Objective Pareto Massing Optimizer runs, renders top options, and adds to design.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8850 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_opt_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('T-051 Pareto Optimizer Check');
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
    await page.waitForSelector('#rail button[data-k="design"]');
    await page.click('#rail button[data-k="design"]');
    await page.waitForSelector('#runOptimize', { timeout: 10000 });

    await page.evaluate(() => {
      const el = document.querySelector('#optWOpen');
      el.value = '80';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.click('#runOptimize');
    await page.waitForSelector('#optSummary', { timeout: 15000 });

    const info = await page.evaluate(() => ({
      summary: document.querySelector('#optSummary')?.textContent || '',
      cards: document.querySelectorAll('[data-opt]').length,
      firstReason: document.querySelector('.opt-reason')?.textContent || '',
    }));

    check(info.summary.includes('Pareto-optimal'), `expected Pareto summary, got: ${info.summary}`);
    check(info.cards >= 1 && info.cards <= 3, `expected 1..3 option cards, got ${info.cards}`);
    check(info.firstReason.includes('Pareto #1'), `expected Pareto #1 reason, got: ${info.firstReason}`);

    await page.click('[data-use="0"]');
    await page.waitForTimeout(300);
    const altsCount = await page.evaluate(() => window.S.project.alternatives.length);
    check(altsCount >= 1, 'adding Pareto option creates an alternative');
    check(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);

    console.log('browser massing optimizer: all checks passed', { ...info, altsCount });
    await browser.close();
    ok = true;
  } catch (err) {
    console.error('T-051 Playwright error:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
