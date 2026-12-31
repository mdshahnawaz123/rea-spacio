// Browser check of "Describe your building": written requirements are read, shown, then built as a new design option.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_requirements_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_req_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { createBuilding } = await import('./web/js/building.js');
    const { DETAIL_DEFAULTS } = await import('./web/js/parametric.js');
    const { doorSource } = await import('./web/js/doors.js');
    const p = newProject('Requirements browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[40,30],[60,30],[60,50],[40,50]], { name: 'Block', use: 'residential', floors: 10, ftf: 3.2, details: d });
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [a] }]; p.activeAlt = 'altA';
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
    await page.waitForSelector('#btool-building', { timeout: 60000 });
    await page.waitForFunction(() => window.S?.D?.masses?.length === 1, null, { timeout: 60000 });
    await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; });
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(600);

    // 1. open the panel from the tool bar; an empty box and nonsense are refused with a clear message
    await page.click('#btn-all-tools'); await page.click('#btool-describe');
    await page.waitForSelector('#req-panel', { state: 'visible', timeout: 5000 });
    await page.click('#req-read');
    check((await page.textContent('#req-out')).includes('Write the requirements first'), 'empty text refused');
    await page.fill('#req-text', 'make it beautiful');
    await page.click('#req-read');
    check((await page.textContent('#req-out')).includes('Nothing was understood'), 'nothing understood is said plainly');
    check(await page.locator('#req-create').count() === 0, 'no create button without requirements');

    // 2. real requirements: what was understood is shown before building
    await page.fill('#req-text', 'I want a 20 floor residential tower with a 2 storey retail podium, 30,000 m2 GFA and a helipad');
    await page.click('#req-read');
    await page.waitForSelector('#req-create', { timeout: 5000 });
    const out = await page.textContent('#req-out');
    for (const t of ['Podium + towers', '30,000 m²', '2 storeys', 'Not understood', 'helipad', '20 storeys']) check(out.includes(t), `preview shows "${t}"`);
    check(await page.evaluate(() => window.S.project.alternatives.length) === 1, 'nothing built yet');
    await page.screenshot({ path: path.join(shots, 'requirements_preview.png') });

    // 3. create: a new design option; the first design is untouched; the brief carries the figures
    await page.click('#req-create');
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    const st = await page.evaluate(() => ({ names: window.S.project.alternatives.map((a) => a.name), first: window.S.project.alternatives[0].masses.length, uses: window.alt().masses.map((m) => m.use),
      gfa: window.S.D.gfa, storeys: window.S.D.storeys, brief: window.S.project.brief, hidden: document.getElementById('req-panel').style.display }));
    check(st.names[1] === 'Brief: Podium + towers' && st.first === 1, `new option "${st.names[1]}", the old design is kept`);
    check(st.uses.includes('retail') && st.uses.includes('residential'), 'retail podium and residential towers');
    check(st.storeys === 20, `20 storeys (${st.storeys})`);
    check(st.gfa > 24000 && st.gfa < 34000, `GFA ${Math.round(st.gfa)} near 30,000`);
    check(st.brief.target_gfa === 30000 && st.brief.max_floors === 20 && st.brief.podium_floors === 2, 'the brief holds the figures');
    check(st.hidden === 'none', 'the panel closes');
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, 'requirements_created.png') });

    // 4. an example chip fills the box and reads it; the plot drawer button opens the same panel
    await page.click('#btn-all-tools'); await page.click('#btool-describe');
    await page.click('[data-req-ex="1"]');
    await page.waitForSelector('#req-create', { timeout: 5000 });
    check((await page.textContent('#req-out')).includes('Courtyard block'), 'example read');
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.getElementById('req-panel').style.display) === 'none', 'Escape closes');

    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.alternatives.length === 2 && saved.project.brief.target_gfa === 30000;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser requirements massing: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
