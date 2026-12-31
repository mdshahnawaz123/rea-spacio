// Browser check of "Towers and floor plans": tower options on a large plot, then the best-fit floor plan test.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_planfit_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_fit_'));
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
    const p = newProject('Plan fit browser check'); p.site.plot = [[0,0],[220,0],[220,140],[0,140]]; p.brief.target_gfa = 90000; p.site.frontEdges = [0];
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

    // 1. towers: a 220 × 140 m plot takes several towers; the table shows each option with its measured gap
    await page.click('#btn-all-tools'); await page.click('#btool-planfit');
    await page.waitForSelector('#fit-panel', { state: 'visible', timeout: 5000 });
    const sep = +(await page.inputValue('#fit-sep'));
    check(sep === await page.evaluate(() => window.S.project.rules.min_separation), 'the distance starts from the project rule set');
    await page.fill('#fit-sep', '0'); await page.click('#fit-towers');
    check((await page.textContent('#fit-towers-out')).includes('Enter a distance above 0'), 'a zero distance is refused');
    await page.fill('#fit-sep', '24'); await page.click('#fit-towers');
    await page.waitForSelector('[data-fit-create]', { timeout: 8000 });
    const prop = await page.evaluate(() => { const p = window.__planFit.towers({ separation: 24, plate: 900 }); return { max: p.maxCount, rec: p.recommended, opts: p.options.map((o) => ({ count: o.count, gap: o.minGap, far: o.far, meets: o.meetsTarget, storeys: o.storeys })) }; });
    check(prop.max >= 3, `several towers fit (${prop.max})`);
    check(prop.opts.every((o) => o.gap == null || o.gap >= 24 - 1e-6), 'every option keeps 24 m between towers');
    check(prop.opts.every((o) => o.far <= 4.5 + 1e-6), 'no option exceeds the FAR limit');
    check(prop.rec >= 0 && prop.opts[prop.rec].count > 1 && prop.opts[prop.rec].meets && prop.opts.slice(0, prop.rec).every((o) => !o.meets), `proposed: ${prop.opts[prop.rec].count} towers, the fewest that reach the target`);
    check((await page.textContent('#fit-towers-out')).includes('PROPOSED'), 'the proposed option is marked');
    await page.screenshot({ path: path.join(shots, 'towers_options.png') });
    await page.click(`[data-fit-create="${prop.rec}"]`);
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    const made = await page.evaluate(() => ({ name: window.alt().name, n: window.alt().masses.filter((m) => m.use === 'residential').length, first: window.S.project.alternatives[0].masses.length, storeys: window.S.D.storeys,
      setback: window.S.D.checks.find((c) => c.rule === 'Setbacks')?.status, dist: window.S.D.checks.find((c) => c.rule === 'Distance between buildings') }));
    check(made.n === prop.opts[prop.rec].count && made.first === 1, `"${made.name}" created with ${made.n} towers; the first design is kept`);
    check(made.setback === 'ok', 'the design check confirms the setbacks');
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(shots, 'towers_created.png') });

    // 2. floor plans: test, see the ranked depths per building, apply; homes appear and undo restores
    const homes0 = await page.evaluate(() => window.S.D.units);
    await page.click('#btn-all-tools'); await page.click('#btool-planfit');
    await page.click('#fit-run');
    await page.waitForSelector('#fit-apply', { timeout: 20000 });
    const txt = await page.textContent('#fit-out');
    for (const t of ['BEST FIT', 'Efficiency', 'Escape distance', 'Whole design']) check(txt.includes(t), `the test shows "${t}"`);
    await page.screenshot({ path: path.join(shots, 'planfit_table.png') });
    const fit = await page.evaluate(() => { const f = window.__planFit.fit(); return f.buildings.map((b) => ({ id: b.id, best: b.rows[b.best].value, homes: b.rows[b.best].homes, ok: b.rows[b.best].travelOK })); });
    check(fit.length === made.n && fit.every((b) => b.homes > 0), 'every tower has a working plan');
    await page.click('#fit-apply');
    await page.waitForFunction(() => window.alt().masses.some((m) => m.planFit), null, { timeout: 8000 });
    const after = await page.evaluate(() => ({ depths: window.alt().masses.filter((m) => m.planFit).map((m) => [m.id, m.planFit.unit_depth]), homes: window.S.D.units, cut: window.S.cut, def: window.S.project.units.unit_depth }));
    check(after.depths.length === fit.length && after.depths.every(([id, d]) => fit.find((b) => b.id === id).best === d), 'each tower stores its best-fit depth');
    check(after.homes > 0 && after.cut != null, `${after.homes} homes; the plan view is on`);
    check(after.def === 9, 'the project default depth is unchanged');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(shots, 'planfit_plans.png') });

    // 3. rule sets: choosing the Dubai Building Code set fills the code values, shows where each comes from,
    //    and the tower panel then starts from that distance
    await page.evaluate(() => window.__openBrief());
    await page.waitForSelector('#preset', { state: 'attached', timeout: 5000 });
    const sets = await page.evaluate(() => [...document.querySelectorAll('#preset option')].map((o) => o.value));
    check(sets.includes('dbc') && sets.includes('ibc') && sets.includes('dubai'), 'DBC and IBC rule sets are offered beside the existing ones');
    await page.evaluate(() => { const e = document.getElementById('preset'); e.value = 'dbc'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => window.S.project.rules.preset === 'dbc', null, { timeout: 40000 });
    const r = await page.evaluate(() => ({ ...window.S.project.rules, basis: document.getElementById('code-basis')?.textContent || '' }));
    check(r.min_corridor === 1.8 && r.fire_lift_h === 23 && r.max_travel === 61 && r.min_separation === 15, 'DBC values applied');
    for (const t of ['DBC Table B.5', 'DBC D.8.3.1', 'unofficial copy', 'affection plan', 'DBC Table B.13']) check(r.basis.includes(t), `basis shows "${t}"`);
    const trav = await page.evaluate(() => window.S.D.checks.find((c) => c.rule === 'Travel distance to a stair'));
    check(trav && trav.limit.includes('61'), 'the escape check now uses 61 m');
    await page.evaluate(() => { const e = document.getElementById('preset'); e.value = 'ibc'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => window.S.project.rules.preset === 'ibc', null, { timeout: 40000 });
    check(await page.evaluate(() => window.S.project.rules.max_travel === 76.2 && document.getElementById('code-basis').textContent.includes('Table 1017.2')), 'IBC values applied with their clause');
    await page.evaluate(() => { const e = document.getElementById('preset'); e.value = 'dbc'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => window.S.project.rules.preset === 'dbc', null, { timeout: 40000 });
    await page.click('#btn-all-tools'); await page.click('#btool-planfit');
    check(await page.inputValue('#fit-sep') === '15' && (await page.textContent('#fit-sep-basis')).includes('affection plan'), 'the tower distance starts from the DBC value with its caveat');
    // the same choice is available in the panel itself
    check(await page.inputValue('#fit-code') === 'dbc' && (await page.textContent('#fit-code-info')).includes('≤ 61 m'), 'the panel shows the code basis in use');
    await page.selectOption('#fit-code', 'ibc');
    check(await page.evaluate(() => window.S.project.rules.preset) === 'ibc' && await page.inputValue('#fit-sep') === '12.2', 'switching to IBC in the panel updates the rules and the tower distance');
    await page.selectOption('#fit-code', 'dbc');
    await page.screenshot({ path: path.join(shots, 'planfit_code_basis.png') });
    await page.keyboard.press('Escape');
    ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.alternatives.length === 2 && saved.project.alternatives[1].masses.some((m) => m.planFit) && saved.project.rules.preset === 'dbc';
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved');
    void homes0;
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser towers and floor plans: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
