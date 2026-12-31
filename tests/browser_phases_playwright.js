// The Phases panel: split, change, see a month in 3D, money figures, undo, saved with the project, copied with a design.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || process.cwd()] }));
const root = path.join(__dirname, '..'), port = 9520 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ph_')), SH = process.env.SPACIO_SHOTS;
const ok = (n) => console.log('  ok', n);
(async () => {
  const sv = spawn('python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id;
    const c = await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
    const load = async () => { await page.goto(`${base}/app.html?p=${c.id}&noguide`, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await page.waitForTimeout(1500); };
    const shot = (n) => SH && page.screenshot({ path: `${SH}/${n}.png` }), ph = () => page.evaluate(() => S.project.alternatives.find((a) => a.id === S.altId).phases || null);
    await load();
    const hash = await page.evaluate(() => S.hash);
    await page.click('#btn-all-tools'); await page.locator('#phases-btn').click(); await page.locator('[data-ph-new]').click(); await page.waitForTimeout(400);
    let a = await ph(); assert.equal(a.list.length, 2); assert.equal(new Set(Object.values(a.of)).size, 2); assert.equal(await page.locator('.ph-row').count(), 2); ok('split into two phases');
    assert.equal(await page.evaluate(() => S.hash), hash, 'studies stay valid');
    const cells = () => page.evaluate(() => [...document.querySelectorAll('.ph-table tbody tr')].map((r) => [...r.querySelectorAll('td')].map((d) => parseFloat(d.textContent.replace(/[^\d.-]/g, '')))));
    const t0 = await cells(); assert.equal(t0.length, 5); assert.ok(t0.flat().every(Number.isFinite), JSON.stringify(t0)); assert.ok(t0[0][1] < t0[0][0] && t0[4][1] > t0[4][0]); await shot('phases-1'); ok('money: one go against phases');
    await page.locator('[data-ph-start="p2"]').fill('40'); await page.locator('[data-ph-start="p2"]').press('Tab'); await page.waitForTimeout(400);
    assert.equal((await ph()).list[1].start, 40); assert.notDeepEqual(await cells(), t0); ok('a later start changes the money');
    await page.locator('[data-ph-start="p2"]').fill('999'); await page.locator('[data-ph-start="p2"]').press('Tab'); await page.waitForTimeout(300); assert.equal((await ph()).list[1].start, 180);
    await page.locator('[data-ph-start="p2"]').fill(''); await page.locator('[data-ph-start="p2"]').press('Tab'); await page.waitForTimeout(300); assert.equal((await ph()).list[1].start, 180); ok('too large is limited, empty is ignored');
    await page.locator('[data-ph-start="p2"]').fill('18'); await page.locator('[data-ph-start="p2"]').press('Tab'); await page.waitForTimeout(300);
    const slide = async (v) => { await page.locator('#ph-month').evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v); await page.waitForTimeout(900); };
    await slide(34); await shot('phases-2'); assert.equal(await page.locator('.ph-time output').textContent(), '34');
    await slide(-1);
    await page.locator('[data-ph-name="p1"]').fill('<b>North</b>'); await page.locator('[data-ph-name="p1"]').press('Tab'); await page.waitForTimeout(300); assert.equal(await page.locator('.ph-row b').count(), 0); ok('a name is shown as text');
    await page.locator('[data-ph-add]').click(); await page.waitForTimeout(300); assert.equal(await page.locator('.ph-row').count(), 3); assert.equal(await page.locator('.ph-bad').count(), 1); ok('an empty phase is pointed out');
    await page.locator('[data-ph-of]').last().selectOption({ index: 2 }); await page.waitForTimeout(300);
    await page.locator('[data-ph-del]').last().click(); await page.waitForTimeout(300); assert.equal(await page.locator('.ph-row').count(), 2); assert.ok(Object.values((await ph()).of).every((v) => v !== 'p3')); ok('removing a phase keeps its buildings');
    const n = (await ph()).list.length; await page.locator('#ph-close').click(); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); assert.notEqual((await ph()).list.length, n); await page.keyboard.press('Control+y'); await page.waitForTimeout(500); assert.equal((await ph()).list.length, n); ok('undo and redo');
    await page.waitForFunction(() => /Saved/.test(document.getElementById('save')?.textContent || ''), null, { timeout: 20000 }); await page.waitForTimeout(1500);
    const kept = await ph(); await load(); assert.deepEqual(await ph(), kept); ok('saved with the project');
    // Arabic and phone
    await page.evaluate(() => window.__spacioI18n?.setLocale?.('ar')); await page.evaluate(() => document.getElementById('phases-btn').click()); await page.waitForTimeout(700); await shot('phases-ar');
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800); await shot('phases-phone');
    const over = await page.evaluate(() => { const r = document.getElementById('phases').getBoundingClientRect(); return [r.left >= -1, r.right <= innerWidth + 1, document.querySelector('.ph-body').scrollWidth <= document.querySelector('.ph-body').clientWidth + 1]; }); assert.deepEqual(over, [true, true, true]); ok('fits a phone');
    // the server refuses wrong phases
    const doc = await (await fetch(`${base}/api/projects/${c.id}`)).json(), P = structuredClone(doc.project || doc); P.alternatives[0].phases = { list: [{ id: 'a', start: 1e9, build: 1 }], of: {} };
    const bad = await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: P }) }); assert.equal(bad.status, 400); ok('wrong phases are refused by the server');
    assert.deepEqual(errors, []); console.log('Phases browser test: all checks passed');
  } finally { await b?.close(); sv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
