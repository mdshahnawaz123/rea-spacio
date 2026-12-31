// T-056 Browser check: AI Render Studio (Nano Banana) tab opens, displays .env status,
// runs mocked /api/ai/render-image, reveals Before/After slider, and saves to option with 0 page errors.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8910 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_airender_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

// 1x1 valid PNG in base64
const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const p = newProject('T-056 AI Render Check');
    p.alternatives = [{
      id: uid(), name: 'Tower Concept', kind: 'point_tower',
      masses: [{ id: uid(), name: 'Tower 1', use: 'residential', floors: 10, ftf: 3.4, base: 0, shapes: [{ outer: [[10,10],[35,10],[35,35],[10,35]], holes: [] }] }],
    }];
    process.stdout.write(JSON.stringify(p));
  `], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir, SPACIO_ENABLE_CLOUD_AI: '1', GEMINI_API_KEY: 'stand-in' }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(payload) });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // Intercept /api/ai/render-image to return a deterministic mock Nano Banana PNG (no external API call in CI)
    await page.route('**/api/ai/render-image', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            image_base64: TINY_PNG_B64,
            mime_type: 'image/png',
            model: 'gemini-2.5-flash-image',
            style: 'dubai_golden',
            credit_cost: 5,
          }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D && window.S?.scene && window.__spacioRender, null, { timeout: 60000 });
    await page.evaluate(() => {
      document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel,#spacio-first-run-guide').forEach((e) => e.remove());
      window.__spacioRender.open();
    });

    await page.waitForSelector('#rp-tab-ai');
    await page.click('#rp-tab-ai');
    await page.waitForSelector('#ai-run');
    const badgeBefore = await page.textContent('#ai-key-badge');
    check(badgeBefore.length > 0, 'status badge rendered');

    await page.selectOption('#ai-style', 'dusk_blue_hour');
    await page.fill('#ai-prompt', 'Warm sunset facade reflections');
    await page.click('#ai-run');
    // nothing goes to Google before the person agrees
    await page.waitForSelector('.modal-bg >> text=Send this to Google Gemini?'); await page.click('.modal-bg .btn.primary');
    await page.waitForFunction(() => document.getElementById('ai-cmp-wrap')?.style.display === 'block', null, { timeout: 10000 });

    const info = await page.evaluate(() => ({
      badge: document.getElementById('ai-key-badge')?.textContent || '',
      status: document.getElementById('ai-status')?.textContent || '',
      dlEnabled: !document.getElementById('ai-download')?.disabled,
      saveEnabled: !document.getElementById('ai-save-board')?.disabled,
    }));
    check(info.status.includes('AI Render ready'), `unexpected status: ${info.status}`);
    check(info.dlEnabled && info.saveEnabled, 'Download and Save to Option buttons enabled');

    await page.click('#ai-save-board');
    const savedUrl = await page.evaluate(() => window.S.project.alternatives[0]?.renderUrl || '');
    check(savedUrl.startsWith('data:image/png;base64,'), 'AI render saved to current alternative renderUrl');
    check(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);

    console.log('browser ai render: all checks passed', info);
    await browser.close();
    ok = true;
  } catch (err) {
    console.error('T-056 Playwright error:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
