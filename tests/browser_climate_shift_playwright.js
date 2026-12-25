// T-064 Playwright E2E test: empty at start, apply Warmer climate + City heat + Source,
// verify study hash invalidation & badge display, 1-step Ctrl+Z undo, and desktop / Arabic RTL / 390px shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9400 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_cs_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't064');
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

    await page.route('**/api/climate*years=10*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          lat: 25.2, lon: 55.27,
          years: [{ year: 2022, mean_t: 27.4 }, { year: 2023, mean_t: 28.9 }, { year: 2024, mean_t: 29.3 }],
          hottest: { year: 2024, mean_t: 29.3 },
          coolest: { year: 2022, mean_t: 27.4 },
          source: 'Test ERA5',
        }),
      });
    });

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-064 Hotter Climate');
      p.site.origin = { lat: 25.2048, lon: 55.2708 };
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Block A', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 15], [60, 15], [60, 35], [20, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__climateShift, null, { timeout: 90000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    const hashBefore = await page.evaluate(() => window.S.hash);

    // Open Hotter climate panel from All tools
    await page.click('#btn-all-tools');
    await page.click('#btool-climate-shift');
    await page.waitForSelector('#climate-shift-panel');
    check((await page.inputValue('#cs-warmer')) === '', 'Warmer climate starts empty');
    check((await page.inputValue('#cs-city')) === '', 'City heat starts empty');
    check((await page.inputValue('#cs-source')) === '', 'Source starts empty');

    // Load 10-year summary & apply +2 °C warmer + 1.5 °C city night + source
    await page.click('#cs-load-10');
    await page.waitForTimeout(300);
    await page.fill('#cs-warmer', '2');
    await page.fill('#cs-city', '1.5');
    await page.fill('#cs-source', 'Client 2050 brief');
    await page.click('#cs-apply');
    await page.waitForSelector('#cs-active-badge');
    const badgeText = await page.textContent('#cs-active-badge');
    check(badgeText && badgeText.includes('+2 °C') && badgeText.includes('typed by you'), 'Active badge missing expected text: ' + badgeText);

    const hashAfter = await page.evaluate(() => window.S.hash);
    check(hashAfter !== hashBefore, 'Applying climateShift must change S.hash so stored studies are marked out of date');

    // Desktop screenshot
    await page.screenshot({ path: path.join(shots, 't064_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__climateShift.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't064_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__climateShift.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't064_phone.png') });

    // Verify 1-step Ctrl+Z undo restores empty climateShift and original hash
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    const hashUndone = await page.evaluate(() => window.S.hash);
    check(hashUndone === hashBefore, '1-step undo should restore original S.hash');

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_climate_shift_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
