// "How is this calculated?": pressing a figure of the top bar opens its steps; keyboard, change buttons, empty design, phone, Arabic.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const root = path.join(__dirname, '..'), { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9710 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp_')), shots = process.env.SPACIO_SHOTS || dir, ok = (n) => console.log('  ok', n);
(async () => {
  const sv = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id; p.display = { ...p.display, ground_map: false };
    const id = (await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.setDefaultTimeout(60000);
    const ev = (f, a) => page.evaluate(f, a), wait = (t) => page.waitForTimeout(t), shot = (n) => page.screenshot({ path: path.join(shots, `fp_${n}.png`) }), box = '.modal-bg .modal';
    const open = async (q = '') => { await page.goto(`${base}/app.html?p=${id}&noguide${q}`); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await wait(1500); }; await open();

    // mouse: the figure in the window is the figure in the bar
    for (const [key, name] of [['gfa', 'Floor area (GFA)'], ['homes', 'Homes'], ['parking', 'Parking'], ['far', 'FAR']]) {
      const bar = (await page.textContent(`#metric-${key}`)).trim(); await page.click(`#pill-${key} .metric-val`); await page.waitForSelector(`${box} .figure-proof`); assert.equal((await page.textContent(`${box} h3`)).trim(), name);
      const cut = await ev((q) => { const m = document.querySelector(q), r = m.getBoundingClientRect(); return [...m.querySelectorAll('.n, p, button')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && (x.right > r.right + 0.5 || x.left < r.left - 0.5); }).length; }, box); assert.equal(cut, 0, `${key}: nothing is cut off`);
      const n = bar.split('/')[0].trim(); assert.ok((await page.textContent(`${box} .fp-value`)).includes(n), `${key}: ${n}`); await shot(key); await page.click(`${box} .acts .btn`); await page.waitForSelector(box, { state: 'detached' });
    }
    ok('each figure opens its own steps, with the same figure as in the bar');

    // keyboard only: Enter opens, the focus stays inside, Escape closes and gives the focus back
    const at = () => ev(() => document.activeElement.closest('.metric-pill')?.id || (document.activeElement.closest('.modal-bg') ? 'window' : '')); await page.focus('#pill-homes .metric-pill-inner'); assert.equal(await page.getAttribute('#pill-homes .metric-pill-inner', 'role'), 'button');
    await page.keyboard.press('Enter'); await page.waitForSelector(box); await wait(200); for (let i = 0; i < 14; i++) { await page.keyboard.press('Tab'); assert.equal(await at(), 'window'); } await page.keyboard.press('Escape'); await page.waitForSelector(box, { state: 'detached' }); await wait(150); assert.equal(await at(), 'pill-homes');
    await page.keyboard.press('Tab'); assert.equal(await at(), 'pill-parking'); await page.keyboard.press('Space'); await page.waitForSelector(box); assert.equal(await page.locator('.modal-bg').count(), 1); await page.keyboard.press('Escape'); await wait(200); ok('Enter and Space open, Tab stays inside, Escape gives the focus back');

    // an assumed value is named, and "Change" leads to it; once it is changed it is no longer assumed
    await ev(() => { S.project.brief.max_far = 4.5; delete S.project.quickStart; window.commit(); }); await wait(500); await page.click('#pill-far .metric-val'); await page.waitForSelector(box); assert.match(await page.textContent(`${box} .fp-warn`), /1 of 2 values are still starting values/); assert.match(await page.textContent(`${box} .fp-assumed`), /4\.5, starting value of the app/); await shot('assumed');
    await page.click(`${box} [data-change="plot"]`); await wait(600); assert.ok(await page.isVisible('#drawer-plot')); assert.equal(await page.locator('.modal-bg').count(), 0);
    await page.keyboard.press('Escape'); await ev(() => { S.project.brief.max_far = 3; window.commit(); }); await wait(500); await page.click('#pill-far .metric-val'); await page.waitForSelector(box); assert.equal(await page.locator(`${box} .fp-warn`).count(), 0); assert.match(await page.textContent(`${box} .fp-bad`), /over the FAR of 3/); await page.keyboard.press('Escape'); await wait(200); ok('an assumed limit is marked, Change opens the plot limits, an entered limit is not marked');
    for (const [key, what, sel] of [['homes', 'mix', '.modal-bg h3'], ['parking', 'parking', '#left, .floating-drawer'], ['gfa', 'building', '#left, .floating-drawer']]) { await page.click(`#pill-${key} .metric-val`); await page.click(`${box} [data-change="${what}"] >> nth=0`); await wait(700); assert.ok(await ev((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length), sel), what); await page.keyboard.press('Escape'); await wait(300); } ok('Change opens the mix of homes, the parking and the building settings');

    // a design without a building
    await page.click('#newAlt'); await page.click('.modal-bg button:has-text("Empty")'); await wait(700); await page.click('#pill-gfa .metric-val'); await page.waitForSelector(box); assert.match(await page.textContent(box), /no building yet/); assert.equal(await page.locator(`${box} table`).count(), 0); await shot('empty'); await page.keyboard.press('Escape'); await wait(200); ok('an empty design says so and gives no number');
    await ev(() => { [...document.querySelectorAll('[data-id]')].find((x) => x.dataset.id === S.project.alternatives[0].id).click(); }); await wait(2500);

    // phone and Arabic
    await page.setViewportSize({ width: 390, height: 844 }); await open(); const pill = (await page.isVisible('#pill-gfa .metric-val')) ? 'gfa' : 'homes'; await page.click(`#pill-${pill} .metric-val`); await page.waitForSelector(box);
    const fit = await ev((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, r.top >= 0, r.bottom <= innerHeight, document.querySelector(q).scrollWidth <= document.querySelector(q).clientWidth + 1, [...document.querySelectorAll('.figure-proof small, .figure-proof td, .figure-proof th')].every((e) => parseFloat(getComputedStyle(e).fontSize) >= 13), [...document.querySelectorAll('.fp-change')].every((e) => e.getBoundingClientRect().height >= 40)]; }, box); assert.ok(fit.every(Boolean), String(fit)); await shot('phone'); await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 900 }); await open('&lang=ar'); await page.click('#pill-parking .metric-val'); await page.waitForSelector(box); const ar = await page.textContent(box); assert.match(ar, /كيف حُسب/); assert.ok(!/[A-Za-z]{4,}/.test(ar.replace(/ArchiTwin|GFA|FAR/g, '')), ar); assert.equal(await ev(() => document.documentElement.dir), 'rtl'); await shot('arabic'); ok('phone: everything fits and can be pressed; Arabic: no English left');
    assert.deepEqual(errors, []); console.log('How a figure is calculated: all checks passed');
  } finally { await b?.close(); sv.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
