// A large plot: the page stays alive while the designs are made in the background, the first finished option is named with its figures,
// Cancel stops the work and leaves the project as it was (Quick start and Generate), and a second go gives three options.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9060 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_speed_')), out = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) });
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#projectsGrid, .project-card, #cardQuickAdd'));
    await page.click('#btnOpenNewModal'); await page.fill('#inputProjectName', 'Large plot'); await page.click('#btnSubmitNewProject');
    await page.click('#site-start [data-ss="size"]', { timeout: 60000 });
    await page.waitForSelector('#quick-start', { timeout: 60000 });
    for (const [k, v] of [['width', '140'], ['depth', '100'], ['far', '4'], ['floors', '18']]) await page.fill(`#qs-${k}`, v);
    // the longest time the page did not answer
    await page.evaluate(() => { window.__gap = 0; let t = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; }, 50); });

    // 1. cancel while it works, with the keyboard
    const before = await page.evaluate(() => JSON.stringify([S.project.alternatives.length, S.project.brief, S.project.site.plot]));
    await page.evaluate(() => document.querySelector('[name="qs-visitors"][value="yes"]')?.click()); await page.click('#qsGo');
    await page.waitForFunction(() => /Measuring building/.test(document.querySelector('#qsSum')?.textContent), null, { timeout: 60000 });
    check(await page.evaluate(() => document.activeElement?.id === 'qsCancel'), 'Cancel is ready for the keyboard');
    await shot('speed_working');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#qsSkip', { timeout: 2000 });
    check(!(await page.$('#qsCancel')) && await page.isEnabled('#qsGo') && !(await page.$('#qsStopBox')), 'the form is back at once, without an error');
    check(await page.inputValue('#qs-width') === '140' && await page.evaluate(() => JSON.stringify([S.project.alternatives.length, S.project.brief, S.project.site.plot])) === before, 'nothing was changed');

    // 2. go again: options are named with their figures as they are finished, and they are the ones offered
    await page.evaluate(() => { window.__gap = 0; window.__ready = new Set(); new MutationObserver(() => document.querySelectorAll('.qs-ready').forEach((e) => window.__ready.add(e.textContent))).observe(document.body, { childList: true, subtree: true }); });
    const t0 = Date.now(); await page.click('#qsGo');
    await page.waitForSelector('.qs-ready', { timeout: 240000 }); const t1 = Date.now();
    await shot('speed_first_ready');
    await page.setViewportSize({ width: 390, height: 844 }); await shot('speed_first_ready_phone');
    const wide = await page.evaluate(() => document.querySelector('#quick-start').scrollWidth - document.querySelector('#quick-start').clientWidth);
    check(wide <= 1, 'the form fits a phone');
    await page.setViewportSize({ width: 1440, height: 900 });
    const gap = await page.evaluate(() => window.__gap);
    await page.waitForSelector('#apAnswer, #apOptions, #qsResult', { timeout: 240000 }); const t2 = Date.now();
    const got = await page.evaluate(() => ({ ready: [...window.__ready], alts: S.project.alternatives.map((a) => a.name), units: S.D.units, gfa: Math.round(S.D.gfa).toLocaleString('en-US') }));
    console.log(`first option named after ${((t1 - t0) / 1000).toFixed(1)} s, all after ${((t2 - t0) / 1000).toFixed(1)} s; longest pause of the page while working ${Math.round(gap)} ms`); console.log(got.ready.join('\n'));
    check(got.ready.length === got.alts.length && got.alts.every((n) => got.ready.some((r) => r.includes(`${n}, `))), `named early: ${JSON.stringify(got)}`);
    check(got.ready.some((r) => r.includes(got.alts[0]) && r.includes(`${got.units} homes`) && r.includes(got.gfa)), 'the early figures are the final ones');
    check(gap < 1500, `the page stood still for ${gap} ms`);
    // the figures shown without measuring again are the ones the app measures itself
    const same = await page.evaluate(async () => { const { computeDesign } = await import('/js/metrics.js'); const D = computeDesign(S.project, structuredClone(S.project.alternatives[0])); return [D.units === S.D.units, Math.abs(D.gfa - S.D.gfa) < 0.01, Math.abs(D.nia - S.D.nia) < 0.01, D.checks.every((c, i) => c.status === S.D.checks[i].status && c.value === S.D.checks[i].value), S.D.masses.every((x) => S.project.alternatives[0].masses.includes(x.m))]; });
    check(same.every(Boolean), `same figures: ${same}`);

    // 3. Generate on the design panel, cancelled with its button
    await page.click('#overClose').catch(() => {});
    const count = await page.evaluate(() => { document.querySelector('#spacio-first-run-guide')?.remove(); document.querySelector('#rail button[data-k="design"]').click(); return S.project.alternatives.length; });
    await page.waitForFunction(() => document.querySelector('#gen'), null, { timeout: 15000 });
    for (const [w, h, name] of [[1440, 900, 'speed_generate'], [390, 844, 'speed_generate_phone']]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(() => document.querySelector('#gen').click());
      await page.waitForFunction(() => /Measuring building/.test(document.querySelector('#genBusy')?.textContent), null, { timeout: 60000 });
      if (w < 400) await shot(name);              // the first time the worker still knows these plans and is quick: no picture then
      await page.evaluate(() => document.querySelector('#genCancel').click());
      await page.waitForFunction(() => !document.querySelector('#genBusy') && !S.generating, null, { timeout: 3000 });
    }
    check(await page.evaluate((n) => S.project.alternatives.length === n && !S.options, count), 'nothing was changed by a cancelled Generate');
    check(!errors.length, `page errors: ${errors}`);
    console.log('browser speed and cancel: ok');
  } finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
