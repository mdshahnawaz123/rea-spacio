// Browser check of direct face push/pull: hover highlights a wall, dragging it pushes or pulls that face, the roof still moves the building.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_face_pushpull_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_face_'));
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
    const p = newProject('Face push-pull browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[40,30],[60,30],[60,50],[40,50]], { name: 'Block', use: 'residential', floors: 5, ftf: 3.2, details: d });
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

    // 1. select the building by clicking its roof
    const [rx, ry] = await px(50, 40, 16);
    await page.mouse.click(rx, ry);
    await page.waitForFunction(() => window.S.sel != null, null, { timeout: 10000 });
    const before = await outer();
    check(Math.abs(area(before) - 400) < 0.01, 'starts as 20 × 20 m');

    // 2. hover a wall: the face is highlighted and the hint explains it
    const w = await frontWall();
    const [wx, wy] = await px(w.mid[0], w.mid[1], 8);
    await page.mouse.move(wx, wy, { steps: 4 });
    await page.waitForFunction(() => !!window.S.scene.faceHoverMesh, null, { timeout: 5000 });
    check((await page.evaluate(() => window.S.scene.faceHoverKey)).split(':')[1] === String(w.edge), 'the wall under the pointer is highlighted');
    check((await page.evaluate(() => window.S.scene.hint)).includes('push or pull'), 'hint: drag this face to push or pull');
    await page.screenshot({ path: path.join(shots, 'face_hover_highlight.png') });

    // 3. drag that wall 6 m outward: the footprint grows by about 20 m × 6 m; nothing else moves
    const [tx, ty] = await px(w.mid[0] + w.n[0] * 6, w.mid[1] + w.n[1] * 6, 8);
    await page.mouse.down(); await page.mouse.move((wx + tx) / 2, (wy + ty) / 2, { steps: 4 }); await page.mouse.move(tx, ty, { steps: 4 }); await page.mouse.up();
    await page.waitForFunction(() => { const r = window.alt().masses[0].shapes[0].outer; let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2 > 440; }, null, { timeout: 10000 });
    const pulled = await outer();
    const grew = area(pulled) - 400;
    check(grew > 80 && grew < 170, `pulled out: +${grew.toFixed(0)} m2 (about 20 m × 6 m)`);
    const far = (w.edge + 2) % 4, far2 = (w.edge + 3) % 4;
    check([far, far2].every((k) => Math.abs(pulled[k][0] - before[k][0]) < 0.01 && Math.abs(pulled[k][1] - before[k][1]) < 0.01), 'the opposite wall did not move');
    await page.screenshot({ path: path.join(shots, 'face_pulled.png') });

    // 4. push it back in by 3 m, then undo twice returns to the start
    const w2 = await frontWall();
    const [ux, uy] = await px(w2.mid[0], w2.mid[1], 8), [vx, vy] = await px(w2.mid[0] - w2.n[0] * 3, w2.mid[1] - w2.n[1] * 3, 8);
    await page.mouse.move(ux, uy, { steps: 3 }); await page.mouse.down(); await page.mouse.move(vx, vy, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(400);
    const pushed = await outer();
    check(area(pushed) < area(pulled) - 30, `pushed in: ${area(pushed).toFixed(0)} m2 < ${area(pulled).toFixed(0)} m2`);
    const und = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await page.waitForTimeout(300); };
    await und(); await und();
    check(Math.abs(area(await outer()) - 400) < 0.01, 'two undos return to 20 × 20 m');

    // 5. dragging the roof still moves the whole building, keeping its shape
    const [r1x, r1y] = await px(50, 40, 16), [r2x, r2y] = await px(58, 40, 16);
    await page.mouse.move(r1x, r1y, { steps: 3 }); await page.mouse.down(); await page.mouse.move((r1x + r2x) / 2, (r1y + r2y) / 2, { steps: 4 }); await page.mouse.move(r2x, r2y, { steps: 4 }); await page.mouse.up();
    await page.waitForTimeout(400);
    const moved = await outer();
    check(Math.abs(area(moved) - 400) < 0.01, 'roof drag keeps the shape');
    const cx = moved.reduce((t, p) => t + p[0], 0) / 4;
    check(cx > 53, `roof drag moved the building (centre x ${cx.toFixed(1)}, was 50)`);

    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      const r = saved.project.alternatives[0].masses[0].shapes[0].outer;
      ok = Math.abs(r.reduce((t, p) => t + p[0], 0) / 4 - cx) < 0.01;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser face push-pull: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
