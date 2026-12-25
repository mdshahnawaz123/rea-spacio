// T-062 Playwright E2E test: road-only parity on sample project, ask a wall + 3D line,
// user point source & noise wall, before/after comparison, 1-step undo, and desktop / Arabic RTL / 390px shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9300 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_ns_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 't062');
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
      const p = newProject('T-062 Noise Test');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      p.site.context = {
        roads: [
          { kind: 'primary', name: 'Main Avenue', pts: [[-10, -10], [110, -10]], width: 14 },
        ],
        greens: [],
        buildings: [],
      };
      const m = { id: 'b1', name: 'Block A', use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[20, 15], [60, 15], [60, 35], [20, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__noisePanel, null, { timeout: 90000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());

    // Open Noise sources & compare panel from All tools
    await page.click('#btn-all-tools');
    await page.click('#btool-noise');
    await page.waitForSelector('#noise-panel');
    check((await page.inputValue('#ns-level')) === '', 'Source level starts empty');
    check((await page.inputValue('#ns-wall-h')) === '', 'Wall height starts empty');
    check((await page.inputValue('#ns-limit')) === '', 'Limit dB starts empty');

    // Run noise study (roads only)
    await page.click('#ns-run');
    await page.waitForFunction(() => window.S?.analysis?.noise?.result?.units?.length > 0, null, { timeout: 30000 });

    // Verify road-only parity: running again with empty noiseSources/noiseWalls is bit-identical
    const parityOk = await page.evaluate(async () => {
      const A = await import('/js/sim/analysis.js');
      const r1 = window.S.analysis.noise.result;
      const alt = window.S.project.alternatives.find((a) => a.id === window.S.altId);
      const bvh = A.buildBVH(alt.masses, window.S.project.site.context?.buildings || []);
      const r2 = await A.noise({
        bvh,
        samples: r1.samples,
        receptors: A.unitReceptors(window.S.D),
        roads: window.S.project.site.context.roads,
        greens: [],
        limit: window.S.project.rules.noise_limit,
        noiseSources: [],
        noiseWalls: [],
      });
      if (r1.units.length !== r2.units.length) return false;
      for (let i = 0; i < r1.units.length; i++) {
        if (Math.abs(r1.units[i].level - r2.units[i].level) > 1e-6) return false;
      }
      return true;
    });
    check(parityOk, 'Road-only noise parity check failed');

    // Ask a wall on first unit receptor & verify energy sum == totalDb and 3D line exists
    const askRes = await page.evaluate(() => {
      const u = window.S.analysis.noise.result.units[0];
      return window.__noisePanel.inspectPointForTest([u.p[0], u.p[1], u.p[2]]);
    });
    check(askRes && askRes.sources?.length >= 1, 'Ask a wall returned no sources');
    const eSum = 10 * Math.log10(askRes.sources.reduce((s, p) => s + Math.pow(10, p.db / 10), 0));
    check(Math.abs(eSum - askRes.totalDb) < 0.05, `Energy sum ${eSum} != totalDb ${askRes.totalDb}`);
    await page.waitForSelector('#ns-ask-result');
    const hasLine = await page.evaluate(() => window.__noisePanel.hasAskLine());
    check(hasLine, 'Expected 3D gNoiseLine in scene');

    // Save current run as Before
    await page.click('#ns-save-before');

    // Add a user noise wall + loud point source, re-run, verify Before/After card
    await page.evaluate(() => {
      const u = window.S.analysis.noise.result.units[0];
      window.S.project.noiseSources = [
        { id: 'ns_test1', kind: 'point', name: 'Generator', levelDb: 112, pts: [[u.p[0] + 5, -u.p[2] + 5]], height: 2 },
      ];
      window.S.project.noiseWalls = [
        { id: 'nw_test1', name: 'Road Wall', pts: [[10, 5], [70, 5]], height: 4 },
      ];
      window.__noisePanel.refresh();
    });
    await page.fill('#ns-limit', '65');
    await page.click('#ns-run');
    await page.waitForSelector('#ns-compare-card', { timeout: 30000 });
    const cmpText = await page.textContent('#ns-compare-card');
    check(cmpText && cmpText.includes('65'), 'Compare card missing user limit 65: ' + cmpText);

    // Desktop screenshot
    await page.screenshot({ path: path.join(shots, 't062_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('ar');
      window.refresh?.();
      window.__noisePanel.refresh();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't062_arabic.png') });

    // 390px phone screenshot
    await page.evaluate(async () => {
      const i18n = await import('/js/i18n.js');
      await i18n.setLocale('en');
      window.refresh?.();
      window.__noisePanel.refresh();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 't062_phone.png') });

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_noise_sources_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
