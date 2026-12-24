// T-059 Browser check: Rain water panel starts empty, shows honest limits & flat-ground message,
// runs priority-flood in worker on sloped/bowl terrain, renders 3D overlay, Arabic RTL & 390px phone shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9170 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_rw_'));
const shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [], page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-059 Rain Water');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Villa 1', use: 'residential', base: 0, floors: 3, ftf: 3.4, shapes: [{ outer: [[15, 15], [40, 15], [40, 35], [15, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    const load = async (pg) => {
      await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.S?.D?.masses?.length && window.__rainWater, null, { timeout: 90000 });
      await pg.waitForTimeout(700);
      await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };

    await load(page);
    await page.click('#btn-all-tools');
    await page.click('#btool-rain');
    check(await page.locator('#rain-panel').isVisible(), 'rain panel opens');
    check((await page.inputValue('#rw-mm')) === '', 'rain depth starts empty');
    check((await page.textContent('#rw-honest-limit')).includes('First look only'), 'honest limit notice visible');
    check((await page.textContent('#rw-flat-msg')).includes('ground is flat'), 'flat ground message visible');

    // Add a bowl terrain so water pools visibly in the south-east quadrant
    await page.evaluate(() => {
      const nx = 21, ny = 21, dx = 6, x0 = -10, y0 = -10, z = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const x = x0 + i * dx, y = y0 + j * dx;
          const dist = Math.hypot(x - 68, y - 50);
          z.push(Math.round((10 + Math.min(2.2, (dist * dist) / 450)) * 100) / 100);
        }
      }
      S.project.site.terrain = { x0, y0, dx, nx, ny, z, source: 'synthetic-bowl' };
      window.refresh();
    });
    await page.waitForTimeout(400);

    await page.fill('#rw-mm', '80');
    await page.fill('#rw-label', 'Heavy shower');
    await page.click('#rw-run');
    await page.waitForSelector('#rw-results', { timeout: 10000 });

    const info = await page.evaluate(() => ({
      text: document.getElementById('rw-results')?.textContent || '',
      hasOverlay: !!S.scene.scene.getObjectByName('gRainWater'),
      res: window.__rainWater.getResult(),
    }));
    check(info.hasOverlay, '3D rain water overlay added to scene');
    check(info.res && !info.res.flat && info.res.pooledM3 > 0, `expected positive pooling, got ${info.res?.pooledM3}`);
    await page.screenshot({ path: path.join(shots, 't059_desktop.png') });

    // a changed design takes the old answer away
    await page.evaluate(() => { S.project.alternatives[0].masses[0].floors += 1; window.commit(); }); await page.waitForTimeout(500);
    check(await page.evaluate(() => !window.__rainWater.getResult() && !S.scene.scene.getObjectByName('gRainWater') && !document.getElementById('rw-results')), 'no old rain picture on a changed design');
    await page.click('#rw-run'); await page.waitForSelector('#rw-results', { timeout: 10000 });

    // Arabic RTL screenshot
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); window.__rainWater.openPanel(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 't059_arabic.png') });
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // 390px mobile screenshot
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await load(phone);
    await phone.evaluate(() => window.__rainWater.openPanel());
    await phone.waitForTimeout(500);
    const pr = await phone.evaluate(() => {
      const b = document.getElementById('rain-panel').getBoundingClientRect();
      return [b.left, b.right, b.height];
    });
    check(pr[0] >= 0 && pr[1] <= 390.5, `phone panel fits 390px: ${pr}`);
    await phone.screenshot({ path: path.join(shots, 't059_phone.png') });
    await phone.close();

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser rain water: all checks passed', { pooledM3: +info.res.pooledM3.toFixed(1), maxDepthCm: +(info.res.maxDepthM * 100).toFixed(1) });
  } finally {
    await browser?.close();
    server.kill();
    if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
