// Phase 7: the client report from an Arabic page. The button with its price is whole on phones; the PDF is made; its pages have no cut or
// overlapping words, also when the project, the designs and the company have Arabic names; the drawing sheets keep those names too.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const OUT = process.env.EVIDENCE_DIR || '', R = {}; let bad = 0;
const ok = (n, v, x) => { R[n] = { pass: !!v, ...(x === undefined ? {} : { seen: x }) }; if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n, v || x === undefined ? '' : JSON.stringify(x).slice(0, 900)); };
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
/** In the page: words of one drawn page that run out of it, over each other or out of their place. */
function faults(svg) {
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1200px;z-index:99999;background:#fff'; host.innerHTML = svg; document.body.append(host);
  const s = host.querySelector('svg'); const v = s.viewBox.baseVal; s.style.cssText = `display:block;width:1200px;height:${(1200 * v.height) / v.width}px;max-width:none;max-height:none`; s.setAttribute('direction', 'ltr'); host.dir = 'ltr'; const out = [];
  const all = [...s.querySelectorAll('text')].filter((t) => t.textContent.trim()).map((t) => { const r = t.getBoundingClientRect(), k = s.getBoundingClientRect(); return { t: t.textContent.trim().slice(0, 40), l: r.left - k.left, r: r.right - k.left, a: r.top - k.top, b: r.bottom - k.top, w: k.width, h: k.height, plan: !!t.closest('g[data-plan], g[clip-path]') || !!t.getAttribute('transform') }; });
  for (const q of all) if (q.l < -1 || q.r > q.w + 1 || q.a < -1 || q.b > q.h + 1) out.push(['out of the page', q.t]);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const p = all[i], q = all[j]; if (p.plan || q.plan) continue; const x = Math.min(p.r, q.r) - Math.max(p.l, q.l), y = Math.min(p.b, q.b) - Math.max(p.a, q.a); if (x > 2 && y > 0.45 * Math.min(p.b - p.a, q.b - q.a)) out.push(['over each other', p.t, q.t]); }
  host.remove(); return { n: all.length, box: [v.width, v.height], out };
}
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_apdf_')), errors = [];
  const server = spawn(PY, ['tests/tools/hosted_pair.py', path.join(dir, 'data')], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const base = await new Promise((res, rej) => { server.stdout.once('data', (d) => res(String(d).trim())); server.once('exit', () => rej(new Error('server stopped'))); });
    for (const [size, width, height, lang] of [['390x844-ar', 390, 844, 'ar'], ['320x640-ar', 320, 640, 'ar'], ['390x844', 390, 844, 'en'], ['1440x900-ar', 1440, 900, 'ar']]) {
      const c = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', acceptDownloads: true }); await c.route('https://**', (r) => r.abort()); await c.addCookies([{ name: 'rea_session', value: 'tok-ana', url: base }]);
      await c.addInitScript((l) => { try { localStorage.setItem('spacio.guideDismissed', '1'); localStorage.setItem('spacio_lang', l); } catch { /* blocked */ } }, lang); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      const t = (n, v, x) => ok(`${size} ${n}`, v, x), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (OUT) await p.screenshot({ path: path.join(OUT, `pdf-${n}-${size}.png`) }); };
      await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#acct-btn'); let pid = ''; for (let i = 0; i < 40 && !pid; i++) { pid = await p.evaluate(async () => (await (await fetch('/api/projects')).json())[0]?.id || ''); await wait(200); }
      await p.goto(`${base}/app.html?p=${pid}&noguide=1&lang=${lang}`); await p.waitForFunction(() => window.S?.D?.masses?.length && document.getElementById('acct-btn') && document.getElementById('save').dataset.state === 'Saved', null, { timeout: 90000 }); await wait(800);
      if (size === '390x844-ar') { await p.evaluate(() => { S.project.name = 'برج المارينا السكني في دبي'; S.project.alternatives.forEach((a, i) => { a.name = ['مبانٍ متوازية', 'منصة وبرج', 'مبنى حول فناء'][i] || a.name; }); S.project.branding = { ...(S.project.branding || {}), company: 'مكتب الأفق للاستشارات الهندسية' }; window.commit(); }); await wait(2500); }
      await p.evaluate(() => document.getElementById('dock-btn-money').click()); await p.waitForSelector('#apReport .cost-tag'); await wait(900); await p.evaluate(() => document.getElementById('apReport').scrollIntoView({ block: 'center' })); await wait(200);
      const b = await p.evaluate(() => { const e = document.getElementById('apReport'), r = e.getBoundingClientRect(), g = e.querySelector('.cost-tag').getBoundingClientRect(), hit = (x, y) => e.contains(document.elementFromPoint(x, y)); return { l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height), tag: [Math.round(g.left), Math.round(g.right)], cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, seen: hit(r.left + 6, r.top + r.height / 2) && hit(r.right - 6, r.top + r.height / 2) && hit(g.left + 3, g.top + g.height / 2) && hit(g.right - 3, g.top + g.height / 2), others: [...document.querySelectorAll('.ap-report button, .ap-report select')].filter((x) => { const q = x.getBoundingClientRect(); return q.left < 0 || q.right > innerWidth; }).length }; });
      t('the button with its price is whole on the screen', b.l >= 0 && b.r <= width && b.tag[0] >= b.l && b.tag[1] <= b.r && !b.cut && b.seen && !b.others && b.h >= (width < 760 ? 44 : 36), b); await shot('button');
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 180000 }), p.click('#apReport')]), file = path.join(OUT || dir, `report-${size}.pdf`); await d.saveAs(file); const raw = fs.readFileSync(file); t('the PDF is made', raw.subarray(0, 5).toString() === '%PDF-' && (raw.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length === 7, raw.length);
      if (size === '390x844-ar' || size === '390x844') {        // the same pages, as they are sent for a live link
        const [req] = await Promise.all([p.waitForRequest((r) => r.method() === 'POST' && /\/api\/shares/.test(r.url()), { timeout: 120000 }), (async () => { await p.click('#apShare button'); await p.waitForSelector('.modal .btn.primary'); await p.evaluate(() => { const b = [...document.querySelectorAll('.modal .btn')]; (b.length > 3 ? b.at(-2) : b.at(-1)).click(); }); })()]), pages = req.postDataJSON().pages, all = [];
        for (const [i, s] of pages.entries()) { const f = await p.evaluate(faults, s); if (f.out.length) all.push([i + 1, f.out.slice(0, 6)]); } t('no word of the report is cut or stands over another', pages.length === 7 && !all.length, all);
        if (size === '390x844-ar') { const text = pages.map((s) => s.replace(/<[^>]+>/g, ' ')).join(' '); t('the Arabic names stand in the report as they were written', text.includes('برج المارينا السكني في دبي') && text.includes('مبانٍ متوازية') && text.includes('مكتب الأفق'), text.slice(0, 200)); }
        await p.waitForSelector('[data-share="copy"]', { timeout: 60000 }).catch(() => {}); await p.keyboard.press('Escape');
      }
      if (size === '1440x900-ar') {                            // the drawing sheets carry the Arabic project name too (the project was named on the phone above)
        await p.evaluate(() => { document.getElementById('dock-btn-money').click(); document.getElementById('at-drawings').click(); }); await p.waitForSelector('#drVecPdf', { timeout: 60000 });
        const [e] = await Promise.all([p.waitForEvent('download', { timeout: 180000 }), p.click('#drVecPdf')]), f = path.join(OUT || dir, 'drawings-arabic-names.pdf'); await e.saveAs(f); const txt = fs.readFileSync(f).toString('latin1');
        const n = (txt.match(/\/Type\s*\/Page\b/g) || []).length, im = (txt.match(/\/Subtype\s*\/Image/g) || []).length; t('every drawing sheet has its Arabic names as a clear picture, the rest stays lines and text', n > 3 && im > 3 && /\/BaseFont/.test(txt), [n, im]);
      }
      await c.close();
    }
    ok('no script error', !errors.length, errors);
  } catch (e) { ok('finished', false, e.stack.slice(0, 900)); } finally { await browser.close(); server.kill(); if (OUT) fs.writeFileSync(path.join(OUT, 'arabic-pdf.json'), JSON.stringify(R, null, 1)); }
  process.exit(bad ? 1 : 0);
})();
