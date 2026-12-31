// Live report link, end to end in the web version: create it from the Money screen, open it without an account on a phone, stop it.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8950 + Math.floor(Math.random() * 40), acct = port + 45, base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_share_')), out = process.env.SPACIO_SHOTS || dataDir;
const check = (cond, msg) => { if (!cond) throw new Error(msg); };
(async () => {
  const st = { user: { id: 'a'.repeat(32), name: 'x' }, credits: 50, subscription: { active: false }, allowed: true };
  const account = http.createServer((q, r) => { let d = ''; q.on('data', (c) => (d += c)); q.on('end', () => { const ok = JSON.parse(d || '{}').token === 'tok'; r.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(ok ? st : {})); }); }).listen(acct);
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, stdio: 'ignore',
    env: { ...process.env, SPACIO_DATA_DIR: dataDir, SPACIO_HOSTED: '1', SPACIO_PUBLIC_ORIGIN: base, ACCOUNT_URL: `http://127.0.0.1:${acct}`, ACCOUNT_SERVICE_KEY: 'k'.repeat(40), PORT: String(port) } });
  let browser;
  try {
    for (let i = 0; i < 60; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const me = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
    await me.addCookies([{ name: 'rea_session', value: 'tok', url: base }]);
    await me.request.post(`${base}/api/onboarding/guide`, { data: { dismissed: true } });
    const page = await me.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const demo = await me.request.post(`${base}/api/onboarding/demo`, { data: {} }).then((r) => r.json());
    await page.goto(`${base}/app.html?p=${demo.project_id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project?.alternatives?.length && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => document.getElementById('spacio-first-run-guide')?.remove());
    await page.click('#btn-all-tools'); await page.click('#dock-btn-money');
    await page.click('#apShare button');
    check(/money figures are included/.test(await page.textContent('.modal')), 'says that money is included');
    await page.screenshot({ path: path.join(out, 'share_dialog.png') });
    await page.click('.modal .btn.primary');
    await page.click('[data-share="copy"]', { timeout: 60000 }); await page.waitForFunction(() => /Link copied/.test(document.querySelector('.share-said')?.textContent || ''), null, { timeout: 60000 });      // the link comes in a box with Send and Copy link
    const url = await page.evaluate(() => navigator.clipboard.readText()); await page.keyboard.press('Escape');
    check(/\/s\/[A-Za-z0-9_-]{43}$/.test(url), `link: ${url}`);
    // the client: no account, phone
    const client = await browser.newContext({ viewport: { width: 390, height: 800 } }), view = await client.newPage();
    await view.goto(url);
    const seen = await view.evaluate(async () => { const im = [...document.images]; await Promise.all(im.map((i) => i.decode())); return { n: im.length, drawn: im.every((i) => i.naturalWidth > 0), wide: document.documentElement.scrollWidth > innerWidth, apps: !!window.S }; });
    check(seen.n === 7 && seen.drawn && !seen.wide && !seen.apps, `client view: ${JSON.stringify(seen)}`);
    await view.screenshot({ path: path.join(out, 'share_phone.png') });
    await view.setViewportSize({ width: 1200, height: 900 }); await view.screenshot({ path: path.join(out, 'share_wide.png') });
    await view.setViewportSize({ width: 390, height: 800 });
    await view.check('input[name=choice] >> nth=1'); await view.fill('[name=name]', 'Sara'); await view.fill('[name=comment]', 'Can we have more two-bed homes?');
    await view.locator('form').scrollIntoViewIfNeeded(); await view.screenshot({ path: path.join(out, 'share_answer.png') });
    await view.click('form button'); check(/Your answer was sent/.test(await view.textContent('body')), 'client sees that it was sent');
    await page.click('#apShare button');
    check(/more two-bed homes/.test(await page.textContent('.modal')), 'owner reads the answer');
    await page.screenshot({ path: path.join(out, 'share_owner.png') });
    check(/Opened 1 time\./.test(await page.textContent('.modal')), 'owner sees that it was opened');
    await page.click('.modal .btn:has-text("Stop sharing")');
    await page.waitForFunction(() => /Sharing stopped/.test(document.querySelector('.toast')?.textContent || ''));
    check((await view.goto(url)).status() === 404, 'stopped link is closed');
    await page.evaluate(() => { window.S.project.confidential = true; });
    await page.click('#apShare button');
    check(/cannot be shared/.test(await page.textContent('.toast')), 'confidential project is not shared');
    check(!errors.length, errors.join('; '));
    console.log('browser_share_link: ALL PASSED');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); server.kill(); account.close(); }
})();
