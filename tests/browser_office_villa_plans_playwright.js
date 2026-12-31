// Offices and villas from Quick start to their floor plans: figures, choices in the panel, undo, saved and opened again, a phone.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8700 + Math.floor(Math.random() * 90), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_plans_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) }), wait = (ms) => page.waitForTimeout(ms);
    const start = async (name, build, more = {}) => {
      await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#projectsGrid, .project-card, #cardQuickAdd'));
      await page.click('#btnOpenNewModal'); await page.fill('#inputProjectName', name); await page.click('#btnSubmitNewProject');
      await page.click('#site-start [data-ss="size"]', { timeout: 60000 });
      await page.waitForSelector('#quick-start', { timeout: 60000 });
      await page.check(`[name="qs-build"][value="${build}"]`, { force: true });
      for (const [k, v] of Object.entries(more)) if (k === 'beds') await page.selectOption('#qs-beds', v); else await page.fill(`#qs-${k}`, v);
      await shot(`plans_form_${build}`);
      await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo'); await page.waitForFunction(() => !document.getElementById('quick-start') && window.S?.D?.masses?.length, null, { timeout: 120000 }); await wait(1500);
    };
    const facts = () => page.evaluate(() => ({ alts: S.project.alternatives.map((a) => a.name), nia: Math.round(S.D.nia), units: S.D.units, offices: S.D.offices, height: S.D.height, plans: S.D.masses.map((x) => x.m.officePlan || x.m.homePlan), ok: S.D.masses.every((x) => (x.m.homePlan ? x.layout.housePlan.ok : x.layout.planUnits?.length > 0)), income: S.D.feasibility.revenue }));
    const leaveMoney = async () => { for (let i = 0; i < 4 && await page.$('#over'); i++) { await page.evaluate(() => document.getElementById('overClose')?.click()); await wait(500); if (await page.$('#over')) await page.keyboard.press('Escape'); await wait(300); } };

    // ---- offices
    await start('Offices', 'offices', { width: '100', depth: '80', far: '2.5', sale: '18000', cost: '5000' });
    let f = await facts(); check(f.alts.length === 3 && f.ok, `three office buildings: ${JSON.stringify(f.alts)}`);
    check(f.offices.tenants > 0 && f.offices.desks > 0.9 * f.offices.people && f.units === 0, 'tenants, people and desks');
    check(Math.abs(f.income / f.nia / 18000 - 1) < 0.01, `income from the net area at the price typed: ${f.income / f.nia}`);
    await shot('plans_office_money'); await leaveMoney();
    await page.click('#btn-all-tools'); await page.click('#btool-planfit'); await page.waitForSelector('#plan-panel:not([hidden])'); check((await page.$$('#plan-panel svg path')).length > 50, 'a drawn floor');
    const one = f.nia; await page.click('#plan-panel [data-set=tenants][data-v="4"]'); await wait(800); f = await facts();
    check(f.offices.tenants >= 4 * (f.offices.floors - 1) && f.nia < one, 'four tenants share a corridor'); await shot('plans_office_4');
    check((await page.textContent('#plan-panel .pp-t')).includes('Tenant D'), 'each tenant in the table');
    await page.fill('#plan-panel [data-num=m2]', '8'); await page.press('#plan-panel [data-num=m2]', 'Tab'); await wait(800); const more = await facts(); check(more.offices.people > 1.15 * f.offices.people && more.nia === f.nia, 'more people on the same area');
    await page.keyboard.press('Control+z'); await wait(800); check((await facts()).offices.people === f.offices.people, 'undo');
    await page.focus('#plan-panel .x'); await page.keyboard.press('Escape'); await wait(400); check(await page.evaluate(() => document.getElementById('plan-panel').hidden), 'Escape closes the panel');
    await page.click('#btn-all-tools'); await page.click('#btool-rooms'); await wait(3000); await shot('plans_office_inside'); await page.click('#btn-all-tools'); await page.click('#btool-rooms'); await wait(500);
    await page.waitForFunction(() => /Saved/.test(document.body.textContent), null, { timeout: 30000 }); await wait(1500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 60000 }); check((await facts()).nia === f.nia, 'the same after opening it again');

    // ---- villas with six bedrooms
    await start('Villas', 'villas', { width: '90', depth: '70', floors: '3', beds: '6' });
    f = await facts(); check(f.ok && f.plans.every((p) => p.beds === 6), 'every house is planned with six bedrooms'); await leaveMoney();
    await page.click('#btn-all-tools'); await page.click('#btool-planfit'); await page.waitForSelector('#plan-panel:not([hidden])'); let text = await page.textContent('#plan-panel svg'); check(/Majlis/.test(text) && /Entrance hall/.test(text) && /kitchen/i.test(text), text.slice(0, 200)); await shot('plans_villa_ground');
    await page.click('#plan-panel [data-k="1"]'); await wait(200); check(/Master bedroom/.test(await page.textContent('#plan-panel svg'))); await shot('plans_villa_first');
    await page.click('#plan-panel [data-set=beds][data-v="3"]'); await wait(1000); check((await facts()).plans.every((p) => p.beds === 3), 'all houses change together');
    await page.click('#btn-all-tools'); await page.click('#spacio-lang-toggle', { force: true }).catch(() => {}); await page.evaluate(() => { if (document.documentElement.dir !== 'rtl') document.getElementById('spacio-lang-toggle').click(); }); await wait(1200); check(/المجلس|غرفة النوم/.test(await page.textContent('#plan-panel')), 'Arabic'); await shot('plans_villa_ar');
    await page.evaluate(() => document.getElementById('spacio-lang-toggle').click()); await wait(800);
    await page.setViewportSize({ width: 390, height: 844 }); await wait(1200); check(await page.evaluate(() => { const e = document.getElementById('plan-panel'), r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 391 && e.scrollWidth <= e.clientWidth + 1; }), 'fits a phone'); await shot('plans_villa_phone');
    check(!errors.length, errors.join(' | '));
    console.log('office and villa plans in the browser: ok');
  } finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
