// Browser check of the 'Against approved figures' (Checks panel).
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_validation_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_val_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { createBuilding } = await import('./web/js/building.js');
    const p = newProject('Validation browser check'); p.site.plot = [[0,0],[100,0],[100,60],[0,60]];
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [createBuilding([[20,20],[80,20],[80,40],[20,40]], { name: 'Block', use: 'residential', floors: 8, ftf: 3.2 })] }]; p.activeAlt = 'altA';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(projectJson) });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length === 1, null, { timeout: 60000 });
    await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; });
    // the classic panels live in the Studio drawer
    await page.evaluate(() => { document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel').forEach((e) => (e.style.display = 'none')); });
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#drawer-studio', { state: 'visible', timeout: 10000 });
    await page.click('#rail button[data-k="checks"]');
    await page.waitForSelector('#approvedSec', { state: 'attached', timeout: 10000 });
    const fig = await page.evaluate(() => ({ gfa: window.S.D.gfa, units: window.S.D.units, storeys: window.S.D.storeys }));
    const set = async (sel, v) => { await page.evaluate(([s, val]) => { const i = document.querySelector(s); i.value = val; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, String(v)]); };
    await set('#apvSource', 'Test approval rev A');
    await set('[data-apv="gfa"]', (fig.gfa * 1.05).toFixed(1));
    await set('[data-apv="units"]', fig.units);
    await set('[data-apv="storeys"]', fig.storeys);
    await page.waitForSelector('#apvTable', { state: 'attached', timeout: 10000 });
    const rows = await page.$$eval('#apvTable tr', (trs) => trs.slice(1).map((tr) => [...tr.children].map((td) => td.textContent.trim())));
    const gfa = rows.find((r) => r[0] === 'GFA'), homes = rows.find((r) => r[0] === 'Homes'), st = rows.find((r) => r[0] === 'Storeys');
    check(gfa && gfa[4] === 'Outside' && /-4\.8%/.test(gfa[3]), 'GFA 5% under approved is outside: ' + JSON.stringify(gfa));
    check(homes && homes[4] === 'Within' && st && st[4] === 'Within', 'homes and storeys within: ' + JSON.stringify(rows));
    const sum = await page.textContent('#approvedSec');
    check(sum.includes('2 of 3') && sum.includes('Download CSV'), 'summary line');
    const saved = await page.evaluate(() => window.S.project.alternatives[0].approved);
    check(saved.source === 'Test approval rev A' && Math.abs(saved.figures.gfa - fig.gfa * 1.05) < 0.1 && saved.figures.units === fig.units, 'kept with the design: ' + JSON.stringify(saved));
    await page.evaluate(() => document.getElementById('approvedSec').scrollIntoView());
    await page.screenshot({ path: path.join(shots, 'approved_figures.png') });
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    ok = true;
    console.log('browser approved figures: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    if (!ok) process.exitCode = 1;
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
