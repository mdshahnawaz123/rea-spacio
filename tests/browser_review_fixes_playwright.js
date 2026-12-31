// Review of T-060 to T-067 with real clicks: a street name is only text, picking on the ground works (zero point, wind), a noise
// result follows its sources also after an undo, an older project can still be saved, the hot year is really used.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9560 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_rf_'));
const shots = process.env.SPACIO_SHOTS || path.join(root, 'output', 'review_fixes');
fs.mkdirSync(shots, { recursive: true });
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const py = process.env.PYTHON || 'C:\\3EH\\masterplan_twin\\backend\\.venv\\Scripts\\python.exe';
  const server = spawn(py, ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    check((await get(`${base}/api/projects`)) === 200, 'Server did not start');
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [], page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));

    const calls = [];
    // one year of simple weather, made here: no outside service is asked
    await page.route('**/api/climate**', (route) => {
      const q = new URL(route.request().url()).searchParams, year = Number(q.get('year') || 2023); calls.push(route.request().url());
      if (q.get('years')) return route.fulfill({ json: { years: [], hottest: { year: 2021, mean_t: 30 }, coolest: { year: 2019, mean_t: 27 }, source: 'test' } });
      const n = 8760, o = { lat: 25.2, lon: 55.3, year, utc_offset_s: 14400, time: [], t: [], rh: [], ghi: [], dni: [], dhi: [], ws: [], wd: [], source: 'test' };
      for (let k = 0; k < n; k++) { const d = new Date(Date.UTC(2023, 0, 1, k)), h = d.getUTCHours(), s = Math.max(0, Math.sin((h - 6) / 12 * Math.PI)); o.time.push(`${year}${d.toISOString().slice(4, 16)}`); o.t.push((year === 2021 ? 34 : 26) + 5 * s); o.rh.push(50); o.ghi.push(800 * s); o.dni.push(600 * s); o.dhi.push(150 * s); o.ws.push(3 + (k % 5)); o.wd.push((k * 37) % 360); }
      return route.fulfill({ json: o });
    });
    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js'), { makeStreet } = await import('/js/streets.js');
      const p = newProject('Review fixes');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]]; p.site.origin = { lat: 25.2, lon: 55.3 };
      const box = (id, x, y, w, d) => ({ id, name: id, use: 'residential', base: 0, floors: 4, ftf: 3.2, shapes: [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }] });
      p.alternatives = [{ id: 'a1', name: 'A', masses: [box('North', 20, 54, 50, 18), box('South', 20, 8, 50, 18)], streets: [makeStreet([[5, 40], [95, 40]], 'homes', '<img src=x onerror="window.__ran=1">')] }];
      p.activeAlt = 'a1'; p.energy = { ach: 0 };
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    check(id, 'a project with air changes 0 can be saved');
    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length && window.__streetSection, null, { timeout: 90000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => { document.querySelector('#spacio-first-run-guide')?.remove(); });
    const open = async (b) => { if (!(await page.isVisible(b))) await page.click('#btn-all-tools'); await page.click(b); await page.waitForTimeout(250); };
    const ground = (x, y) => page.evaluate(([gx, gy]) => { const sc = window.S.scene, v = sc.cam.position.clone().set(gx, 0, -gy).project(sc.cam), r = sc.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y]);

    // 1. street name
    await open('#btool-street-section');
    await page.waitForSelector('#ss-svg-wrap svg');
    check(await page.evaluate(() => window.__ran !== 1 && !document.querySelector('#ss-svg-wrap img')), 'a street name must never run as code');
    // 2. zero point picked on the ground
    await page.click('#ss-zp-pick');
    const at = await ground(85, 60); await page.mouse.click(at[0], at[1]); await page.waitForTimeout(300);
    const zp = await page.evaluate(() => [Number(document.querySelector('#ss-zp-x').value), Number(document.querySelector('#ss-zp-y').value)]);
    check(Math.hypot(zp[0] - 85, zp[1] - 60) < 1.5, `the clicked point is taken: ${zp}`);
    await page.screenshot({ path: path.join(shots, 'zero_point.png') });
    await page.click('#ss-close');

    // 3. noise: out of date after a new source, also after an undo of it
    await open('#btool-noise');
    const run = async () => { await page.evaluate(() => { window.S.analysis.noise = undefined; delete window.S.analysis.noise; }); await page.click('#ns-run'); await page.waitForFunction(() => window.S.analysis.noise?.result?.units, null, { timeout: 90000 }); await page.waitForTimeout(400); return page.evaluate(() => window.S.analysis.noise.result.maxLevel); };
    const stale = () => page.evaluate(async () => { const { studyKey } = await import('/js/metrics.js'), S = window.S; return S.analysis.noise.hash !== studyKey('noise', S.hash, S.project, window.alt()); });
    const quiet = await run(); check(!(await stale()), 'fresh result');
    await page.fill('#ns-level', '110'); await page.click('#ns-add-pt');
    const g = await ground(10, 14); await page.mouse.click(g[0], g[1]); await page.waitForTimeout(300);
    check(await page.evaluate(() => window.S.project.noiseSources?.length === 1), 'the source is placed'); check(await stale(), 'out of date after a new source');
    const loud = await run(); check(loud > quiet + 3 && !(await stale()), `louder with the source: ${quiet} -> ${loud}`);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
    check(await page.evaluate(() => !(window.S.project.noiseSources?.length)), 'the source is undone');
    // the old, louder answer must not stay as the current one: it is out of date, or already worked out again (live studies)
    await page.waitForTimeout(2500);
    const after = await page.evaluate(() => window.S.analysis.noise.result.maxLevel);
    check((await stale()) || Math.abs(after - quiet) < 0.1, `after the undo: ${after} dB, before the source ${quiet} dB`);
    await page.click('#ns-close');

    // 4. wind: ask a point on the ground
    await open('#btool-wind-filter');
    await page.click('#wf-run'); await page.waitForFunction(() => window.S.analysis.wind?.result?.rose, null, { timeout: 180000 }); await page.waitForTimeout(500);
    await page.click('#wf-ask');
    const w = await ground(12, 30); await page.mouse.click(w[0], w[1]); await page.waitForTimeout(400);
    check(await page.evaluate(() => /%/.test(document.querySelector('#wf-ask-result')?.textContent || '')), 'the clicked point gives an answer');
    await page.screenshot({ path: path.join(shots, 'wind_point.png') });
    await page.click('#wf-close');

    // 5. the hottest year is really used for heat stress
    await open('#btool-climate-shift');
    await page.selectOption('#cs-year-mode', 'hot'); await page.click('#cs-apply'); await page.waitForTimeout(400); await page.click('#cs-close');

    // 5b. roof areas on the real roof
    await open('#btool-roof-uses'); await page.click('#ru-apply'); await page.waitForTimeout(400);
    const over = await page.evaluate(async () => { const P = await import('/js/poly.js'), S = window.S, z = S.project.roofZones, x = S.D.masses.find((q) => q.m.id === z[0].massId); return [z.length, P.regionArea(P.intersect(z.flatMap((q) => q.shapes), x.floorData.at(-1).layout.cores)), P.regionArea(x.floorData.at(-1).layout.cores)]; });
    check(over[0] >= 3 && over[1] < 0.05 && over[2] > 5, `roof areas off the cores: ${over}`);
    await page.screenshot({ path: path.join(shots, 'roof.png') });

    // 6. the hottest year is really used for heat stress
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.click('#rail button[data-k="analyse"]'); await page.waitForSelector('button[data-run="utci"]'); await page.click('button[data-run="utci"]');
    await page.waitForFunction(() => window.S.analysis.utci?.result, null, { timeout: 60000 });
    const heat = await page.evaluate(() => { const r = window.S.analysis.utci.result; return { badge: r.climateShiftBadge || '', source: r.source || '', mean: r.meanUtci }; });
    check(/2021/.test(heat.badge), `the year is named: ${JSON.stringify(heat)}`);
    check(calls.some((u) => /year=2021/.test(u)), 'and the weather of that year was asked for'); check(heat.mean > 33, `the hotter weather is in the result: ${heat.mean}`);

    check(!errors.length, 'Page errors: ' + errors.join('; '));
    console.log('browser_review_fixes_playwright.js PASS');
  } finally {
    if (browser) await browser.close();
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => { console.error(err); process.exit(1); });
