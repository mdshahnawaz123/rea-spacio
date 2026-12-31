// Browser check of the Confidential switch, with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_confidential_playwright.js
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8590 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_confidential_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)],
    { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir, SPACIO_ENABLE_CLOUD_AI: '1', ANTHROPIC_API_KEY: 'test' }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: { name: 'Confidential check' } });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const aiCalls = [];
    page.on('request', (r) => { if (r.url().includes('/api/ai/') && r.method() === 'POST') aiCalls.push(JSON.parse(r.postData() || '{}')); });
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#conf-chip', { timeout: 60000 });
    check((await page.textContent('#conf-chip')).includes('Not confidential'), 'starts open');

    // an open project: the AI call goes to the server and names the project
    const first = page.evaluate(async () => { try { await (await import('/js/util.js')).api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ provider: 'claude', message: 'hi' }) }); } catch (_) {} });
    await page.waitForSelector('.modal .btn.primary'); check(aiCalls.length === 0, 'nothing is sent before the person agrees'); await page.click('.modal .btn.primary'); await first;
    check(aiCalls.length === 1 && aiCalls[0].project_id === created.id, `project_id sent: ${JSON.stringify(aiCalls)}`);

    // mark confidential: saved straight away, and the next AI call never leaves the browser
    await page.click('#conf-chip');
    await page.click('.modal .btn.danger');
    check((await page.textContent('#conf-chip')).includes('Confidential'), 'chip shows confidential');
    let saved = false;
    for (let i = 0; i < 40 && !saved; i++) { saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data).project.confidential === true; if (!saved) await page.waitForTimeout(150); }
    check(saved, 'flag saved on the server');
    const msg = await page.evaluate(async () => { try { await (await import('/js/util.js')).api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ provider: 'claude', message: 'hi' }) }); return 'sent'; } catch (e) { return e.message; } });
    check(/confidential/.test(msg) && aiCalls.length === 1, `blocked in the browser: ${msg} / ${aiCalls.length}`);

    // the server refuses too, even if a call bypasses the browser lock
    const direct = await post(`${base}/api/ai/chat`, { provider: 'claude', message: 'hi', project_id: created.id });
    check(/confidential/.test(direct.detail || ''), `server refusal: ${JSON.stringify(direct)}`);

    // survives a reload
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#conf-chip');
    await page.waitForFunction(() => document.querySelector('#conf-chip').getAttribute('aria-pressed') === 'true');
    check(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'confidential-chip.png'), clip: { x: 0, y: 0, width: 900, height: 60 } });
    await browser.close();
    ok = true;
    console.log('browser confidential check: passed');
  } finally {
    server.kill();
    if (!ok) process.exitCode = 1;
  }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
