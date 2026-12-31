// Browser check of the GIS plot import (Site → Other ways to set the plot → Import GIS plot).
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_gis_plot_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_gis_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js');
    const I = await import('./web/js/plot-import.js');
    const p = newProject('GIS plot browser check'); p.alternatives = [];
    // a 100 x 60 m (approx.) plot near Dubai Marina, written in Dubai Local TM with its limits as attributes
    const o = { lat: 25.08, lon: 55.15 }, dLat = 60 / 6378137 * 180 / Math.PI, dLon = 100 / (6378137 * Math.cos(o.lat * Math.PI / 180)) * 180 / Math.PI;
    const ring = [[o.lon, o.lat], [o.lon + dLon, o.lat], [o.lon + dLon, o.lat + dLat], [o.lon, o.lat + dLat], [o.lon, o.lat]].map(([lon, lat]) => I.tmForward(lat, lon, I.CRS[3997]));
    const gj = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3997' } },
      features: [{ type: 'Feature', properties: { PLOT_NO: '3920451', FAR: '3.2', HEIGHT: 'G+14', SETBACK: '5', COVERAGE: 0.55, OWNER: 'n/a' }, geometry: { type: 'Polygon', coordinates: [ring] } }] };
    process.stdout.write(JSON.stringify({ p, gj }));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const { p: project, gj } = JSON.parse(projectJson);
  const file = path.join(dataDir, 'plot_3920451.geojson'); fs.writeFileSync(file, JSON.stringify(gj));
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project && window.S?.D, null, { timeout: 60000 });
    await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; });
    // the classic panels live in the Studio drawer
    await page.evaluate(() => { document.querySelectorAll('.welcome-modal,#welcome-modal,.onboarding,.onboarding-panel').forEach((e) => (e.style.display = 'none')); });
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#drawer-studio', { state: 'visible', timeout: 10000 });
    await page.click('#rail button[data-k="site"]');
    await page.waitForSelector('#gisIn', { state: 'attached', timeout: 10000 });
    await page.setInputFiles('#gisIn', file);
    await page.waitForSelector('#gisInfo', { state: 'attached', timeout: 15000 });
    const st = await page.evaluate(() => ({ area: Math.abs(window.S.project.site.plot.reduce((a, p, i, r) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2),
      origin: window.S.project.site.origin, brief: window.S.project.brief, ref: window.S.project.compliance.reference, plotNo: window.S.project.site.plot_number }));
    check(Math.abs(st.area - 5974.18) < 1.5, 'plot area ' + st.area);
    check(st.origin && Math.abs(st.origin.lat - 25.0803) < 0.001 && Math.abs(st.origin.lon - 55.1505) < 0.001, 'map location from Dubai Local TM: ' + JSON.stringify(st.origin));
    check(st.brief.max_far === 3.2 && st.brief.max_floors === 15 && st.brief.setback_front === 5 && st.brief.setback_rear === 5 && st.brief.max_coverage === 55, 'limits filled: ' + JSON.stringify(st.brief));
    check(st.plotNo === '3920451' && st.ref === 'Plot 3920451', 'plot number recorded');
    const info = await page.textContent('#gisInfo');
    check(info.includes('Dubai Local TM') && info.includes('FAR') && info.includes('kept as they were') && info.includes('OWNER'), 'import summary: ' + info);
    await page.screenshot({ path: path.join(shots, 'gis_plot_import.png') });
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    ok = true;
    console.log('browser GIS plot import: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    if (!ok) process.exitCode = 1;
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
