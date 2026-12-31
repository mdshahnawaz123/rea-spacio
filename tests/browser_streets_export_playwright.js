// T-057 Browser check: Export IFC4 and DXF 3D for a design with crossing streets;
// verify real downloaded files contain street elements/layers and capture desktop, 390px, and Arabic shots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9090 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_stexp_'));
const shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const errors = [], page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${base}/`);
    const id = await page.evaluate(async () => {
      const { newProject } = await import('/js/model.js');
      const { makeStreet } = await import('/js/streets.js');
      const p = newProject('T-057 Streets Export');
      p.site.plot = [[0, 0], [160, 0], [160, 110], [0, 110]];
      const m = { id: 'm1', name: 'Block 1', use: 'residential', base: 0, floors: 4, ftf: 3.4, shapes: [{ outer: [[105, 72], [148, 72], [148, 100], [105, 100]], holes: [] }] };
      const s1 = makeStreet([[10, 48], [150, 48]], 'homes', 'Ghaf Boulevard');
      const s2 = makeStreet([[75, 10], [75, 100]], 'shared', 'Garden Mews');
      p.alternatives = [{ id: 'a', name: 'A', masses: [m], streets: [s1, s2] }];
      p.activeAlt = 'a';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    const load = async (pg) => {
      await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.S?.D?.masses?.length && window.S?.D?.landscape?.streets?.length === 2, null, { timeout: 90000 });
      await pg.waitForTimeout(700);
      await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };

    await load(page);
    await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]');
    await page.waitForSelector('#rail button[data-k="export"]');
    await page.click('#rail button[data-k="export"]');
    await page.waitForSelector('[data-x="ifc"]');
    await page.screenshot({ path: path.join(shots, 't057_desktop.png') });

    // Download IFC and verify streets inside
    const [ifcDl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-x="ifc"]')]);
    const ifcPath = path.join(dataDir, ifcDl.suggestedFilename());
    await ifcDl.saveAs(ifcPath);
    const ifcTxt = fs.readFileSync(ifcPath, 'utf8');
    check(ifcTxt.includes('IFCCIVILELEMENT') && ifcTxt.includes("'REA_Street'") && ifcTxt.includes('IFCGEOGRAPHICELEMENT'), 'IFC download contains streets and street trees');

    // Download DXF 3D and verify street layers
    const [dxfDl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-x="dxf"]')]);
    const dxfPath = path.join(dataDir, dxfDl.suggestedFilename());
    await dxfDl.saveAs(dxfPath);
    const dxfTxt = fs.readFileSync(dxfPath, 'utf8');
    check(dxfTxt.includes('STREET-LANE') && dxfTxt.includes('STREET-WALK') && dxfTxt.includes('STREET-CENTRE') && dxfTxt.includes('STREET-TREE') && dxfTxt.includes('STREET-MARKING'), 'DXF download contains street layers');

    // Arabic screenshot
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 't057_arabic.png') });
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // 390px mobile screenshot
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await load(phone);
    await phone.screenshot({ path: path.join(shots, 't057_phone.png') });
    await phone.close();

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser streets export: all checks passed', { ifcBytes: ifcTxt.length, dxfBytes: dxfTxt.length });
  } finally {
    await browser?.close();
    server.kill();
    if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
