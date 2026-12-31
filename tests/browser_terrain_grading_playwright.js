// Browser check for Interactive 3D Terrain Grading & Pad Editor:
// creates synthetic sloped terrain, adds Upper & Lower terraces, adjusts elevation,
// steps buildings onto the graded terraces, and verifies cut/fill overlay in 3D.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8790 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_terrain_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject, uid } = await import('./web/js/model.js');
    const P = await import('./web/js/poly.js');
    const p = newProject('Terrain Grading Browser Check');
    p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
    p.alternatives = [{
      id: uid(),
      name: 'Terraced Blocks',
      created: Date.now(),
      masses: [
        { id: uid(), name: 'North Block', use: 'residential', floors: 4, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(30, 50, 70, 70) },
        { id: uid(), name: 'South Block', use: 'residential', floors: 4, ftf: 3.2, base: 0, autoBase: false, shapes: P.rect(30, 10, 70, 30) },
      ],
    }];
    process.stdout.write(JSON.stringify(p));
  `], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(payload) });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D && window.S?.scene, null, { timeout: 60000 });
    await page.evaluate(() => {
      document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel,#spacio-first-run-guide').forEach((e) => e.remove());
    });

    // Open Studio drawer -> Site pane
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="site"]');
    await page.click('#rail button[data-k="site"]');
    await page.waitForSelector('#slopeTer');

    // Create 10% sloped terrain uphill North
    await page.click('#slopeTer');
    await page.waitForSelector('#terApply');
    await page.fill('#terSlopePct', '10');
    await page.click('#terApply');
    await page.waitForFunction(() => !!window.S?.project?.site?.terrain && !!window.S?.scene?.terrainMesh, null, { timeout: 10000 });

    // Add Upper Terrace + Lower Terrace pads
    await page.waitForSelector('#addTerracePad');
    await page.click('#addTerracePad');
    await page.waitForFunction(() => (window.S?.project?.site?.gradingPads?.length || 0) === 1, null, { timeout: 10000 });
    await page.click('#addTerracePad');
    await page.waitForFunction(() => (window.S?.project?.site?.gradingPads?.length || 0) === 2, null, { timeout: 10000 });

    // Step buildings to terrain
    await page.click('#stepBldgsTer');
    await page.waitForFunction(() => {
      const ms = window.S?.project?.alternatives?.[0]?.masses || [];
      return ms.length === 2 && ms[0].base > ms[1].base + 2;
    }, null, { timeout: 10000 });

    // Show cut/fill overlay
    await page.click('#showCF');
    await page.waitForFunction(() => window.S?.overlay === 'earth', null, { timeout: 10000 });

    const state = await page.evaluate(() => {
      const ms = window.S.project.alternatives[0].masses;
      return {
        hasTerrainMesh: !!window.S.scene.terrainMesh,
        padMeshes: window.S.scene.padMeshes?.length || 0,
        hasPads: !!window.S.D.earth?.hasPads,
        padCount: window.S.D.earth?.pads?.length || 0,
        northBase: ms[0].base,
        southBase: ms[1].base,
        overlay: window.S.overlay,
      };
    });
    check(state.hasTerrainMesh, 'expected 3D terrain mesh');
    check(state.padMeshes === 2, `expected 2 3D grading pad meshes, got ${state.padMeshes}`);
    check(state.hasPads && state.padCount === 2, `expected 2 grading pads in earthworks, got ${state.padCount}`);
    check(state.northBase > state.southBase + 2, `expected North block higher than South block, got ${state.northBase} vs ${state.southBase}`);
    check(state.overlay === 'earth', 'expected earthworks cut/fill overlay active');

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser terrain grading: all checks passed', state);
    ok = true;
  } catch (err) {
    console.error('browser terrain grading FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
