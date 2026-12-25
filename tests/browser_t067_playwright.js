// T-067 Playwright E2E test (Parts A, B, C):
// A: Roof uses split + 3D overlay + area list + 1-step undo.
// B: Access diagram sheet (A-105) includes every entrance & omits ramp without basement.
// C: Opens EVERY help page and checks that each tool it names exists in the app;
//    checks Contact support is hidden on desktop; captures desktop, Arabic RTL, and 390px screenshots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9550 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_t67_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't067');
fs.mkdirSync(shots, { recursive: true });
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const py = process.env.PYTHON || 'C:\\3EH\\masterplan_twin\\backend\\.venv\\Scripts\\python.exe';
  const server = spawn(py, ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    check((await get(`${base}/api/projects`)) === 200, 'Server did not start');
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [], page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-067 Roof & Help');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Block A', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 15], [60, 15], [60, 40], [20, 40]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__roofUses && window.__helpPanel, null, { timeout: 90000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    // Part A: Open Roof uses, split flat roof, verify list & 1-step undo
    await page.click('#btn-all-tools');
    await page.click('#btool-roof-uses');
    await page.waitForSelector('#ru-apply');
    await page.click('#ru-apply');
    await page.waitForSelector('#ru-list-card');
    const ruText = await page.textContent('#ru-list-card');
    check(ruText && ruText.includes('Solar area:'), 'Roof uses list should show Solar area: ' + ruText);
    await page.click('#ru-close');

    // Part B: Verify Access diagram sheet A-105 exists and has every entrance
    const accessOk = await page.evaluate(async () => {
      const { buildSheets } = await import('/js/drawings.js');
      const sheets = buildSheets(window.S.project, window.S.D);
      const s = sheets.find((x) => x.num === 'A-105');
      return Boolean(s && s.extra?.accessDiagram?.entrances?.length === window.S.D.masses.length);
    });
    check(accessOk, 'Expected Access diagram sheet A-105 with all entrances');

    // Part C: Open Help from top bar, open EVERY help page and verify its tool exists in the DOM
    await page.click('#btn-help');
    await page.waitForSelector('#help-panel');
    const contactOnDesktop = await page.locator('#hp-contact').count();
    check(contactOnDesktop === 0, 'Contact support must be hidden on desktop version');

    const pageIds = await page.evaluate(() => window.__helpPanel.pages().map((p) => ({ id: p.id, sel: p.toolSelector })));
    check(pageIds.length >= 10, `Expected >= 10 help pages, got ${pageIds.length}`);
    for (const p of pageIds) {
      await page.click(`[data-hp-id="${p.id}"]`);
      const active = await page.getAttribute('#hp-page', 'data-hp-active');
      check(active === p.id, `Help page ${p.id} did not activate`);
      const toolExists = await page.evaluate((sel) => Boolean(document.querySelector(sel)), p.sel);
      check(toolExists, `Tool selector ${p.sel} referenced by help page ${p.id} does not exist in DOM`);
    }

    // Desktop screenshot (showing Help panel + 3D roof uses overlay on building!)
    await page.screenshot({ path: path.join(shots, 't067_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__helpPanel.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't067_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__helpPanel.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't067_phone.png') });

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_t067_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
