// Browser check of the Landscape panel and the undo of What-if assumption changes, with Playwright.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_landscape_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_landscape_'));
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
    const p = newProject('Landscape browser check'); p.site.plot = [[0,0],[100,0],[100,80],[0,80]];
    const t = createBuilding([[40,30],[60,30],[60,50],[40,50]], { name: 'Tower', use: 'residential', floors: 10, ftf: 3.2, details: { ...DETAIL_DEFAULTS, ground_height: 4 } });
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: [t] }]; p.activeAlt = 'altA';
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
    await page.waitForSelector('#landscape-btn', { state: 'attached', timeout: 60000 });
    await page.click('#btn-all-tools'); await page.click('#landscape-btn');
    await page.waitForSelector('#landscape', { state: 'visible' });
    check((await page.textContent('#ls-list')).includes('No zones yet'), 'empty list');

    // 1. lawn by a real mouse drag on the 3D view (top view), from plot (5,5) to (35,25): 600 m²
    await page.selectOption('#ls-kind', 'lawn');
    await page.click('#ls-rect');
    await page.waitForTimeout(800);
    const px = (x, y) => page.evaluate(([x, y]) => {
      const sc = window.S.scene, c = sc.canvas.getBoundingClientRect();
      const v = new sc.cam.position.constructor(x, 0, -y).project(sc.cam);
      return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height];
    }, [x, y]);
    const [ax, ay] = await px(5, 5), [bx, by] = await px(35, 25);
    await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 }); await page.mouse.move(bx, by, { steps: 5 }); await page.mouse.up();
    await page.waitForFunction(() => window.alt().landscape?.zones?.length === 1, null, { timeout: 10000 });
    // the app snaps corners to nearby lines (setbacks, plot edges), so compare with the outline actually stored
    const { lawn, ringArea, ring } = await page.evaluate(() => {
      const r = window.alt().landscape.zones[0].ring;
      let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; }
      return { lawn: window.S.D.landscape.byKind.lawn, ringArea: Math.abs(a) / 2, ring: r };
    });
    console.log('lawn outline', JSON.stringify(ring), 'area', lawn.toFixed(1));
    check(Math.abs(lawn - ringArea) < 0.01, 'figure equals the drawn outline area');
    check(lawn > 450 && lawn < 700, 'lawn from a 30 × 20 m drag, got ' + lawn);
    check(await page.evaluate(() => window.S.tool === 'select' && !window.__landscapeShape), 'tool back to select, hook cleared');

    // 2. tree row (through the same hook the line tool calls), roof garden on the selected tower
    await page.click('#ls-row');
    await page.evaluate(() => window.__landscapePath({ points: [[5, 70], [45, 70]] }));
    check((await page.evaluate(() => window.S.D.landscape.trees)) === 6, 'tree row of 6 (every 8 m over 40 m)');
    await page.evaluate(() => window.selectBuilding(window.alt().masses[0].id));
    await page.click('#ls-roof');
    await page.waitForFunction(() => window.S.D.landscape.roofSoft > 250);
    const meshes = await page.evaluate(() => window.S.scene.gLand.children.length);
    check(meshes >= 4, '3D: lawn + roof garden + trunks + crowns, got ' + meshes);

    // 3. rates → cost; a target → a check row
    await page.click('#ls-settings summary');
    await page.fill('#ls-rate-lawn', '100'); await page.press('#ls-rate-lawn', 'Tab');
    await page.fill('#ls-rate-tree', '2000'); await page.press('#ls-rate-tree', 'Tab');
    await page.fill('#ls-target-min_green_pct', '30'); await page.press('#ls-target-min_green_pct', 'Tab');
    await page.waitForFunction(() => window.S.D.landscape.cost > 0);
    const fig = await page.textContent('#ls-figures');
    check(/Landscape cost[\s\S]*AED/.test(fig), 'cost shown');
    check(await page.evaluate(() => window.S.D.checks.some((c) => c.group === 'Landscape' && c.status === 'fail')), 'green target check fails (below 30%)');
    await page.screenshot({ path: path.join(shots, 'landscape_panel.png') });

    // 4. undo: removes the last change (the target), then the roof garden
    const und = () => page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
    await und();
    check((await page.evaluate(() => window.S.project.landscape?.targets?.min_green_pct ?? null)) === null, 'undo restores the target');
    await und(); await und(); await und(); // rates (2) and the roof garden
    check((await page.evaluate(() => window.alt().landscape.zones.filter((z) => z.level === 'roof').length)) === 0, 'undo removes the roof garden');

    // 5. What-if undo fix: an applied assumption change can be undone
    await page.click('#btn-all-tools'); await page.click('#whatif-btn');
    await page.selectOption('#wi-path', 'feasibility.sale_price');
    await page.fill('#wi-value', '15000');
    await page.click('#wi-value-go');
    await page.click('#wi-apply');
    check((await page.evaluate(() => window.S.project.feasibility.sale_price)) === 15000, 'what-if applied');
    await und();
    check((await page.evaluate(() => window.S.project.feasibility.sale_price)) !== 15000, 'undo restores the sale price (was not possible before)');

    // 6. the landscape is saved with the design option
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      const l = saved.project.alternatives[0].landscape;
      ok = !!l && l.zones.length === 1 && l.trees.length === 6;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'landscape saved with the design option');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser landscape: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
