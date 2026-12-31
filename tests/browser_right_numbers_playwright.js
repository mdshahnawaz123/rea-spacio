// Right numbers: report on the open design with whole pictures, assumed limits, shop price, fabric per design, study results that
// stay, the reason of a red dot, and the basement line with its outline.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const root = path.join(__dirname, '..'), { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9330 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'num_')), shots = process.env.SPACIO_SHOTS || dir;
const ok = (n) => console.log('  ok', n), box = (x, y, w, d) => [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }];
(async () => {
  const sv = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const m = (id, name, use, floors, ftf, bs, shapes) => ({ id, name, use, floors, ftf, base: bs, shapes });
    const sample = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')), p = { ...sample, name: 'Right numbers' }; delete p.id;
    p.site = { ...p.site, plot: [[0, 0], [120, 0], [120, 90], [0, 90]], context: {} }; p.brief = { ...p.brief, max_far: 4.5, max_coverage: 50, max_height: 60, target_gfa: 20000 }; p.quickStart = undefined;
    p.alternatives = [{ id: 'aa', name: 'Shops and tower', masses: [m('p1', 'Podium', 'retail', 1, 5, 0, box(20, 20, 60, 40)), m('t1', 'Tower', 'residential', 11, 3.2, 5, box(30, 28, 36, 22))] },
      { id: 'bb', name: 'Two slabs', masses: [m('s1', 'Slab', 'residential', 8, 3.2, 0, box(15, 15, 50, 18)), m('s2', 'Slab', 'residential', 8, 3.2, 0, box(50, 25, 50, 18))] }]; p.activeAlt = 'aa';
    const c = await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const wx = { time: [], t: [], rh: [], ws: [], wd: [], ghi: [], dni: [], dhi: [] };
    for (let i = 0; i < 8760; i++) { const s = Math.max(0, Math.sin(((i % 24) - 6) / 12 * Math.PI)); wx.time.push(new Date(Date.UTC(2023, 0, 1, i)).toISOString().slice(0, 16)); wx.t.push(28 + 7 * Math.sin((i / 24 - 100) / 58)); wx.rh.push(50); wx.ws.push(3); wx.wd.push(300); wx.ghi.push(800 * s); wx.dni.push(600 * s); wx.dhi.push(150 * s); }
    await page.route('**/api/climate*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ lat: 25.2, lon: 55.27, utc_offset_s: 14400, ...wx }) }));
    const shot = (n) => page.screenshot({ path: path.join(shots, `numbers_${n}.png`) });
    await page.goto(`${base}/app.html?p=${c.id}&noguide`, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await page.waitForTimeout(800);

    // red dot of a design that is not open
    await page.evaluate(() => window.__spacioMoney.open()); await page.waitForSelector('#apAnswer', { timeout: 60000 });
    assert.equal(await page.inputValue('#apOn'), 'aa'); assert.match(await page.textContent('#apAnswer'), /Shops and tower/); ok('Money is about the design that is open');
    const text = (q) => page.textContent(q);
    assert.match(await text('#apBasement'), /Basement: \d+ levels? over the whole plot, [\d,]+ m², AED [\d.]+ M; [\d,]+ bays more than required/); assert.match(await text('#apShops'), /priced like the homes/);
    assert.match(await text('#apLimit'), /assumed|height|FAR/); assert.match(await text('#apOptions'), /is the target|land free/); await shot('money');
    const before = await text('[data-ap-opt="aa"] .ap-land'); await page.fill('[data-ap-shop]', '30000'); await page.waitForFunction((t) => document.querySelector('[data-ap-opt="aa"] .ap-land').textContent !== t, before);
    assert.match(await text('#apShops'), /AED 30,000 per m² net, their own price/); assert.ok(await page.isVisible('[data-ap-rate="sale_price"]'), 'the price of the homes stays'); ok('shops have an area and a price of their own');
    await page.selectOption('#apOn', 'bb'); assert.match(await text('#apWhy'), /Buildings overlap by [\d.]+ m² \(Slab \+ Slab \(2\)\)/); assert.match(await text('[data-ap-opt="bb"] .ap-land'), /checks not met: \d/); await shot('money_b'); ok('a land value with failed limits is marked, and overlapping buildings are named');

    // pictures show the whole building with a floor cut, the white model and a study on
    const pics = async () => page.evaluate(async () => { const r = await window.__spacioMoney.report('aa'); return { cover: r.report.pages[0].match(/href="(data:image[^"]+)"/)[1], text: r.report.pages.join(' ').replace(/data:image[^"]+/g, '').replace(/<[^>]*>/g, ' ') }; });
    const whole = await pics(); assert.match(whole.text, /Assumed, not confirmed/); assert.doesNotMatch(whole.text, /Recommended/); assert.match(whole.text, /Ground floor with shops/);
    await page.evaluate(() => { document.getElementById('overClose').click(); S.cut = 1; refresh(); document.getElementById('btn-lod-mode').click(); }); await page.waitForTimeout(500); const cutH = await page.evaluate(() => S.scene.clipH); assert.ok(cutH > 0);
    const inside = await pics(), diff = await page.evaluate(async ([x, y]) => { const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = 297; c.height = 118; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 297, 118); r(g.getImageData(0, 0, 297, 118).data); }; i.src = u; }); const [p, q] = [await load(x), await load(y)]; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 60) n++; return n / (p.length / 4); }, [whole.cover, inside.cover]);
    fs.writeFileSync(path.join(shots, 'numbers_cover.jpg'), Buffer.from(inside.cover.split(',')[1], 'base64')); assert.ok(diff < 0.02, `the cover differs in ${(100 * diff).toFixed(1)}% of its points`);
    assert.deepEqual(await page.evaluate(() => [S.scene.clipH, S.project.display.plain_model]), [cutH, true]); await page.evaluate(() => { document.getElementById('btn-lod-mode').click(); S.cut = null; S.scene.clipH = null; refresh(); }); ok('report pictures show the whole building; the view comes back as it was');

    // the reason of a red dot
    await page.hover('#alts .alt[data-id="bb"]'); await page.waitForSelector('#dot-why li', { timeout: 30000 }); assert.match(await text('#dot-why'), /Not met in Two slabs: \d+.*Slab \+ Slab \(2\)/s); await shot('dot'); await page.mouse.move(700, 500); await page.waitForSelector('#dot-why', { state: 'detached' }); ok('a red dot tells its reason');

    // the same on a touch screen, where a tap opens the design; and a report with a study overlay on
    { const c2 = await b.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true }), t = await c2.newPage(); await t.goto(`${base}/app.html?p=${c.id}&noguide`, { waitUntil: 'domcontentloaded' }); await t.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await t.waitForTimeout(800);
      const tab = t.locator('#alts .alt[data-id="bb"]'); await tab.tap(); await t.waitForSelector('#dot-why li', { timeout: 30000 }); const r = await t.locator('#dot-why').boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= 1366); await t.screenshot({ path: path.join(shots, 'numbers_tap.png') }); ok('a tap on the tab tells it too'); await c2.close(); }

    // fabric values of one design; results stay with their design
    const panel = async () => { await page.evaluate(() => { openSpacioDrawer('studio'); document.querySelector('#rail button[data-k="analyse"]').click(); }); await page.waitForTimeout(300); };
    const run = async (k) => { await page.evaluate((q) => document.querySelector(`[data-run="${q}"]`).click(), k); await page.waitForFunction((q) => S.analysis[q], k, { timeout: 60000 }); await page.waitForTimeout(700); };
    await panel(); await page.evaluate(() => { const i = document.querySelector('[data-a="month"]'); i.value = '6'; i.dispatchEvent(new Event('change')); }); await run('sun'); assert.ok(await page.evaluate(() => S.scene.overlayOn)); { const x = await pics(), still = await page.evaluate(() => S.scene.overlayOn); await page.evaluate(() => document.querySelector('[data-run="sun"]').click()); await page.waitForTimeout(400); assert.ok(!(await page.evaluate(() => S.scene.overlayOn))); const y = await pics(); fs.writeFileSync(path.join(shots, 'numbers_cover_study.jpg'), Buffer.from(x.cover.split(',')[1], 'base64')); const n = await page.evaluate(async ([a, c]) => { const px = (u) => new Promise((r) => { const i = new Image(); i.onload = () => { const q = document.createElement('canvas'); q.width = 297; q.height = 118; const g = q.getContext('2d'); g.drawImage(i, 0, 0, 297, 118); r(g.getImageData(0, 0, 297, 118).data); }; i.src = u; }); const [p, q] = [await px(a), await px(c)]; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 60) n++; return n / (p.length / 4); }, [y.cover, x.cover]); assert.ok(n < 0.02, `with a study on the cover differs in ${(100 * n).toFixed(1)}%`); assert.ok(still, 'the study is still shown afterwards'); ok('a study overlay does not reach the report'); }
    await run('energy');
    assert.equal(await page.locator('.pill.stale').count(), 0); ok('a study run right after changing the month is not out of date');
    const cool = await page.evaluate(() => S.analysis.energy.result.cooling);
    await page.evaluate(() => { const o = alt(); window.__of = (id) => S.project.alternatives.find((a) => a.id === id); document.querySelector('#alts .alt[data-id="bb"]').click(); return o.id; }); await page.waitForTimeout(700); await panel();
    await page.evaluate(() => { document.querySelector('#fabric').open = true; }); assert.match(await text('#fabricFor'), /For this design: Two slabs/); await page.locator('#fabric').scrollIntoViewIfNeeded(); await shot('fabric');
    await page.fill('[data-en="g_value"]', '0.2'); await page.press('[data-en="g_value"]', 'Tab'); await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => [__of('bb').energy, __of('aa').energy ?? null, S.project.energy?.g_value === 0.2]), [{ g_value: 0.2 }, null, false]);
    await page.evaluate(() => window.undo ? window.undo() : document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await page.waitForTimeout(400); assert.equal(await page.evaluate(() => __of('bb').energy?.g_value ?? null), null); ok('fabric values change one design only, and undo works');
    await page.evaluate(() => document.querySelector('#alts .alt[data-id="aa"]').click()); await page.waitForTimeout(700); await panel();
    assert.equal(await page.evaluate(() => S.analysis.energy.result.cooling), cool); assert.equal(await page.locator('.pill.stale').count(), 0); assert.ok(await page.locator('#left .pill.ok').count() >= 2); ok('switching to another design and back keeps the results, still up to date');

    // the basement outline from Money
    await page.evaluate(() => { closeAllSpacioDrawers(); window.__spacioMoney.open(); }); await page.waitForSelector('#apOutline', { timeout: 60000 }); await page.click('#apOutline'); await page.waitForSelector('#parkingMode'); assert.equal(await page.inputValue('#parkingMode'), 'basement'); ok('Money leads to the basement outline');
    // a phone
    await page.evaluate(() => closeAllSpacioDrawers()); await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => window.__spacioMoney.open()); await page.waitForSelector('#apAnswer'); await page.waitForTimeout(500);
    const wide = await page.evaluate(() => { const x = document.querySelector('#apBody'); return x.scrollWidth - x.clientWidth; }); assert.ok(wide <= 1, `scrolls ${wide} px sideways`); await shot('phone'); await page.locator('#apOptions').scrollIntoViewIfNeeded(); await shot('phone2'); ok('390 px: nothing is cut off');
    assert.deepEqual(errors, []); console.log('Right numbers browser test: all checks passed');
  } finally { await b?.close(); sv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
