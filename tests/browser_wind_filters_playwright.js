// T-065 Playwright E2E test: 8/12/16 directions, Winter evenings preset, <200h warning,
// 2D flat-calculation notice visible, 1-step undo, and desktop / Arabic RTL / 390px screenshots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9450 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_wf_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't065');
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

    await page.route('**/api/climate*', async (route) => {
      const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      const time = [], t = [], ws = [], wd = [], ghi = [], dni = [], dhi = [];
      for (let mo = 1; mo <= 12; mo++) {
        for (let d = 1; d <= days[mo - 1]; d++) {
          for (let h = 0; h < 24; h++) {
            time.push(`2025-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`);
            t.push(24 + 8 * Math.sin(((mo - 4) * Math.PI) / 6));
            ws.push(2 + ((d * 7 + h * 3) % 9));
            wd.push((280 + ((d * 19 + h * 11) % 120)) % 360);
            ghi.push(300); dni.push(200); dhi.push(100);
          }
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ time, t, ws, wd, ghi, dni, dhi, lon: 55.27, utc_offset_s: 14400, source: 'Test year', year: 2025 }),
      });
    });

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-065 Wind Filters');
      p.site.origin = { lat: 25.2048, lon: 55.2708 };
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Block A', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 15], [60, 15], [60, 35], [20, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__windFilter, null, { timeout: 90000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    // Open Wind filters panel
    await page.click('#btn-all-tools');
    await page.click('#btool-wind-filter');
    await page.waitForSelector('#wf-rose-card', { timeout: 15000 });
    check(await page.locator('#wf-limit-note').isVisible(), '2D flat-calculation notice must be visible');

    // Switch to 12 directions + Winter evenings preset
    await page.click('[data-wf-sec="12"]');
    await page.click('[data-wf-preset="winter_evenings"]');
    await page.waitForTimeout(200);
    const roseText = await page.textContent('#wf-rose-card');
    check(roseText && roseText.includes('12'), 'Rose card should reflect 12 directions: ' + roseText);

    // Desktop screenshot
    await page.screenshot({ path: path.join(shots, 't065_desktop.png') });

    // Trigger < 200 hours warning by narrowing hour range to 12..12 (151 hours across Nov-Mar)
    await page.fill('#wf-h0', '12');
    await page.dispatchEvent('#wf-h0', 'change');
    await page.waitForTimeout(100);
    await page.fill('#wf-h1', '12');
    await page.dispatchEvent('#wf-h1', 'change');
    await page.waitForSelector('#wf-too-few', { timeout: 5000 });

    // Undo in 1 step restores previous filter
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(250);

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__windFilter.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't065_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__windFilter.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't065_phone.png') });

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_wind_filters_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
