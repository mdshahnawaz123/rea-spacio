// Compare designs: sun, daylight and neighbours for every design, on one button.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || process.cwd()] }));
const root = path.join(__dirname, '..'), port = 9570 + Math.floor(Math.random() * 25), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl_')), SH = process.env.SPACIO_SHOTS;
const ok = (n) => console.log('  ok', n);
(async () => {
  const sv = spawn('python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id; p.site.context = { ...(p.site.context || {}), buildings: [{ outer: [[20, 100], [60, 100], [60, 120], [20, 120]], h: 15, name: 'North house' }] };
    const c = await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const wx = { time: [], t: [], rh: [], ws: [], wd: [], ghi: [], dni: [], dhi: [] };                 // a made-up warm year, so that the test needs no network
    for (let i = 0; i < 8760; i++) { const d = new Date(Date.UTC(2023, 0, 1, i)), s = Math.max(0, Math.sin(((i % 24) - 6) / 12 * Math.PI)); wx.time.push(d.toISOString().slice(0, 16)); wx.t.push(28 + 7 * Math.sin((i / 24 - 100) / 58)); wx.rh.push(50); wx.ws.push(3); wx.wd.push(300); wx.ghi.push(800 * s); wx.dni.push(600 * s); wx.dhi.push(150 * s); }
    await page.route('**/api/climate*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ lat: 25.2, lon: 55.27, utc_offset_s: 14400, ...wx }) }));
    await page.goto(`${base}/app.html?p=${c.id}&noguide`, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await page.waitForTimeout(1200);
    // a study run on a project that was only just opened is not out of date
    await page.evaluate(() => { openSpacioDrawer('studio'); document.querySelector('#rail button[data-k="analyse"]').click(); }); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('[data-run="daylight"]').click()); await page.waitForFunction(() => S.analysis.daylight, null, { timeout: 90000 }); await page.waitForTimeout(1200);
    assert.equal(await page.locator('.pill.stale').count(), 0); assert.equal(await page.evaluate(() => S.analysis.daylight.result.stale !== true), true); ok('a first study stays valid');
    await page.evaluate(() => document.querySelector('#rail button[data-k="checks"]').click()); await page.waitForTimeout(400); assert.ok(await page.getByText('Building (2)').count()); ok('a check says which building it means');
    await page.evaluate(() => closeAllSpacioDrawers());
    await page.evaluate(() => window.__spacioCompare.open()); await page.locator('#cmpClimateRun').waitFor({ timeout: 60000 });
    await page.locator('#cmpClimateRun').click(); await page.waitForFunction(() => document.querySelectorAll('#cmpClimate table tr').length === 8, null, { timeout: 120000 });
    const t = await page.evaluate(() => [...document.querySelectorAll('#cmpClimate table tr')].slice(1).map((r) => [...r.querySelectorAll('td')].slice(1).map((d) => parseFloat(d.textContent))));
    assert.ok(t.length === 7 && t.every((r) => r.length === p.alternatives.length && r.every(Number.isFinite)), JSON.stringify(t)); assert.ok(new Set(t.map((r) => r.join())).size > 2); ok('every design has all seven figures, cooling included');
    assert.equal(await page.locator('#cmpClimateRun').count(), 0); ok('nothing left to run'); await page.locator('#cmpClimate').scrollIntoViewIfNeeded(); if (SH) await page.screenshot({ path: SH + '/climate.png' });
    // a changed design asks to be checked again, the others keep their figures
    await page.evaluate(() => { document.querySelector('#over [data-close], #closeOver')?.click(); }); await page.keyboard.press('Escape');
    await page.evaluate(() => { S.project.alternatives.find((a) => a.id === S.altId).masses[0].floors += 1; }); await page.evaluate(() => window.__spacioCompare.open()); await page.locator('#cmpClimateRun').waitFor({ timeout: 60000 });
    assert.ok(await page.locator('#cmpClimate table').count()); ok('a changed design is asked to be checked again');
    assert.deepEqual(errors, []); console.log('Design climate browser test: all checks passed');
  } finally { await b?.close(); sv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
