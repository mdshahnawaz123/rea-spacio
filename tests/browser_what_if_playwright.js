// Browser check of the "What if?" panel (Change Impact Ledger UI) with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH to a folder whose node_modules has @playwright/test (for example
// C:\3EH\masterplan_twin\tests\e2e). Uses a temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_what_if_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));

const port = 8790 + Math.floor(Math.random() * 100);
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_whatif_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });

(async () => {
  // a disposable project: one 18-storey residential tower, parking rates high enough to need two basement levels
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { createBuilding } = await import('./web/js/building.js');
    const { DETAIL_DEFAULTS } = await import('./web/js/parametric.js');
    const p = newProject('What-if browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]];
    Object.assign(p.parking, { layout_style: 'legacy' /* the bay count this cascade was worked out for */, studio: 1.5, b1: 3, b2: 3.5, b3: 4, visitor_pct: 20 });
    const t = createBuilding([[20,20],[62,20],[62,44],[20,44]], { name: 'Tower A', use: 'residential', floors: 18, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4.5 } });
    p.alternatives = [{ id: 'altB', name: 'Option B', masses: [t] }]; p.activeAlt = 'altB';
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
    await page.waitForSelector('#whatif-btn', { state: 'attached', timeout: 60000 });
    await page.click('#btn-all-tools'); await page.click('#whatif-btn');
    await page.waitForSelector('#whatif', { state: 'visible' });
    // try −2 floors: nothing is applied yet
    await page.click('#whatif [data-floors="-2"]');
    await page.waitForSelector('#whatif .wi-story');
    const story2 = await page.textContent('#whatif .wi-story');
    if (!/^Removing 2 floors on Tower A: GFA −[\d,]+ m², −\d+ homes/.test(story2)) throw new Error('story: ' + story2);
    if ((await page.evaluate(() => window.alt().masses[0].floors)) !== 18) throw new Error('preview must not change the design');
    // −6 floors: one basement level fewer (the cascade)
    await page.fill('#wi-floors', '-6');
    await page.click('#wi-floors-go');
    await page.waitForFunction(() => /basement level fewer/.test(document.querySelector('#whatif .wi-story')?.textContent || ''));
    const rows = await page.$$eval('#whatif tbody tr', (trs) => trs.map((t) => [...t.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ')));
    if (!rows.some((r) => r === 'Basement levels needed | 2 | 1 | −1')) throw new Error('basement row: ' + rows.join(' | '));
    await page.screenshot({ path: path.join(shots, 'what_if_panel.png') });
    // apply: the design changes, undo is available, the decision is recorded, the project saves
    const undoBefore = await page.evaluate(() => window.S.undo.length);
    await page.click('#wi-apply');
    await page.waitForFunction(() => window.alt().masses[0].floors === 12);
    if ((await page.evaluate(() => window.S.undo.length)) !== undoBefore + 1) throw new Error('undo step missing');
    if (!(await page.evaluate(() => /Removing 6 floors/.test(window.alt().decisions?.at(-1)?.summary || '')))) throw new Error('decision not recorded');
    for (let i = 0; i < 40; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      if (saved.project.alternatives[0].masses[0].floors === 12) { ok = true; break; }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!ok) throw new Error('the applied change was not saved');
    // a refused change shows why and offers no Apply
    await page.fill('#wi-floors', '-20');
    await page.click('#wi-floors-go');
    await page.waitForSelector('#whatif .wi-err');
    if (await page.isVisible('#wi-apply')) throw new Error('Apply must be hidden for a refused change');
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser what-if: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
