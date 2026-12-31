// The save status: visible colours, spoken once, retry by itself (audit A03, A04) and two silent actions (A10, A11).
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const pw = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || path.resolve(__dirname, '..')] }));
const PORT = 8793, BASE = `http://127.0.0.1:${PORT}`, OUT = process.env.EVIDENCE_DIR || '';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-save-'));
const srv = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(PORT)], { cwd: path.join(__dirname, '..'), env: { ...process.env, SPACIO_DATA_DIR: data, SPACIO_ENABLE_CLOUD_AI: '0', PYTHONDONTWRITEBYTECODE: '1' }, stdio: 'ignore' });
const R = {}; let bad = 0; const ok = (n, v, x) => { R[n] = { pass: !!v, seen: x }; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)); };
const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
(async () => {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 250)); }
  const p = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'web/sample/project.json'), 'utf8')); delete p.id;
  const { id } = await (await fetch(BASE + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
  const br = await pw.chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    for (const [name, viewport, lang] of [['1440x900', { width: 1440, height: 900 }, 'en'], ['390x844', { width: 390, height: 844 }, 'en'], ['1440x900-ar', { width: 1440, height: 900 }, 'ar'], ['390x844-ar', { width: 390, height: 844 }, 'ar']]) {
      const cx = await br.newContext({ viewport, serviceWorkers: 'block' }), page = await cx.newPage(), errs = []; page.setDefaultTimeout(60000);
      page.on('pageerror', (e) => errs.push(e.message));
      await page.addInitScript((l) => { try { localStorage.setItem('rea_lang', l); localStorage.setItem('spacio_lang', l); localStorage.setItem('language', l); } catch { /* blocked */ } }, lang);
      await page.goto(`${BASE}/app.html?p=${id}&noguide=1&lang=${lang}`); await page.waitForFunction(() => window.S?.D && window.setSave); await page.waitForTimeout(1500);
      await page.evaluate(() => { window.__said = []; new MutationObserver(() => window.__said.push(document.getElementById('save-live').textContent)).observe(document.getElementById('save-live'), { childList: true, characterData: true, subtree: true }); });
      const look = () => page.evaluate(() => { const e = document.getElementById('save'), c = getComputedStyle(e); let b = e, bg; do { bg = getComputedStyle(b).backgroundColor; b = b.parentElement; } while (b && /, 0\)$/.test(bg)); const r = e.getBoundingClientRect(); return { text: e.textContent, state: e.dataset.state, color: c.color, bg, role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), visible: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth, cut: e.scrollWidth > e.clientWidth + 1, chip: (() => { const k = document.getElementById('conf-chip')?.getBoundingClientRect(), g = document.querySelector('.pinned-metrics-row').getBoundingClientRect(); return !k || !k.width || (Math.abs(k.top + k.height / 2 - r.top - r.height / 2) < 8 && (k.right <= g.left || k.left >= g.right || k.bottom <= g.top)); })(), box: [Math.round(r.left), Math.round(r.right)] }; });
      const seen = {}; for (const s of ['Saved', 'Not saved', 'Saved (Degraded)', 'Conflict']) { await page.evaluate((x) => setSave(x), s); await page.waitForTimeout(500); seen[s] = await look(); if (OUT) await page.screenshot({ path: path.join(OUT, `a04-${name}-${s.replace(/\W+/g, '-').toLowerCase()}.png`), clip: { x: 0, y: 0, width: viewport.width, height: Math.min(140, viewport.height) } }); }
      ok(`${name}: problem states differ from Saved`, ['Not saved', 'Saved (Degraded)', 'Conflict'].every((s) => seen[s].color !== seen.Saved.color) && seen.Conflict.color !== seen['Not saved'].color, Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.color])));
      ok(`${name}: contrast at least 4.5`, ['Not saved', 'Saved (Degraded)', 'Conflict'].every((s) => ratio(seen[s].color, seen[s].bg) >= 4.5), ['Not saved', 'Saved (Degraded)', 'Conflict'].map((s) => ratio(seen[s].color, seen[s].bg)));
      ok(`${name}: problem states on screen, not cut, reachable by keyboard`, ['Not saved', 'Saved (Degraded)', 'Conflict'].every((s) => seen[s].visible && !seen[s].cut && seen[s].chip && seen[s].role === 'button' && seen[s].tab === '0'), Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [v.visible, v.cut, v.chip, v.role, v.box]])));
      await page.evaluate(() => { setSave('Saved'); return new Promise((r) => setTimeout(() => { window.__said = []; r(); }, 50)); });
      // a failing server: "Not saved", then saved without another edit
      let fails = 0, block = true; await page.route(`**/api/projects/${id}`, (r) => (block && r.request().method() === 'PUT' ? (fails++, r.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"test"}' })) : r.continue()));
      const mark = `Saved ${name}`; await page.evaluate((m) => { const n = document.getElementById('pname'); n.value = m; for (const e of ['input', 'change']) n.dispatchEvent(new Event(e, { bubbles: true })); }, mark);
      await page.waitForFunction(() => document.getElementById('save').dataset.state === 'Not saved');
      if (OUT) await page.screenshot({ path: path.join(OUT, `a03-${name}-not-saved.png`) });
      await page.waitForTimeout(6500); const tries = fails; block = false;
      await page.waitForFunction(() => document.getElementById('save').dataset.state === 'Saved', null, { timeout: 45000 });
      const stored = await (await fetch(`${BASE}/api/projects/${id}`)).json();
      ok(`${name}: tries again by itself and saves without a new edit`, tries >= 2 && stored.project.name === mark, { failedTries: tries, stored: stored.project.name });
      const said = await page.evaluate(() => window.__said); ok(`${name}: spoken once when it fails and once when it is saved`, said.length === 2 && said[0] !== said[1] && (lang === 'ar') === /[\u0600-\u06ff]/.test(said[0]), said);
      ok(`${name}: status region`, await page.evaluate(() => document.getElementById('save-live').getAttribute('role') === 'status'));
      if (name === '1440x900') {
        await page.click('#btn-all-tools'); await page.click('[data-drawer="studio"]'); await page.click('#rail button[data-k="export"]'); await page.click('#btnTwinPublish'); await page.waitForSelector('#tpSummary'); const o = await page.evaluate(() => [document.getElementById('tpSummary').innerText, S.project.site.origin]);
        ok('A10: Hub window opens and shows the map place', o[0].includes((+o[1].lat).toFixed(5)), o); if (OUT) await page.screenshot({ path: path.join(OUT, 'a10-hub-window.png') });
        await page.evaluate(() => document.querySelectorAll('.modal-bg').forEach((e) => e.remove()));
        await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['no picture'], 'bad.png', { type: 'image/png' })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); });
        const t = await page.waitForFunction(() => [...document.querySelectorAll('.toast')].map((e) => e.textContent).find((x) => x.includes('bad.png'))).then((h) => h.jsonValue()).catch(() => null); ok('A11: a broken picture is explained', t, t);
      }
      ok(`${name}: no page errors`, !errs.length, errs); await cx.close();
    }
  } finally { await br.close(); srv.kill(); if (OUT) fs.writeFileSync(path.join(OUT, 'save-status.json'), JSON.stringify(R, null, 1)); }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); srv.kill(); process.exit(1); });
