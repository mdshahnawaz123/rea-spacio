// Quick start: from "New project" to three options and the land value on the Money screen; counts the clicks, the fields and the seconds.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8940 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_quick_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

/** A one-page PDF with real text, as an affection plan has. */
function pdf(lines) {
  const body = `BT /F1 11 Tf 50 780 Td 16 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const at = objs.map((o, i) => { const n = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), x = s.length;
  return Buffer.from(`${s}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) });
    const newProject = async (name) => {
      await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('#projectsGrid, .project-card, #cardQuickAdd'));
      await page.click('#btnOpenNewModal'); await page.fill('#inputProjectName', name); await page.click('#btnSubmitNewProject');
      await page.click('#site-start [data-ss="size"]', { timeout: 60000 }); await page.waitForSelector('#quick-start');      // a new project asks for the place first
    };
    const fits = (sel) => page.evaluate((q) => { const e = document.querySelector(q); return e.scrollWidth <= e.clientWidth + 1; }, sel);

    // 1. the fewest steps: plot and FAR and prices, then one button
    await newProject('Quick plot');
    check(!(await page.$('#spacio-first-run-guide')), 'the guide does not cover the form');
    check(await page.evaluate(() => document.activeElement?.id) === 'qs-width', 'ready to type the width');
    await shot('quick_form_empty');
    let clicks = 0, fields = 0;
    const type = async (id, v) => { await page.fill(`#qs-${id}`, v); fields += 1; };
    const t0 = Date.now();
    await type('width', '50'); await type('depth', '50'); await type('far', '3'); await type('floors', '12'); await type('sale', '20000'); await type('cost', '4800');
    check(/2,500 m².*7,500 m²/.test(await page.textContent('#qsSum')), 'plot and floor area shown while typing');
    check(await page.textContent('#qst-height') === 'start, from the floors' && await page.textContent('#qst-coverage') === 'starting value' && await page.textContent('#qst-far') === '', 'starting values are marked');
    check(await page.evaluate(() => { const b = document.querySelector('.qs-b'); return b.scrollHeight <= b.clientHeight + 1; }), 'the form fits one 1440 x 900 screen');
    await shot('quick_form');
    const t1 = Date.now();
    // the question about visitor bays has no answer of its own: without one no options are made
    await page.click('#qsGo'); check(await page.evaluate(() => document.activeElement?.name === 'qs-visitors' && /yes or no/.test(document.getElementById('qst-visitors').textContent) && S.project.alternatives.length === 0), 'visitor bays are asked for first');
    await shot('quick_visitors'); await page.click('.qs-seg label:has([name="qs-visitors"][value="yes"])'); fields += 1;
    await page.click('#qsGo'); clicks += 1;
    await page.waitForSelector('#apAnswer', { timeout: 180000 });
    const t2 = Date.now(), answer = await page.textContent('#apAnswer');
    console.log(`empty project to answer: ${clicks} click, ${fields} fields, ${((t2 - t1) / 1000).toFixed(1)} s to work out, ${((t2 - t0) / 1000).toFixed(1)} s with scripted typing`);
    console.log(answer);
    check(/pay no more than AED [\d.]+ million/.test(answer), 'the land value is the answer');
    check(await page.locator('#apOptions tbody tr').count() === 3, 'three options');
    const bays = await page.evaluate(() => [S.project.parking.visitor_pct, S.project.parking.visitor_asked]); check(bays[1] === true && bays[0] === 10, `the answer about visitor bays is in the project (${bays})`);
    const note = await page.textContent('#qsResult');
    check(/Starting values, not from the plot's papers: height 40\sm, ground covered 50%/.test(note), note);
    await page.waitForTimeout(600); await shot('quick_answer');
    const st = await page.evaluate(() => ({ n: S.project.alternatives.length, undo: S.undo.length, far: S.project.brief.max_far, plot: S.project.site.plot.length, q: S.project.quickStart.input.width, sale: S.project.feasibility.sale_price, far3: S.project.alternatives.length && S.D.far <= 3.0001 }));
    check(st.n === 3 && st.undo === 1 && st.far === 3 && st.q === '50' && st.sale === 20000 && st.far3, JSON.stringify(st));
    // the figures handed to Money are the ones the app measures itself
    const same = await page.evaluate(async () => { const { computeDesign } = await import('/js/metrics.js'); const a = S.project.alternatives[1], D = computeDesign(S.project, structuredClone(a)); return [D.units, Math.round(D.gfa), document.querySelectorAll('#apOptions tbody tr')[1].textContent]; });
    check(same[2].includes(same[1].toLocaleString('en-US')) && same[2].includes(String(same[0])), `same figures: ${same}`);

    // 2. saved, never opens by itself again, one undo step takes everything back
    await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1200);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project?.alternatives?.length === 3 && window.S?.D && window.__spacioI18n, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    check(!(await page.$('#quick-start')), 'not on a project with designs');
    await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    await page.click('#btn-all-tools'); await page.click('#btn-quick-start');
    check(await page.inputValue('#qs-width') === '50' && await page.inputValue('#qs-coverage') === '' && await page.inputValue('#qs-sale') === '20000', 'what was typed is back');
    // change a limit and run again: the untouched options are replaced, in one undo step; Enter sends the form
    await page.fill('#qs-far', '2'); await page.fill('#qs-floors', '8'); await page.press('#qs-floors', 'Enter');
    await page.waitForSelector('#apAnswer', { timeout: 180000 });
    check(await page.evaluate(() => S.project.alternatives.every((a) => a.quick) && S.project.alternatives.length <= 3 && S.project.brief.max_far === 2 && S.undo.length === 1), 'options replaced');
    await page.click('#overClose');
    await page.evaluate(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); });
    check(await page.evaluate(() => S.project.alternatives.length === 3 && S.project.brief.max_far === 3), 'one undo step brings the earlier options back');

    // 3. nothing fits, and wrong input
    await newProject('Too tight');
    await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo');
    check(await page.textContent('#qst-width') === 'Type the plot width.' && await page.evaluate(() => document.activeElement.id === 'qs-width' && document.activeElement.getAttribute('aria-invalid') === 'true'), 'a missing width is said at the field');
    await page.fill('#qs-width', '20'); await page.fill('#qs-depth', '30'); await page.fill('#qs-far', '2'); await page.fill('#qs-front', '13'); await page.fill('#qs-rear', '13');
    await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo'); await page.waitForSelector('#qsStopBox', { timeout: 120000 });
    const why = await page.textContent('#qsStopBox'); console.log(why);
    check(/Setbacks: something fits with [\d.]+ m at the road/.test(why), 'the limit that stops it is named');
    check(await page.evaluate(() => S.project.alternatives.length === 0 && S.undo.length === 0), 'nothing changed in the project');
    await shot('quick_nothing_fits');
    // an escape hatch: another tool puts the form away, Skip keeps it away
    await page.click('#btn-all-tools'); await page.click('.spacio-dock-btn[data-drawer="plot"]');
    check(!(await page.$('#quick-start')) && await page.isVisible('#drawer-plot'), 'another tool is not blocked');

    // 4. the plot's papers in sq ft, no price: nothing is invented
    await newProject('<img src=x onerror=window.bad=1>');
    await page.click('[name="qs-area_unit"][value="sqft"] + span', { force: true }).catch(() => {}); await page.check('[name="qs-area_unit"][value="sqft"]', { force: true });
    await page.setInputFiles('#qsPdf', { name: '<b>plan</b>.pdf', mimeType: 'application/pdf', buffer: pdf(['Plot No: JVC12-04', 'Land Use: Residential', 'Plot Area: 26,910 sq ft', 'Height: G+7', 'Max GFA: 53,820 sq ft', 'Max Coverage: 55%', 'Front Setback: 5 m', 'Side Setback: 3 m', 'Rear Setback: 3 m']) });
    await page.waitForFunction(() => /figures filled in|papers|scan/.test(document.querySelector('#qsPapers')?.textContent) && document.querySelector('#qs-area')?.value);
    check(await page.inputValue('#qs-area') === '26910' && await page.inputValue('#qs-gfa') === '53820' && await page.inputValue('#qs-floors') === '8' && /from the plot's papers/.test(await page.textContent('#qst-coverage')), await page.textContent('#qsPapers'));
    check(/no market prices/.test(await page.textContent('#qsMoney')), 'says that prices are missing');
    await shot('quick_papers');
    await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo'); await page.waitForSelector('#apAnswer', { timeout: 180000 });
    check(/^Add the .*sale rate.* and construction cost to see/.test(await page.textContent('#apAnswer')), await page.textContent('#apAnswer'));
    check(/Add your sale price and construction cost/.test(await page.textContent('#qsResult')), 'asks for the prices');
    check(await page.evaluate(() => S.project.feasibility.sale_price === null && S.project.feasibility.build_cost === null && !window.bad && Math.abs(S.project.site.plot[1][0] - 50) < 0.01), 'no price invented, 50 m square plot');
    await page.waitForTimeout(600); await shot('quick_no_price');
    await page.fill('[data-ap-rate="sale_price"]', '20000'); await page.fill('[data-ap-rate="build_cost"]', '4800');
    check(/pay no more than AED/.test(await page.textContent('#apAnswer')) && !/Add your/.test(await page.textContent('#qsResult')), 'the answer follows the prices');

    // 5. villas and a phone
    await page.setViewportSize({ width: 390, height: 800 });
    await newProject('Villa plot');
    check(await fits('.qs-b') && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#quick-start').getBoundingClientRect().right <= innerWidth), 'phone: no sideways scrolling');
    await shot('quick_phone');
    await page.selectOption('#qs-mix', 'own'); check(await fits('.qs-b') && await page.inputValue('[data-own="b1.share"]') === '40', 'own mix fits a phone');
    await page.locator('.qs-own').scrollIntoViewIfNeeded(); await shot('quick_phone_mix');
    await page.check('[name="qs-build"][value="villas"]', { force: true });
    await page.fill('#qs-width', '60'); await page.fill('#qs-depth', '80'); await page.locator('#qs-sale').scrollIntoViewIfNeeded(); await shot('quick_phone_money');
    await page.fill('#qs-sale', '15000'); await page.fill('#qs-cost', '4500');
    await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo'); await page.waitForFunction(() => !document.querySelector('#quick-start') && S.project.alternatives.length === 3 && S.D?.units, null, { timeout: 180000 });
    check(!(await page.$('#over')), 'villas are shown in 3D first, not the money table'); await page.click('#btn-upgrade'); await page.waitForSelector('#apAnswer');
    check(await page.evaluate(() => S.project.alternatives.length === 3 && S.project.site.villaSubPlots.length === S.D.units && S.D.units > 3), 'villas with their plots');
    await page.waitForTimeout(600); await shot('quick_phone_answer');
    await page.click('#overClose'); await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(800); await shot('quick_villas');

    // 6. Arabic, skip, and ?noguide
    await newProject('Arabic'); await page.click('#btn-all-tools'); await page.click('#spacio-lang-toggle');
    check(/كم تساوي/.test(await page.textContent('#qsTitle')) && await fits('.qs-b'), 'Arabic form'); await shot('quick_arabic');
    await page.keyboard.press('Escape'); await page.focus('#qs-width').catch(() => {});
    if (await page.$('#quick-start')) await page.press('#qs-width', 'Escape');
    check(!(await page.$('#quick-start')), 'Escape closes it');
    await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1200); await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__spacioI18n && window.S?.D, null, { timeout: 60000 }); await page.waitForTimeout(500);
    check(!(await page.$('#quick-start')), 'stays away after Skip');
    check(!errors.length, `page errors: ${errors.join('; ')}`);
    console.log('browser_quick_start: ALL PASSED');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); server.kill(); }
})();
