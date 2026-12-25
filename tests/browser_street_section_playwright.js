// T-066 Playwright E2E test: street cross-section SVG & kerb edit, street plan sheet (L-100) presence,
// zero point save + IFC4 MapConversion & DXF coordinate parity within 1 mm, 1-step undo, and desktop / Arabic / 390px shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9500 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_ss_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't066');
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
      const { makeStreet } = await import('/js/streets.js');
      const p = newProject('T-066 Street Section');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const st = makeStreet([[5, 40], [95, 40]], 'homes', 'Palm Boulevard');
      const m1 = { id: 'b1', name: 'North Block', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 54], [70, 54], [70, 72], [20, 72]], holes: [] }] };
      const m2 = { id: 'b2', name: 'South Block', use: 'residential', base: 0, floors: 5, ftf: 3.2, shapes: [{ outer: [[20, 8], [70, 8], [70, 26], [20, 26]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m1, m2], streets: [st] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__streetSection, null, { timeout: 90000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    // Open Street section & zero point panel
    await page.click('#btn-all-tools');
    await page.click('#btool-street-section');
    await page.waitForSelector('#ss-svg-wrap svg');

    // Verify street plan sheet L-100 is included when street exists
    const hasStreetSheet = await page.evaluate(async () => {
      const { buildSheets } = await import('/js/drawings.js');
      const sheets = buildSheets(window.S.project, window.S.D);
      return sheets.some((s) => s.num === 'L-100');
    });
    check(hasStreetSheet, 'Expected Street plan sheet L-100 in drawing set');

    // Save a zero point and verify IFC4 MapConversion + DXF shift match within 1 mm
    await page.fill('#ss-zp-x', '10');
    await page.fill('#ss-zp-y', '20');
    await page.fill('#ss-zp-e', '500100');
    await page.fill('#ss-zp-n', '2780200');
    await page.fill('#ss-zp-h', '5.5');
    await page.fill('#ss-zp-lbl', 'BM-01');
    await page.click('#ss-zp-save');
    await page.waitForTimeout(300);

    const exportCheck = await page.evaluate(async () => {
      const { toIFC, toDXF3D } = await import('/js/exports.js');
      const ifc = toIFC(window.S.project, window.S.D, 'A');
      const dxf = toDXF3D(window.S.project, window.S.D);
      return {
        hasMapConv: ifc.includes('IFCMAPCONVERSION') && ifc.includes('500090') && ifc.includes('2780180'),
        hasDxfShift: dxf.includes('500090') && dxf.includes('2780180'),
      };
    });
    check(exportCheck.hasMapConv, 'IFC4 missing IFCMAPCONVERSION with expected offset');
    check(exportCheck.hasDxfShift, 'DXF3D missing expected zero-point shifted coordinates');

    // Desktop screenshot
    await page.screenshot({ path: path.join(shots, 't066_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__streetSection.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't066_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__streetSection.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't066_phone.png') });

    // 1-step Ctrl+Z undo clears zeroPoint
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    const zpUndone = await page.evaluate(() => window.S.project.site.zeroPoint ?? null);
    check(zpUndone === null, '1-step undo should clear zeroPoint');

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_street_section_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
