// tests/test_browser_beta_regressions.js
// Two people, backup warning, trash and AI consent, in a real browser with a server and data of its own:
// 1. Two people save the same project: different changes are joined without a question; the same thing changed by both keeps both
//    versions; only when joining cannot work the question "two versions" comes, and no choice loses anything
// 2. The warning when the backup copy of a save failed, and its explanation
// 3. A deleted project is listed in the trash and can be restored
// 4. The desktop version asks before anything goes to a cloud AI and lists what would be sent; Cancel sends nothing
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { spawn } = require('child_process');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), OUT = process.env.EVIDENCE_DIR || '';
let bad = 0; const R = {}, check = (name, ok, seen) => { R[name] = { pass: !!ok, ...(seen === undefined ? {} : { seen }) }; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || seen === undefined ? '' : JSON.stringify(seen).slice(0, 600)); };

const ID = 'c001f11c0001', PROJECT = {
  name: 'Marina Gateway Feasibility',
  site: { address: 'Dubai Marina Plot 42', origin: null, plot: [[0, 0], [100, 0], [100, 80], [0, 80]], frontEdges: [0], context: { buildings: [], roads: [], greens: [], waters: [] } },
  brief: { target_gfa: 18000, max_far: 4.0, max_coverage: 50, res_share: 100, typical_ftf: 3.2 },
  units: { mix: { studio: { share: 20, area: 40 }, b1: { share: 40, area: 60 }, b2: { share: 40, area: 90 } }, wwr: 35 },
  parking: { studio: 0.5, b1: 1, b2: 1.5, bay_w: 2.5, bay_l: 5.5, aisle_w: 6, basement_h: 3.4 },
  rules: { preset: 'dubai', min_separation: 12 }, feasibility: { build_cost: 4500, sale_price: 12000 }, analysis: { month: 3, day: 21, hour: 14.5, live: false },
  alternatives: [{ id: 'alt_01', name: 'Option 1 - Tower', masses: [{ id: 'bld_01', name: 'Tower Alpha', use: 'residential', floors: 10, ftf: 3.2, base: 0, shapes: [{ outer: [[20, 20], [60, 20], [60, 50], [20, 50]], holes: [] }] }] }],
};

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rea_beta_reg_')); fs.mkdirSync(path.join(data, 'projects'), { recursive: true });
  const now = Date.now() / 1000; fs.writeFileSync(path.join(data, 'projects', `${ID}.json`), JSON.stringify({ id: ID, version: 1, created: now, updated: now, by: 'Client A Architect', project: PROJECT }));
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const server = spawn(PY, ['server.py', '--port', String(port)], { cwd: root, stdio: 'ignore', env: { ...process.env, SPACIO_DATA_DIR: data, SPACIO_ENABLE_CLOUD_AI: '0', PYTHONDONTWRITEBYTECODE: '1' } });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
  const api = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  try {
    for (let i = 0; i < 100; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)); }
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }); await ctx.route('https://**', (r) => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('spacio.guideDismissed', '1'); localStorage.setItem('spacio_lang', 'en'); } catch { /* blocked */ } });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); const wait = (ms) => page.waitForTimeout(ms), shot = async (n) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${n}.png`) }); };
    const open = async (id) => { await page.goto(`${base}/app.html?p=${id}&noguide=1`); await page.waitForFunction(() => window.S?.project && window.S.D && typeof window.commit === 'function', null, { timeout: 60000 }); await wait(500); };
    const saved = () => page.waitForFunction(() => !window.S.dirty && !window.S.saving && document.getElementById('save').dataset.state === 'Saved', null, { timeout: 30000 });
    const latest = async () => (await api('GET', `/api/projects/${ID}`)).body;
    /** The colleague saves first; the change is made on the newest version of the server. */
    const colleague = async (change) => { const d = await latest(); change(d.project); const r = await api('PUT', `/api/projects/${ID}`, { project: d.project, base_version: d.version, client: 'client_b_lead_architect', client_name: 'Elena Rostova (Lead Arch)', force: false }); if (r.status !== 200) throw new Error(`the colleague could not save: ${JSON.stringify(r)}`); return r.body.version; };
    const mine = (floors) => page.evaluate((n) => { window.masses()[0].floors = n; window.commit(); window.save(); }, floors), box = () => page.locator('.modal-bg').count();

    // ------------------------------------------------ 1. two people
    await open(ID);
    await page.evaluate(() => { window.S.base ||= JSON.stringify(window.S.project); }); await saved();
    let v = await colleague((p) => { p.name = 'Marina Gateway (Client B Revision)'; p.brief.target_gfa = 22000; }); await mine(15);
    await page.waitForFunction((n) => window.S.version > n && !window.S.dirty, v, { timeout: 30000 }); let d = await latest();
    check('1a different changes: joined and saved without a question', d.version > v && d.project.name === 'Marina Gateway (Client B Revision)' && d.project.brief.target_gfa === 22000 && d.project.alternatives[0].masses[0].floors === 15 && !await box(), { version: d.version, name: d.project.name, floors: d.project.alternatives[0].masses[0].floors });
    const here = await page.evaluate(() => ({ name: window.S.project.name, floors: window.masses()[0].floors, state: document.getElementById('save').dataset.state, conflict: !!window.S.conflictActive }));
    check('1a the screen shows both changes and "Saved"', here.name === 'Marina Gateway (Client B Revision)' && here.floors === 15 && here.state === 'Saved' && !here.conflict, here);

    v = await colleague((p) => { p.alternatives[0].masses[0].floors = 8; }); await mine(17); await page.waitForFunction((n) => window.S.version > n && !window.S.dirty, v, { timeout: 30000 }); d = await latest();
    const said = await page.evaluate(() => document.querySelector('.toast')?.textContent || ''), hist = (await api('GET', `/api/projects/${ID}/history`)).body, old = (Array.isArray(hist) ? hist : hist.versions || []).map((x) => x.version);
    check('1b the same thing changed by both: mine is kept, it is said, and theirs is in the version history', d.project.alternatives[0].masses[0].floors === 17 && /both changed/.test(said) && old.includes(v), { floors: d.project.alternatives[0].masses[0].floors, said, old, v }); await shot('beta_joined');

    // joining cannot work: the page does not know what both started from
    v = await colleague((p) => { p.name = 'Marina Gateway (Client B again)'; }); await page.evaluate(() => { window.S.base = null; }); await mine(19); await page.waitForSelector('.modal-bg .modal', { timeout: 30000 });
    const ask = await page.evaluate(() => { const s = document.getElementById('save'), m = document.querySelector('.modal'); return { active: window.S.conflictActive, text: s.textContent, cls: s.classList.contains('conflict'), role: m.getAttribute('role'), buttons: [...m.querySelectorAll('[data-i]')].map((b) => b.textContent) }; });
    check('1c joining cannot work: the question comes and saving waits', ask.active === true && ask.text === 'Conflict' && ask.cls && ask.role === 'dialog' && ask.buttons.length === 4, ask); await shot('beta_conflict_dialog');
    d = await latest(); check("1c nothing is written over: the server holds the colleague's version", d.version === v && d.project.name === 'Marina Gateway (Client B again)', { version: d.version, name: d.project.name });
    let leave = 0; page.on('dialog', (x) => { leave += x.type() === 'beforeunload'; x.accept(); }); await page.click('.modal-bg [data-i="0"]'); await page.waitForURL((u) => u.searchParams.get('p') && u.searchParams.get('p') !== ID, { timeout: 30000 });
    const copy = (await api('GET', '/api/projects')).body.find((p) => p.name?.includes('(Conflicted Copy)')), full = copy && (await api('GET', `/api/projects/${copy.id}`)).body; d = await latest();
    check('1c after choosing, the browser does not ask again about unsaved work', !leave, leave);
    check('1c "Save As New Project" keeps my work in a copy and leaves the other as it is', full?.project.alternatives[0].masses[0].floors === 19 && d.version === v, { copy: copy?.name, floors: full?.project.alternatives[0].masses[0].floors });

    // ------------------------------------------------ 2. the backup copy failed
    await open(ID);
    const warn = await page.evaluate(() => { window.S.recoveryDegraded = true; window.S.recoveryWarning = 'Simulated disk snapshot failure: quota reached'; window.setSave('Saved (Degraded)'); window.updateRecoveryWarningUI(true, window.S.recoveryWarning); const p = document.getElementById('recovery-warn-pill'); return { save: document.getElementById('save').textContent, pill: p && p.style.display !== 'none' }; });
    await page.evaluate(() => document.getElementById('recovery-warn-pill').click()); await page.waitForSelector('.modal-bg .modal'); const why = await page.innerText('.modal'); await shot('beta_recovery_degraded');
    check('2 a failed backup copy is said and explained', warn.save === 'Saved (Degraded)' && warn.pill && why.length > 40, { warn, why: why.slice(0, 160) }); await page.keyboard.press('Escape');

    // ------------------------------------------------ 3. trash
    const t = (await api('POST', '/api/projects', { project: { name: 'Temporary Project For Trash Test', site: { plot: [[0, 0], [50, 0], [50, 50], [0, 50]], context: { buildings: [] } }, brief: { target_gfa: 5000 }, alternatives: [{ id: 'alt_t1', name: 'Scheme A', masses: [] }] }, client: 'tester', client_name: 'Tester' })).body;
    const del = await api('DELETE', `/api/projects/${t.id}`); await page.goto(`${base}/index.html`); await page.waitForSelector('[data-tab="trash"]');
    const shared = await page.evaluate(() => { const x = document.querySelector('[data-tab="shared"]'); return x ? getComputedStyle(x).display : 'none'; }); await page.click('[data-tab="trash"]'); await page.waitForSelector('.btn-restore-trash', { timeout: 15000 });
    const titles = await page.locator('.card-title').allTextContents(); check('3 the deleted project is in the trash; "Shared with me" is not offered on one computer', del.status === 200 && titles.some((x) => x.includes('Temporary Project')) && shared === 'none', { titles, shared }); await shot('beta_trash_restore');
    await page.click('.btn-restore-trash'); for (let i = 0; i < 40 && !(await api('GET', '/api/projects')).body.some((p) => p.id === t.id); i++) await wait(150);
    check('3 it is restored and the trash is empty', (await api('GET', '/api/projects')).body.some((p) => p.id === t.id) && (await api('GET', '/api/trash')).body.length === 0);

    // ------------------------------------------------ 4. cloud AI (desktop version)
    const sent = []; await page.route('**/api/ai/**', (r) => { const u = r.request().url(); if (/\/api\/ai\/status/.test(u)) return r.continue(); sent.push(u); return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }); });
    const talk = () => page.evaluate(() => { const i = document.getElementById('chatbot-input'); i.value = 'Can you optimize the tower floorplate and separation?'; window.sendChatMessage(); });
    await open(ID); await talk(); await wait(1200); check('4 AI switched off: said, no question, nothing sent', !await box() && !sent.length && /AI is switched off/.test(await page.evaluate(() => document.body.textContent)), { sent });
    await page.route('**/api/ai/status', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cloud_enabled: true, claude: { configured: true, enabled: true }, openai: { configured: true, enabled: true }, gemini: { configured: true, enabled: true }, local: { configured: false, enabled: false } }) }));
    await open(ID); await talk(); await page.waitForSelector('.modal-bg .modal'); const q = await page.innerText('.modal'), focus = await page.evaluate(() => document.activeElement.textContent.trim());
    check('4 AI switched on: the question names who gets what, and Enter does not agree by accident', /what you type in this chat/.test(q) && /shape and size of the plot/.test(q) && /the buildings: names/.test(q) && /figures such as floor area/.test(q) && /over the internet/.test(q) && focus === 'Cancel' && !sent.length, { q, focus, sent }); await shot('beta_ai_disclosure_modal');
    await page.click('.modal-bg [data-i="0"]'); await wait(800); check('4 Cancel sends nothing', !sent.length && !await box(), sent);
    await talk(); await page.waitForSelector('.modal-bg .modal'); check('4 and is not taken as a yes for the next time', true); await page.keyboard.press('Escape'); await wait(300); check('4 Escape sends nothing either', !sent.length, sent);
    check('no uncaught error', !errors.length, errors);
  } catch (e) { check('finished', false, e.stack.slice(0, 900)); } finally {
    await browser.close(); server.kill(); if (OUT) fs.writeFileSync(path.join(OUT, 'beta-regressions.json'), JSON.stringify(R, null, 1)); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* still in use */ }
    console.log(bad ? `beta regressions: ${bad} FAILED` : 'beta regressions: ALL PASSED'); process.exit(bad ? 1 : 0);
  }
})();
