// Streets as a user makes them: choose a type, click its line, Enter; change type, strips, trees and sides; drag and add points;
// split by a click; open a street by clicking it; undo, saving, Arabic and a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9040 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_streets_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };
(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [], page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js'), { defaultFacade } = await import('/js/facade-system.js'), p = newProject('Streets'); p.site.plot = [[0, 0], [160, 0], [160, 110], [0, 110]]; p.site.frontEdges = [0];
      const m = (id, x, y, w, d, floors) => { const q = { id, name: id, use: 'residential', base: 0, floors, ftf: 3.4, shapes: [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }] }; q.facade = defaultFacade(q); return q; };
      p.alternatives = [{ id: 'a', name: 'A', masses: [m('one', 10, 10, 50, 18, 5), m('two', 90, 84, 55, 18, 4), m('three', 108, 8, 42, 18, 6)] }]; p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const load = async (pg) => { await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await pg.waitForFunction(() => window.S?.D?.masses?.length && window.__streets, null, { timeout: 90000 }); await pg.waitForTimeout(800); await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    await load(page); const wait = (ms = 450) => page.waitForTimeout(ms), shot = (n, pg = page) => pg.screenshot({ path: path.join(shots, `streets_${n}.png`) });
    const px = (x, y, pg = page) => pg.evaluate(([X, Y]) => { const r = document.querySelector('#vp canvas').getBoundingClientRect(), v = S.scene.cam.position.clone().set(X, 0, -Y).project(S.scene.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]);
    const streets = () => page.evaluate(() => structuredClone(alt().streets || [])), figs = () => page.evaluate(() => S.D.landscape.streets), undo = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await wait(600); };

    await page.click('#btn-all-tools'); await page.click('#btool-roads'); check(await page.locator('#streets-panel').isVisible(), 'the panel opens'); check(await page.locator('.st-types button').count() === 7, 'seven types'); await shot('types');
    await page.click('#st-t-homes'); await wait(700); check(/Enter to finish/.test(await page.textContent('#streets-panel')), 'says how to draw');
    for (const p of [[6, 46], [60, 48], [92, 62], [154, 60]]) { await page.mouse.click(...(await px(...p))); await wait(120); } await page.evaluate(() => document.getElementById('vp').focus()); await page.keyboard.press('Enter'); await wait(1200);
    let l = await streets(), f = await figs(); check(l.length === 1 && l[0].points.length === 4 && l[0].type === 'homes', 'a street with four points: ' + JSON.stringify(l)); check(f[0].length > 145 && f[0].length < 165 && f[0].trees > 20 && f[0].bays > 30 && f[0].building < 1, JSON.stringify(f)); check(await page.evaluate(() => S.tool) === 'select', 'back to select');
    await page.evaluate(() => { S.scene.orbit.th = 0.6; S.scene.orbit.ph = 0.95; S.scene.orbit.r *= 0.72; S.scene.place(); }); await wait(); await shot('drawn');
    // strips, trees, sides, type
    await page.fill('#st-w-0', '4'); await page.keyboard.press('Tab'); await wait(700); check((await streets())[0].bands[0].w === 4, 'a wider walkway'); await page.click('#st-flip'); await wait(700); check((await streets())[0].bands.at(-1).w === 4, 'sides swapped');
    await page.selectOption('#st-tree', 'date_palm'); await wait(700); check((await streets())[0].bands.filter((b) => b.kind === 'plant').every((b) => b.species === 'date_palm'), 'palms'); await page.fill('#st-w-1', '99'); await page.keyboard.press('Tab'); await wait(500); check((await streets())[0].bands[1].w < 30, 'an impossible width is refused');
    await page.click('#st-add'); await wait(600); const n = (await streets())[0].bands.length; await page.click(`#st-rm-${n - 1}`); await wait(600); check((await streets())[0].bands.length === n - 1, 'a strip added and removed');
    await page.click('#st-more summary'); await page.click('#st-t-shops'); await wait(800); check((await streets())[0].type === 'shops', 'another type'); await undo(); check((await streets())[0].type === 'homes', 'undo');
    // points in the view
    await page.evaluate(() => window.sceneView('top')); await wait(900); let a = await px(60, 48), b = await px(60, 42); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 3 }); await page.mouse.move(...b, { steps: 3 }); await page.mouse.up(); await wait(900); check(Math.abs((await streets())[0].points[1][1] - 42) < 1.2, 'a point dragged: ' + JSON.stringify((await streets())[0].points));
    const dot = await page.evaluate(() => { const h = S.scene.gHandles.children.find((o) => o.userData.h.kind === 'streetmid' && o.userData.h.i === 2).position; return [h.x, -h.z]; }); a = await px(...dot); await page.mouse.click(...a); await wait(800); check((await streets())[0].points.length === 5, 'a point added'); await undo(); check((await streets())[0].points.length === 4, 'undone');
    // split by a click, then a type of its own
    await page.click('#st-split'); await wait(200); await page.mouse.click(...(await px(124, 62))); await wait(1000); l = await streets(); check(l.length === 2, 'two streets'); await page.click('#st-more summary').catch(() => {}); if (!(await page.locator('#st-t-sikka').isVisible())) await page.click('#st-more summary'); await page.click('#st-t-sikka'); await wait(900); l = await streets(); check(l[0].type === 'homes' && l[1].type === 'sikka', 'each with its own type');
    await page.evaluate(() => { S.scene.orbit.th = 0.6; S.scene.orbit.ph = 0.95; S.scene.orbit.r *= 0.72; S.scene.place(); }); await wait(); await shot('split');
    // click a street to open it, a building to leave it
    await page.click('#st-close'); check(await page.evaluate(() => S.scene.streetEdit) === null, 'no dots when closed'); await page.evaluate(() => window.sceneView('top')); await wait(900); await page.mouse.click(...(await px(30, 45))); await wait(700); check(await page.locator('#st-name').isVisible() && await page.evaluate(() => window.__streets.selected()) === l[0].id, 'a click opens the street');
    await page.fill('#st-name', 'Ghaf Street'); await page.keyboard.press('Tab'); await wait(600); check((await streets())[0].name === 'Ghaf Street', 'a name'); await page.mouse.click(...(await px(35, 19))); await wait(600); check(await page.evaluate(() => S.sel === 'one' && window.__streets.selected() === null), 'a building takes over');
    await page.waitForFunction(() => !S.dirty && !S.saving, null, { timeout: 20000 }); await page.waitForTimeout(800); const saved = await page.evaluate(async (k) => (await (await fetch(`/api/projects/${k}`)).json()).project.alternatives[0].streets.map((s) => s.type), id); check(saved.join() === 'homes,sikka', 'saved: ' + saved);
    const refused = await page.evaluate(async (k) => { const d = await (await fetch(`/api/projects/${k}`)).json(); d.project.alternatives[0].streets[0].bands[0].w = 1e9; return (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: d.project }) })).status; }, id); check(refused === 400, 'the server refuses bad streets: ' + refused);
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); }); await wait(700); await page.evaluate(() => window.__streets.pick(alt().streets[1].id)); await wait(500); const latin = await page.$eval('#streets-panel', (e) => e.innerText.replace(/Alt/g, '').match(/[A-Za-z]{2,}/g)); check(!latin, 'Arabic: ' + latin); await shot('arabic'); await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); phone.on('pageerror', (e) => errors.push('phone: ' + e.message)); await load(phone); await phone.evaluate(() => window.__streets.pick(alt().streets[0].id)); await phone.waitForTimeout(600);
    const r = await phone.evaluate(() => { const b = document.getElementById('streets-panel').getBoundingClientRect(), q = document.querySelector('.st-body'); return [b.left, b.right, b.height, q.scrollWidth - q.clientWidth]; }); check(r[0] >= 0 && r[1] <= 390.5 && r[2] <= 400 && r[3] <= 0, 'fits a phone: ' + r); await shot('phone', phone);
    check(!errors.length, 'page errors: ' + errors.join(' | ')); console.log('browser streets: all checks passed');
  } finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
