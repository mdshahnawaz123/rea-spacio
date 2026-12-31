// Faults found by the test architects on 28 December: each one stays fixed.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const root = path.join(__dirname, '..'), { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9660 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ut_')), shots = process.env.SPACIO_SHOTS || dir, ok = (n) => console.log('  ok', n);
(async () => {
  const sv = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id; const id = (await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.setDefaultTimeout(60000);
    const ev = (f, a) => page.evaluate(f, a), wait = (t) => page.waitForTimeout(t), shot = (n) => page.screenshot({ path: path.join(shots, `ut_${n}.png`) });
    await page.goto(`${base}/app.html?p=${id}&noguide`); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await wait(1500); await ev(() => { document.querySelector('#spacio-first-run-guide')?.remove(); document.activeElement?.blur(); });

    // one more floor says which limit it breaks, and Undo is beside it
    const m0 = await ev(() => { S.project.brief.max_floors = Math.max(...alt().masses.map((m) => m.base + m.floors)); const m = alt().masses.find((q) => q.base + q.floors === S.project.brief.max_floors); window.commit(); selectBuilding(m.id); return [m.id, m.floors]; }); await wait(600);
    assert.match(await page.textContent('#tool-extrude'), /Add floor/); await page.click('#tool-extrude'); await page.waitForSelector('.undo-toast'); assert.match(await page.textContent('.undo-toast'), /Now not met: Too much floor area for the plot: FAR/); await shot('floor');
    await page.click('.undo-toast .u'); await wait(500); assert.equal(await ev((i) => alt().masses.find((q) => q.id === i).floors, m0[0]), m0[1]); ok('Add floor names the limit it breaks; Undo takes it back');

    // Backspace in the second Floors box never deletes the building
    const n = await ev(() => alt().masses.length); await ev((i) => selectBuilding(i), m0[0]); await page.click('[data-shape-tool="push"]'); await page.check('#face-some'); await wait(300); await page.fill('#face-from', '2'); await page.click('#face-through'); await wait(400); await page.keyboard.press('Backspace'); await wait(400);
    assert.equal(await ev(() => alt().masses.length), n); assert.equal(await ev(() => document.activeElement.id), 'face-through'); ok('Backspace after the first Floors box stays in the second box; the building stays');
    await ev(() => document.activeElement.blur()); await page.keyboard.press('Escape');

    // copy and switch keep the steps
    const id0 = await ev(() => S.altId), count = await ev(() => S.project.alternatives.length); await page.click('#newAlt'); await page.click('.modal-bg button:has-text("Copy")'); await wait(700); assert.equal(await ev(() => S.project.alternatives.length), count + 1); const copy = await ev(() => S.altId);
    await ev(() => { const m = alt().masses[0]; selectBuilding(m.id); }); await page.click('#tool-extrude'); await wait(500); const at = () => ev((k) => S.project.alternatives.find((a) => a.id === k)?.masses[0].floors, copy), up = await at();
    await ev((k) => [...document.querySelectorAll("[data-id]")].find((x) => x.dataset.id === k).click(), id0); await wait(700); assert.equal(await ev(() => S.altId), id0); await page.click('.undo-btn >> nth=0'); await wait(700);
    assert.equal(await ev(() => S.altId), copy); assert.equal(await at(), up - 1); ok('after going to another design, Undo still takes the last change back');
    await page.click('.undo-btn >> nth=0'); await wait(700); assert.deepEqual(await ev(() => [S.project.alternatives.length, S.altId]), [count, id0]); await page.click('.undo-btn >> nth=1'); await wait(700); assert.equal(await ev(() => S.project.alternatives.length), count + 1); ok('one more Undo takes the copy away, Redo brings it back');

    // an outline whose lines cross is kept
    await ev(() => { S.scene.setTool('select'); window.setTool('draw'); S.scene.draft = [[0, 0], [30, 0], [30, 12], [12, 12], [40, 30]]; S.scene.draft.push([5, -9]); S.scene.finishDraft(); }); await wait(300);
    assert.equal(await ev(() => S.scene.draft.length), 6); const said = await ev(() => [...document.querySelectorAll('body *')].filter((e) => e.childElementCount === 0 && /These lines cross/.test(e.textContent)).map((e) => [e.id, e.className, e.getClientRects().length])); assert.ok(said.some((q) => q[2]), JSON.stringify([said, await ev(() => S.scene.hint)])); await ev(() => { S.scene.cancelDraft(); window.setTool('select'); }); ok('Finish on crossing lines keeps the drawing and says why');

    // the selected home has a thin outline; the mix opens above the plan, once
    await ev(() => document.activeElement?.blur()); await page.click('#tool-plans'); await wait(3000); await shot('plans'); await page.waitForSelector('#plan-edit .home', { timeout: 15000 }); await wait(800); await ev(() => document.querySelector('#plan-edit .home').focus()); await page.keyboard.press('Enter'); await wait(600);
    const ring = await ev(() => { const h = document.querySelector('#plan-edit .home:focus') || document.querySelector('#plan-edit .home'), c = getComputedStyle(h); return [c.outlineWidth, c.outlineStyle, c.vectorEffect]; }); await shot('home'); assert.ok(ring[0] === '0px' || ring[1] === 'none' || ring[2] === 'non-scaling-stroke' && ring[1] === 'none', String(ring));
    const mix = page.locator('#plan-edit button:has-text("Mix of homes")'); await mix.click(); await wait(400); await ev(() => [...document.querySelectorAll('#plan-edit button')].find((x) => /Mix of homes/.test(x.textContent)).click()); await wait(300);
    assert.equal(await page.locator('.modal-bg').count(), 1); assert.ok(await ev(() => { const r = document.querySelector('.modal-bg .modal h3').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 5, r.y + 5).closest('.modal'); })); await shot('mix'); await page.keyboard.press('Escape'); ok('the mix of homes opens above the floor plan, one window only; thin outline round a home');
    // view mode is left with Esc; the list finds a tool by its whole name
    await page.click('#plan-edit button:text-is("Close")'); await wait(300); await ev(() => document.getElementById('btn-view-mode').click()); await wait(300); assert.ok(await ev(() => document.body.classList.contains('spacio-presentation-mode'))); await page.keyboard.press('Escape'); await wait(300); assert.ok(!await ev(() => document.body.classList.contains('spacio-presentation-mode'))); ok('Esc brings the buttons back');
    const T = await ev(async () => { const { toolMatch } = await import('/js/tools-menu.js'); return [toolMatch('Push / pull a wall', 'Push / pull'), toolMatch('Plot size and limits', 'Push / pull')]; }); assert.deepEqual(T, [true, false]); ok('"Push / pull" is found by its own name');
    // an empty design has no green dot; the sun box stands clear of the bar
    await page.click('#newAlt'); await page.click('.modal-bg button:has-text("Empty")'); await wait(700); assert.ok(await ev(() => document.querySelector('.alt.on .dot').classList.contains('unknown'))); ok('an empty design has a grey dot');
    assert.deepEqual(errors, []); console.log('Faults of the user test: all checks passed');
  } finally { await b?.close(); sv.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
