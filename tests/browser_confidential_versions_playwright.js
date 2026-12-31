// Versions from a confidential time: the owner sees them marked and is warned before bringing one back; a member never sees them.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const OUT = process.env.EVIDENCE_DIR || '', R = {}; let bad = 0;
const ok = (n, v, x) => { R[n] = { pass: !!v, ...(x === undefined ? {} : { seen: x }) }; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { for (const s of [['1440x900', 1440, 900, 'en'], ['390x844', 390, 844, 'en'], ['390x844-ar', 390, 844, 'ar']]) await run(...s); } catch (e) { ok('finished', false, e.message.slice(0, 400)); } finally { await browser.close(); if (OUT) fs.writeFileSync(path.join(OUT, 'confidential-versions.json'), JSON.stringify(R, null, 1)); }
  process.exit(bad ? 1 : 0);

  async function run(size, width, height, lang) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_cv_')), t = (n, v, x) => ok(`${size} ${n}`, v, x), errors = [];
    const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['tests/tools/hosted_pair.py', path.join(dir, 'data')], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      const base = await new Promise((res, rej) => { server.stdout.once('data', (d) => res(String(d).trim())); server.once('exit', () => rej(new Error('server stopped'))); });
      const person = async (who) => { const c = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' }); await c.route('https://**', (r) => r.abort()); await c.addCookies([{ name: 'rea_session', value: `tok-${who}`, url: base }]); await c.addInitScript((l) => { try { localStorage.setItem('spacio.guideDismissed', '1'); localStorage.setItem('spacio_lang', l); } catch { /* blocked */ } }, lang); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
      const ana = await person('ana'), ben = await person('ben'); await ana.goto(`${base}/`); await ben.goto(`${base}/`);
      const call = (p, method, url, body) => p.evaluate(async ([m, u, b]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, ...(b ? { body: JSON.stringify(b) } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; }, [method, url, body]);
      const id = await ana.evaluate(async () => {
        const { newProject } = await import('/js/model.js'), p = newProject('Creek tower'), send = async (m, u, b) => (await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
        p.site.plot = [[0, 0], [110, 0], [110, 70], [0, 70]]; p.site.frontEdges = [0]; p.activeAlt = 'a'; p.alternatives = [{ id: 'a', name: 'A', masses: [{ id: 't1', name: 'North block', use: 'residential', base: 0, floors: 5, ftf: 3.3, shapes: [{ outer: [[10, 15], [42, 15], [42, 33], [10, 33]], holes: [] }] }] }];
        const { id: k } = await send('POST', '/api/projects', { project: p }); let v = 1; for (const [floors, confidential] of [[20, true], [6, false]]) { p.alternatives[0].masses[0].floors = floors; await send('PUT', `/api/projects/${k}`, { base_version: v++, project: { ...p, confidential } }); } return k;
      });
      const link = (await call(ana, 'POST', `/api/projects/${id}/team/invite`, {})).body.url; await call(ben, 'POST', '/api/join', { token: link.split('join=')[1] });
      const open = async (p) => { await p.goto(`${base}/app.html?p=${id}&noguide=1`); await p.waitForFunction(() => window.S?.D?.masses?.length && S.role && !S.dirty && !S.saving, null, { timeout: 90000 }); await p.waitForTimeout(4000); await p.waitForFunction(() => !S.dirty && !S.saving); };
      const versions = async (p) => { await p.evaluate(() => document.getElementById('btn-versions').click()); await p.waitForSelector('.modal [data-ver]'); return p.evaluate(() => [...document.querySelectorAll('.modal [data-ver]')].map((b) => [Number(b.dataset.ver), !!b.querySelector('.ver-conf')])); };
      const shot = async (p, n) => { if (OUT) { await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, `${n}-${size}.png`) }); } }, shut = async (p) => { await p.evaluate(() => document.querySelectorAll('.modal-bg').forEach((e) => e.remove())); };
      await open(ana); const his = await versions(ana); t('owner: the confidential version is listed and marked, the others are not', his.some(([v, c]) => v === 2 && c) && his.filter(([, c]) => c).length === 1 && his.some(([v]) => v === 1), his); await shot(ana, 'owner-list');
      await ana.click('[data-ver="2"]'); await ana.waitForSelector('.modal .btn.primary'); const warn = await ana.textContent('.modal'); t('owner: warned that members will see it', /everybody who takes part|كل المشاركين/.test(warn) && (lang === 'ar') === /[\u0600-\u06ff]/.test(warn), warn); await shot(ana, 'owner-warning');
      await ana.click('.modal [data-i="0"]'); await ana.waitForTimeout(800); t('owner: Cancel changes nothing', await ana.evaluate(() => alt().masses[0].floors) === 6);
      await open(ben); const seen = await versions(ben); t('member: the confidential version is not in the list', seen.length && !seen.some(([v, c]) => v === 2 || c), seen); await shot(ben, 'member-list'); await shut(ben);
      const no = await call(ben, 'POST', `/api/projects/${id}/restore`, { version: 2, force: true }); t('member: asking the server directly is refused', no.status === 403 && no.body.detail === 'This version is from a confidential period. Only the owner can restore it.', no);
      await versions(ana); await ana.click('[data-ver="1"]'); await ana.waitForFunction(() => alt().masses[0].floors === 5, null, { timeout: 20000 }); t('owner: an open version comes back without the question', !(await ana.locator('.modal-bg').count()));
      await versions(ana); await ana.click('[data-ver="2"]'); await ana.waitForSelector('.modal .btn.primary'); await ana.click('.modal .btn.primary'); await ana.waitForFunction(() => alt().masses[0].floors === 20, null, { timeout: 20000 }); await ben.waitForFunction(() => alt().masses[0].floors === 20, null, { timeout: 20000 });
      t('owner: brought back after the answer; the project stays open and the member stays in', (await call(ben, 'GET', `/api/projects/${id}`)).body.project.confidential === false); t('no page errors', !errors.length, errors);
    } finally { server.kill(); for (const c of browser.contexts()) await c.close().catch(() => {}); }
  }
})().catch((e) => { console.error(e); process.exit(1); });
