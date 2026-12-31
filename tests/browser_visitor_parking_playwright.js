// Visitor bays are asked for, never added silently: on the Money screen of a project that was not made with Quick start, and in Quick start on
// a phone, in English and Arabic, with the keyboard. A project from before keeps its 10% and is not asked.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const OUT = process.env.EVIDENCE_DIR || ''; let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v || x === undefined ? '' : JSON.stringify(x).slice(0, 600)); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_vis_')), port = 21000 + Math.floor(Math.random() * 9000), base = `http://127.0.0.1:${port}`;
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, stdio: 'ignore', env: { ...process.env, SPACIO_DATA_DIR: dir } });
  for (let i = 0; i < 80; i++) { if (await fetch(`${base}/api/projects`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)); }
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
  try {
    for (const [size, width, height, lang] of [['1440x900', 1440, 900, 'en'], ['390x844-ar', 390, 844, 'ar']]) {
      const demo = (await (await fetch(`${base}/api/onboarding/demo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).project_id;
      const c = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' }); await c.route('https://**', (r) => r.abort()); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      const shot = (n) => OUT && p.screenshot({ path: path.join(OUT, `visitors-${n}-${size}.png`) }), t = (n, v, x) => ok(`${size} ${n}`, v, x);
      await p.goto(`${base}/app.html?p=${demo}&noguide=1&lang=${lang}`); await p.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 90000 }); await p.waitForTimeout(700);
      const money = async () => { await p.evaluate(() => document.getElementById('dock-btn-money').click()); await p.waitForSelector('#apAnswer'); await p.waitForTimeout(500); };
      await money(); t('a project from before is not asked and keeps its figure', !(await p.$('[data-visitor-card]')) && await p.evaluate(() => S.project.parking.visitor_pct === 10), await p.evaluate(() => S.project.parking.visitor_pct));
      await p.evaluate(() => { Object.assign(S.project.parking, { visitor_pct: 0, visitor_asked: false }); window.commit(); }); await money();
      const before = await p.evaluate(() => S.D.parking.required), card = await p.evaluate(() => { const e = document.querySelector('[data-visitor-card]'), r = e?.getBoundingClientRect(); return e && { role: e.getAttribute('role'), name: !!e.getAttribute('aria-label'), in: r.left >= 0 && r.right <= innerWidth, h: Math.min(...[...e.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height)), text: e.innerText }; });
      t('a new project is asked on the Money screen', card && card.role === 'group' && card.name && card.in && card.h >= (width < 760 ? 44 : 28) && (lang === 'ar' ? /هل تريد/.test(card.text) && !/visitor/i.test(card.text) : /Add 10% visitor parking/.test(card.text)), card); await p.evaluate(() => document.querySelector('[data-visitor-card]').scrollIntoView({ block: 'center' })); await shot('money');
      await p.focus('[data-visitors="yes"]'); await p.keyboard.press('Enter'); await p.waitForFunction(() => !document.querySelector('[data-visitor-card]') && S.project.parking.visitor_asked, null, { timeout: 30000 });
      const after = await p.evaluate(() => [S.project.parking.visitor_pct, S.D.parking.required]); t('Yes by keyboard adds 10% and the question is gone', after[0] === 10 && after[1] > before, [before, after]);
      await p.evaluate(() => { S.project.parking.visitor_asked = false; S.project.parking.visitor_pct = 0; window.commit(); }); await money(); await p.click('[data-visitors="no"]'); await p.waitForFunction(() => !document.querySelector('[data-visitor-card]'), null, { timeout: 30000 });
      t('No adds none and is remembered', await p.evaluate((b) => S.project.parking.visitor_pct === 0 && S.project.parking.visitor_asked && S.D.parking.required === b, before));
      await p.evaluate(() => { document.querySelectorAll('.modal-bg, #quick-start').forEach((e) => e.remove()); document.body.insertAdjacentHTML('beforeend', '<button data-open-quick id="tq"></button>'); document.getElementById('tq').click(); }); await p.waitForSelector('#quick-start');
      const q = await p.evaluate(() => { const f = document.getElementById('qsVisitors'); f.scrollIntoView({ block: 'center' }); return { on: document.querySelector('[name="qs-visitors"]:checked')?.value, w: f.scrollWidth <= f.clientWidth + 1 }; }); t('Quick start shows the answer given before', q.on === 'no' && q.w, q); await shot('quick'); await c.close();
    }
    ok('no script error', !errors.length, errors);
  } catch (e) { ok('finished', false, e.stack.slice(0, 800)); } finally { await browser.close(); server.kill(); }
  process.exit(bad ? 1 : 0);
})();
