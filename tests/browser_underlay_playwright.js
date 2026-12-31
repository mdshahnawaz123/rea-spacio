// Browser check for calibrated site image underlay: upload preserves true aspect ratio,
// 2-point calibration modal rescales & aligns underlay, Hide/Show and Lock/Unlock work end-to-end.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8770 + Math.floor(Math.random() * 50), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_underlay_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('Calibrated Underlay Browser Check');
    p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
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

    // Generate a 200x100 PNG (aspect 0.5) in browser and upload via Assets #file-image-input
    const pngBase64 = await page.evaluate(() => {
      const cv = document.createElement('canvas'); cv.width = 200; cv.height = 100;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, 200, 100);
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 4; ctx.strokeRect(20, 20, 160, 60);
      return cv.toDataURL('image/png').split(',')[1];
    });
    const imgPath = path.join(dataDir, 'survey_plan.png');
    fs.writeFileSync(imgPath, Buffer.from(pngBase64, 'base64'));

    await page.click('#btn-all-tools'); await page.click('[data-drawer="assets"]');
    await page.setInputFiles('#spacio-file-img', imgPath);
    await page.waitForFunction(() => !!window.S?.project?.site?.underlay?.src, null, { timeout: 15000 });

    const u1 = await page.evaluate(() => ({
      aspect: window.S.project.site.underlay.aspect,
      w: window.S.project.site.underlay.w,
      hasMesh: !!window.S.scene.underlay,
      cardText: document.getElementById('assets-image-card')?.textContent || '',
    }));
    check(Math.abs(u1.aspect - 0.5) < 0.01, `expected aspect 0.5, got ${u1.aspect}`);
    check(u1.hasMesh, 'expected 3D underlay mesh');
    check(u1.cardText.includes('Calibrate scale (2 pts)'), 'expected calibrate button in Assets card');

    // Trigger 2-point calibration tool, simulate two reference clicks, apply real distance = 50 m
    await page.click('#assets-image-card [data-ul-act="calibrate"]');
    const toolActive = await page.evaluate(() => window.S.tool);
    check(toolActive === 'calibrate', `expected tool=calibrate, got ${toolActive}`);

    const wBefore = u1.w;
    await page.evaluate(() => { window.S.scene.cb.underlayCalibrate([10, 20], [110, 20]); }); // 100 m measured -> scale to 50 m (0.5x)
    await page.waitForSelector('#ulCalDist');
    await page.fill('#ulCalDist', '50');
    await page.selectOption('#ulCalAlign', '0');
    await page.click('button:has-text("Apply calibration")');
    await page.waitForFunction((prevW) => Math.abs((window.S.project.site.underlay?.w || 0) - prevW * 0.5) < 0.2, wBefore, { timeout: 10000 });

    const calState = await page.evaluate(() => ({
      w: window.S.project.site.underlay.w,
      calibrated: window.S.project.site.underlay.calibrated,
      cardText: document.getElementById('assets-image-card')?.textContent || '',
    }));
    check(calState.calibrated && Math.abs(calState.calibrated.factor - 0.5) < 0.01, `expected 0.5x calibration factor, got ${JSON.stringify(calState.calibrated)}`);
    check(calState.cardText.includes('Calibrated:'), 'expected Calibrated badge in Assets card');

    // Toggle Hide -> mesh hidden, underlay retained; Show -> mesh restored
    await page.click('#assets-image-card [data-ul-act="toggle-vis"]');
    const hiddenState = await page.evaluate(() => ({ vis: window.S.project.site.underlay.visible, hasMesh: !!window.S.scene.underlay }));
    check(hiddenState.vis === false && !hiddenState.hasMesh, 'expected underlay hidden');
    await page.click('#assets-image-card [data-ul-act="toggle-vis"]');
    const shownState = await page.evaluate(() => ({ vis: window.S.project.site.underlay.visible, hasMesh: !!window.S.scene.underlay }));
    check(shownState.vis === true && shownState.hasMesh, 'expected underlay restored');

    // Toggle Lock -> inputs disabled
    await page.click('#assets-image-card [data-ul-act="toggle-lock"]');
    const lockDisabled = await page.evaluate(() => !!document.querySelector('#assets-image-card input[data-ul="w"]')?.disabled);
    check(lockDisabled, 'expected width input disabled when locked');

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser underlay calibration: all checks passed', { wBefore, wAfter: calState.w, factor: calState.calibrated.factor });
    ok = true;
  } catch (err) {
    console.error('browser underlay calibration FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
