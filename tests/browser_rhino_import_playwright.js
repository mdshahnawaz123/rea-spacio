// Browser check for native Rhino (.3dm) file import via Assets drawer:
// imports plot boundary + inner hole + 2 building extrusions into live 3D workspace.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8780 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_rhino_'));
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const sample3dmPath = path.join(dataDir, 'concept_massing.3dm');
  const payload = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const { loadRhino3dm } = await import('./web/js/rhino-import.js');
    const rh = await loadRhino3dm();
    const doc = new rh.File3dm();
    doc.settings().modelUnitSystem = rh.UnitSystem.Meters;
    const mkRect = (x0,y0,x1,y1) => { const pl = new rh.Polyline(5); for (const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]]) pl.add(x,y,0); return pl.toNurbsCurve(); };
    const addL = (n) => { const l = new rh.Layer(); l.name = n; return doc.layers().add(l); };
    const lSite = addL('Site'), lRes = addL('Residential'), lRet = addL('Retail');
    const add = (g, li, name, u={}) => { const a = new rh.ObjectAttributes(); a.layerIndex = li; a.name = name; for (const [k,v] of Object.entries(u)) a.setUserString(k, String(v)); doc.objects().add(g, a); };
    add(mkRect(0, 0, 120, 80), lSite, 'Plot');
    add(mkRect(50, 30, 70, 50), lSite, 'Plot hole');
    add(rh.Extrusion.create(mkRect(10, 10, 40, 35), 25.6, true), lRes, 'West Tower', { use: 'residential', floors: 8, ftf: 3.2 });
    add(rh.Extrusion.create(mkRect(80, 10, 110, 35), 9.0, true), lRet, 'East Podium', { use: 'retail', floors: 2, ftf: 4.5 });
    fs.writeFileSync(${JSON.stringify(sample3dmPath)}, Buffer.from(doc.toByteArray()));
    doc.delete();
    const p = newProject('Rhino 3DM Browser Check');
    p.alternatives = [];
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

    await page.click('#btn-all-tools'); await page.click('[data-drawer="assets"]');
    await page.setInputFiles('#spacio-file-3dm', sample3dmPath);
    await page.waitForSelector('#rhApply', { timeout: 20000 });

    const modalText = await page.locator('.modal').textContent();
    check(modalText.includes('2 3D volumes'), `expected 2 3D volumes in modal, got: ${modalText}`);
    check(modalText.includes('2 closed curves'), `expected 2 closed curves in modal, got: ${modalText}`);

    await page.click('#rhApply');
    await page.waitForFunction(() => (window.S?.D?.masses?.length || 0) === 2, null, { timeout: 15000 });

    const state = await page.evaluate(() => ({
      plotArea: Math.round(window.S.D.plotArea),
      holes: window.S.D.plot[0]?.holes?.length || 0,
      masses: window.S.D.masses.map((x) => ({ name: x.m.name, use: x.m.use, floors: x.m.floors, gfa: Math.round(x.gfa) })),
      gfa: Math.round(window.S.D.gfa),
    }));
    check(Math.abs(state.plotArea - 9600) <= 5, `expected plotArea ~9600, got ${state.plotArea}`);
    check(state.holes === 1, `expected 1 plot hole imported from .3dm, got ${state.holes}`);
    check(state.masses.length === 2, `expected 2 imported masses, got ${state.masses.length}`);
    check(state.gfa > 7000, `expected GFA > 7000 m², got ${state.gfa}`);

    check(!errors.length, `page errors: ${errors.join('; ')}`);
    await browser.close();
    console.log('browser rhino 3dm import: all checks passed', state);
    ok = true;
  } catch (err) {
    console.error('browser rhino 3dm import FAIL:', err);
  } finally {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(ok ? 0 : 1);
  }
})();
