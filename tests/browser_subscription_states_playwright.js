// Phase 6 on the web version: a failed payment, a pause, a cancelled and an ended subscription are said on the account button, in its menu
// and at zero credits, and nobody is offered a second subscription. A colleague who deleted their account reads "Former member".
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const OUT = process.env.EVIDENCE_DIR || '', R = {}; let bad = 0;
const ok = (n, v, x) => { R[n] = { pass: !!v, ...(x === undefined ? {} : { seen: x }) }; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)); };
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ACC = 'https://account.example.com';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try { for (const s of [['1440x900', 1440, 900, 'en'], ['390x844', 390, 844, 'en'], ['1440x900-ar', 1440, 900, 'ar'], ['390x844-ar', 390, 844, 'ar']]) await one(...s); }
  catch (e) { ok('finished', false, e.stack.slice(0, 900)); } finally { await browser.close(); if (OUT) fs.writeFileSync(path.join(OUT, 'subscription-states.json'), JSON.stringify(R, null, 1)); }
  process.exit(bad ? 1 : 0);

  async function one(size, width, height, lang) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_sub_')), orders = path.join(dir, 'orders'), arabic = lang === 'ar', phone = width < 760, errors = [], AL = arabic ? 'lang=ar' : '', q = (u) => u + (AL ? (u.includes('?') ? '&' : '?') + AL : ''), t = (n, v, x) => ok(`${size} ${n}`, v, x);
    let turn = 0; const order = (o) => fs.writeFileSync(orders, JSON.stringify({ ...o, turn: ++turn }));
    order({ sub: { Ana: { state: 'past_due', active: true, status: 'past_due' } } });
    const server = spawn(PY, ['tests/tools/hosted_pair.py', path.join(dir, 'data'), path.join(dir, 'charged'), path.join(dir, 'down'), orders], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      const base = await new Promise((res, rej) => { server.stdout.once('data', (d) => res(String(d).trim())); server.once('exit', () => rej(new Error('server stopped'))); });
      const c = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' }); await c.route('https://**', (r) => r.abort());
      await c.addCookies([{ name: 'rea_session', value: 'tok-ana', url: base }]); await c.addInitScript((l) => { try { localStorage.setItem('spacio.guideDismissed', '1'); localStorage.setItem('spacio_lang', l); } catch { /* blocked */ } }, lang);
      const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); const wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (OUT) { await wait(350); await p.screenshot({ path: path.join(OUT, `${n}-${size}.png`) }); } };
      const toast = () => p.evaluate(() => { const e = document.querySelector('.toast'); return e && e.style.display !== 'none' ? e.textContent : ''; }), noEnglish = (s) => !arabic || !/payment|subscription|credits|card|Cancelled/.test(s);
      const look = () => p.evaluate(() => { const b = document.getElementById('acct-btn'), m = document.getElementById('acct-pop'), r = m.getBoundingClientRect(); return { alert: b.classList.contains('needs-look'), label: b.getAttribute('aria-label'), text: m.innerText.replace(/\s+/g, ' '), links: [...m.querySelectorAll('a')].map((a) => a.getAttribute('href')), fits: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0, low: [...m.querySelectorAll('nav > *')].some((x) => x.getBoundingClientRect().height < 44) }; });
      const fresh = async ({ state, active }) => { for (let i = 0; i < 60; i++) { if (await p.evaluate(async () => (await (await fetch('/api/hosted', { headers: { 'X-Fresh': '1' } })).json()).status?.subscription).then((x) => x?.state === state && x.active === active)) return; await wait(500); } throw new Error(`the account service was not asked: ${state}`); };      // asked anew at most every few seconds
      const say = async (sub, credits) => { order({ sub: sub ? { Ana: sub } : {}, credits: { Ana: credits ?? 40 } }); if (!p.url().startsWith(base)) await p.goto(`${base}/?lang=${lang}`); await fresh(sub); await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#acct-btn'); const told = await toast(); await p.focus('#acct-btn'); await p.keyboard.press('Enter'); await wait(200); return { ...(await look()), told }; };

      order({ sub: { Ana: { state: 'past_due', active: true, status: 'past_due' } }, credits: { Ana: 40 } });
      const due = await (async () => { await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#acct-btn'); const told = await toast(); await p.focus('#acct-btn'); await p.keyboard.press('Enter'); await wait(200); return { ...(await look()), told }; })();
      t('failed payment: marked on the button, said once, the card comes first', due.alert && (arabic ? /تحديث بطاقتك/ : /payment did not go through/).test(due.label + due.told) && due.told && due.links[0] === q(`${ACC}/billing/portal?to=card`) && !due.links.includes(`${ACC}/pricing`) && due.fits && !due.low && noEnglish(due.text + due.told), due); await shot('past-due');
      const again = await say({ state: 'past_due', active: true, status: 'past_due' }); t('failed payment: not said a second time in the same visit, but still marked', !again.told && again.alert, again.told);
      const off = await say({ state: 'past_due', active: false, status: 'past_due' }); t('failed payment and access over: the credits count and are shown', off.alert && /40/.test(off.text) && !off.links.includes(`${ACC}/pricing`) && noEnglish(off.text), off.text);
      const end = await say({ state: 'ending', active: true, status: 'active', ends_at: '2027-01-30T00:00:00+00:00' }); t('cancelled: Pro until the day it ends', !end.alert && /30/.test(end.text) && /2027/.test(end.text) && end.links[0] === q(`${ACC}/billing/portal`) && noEnglish(end.text), end.text); await shot('ending');
      const rest = await say({ state: 'paused', active: false, status: 'paused' }); t('paused: said, with the way to go on with it', rest.alert && rest.links[0] === q(`${ACC}/billing/portal`) && !rest.links.includes(`${ACC}/pricing`) && noEnglish(rest.text), rest.text);
      const gone = await say({ state: 'ended', active: false, status: 'canceled' }); t('ended: said, and the plans are offered again', !gone.alert && gone.links[0] === `${ACC}/pricing` && noEnglish(gone.text), gone.text);
      const well = await say({ state: 'active', active: true, status: 'active' }); t('all is well: nothing is said', !well.alert && !well.told && !/ends|payment/i.test(well.text), well.text);

      // zero credits with a payment missing
      order({ sub: { Ana: { state: 'past_due', active: false, status: 'past_due' } }, credits: { Ana: 0 } }); const pid = await p.evaluate(async () => (await (await fetch('/api/projects')).json())[0].id);
      await p.goto(`${base}/app.html?p=${pid}&noguide=1&lang=${lang}`); await p.waitForFunction(() => window.S?.D?.masses?.length && document.getElementById('acct-btn') && document.getElementById('save').dataset.state === 'Saved', null, { timeout: 90000 }); await wait(1000); await shot('bar');
      await p.evaluate(() => { if (!document.querySelector('[data-x="ifc"]')?.getClientRects().length) document.getElementById('tool-export').click(); }); await p.waitForSelector('[data-x="ifc"]'); await p.evaluate(() => document.querySelector('[data-x="ifc"]').click()); await p.waitForSelector('.up-box', { timeout: 30000 });
      const box = await p.evaluate(() => { const d = document.querySelector('.up-box'), all = d.closest('[role="dialog"], .modal, dialog') || d.parentElement.parentElement; return { text: all.innerText.replace(/\s+/g, ' '), buttons: [...all.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean) }; });
      t('zero credits: the window leads to the card and sells no second subscription', box.buttons.some((b) => b === (arabic ? 'تحديث بطاقتك' : 'Update your card')) && !/USD/.test(box.text) && noEnglish(box.text), box); await shot('zero');
      const to = await p.evaluate(async (w) => { let u = ''; const was = window.open; window.open = (x) => { u = x; }; [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === w).click(); await new Promise((r) => setTimeout(r, 400)); window.open = was; return u; }, arabic ? 'تحديث بطاقتك' : 'Update your card'); t('and opens it', to === q(`${ACC}/billing/portal?to=card`), to);

      const who = await p.evaluate(async () => { const { whoName } = await import('/js/util.js'); return [whoName('Former member'), whoName('Ben'), whoName('')]; }); t('a colleague who deleted their account reads "Former member" in the language of the page', who[0] === (arabic ? 'عضو سابق' : 'Former member') && who[1] === 'Ben' && who[2] === '', who);
      t('no script error', !errors.length, errors); await c.close();
    } finally { server.kill(); }
  }
})();
