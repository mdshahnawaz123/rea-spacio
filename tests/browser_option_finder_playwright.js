// Targets against the design in view, the option finder (progress, stop, sort, filter, add, undo), keeping a building, and
// the comparison strip with more than three designs on desktop, tablet and phone. Set PLAYWRIGHT_PATH; SPACIO_SHOTS for pictures.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9010 + Math.floor(Math.random() * 60), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_finder_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    const { newProject } = await import('./web/js/model.js');
    const p = newProject('Option finder check');
    p.site.plot = [[0, 0], [90, 0], [90, 60], [0, 60]]; p.site.frontEdges = [0];
    Object.assign(p.brief, { target_gfa: 13500, max_far: 2.5, max_floors: 14, max_height: 48, res_share: 100, retail_share: 0 });
    p.feasibility.sale_price = 17000; p.feasibility.build_cost = 5200;
    const box = (id, x, w, floors) => ({ id, name: id, use: 'residential', floors, ftf: 3.2, base: 0, autoBase: false, shapes: [{ outer: [[x, 8], [x + w, 8], [x + w, 28], [x, 28]], holes: [] }] });
    p.alternatives = [{ id: 'first', name: 'First idea', created: 1, masses: [box('West wing', 6, 28, 6), box('East wing', 50, 30, 5)] }];
    p.activeAlt = 'first';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false, browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(payload) });
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(60000);
    const shot = (n) => page.screenshot({ path: path.join(out, `finder_${n}.png`) });
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D && window.__optionFinder, null, { timeout: 60000 });
    await page.evaluate(() => document.querySelectorAll('#spacio-first-run-guide,.onboarding,.onboarding-panel').forEach((e) => e.remove()));

    // 1. targets: nothing set at first; words as well as colour; live while the design is edited; undo
    await page.click('#btn-all-tools'); await page.click('#targets-btn');
    check(await page.locator('#targets .tg-state:not(:empty)').count() === 0, 'no target is set at first');
    const homes = await page.evaluate(() => window.S.D.units);
    await page.fill('#tg-homes', String(homes + 1)); await page.keyboard.press('Tab');
    check(await page.textContent('#tgs-homes') === 'Close', 'one home short is close');
    await page.fill('#tg-height', '15'); await page.keyboard.press('Tab');
    check(await page.textContent('#tgs-height') === 'Missed', 'too high for the target');
    await page.fill('#tg-land_value', '1'); await page.keyboard.press('Tab');
    check(await page.evaluate(() => window.S.project.targets.land_value) === 1e6, 'land value is typed in millions');
    await shot('targets');
    await page.evaluate(() => { window.pushUndo(); window.alt().masses[0].floors += 1; window.commit(); });
    check(await page.textContent('#tgs-homes') === 'Met', 'the panel follows an edit');
    await page.evaluate(() => { const b = [...document.querySelectorAll('#tools [data-t="undo"]')][0]; b.click(); b.click(); });
    check(await page.evaluate(() => window.S.project.targets.land_value === undefined && window.S.project.targets.height === 15), 'undo takes back the last target');
    check(await page.inputValue('#tg-land_value') === '', 'and empties its box');

    // 2. finder: opens from the panel, shows options as they come, can be stopped
    await page.click('#targets [data-open-finder]');
    await page.waitForSelector('#finder');
    check(await page.evaluate(() => document.activeElement.id) === 'of-go', 'the main button has the focus');
    for (const k of ['point_tower', 'podium_towers', 'courtyard', 'u_block', 'l_block']) await page.uncheck(`[data-kind="${k}"]`);
    await page.check('[data-kind="point_tower"]'); await page.selectOption('#of-many', '6');
    let t = Date.now();
    // Stop is pressed in the page the moment the first option shows: on a fast computer the search would be over before a click from here arrives
    await page.evaluate(() => { window.__stopped = null; const look = new MutationObserver(() => { if (!document.querySelector('[data-option]') || !window.__optionFinder.running()) return; look.disconnect(); const b = document.querySelector('#of-stop'); window.__stopped = { progress: document.querySelector('#of-status progress').getClientRects().length > 0, button: b.getClientRects().length > 0 }; b.click(); }); look.observe(document.body, { childList: true, subtree: true, attributes: true }); });
    await page.keyboard.press('Tab'); await page.click('#of-go');
    await page.waitForFunction(() => window.__stopped, null, { timeout: 120000 }); await page.waitForFunction(() => !window.__optionFinder.running(), null, { timeout: 30000 });
    console.log(`first option after ${((Date.now() - t) / 1000).toFixed(1)} s`);
    const seen = await page.evaluate(() => window.__stopped); check(seen.progress, 'progress is shown'); check(seen.button, 'Stop can be seen while it searches');
    await shot('running');
    const kept = await page.locator('[data-option]').count();
    check(kept >= 1 && await page.isVisible('#of-go'), 'stopping keeps what was found');
    t = Date.now();
    await page.click('#of-go');
    await page.waitForFunction(() => !window.__optionFinder.running(), null, { timeout: 240000 });
    const n = await page.locator('[data-option]').count();
    console.log(`${n} options in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    check(n >= 4, `several options, got ${n}`);
    await shot('cards');

    // 3. table: sort by a column, options that break a limit stay last; filter by a range
    await page.click('[data-view="table"]');
    await page.click('[data-sort="homes"]');
    const rows = () => page.evaluate(() => [...document.querySelectorAll('#finder tbody tr')].map((r) => { const o = window.__optionFinder.options().find((x) => x.id === r.dataset.option); return { homes: o.figures.homes, broken: o.figures.blocking > 0 }; }));
    let list = await rows();
    check(list.every((r, i) => !i || (list[i - 1].broken === r.broken ? list[i - 1].homes >= r.homes : r.broken)), `sorted by homes, broken ones last: ${JSON.stringify(list)}`);
    check(await page.getAttribute('th[aria-sort]', 'aria-sort') === 'descending', 'the sorted column says so');
    await shot('table');
    const least = Math.max(...list.map((r) => r.homes));
    await page.fill('[data-range="homes"][data-end="min"]', String(least)); await page.keyboard.press('Tab');
    list = await rows();
    check(list.length && list.every((r) => r.homes >= least), 'the range filters');
    await page.click('#of-clear');
    check((await rows()).length === n, 'clearing brings them back');

    // 4. adding: the same figures as in the finder, one undo step
    await page.click('[data-view="cards"]');
    const id = await page.getAttribute('[data-option]', 'data-option');
    await page.click(`[data-option="${id}"] [data-add]`);
    const same = await page.evaluate(async (optionId) => {
      const { computeDesign } = await import('/js/metrics.js'), { designFigures } = await import('/js/targets.js');
      const o = window.__optionFinder.options().find((x) => x.id === optionId), a = window.alt();
      const fresh = designFigures(window.S.project, computeDesign(window.S.project, a, {}));
      return { a: JSON.stringify(o.figures), b: JSON.stringify(fresh), shown: JSON.stringify(designFigures(window.S.project, window.S.D)), n: window.S.project.alternatives.length, linked: window.S.D.masses.every((x) => a.masses.includes(x.m)) };
    }, id);
    check(same.a === same.b && same.a === same.shown, `figures in the finder and in the project are the same:\n${same.a}\n${same.b}`);
    check(same.n === 2 && same.linked, 'added as a design');
    check(await page.textContent(`[data-option="${id}"] [data-add]`) === 'Added' && await page.isDisabled(`[data-option="${id}"] [data-add]`), 'and marked');
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => window.S.project.alternatives.length === 1);
    await page.evaluate(() => window.__optionFinder.refresh());
    check(await page.isEnabled(`[data-option="${id}"] [data-add]`), 'undo takes it out, and it can be added again');
    for (let i = 0; i < 4; i++) await page.locator('#finder [data-add]:not([disabled])').first().click();

    // 5. a change of the brief makes the options out of date; a change of price does not
    await page.evaluate(() => { window.S.project.feasibility.sale_price = 18000; window.__optionFinder.refresh(); });
    check(await page.locator('#finder .of-note.warn', { hasText: 'Find again' }).count() === 0, 'prices are worked in at once');
    const far = await page.evaluate(() => { const b = window.S.project.brief, was = b.max_far; b.max_far = was - 0.1; window.__optionFinder.refresh(); return was; });
    check(await page.locator('#finder .of-note.warn', { hasText: 'Find again' }).count() === 1, 'a changed limit makes them out of date');
    check(await page.locator('#finder [data-add]:not([disabled])').count() === 0, 'and they cannot be added');
    await page.evaluate((v) => { window.S.project.brief.max_far = v; window.__optionFinder.refresh(); }, far);

    // 6. the strip with five designs
    await page.click('#of-compare');
    await page.waitForFunction(() => document.querySelectorAll('.os-card').length === 5, null, { timeout: 120000 });
    await page.waitForFunction(() => document.querySelectorAll('.os-card img').length === 5, null, { timeout: 120000 });
    await shot('strip_desktop');
    const strip = () => page.evaluate(() => { const c = document.querySelector('.os-cards'), s = document.querySelector('#options-strip').getBoundingClientRect(); return { inside: s.left >= -1 && s.right <= innerWidth + 1 && s.top >= 0, narrow: Math.min(...[...c.children].map((e) => e.getBoundingClientRect().width)), page: document.documentElement.scrollWidth <= innerWidth + 1, on: c.querySelectorAll('.on').length }; });
    let s = await strip(); check(s.inside && s.narrow >= 190 && s.page && s.on === 1, `desktop strip ${JSON.stringify(s)}`);
    await page.locator('[data-os-pick]').nth(1).uncheck();
    await page.waitForFunction(() => document.querySelectorAll('.os-card').length === 4);
    await page.locator('[data-os-pick]').nth(1).check();
    await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(500); await shot('strip_tablet');
    s = await strip(); check(s.inside && s.narrow >= 190 && s.page, `tablet strip ${JSON.stringify(s)}`);
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(700); await shot('strip_phone');
    s = await strip(); check(s.inside && s.narrow >= 190 && s.page, `phone strip ${JSON.stringify(s)}`);

    // 7. phone: finder and targets
    await page.click('#options-strip [data-open-finder]');
    await page.waitForSelector('#finder [data-option]'); await shot('phone_cards');
    await page.locator('[data-view="table"]').click(); await page.locator('.of-scroll').scrollIntoViewIfNeeded(); await shot('phone_table');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing wider than the phone');
    await page.keyboard.press('Escape'); check(!(await page.$('#finder')), 'Escape closes the finder');
    await page.evaluate(() => window.__targets.open()); await page.waitForTimeout(200); await shot('phone_targets');
    check(await page.evaluate(() => { const b = document.querySelector('#targets .tg-body'); return b.scrollWidth <= b.clientWidth + 1; }), 'the targets fit the phone');
    await page.click('#tg-close');
    await page.setViewportSize({ width: 1440, height: 900 });

    // 8. keep one building: it stays exactly as it is and the rest is new
    await page.evaluate(() => { document.querySelector('.alt[data-id="first"]').click(); window.selectBuilding('West wing'); });
    const was = await page.evaluate(() => JSON.stringify(window.alt().masses[0].shapes));
    await page.evaluate(() => window.__optionFinder.open('West wing'));
    check(await page.isChecked('[data-keep="0"]') && !(await page.isChecked('[data-keep="1"]')), 'the chosen building is ticked');
    await page.click('#of-go');
    await page.waitForFunction(() => !window.__optionFinder.running(), null, { timeout: 240000 });
    const beside = await page.evaluate((shapes) => window.__optionFinder.options().map((o) => ({ kept: o.masses.some((m) => JSON.stringify(m.shapes) === shapes && m.floors === 6), more: o.masses.length > 1, blocking: o.figures.blocking })), was);
    check(beside.length && beside.every((o) => o.kept && o.more), `kept building in every option ${JSON.stringify(beside)}`);
    await page.click('[data-view="cards"]'); await shot('keep');

    // 9. Arabic
    await page.keyboard.press('Escape');
    await page.click('#btn-all-tools'); await page.click('#spacio-lang-toggle').catch(() => {});
    if (await page.evaluate(() => document.documentElement.dir) === 'rtl') { await page.evaluate(() => window.__optionFinder.open()); await shot('arabic'); await page.keyboard.press('Escape'); await page.evaluate(() => window.__targets.open()); await shot('arabic_targets'); }
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    console.log('browser option finder: all checks passed'); ok = true;
  } catch (err) { console.error('browser option finder FAIL:', err); }
  finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_KEEP) fs.rmSync(dataDir, { recursive: true, force: true }); process.exit(ok ? 0 : 1); }
})();
