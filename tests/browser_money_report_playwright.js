// Money screen: land value updates as prices change, the client report is a real PDF (7 pages: the sample has shops, so its ground floor has a page of its own), and hiding money removes every AED figure.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8900 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_money_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const demo = await post(`${base}/api/onboarding/demo`, {});
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await page.addInitScript(() => localStorage.setItem('spacio_guide_dismissed', '1'));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${demo.id || demo.project?.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project?.alternatives?.length && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => document.querySelectorAll('.welcome-modal,#welcome-modal,#spacio-first-run-guide').forEach((e) => e.remove()));
    await page.click('#btn-all-tools'); await page.click('#dock-btn-money');
    await page.waitForSelector('#apAnswer');
    const read = () => page.evaluate(() => ({ answer: document.querySelector('#apAnswer').textContent, start: !!document.querySelector('#apStart'), rows: document.querySelectorAll('#apOptions tbody tr').length, sens: document.querySelectorAll('#apSens td').length, wide: document.querySelector('#apBody').scrollWidth > document.querySelector('#apBody').clientWidth + 1 }));
    const first = await read();
    console.log(first.answer);
    check(first.rows >= 1 && !/undefined|NaN/.test(first.answer), 'answer and options shown');
    check(!first.wide, 'screen scrolls sideways');
    await page.screenshot({ path: path.join(out, 'money.png') });

    await page.fill('[data-ap-rate="sale_price"]', '21000'); await page.fill('[data-ap-rate="build_cost"]', '4800');
    const priced = await read();
    check(!priced.start && priced.sens === 20 && /pay no more than AED/.test(priced.answer), `priced: ${JSON.stringify(priced)}`);
    await page.fill('[data-ap-rate="land_cost"]', '1000000');
    check(/meets the 20% target/.test((await read()).answer), 'cheap land meets the target');
    await page.fill('[data-ap-in="target_margin_pct"]', '25');
    check(/25% target/.test((await read()).answer), 'target is used');
    await page.screenshot({ path: path.join(out, 'money_priced.png') });
    check(await page.evaluate(() => window.S.project.feasibility.appraisal.target_margin_pct) === 25, 'saved in the project');

    const save = async (name) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('#apReport')]); const f = path.join(out, name); await d.saveAs(f); return fs.readFileSync(f); };
    const pages = (b) => (b.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
    const full = await save('report.pdf');
    check(full.slice(0, 5).toString() === '%PDF-' && pages(full) === 7, `report has ${pages(full)} pages`);
    await page.check('#apHide');
    const open = await save('report_no_money.pdf');
    check(pages(open) === 6, `report without money has ${pages(open)} pages`);

    // sales pace, late construction, report cover branding, then keep and rent
    await page.uncheck('#apHide');
    check(await page.locator('#apDelay tr').count() === 4, 'delay case shows three programmes');
    const before = (await read()).answer;
    await page.fill('[data-ap-in="sold_pct"]', '60'); await page.fill('[data-ap-in="sell_months"]', '18');
    check((await read()).answer !== before, 'sales pace changes the answer');
    const cut = await page.evaluate(() => ['#apOptions', '#apDelay', '#apSens'].filter((q) => { const t = document.querySelector(q); return t.parentElement.scrollWidth > t.parentElement.clientWidth + 1; }));
    check(!cut.length, `sale tables clipped: ${cut}`);
    await page.fill('#apCompany', 'Harbour & <Partners> Design Studio');
    const logo = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 360; c.height = 120; const g = c.getContext('2d'); g.fillStyle = '#b9812a'; g.beginPath(); g.arc(60, 60, 55, 0, 7); g.fill(); g.fillStyle = '#0f4c4a'; g.fillRect(140, 30, 215, 60); return c.toDataURL('image/png').split(',')[1]; });
    await page.setInputFiles('#apLogo', { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(300 * 1024 + 1) });
    await page.setInputFiles('#apLogo', { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !window.S.project.branding.logo), 'a bad logo is refused');
    await page.setInputFiles('#apLogo', { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') });
    await page.waitForSelector('#apLogoShow');
    await page.screenshot({ path: path.join(out, 'money_pace.png'), fullPage: true });
    await page.locator('#apDelay').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'money_delay.png') });
    const paced = await save('report_pace.pdf');
    check(pages(paced) === 7, `report with pace and logo has ${pages(paced)} pages`);

    await page.selectOption('#apMode', 'rent');
    check(/^Rent not set\./.test((await read()).answer), 'rent has no default');
    check(await page.locator('[data-ap-in="sold_pct"]').isHidden() && await page.locator('[data-ap-rate="sale_price"]').isHidden(), 'sale inputs are hidden when renting');
    check(await page.getAttribute('[data-ap-in="rent_aed_m2"]', 'placeholder') === 'rent not set', 'rent placeholder');
    await page.screenshot({ path: path.join(out, 'money_rent_unset.png') });
    await page.fill('[data-ap-in="rent_aed_m2"]', '1600'); await page.fill('[data-ap-in="exit_yield_pct"]', '7');
    check(/keep and rent/.test((await read()).answer) && await page.locator('#apRent').count() === 1, 'rent results shown');
    check(/vacancy and running costs are starting values/.test(await page.textContent('#apStart')), 'starting values are labelled');
    check(!(await read()).wide, 'rent screen scrolls sideways');
    const clipped = () => page.evaluate(() => ['#apOptions', '#apDelay', '#apSens'].filter((q) => { const t = document.querySelector(q); return t && t.parentElement.scrollWidth > t.parentElement.clientWidth + 1; }));
    check(!(await clipped()).length, `rent tables clipped: ${await clipped()}`);
    await page.screenshot({ path: path.join(out, 'money_rent.png') });
    await page.locator('#apDelay').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(out, 'money_rent_low.png') });
    const rented = await save('report_rent.pdf');
    check(pages(rented) === 7, `rent report has ${pages(rented)} pages`);
    await page.check('#apHide');
    await save('report_rent_no_money.pdf');

    await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project?.alternatives?.length && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    const kept = await page.evaluate(() => ({ b: window.S.project.branding, a: window.S.project.feasibility.appraisal }));
    check(kept.b?.logo?.startsWith('data:image/png') && kept.b.company.startsWith('Harbour') && kept.a.mode === 'rent' && kept.a.rent_aed_m2 === 1600, 'choices are saved with the project');
    await page.evaluate(() => document.querySelectorAll('.welcome-modal,#welcome-modal,#spacio-first-run-guide').forEach((e) => e.remove()));
    await page.click('#btn-all-tools'); await page.click('#dock-btn-money'); await page.waitForSelector('#apAnswer');
    await page.click('#overClose');
    check(await page.evaluate(() => !document.querySelector('#over') && window.S.D.masses.length > 0), 'closes back to the design');
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => window.__spacioMoney.open());
    await page.screenshot({ path: path.join(out, 'money_phone.png') });
    check(!(await read()).wide, 'phone width scrolls sideways');
    check(!(await clipped()).includes('#apOptions'), 'phone Money table is cut off');
    const land = page.locator('#apOptions tbody tr').first().locator('td[data-l="Land worth up to"]');
    await land.scrollIntoViewIfNeeded(); const lb = await land.boundingBox();
    check(lb && lb.x >= 0 && lb.x + lb.width <= 390 && /\d/.test(await land.textContent()), 'the land value is on the phone screen');

    // the project list on a phone: New Project on the screen, search finds and says when nothing matches
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.card-title');
    for (const q of ['#btnOpenNewModal', '#searchProjects']) { const b = await page.locator(q).boundingBox(); check(b && b.x >= 0 && b.x + b.width <= 390 && b.height >= 40, `${q} is on the phone screen at finger size`); }
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone project list scrolls sideways');
    await page.fill('#searchProjects', 'sample'); check(await page.locator('.card-title').count() === 1, 'search finds the sample');
    await page.fill('#searchProjects', 'zzzz'); check(await page.locator('.card-title').count() === 0 && await page.locator('.no-match').isVisible(), 'search says when nothing matches');
    await page.fill('#searchProjects', ''); check(await page.locator('.card-title').count() === 1, 'an empty search shows all');
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    console.log('browser_money_report: ALL PASSED');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); server.kill(); }
})();
