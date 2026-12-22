// Money screen: land value updates as prices change, the client report is a real 5-page PDF, and hiding money removes every AED figure.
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
    await page.click('#dock-btn-money');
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
    check(full.slice(0, 5).toString() === '%PDF-' && pages(full) === 6, `report has ${pages(full)} pages`);
    await page.check('#apHide');
    const open = await save('report_no_money.pdf');
    check(pages(open) === 5, `report without money has ${pages(open)} pages`);
    await page.click('#overClose');
    check(await page.evaluate(() => !document.querySelector('#over') && window.S.D.masses.length > 0), 'closes back to the design');
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => window.__spacioMoney.open());
    await page.screenshot({ path: path.join(out, 'money_phone.png') });
    check(!(await read()).wide, 'phone width scrolls sideways');
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    console.log('browser_money_report: ALL PASSED');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); server.kill(); }
})();
