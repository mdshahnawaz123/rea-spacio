// Browser check of floor plans from a prompt (Atelier): real plans drawn in the building outline, chosen, and made a design option.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_atelier_plans_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_plans_'));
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
    const p = newProject('Atelier plans browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
    const d = { ...DETAIL_DEFAULTS, ground_height: 4 };
    const a = createBuilding([[20,30],[92,30],[92,51],[20,51]], { name: 'Slab', use: 'residential', floors: 8, ftf: 3.2, details: d });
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
    const outline = await page.evaluate(() => JSON.stringify(window.alt().masses[0].shapes));

    // 1. the workflow: a prompt wired into the floor plan block; the building of the design is offered
    await page.evaluate(() => document.getElementById('btn-atelier').click());
    await page.waitForSelector('#atelier', { state: 'visible', timeout: 5000 });
    await page.click('[data-flow="plan_options"]');
    await page.waitForSelector('[data-type="plans"]', { timeout: 5000 });
    check((await page.textContent('[data-type="plans"] [data-set="building"]')).includes('Slab'), 'the building is offered by name');
    await page.fill('[data-type="text"] textarea', 'Mostly 2-bed with some 1-bed, about 12 apartments per floor, with a rooftop cinema');
    await page.click('[data-type="plans"] [data-run]');
    await page.waitForFunction(() => window.__atelier.board().nodes.find((n) => n.type === 'plans').status === 'done', null, { timeout: 30000 });
    const p = await page.evaluate(() => { const n = window.__atelier.board().nodes.find((x) => x.type === 'plans'); return { n: n.output.images.length, png: n.output.images.every((s) => s.startsWith('data:image/png') && s.length > 8000), r: n.data.result }; });
    check(p.n >= 2 && p.n <= 4 && p.png, `${p.n} floor plan options drawn as pictures`);
    check(p.r.options[0].title === 'Closest to your brief' && new Set(p.r.options.map((o) => o.depth)).size === p.n, 'the first answers the prompt; all are different plans');
    check(p.r.options.every((o) => o.planFit.mix.b2.share === 60 && o.planFit.mix.b1.share === 40 && o.homes > 0), 'every option uses the mix from the prompt');
    const txt = await page.textContent('[data-type="plans"] .at-body');
    check(txt.includes('Unit mix') && txt.includes('2 Bed 60%') && txt.includes('rooftop cinema') && txt.includes('homes per floor'), 'the block shows what was understood, what was not, and the figures');
    check(p.r.options.every((o) => o.rooms && o.rooms.homes === o.homes && o.rooms.homesOK <= o.rooms.homes) && /Rooms: \d+ of \d+ homes meet the DBC room sizes/.test(txt), 'each option reports how many homes meet the DBC room sizes');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, 'atelier_plans.png') });
    // the plan picture itself, full size
    await page.evaluate(() => { const n = window.__atelier.board().nodes.find((x) => x.type === 'plans'); window.__planPng = n.output.images[0]; });
    const b64 = (await page.evaluate(() => window.__planPng)).split(',')[1];
    fs.writeFileSync(path.join(shots, 'atelier_plan_option1.png'), Buffer.from(b64, 'base64'));

    // 2. pick the second option and create a design option with it
    await page.click('[data-type="plans"] .thumbs img >> nth=1');
    const want = p.r.options[1];
    await page.click('[data-type="plans"] [data-apply]');
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    const made = await page.evaluate(() => ({ name: window.alt().name, m: window.alt().masses[0], first: window.S.project.alternatives[0].masses[0], homes: window.S.D.units, floors: window.alt().masses[0].floors,
      perFloor: (window.S.D.masses[0].floorData ? window.S.D.masses[0].floorData[1].layout : window.S.D.masses[0].layout).units.length, projMix: window.S.project.units.mix.b2.share }));
    check(made.name.includes(want.title), `new design option “${made.name}”`);
    check(JSON.stringify(made.m.shapes) === outline && JSON.stringify(made.first.shapes) === outline, 'the building outline is unchanged in both options');
    check(made.m.planFit.unit_depth === want.planFit.unit_depth && made.m.planFit.mix.b2.share === 60 && made.m.details.spaces, 'the chosen plan is stored on the building');
    check(!made.first.planFit, 'the original design option is untouched');
    check(made.perFloor === want.homes, `the design shows the plan as drawn: ${made.perFloor} homes per floor`);
    check(made.projMix === 35, 'the project unit mix is not changed');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(shots, 'atelier_plan_applied.png') });

    // 3. without a prompt it still draws best-fit plans; a design with no homes says so
    await page.evaluate(() => { window.__atelier.open(); });
    await page.waitForTimeout(300);
    await page.evaluate(async () => { const G = window.__atelier.board(); G.edges.length = 0; window.__atelier.redraw(); });
    await page.click('[data-type="plans"] [data-run]');
    await page.waitForFunction(() => { const n = window.__atelier.board().nodes.find((x) => x.type === 'plans'); return n.status === 'done' && n.data.result.options[0].title === 'Best fit'; }, null, { timeout: 30000 });
    check(await page.evaluate(() => !window.__atelier.board().nodes.find((x) => x.type === 'plans').data.result.options[0].planFit.mix), 'no prompt: best fit with the project mix');

    for (let i = 0; i < 40 && !ok; i++) {
      const saved = JSON.parse((await get(`${base}/api/projects/${created.id}`)).data);
      ok = saved.project.alternatives.length === 2 && !!saved.project.alternatives[1].masses[0].planFit?.mix;
      if (!ok) await new Promise((r) => setTimeout(r, 250));
    }
    check(ok, 'saved');
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser atelier floor plans: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
