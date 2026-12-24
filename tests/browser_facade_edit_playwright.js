// The Facade panel as a user works with it: a system in one click, one wall, some floors, a facing, sliders with a live view and
// one undo step, a window clicked in 3D and copied, a changed bay that leaves windows without a place, the glass table, earlier
// settings that are named first, keyboard only, saving, Arabic layout and a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8990 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_facade_')), shots = process.env.SPACIO_SHOTS || dataDir;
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
      const { newProject } = await import('/js/model.js'), p = newProject('Facade edit'); p.site.plot = [[0, 0], [150, 0], [150, 90], [0, 90]]; p.site.frontEdges = [0];
      const block = (id, use, x, y, w, d, floors, ftf, more = {}) => ({ id, name: id, use, base: 0, floors, ftf, shapes: [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }], ...more });
      p.alternatives = [{ id: 'a', name: 'A', masses: [block('homes', 'residential', 12, 20, 48, 18, 6, 3.4), block('work', 'office', 80, 20, 40, 26, 7, 4), block('old', 'residential', 20, 60, 30, 16, 3, 3.4, { details: { windows: true, balconies: true } })] }]; p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const load = async (pg) => { await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await pg.waitForFunction(() => window.S?.D?.masses?.length >= 3 && window.__shapeEdit, null, { timeout: 90000 }); await pg.waitForTimeout(700); await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    await load(page);
    const px = (x, y, h, pg = page) => pg.evaluate(([X, Y, Z]) => { const r = document.querySelector('#vp canvas').getBoundingClientRect(), v = S.scene.cam.position.clone().set(X, Z, -Y).project(S.scene.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, h]);
    const F = (k, pg = page) => pg.evaluate((q) => structuredClone(alt().masses.find((m) => m.id === q).facade ?? null), k), undos = () => page.evaluate(() => S.undo.length), state = () => page.evaluate(() => window.__shapeEdit.facade.state()), wait = (ms = 350) => page.waitForTimeout(ms);
    const click3 = async (x, y, h) => { await page.mouse.click(...(await px(x, y, h))); await wait(); }, shot = (n, pg = page) => pg.screenshot({ path: path.join(shots, `facade_${n}.png`) });
    const slide = (sel, values, end = true) => page.$eval(sel, (e, [v, z]) => { for (const x of v) { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); } if (z) e.dispatchEvent(new Event('change', { bubbles: true })); }, [values, end]);
    await page.evaluate(() => { S.scene.orbit.th = 0.35; S.scene.orbit.ph = 1.05; S.scene.place(); }); await wait();

    // from the edit bar: homes first, one click applies, the panel stands beside the building
    await page.evaluate(() => window.selectBuilding('homes')); await wait(); await page.click('#tool-facade'); await wait(600);
    check(await page.getAttribute('#tool-facade', 'aria-pressed') === 'true', 'the button shows that the panel is open'); check(await page.locator('.fe-card').first().getAttribute('data-system') === 'french', 'systems for homes come first');
    check(!(await page.locator('[data-system=unitised]').count()), 'office systems wait under More'); await page.click('#fe-more'); check(await page.locator('[data-system=unitised]').count() === 1, 'More shows the others');
    // a full screen such as Money covers the view: the panel and the wall bar do not stand on it, and come back after it
    const seen = () => page.evaluate(() => ['#facade-panel', '#face-range'].map((q) => getComputedStyle(document.querySelector(q)).display !== 'none'));
    await page.evaluate(() => { const o = document.createElement('div'); o.id = 'over'; document.body.append(o); }); check((await seen()).every((v) => !v), 'nothing stands on a full screen'); await page.evaluate(() => document.getElementById('over').remove()); check((await seen())[0], 'the panel is back');
    const clear = await page.evaluate(() => { const b = document.getElementById('facade-panel').getBoundingClientRect(), m = alt().masses.find((q) => q.id === 'homes'), xs = m.shapes[0].outer.flatMap((p) => [0, 20.4].map((h) => S.scene.toScreen(p[0], p[1], h)[0])); return Math.max(...xs) <= b.left + 1; }); check(clear, 'the panel does not cover the building');
    let u = await undos(); await page.click('[data-system=punched]'); await wait(700); check((await F('homes')).spec.system === 'punched' && await undos() === u + 1, 'one click, one undo step'); await shot('system');
    // a slider moves: the view follows at once, one undo step at the end, the share reached is said
    await page.click('#fe-tab-settings'); u = await undos(); await slide('#fe-glass-r', [40, 50, 58], false); await wait(200); check((await F('homes')).spec.glass === 58, 'live while it moves'); check(await undos() === u, 'no undo step yet');
    await slide('#fe-glass-r', [60, 90]); await wait(700); check(await undos() === u + 1, 'one step for the whole move'); check(/Reached: \d\d%.*keep it lower/.test(await page.textContent('#fe-reach')), 'says what is reached: ' + await page.textContent('#fe-reach'));
    await page.focus('#fe-glass-r'); await page.keyboard.press('Control+z'); await wait(500); check((await F('homes')).spec.glass == null, 'undo goes back to before the move'); check((await state()).open, 'and the panel stays');
    await page.fill('#fe-bay', '3'); await page.keyboard.press('Enter'); await page.locator('#fe-bay').blur(); await wait(500); check((await F('homes')).spec.bay === 3, 'exact number');
    // a wall clicked in the view, then only some floors of it
    await click3(36, 20, 9); check((await state()).target.where === 'wall' && (await state()).target.wall === 0, 'a click chooses the wall'); await page.click('#fe-tab-system'); await page.click('[data-system=bands]'); await wait(600); check((await F('homes')).walls[0].spec.system === 'bands', 'on this wall only');
    await page.selectOption('#fe-where', 'floors'); await page.fill('#fe-from', '5'); await page.dispatchEvent('#fe-from', 'change'); await page.fill('#fe-through', '6'); await page.dispatchEvent('#fe-through', 'change'); await page.click('#fe-more').catch(() => {}); await page.click('[data-system=windowwall]'); await wait(600);
    check(JSON.stringify((await F('homes')).walls[1]) === JSON.stringify({ wall: 0, from: 4, through: 5, spec: { system: 'windowwall' } }), 'this wall on floors 5 and 6'); check(await page.locator('.fe-chip').count() === 2, 'both places are listed'); await shot('places');
    await page.locator('.fe-chip [data-fe=drop]').nth(1).click(); await wait(500); check((await F('homes')).walls.length === 1, 'and can be removed'); await page.locator('.fe-chip [data-fe=drop]').first().click(); await wait(500); check(!(await F('homes')).walls, 'both');

    // one window: clicked in the view, wider, a door, copied, solid row, back to automatic
    await page.click('#fe-tab-windows'); const cells = () => page.evaluate(async () => { const { facadeCells } = await import('/js/facade-system.js'), { facadeFloors } = await import('/js/parametric.js'), m = alt().masses.find((q) => q.id === 'homes'); return facadeCells(m, facadeFloors(m)).filter((r) => r.wall === 0).map((r) => r.bays.map((q) => [q.kind, q.w, q.t])); });
    const mid = (await cells())[3][7][2]; await click3(12 + mid, 20, 3.4 * 3 + 1.6); let s = await state(); check(s.at.wall === 0 && s.at.floor === 3 && s.at.bay === 7, 'the window under the pointer: ' + JSON.stringify(s.at));
    await slide('#fe-c-w-r', [1.7, 1.9]); await wait(600); check((await cells())[3][7][1] === 1.9, 'wider'); check((await cells())[2][7][1] !== 1.9, 'and only this one');
    await page.click('#fe-kind-door'); await wait(500); check((await cells())[3][7][0] === 'door', 'a door'); await page.click('#fe-copy-floors'); await wait(500); check((await cells()).slice(1).every((r) => r[7][0] === 'door'), 'the same on every floor with these bays (the ground floor has its own, around the lobby)'); await shot('window');
    await page.click('#fe-kind-solid'); await page.click('#fe-copy-row'); await wait(500); check((await cells())[3].every((q) => q[0] === 'solid'), 'a solid row');
    // by keyboard: arrow keys in the drawing, numbers for floor and window
    await page.focus('#fe-strip'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); s = await state(); check(s.at.floor === 2 && s.at.bay === 8 && await page.evaluate(() => document.activeElement.id) === 'fe-strip', 'arrow keys move'); await page.fill('#fe-w-floor', '5'); await page.keyboard.press('Tab'); await wait(200); check((await state()).at.floor === 4, 'floor by number');
    // wider bays: windows changed by hand lose their place and that is said
    await page.click('#fe-tab-settings'); await page.selectOption('#fe-where', 'all'); await page.fill('#fe-bay', '4'); await page.locator('#fe-bay').blur(); await wait(600); check(/no longer fit: \d+/.test(await page.textContent('.fe-warn')), 'lost windows are reported'); await shot('lost');
    await page.click('#fe-drop-lost'); await wait(500); check(!(await F('homes')).cells && !(await page.locator('.fe-warn').count()), 'and can be removed');
    // glass of each facing
    await page.click('#fe-tab-glass'); await page.click('#fe-q-W-15'); await wait(600); check((await F('homes')).dir.W.glass === 15, 'west 15%'); check(Math.abs(parseInt(await page.textContent('#fe-g-W-now')) - 15) <= 2, 'reached on the west'); check(parseInt(await page.textContent('#fe-g-N-now')) > 25, 'north as before'); await shot('glass');
    await page.click('#fe-tab-settings'); check(/share of their own/.test(await page.textContent('#fe-reach')), 'the west is named as a reason why the share differs'); await page.keyboard.press('Escape'); await wait(200); check(await page.locator('#facade-panel').isHidden(), 'Escape closes the panel'); check(!(await page.evaluate(() => S.scene.facadeMode)), 'and walls can be pushed again');

    // from the wall bar of the office: the suggestion brings a lobby and fins
    await page.evaluate(() => { window.selectBuilding('work'); window.__shapeEdit.pick({ kind: 'wall', edge: 0 }); }); await wait(); await page.click('[data-sb=facade]'); await wait(500); check((await state()).target.wall === 0, 'the wall comes along'); check(await page.locator('.fe-card').first().getAttribute('data-system') === 'unitised', 'office systems first');
    await page.selectOption('#fe-where', 'all'); await page.click('[data-system=unitised]'); await wait(700); const office = await F('work'); check(office.ground.system === 'lobby' && office.dir.W.fin_d > 0, 'lobby and fins'); await shot('office');
    await page.click('#fe-tab-settings'); check(!(await page.locator('#fe-sill').count()) && !(await page.locator('#fe-balcony_d').count()), 'no settings that change nothing');

    // earlier detailed settings are named before they are replaced, by keyboard only
    await page.evaluate(() => window.selectBuilding('old')); await wait(500); await page.click('#fe-tab-system'); await page.focus('#fe-sys-loggia'); await page.keyboard.press('Enter'); await wait(300); check(!(await F('old')), 'nothing changes yet'); check(/Windows of .*Balconies/s.test(await page.textContent('.fe-ask')), 'says what is replaced'); await shot('ask');
    await page.keyboard.press('Enter'); await wait(700); check((await F('old')).spec.system === 'loggia', 'Replace has the focus'); check(await page.evaluate(() => alt().masses.find((m) => m.id === 'old').details.balconies) === true, 'the earlier values stay saved');
    await page.click('#fe-remove'); await wait(500); check(!(await F('old')), 'and come back'); await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await wait(500); check((await F('old')).spec.system === 'loggia', 'undo');
    await page.waitForFunction(() => /Saved/.test(document.body.textContent) && !S.dirty && !S.saving, null, { timeout: 20000 });
    const saved = await page.evaluate(async (k) => (await (await fetch(`/api/projects/${k}`)).json()).project.alternatives[0].masses.map((m) => m.facade?.spec.system), id); check(saved.join() === 'punched,unitised,loggia', 'saved: ' + saved);

    // Arabic layout
    await page.click('#fe-tab-settings'); await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); }); await wait(700);
    check(await page.evaluate(() => document.documentElement.dir) === 'rtl', 'right to left'); const latin = await page.$eval('#facade-panel', (e) => e.innerText.replace(/[\d.%\s]/g, '').match(/[A-Za-z]+/g)); check(!latin, 'all in Arabic: ' + latin);
    const b = await page.locator('#facade-panel').boundingBox(), rib = await page.locator('.spacio-right-ribbon').boundingBox(), dock = await page.locator('.spacio-dark-dock').boundingBox(), hits = (q) => q && b.x < q.x + q.width && q.x < b.x + b.width; check(!hits(rib) && !hits(dock) && b.x >= 0 && b.x + b.width <= 1440, 'clear of both side bars'); await shot('arabic');
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // phone
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); phone.on('pageerror', (e) => errors.push('phone: ' + e.message)); await load(phone);
    await phone.evaluate(() => window.selectBuilding('homes')); await phone.waitForTimeout(500); await phone.locator('#tool-facade').scrollIntoViewIfNeeded(); await phone.tap('#tool-facade'); await phone.waitForTimeout(800); await shot('phone', phone);
    for (const t of ['system', 'settings', 'windows', 'glass']) {
      await phone.tap(`#fe-tab-${t}`); await phone.waitForTimeout(300); const r = await phone.evaluate(() => { const p = document.getElementById('facade-panel'), b = p.getBoundingClientRect(), body = document.getElementById('fe-body'); return { x: b.left, r: b.right, h: b.height, wide: body.scrollWidth - body.clientWidth, small: [...p.querySelectorAll('button')].filter((q) => q.offsetHeight < 39).map((q) => q.id || q.textContent) }; });
      check(r.x >= 0 && r.r <= 390.5 && r.h <= 844 * 0.47, `${t} fits a phone`); check(r.wide <= 0, `${t}: nothing is cut off at the side`); check(!r.small.length, `${t}: big enough to touch: ${r.small}`); await shot(`phone_${t}`, phone);
    }
    await phone.tap('#fe-tab-system'); await phone.locator('[data-system=loggia]').scrollIntoViewIfNeeded(); await phone.tap('[data-system=loggia]'); await phone.waitForTimeout(700); check((await F('homes', phone)).spec.system === 'loggia', 'a system can be chosen on a phone');
    check(!errors.length, 'page errors: ' + errors.join(' | ')); console.log('browser facade edit: all checks passed');
  } finally { await browser?.close(); server.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
