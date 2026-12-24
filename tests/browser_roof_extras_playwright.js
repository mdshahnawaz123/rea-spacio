// The roof bar in the app: eaves and roof windows on a shaped roof (kept on save, one undo step each), the note when fewer
// windows fit, a curved wall pushed by a typed distance, and the same fields on a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8820 + Math.floor(Math.random() * 60), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_roofx_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };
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
      const { newProject } = await import('/js/model.js'), { createBuilding } = await import('/js/building.js'), { setOutline } = await import('/js/curves.js'), p = newProject('Roof extras');
      p.site.plot = [[0, 0], [70, 0], [70, 55], [0, 55]]; p.site.frontEdges = [0];
      const house = createBuilding([[14, 14], [32, 14], [32, 25], [14, 25]], { name: 'House', use: 'residential', floors: 2, ftf: 3.2 }); house.id = 'house';
      const bow = createBuilding([[42, 14], [62, 14], [62, 30], [42, 30]], { name: 'Curved', use: 'office', floors: 3, ftf: 3.6 }); bow.id = 'bow';
      setOutline(bow, { points: [[42, 14], [62, 14], [62, 30], [42, 30]], bows: [3, 0, 0, 0] });
      p.alternatives = [{ id: 'a', name: 'A', masses: [house, bow] }]; p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const load = async (pg) => { await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await pg.waitForFunction(() => window.S?.D?.masses?.length >= 2 && window.__shapeEdit, null, { timeout: 90000 }); await pg.waitForTimeout(900); await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    await load(page);
    const roof = () => page.evaluate(() => structuredClone(alt().masses.find((m) => m.id === 'house').roof));
    const lights = () => page.evaluate(async () => (await import('/js/roof-shapes.js')).roofShape(alt().masses.find((m) => m.id === 'house')).lights.length);
    const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(700); };
    const undo = async () => { await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await page.waitForTimeout(500); };
    await page.evaluate(() => { window.selectBuilding('house'); S.scene.orbit.th = 0.55; S.scene.orbit.ph = 0.9; S.scene.place(); }); await page.click('#tool-roof'); await page.waitForTimeout(400);
    await page.click('[data-roof=hip]'); await page.waitForTimeout(700);
    const gfa = await page.evaluate(() => S.D.gfa);
    await set('#sb-eaves', 0.6); check((await roof()).eaves === 0.6, 'eaves set');
    await set('#sb-sky', 4); check((await roof()).sky.n === 4 && (await lights()) === 4, 'four roof windows');
    check((await page.evaluate(() => S.D.gfa)) === gfa, 'floor area unchanged');
    await page.screenshot({ path: path.join(shots, 'roofx_hip.png') });
    await set('#sb-skyw', 2); await set('#sb-sky', 40); check((await lights()) < 40, 'fewer fit'); check(/roof windows of this size fit/.test(await page.textContent('body')), 'and the bar says so');
    await undo(); await undo(); check((await roof()).sky.n === 4 && (await roof()).sky.w === 0.8, `undo: ${JSON.stringify(await roof())}`);
    await page.click('[data-roof=gable]'); await page.waitForTimeout(700); check((await roof()).eaves === 0.6 && (await roof()).sky.n === 4, 'kept on another shape');
    await page.screenshot({ path: path.join(shots, 'roofx_gable.png') });
    await set('#sb-eaves', 9); check((await roof()).eaves === 0.6, 'out of range is refused');
    await page.waitForTimeout(2500);
    const saved = await page.evaluate(async (k) => (await (await fetch(`/api/projects/${k}`)).json()).project.alternatives[0].masses.find((m) => m.id === 'house').roof, id); check(saved?.eaves === 0.6 && saved.sky?.n === 4, `saved: ${JSON.stringify(saved)}`);
    // a curved wall takes a typed distance
    await page.evaluate(() => { window.selectBuilding('bow'); }); await page.waitForTimeout(400);
    await page.evaluate(() => window.__shapeEdit.pick({ kind: 'wall', edge: 0 })); await page.waitForTimeout(400);
    check(/Curved wall/.test(await page.textContent('#face-range')) && !(await page.locator('#sb-part').count()), 'curved wall bar');
    const before = await page.evaluate(() => structuredClone(alt().masses.find((m) => m.id === 'bow').outline));
    await page.fill('#sb-depth', '2'); await page.click('[data-sb=out]'); await page.waitForTimeout(900);
    const after = await page.evaluate(() => structuredClone(alt().masses.find((m) => m.id === 'bow').outline));
    check(Math.abs(after.points[0][1] - before.points[0][1] + 2) < 0.01 && Math.abs(after.points[1][1] - before.points[1][1] + 2) < 0.01 && after.bows[0] === 3, `both ends and the bow: ${JSON.stringify(after)}`);
    await page.screenshot({ path: path.join(shots, 'roofx_curve.png') });
    // phone
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); phone.on('pageerror', (e) => errors.push(e.message));
    await load(phone); await phone.evaluate(() => { window.selectBuilding('house'); window.__shapeEdit.pick({ kind: 'roof' }); }); await phone.waitForTimeout(800);
    for (const s of ['#sb-eaves', '#sb-sky']) { const b = await phone.locator(s).boundingBox(); check(b && b.x >= 0 && b.x + b.width <= 390, `${s} on the phone: ${JSON.stringify(b)}`); }
    await phone.screenshot({ path: path.join(shots, 'roofx_phone.png') });
    check(!errors.length, errors.join('; '));
    console.log('browser_roof_extras: ok', shots);
  } finally { await browser?.close(); server.kill(); }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
