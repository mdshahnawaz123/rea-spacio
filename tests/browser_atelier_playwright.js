// Browser check of the Atelier node canvas. The local image engine is stood in for at the network edge; everything else is real.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_atelier_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_atelier_'));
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
    const p = newProject('Atelier browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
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
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const sent = [];
    let engineUp = false;   // the test stands in for the local image engine at the network edge
    await page.route('**/api/ai/render', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}'); sent.push(body);
      if (!engineUp) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Local render failed: connection refused' }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, provider: 'comfyui', rendered_image_b64: PNG }) });
    });
    const projBefore = await page.evaluate(() => JSON.stringify(window.S.project.alternatives.map((a) => a.masses.length)));

    // 1. open: an empty board offers the workflows; the engine chip says it is not running (none in this test)
    await page.evaluate(() => document.getElementById('btn-atelier').click());
    await page.waitForSelector('#atelier', { state: 'visible', timeout: 5000 });
    await page.waitForFunction(() => /not running|not reachable/.test(document.getElementById('at-engine').textContent), null, { timeout: 8000 });
    check((await page.textContent('#at-empty')).includes('Brief to concept package'), 'the empty board offers workflows');

    // 2. build by hand: a text block wired into a generate block by dragging dot to dot
    await page.click('[data-add="text"]'); await page.click('[data-add="generate"]');
    const ids = await page.evaluate(() => window.__atelier.board().nodes.map((n) => [n.id, n.type]));
    const tId = ids.find((x) => x[1] === 'text')[0], gId = ids.find((x) => x[1] === 'generate')[0];
    // move the generate block to the right so the two do not overlap
    const gh = await page.locator(`[data-node="${gId}"] [data-grab] b`).boundingBox();
    await page.mouse.move(gh.x + 5, gh.y + 5); await page.mouse.down(); await page.mouse.move(gh.x + 400, gh.y + 60, { steps: 6 }); await page.mouse.up();
    check(await page.evaluate((id) => window.__atelier.board().nodes.find((n) => n.id === id).x, gId) > 300, 'a block can be dragged');
    await page.fill(`[data-node="${tId}"] textarea`, 'Stone and glass tower at dusk');
    const out = await page.locator(`[data-node="${tId}"] .at-port.out`).boundingBox(), inp = await page.locator(`[data-node="${gId}"] .at-port.in[data-port="prompt"]`).boundingBox();
    await page.mouse.move(out.x + 8, out.y + 8); await page.mouse.down(); await page.mouse.move((out.x + inp.x) / 2, out.y + 30, { steps: 5 }); await page.mouse.move(inp.x + 8, inp.y + 8, { steps: 5 }); await page.mouse.up();
    check(await page.evaluate(() => window.__atelier.board().edges.length) === 1, 'dragging from an output dot to an input dot connects the blocks');
    // a wrong connection is refused with the reason: text into the image input
    const inp2 = await page.locator(`[data-node="${gId}"] .at-port.in[data-port="reference"]`).boundingBox();
    await page.mouse.move(out.x + 8, out.y + 8); await page.mouse.down(); await page.mouse.move(inp2.x + 8, inp2.y + 8, { steps: 8 }); await page.mouse.up();
    check(await page.evaluate(() => window.__atelier.board().edges.length) === 1 && (await page.textContent('#at-toast')).includes('takes an image'), 'a text wire into an image input is refused and explained');

    // 3. generate with the engine down: the error stays on the block, no picture is invented
    await page.click(`[data-node="${gId}"] [data-run]`);
    await page.waitForFunction((id) => window.__atelier.board().nodes.find((n) => n.id === id).status === 'error', gId, { timeout: 8000 });
    const errText = await page.textContent(`[data-node="${gId}"] .err`);
    check(errText.includes('Local render failed') && errText.includes('ComfyUI') && await page.locator(`[data-node="${gId}"] img`).count() === 0, 'engine down: the reason is shown and there is no picture');
    check(sent[0].provider === 'local' && sent[0].prompt === 'Stone and glass tower at dusk' && sent[0].style === 'photoreal_daylight', 'the request went to the local engine only, with the wired text');

    // 4. engine up: two variations, pick the second, editing the text marks the result out of date
    engineUp = true;
    await page.fill(`[data-node="${gId}"] [data-set="count"]`, '2'); await page.dispatchEvent(`[data-node="${gId}"] [data-set="count"]`, 'change');
    await page.click(`[data-node="${gId}"] [data-run]`);
    await page.waitForFunction((id) => window.__atelier.board().nodes.find((n) => n.id === id).status === 'done', gId, { timeout: 8000 });
    check(await page.locator(`[data-node="${gId}"] .thumbs img`).count() === 2, 'two variations shown');
    await page.click(`[data-node="${gId}"] .thumbs img >> nth=1`);
    check(await page.evaluate((id) => window.__atelier.board().nodes.find((n) => n.id === id).output.pick, gId) === 1, 'a variation can be picked');
    await page.fill(`[data-node="${tId}"] textarea`, 'Stone and glass tower at dawn');
    check((await page.textContent(`[data-node="${gId}"] .st`)) === 'Out of date', 'editing the text marks the picture out of date');
    check(await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', 'typing keeps the text box in focus');
    await page.screenshot({ path: path.join(shots, 'atelier_manual.png') });

    // 5. a workflow: brief to concept package, run all. The 3D view, the brief reader and the figures are real.
    await page.evaluate(() => window.__atelier.loadWorkflow('brief_package'));
    sent.length = 0;
    await page.click('#at-runall');
    await page.waitForFunction(() => window.__atelier.board().nodes.filter((n) => ['view', 'massing', 'figures', 'generate'].includes(n.type)).every((n) => n.status === 'done'), null, { timeout: 30000 });
    const wf = await page.evaluate(() => Object.fromEntries(window.__atelier.board().nodes.map((n) => [n.type + (n.data.style ? ':' + n.data.style : ''), n.output])));
    check(wf.massing.text.includes('Podium + towers') && wf.massing.text.includes('30,000'), 'the brief was read into a massing proposal');
    check(wf.view.images[0].startsWith('data:image/jpeg') && wf.view.images[0].length > 5000, 'the 3D view was captured');
    check(wf.figures.text.includes('GFA') && wf.figures.text.includes('not for approval'), 'the design figures were read');
    check(sent.length === 2 && sent.every((b) => b.provider === 'local' && b.image_b64.startsWith('data:image/jpeg') && b.prompt.includes('Gulf climate')) && sent.map((b) => b.style).sort().join() === 'golden_hour,photoreal_daylight', 'two renders were asked of the local engine, each with the view and the look text');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, 'atelier_workflow.png') });
    // "Create this design" builds the proposal as a new option in the project
    await page.click('[data-build]');
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    check(JSON.parse(projBefore)[0] === await page.evaluate(() => window.S.project.alternatives[0].masses.length), 'the first design is untouched');

    // 6. present, then close and reopen: the board is still there (kept in this browser)
    await page.click('#at-present');
    check((await page.textContent('#at-show-cap')).includes('1 of 3'), 'present shows the three pictures');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');
    check(!(await page.evaluate(() => window.__atelier.isOpen())), 'Esc closes the canvas');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.D?.masses?.length >= 1 && window.__atelier, null, { timeout: 60000 });
    await page.evaluate(() => { const w = document.getElementById('welcome-modal'); if (w) w.style.display = 'none'; window.__atelier.open(); });
    await page.waitForFunction(() => window.__atelier.board().nodes.length === 7, null, { timeout: 8000 });
    check(await page.evaluate(() => window.__atelier.board().nodes.filter((n) => n.type === 'generate').every((n) => n.status === 'done' && n.output.images.length === 1)), 'after a reload the board and its pictures are back');
    ok = true;
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser atelier: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
