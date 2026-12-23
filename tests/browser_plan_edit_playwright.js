// Changing homes by hand in the 2D floor plan: mouse, keyboard and a phone; undo, saving, and being told when a change no longer fits.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8990 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_planedit_')), shots = process.env.SPACIO_SHOTS || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); }).on('error', () => res(0)));
const post = (u, body) => new Promise((res, rej) => { const q = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (r) => { let s = ''; r.on('data', (d) => (s += d)); r.on('end', () => res(JSON.parse(s))); }); q.on('error', rej); q.end(JSON.stringify(body)); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const projectJson = execFileSync(process.execPath, ['--experimental-default-type=module', '--loader', './tests/vendor-loader.mjs', '--input-type=module', '-e', `
    import fs from 'node:fs'; import vm from 'node:vm'; globalThis.self = globalThis;
    vm.runInThisContext(fs.readFileSync('web/vendor/clipper.js', 'utf8'));
    const { newProject } = await import('./web/js/model.js'); const { fitColumnGrids } = await import('./web/js/column-grid.js');
    const p = newProject('Plan edit check'); p.site.plot = [[0,0],[140,0],[140,90],[0,90]]; p.site.frontEdges = [0]; p.feasibility = { ...p.feasibility, sale_price: 15000 };
    const m = { id: 'slab', name: 'Block A', use: 'residential', base: 0, floors: 8, ftf: 3.2, shapes: [{ outer: [[20,30],[78,30],[78,50],[20,50]], holes: [] }] };
    p.alternatives = [{ id: 'altA', name: 'Option A', masses: fitColumnGrids([m], p) }]; p.activeAlt = 'altA';
    process.stdout.write(JSON.stringify(p));`], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const created = await post(`${base}/api/projects`, { project: JSON.parse(projectJson) });
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [];
    const load = async (page) => {
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${base}/app.html?p=${created.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.S?.D?.masses?.length === 1 && window.__planEdit, null, { timeout: 90000 });
      await page.waitForTimeout(600); await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };
    const state = (page) => page.evaluate(() => { const x = S.D.masses[0], homes = (k) => x.floorData[k].layout.units.map((u) => [u.id, u.type, u.area, JSON.stringify(u.shape)]); return { units: S.D.units, nia: S.D.nia, bays: S.D.parking.required, revenue: S.D.feasibility?.revenue ?? null, f0: homes(0), f1: homes(1), f5: homes(5), undo: S.undo.length, edits: JSON.stringify(x.m.planEdits || null) }; });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await load(page);
    const s0 = await state(page);

    // 1. opened from the cutaway box; a home shows its handles, and a dragged wall changes two homes on every floor like it
    await page.click('[data-t="cut"]').catch(() => page.evaluate(() => document.querySelector('#btn-top-cutaway').click()));
    await page.waitForSelector('#cutEdit'); await page.click('#cutEdit'); await page.waitForSelector('#plan-edit .home'); await page.selectOption('#peFloor', '1');
    check(await page.locator('#plan-edit .home').count() === s0.f1.length, 'every home is drawn');
    const middle = (sel) => page.locator(sel).first().boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height / 2]);
    const pick = async (p, id) => { const at = await p.evaluate((n) => { const e = document.querySelector(`[data-home="${n}"]`), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.4]; }, id); await p.mouse.click(...at); await p.waitForSelector(`[data-home="${id}"][aria-pressed="true"]`); };
    await page.screenshot({ path: path.join(shots, 'plan_edit_open.png') });
    // the wall with the most room to move
    const best = await page.evaluate(async () => { const E = await import('/js/plan-edits.js'), x = S.D.masses[0]; let b = null; for (const w of E.wallsOf(x, 1)) { const g = E.wallRange(x, 1, w, S.project), t = Math.max(g.max, -g.min); if (Math.abs(w.n[0]) > 0.9 && (!b || t > b.t)) b = { a: w.a, b: w.b, t, by: g.max >= -g.min ? 1 : -1, n: w.n }; } return b; });
    await pick(page, best.a);
    const at = await page.evaluate(({ a, b }) => [...document.querySelectorAll('#plan-edit .hd')].findIndex((g) => g.getAttribute('aria-label').includes(`home ${a} `) && g.getAttribute('aria-label').endsWith(`home ${b}`)), best);
    const hd = `#plan-edit [data-wall="${at}"] .hit`, [hx, hy] = await middle(hd), px = await page.evaluate(() => document.querySelector('#plan-edit svg').getScreenCTM().a);
    await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + best.by * best.n[0] * px * 0.6, hy, { steps: 4 }); await page.mouse.move(hx + best.by * best.n[0] * px * 1.2, hy, { steps: 4 });
    const live = await page.textContent('#peLive'); check((live.match(/m²/g) || []).length === 2, `live sizes: ${live}`);
    await page.screenshot({ path: path.join(shots, 'plan_edit_drag.png') });
    await page.mouse.up(); await page.waitForFunction((n) => S.undo.length > n, s0.undo);
    const s1 = await state(page), said = await page.textContent('#plan-edit [role=status]');
    check(/Wall moved\..*Done on 7 floors\./.test(said), said);
    const touched = s1.f1.filter((h, i) => JSON.stringify(h) !== JSON.stringify(s0.f1[i])).map((h) => h[0]).sort((a, b) => a - b);
    check(JSON.stringify(touched) === JSON.stringify([best.a, best.b].sort((a, b) => a - b)), `only the two homes changed: ${touched}`);
    check(JSON.stringify(s1.f5) === JSON.stringify(s1.f1) && JSON.stringify(s1.f0) === JSON.stringify(s0.f0), 'all upper floors, not the ground floor');
    check(Math.abs(s1.nia - s0.nia) < 0.5, 'area kept');

    // 2. undo and redo with the keys
    await page.keyboard.press('Control+z'); check((await state(page)).edits === 'null', 'undone'); await page.keyboard.press('Control+y'); check((await state(page)).edits === s1.edits, 'done again');

    // 3. split on this floor only, then join; homes, parking and money follow
    await page.click('[data-pe="all"][data-v="0"]');
    const big = await page.evaluate(async () => { const E = await import('/js/plan-edits.js'), x = S.D.masses[0]; return E.homesOf(x, 1).find((h) => E.editPlan(x, 1, S.project, { do: 'split', a: h.id }).ok)?.id; });
    if (await page.locator(`[data-home="${big}"][aria-pressed="true"]`).count() === 0) await pick(page, big);
    await page.click('[data-pe="split"]'); await page.waitForFunction((n) => S.D.units === n + 1, s1.units);
    const s2 = await state(page); check(s2.f5.length === s1.f5.length && s2.f1.length === s1.f1.length + 1, 'one floor'); check((await page.textContent('#peTotals')).includes(`${s2.units} homes`), 'totals follow');
    await page.screenshot({ path: path.join(shots, 'plan_edit_split.png') });
    await page.locator('[data-pe="merge"]').first().click(); await page.waitForFunction((n) => S.D.units === n, s1.units);

    // 4. a type that cannot be: a plain reason, nothing changed; lock with the keyboard
    const s3 = await state(page), small = [...s3.f1].sort((a, b) => a[2] - b[2])[0];
    await page.focus(`[data-home="${small[0]}"]`); await page.keyboard.press('Enter'); if (await page.locator(`[data-home="${small[0]}"][aria-pressed="true"]`).count() === 0) await page.keyboard.press('Enter');
    await page.click('[data-pe="type"][data-v="b4"], [data-pe="type"][data-v="b3"]'); const why = await page.textContent('#plan-edit [role=status]');
    check(/at least|bedrooms fit/.test(why) && (await state(page)).edits === s3.edits, why);
    await page.screenshot({ path: path.join(shots, 'plan_edit_refused.png') });
    await page.click('[data-pe="lock"]'); await page.click('[data-pe="split"]'); check(/is locked/.test(await page.textContent('#plan-edit [role=status]')), 'a locked home is not changed');
    // a wall moved with the arrow keys
    const free = await page.evaluate(async () => { const E = await import('/js/plan-edits.js'), x = S.D.masses[0]; const w = E.wallsOf(x, 1).find((q) => { if (q.fixed || Math.abs(q.n[0]) < 0.9) return false; const g = E.wallRange(x, 1, q, S.project); return E.editPlan(x, 1, S.project, { do: 'wall', wall: q, by: Math.sign(q.n[0]) * 0.3 }).ok && g.max - g.min > 0.6; }); return w && { a: w.a, b: w.b }; });
    if (free) { await pick(page, free.a); await page.focus(`#plan-edit .hd[aria-label="Wall between home ${free.a} and home ${free.b}"]`); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight'); check(/0\.3/.test(await page.textContent('#peBy')), 'three steps of 0.1 m'); const n = (await state(page)).undo; await page.keyboard.press('Enter'); await page.waitForFunction((q) => S.undo.length > q, n); }

    // 5. saved and opened again: the same homes; then a thinner building: the user is told and the plan is automatic
    const s4 = await state(page); await page.keyboard.press('Escape'); if (await page.locator('#plan-edit:visible').count()) await page.keyboard.press('Escape'); check(!(await page.locator('#plan-edit:visible').count()), 'Escape closes');
    await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1500); await load(page);
    const s5 = await state(page); check(s5.edits === s4.edits && s5.units === s4.units && s5.nia === s4.nia && JSON.stringify(s5.f1) === JSON.stringify(s4.f1), 'saved');
    await page.screenshot({ path: path.join(shots, 'plan_edit_3d.png') });

    // 6. a phone: handles are a fingertip wide, a wall is dragged by touch, nothing runs off the screen
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), phone = await ctx.newPage(); await load(phone);
    await phone.evaluate(() => window.__planEdit.open()); await phone.waitForSelector('#plan-edit .home');
    await phone.screenshot({ path: path.join(shots, 'plan_edit_phone.png') });
    const target = await phone.evaluate(async () => { const E = await import('/js/plan-edits.js'), x = S.D.masses[0], k = Number(document.querySelector('#peFloor').value); for (const w of E.wallsOf(x, k)) for (const s of [1, -1]) if (!w.fixed && Math.abs(w.n[0]) > 0.9 && E.wallRange(x, k, w, S.project)[s > 0 ? 'max' : 'min'] * s >= 0.5 && E.editPlan(x, k, S.project, { do: 'wall', wall: w, by: 0.5 * s }).ok) return { a: w.a, b: w.b, s: s * Math.sign(w.n[0]) }; return null; });
    check(target, 'a wall to drag');
    const tap = await phone.evaluate((n) => { const r = document.querySelector(`[data-home="${n}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.4]; }, target.a); await phone.touchscreen.tap(...tap); await phone.waitForSelector('#plan-edit .hd');
    const sizes = await phone.evaluate(() => ({ hit: [...document.querySelectorAll('#plan-edit .hit')].map((e) => e.getBoundingClientRect().width), wide: document.documentElement.scrollWidth, buttons: [...document.querySelectorAll('#plan-edit button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.height, r.right]) }));
    check(sizes.hit.every((w) => w >= 40), `handles ${sizes.hit}`); check(sizes.wide <= 391 && sizes.buttons.every(([h, r]) => h >= 39.5 && r <= 391), JSON.stringify(sizes));
    await phone.screenshot({ path: path.join(shots, 'plan_edit_phone_home.png') });
    const spot = await phone.evaluate(({ a, b }) => { const g = [...document.querySelectorAll('#plan-edit .hd')].find((q) => q.getAttribute('aria-label') === `Wall between home ${a} and home ${b}`), r = g.querySelector('.hit').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, document.querySelector('#plan-edit svg').getScreenCTM().a]; }, target);
    const cdp = await ctx.newCDPSession(phone), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), n6 = (await state(phone)).undo;
    await touch('touchStart', spot[0], spot[1]); for (let i = 1; i <= 5; i++) await touch('touchMove', spot[0] + target.s * spot[2] * 0.1 * i, spot[1]);
    await phone.screenshot({ path: path.join(shots, 'plan_edit_phone_drag.png') }); await touch('touchEnd'); await phone.waitForFunction((q) => S.undo.length > q, n6, { timeout: 15000 });
    await phone.waitForTimeout(1500); await phone.close(); await page.waitForTimeout(500); await load(page); const s6 = await state(page); check(s6.edits !== s5.edits, 'saved from the phone');

    // 7. the outline changes so much that the homes no longer fit
    await page.evaluate(() => { const masses = structuredClone(S.project.alternatives[0].masses); masses[0].shapes = [{ outer: [[20, 30], [38, 30], [38, 88], [20, 88]], holes: [] }]; delete masses[0].columnGrid; S.undo.push(JSON.stringify({ altId: S.altId, masses, sel: null }));
      window.__seen = []; new MutationObserver(() => window.__seen.push((document.body.textContent.match(/[^.]*made by hand no longer fit[^.]*/g) || []).join('|'))).observe(document.body, { childList: true, subtree: true, characterData: true }); });
    await page.evaluate(() => window.__planEdit.open()); await page.click('[data-pe="undo"]'); await page.waitForFunction(() => window.__seen.some((v) => v.includes('Block A')), null, { timeout: 15000 });
    check(/no longer fit, because/.test(await page.textContent('[data-issue]')), 'said on the floor too'); check(await page.evaluate(() => S.D.checks.some((c) => /changed by hand/.test(c.rule) && c.status === 'fail')), 'and in the checks');
    await page.screenshot({ path: path.join(shots, 'plan_edit_told.png') });
    await page.click('[data-pe="redo"]'); check((await state(page)).units === s6.units, 'put back: the changes hold again');
    check(!errors.length, errors.join('\n'));
    console.log('plan edit browser check passed', JSON.stringify({ shots }));
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await browser?.close(); server.kill(); }
})();
