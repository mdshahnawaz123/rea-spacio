// T-060 Browser check: Import OBJ in worker, check 3D neutral mesh & unchanged designHash,
// toggle neighbour option, 1-step undo, SKP rejection message, Arabic RTL & 390px phone shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9210 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_mi_'));
const shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

const SAMPLE_OBJ = [
  'g AdjacentTower',
  'v 0 0 0', 'v 18 0 0', 'v 18 14 0', 'v 0 14 0',
  'v 0 0 24', 'v 18 0 24', 'v 18 14 24', 'v 0 14 24',
  'f 1 2 3 4', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8',
].join('\n');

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
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-060 Reference Model');
      p.site.plot = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const m = { id: 'b1', name: 'Block 1', use: 'residential', base: 0, floors: 4, ftf: 3.4, shapes: [{ outer: [[15, 15], [45, 15], [45, 35], [15, 35]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    const load = async (pg) => {
      await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.S?.D?.masses?.length && window.__refModels, null, { timeout: 90000 });
      await pg.waitForTimeout(700);
      await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };

    await load(page);
    const hashBefore = await page.evaluate(() => S.hash);
    const gfaBefore = await page.evaluate(() => S.D.gfa);

    await page.click('#btn-all-tools');
    await page.click('#btool-ref-model');
    check(await page.locator('#refmodel-panel').isVisible(), 'reference model panel opens');

    // SKP rejection message
    await page.evaluate(() => window.__refModels.importTextForTest('client.skp', 'dummy'));
    await page.waitForSelector('#rm-error');
    check((await page.textContent('#rm-error')).includes('Export it as OBJ or IFC first'), 'SKP gives clear message');

    // Import OBJ via worker
    await page.evaluate((txt) => window.__refModels.importTextForTest('adjacent_tower.obj', txt, { unit: 'm', upAxis: 'z' }), SAMPLE_OBJ);
    await page.waitForSelector('[data-rm-id]', { timeout: 10000 });

    // Move reference model beside our building (X=60, Y=20)
    const rmId = await page.evaluate(() => S.project.referenceModels[0].id);
    await page.fill(`[data-rm-pos="${rmId}:0"]`, '60');
    await page.keyboard.press('Tab');
    await page.fill(`[data-rm-pos="${rmId}:1"]`, '20');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);

    const afterImport = await page.evaluate(() => ({
      hash: S.hash,
      gfa: S.D.gfa,
      has3d: !!S.scene.scene.getObjectByName('gReferenceModels'),
      nbrCount: (S.project.site.context?.buildings || []).filter((b) => b.refModelId).length,
    }));
    check(afterImport.has3d, '3D neutral reference mesh added to scene');
    check(afterImport.hash === hashBefore && afterImport.gfa === gfaBefore, 'designHash and GFA unchanged when asNeighbour is false');
    check(afterImport.nbrCount === 0, 'not added to neighbours while unchecked');
    await page.screenshot({ path: path.join(shots, 't060_desktop.png') });

    // Tick "Counts as a neighbour for sun and views"
    await page.check(`[data-rm-nbr="${rmId}"]`);
    await page.waitForTimeout(400);
    const nbrAfter = await page.evaluate(() => (S.project.site.context?.buildings || []).filter((b) => b.refModelId).length);
    check(nbrAfter === 1, 'added to neighbours when ticked');

    // 1-step Undo unticks it
    await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
    await page.waitForTimeout(400);
    check(await page.evaluate(() => S.project.referenceModels[0].asNeighbour) === false, 'undo reverted neighbour toggle');

    // Server refuses bad referenceModels payload
    const badStatus = await page.evaluate(async (k) => {
      const d = await (await fetch(`/api/projects/${k}`)).json();
      d.project.referenceModels = [{ id: 'bad', name: 'x', format: 'skp', pos: [0, 0, 0], height: 10, outer: [], visible: true, asNeighbour: false }];
      return (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: d.project }) })).status;
    }, id);
    check(badStatus === 400, `server should refuse bad referenceModels, got ${badStatus}`);

    // Arabic RTL screenshot
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); window.__refModels.openPanel(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 't060_arabic.png') });
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // 390px phone screenshot
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await load(phone);
    await phone.evaluate(() => window.__refModels.openPanel());
    await phone.waitForTimeout(500);
    const pr = await phone.evaluate(() => {
      const b = document.getElementById('refmodel-panel').getBoundingClientRect();
      return [b.left, b.right, b.height];
    });
    check(pr[0] >= 0 && pr[1] <= 390.5, `phone panel fits 390px: ${pr}`);
    await phone.screenshot({ path: path.join(shots, 't060_phone.png') });
    await phone.close();

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser model import: all checks passed');
  } finally {
    await browser?.close();
    server.kill();
    if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
