// Two people, two accounts, one project: invite link, joining, seeing each other, changes at the same time, undo that leaves the
// other person's work alone, and being taken out.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_team_')), shots = process.env.SPACIO_SHOTS || dataDir, check = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['tests/tools/hosted_pair.py', path.join(dataDir, 'data')], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }); let browser;
  try {
    const base = await new Promise((res, rej) => { server.stdout.once('data', (d) => res(String(d).trim())); server.once('exit', () => rej(new Error('server stopped'))); });
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const errors = [];
    const person = async (who) => { const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }); await c.addCookies([{ name: 'rea_session', value: `tok-${who}`, url: base }]); await c.addInitScript(() => localStorage.setItem('spacio_guide_dismissed', '1')); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); return p; };
    const ana = await person('ana'), ben = await person('ben'); await ana.goto(`${base}/`);
    const id = await ana.evaluate(async () => {
      const { newProject } = await import('/js/model.js'), p = newProject('Creek tower'); p.site.plot = [[0, 0], [110, 0], [110, 70], [0, 70]]; p.site.frontEdges = [0];
      const m = (id, x) => ({ id, name: id === 't1' ? 'North block' : 'South block', use: 'residential', base: 0, floors: 5, ftf: 3.3, shapes: [{ outer: [[x, 15], [x + 32, 15], [x + 32, 33], [x, 33]], holes: [] }] });
      p.alternatives = [{ id: 'a', name: 'A', masses: [m('t1', 10), m('t2', 62)] }]; p.activeAlt = 'a'; return (await (await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json()).id;
    });
    const ready = async (p) => { await p.waitForFunction(() => window.S?.D?.masses?.length && window.__streets, null, { timeout: 90000 }); await p.waitForTimeout(600); await p.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove()); };
    check((await ben.goto(`${base}/app.html?p=${id}`)).status() === 200 && await ben.waitForSelector('text=Could not open this project'), 'closed to others');
    await ana.goto(`${base}/app.html?p=${id}`); await ready(ana); await ana.click('#btn-tools-menu, #btn-top-more, [aria-controls=top-menu]').catch(() => {}); await ana.evaluate(() => document.getElementById('btn-team').click());
    await ana.waitForSelector('.modal >> text=Only you can open this project'); await ana.screenshot({ path: path.join(shots, 'team_invite.png') }); await ana.click('.modal .btn.primary'); await ana.waitForTimeout(700); const link = await ana.evaluate(() => navigator.clipboard.readText()); check(link.startsWith(`${base}/?join=`), link);
    await ben.goto(link); await ben.waitForSelector('.modal >> text=You were invited'); check(!ben.url().includes('join='), 'the link does not stay in the address'); await ben.click('.modal .btn.primary'); await ben.waitForURL(/app\.html/); await ready(ben);
    // seeing each other
    await ana.evaluate(() => window.selectBuilding('t1')); await ben.evaluate(() => window.selectBuilding('t2')); await ben.waitForSelector('#team-tags >> text=Ana', { timeout: 15000 }); await ana.waitForSelector('#team-tags >> text=Ben', { timeout: 15000 }); await ana.waitForTimeout(500); await ana.screenshot({ path: path.join(shots, 'team_tags.png') });
    // both change something at the same moment
    const val = (p) => p.evaluate(() => { const [a, b] = ['t1', 't2'].map((k) => alt().masses.find((m) => m.id === k)); return JSON.stringify([a?.floors, b?.use, b?.floors, S.project.brief.max_far]); });
    const act = (p, k) => p.evaluate((what) => { window.pushUndo(); const m = (i) => alt().masses.find((q) => q.id === i); if (what === 'ana') m('t1').floors = 9; if (what === 'ben') m('t2').use = 'office'; if (what === 'ben2') m('t2').floors = 7; if (what.startsWith('far')) S.project.brief.max_far = [4.2, 4.3, 4.4][+what.at(-1)]; window.commit(); }, k);
    const both = async (want) => { for (const p of [ana, ben]) await p.waitForFunction((w) => { const [a, b] = ['t1', 't2'].map((k) => alt().masses.find((m) => m.id === k)); return JSON.stringify([a?.floors, b?.use, b?.floors, S.project.brief.max_far]) === w && !S.dirty && !S.saving; }, want, { timeout: 25000 }).catch(async () => { throw new Error(`want ${want}, ana ${await val(ana)}, ben ${await val(ben)}`); }); };
    const far0 = JSON.parse(await val(ana))[3]; await Promise.all([act(ana, 'ana'), act(ben, 'ben')]); await both(JSON.stringify([9, 'office', 5, far0])); check(!(await ana.locator('.modal').count()) && !(await ben.locator('.modal').count()), 'nobody is asked to choose');
    for (let i = 0; i < 3; i++) { await Promise.all([act(ana, `far${i}`), act(ben, 'ben2')]); } await both(JSON.stringify([9, 'office', 7, 4.4]));
    // undo takes back only one's own step
    await ana.evaluate(() => { S.sel = null; for (let i = 0; i < 3; i++) document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); }); await both(JSON.stringify([9, 'office', 7, far0]));
    // a comment with replies from two people at the same moment: both stay, each under its own name, written by the server
    await ana.evaluate(async () => { const { addComment } = await import('/js/comments.js'); addComment(S.project, { altId: S.altId, mass: alt().masses[0], worldAt: [20, 20, 5], text: 'Roof too high?', by: 'Somebody else' }); window.commit(); }); await ben.waitForFunction(() => S.project.comments?.length === 1, null, { timeout: 20000 });
    const reply = (p, text) => p.evaluate(async (t) => { const { addReply } = await import('/js/comments.js'); addReply(S.project, S.project.comments[0].id, { text: t, by: 'x' }); window.commit(); }, text); await Promise.all([reply(ana, 'from Ana'), reply(ben, 'from Ben')]);
    for (const p of [ana, ben]) await p.waitForFunction(() => S.project.comments[0].replies.length === 2 && !S.dirty && !S.saving, null, { timeout: 25000 });
    const said = await ana.evaluate(async () => { const c = (await (await fetch(`/api/projects/${S.id}`)).json()).project.comments[0]; return JSON.stringify([c.by, ...c.replies.map((r) => `${r.text} by ${r.by}`).sort()]); }); check(said === JSON.stringify(['Ana', 'from Ana by Ana', 'from Ben by Ben']), `names on comments: ${said}`);
    // phases set by one person reach the other; no AI button in the web version; Share leads to the client link
    await ana.evaluate(() => { window.__phases.open(); document.querySelector('[data-ph-new]').click(); window.__phases.close(); }); await ben.waitForFunction(() => alt().phases?.list?.length === 2, null, { timeout: 20000 });
    for (const p of [ana, ben]) check(await p.evaluate(() => ['dock-btn-chatbot', 'btn-top-ai'].every((k) => getComputedStyle(document.getElementById(k)).display === 'none')), 'no AI buttons in the web version');
    await ben.evaluate(() => document.getElementById('btn-top-share').click()); await ben.waitForSelector('text=Only the owner of the project can make a live link'); check(!(await ben.locator('.modal').count()), 'a member is told, and no share box opens');      // P0 C03
    await ana.evaluate(() => document.getElementById('btn-top-share').click()); await ana.waitForSelector('#apBody', { timeout: 20000 }); await ana.waitForSelector('.modal >> text=Anyone who has the link'); await ana.keyboard.press('Escape'); await ana.waitForSelector('.modal', { state: 'detached' });      // the share box opens by itself
    await ana.evaluate(() => closeOver()).catch(() => ana.keyboard.press('Escape'));
    // a third thing at once: the same field. One version stays, both screens agree, and it is said
    await Promise.all([ana.evaluate(() => { window.pushUndo(); alt().masses[0].name = 'Ana block'; window.commit(); }), ben.evaluate(() => { window.pushUndo(); alt().masses[0].name = 'Ben block'; window.commit(); })]); await ana.waitForTimeout(7000); const names = await Promise.all([ana, ben].map((p) => p.evaluate(() => alt().masses[0].name))); check(names[0] === names[1], `both screens agree: ${names}`);
    await ben.goto(`${base}/`); await ben.waitForSelector('.shared-badge'); await ben.screenshot({ path: path.join(shots, 'team_list.png') }); check(await ben.locator('.spacio-card [data-leave]').count() === 1 && await ben.locator(`.spacio-card [data-del="${id}"]`).count() === 0, 'leave instead of delete'); await ben.goto(`${base}/app.html?p=${id}`); await ready(ben);
    // taken out
    await ana.evaluate(() => document.getElementById('btn-team').click()); await ana.waitForSelector('.team-list >> text=Ben'); await ana.screenshot({ path: path.join(shots, 'team_people.png') }); await ana.click('[data-out]'); await ana.click('.modal .btn.danger'); await ana.waitForTimeout(800); await ben.waitForSelector('text=You no longer have access', { timeout: 15000 }); check((await ben.evaluate(async (k) => (await fetch(`/api/projects/${k}`)).status, id)) === 404, 'closed');
    check(!errors.length, errors.join(' | ')); console.log('browser teamwork: all checks passed');
  } finally { await browser?.close(); server.kill(); if (!process.env.SPACIO_SHOTS) fs.rmSync(dataDir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e.message); process.exit(1); });
