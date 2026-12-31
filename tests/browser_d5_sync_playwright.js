// T-055 Browser check: D5 Render Sync modal opens, downloads valid .glb, and supports 1-click overwrite sync.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8890 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_d5_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const { DETAIL_DEFAULTS } = await import('./web/js/parametric.js');
    const p = newProject('T-055 D5 Sync Check');
    p.alternatives = [{
      id: uid(), name: 'Tower Concept', kind: 'point_tower',
      masses: [{ id: uid(), name: 'Tower 1', use: 'residential', floors: 6, ftf: 3.4, base: 0, details: { ...DETAIL_DEFAULTS, windows: true }, shapes: [{ outer: [[10,10],[35,10],[35,35],[10,35]], holes: [] }] }],
    }];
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
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => {
      document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel,#spacio-first-run-guide').forEach((e) => e.remove());
      // Mock showSaveFilePicker to verify 1-click overwrite sync in headless Chromium
      window.__d5Writes = [];
      window.showSaveFilePicker = async (opts) => ({
        name: opts.suggestedName || 'linked_D5.glb',
        createWritable: async () => ({
          write: async (bytes) => { window.__d5Writes.push(bytes.byteLength); },
          close: async () => {},
        }),
      });
    });

    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="export"]');
    await page.click('#rail button[data-k="export"]');
    await page.waitForSelector('#btnD5Sync');
    await page.click('#btnD5Sync');
    await page.waitForSelector('#d5Stats');

    const statsText = await page.textContent('#d5Stats');
    check(statsText.includes('Facade_Glass') && statsText.includes('triangles'), `expected material slots & triangles, got: ${statsText}`);

    // 1. Test real .glb download
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.click('#d5Download'),
    ]);
    const outPath = path.join(dataDir, dl.suggestedFilename());
    await dl.saveAs(outPath);
    const buf = fs.readFileSync(outPath);
    check(buf.slice(0, 4).toString('ascii') === 'glTF', 'downloaded file has valid glTF binary header');

    // 2. Test 1-click Link & Overwrite Sync
    await page.click('#d5Link');
    await page.waitForTimeout(200);
    await page.click('#d5SyncNow');
    await page.waitForTimeout(200);
    const writes = await page.evaluate(() => window.__d5Writes);
    check(writes.length === 2 && writes[0] === buf.byteLength && writes[1] === buf.byteLength, `expected 2 overwrite writes matching GLB size, got ${JSON.stringify(writes)}`);
    check(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);

    console.log('browser d5 sync: all checks passed', { file: dl.suggestedFilename(), glbBytes: buf.byteLength, overwriteWrites: writes.length });
    await browser.close();
    ok = true;
  } catch (err) {
    console.error('T-055 Playwright error:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
