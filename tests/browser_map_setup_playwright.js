// Setting up a real site on the map, and the street map under the model. Map pictures and the address search are answered here, not online.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || process.cwd()] }));
const root = path.join(__dirname, '..'), port = 9470 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'map_'));
const LIVE = process.env.SPACIO_LIVE_MAP === '1', PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const ok = (n) => console.log('  ok', n);
(async () => {
  const sv = spawn('python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id;
    const c = await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await b.newPage({ viewport: size }), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
      let tiles = 'ok', places = 2;
      if (!LIVE) await page.route('https://tile.openstreetmap.org/**', (r) => (tiles === 'ok' ? r.fulfill({ body: PNG, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }) : r.abort()));
      await page.route('**/api/geocode**', (r) => (places < 0 ? r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"off"}' }) : r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ name: 'First place, Dubai', lat: 25.1, lon: 55.2 }, { name: 'Second place, Dubai', lat: 25.0805, lon: 55.1403 }].slice(0, places)) })));
      for (const u of ['overpass', 'elevation']) await page.route(`**/api/${u}**`, (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"off"}' }));
      await page.goto(`${base}/app.html?p=${c.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await page.waitForTimeout(1200);
      await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
      const toast = () => page.evaluate(() => [...document.querySelectorAll('.toast, #toast')].map((t) => t.textContent).join(' | '));
      const find = async (q) => { await page.evaluate((v) => { document.getElementById('top-search-input').value = v; document.getElementById('btn-top-search').click(); }, q); await page.waitForTimeout(500); };
      const wide = size.width > 600, tag = wide ? 'desktop' : 'phone';
      places = -1; await find('x'); assert.ok(!/found|located/i.test((await toast()).replace(/find/gi, '')), 'a failed search never says found: ' + await toast());
      places = 0; await find('nowhere'); assert.match(await toast(), /No place found/);
      ok(`${tag}: a failed or empty address search says so`);
      places = 2; await find('Dubai');
      assert.equal(await page.locator('[name="gmapPlace"]').count(), 2); await page.locator('[name="gmapPlace"]').nth(1).check(); await page.locator('.modal .btn.primary').click(); await page.waitForTimeout(900);
      const at = await page.evaluate(() => { const c = S.map.map.getCenter(); return [c.lat, c.lng, S.project.site.address]; });
      assert.ok(Math.abs(at[0] - 25.0805) < 1e-3 && Math.abs(at[1] - 55.1403) < 1e-3 && /Second/.test(at[2]), JSON.stringify(at)); ok(`${tag}: the chosen address opens the map there`);
      const hidden = await page.evaluate(() => [...document.querySelectorAll('.maptools button, .leaflet-control-zoom a')].filter((x) => x.offsetParent).filter((x) => { const r = x.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !x.contains(e); }).map((x) => x.textContent.trim()));
      if (process.env.SPACIO_SHOTS) await page.screenshot({ path: `${process.env.SPACIO_SHOTS}/map-${tag}.png` });
      assert.deepEqual(hidden, [], `map buttons covered by something else: ${JSON.stringify(hidden)}`); ok(`${tag}: every map button can be pressed`);
      if (wide) {
        await page.locator('.maptools [data-a="draw"]').click();
        for (const [x, y] of [[600, 350], [800, 350], [800, 500], [600, 500]]) { await page.mouse.click(x, y); await page.waitForTimeout(350); }
        await page.locator('.maptools [data-a="finish"]').click(); await page.locator('.modal-bg .btn.primary').click(); /* Replace: the sample has designs */ await page.waitForTimeout(2500);
        const s = await page.evaluate(() => ({ n: S.project.site.plot.length, o: S.project.site.origin })); assert.equal(s.n, 4); assert.ok(Math.abs(s.o.lat - 25.08) < 0.01); ok('a plot drawn on the map becomes the site');
        await page.locator('.maptools [data-a="close"]').click(); await page.waitForTimeout(400);
        const under = () => page.evaluate(() => { const g = window.scene?.groundMap ?? S.scene?.groundMap; return { on: document.getElementById('gmap-under').getAttribute('aria-pressed'), credit: (() => { const e = document.getElementById('gmap-credit'), r = e.getBoundingClientRect(); return r.width > 40 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; })() }; });
        const press = async () => { await page.evaluate(() => { document.getElementById('gmap-under').click(); }); await page.waitForTimeout(LIVE ? 6000 : 1500); };
        assert.deepEqual(await under(), { on: 'true', credit: true }, 'after drawing, the street map is on by itself'); const hash = await page.evaluate(() => S.hash); await press(); assert.deepEqual(await under(), { on: 'false', credit: false }); await press(); assert.deepEqual(await under(), { on: 'true', credit: true }); assert.equal(await page.evaluate(() => S.hash), hash, 'only a view: studies stay valid');
        if (process.env.SPACIO_SHOTS) await page.screenshot({ path: `${process.env.SPACIO_SHOTS}/map-under.png` });
        await press(); assert.deepEqual(await under(), { on: 'false', credit: false }); ok('street map under the model: on with its source shown, and off');
        if (!LIVE) { tiles = "off"; await page.evaluate(() => { S.project.site.origin.lat += 0.2; }); await page.evaluate(() => document.getElementById('gmap-under').click()); await page.waitForFunction(() => [...document.querySelectorAll('.toast, #toast')].some((t) => /could not be loaded/.test(t.textContent)), null, { timeout: 10000 }); await page.waitForTimeout(1500); assert.equal((await under()).on, 'false'); ok('no internet: says so and stays off'); }
        await page.evaluate(() => { S.project.site.origin = null; }); await press(); assert.equal((await under()).on, 'false'); await page.click('#site-place [data-sp="cancel"]'); ok('a plot without a map position is asked for its place');
        await page.evaluate(() => document.getElementById('btool-terrain').click()); await page.click('.modal-bg .btn.primary'); await page.waitForTimeout(500); const t1 = await page.evaluate(() => !!S.project.site.terrain);
        await page.keyboard.press('Control+z'); await page.waitForTimeout(500); assert.notEqual(await page.evaluate(() => !!S.project.site.terrain), t1); ok('the sample slope can be undone');
        for (const k of ['dock-btn-chatbot', 'btn-top-ai']) assert.equal(await page.evaluate((i) => getComputedStyle(document.getElementById(i)).display, k), 'none', k); ok('AI chat is not offered while AI is off');
      }
      assert.deepEqual(errors, []); await page.close();
    }
    console.log('Map setup browser test: all checks passed');
  } finally { await b?.close(); sv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
