// Money screen, "Payment plan and timing": switching parts on changes nothing, rows that do not total 100% are not used and
// say so, partners and their rule are shown, view prices, undo, the report page, saving, Arabic and a phone screen.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8950 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_cash_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const post = (u) => new Promise((res, rej) => { const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': 2 } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end('{}'); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const demo = await post(`${base}/api/onboarding/demo`);
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }), errors = (globalThis.pageErrors = []);
    page.on('pageerror', (e) => { errors.push(e.message); console.error(e.stack); });
    page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
    await page.addInitScript(() => localStorage.setItem('spacio_guide_dismissed', '1'));
    const start = async () => {
      await page.goto(`${base}/app.html?p=${demo.id || demo.project?.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.S?.project?.alternatives?.length && window.S?.D && window.S?.scene, null, { timeout: 60000 });
      await page.evaluate(() => { document.querySelectorAll('.welcome-modal,#welcome-modal,#spacio-first-run-guide').forEach((e) => e.remove()); window.__spacioMoney.open(); });
      await page.waitForSelector('#apAnswer', { timeout: 120000 });
    };
    await start();
    const answer = () => page.textContent('#apAnswer'), table = () => page.textContent('#apOptions'), warned = () => page.locator('[data-ap-unused]').allTextContents();
    const press = (act) => page.click(`[data-cp-do="${act}"]`), own = () => page.evaluate(() => window.S.project.feasibility.appraisal || {});
    const wide = () => page.evaluate(() => { const b = document.querySelector('#apBody'); return b.scrollWidth > b.clientWidth + 1; });
    check(!(await page.locator('#apAdv').evaluate((e) => e.open)) && !(await page.locator('#apCash').evaluate((e) => e.open)), 'the simple screen starts closed');
    const first = await table();
    await page.click('#apAdv > summary');
    for (const act of ['start plan', 'start launches', 'start land_parts']) { await press(act); check(await table() === first, `${act} changes the figures`); }
    check(await page.locator('[data-ap-in="during_pct"]').isHidden() && await page.locator('#apPace').isHidden(), 'the simple inputs make way');
    await page.screenshot({ path: path.join(out, 'cash_start.png') });

    // 10% booking, 30% at half built, 40% handover, 20% a year after
    await page.selectOption('[data-cp="plan.0.when"]', 'booking'); await page.fill('[data-cp="plan.0.share"]', '10');
    check((await warned()).some((t) => /adds up to 60%/.test(t)) && await table() === first, 'a plan of 60% is not used');
    await page.fill('[data-cp="plan.1.share"]', '40'); await press('add plan'); await page.fill('[data-cp="plan.2.share"]', '30'); await page.selectOption('[data-cp="plan.2.when"]', 'built');
    check(await page.inputValue('[data-cp="plan.2.at"]') === '50', 'a new milestone has a number');
    await press('add plan'); await page.fill('[data-cp="plan.3.share"]', '20'); await page.selectOption('[data-cp="plan.3.when"]', 'after'); await page.fill('[data-cp="plan.3.at"]', '12');
    check(!(await warned()).length && await table() !== first && /Total 100%/.test(await page.textContent('[data-cp-total="plan"]')), 'a full plan is used');
    await page.fill('[data-cp="launches.0.share"]', '60'); await page.fill('[data-cp="launches.0.start"]', '4'); await page.fill('[data-cp="launches.0.months"]', '3');
    await press('add launches'); await page.fill('[data-cp="launches.1.share"]', '40'); await page.fill('[data-cp="launches.1.start"]', '16'); await page.fill('[data-cp="launches.1.months"]', '8'); await page.fill('[data-cp="launches.1.price"]', '8');
    await page.fill('[data-cp="held_pct"]', '20');
    await page.selectOption('[data-cp="timing.soft.curve"]', 's'); await page.fill('[data-cp="timing.soft.months"]', '20');
    await page.fill('[data-cp="premium.floor_pct"]', '0.5');
    check(!(await warned()).length, 'nothing left out');

    // a land owner puts the land in: rule and parties
    await page.selectOption('[data-cp="partner.mode"]', 'profit');
    check((await warned()).some((t) => /land owner's share/.test(t)), 'the share is asked for');
    await page.fill('[data-cp="partner.share"]', '45');
    check(/value the land at no more than|puts the land in/.test(await answer()), await answer());
    if (!(await page.locator('#apCash').evaluate((e) => e.open))) await page.click('#apCash > summary');
    check(await page.locator('#apParties [data-party]').count() === 3 && /gets 45% of every payout/.test(await page.textContent('#apRule')), 'parties and rule');
    const sums = await page.evaluate(() => { const n = (t) => Number(t.replace(/[^\d.-]/g, '')), cells = (q) => [...document.querySelectorAll(q)].map((c) => n(c.textContent)); const p = [...document.querySelectorAll('#apParties [data-party]')].map((r) => n(r.cells[2].textContent)); const inc = [...document.querySelectorAll('#apMonths tr')].slice(1, -1).map((r) => n(r.cells[2].textContent)); return { p, inc: inc.reduce((t, v) => t + v, 0), total: cells('#apMonths tr.sum td')[2], months: inc.length }; });
    check(Math.abs(sums.inc - sums.total) <= sums.months, `months add up: ${JSON.stringify(sums)}`);
    await page.screenshot({ path: path.join(out, 'cash_inputs.png') });
    await page.locator('#apCash').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'cash_detail.png') });

    // view prices are counted only once the views are worked out
    const before = await table();
    await press('add views'); await page.selectOption('[data-cp="premium.views.0.kind"]', 'open'); await page.fill('[data-cp="premium.views.0.min"]', '1'); await page.fill('[data-cp="premium.views.0.pct"]', '6');
    check((await warned()).some((t) => /View prices are not counted/.test(t)) && await table() === before, 'views are missing');
    await press('views'); await page.waitForFunction(() => window.S.project.alternatives.every((a) => a.viewLevels), null, { timeout: 90000 });
    await page.waitForFunction((t) => document.querySelector('#apOptions').textContent !== t, before);
    check(!(await warned()).length, `views are counted: ${await warned()} ${await page.evaluate(async () => { const m = await import('/js/price-premium.js'); return window.S.project.alternatives.map((a) => a.viewLevels.key + ' ' + m.viewsKey(window.S.project, a)).join(); })}`);
    const priced = await table();

    // undo from the keyboard, inside the Money screen
    await page.selectOption('[data-cp="partner.mode"]', ''); check(!(await own()).partner && await table() !== priced, 'bought again');
    await page.click('#apAnswer'); await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z');
    await page.waitForFunction(() => window.S.project.feasibility.appraisal.partner?.share === 45);
    check(await table() === priced && await page.inputValue('[data-cp="partner.share"]') === '45' && await page.locator('#apAdv').evaluate((e) => e.open), 'undo brings the partner back');

    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#apReport')]); const pdf = path.join(out, 'cash_report.pdf'); await d.saveAs(pdf);
    check((fs.readFileSync(pdf).toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length === 8, 'the report has one more page');

    await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1500); await start();
    check(await table() === priced, 'saved and opened with the same figures');
    check(!(await wide()), 'scrolls sideways');

    await page.setViewportSize({ width: 390, height: 844 }); if (await page.isVisible('#apMoreIn')) await page.click('#apMoreIn'); await page.click('#apAdv > summary');
    check(!(await wide()), 'phone scrolls sideways');
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#apAdvBody input,#apAdvBody select,#apAdvBody button')].map((e) => e.getBoundingClientRect()).filter((b) => b.width && (b.left < 0 || b.right > innerWidth || b.height < 39)).length);
    check(!boxes, `${boxes} inputs are cut off or too small on the phone`);
    await page.locator('#apAdv').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'cash_phone.png') });
    await page.locator('[data-cp="timing.soft.curve"]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'cash_phone_2.png') });
    await page.click('#apCash > summary').catch(() => {}); await page.locator('#apParties').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'cash_phone_3.png') });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(async () => (await import('/js/i18n.js')).setLocale('ar', { persist: false }));
    await page.waitForSelector('#apAnswer', { timeout: 120000 });
    const latin = await page.evaluate(() => { const q = document.querySelector('#apAdvBody').innerText + document.querySelector('#apRule').innerText; return q.match(/[A-Za-z]{3,}/g) || []; });
    check(!latin.length, `English left in Arabic: ${latin}`);
    await page.screenshot({ path: path.join(out, 'cash_ar.png') });
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    console.log('browser_cash_plan: ALL PASSED');
  } catch (e) { console.error(e, 'page errors:', globalThis.pageErrors); process.exitCode = 1; } finally { await browser?.close(); server.kill(); }
})();
