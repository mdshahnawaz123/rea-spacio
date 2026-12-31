// Phase 7: a tab that was opened before an update shows "New version" with one Reload button, in both languages and sizes. The page never
// reloads by itself, saves first, stays when saving does not work, and loses nothing. The desktop version is never bothered.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const OUT = process.env.EVIDENCE_DIR || '', R = {}; let bad = 0;
const ok = (n, v, x) => { R[n] = { pass: !!v, ...(x === undefined ? {} : { seen: x }) }; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v || x === undefined ? '' : JSON.stringify(x).slice(0, 700)); };
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { for (const s of [['1440x900', 1440, 900, 'en'], ['390x844', 390, 844, 'en'], ['1440x900-ar', 1440, 900, 'ar'], ['390x844-ar', 390, 844, 'ar']]) await web(...s); await desktop(); }
  catch (e) { ok('finished', false, e.stack.slice(0, 900)); } finally { await browser.close(); if (OUT) fs.writeFileSync(path.join(OUT, 'new-version.json'), JSON.stringify(R, null, 1)); }
  process.exit(bad ? 1 : 0);

  async function web(size, width, height, lang) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_nv_')), app = path.join(dir, 'web'), arabic = lang === 'ar', errors = [], t = (n, v, x) => ok(`${size} ${n}`, v, x);
    fs.cpSync(path.join(root, 'web'), app, { recursive: true }); let n = 0; const update = async () => { fs.appendFileSync(path.join(app, 'js/util.js'), `\n// version ${++n}\n`); await new Promise((r) => setTimeout(r, 5200)); };      // a real change of a served file
    const server = spawn(PY, ['tests/tools/hosted_pair.py', path.join(dir, 'data')], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, TEST_WEB: app } });
    try {
      const base = await new Promise((res, rej) => { server.stdout.once('data', (d) => res(String(d).trim())); server.once('exit', () => rej(new Error('server stopped'))); });
      const c = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' }); await c.route('https://**', (r) => r.abort());
      await c.addCookies([{ name: 'rea_session', value: 'tok-ana', url: base }]); await c.addInitScript((l) => { try { localStorage.setItem('spacio.guideDismissed', '1'); localStorage.setItem('spacio_lang', l); } catch { /* blocked */ } }, lang);
      const p = await c.newPage(), dialogs = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => { dialogs.push(d.type()); d.accept(); }); const wait = (ms) => p.waitForTimeout(ms), shot = async (k) => { if (OUT) await p.screenshot({ path: path.join(OUT, `new-version-${k}-${size}.png`) }); };
      const pid = await (async () => { await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#acct-btn'); for (let i = 0; i < 40; i++) { const l = await p.evaluate(async () => (await fetch('/api/projects')).json()); if (l.length) return l[0].id; await wait(250); } throw new Error('no sample project'); })();
      const ready = () => p.waitForFunction(() => window.S?.D?.masses?.length && document.getElementById('acct-btn') && document.getElementById('save').dataset.state === 'Saved', null, { timeout: 90000 });
      const open = async () => { await p.goto(`${base}/app.html?p=${pid}&noguide=1&lang=${lang}`); await ready(); await wait(800); };
      /** The person comes back to the tab, more than half a minute after the last question. */
      const back = () => p.evaluate(() => { const real = Date.now; window.__ahead = (window.__ahead || 0) + 40000; Date.now = () => real() + window.__ahead; window.dispatchEvent(new Event('focus')); Date.now = real; });
      const floors = async () => p.evaluate(async (id) => { const d = await (await fetch(`/api/projects/${id}`)).json(); return d.project.alternatives.find((a) => a.id === window.S.altId).masses[0].floors; }, pid);
      const box = () => p.evaluate(() => { const b = document.getElementById('new-version'); if (!b) return null; const r = b.getBoundingClientRect(), q = b.querySelector('button').getBoundingClientRect(), hit = [...document.querySelectorAll('button, a, input, select')].filter((e) => !b.contains(e) && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').filter((e) => { const x = e.getBoundingClientRect(); return x.right > r.left + 1 && x.left < r.right - 1 && x.bottom > r.top + 1 && x.top < r.bottom - 1; }).map((e) => e.id || e.textContent.trim().slice(0, 20)); return { text: b.innerText.replace(/\s+/g, ' '), role: b.getAttribute('role'), live: b.getAttribute('aria-live'), name: b.getAttribute('aria-label'), buttons: b.querySelectorAll('button').length, dir: getComputedStyle(b).direction, fits: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, h: Math.round(q.height), covers: hit }; });

      await open(); await wait(700); t('a tab with the newest version shows nothing', !await box());
      await p.evaluate(() => { window.__sameTab = 1; }); await update(); await back(); await p.waitForSelector('#new-version button', { timeout: 15000 }); await wait(300); const seen = await box();
      t('after an update the old tab says so: named, spoken, one button, on the screen, covering no control', seen.role === 'region' && seen.live === 'polite' && seen.name && seen.buttons === 1 && seen.fits && seen.h >= 44 && !seen.covers.length && seen.dir === (arabic ? 'rtl' : 'ltr') && (arabic ? !/New version|Reload|saved/.test(seen.text) : /Reload/.test(seen.text)), seen); await shot('notice');
      await p.keyboard.press('Escape'); await p.mouse.click(width / 2, height / 2); await wait(300); t('it cannot be closed', !!await box());

      // saving does not work: the page stays, and so does the work
      const was = await floors(); await p.route('**/api/projects/*', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
      await p.evaluate((k) => { window.masses()[0].floors = k; window.commit(); }, was + 1); await wait(1500); t('it never reloads by itself, also not with unsaved work', await p.evaluate(() => window.__sameTab === 1));
      await p.focus('#new-version button'); await p.keyboard.press('Enter'); await wait(500); const during = await p.evaluate(() => document.querySelector('#new-version button').getAttribute('aria-busy')); await p.waitForFunction(() => !document.querySelector('#new-version [aria-busy]'), null, { timeout: 30000 }); const why = await box();
      t('saving does not work: said, not reloaded, the change is still on the screen', during === 'true' && await p.evaluate(() => window.__sameTab === 1) && await p.evaluate(() => window.masses()[0].floors) === was + 1 && (arabic ? /لم يُعد تحميل/ : /not reloaded/).test(why.text) && await p.evaluate(() => document.activeElement?.closest('#new-version') != null), { during, why }); await shot('not-saved');
      await p.unroute('**/api/projects/*');

      // the change is made and Reload is pressed at once, before the usual saving has begun
      await p.evaluate((k) => { window.masses()[0].floors = k; window.commit(); document.querySelector('#new-version button').click(); }, was + 2); await p.waitForFunction(() => window.__sameTab !== 1 && window.S?.D?.masses?.length, null, { timeout: 90000 }); await ready(); await wait(1200);
      t('Reload saves first: nothing is lost, and the browser asks nothing', await floors() === was + 2 && await p.evaluate(() => window.masses()[0].floors) === was + 2 && !dialogs.length, { server: await floors(), was, dialogs });
      t('the new page has the new version and shows no notice', !await box() && p.url().includes(pid));

      // the list of projects, and a server that goes back to the old version
      await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#acct-btn'); await wait(500); const before = fs.readFileSync(path.join(app, 'js/util.js')); await update(); await back(); await p.waitForSelector('#new-version button', { timeout: 15000 }); const l = await box(); t('the list of projects says it too', l.fits && l.buttons === 1, l); await shot('list');
      fs.writeFileSync(path.join(app, 'js/util.js'), before); await new Promise((r) => setTimeout(r, 5200)); await back(); await p.waitForFunction(() => !document.getElementById('new-version'), null, { timeout: 15000 }); t('the server went back to the version of this tab: the notice goes', true);
      await p.route('**/api/version', (r) => r.abort()); await back(); await wait(500); t('no answer from the server is not taken for a new version', !await box()); t('no script error', !errors.length, errors); await c.close();
    } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
  }
  async function desktop() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_nvd_')), port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`, server = spawn(PY, ['server.py', '--port', String(port)], { cwd: root, stdio: 'ignore', env: { ...process.env, SPACIO_DATA_DIR: dir } });
    try {
      for (let i = 0; i < 100; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)); }
      const c = await browser.newContext({ serviceWorkers: 'block' }), p = await c.newPage(), asked = []; await c.route('https://**', (r) => r.abort()); p.on('request', (r) => { if (/\/api\/version/.test(r.url())) asked.push(r.url()); }); await p.goto(`${base}/`); await p.waitForTimeout(2500); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(500);
      ok('desktop: never asks and never shows it', !asked.length && !await p.locator('#new-version').count(), asked); await c.close();
    } finally { server.kill(); }
  }
})();
