// The Terrace tool as a user works with it: hover shows the floors, a drag shows the result and the figures live and applies
// on release, arrow keys change the floors, Tab and a click open the box for typing, Escape drops it, undo, and a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8985 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_terrace_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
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
      const { newProject } = await import('/js/model.js'), { defaultFacade } = await import('/js/facade-system.js'), p = newProject('Terrace'); p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]]; p.site.frontEdges = [0];
      const m = { id: 'bar', name: 'bar', use: 'residential', base: 0, floors: 6, ftf: 3.4, shapes: [{ outer: [[20, 20], [66, 20], [66, 46], [20, 46]], holes: [] }] }; m.facade = defaultFacade(m); p.alternatives = [{ id: 'a', name: 'A', masses: [m] }]; p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const load = async (pg) => { await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await pg.waitForFunction(() => window.S?.D?.masses?.length && window.__shapeEdit, null, { timeout: 90000 }); await pg.waitForTimeout(800); await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    await load(page); await page.evaluate(() => { S.scene.orbit.th = 0.45; S.scene.orbit.ph = 0.85; S.scene.orbit.r *= 0.75; S.scene.place(); }); await page.waitForTimeout(400);
    const px = (x, y, h, pg = page) => pg.evaluate(([X, Y, Z]) => { const r = document.querySelector('#vp canvas').getBoundingClientRect(), v = S.scene.cam.position.clone().set(X, Z, -Y).project(S.scene.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, h]);
    const parts = (pg = page) => pg.evaluate(async () => { const P = await import('/js/poly.js'); return JSON.stringify(alt().masses.map((m) => [m.base, m.floors, Math.round(P.regionArea(m.shapes) * 10) / 10]).sort((a, b) => a[0] - b[0])); }), state = () => page.evaluate(() => window.__shapeEdit.terrace.state()), text = () => page.textContent('#terrace-box'), shot = (n, pg = page) => pg.screenshot({ path: path.join(shots, `terrace_${n}.png`) }), wait = (ms = 400) => page.waitForTimeout(ms);
    const undo = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await wait(500); }, whole = await parts(), undos = () => page.evaluate(() => S.undo.length);
    const onWall = (k) => px(43, 20, 3.4 * k + 1.7);

    await page.click('#btn-all-tools'); await page.click('#btool-terrace'); check(await page.getAttribute('#btool-terrace', 'aria-pressed') === 'true', 'the tool is on'); check(/Point at the floor/.test(await page.textContent('#face-range')), 'and says what to do');
    let a = await onWall(5), b = await px(43, 26.5, 3.4 * 5 + 1.7); await page.mouse.move(a[0] - 3, a[1]); await page.mouse.move(...a); await wait(); check((await state()).from === 5, 'the top floor is marked under the pointer'); await shot('hover');
    // drag the top floor 6.5 m in: figures while it moves, nothing changed yet
    let u = await undos(); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(...b, { steps: 5 }); await wait(); let s = await state(); near(s.depth, -6.5, 0.51, 'depth'); near(s.plan.terrace, 46 * -s.depth, 0.1, 'terrace area');
    check(await parts() === whole && await undos() === u, 'nothing changes while it moves'); check(/Set back.*Top floors.*Terrace.*Floor area/s.test(await text()), await text()); await shot('drag');
    await page.keyboard.press('ArrowDown'); await wait(200); check((await state()).from === 4, 'arrow down takes one more floor'); await page.keyboard.press('ArrowUp');
    await page.mouse.up(); await wait(900); const depth = -s.depth; check(await parts() === JSON.stringify([[0, 5, 1196], [17, 1, Math.round(46 * (26 - depth) * 10) / 10]]), 'applied: ' + await parts()); check(await undos() === u + 1, 'one undo step'); check(await page.locator('#terrace-box').isHidden(), 'the box goes away'); await shot('done');
    await undo(); check(await parts() === whole, 'undone');
    // Tab while dragging: exact numbers
    a = await onWall(4); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(a[0], a[1] - 25, { steps: 5 }); await page.keyboard.press('Tab'); await page.mouse.up(); check(await page.evaluate(() => document.activeElement.id) === 'tb-depth', 'Tab goes to the depth');
    await page.fill('#tb-depth', '3.25'); await page.fill('#tb-floors', '3'); await wait(200); s = await state(); check(s.depth === -3.25 && s.from === 3, 'typed values'); await shot('typed'); await page.keyboard.press('Enter'); await wait(900); check(await parts() === JSON.stringify([[0, 3, 1196], [10.2, 3, 1046.5]]), 'exact: ' + await parts()); await undo();
    // a click, outwards, a depth that cannot be, Escape
    a = await onWall(4); await page.mouse.click(...a); await wait(200); await page.click('#tb-out'); await page.fill('#tb-depth', '1.5'); await wait(200); check(/Overhang\s*69/.test(await text()), await text()); await page.click('#tb-apply'); await wait(900); check(await parts() === JSON.stringify([[0, 4, 1196], [13.6, 2, 1265]]), 'reaches out: ' + await parts()); await undo();
    await page.mouse.click(...(await onWall(4))); await page.fill('#tb-depth', '30'); await wait(200); check(/cannot be pushed that far/.test(await text()) && await page.isDisabled('#tb-apply'), 'says why it cannot'); await page.keyboard.press('Escape'); await wait(200); check(await page.locator('#terrace-box').isHidden() && await parts() === whole, 'Escape leaves all as it was');
    const hidden = await page.evaluate(() => S.scene.massParts.get('bar').some((o) => o.visible)); check(hidden, 'the building is shown again');
    // a second step on the part above, and back to normal clicks
    await page.mouse.click(...(await onWall(3))); await page.fill('#tb-depth', '3'); await page.keyboard.press('Enter'); await wait(900); const up = await px(43, 23, 3.4 * 5 + 1.7); await page.mouse.click(...up); await wait(200); await page.fill('#tb-depth', '4'); await page.keyboard.press('Enter'); await wait(900);
    check(await parts() === JSON.stringify([[0, 3, 1196], [10.2, 2, 1058], [17, 1, 874]]), 'two steps: ' + await parts()); await shot('two');
    await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); check(await page.getAttribute('#btool-terrace', 'aria-pressed') === 'false', 'Escape ends the tool');
    await page.click('#btn-all-tools'); await page.click('#btool-pushpull'); await page.click('#btn-all-tools'); await page.click('#btool-terrace'); check(!(await page.evaluate(() => S.scene.facesMode)), 'one tool at a time');
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); }); await wait(700); await page.mouse.click(...(await px(43, 20, 5))); await wait(300); check(!/[A-Za-z]{3}/.test(await text()), 'Arabic: ' + await text()); await shot('arabic'); await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });
    await page.waitForFunction(() => !S.dirty && !S.saving, null, { timeout: 20000 });

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); phone.on('pageerror', (e) => errors.push('phone: ' + e.message)); await load(phone); await phone.evaluate(() => window.__shapeEdit.terraceOn()); await phone.waitForTimeout(400);
    await phone.touchscreen.tap(...(await px(43, 20, 5, phone))); await phone.waitForTimeout(500); const r = await phone.locator('#terrace-box').boundingBox(); check(r && r.x >= 0 && r.x + r.width <= 390 && r.y + r.height <= 844, 'the box fits a phone'); await shot('phone', phone);
    check(!errors.length, 'page errors: ' + errors.join(' | ')); console.log('browser terrace: all checks passed');
  } finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
