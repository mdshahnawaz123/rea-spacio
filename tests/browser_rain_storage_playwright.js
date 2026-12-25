// T-061 Browser check: Rain storage, before/after comparison, doors/basements plain-word statuses,
// and calculated "what could help" on both flat ground and bowl terrain; desktop, Arabic RTL, 390px shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9250 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_rs_'));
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
      const p = newProject('T-061 Rain Storage');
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
    check((await page.inputValue('#rw-allowed')) === '', 'allowed outflow starts empty');

    // 1. Flat ground still computes Before/After and Storage while keeping flat pooling message
    await page.fill('#rw-mm', '80');
    await page.fill('#rw-allowed', '150');
    await page.click('#rw-run');
    await page.waitForSelector('#rw-before-after');
    check((await page.textContent('#rw-flat-msg')).includes('ground is flat'), 'flat pooling notice kept');
    check((await page.textContent('#rw-storage-card')).includes('Storage needed'), 'storage works on flat ground');

    // 2. Add bowl terrain so doors & pooling also evaluate
    await page.evaluate(() => {
      const nx = 21, ny = 21, dx = 6, x0 = -10, y0 = -10, z = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const x = x0 + i * dx, y = y0 + j * dx;
          const dist = Math.hypot(x - 65, y - 48);
          z.push(Math.round((10 + Math.min(2.2, (dist * dist) / 450)) * 100) / 100);
        }
      }
      S.project.site.terrain = { x0, y0, dx, nx, ny, z, source: 'synthetic-bowl' };
      window.refresh();
    });
    await page.waitForTimeout(300);
    await page.click('#rw-run');
    await page.waitForSelector('#rw-doors-card');
    check(await page.locator('#rw-help-card').isVisible(), 'what could help card visible');
    await page.screenshot({ path: path.join(shots, 't061_desktop.png') });

    // Arabic RTL screenshot
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); window.__rainWater.openPanel(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 't061_arabic.png') });
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // 390px phone screenshot
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await load(phone);
    await phone.evaluate(() => window.__rainWater.openPanel());
    await phone.waitForTimeout(500);
    await phone.screenshot({ path: path.join(shots, 't061_phone.png') });
    await phone.close();

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser rain storage: all checks passed');
  } finally {
    await browser?.close();
    server.kill();
    if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
