// T-054 Browser check: Export Interactive Client Board (.html) from Compare pane,
// then load the generated self-contained HTML offline in Chromium and test interactive switcher.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8880 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_cb_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const p = newProject('T-054 Interactive Board Check');
    p.alternatives = [
      { id: uid(), name: 'Option Alpha', kind: 'point_tower', masses: [{ id: uid(), name: 'Tower 1', use: 'residential', floors: 12, ftf: 3.4, base: 0, shapes: [{ outer: [[10,10],[35,10],[35,35],[10,35]], holes: [] }] }] },
      { id: uid(), name: 'Option Beta', kind: 'courtyard', masses: [{ id: uid(), name: 'Block 1', use: 'residential', floors: 6, ftf: 3.4, base: 0, shapes: [{ outer: [[10,10],[45,10],[45,35],[10,35]], holes: [] }] }] },
    ];
    process.stdout.write(JSON.stringify(p));
  `], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(payload) });
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => { console.error('PAGEERROR:', e.message); errors.push(e.message); });
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => {
      document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel,#spacio-first-run-guide').forEach((e) => e.remove());
    });

    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="export"]');
    await page.click('#rail button[data-k="export"]');
    await page.waitForSelector('#btnClientBoardHtml');

    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.click('#btnClientBoardHtml'),
    ]);
    const outPath = path.join(dataDir, dl.suggestedFilename());
    await dl.saveAs(outPath);
    const htmlContent = fs.readFileSync(outPath, 'utf8');
    check(htmlContent.includes('Option Alpha') && htmlContent.includes('Option Beta'), `exported HTML has both options (len=${htmlContent.length})`);

    // Open the exported standalone HTML offline in a new page and test interactive switching
    const boardPage = await context.newPage();
    const boardErrors = [];
    boardPage.on('pageerror', (e) => boardErrors.push(e.message));
    await boardPage.setContent(htmlContent, { waitUntil: 'domcontentloaded' });

    const initialSpot = await boardPage.textContent('#spotName');
    check(initialSpot.includes('Option Alpha'), `expected initial spotlight Option Alpha, got: ${initialSpot}`);
    await boardPage.click('[data-opt-idx="1"]');
    const secondSpot = await boardPage.textContent('#spotName');
    check(secondSpot.includes('Option Beta'), `expected switched spotlight Option Beta, got: ${secondSpot}`);
    check(errors.length === 0 && boardErrors.length === 0, `unexpected page errors: ${[...errors, ...boardErrors].join('; ')}`);

    console.log('browser client board: all checks passed', { htmlLen: htmlContent.length, initialSpot, secondSpot });
    await browser.close();
    ok = true;
  } catch (err) {
    console.error('T-054 Playwright error:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
