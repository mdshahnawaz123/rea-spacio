// Browser check of "Room layouts": pick a home on the floor plan, compare layouts, use one here, on the floor and in the building,
// undo, save it as a home type, prefer it, move types by file, keep it through saving, and see it say so when an outline changes.
// Needs Playwright: set PLAYWRIGHT_PATH. Temporary SPACIO_DATA_DIR: never touches data/.   node tests/browser_room_layouts_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8790 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_rooms_')), shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { createBuilding } = await import('./web/js/building.js');
    const p = newProject('Room layouts browser check'); p.site.plot = [[0,0],[100,0],[100,70],[0,70]]; p.site.frontEdges = [0];
    p.units.mix = { b1: { share: 40, area: 68 }, b2: { share: 60, area: 100 } };
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [Object.assign(createBuilding([[10,20],[80,20],[80,38.2],[10,38.2]], { name: 'Block', use: 'residential', floors: 5, ftf: 3.2 }), { setOut: true, soldAsDrawn: true })] }]; p.activeAlt = 'altA';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(projectJson) });
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const open = async () => {
      await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.S?.D?.masses?.length === 1 && window.__roomPanel, null, { timeout: 60000 });
      await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; });
    };
    const chosen = () => page.evaluate(() => window.S.D.masses[0].floorData.map((f) => f.layout.units.filter((u) => u.roomPlan).length));
    const cards = () => page.waitForSelector('#rp-options .rp-card', { timeout: 30000 });
    await open();
    check((await chosen()).every((n) => n === 0), 'nothing is chosen in a project that never used this');

    // Inside view: click a home, then open its layouts
    await page.evaluate(() => { window.toggle3dFloorplateCutaway(true); window.sceneView('top'); });
    await page.waitForSelector('#cutRooms');
    await page.waitForTimeout(900);
    await page.click('#cutRooms');
    await cards();
    const homes = await page.$$eval('#rp-floor [data-home]', (g) => g.map((x) => [x.dataset.home, x.getAttribute('aria-label')]));
    check(homes.length > 4 && homes.every((h) => /(Bed|Studio), [\d.]+ m², home \d+/.test(h[1])), 'homes on the floor plan: ' + JSON.stringify(homes.slice(0, 3)));
    // a home with identical ones: by keyboard on the floor plan
    const id = await page.evaluate(async () => { const c = await import('./js/room-choice.js'), x = window.S.D.masses[0], L = x.floorData[1].layout; return L.units.filter((u) => u.type === 'b2').map((u) => [u.id, c.sameHomes(x.floorData, 1, u, 'floor').length, c.layoutOptions(L, u).length]).sort((a, b) => (b[2] >= 3) - (a[2] >= 3) || b[1] - a[1])[0]; });
    check(id[1] > 1 && id[2] >= 3, 'a 2 bedroom home with identical ones and at least 3 layouts: ' + JSON.stringify(id));
    await page.selectOption('#rp-level', '1');
    await cards();
    await page.focus(`#rp-floor [data-home="${id[0]}"]`); await page.keyboard.press('Enter');
    await page.waitForFunction((h) => document.querySelector(`#rp-floor .home.on`)?.dataset.home === String(h) && document.querySelector('#rp-options .rp-card'), id[0], { timeout: 30000 });
    check(await page.evaluate((h) => window.S.scope?.kind === 'space' && window.S.scope.key === String(h), id[0]), 'the home is picked in the 3D floor too');
    const list = await page.$$eval('.rp-card', (c) => c.map((x) => ({ name: x.querySelector('b').textContent, score: x.querySelector('.rp-score').textContent, why: x.querySelectorAll('.rp-why > span').length, pic: x.querySelectorAll('svg path').length })));
    check(list.length >= 3 && list.length <= 6 && list[0].name === 'Automatic' && list.every((x) => /^\d+ of 100$/.test(x.score) && x.why === 5 && x.pic > 15), 'layouts with scores and reasons: ' + JSON.stringify(list));
    await page.screenshot({ path: path.join(shots, 'rooms_desktop.png') });

    // use one on the identical homes of this floor, undo, then in the building
    await page.click('.rp-card:nth-child(2)');
    await page.check('#rp-scope input[value=floor]');
    await page.click('#rp-use');
    await page.waitForFunction(() => window.S.D.roomChoices?.chosen > 0);
    let n = await chosen();
    check(n[1] === id[1] && n[2] === 0, 'only this floor: ' + n);
    await cards();
    check((await page.textContent('.rp-card:nth-child(2)')).includes('In use'), 'the layout is marked as in use');
    await page.keyboard.press('Control+z');
    check((await chosen()).every((v) => v === 0), 'undo takes the choice back');
    await cards();
    await page.click('.rp-card:nth-child(2)');
    await page.check('#rp-scope input[value=building]');
    await page.click('#rp-use');
    await page.waitForFunction(() => window.S.D.roomChoices?.chosen > 0);
    n = await chosen();
    check(n[1] === id[1] && n[4] === id[1], 'every floor: ' + n);
    await cards();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, 'rooms_used.png') });

    // keep it as a home type, prefer it, and move it by file
    await page.click('.rp-card:nth-child(2)');
    await page.click('#rp-keep');
    await page.fill('#rp-name', 'Corner <b>two</b>');
    await page.click('#rp-save [data-act=save]');
    await page.waitForFunction(() => window.S.project.homeTypes?.length === 1);
    check(await page.evaluate(() => !/[<>]/.test(window.S.project.homeTypes[0].name)), 'the name holds no markup');
    await cards();
    check((await page.$$eval('.rp-now', (x) => x.map((y) => y.textContent))).includes('My home type'), 'the saved type is offered next to the others');
    await page.check('.rp-type [data-act=prefer]');
    await page.waitForFunction(() => window.S.project.homeTypes[0].on === true);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#rp-types [data-act=export]')]);
    const saved = path.join(dataDir, 'types.json'); await file.saveAs(saved);
    check(JSON.parse(fs.readFileSync(saved, 'utf8')).types.length === 1, 'types file');
    await page.click('.rp-type [data-act=remove]');
    await page.waitForFunction(() => !window.S.project.homeTypes);
    await page.setInputFiles('#rp-file', saved);
    await page.waitForFunction(() => window.S.project.homeTypes?.length === 1 && !window.S.project.homeTypes[0].on);
    fs.writeFileSync(path.join(dataDir, 'bad.json'), '{"types":[1]}');
    await page.setInputFiles('#rp-file', path.join(dataDir, 'bad.json'));
    await page.waitForFunction(() => /not a home types file/.test(document.querySelector('.toast')?.textContent || ''));

    // it is saved with the project and still there after loading again
    let kept = null;
    for (let i = 0; i < 60 && !kept; i++) { const p = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data).project; if (p.homeTypes?.length && p.alternatives[0].masses[0].roomPlans?.length) kept = p; else await page.waitForTimeout(250); }
    check(kept, 'choices and types are in the saved project');
    check(JSON.stringify(kept.alternatives[0].masses[0].roomPlans).length < 2500, 'a choice is small');
    await open();
    check(JSON.stringify(await chosen()) === JSON.stringify(n), 'the same homes after loading again');

    // the outline changes: automatic again, and it says so; undo brings the choice back
    await page.evaluate(() => { window.pushUndo?.(); const m = window.S.project.alternatives[0].masses[0]; m.shapes = [{ outer: [[10, 20], [77, 20], [77, 37.4], [10, 37.4]], holes: [] }]; window.commit(); });
    await page.waitForFunction(() => window.S.D.roomChoices?.lost.length === 1);
    check(/Back to the automatic layout/.test(await page.textContent('.toast')), 'the change is announced');
    check(await page.evaluate(() => window.S.D.checks.some((c) => c.rule === 'Chosen room layouts' && c.status === 'fail')), 'and in the checks');
    await page.evaluate(() => window.__roomPanel.open()); await cards();
    await page.click('[data-act=forget]');
    await page.waitForFunction(() => !window.S.project.alternatives[0].masses[0].roomPlans);

    // phone, and Arabic
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    const box = await page.evaluate(() => { const r = document.getElementById('room-panel').getBoundingClientRect(); return { l: r.left, r: r.right, wide: document.getElementById('room-panel').scrollWidth - document.getElementById('room-panel').clientWidth, small: [...document.querySelectorAll('#room-panel .rp-btn, #rp-close')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 39).length }; });
    check(box.l >= 0 && box.r <= 390 && box.wide <= 1 && !box.small, 'fits a phone: ' + JSON.stringify(box));
    await page.screenshot({ path: path.join(shots, 'rooms_phone.png') });
    await page.evaluate(() => { document.getElementById('rp-options').scrollIntoView(); });
    await page.screenshot({ path: path.join(shots, 'rooms_phone_cards.png') });
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.evaluate(() => document.getElementById('spacio-lang-toggle').click());
    await page.waitForFunction(() => /توزيع الغرف/.test(document.getElementById('rp-title')?.textContent || '') && document.querySelector('.rp-card'), null, { timeout: 15000 });
    const latin = await page.evaluate(() => [...document.querySelectorAll('#room-panel h2, #room-panel h3, #room-panel button, #room-panel legend, #room-panel p, #room-panel .rp-why span')].map((n) => n.textContent.trim()).filter((t) => /[A-Za-z]{3}/.test(t)));
    check(latin.length === 0, 'all words of the panel are in Arabic: ' + latin.slice(0, 5).join(' | '));
    await page.screenshot({ path: path.join(shots, 'rooms_arabic.png') });
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.getElementById('room-panel').hidden), 'Escape closes the panel');
    check(errors.length === 0, 'page errors: ' + errors.join(' | '));
    console.log('room layouts browser: ok');
  } finally { await browser?.close(); server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
