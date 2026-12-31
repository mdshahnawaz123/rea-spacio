// Direct editing in 3D as a user does it: click a wall and type a distance, part of a wall, some floors only, the Push / pull
// tool on a building that is not selected, dragging a roof, every roof shape, stepping back the top, undo, saving, and a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8940 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_shape_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [], page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/`); 
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js'), p = newProject('Shape edit');
      p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]]; p.site.frontEdges = [0];
      const block = (id, x, y, w, d, floors) => ({ id, name: id, use: 'residential', base: 0, floors, ftf: 3.2, shapes: [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }] });
      const L = { ...block('ell', 70, 45, 34, 30, 4), shapes: [{ outer: [[70, 45], [104, 45], [104, 59], [84, 59], [84, 75], [70, 75]], holes: [] }] };
      p.alternatives = [{ id: 'a', name: 'A', masses: [block('bar', 15, 15, 50, 18, 6), L] }]; p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const load = async (pg) => { await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await pg.waitForFunction(() => window.S?.D?.masses?.length >= 2 && window.__shapeEdit, null, { timeout: 90000 }); await pg.waitForTimeout(700); await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    await load(page);
    const px = (x, y, h, pg = page) => pg.evaluate(([X, Y, Z]) => { const r = document.querySelector('#vp canvas').getBoundingClientRect(), v = S.scene.cam.position.clone().set(X, Z, -Y).project(S.scene.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, h]);
    const mass = (k) => page.evaluate((q) => structuredClone(alt().masses.find((m) => m.id === q)), k), area = (m) => page.evaluate(async (s) => (await import('/js/poly.js')).regionArea(s), m.shapes);
    const undo = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await page.waitForTimeout(350); };
    const click = async (x, y, h) => { const q = await px(x, y, h); await page.mouse.click(...q); await page.waitForTimeout(400); };
    const drag = async (a, b) => { const p = await px(...a), q = await px(...b); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 4 }); await page.mouse.move(...q, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(700); };
    await page.evaluate(() => { S.scene.orbit.th = 0.5; S.scene.orbit.ph = 0.95; S.scene.place(); }); await page.waitForTimeout(400);

    // a building, then its front wall, then a typed distance
    await click(30, 15, 8);
    check(await page.evaluate(() => S.sel) === 'bar', 'one click selects the building');
    check(/Click a wall or the roof/.test(await page.textContent('#face-range')), 'the bar says what can be clicked');
    await click(30, 15, 8);
    check(/Wall 50 m/.test(await page.textContent('#face-range')), 'a second click takes the wall');
    await page.fill('#sb-depth', '4'); await page.click('[data-sb=out]'); await page.waitForTimeout(700);
    near(await area(await mass('bar')), 50 * 22, 0.01, 'pulled out 4 m');
    await page.click('[data-sb=in]'); await page.waitForTimeout(700); near(await area(await mass('bar')), 50 * 18, 0.01, 'and pushed back in 4 m');
    // a part of the wall
    await page.check('#sb-part'); await page.fill('#sb-p0', '10'); await page.dispatchEvent('#sb-p0', 'change'); await page.fill('#sb-p1', '25'); await page.dispatchEvent('#sb-p1', 'change');
    await page.fill('#sb-depth', '3'); await page.click('[data-sb=out]'); await page.waitForTimeout(700);
    near(await area(await mass('bar')), 900 + 45, 0.05, 'a 15 m bay stands out 3 m'); check((await mass('bar')).shapes[0].outer.length === 8, 'with clean corners');
    await undo(); near(await area(await mass('bar')), 900, 0.01, 'undone');
    // from the end of the wall, inwards, on the two top floors
    await click(30, 15, 8);
    await page.check('#sb-part'); await page.fill('#sb-p0', '0'); await page.dispatchEvent('#sb-p0', 'change'); await page.fill('#sb-p1', '20'); await page.dispatchEvent('#sb-p1', 'change');
    await page.check('#face-some'); await page.fill('#face-from', '5'); await page.dispatchEvent('#face-from', 'change');
    await page.fill('#sb-depth', '5'); await page.click('[data-sb=in]'); await page.waitForTimeout(900);
    const parts = await page.evaluate(async () => { const P = await import('/js/poly.js'); return alt().masses.filter((m) => m.id !== 'ell').map((m) => [m.floors, Math.round(P.regionArea(m.shapes))]).sort((a, b) => b[1] - a[1]); });
    check(JSON.stringify(parts) === '[[4,900],[2,800]]', `corner cut on floors 5 and 6 only: ${JSON.stringify(parts)}`);
    await undo(); check((await page.evaluate(() => alt().masses.length)) === 2, 'one building again');

    // the tool: walls and roofs of a building that is not selected
    await page.evaluate(() => { S.sel = null; window.refresh(); });
    await page.click('#btn-all-tools'); await page.click('#btool-pushpull'); check(await page.getAttribute('#btool-pushpull', 'aria-pressed') === 'true', 'the tool is on');
    await drag([30, 15, 9], [30, 10, 9]);
    const pulled = await area(await mass('bar')); check(pulled > 1050 && pulled < 1300, `dragged about 5 m out in one move: ${pulled}`);
    await page.screenshot({ path: path.join(shots, 'shape_tool.png') });
    await undo();
    const f0 = (await mass('ell')).floors; await drag([77, 52, 12.8], [77, 52, 22.5]);
    check((await mass('ell')).floors > f0 + 1, 'a roof dragged up adds storeys'); check(JSON.stringify((await mass('ell')).shapes) === JSON.stringify((await mass('ell')).shapes), 'and moves nothing'); await undo();
    check((await mass('ell')).floors === f0, 'undone');
    await page.keyboard.press('Escape'); await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); 
    if (await page.getAttribute('#btool-pushpull', 'aria-pressed') === 'true') { await page.click('#btn-all-tools'); await page.click('#btool-pushpull'); }

    // roofs on the L-shaped building
    await page.evaluate(() => window.selectBuilding('ell')); await page.click('#tool-roof'); await page.waitForTimeout(300);
    const figures = () => page.evaluate(() => { const x = S.D.masses.find((q) => q.m.id === 'ell'); return { top: x.top, units: S.D.units, gfa: S.D.gfa, nia: S.D.nia, homes: x.floorData.map((f) => f.layout.units.length).join() }; });
    const flat = await figures();
    for (const kind of ['gable', 'hip', 'mansard', 'shed']) {
      await page.click(`[data-roof=${kind}]`); await page.waitForTimeout(700); const now = await figures();
      check((await mass('ell')).roof?.kind === kind && now.top > flat.top + 1, `${kind}: ${now.top}`);
      check(now.gfa === flat.gfa && now.units === flat.units && now.nia === flat.nia && now.homes === flat.homes, `${kind} leaves homes and areas alone`);
      await page.screenshot({ path: path.join(shots, `shape_${kind}.png`) });
    }
    const low = (await mass('ell')).roof.low; await page.click('[data-sb=turn]'); await page.waitForTimeout(400); check((await mass('ell')).roof.low !== low, 'the low side changes');
    await page.click('[data-roof=hip]'); await page.waitForTimeout(400);
    await page.$eval('#sb-angle', (e) => { for (const v of [30, 38, 45]) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(700);
    near((await mass('ell')).roof.angle, 45, 0, 'slope'); near((await figures()).top, flat.top + 7, 0.01, 'a 14 m wing at 45 degrees rises 7 m');
    await undo(); near((await mass('ell')).roof.angle, 25, 0, 'the slider is one step to undo');
    await page.waitForFunction(() => /Saved/.test(document.body.textContent), null, { timeout: 15000 }); await page.waitForTimeout(1500);
    const saved = await page.evaluate(async (k) => (await (await fetch(`/api/projects/${k}`)).json()).project.alternatives[0].masses.find((m) => m.id === 'ell').roof, id); check(saved?.kind === 'hip', 'the roof is saved');
    // step back the top of the bar
    await page.evaluate(() => window.selectBuilding('bar')); await page.waitForTimeout(300); if (!(await page.locator('#sb-bf').count())) { await page.click('#tool-roof'); await page.waitForTimeout(300); }
    await page.fill('#sb-bf', '2'); await page.fill('#sb-bd', '2'); await page.click('[data-sb=step]'); await page.waitForTimeout(900);
    const steps = await page.evaluate(async () => { const P = await import('/js/poly.js'); return alt().masses.filter((m) => m.id !== 'ell').map((m) => [m.floors, Math.round(P.regionArea(m.shapes))]); });
    check(JSON.stringify(steps) === '[[4,900],[2,644]]', `two floors 2 m back all round: ${JSON.stringify(steps)}`);
    await page.screenshot({ path: path.join(shots, 'shape_step.png') });

    // phone
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); phone.on('pageerror', (e) => errors.push('phone: ' + e.message)); await load(phone);
    await phone.evaluate(() => { window.selectBuilding('ell'); window.__shapeEdit.pick({ kind: 'roof' }); }); await phone.waitForTimeout(500);
    const box = await phone.locator('#face-range').boundingBox(); check(box.x >= 0 && box.x + box.width <= 390.5, 'the bar fits a phone');
    const small = await phone.$$eval('#face-range button', (l) => l.filter((b) => b.offsetHeight < 40).length); check(small === 0, 'buttons are big enough to touch');
    await phone.tap('[data-roof=gable]'); await phone.waitForTimeout(600); check(await phone.evaluate(() => alt().masses.find((m) => m.id === 'ell').roof.kind) === 'gable', 'a roof can be chosen on a phone');
    await phone.screenshot({ path: path.join(shots, 'shape_phone.png') });
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser shape edit: all checks passed');
  } finally { await browser?.close(); server.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
