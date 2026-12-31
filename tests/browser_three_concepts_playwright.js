// T-043 Browser check: clicking "Generate three concepts" (#gen) produces 3 cards with distinct forms,
// at least one of courtyard / u_block / l_block, at most one tower, and a one-line reason per option;
// "Explore all six typologies" (#genAll) continues to produce all 6 cards.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8760 + Math.floor(Math.random() * 60), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_3concepts_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('T-043 Three Concepts Check');
    p.site.plot = [[0, 0], [110, 0], [110, 80], [0, 80]];
    p.site.frontEdges = [0];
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

    // Open Studio drawer -> Design panel and click "Generate three concepts"
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="design"]');
    await page.click('#rail button[data-k="design"]');
    await page.waitForSelector('#gen');
    await page.click('#gen');
    await page.waitForFunction(() => document.querySelectorAll('[data-opt]').length === 3, null, { timeout: 30000 });

    const three = await page.evaluate(() => [...document.querySelectorAll('[data-opt]')].map((el) => ({
      kind: el.dataset.kind,
      title: el.querySelector('b')?.textContent?.trim() || '',
      reason: el.querySelector('.opt-reason')?.textContent?.trim() || '',
    })));
    check(three.length === 3, `expected 3 concept cards, got ${three.length}`);
    const kinds = three.map((c) => c.kind);
    check(new Set(kinds).size === 3, `expected 3 distinct forms, got ${kinds.join(', ')}`);
    check(kinds.some((k) => ['courtyard', 'u_block', 'l_block'].includes(k)), `expected a courtyard/u_block/l_block, got ${kinds.join(', ')}`);
    check(kinds.filter((k) => ['point_tower', 'podium_towers'].includes(k)).length <= 1, `expected at most 1 tower, got ${kinds.join(', ')}`);
    for (const c of three) check(c.reason.length > 10, `expected reason line on ${c.kind}, got "${c.reason}"`);

    // Verify "Explore all six typologies" still produces all 6 cards
    await page.click('#genAll');
    await page.waitForFunction(() => document.querySelectorAll('[data-opt]').length === 6, null, { timeout: 30000 });

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser three concepts: all checks passed', three);
    ok = true;
  } catch (err) {
    console.error('browser three concepts FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
