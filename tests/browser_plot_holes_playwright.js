// T-042 Browser check: synthetic plot with a hole imported via GIS -> visible in 3D, Plot drawer,
// site plan drawing sheet, right-panel FAR/coverage basis note, generated option avoids the hole, and hole Delete works.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8750 + Math.floor(Math.random() * 60), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_holes_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('T-042 Plot Hole Browser Check');
    p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
    p.site.plotHoles = [[[48, 35], [72, 35], [72, 55], [48, 55]]]; // 24 x 20 = 480 m² hole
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

    // 1. Hole is visible in 3D (plotLines includes plotHole + D.plot[0].holes has 1 hole)
    const threeState = await page.evaluate(() => ({
      plotHoles: window.S.D.plot[0]?.holes?.length || 0,
      buildableHoles: window.S.D.buildable[0]?.holes?.length || 0,
      holeLines: (window.S.scene.plotLines || []).filter((l) => l.userData?.plotHole).length,
      gross: window.S.D.plotArea,
      net: window.S.D.plotNetArea,
      holesArea: window.S.D.plotHolesArea,
    }));
    check(threeState.plotHoles === 1 && threeState.buildableHoles === 1, '3D plot & buildable must keep hole: ' + JSON.stringify(threeState));
    check(threeState.holeLines === 1, '3D scene must draw hole boundary line: ' + JSON.stringify(threeState));
    check(Math.abs(threeState.gross - 10800) < 1 && Math.abs(threeState.net - 10320) < 1 && Math.abs(threeState.holesArea - 480) < 1, 'gross/net area mismatch: ' + JSON.stringify(threeState));

    // 2. Right panel displays gross/net + gross FAR/coverage basis note
    const basisNote = await page.locator('#plotHolesBasisNote').textContent();
    check(basisNote && /gross/i.test(basisNote) && /net/i.test(basisNote) && /FAR and coverage/i.test(basisNote), 'basis note missing: ' + basisNote);

    // 3. Plot drawer shows read-only hole row ("Hole 1 · 480 m²") + Delete button
    await page.click('#btn-all-tools'); await page.click('[data-drawer="plot"]');
    await page.waitForSelector('#plot-edit-card [data-hole-row="0"]', { state: 'visible', timeout: 10000 });
    const holeRowText = await page.locator('#plot-edit-card [data-hole-row="0"]').textContent();
    check(holeRowText && holeRowText.includes('Hole 1') && holeRowText.includes('480'), 'Plot drawer hole row: ' + holeRowText);

    // 4. Generate an option and verify zero overlap with the hole
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#drawer-studio', { state: 'visible', timeout: 10000 });
    await page.click('#rail button[data-k="design"]');
    await page.waitForSelector('#gen', { state: 'visible', timeout: 10000 });
    await page.click('#gen');
    await page.waitForFunction(() => (window.S.options || []).length >= 1, null, { timeout: 20000 });
    // Apply the first generated option that has masses
    const genCheck = await page.evaluate(async () => {
      const P = await import('/js/poly.js');
      const holeReg = [{ outer: P.ccw(window.S.project.site.plotHoles[0]), holes: [] }];
      const results = [];
      for (const opt of window.S.options) {
        const overlap = (opt.masses || []).reduce((t, m) => t + P.regionArea(P.intersect(m.shapes, holeReg)), 0);
        results.push({ kind: opt.kind, masses: (opt.masses || []).length, overlap });
      }
      const pick = window.S.options.findIndex((o) => (o.masses || []).length > 0);
      if (pick >= 0) {
        document.querySelectorAll('#opts button')[pick]?.click();
      }
      return results;
    });
    check(genCheck.some((r) => r.masses > 0), 'At least one generated option has masses: ' + JSON.stringify(genCheck));
    for (const r of genCheck) check(r.overlap < 0.05, `Generated ${r.kind} overlapped the hole: ${r.overlap}`);

    await page.waitForTimeout(700);
    await page.evaluate(() => { if (window.S?.scene?.fit) window.S.scene.fit(); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, 't042_plot_hole_3d.png') });

    // 5. Site plan sheet renders the hole
    const sheetCheck = await page.evaluate(async () => {
      const { buildSheets, sheetSVG } = await import('/js/drawings.js');
      const sheets = buildSheets(window.S.project, window.S.D, { altName: 'Hole Check' });
      const site = sheets.find((s) => /site/i.test(s.title));
      const svg = site ? sheetSVG(site) : '';
      return { hasSite: !!site, hasHoleLabel: svg.includes('Hole 1'), hasHoleFill: svg.includes('#fde8e8') };
    });
    check(sheetCheck.hasSite && sheetCheck.hasHoleLabel && sheetCheck.hasHoleFill, 'Site plan sheet must show hole: ' + JSON.stringify(sheetCheck));

    // 6. Delete button in Plot drawer removes the hole and restores buildable area
    await page.click('#btn-all-tools'); await page.click('[data-drawer="plot"]');
    await page.waitForSelector('#plot-edit-card [data-hole-del="0"]', { state: 'visible', timeout: 10000 });
    const buildBefore = await page.evaluate(async () => { const P = await import('/js/poly.js'); return P.regionArea(window.S.D.buildable); });
    await page.click('#plot-edit-card [data-hole-del="0"]');
    await page.waitForTimeout(300);
    const afterDel = await page.evaluate(async () => { const P = await import('/js/poly.js'); return { holes: window.S.project.site.plotHoles.length, buildable: P.regionArea(window.S.D.buildable) }; });
    check(afterDel.holes === 0 && afterDel.buildable > buildBefore + 500, 'Deleting hole must restore buildable area: ' + JSON.stringify({ buildBefore, afterDel }));

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    ok = true;
    console.log('browser plot holes: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    if (!ok) process.exitCode = 1;
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
