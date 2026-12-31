// Browser check of Showcase mode: rise, orbit, sun sweep, option switch, and a clean exit that changes nothing.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_showcase_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_show_'));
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
    const p = newProject('Showcase browser check'); p.site.plot = [[0,0],[120,0],[120,90],[0,90]]; p.site.frontEdges = [0];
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
    // a second option so the showcase has something to step through
    await page.evaluate(() => { const pv = window.__requirements.preview('12 floor courtyard block, no podium, 20000 m2'); window.__requirements.create(pv); });
    await page.waitForFunction(() => window.S.project.alternatives.length === 2, null, { timeout: 8000 });
    // let the normal autosave (which adds the option's thumbnail) finish first
    await page.waitForFunction(() => window.S.project.alternatives[1].thumb && window.S.project.thumb, null, { timeout: 20000 });
    await page.waitForTimeout(800);
    const before = await page.evaluate(() => ({ proj: JSON.stringify(window.S.project), alt: window.S.altId, orbit: [window.S.scene.orbit.r, window.S.scene.orbit.th, window.S.scene.orbit.ph], clip: window.S.scene.clipH, gfa: window.S.D.gfa, name: window.alt().name }));

    // 1. start from the top bar: the interface is hidden, the card shows this option's own figures
    // the first card is read in the page itself: without a graphics card the showcase can move on before a question from here arrives
    await page.evaluate(() => { const look = new MutationObserver(() => { const t = document.querySelector('#sc-title')?.textContent; if (t) { look.disconnect(); window.__firstCard = [t, document.querySelector('#sc-kicker').textContent]; } }); look.observe(document.body, { childList: true, subtree: true, characterData: true }); document.getElementById('btn-showcase').click(); });
    await page.waitForSelector('#showcase', { state: 'visible', timeout: 20000 /* software drawing without a graphics card */ });
    check(await page.evaluate(() => document.body.classList.contains('showcase-on') && getComputedStyle(document.getElementById('btool-building')).visibility === 'hidden'), 'tool bars are hidden');
    const first = await page.evaluate(() => window.__firstCard); check(first && first[0] === before.name && first[1].includes('2 of 2'), `starts on the current option: ${first} for ${before.name}`);
    check((await page.textContent('.sc-note')).includes('not for approval'), 'marked as concept design');
    await page.waitForTimeout(1500);
    const mid = await page.evaluate(() => { let h = null; window.S.scene.scene.traverse((o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (h == null && m?.clippingPlanes?.length) h = m.clippingPlanes[0].constant; }); return { h, th: window.S.scene.orbit.th }; });
    check(mid.h > 0.5 && mid.h < 45, `the building is rising (cut at ${mid.h?.toFixed(1)} m)`);
    const shot = async (name) => { await page.keyboard.press(' '); await page.screenshot({ path: path.join(shots, name) }); await page.keyboard.press(' '); };   // paused while the picture is taken
    await shot('showcase_rising.png');
    // show the same option again from the start (two steps round a two-option loop) so the timings below are clean
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.getElementById('sc-kicker').textContent.includes('2 of 2'), null, { timeout: 30000 });
    await page.waitForTimeout(5600);
    const shown = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#sc-rows .sc-row')].map((r) => [r.querySelector('span').textContent, r.querySelector('em').textContent]), checks: document.getElementById('sc-checks').textContent, th: window.S.scene.orbit.th, time: document.getElementById('sc-time').textContent }));
    const gfaShown = +shown.rows.find((r) => r[0] === 'GFA')[1].replace(/,/g, '');
    check(Math.abs(gfaShown - Math.round(before.gfa)) <= 1, `the GFA on the card (${gfaShown}) is the design's GFA (${Math.round(before.gfa)})`);
    check(shown.rows.some((r) => r[0] === 'Storeys' && r[1] === '12'), '12 storeys shown');
    check(/\d+ of \d+ passed/.test(shown.checks), 'design checks shown');
    await page.waitForTimeout(1800);
    const later = await page.evaluate(() => ({ th: window.S.scene.orbit.th, time: document.getElementById('sc-time').textContent, kick: document.getElementById('sc-kicker').textContent }));
    check(later.kick.includes('2 of 2') && later.time > shown.time, `the sun moves through the day (${shown.time} → ${later.time})`);
    check(later.th - shown.th > 0.1, 'the camera circles the building');
    await shot('showcase_sun.png');

    // 2. arrow key: next option, with its own figures; space pauses
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.getElementById('sc-kicker').textContent.includes('1 of 2'), null, { timeout: 30000 });
    check((await page.textContent('#sc-title')) === 'Option A', 'the other option is shown');
    await page.keyboard.press(' ');
    check((await page.evaluate(() => window.__showcase.state())).paused, 'space pauses');
    const p1 = await page.evaluate(() => window.S.scene.orbit.th); await page.waitForTimeout(500);
    check(Math.abs((await page.evaluate(() => window.S.scene.orbit.th)) - p1) < 1e-9, 'nothing moves while paused');
    await page.keyboard.press(' ');
    check(await page.evaluate(() => window.S.altId) === before.alt, 'the active design option is not switched by the showcase');

    // 3. Esc: everything is exactly as before
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.classList.contains('showcase-on'), null, { timeout: 30000 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => ({ proj: JSON.stringify(window.S.project), alt: window.S.altId, orbit: [window.S.scene.orbit.r, window.S.scene.orbit.th, window.S.scene.orbit.ph], clip: window.S.scene.clipH, n: window.S.scene.masses.length, mine: window.alt().masses.length, vis: getComputedStyle(document.getElementById('btool-building')).visibility, state: window.__showcase.state() }));
    if (after.proj !== before.proj) { const A = JSON.parse(before.proj), B = JSON.parse(after.proj); const diff = (x, y, p, out) => { if (out.length > 8) return; if (typeof x !== 'object' || typeof y !== 'object' || !x || !y) { if (x !== y) out.push(`${p}: ${JSON.stringify(x)?.slice(0, 60)} -> ${JSON.stringify(y)?.slice(0, 60)}`); return; } for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) diff(x[k], y[k], p + '.' + k, out); }; const out = []; diff(A, B, 'project', out); console.error('DIFF', out); }
    check(after.proj === before.proj, 'the project is unchanged');
    check(after.alt === before.alt && after.n === after.mine, 'the current design is back in the scene');
    check(after.orbit.every((v, i) => Math.abs(v - before.orbit[i]) < 1e-6) && after.clip === before.clip, 'camera and cut are restored');
    check(after.vis === 'visible' && after.state === null, 'the interface is back');
    ok = true;
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    console.log('browser showcase: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
  }
  if (!ok) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
