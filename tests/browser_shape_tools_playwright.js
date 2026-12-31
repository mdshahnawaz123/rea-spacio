// Browser check of the Plot and Building shape chooser: rectangle, any shape (polygon) and line building, drawn with real mouse clicks.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_shape_tools_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_shapes_'));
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
    const p = newProject('Shape tools browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[5,5],[20,5],[20,15],[5,15]], { name: 'Existing', use: 'residential', floors: 3, ftf: 3.2, details: d });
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
    const px = (x, y) => page.evaluate(([x, y]) => {
      const sc = window.S.scene, c = sc.canvas.getBoundingClientRect();
      const v = new sc.cam.position.constructor(x, 0, -y).project(sc.cam);
      return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height];
    }, [x, y]);
    const clickAt = async (x, y, opts) => { const [sx, sy] = await px(x, y); await page.mouse.move(sx, sy, { steps: 3 }); await page.mouse.click(sx, sy, opts); await page.waitForTimeout(120); };
    const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; };

    // 1. the Building tool now offers three shapes
    await page.click('#btool-building');
    await page.waitForSelector('#shape-chooser', { state: 'visible' });
    check((await page.locator('#shape-chooser [data-shape]').count()) === 3, 'rectangle, any shape and line offered for a building');
    check((await page.evaluate(() => window.S.tool)) === 'rect', 'rectangle is the first choice');
    await page.screenshot({ path: path.join(shots, 'shape_chooser_building.png') });

    // 2. any shape: an L-shaped building from six clicked corners, finished with Enter
    await page.click('#shape-chooser [data-shape="draw"]');
    check((await page.evaluate(() => window.S.tool)) === 'draw', 'polygon tool active');
    await page.waitForTimeout(900);
    for (const [x, y] of [[40, 30], [80, 30], [80, 45], [60, 45], [60, 70], [40, 70]]) await clickAt(x, y);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.S.D.masses.length === 2, null, { timeout: 10000 });
    const L = await page.evaluate(() => window.alt().masses[1].shapes[0].outer);
    check(L.length === 6, `L-shaped footprint has 6 corners (${L.length})`);
    check(Math.abs(area(L) - (40 * 15 + 20 * 25)) < 120, `area about 1,100 m2 (${area(L).toFixed(0)})`);
    check(!(await page.isVisible('#shape-chooser')), 'chooser closes when the shape is done');
    await page.screenshot({ path: path.join(shots, 'shape_any_building.png') });

    // 3. line: a building 10 m wide along a bent line, finished with a double-click; the choice is remembered
    await page.click('#btool-building');
    check((await page.evaluate(() => window.S.tool)) === 'draw', 'the last shape is remembered');
    await page.click('#shape-chooser [data-shape="path"]');
    await page.fill('#shape-width', '10');
    await page.dispatchEvent('#shape-width', 'change');
    await page.waitForTimeout(900);
    await clickAt(92, 20); await clickAt(92, 60);
    const [ex, ey] = await px(110, 75);
    await page.mouse.move(ex, ey, { steps: 3 }); await page.mouse.dblclick(ex, ey);
    await page.waitForFunction(() => window.S.D.masses.length === 3, null, { timeout: 10000 });
    const line = await page.evaluate(() => { const m = window.alt().masses[2]; return { path: !!m.pathDefinition, width: m.pathDefinition?.width, pts: m.pathDefinition?.points?.length, area: null, outer: m.shapes[0].outer }; });
    check(line.path && line.width === 10 && line.pts >= 3, `line building: ${line.pts} points, ${line.width} m wide`);
    check(area(line.outer) > 450 && area(line.outer) < 800, `footprint about 10 m × 63 m (${area(line.outer).toFixed(0)} m2)`);
    await page.screenshot({ path: path.join(shots, 'shape_line_building.png') });

    // 4. the Plot tool: rectangle or any shape (no line); a five-sided plot
    await page.click('#btool-plot'); await page.click('#plot-new-shape');      // the plot is built on: its sizes come first
    check((await page.locator('#shape-chooser [data-shape]').count()) === 2, 'plot: rectangle and any shape');
    await page.click('#shape-chooser [data-shape="draw"]');
    await page.waitForTimeout(900);
    for (const [x, y] of [[3, 3], [117, 3], [117, 50], [70, 87], [3, 87]]) await clickAt(x, y);
    await page.keyboard.press('Enter');
    await page.click('.modal-bg button:has-text("Replace")');   // a plot with designs is not replaced without asking
    await page.waitForFunction(() => window.S.project.site.plot.length === 5, null, { timeout: 10000 });
    check((await page.evaluate(() => window.S.D.masses.length)) === 3, 'drawing the plot did not add a building');
    await page.evaluate(() => window.sceneView('iso'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, 'shape_plot_and_buildings_3d.png') });

    // 5. undo removes the last drawn thing; Esc cancels a half-drawn shape without adding anything
    await page.click('#btool-building');
    await page.click('#shape-chooser [data-shape="draw"]');
    await page.waitForTimeout(600);
    await clickAt(10, 60); await clickAt(25, 60);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    check((await page.evaluate(() => window.S.D.masses.length)) === 3 && (await page.evaluate(() => window.S.tool)) === 'select', 'Esc cancels without adding a building');

    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.alternatives[0].masses.length === 3 && saved.project.site.plot.length === 5;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'the drawn buildings and plot are saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser shape tools: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
