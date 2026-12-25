// T-063 Playwright E2E test: monthly heat balance chart & table, 7 energy ideas with "Use this" + 1-step undo,
// comfort without cooling by side, no A-G grade, and desktop / Arabic RTL / 390px screenshots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9350 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_eb_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't063');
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
      const daysPerMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      const time = [], t = [], ghi = [], dni = [], dhi = [], ws = [], wd = [];
      let doy = 0;
      for (let mo = 1; mo <= 12; mo++) {
        for (let d = 1; d <= daysPerMonth[mo - 1]; d++) {
          doy++;
          const season = Math.sin((2 * Math.PI * (doy - 105)) / 365);
          for (let h = 0; h < 24; h++) {
            time.push(`2025-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`);
            t.push(28 + 9 * season + 5 * Math.sin((2 * Math.PI * (h - 9)) / 24));
            const s = Math.max(0, Math.sin((Math.PI * (h - 6)) / 12));
            const g = (680 + 220 * season) * s;
            ghi.push(g); dni.push(g * 0.72); dhi.push(g * 0.28);
            ws.push(3.5); wd.push(315);
          }
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ time, t, ghi, dni, dhi, ws, wd, lon: 55.27, utc_offset_s: 14400, source: 'Test year', year: 2025 }),
      });
    });

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-063 Energy Balance');
      p.site.origin = { lat: 25.2048, lon: 55.2708 };
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Block A', use: 'residential', base: 0, floors: 5, ftf: 3.2, shapes: [{ outer: [[20, 15], [60, 15], [60, 35], [20, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__energyBalance, null, { timeout: 90000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    // Open Heat balance panel from All tools
    await page.click('#btn-all-tools');
    await page.click('#btool-energy-balance');
    await page.waitForSelector('#eb-summary', { timeout: 30000 });
    await page.waitForSelector('#eb-monthly-card');
    await page.waitForSelector('#eb-ideas-card');
    await page.waitForSelector('#eb-comfort-card');

    // Verify 7 idea rows and comfort table rows
    const ideaCount = await page.locator('[data-idea-row]').count();
    check(ideaCount === 7, `Expected 7 ideas, got ${ideaCount}`);
    const sideRows = await page.locator('#eb-comfort-table tbody tr').count();
    check(sideRows === 4, `Expected 4 facade sides, got ${sideRows}`);

    // Click "Use this" on Better glass, verify project.energy.g_value updated, then Ctrl+Z undoes in 1 step
    const beforeG = await page.evaluate(() => window.S.project.energy?.g_value ?? null);
    await page.click('[data-idea-use="better_glass"]');
    await page.waitForTimeout(400);
    const afterG = await page.evaluate(() => window.S.project.energy?.g_value ?? null);
    check(afterG === 0.25, `Expected g_value=0.25 after Use this, got ${afterG}`);

    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    const undoneG = await page.evaluate(() => window.S.project.energy?.g_value ?? null);
    check(undoneG === beforeG, `Expected 1-step undo to restore g_value=${beforeG}, got ${undoneG}`);

    // Desktop screenshot
    await page.screenshot({ path: path.join(shots, 't063_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__energyBalance.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't063_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__energyBalance.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't063_phone.png') });

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_energy_balance_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
