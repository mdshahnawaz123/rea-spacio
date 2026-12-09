// Browser check of face push/pull on a floor range: 10 storeys, pull one wall out on floors 5–10 only.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_face_range_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_facerange_'));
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
    const p = newProject('Face floor-range browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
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
    await page.waitForTimeout(900);
    const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; };
    const outer = () => page.evaluate(() => window.alt().masses[0].shapes[0].outer);
    // screen position of a plan point at a height
    const px = (x, y, h) => page.evaluate(([x, y, h]) => {
      const sc = window.S.scene, c = sc.canvas.getBoundingClientRect();
      const v = new sc.cam.position.constructor(x, h, -y).project(sc.cam);
      return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height];
    }, [x, y, h]);
    // the wall that faces the camera most directly: {mid, n, len}
    const frontWall = () => page.evaluate(() => {
      const sc = window.S.scene, r = window.alt().masses[0].shapes[0].outer, cam = sc.cam.position;
      let best = null;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const dot = (cam.x - mid[0]) * n[0] + (-cam.z - mid[1]) * n[1];
        if (!best || dot > best.dot) best = { dot, edge: i, mid, n, len: L };
      }
      return best;
    });

    // 1. select the 10-storey building by clicking its roof; the floor bar appears
    const [rx, ry] = await px(50, 40, 32);
    await page.mouse.click(rx, ry);
    await page.waitForFunction(() => window.S.sel != null, null, { timeout: 10000 });
    await page.waitForSelector('#face-range', { state: 'visible', timeout: 5000 });
    check(await page.isChecked('#face-whole'), 'whole building is the default');

    // 2. choose floors 5 to 10
    await page.check('#face-some');
    await page.fill('#face-from', '5'); await page.dispatchEvent('#face-from', 'change');
    await page.fill('#face-through', '10'); await page.dispatchEvent('#face-through', 'change');
    check(await page.evaluate(() => window.S.scene.faceRangeActive()), 'the scene knows the floor range');

    // 3. hover a wall on the 7th floor: only floors 5–10 of that wall are highlighted
    const w = await frontWall();
    const [wx, wy] = await px(w.mid[0], w.mid[1], 22);
    await page.mouse.move(wx, wy, { steps: 4 });
    await page.waitForFunction(() => !!window.S.scene.faceHoverMesh, null, { timeout: 5000 });
    check((await page.evaluate(() => window.S.scene.hint)).includes('5'), 'the hint names the floors');
    await page.screenshot({ path: path.join(shots, 'face_range_hover.png') });

    // 4. drag it 5 m out: two stacked volumes, 4 floors unchanged below, 6 larger floors above
    const [tx, ty] = await px(w.mid[0] + w.n[0] * 5, w.mid[1] + w.n[1] * 5, 22);
    await page.mouse.down(); await page.mouse.move((wx + tx) / 2, (wy + ty) / 2, { steps: 4 }); await page.mouse.move(tx, ty, { steps: 4 }); await page.mouse.up();
    await page.waitForFunction(() => window.alt().masses.length === 2, null, { timeout: 8000 });
    const parts = await page.evaluate(() => window.alt().masses.map((m) => ({ floors: m.floors, base: m.base || 0, outer: m.shapes[0].outer, group: m.group || m.groupId || null })).sort((a, b) => a.base - b.base));
    check(parts[0].floors === 4 && parts[1].floors === 6, `4 floors below, 6 above (${parts.map((p) => p.floors)})`);
    check(Math.abs(area(parts[0].outer) - 400) < 0.01, 'floors 1–4 keep 20 × 20 m');
    const grew = area(parts[1].outer) - 400;
    check(grew > 60 && grew < 150, `floors 5–10 grew by ${grew.toFixed(0)} m2 (about 20 m × 5 m)`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shots, 'face_range_pulled.png') });

    // 5. undo returns to one 10-storey block
    await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
    await page.waitForFunction(() => window.alt().masses.length === 1 && window.alt().masses[0].floors === 10, null, { timeout: 5000 });
    ok = true;
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser face floor range: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
