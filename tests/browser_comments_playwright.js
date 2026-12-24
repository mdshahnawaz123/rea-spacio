// T-058 Browser check: Pin comment on model, escape plain text, reply, mark done, delete + undo,
// server rejects bad comments, Arabic RTL and 390px phone screenshots.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9130 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_cm_'));
const shots = process.env.SPACIO_SHOTS || dataDir;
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
      const { newProject } = await import('/js/model.js');
      const p = newProject('T-058 Comments Check');
      p.site.plot = [[0, 0], [120, 0], [120, 90], [0, 90]];
      const m = { id: 'b1', name: 'Tower 1', use: 'residential', base: 0, floors: 5, ftf: 3.4, shapes: [{ outer: [[30, 25], [75, 25], [75, 55], [30, 55]], holes: [] }] };
      p.alternatives = [{ id: 'a1', name: 'A', masses: [m] }];
      p.activeAlt = 'a1';
      return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });

    const load = async (pg) => {
      await pg.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' });
      await pg.waitForFunction(() => window.S?.D?.masses?.length && window.__comments, null, { timeout: 90000 });
      await pg.waitForTimeout(700);
      await pg.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    };

    await load(page);
    await page.click('#btn-all-tools');
    await page.click('#btool-comment');
    check(await page.locator('#comments-panel').isVisible(), 'comments panel opens');
    check(await page.evaluate(() => window.__comments.isPlacing()), 'in placing mode');

    // Click on the building centre in 3D view
    const pt = await page.evaluate(() => {
      const r = document.querySelector('#vp canvas').getBoundingClientRect();
      const v = S.scene.cam.position.clone().set(52, 17, -40).project(S.scene.cam);
      return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
    });
    await page.mouse.click(pt[0], pt[1]);
    await page.waitForSelector('#cm-text-input', { timeout: 5000 });
    await page.fill('#cm-text-input', 'Check parapet <img src=x onerror=alert(1)>');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);

    // the comment belongs to the building that was clicked and goes with it
    const own = await page.evaluate(() => { const c = S.project.comments[0], m = S.project.alternatives[0].masses[0]; return { mass: c.mass, id: m.id }; });
    check(own.mass === own.id, `the comment is attached to the building: ${JSON.stringify(own)}`);
    const left = () => page.evaluate(() => parseFloat(document.querySelector('.cm-pin').style.left)), was = await left();
    await page.evaluate(() => { const m = S.project.alternatives[0].masses[0]; m.shapes = m.shapes.map((q) => ({ ...q, outer: q.outer.map(([x, y]) => [x + 12, y]) })); window.commit(); }); await page.waitForTimeout(700);
    check(Math.abs(await left() - was) > 15, 'the pin moves with its building');
    await page.evaluate(() => { const m = S.project.alternatives[0].masses[0]; m.shapes = m.shapes.map((q) => ({ ...q, outer: q.outer.map(([x, y]) => [x - 12, y]) })); window.commit(); }); await page.waitForTimeout(500);
    const pinCount = await page.locator('.cm-pin').count();
    check(pinCount === 1, `expected 1 numbered pin, got ${pinCount}`);
    const injectedImg = await page.locator('#comments-panel img').count();
    check(injectedImg === 0, 'HTML tags in comment text must be escaped');

    // Reply & mark done
    const cid = await page.evaluate(() => S.project.comments[0].id);
    await page.fill(`[data-cm-reply-in="${cid}"]`, 'Will revise to 1.2 m');
    await page.click(`[data-cm-reply="${cid}"]`);
    await page.waitForTimeout(250);
    check((await page.evaluate(() => S.project.comments[0].replies.length)) === 1, 'reply saved');
    await page.screenshot({ path: path.join(shots, 't058_desktop.png') });

    await page.click(`[data-cm-done="${cid}"]`);
    await page.waitForTimeout(200);
    check(await page.evaluate(() => S.project.comments[0].done) === true, 'marked done');

    // Delete + 1-step Undo restores comment
    await page.click(`[data-cm-del="${cid}"]`);
    await page.waitForTimeout(200);
    check((await page.evaluate(() => S.project.comments.length)) === 0, 'deleted');
    await page.evaluate(() => document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
    await page.waitForTimeout(400);
    check((await page.evaluate(() => S.project.comments.length)) === 1, 'undo restored comment');

    // Server refuses bad comment payload (>1000 chars)
    const badStatus = await page.evaluate(async (k) => {
      const d = await (await fetch(`/api/projects/${k}`)).json();
      d.project.comments = [{ id: 'bad', alt: 'a1', at: [0, 0, 0], text: 'x'.repeat(1200), by: 'A', done: false, replies: [] }];
      return (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: d.project }) })).status;
    }, id);
    check(badStatus === 400, `server should refuse >1000 char comment, got ${badStatus}`);

    // Arabic screenshot
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('ar'); window.refresh(); window.__comments.openPanel(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(shots, 't058_arabic.png') });
    await page.evaluate(async () => { const i = await import('/js/i18n.js'); await i.setLocale('en'); });

    // 390px phone screenshot + fit check
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await load(phone);
    await phone.evaluate(() => window.__comments.openPanel());
    await phone.waitForTimeout(500);
    const pr = await phone.evaluate(() => {
      const b = document.getElementById('comments-panel').getBoundingClientRect();
      return [b.left, b.right, b.height];
    });
    check(pr[0] >= 0 && pr[1] <= 390.5, `phone panel fits 390px: ${pr}`);
    await phone.screenshot({ path: path.join(shots, 't058_phone.png') });
    await phone.close();

    check(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('browser comments: all checks passed');
  } finally {
    await browser?.close();
    server.kill();
    if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
