// Browser check of plot editing: drag a corner, click a green dot to add a corner, Alt+click to delete one,
// edge lengths and plot shapes in the Plot drawer, undo, and new buildings lined up with the road edge.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_plot_edit_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_plotedit_'));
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
    const p = newProject('Plot edit browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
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
    const press = async (x, y) => { const [sx, sy] = await px(x, y); await page.mouse.move(sx, sy, { steps: 3 }); return [sx, sy]; };
    const plot = () => page.evaluate(() => window.S.project.site.plot.map((q) => q.map((v) => Math.round(v * 100) / 100)));
    await page.evaluate(() => document.getElementById('spacio-first-run-guide')?.remove());

    // 1. Click the plot: corner and edge-middle handles appear, and the Plot drawer shows the edge table
    const [cx, cy] = await press(70, 60); await page.mouse.click(cx, cy); await page.waitForTimeout(400);
    const kinds = await page.evaluate(() => window.S.scene.gHandles.children.map((o) => o.userData.h.kind));
    check(kinds.filter((k) => k === 'plotcorner').length === 4 && kinds.filter((k) => k === 'plotmid').length === 4, 'plot handles: ' + kinds.join(','));
    check(await page.locator('#plot-edit-card [data-edge-len]').count() === 4, 'edge table in the Plot drawer');

    // 2. Drag corner 3 (120, 90) out to (140, 100)
    let [sx, sy] = await press(120, 90);
    await page.mouse.down(); const [tx, ty] = await px(140, 100);
    await page.mouse.move(tx, ty, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400);
    let pl = await plot();
    check(Math.abs(pl[2][0] - 140) < 1.5 && pl[2][1] >= 89 && pl[2][1] <= 101, 'corner dragged (it may snap to line up with a corner): ' + JSON.stringify(pl[2]));
    check(await page.evaluate(() => window.S.scene.draft.length === 0), 'the drag outline is cleared');

    // 3. Click the green dot on edge 1 (bottom, road): a corner is added there and the road role covers both halves
    [sx, sy] = await press(60, 0); await page.mouse.click(sx, sy); await page.waitForTimeout(400);
    pl = await plot();
    check(pl.length === 5 && Math.abs(pl[1][1]) < 0.01, 'corner added on edge 1: ' + JSON.stringify(pl));
    check(JSON.stringify(await page.evaluate(() => window.S.project.site.frontEdges)) === '[0,1]', 'both halves of the road edge stay road');

    // 4. Alt+click that new corner deletes it again
    [sx, sy] = await press(pl[1][0], pl[1][1]); await page.keyboard.down('Alt'); await page.mouse.click(sx, sy); await page.keyboard.up('Alt'); await page.waitForTimeout(400);
    pl = await plot(); check(pl.length === 4, 'Alt+click deleted the corner');

    // 5. Ctrl+Z restores it, Ctrl+Y removes it again
    await page.focus('#vp'); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
    check((await plot()).length === 5, 'undo brings the corner back');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
    check((await plot()).length === 4, 'redo deletes it again');

    // 6. Type an edge length in the drawer
    await page.fill('#plot-edit-card [data-edge-len="0"]', '130'); await page.dispatchEvent('#plot-edit-card [data-edge-len="0"]', 'change'); await page.waitForTimeout(300);
    pl = await plot(); check(Math.abs(pl[1][0] - 130) < 0.01 && Math.abs(pl[1][1]) < 0.01, 'edge 1 is 130 m: ' + JSON.stringify(pl[1]));

    // 7. A U-shaped plot by dimensions
    await page.selectOption('#plot-edit-card [data-plot-shape-kind]', 'u'); await page.waitForTimeout(200);
    check(await page.locator('#plot-edit-card [data-plot-dim="cw"]').count() === 1, 'U shape asks for the notch');
    await page.click('#plot-edit-card [data-plot-shape-apply]'); await page.waitForTimeout(500);
    const u = await page.evaluate(() => ({ n: window.S.project.site.plot.length, area: window.S.D.plotArea, buildable: window.S.D.buildable.length }));
    check(u.n === 8 && Math.abs(u.area - (110 * 80 - 40 * 30)) < 1 && u.buildable >= 1, 'U plot: ' + JSON.stringify(u));

    // 8. On a plot turned 30°, a new building is placed square to the road edge
    await page.evaluate(() => { const a = Math.PI / 6, r = [[0,0],[110,0],[110,80],[0,80]].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]); window.S.scene.cb.plotEdited(r, [0], 'turned'); });
    const angle = await page.evaluate(async () => {
      const masses = () => window.S.project.alternatives.find((a) => a.id === window.S.altId).masses;
      window.S.panel = 'design'; document.querySelector('#rail button[data-k="design"]')?.click();
      const before = masses().length;
      document.querySelector('[data-add="tower"]')?.click();
      if (masses().length === before) return null;
      const m = masses().at(-1), r = m.shapes[0].outer;
      return Math.atan2(r[1][1] - r[0][1], r[1][0] - r[0][0]) * 180 / Math.PI;
    });
    check(angle !== null, 'a tower was added from the Design pane');
    check([30, -60, 120, -150].some((a) => Math.abs(angle - a) < 0.5), 'tower lined up with the road edge: ' + angle);

    // 9. AI redraw (built-in fallback here, no AI key) keeps every building inside the buildable area of the turned plot
    await page.evaluate(() => document.getElementById('btn-ai-redraw-exec')?.click());
    await page.waitForFunction(() => !document.getElementById('btn-ai-redraw-exec')?.disabled, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const redraw = await page.evaluate(async () => {
      const P = await import('/js/poly.js');
      const ms = window.S.project.alternatives.find((a) => a.id === window.S.altId).masses;
      return { n: ms.length, outside: ms.reduce((t, m) => t + P.regionArea(P.difference(m.shapes, window.S.D.buildable)), 0) };
    });
    check(redraw.n >= 1 && redraw.outside < 0.5, 'AI redraw stays inside the buildable area: ' + JSON.stringify(redraw));

    // 10. A generated point tower on the turned plot is square to the road
    await page.evaluate(() => document.querySelector('[data-gen-typology="point_tower"]')?.click());
    await page.waitForTimeout(800);
    const towerAngle = await page.evaluate(() => {
      const ms = window.S.project.alternatives.find((a) => a.id === window.S.altId).masses.filter((m) => m.base > 0);
      if (!ms.length) return null;
      const r = ms[0].shapes[0].outer; return Math.atan2(r[1][1] - r[0][1], r[1][0] - r[0][0]) * 180 / Math.PI;
    });
    check(towerAngle !== null && [30, -60, 120, -150].some((a) => Math.abs(towerAngle - a) < 0.5), 'generated tower square to the road: ' + towerAngle);

    // 11. Saved
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data || '{}');
      ok = (saved.project || saved)?.site?.plot?.length === 4;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'the edited plot is saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser plot edit: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
