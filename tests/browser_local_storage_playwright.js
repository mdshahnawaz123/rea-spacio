// Browser check: projects kept in this browser (IndexedDB) or in a folder on this computer (File System Access; the test uses Chromium's origin-private folder). Nothing reaches the server.
// Needs Playwright: set PLAYWRIGHT_PATH (e.g. C:\3EH\masterplan_twin\tests\e2e). Temporary SPACIO_DATA_DIR: never touches data/.
//   node tests/browser_local_storage_playwright.js
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 8690 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spacio_local_'));
const shots = process.env.SHOTS_DIR || dataDir;
const get = (u) => new Promise((res) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ status: r.statusCode, data: d })); }).on('error', () => res({ status: 0 })));
const post = (u, body) => new Promise((res, rej) => { const s = JSON.stringify(body); const r = http.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s) } }, (x) => { let d = ''; x.on('data', (c) => (d += c)); x.on('end', () => res(JSON.parse(d))); }); r.on('error', rej); r.end(s); });
const check = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const server = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dataDir }, stdio: 'ignore' });
  let ok = false;
  try {
    for (let i = 0; i < 60 && (await get(`${base}/api/projects`)).status !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('projectGrid'), null, { timeout: 30000 });

    // 1. this browser
    const b = await page.evaluate(async () => {
      const { api, useCredit } = await import('/js/util.js');
      const { newProject } = await import('/js/model.js');
      const credit = await useCredit('analysis sun');                 // desktop app: always allowed, no server call
      const p = newProject('Browser only'); p.site.address = 'Dubai';
      const d = await api('/api/projects', { method: 'POST', body: JSON.stringify({ project: p, client_name: 'T', location: 'browser' }) });
      const got = await api(`/api/projects/${d.id}`);
      const put = await api(`/api/projects/${d.id}`, { method: 'PUT', body: JSON.stringify({ project: { ...got.project, name: 'Browser only v2' }, base_version: 1 }) });
      let conflict = null;
      try { await api(`/api/projects/${d.id}`, { method: 'PUT', body: JSON.stringify({ project: got.project, base_version: 1 }) }); } catch (e) { conflict = e.status; }
      const list = await api('/api/projects');
      return { credit, id: d.id, version: put.version, conflict, listed: list.find((x) => x.id === d.id) };
    });
    check(b.credit === true, 'desktop app: credits always allowed');
    check(/^lb[0-9a-f]{10}$/.test(b.id) && b.version === 2 && b.conflict === 409, 'browser project saved with versions and conflict check: ' + JSON.stringify(b));
    check(b.listed && b.listed.location === 'browser' && b.listed.name === 'Browser only v2', 'listed with its place');

    // the app opens and edits it like any project
    await page.goto(`${base}/app.html?p=${b.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.S?.project?.name === 'Browser only v2', null, { timeout: 60000 });
    await page.evaluate(() => { window.S.project.name = 'Edited in the app'; });
    await page.evaluate(async () => { const { api } = await import('/js/util.js'); const d = await api(`/api/projects/${window.S.id}`); await api(`/api/projects/${window.S.id}`, { method: 'PUT', body: JSON.stringify({ project: window.S.project, base_version: d.version }) }); });
    const reopened = await page.evaluate(async (id) => (await (await import('/js/util.js')).api(`/api/projects/${id}`)).project.name, b.id);
    check(reopened === 'Edited in the app', 'saved from the app');

    // delete -> trash -> restore
    const t = await page.evaluate(async (id) => {
      const { api } = await import('/js/util.js');
      await api(`/api/projects/${id}`, { method: 'DELETE' });
      const gone = !(await api('/api/projects')).some((x) => x.id === id);
      const trash = await api('/api/trash');
      const item = trash.find((x) => x.id === id);
      await api(`/api/trash/${item.trash_id}/restore`, { method: 'POST' });
      return { gone, back: (await api('/api/projects')).some((x) => x.id === id) };
    }, b.id);
    check(t.gone && t.back, 'delete to trash and restore');

    // 2. a folder on this computer (origin-private folder stands in for the picked folder)
    const f = await page.evaluate(async () => {
      const store = await import('/js/store.js');
      const { api } = await import('/js/util.js');
      const { newProject } = await import('/js/model.js');
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('rea-test', { create: true });
      await store.useFolder(dir);
      const d = await api('/api/projects', { method: 'POST', body: JSON.stringify({ project: newProject('Tower A'), location: 'computer' }) });
      const names1 = []; for await (const [n] of dir.entries()) names1.push(n);
      await api(`/api/projects/${d.id}`, { method: 'PUT', body: JSON.stringify({ project: { ...(await api(`/api/projects/${d.id}`)).project, name: 'Tower B' }, base_version: 1 }) });
      const names2 = []; for await (const [n] of dir.entries()) names2.push(n);
      const listed = (await api('/api/projects')).find((x) => x.id === d.id);
      await api(`/api/projects/${d.id}`, { method: 'DELETE' });
      const names3 = []; for await (const [n] of dir.entries()) names3.push(n);
      const bin = []; for await (const [n] of (await dir.getDirectoryHandle('.rea-trash')).entries()) bin.push(n);
      return { id: d.id, names1, names2, names3, bin, listed };
    });
    check(/^lf[0-9a-f]{10}$/.test(f.id) && f.names1.includes(`Tower A.${f.id}.rea.json`), 'saved as a file in the folder: ' + JSON.stringify(f.names1));
    check(f.names2.includes(`Tower B.${f.id}.rea.json`) && !f.names2.includes(`Tower A.${f.id}.rea.json`), 'renamed project renames its file');
    check(f.listed && f.listed.location === 'computer', 'listed as on this computer');
    check(!f.names3.some((n) => n.endsWith('.rea.json')) && f.bin.includes(`Tower B.${f.id}.rea.json`), 'deleted file kept in the folder trash');

    // nothing reached the server
    const serverFiles = fs.readdirSync(path.join(dataDir, 'projects')).filter((n) => n.endsWith('.json'));
    check(serverFiles.length === 0, 'server has no copy: ' + serverFiles.join(','));

    // the list page shows where each project lives, and offers the three places
    await page.goto(`${base}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-where="browser"]', { timeout: 20000 });
    const opts = await page.$$eval('#selectLocation option', (os) => os.map((o) => o.textContent.trim()));
    check(opts[0].startsWith('This PC') && opts[1].startsWith('This browser') && opts[2].startsWith('A folder on this computer'), 'save-in choices: ' + JSON.stringify(opts));
    await page.screenshot({ path: path.join(shots, 'local_storage_list.png') });
    check(!errors.length, 'page errors: ' + errors.join(' | '));
    await browser.close();
    ok = true;
    console.log('browser local storage: all checks passed');
  } finally {
    server.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {}
    if (!ok) process.exitCode = 1;
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
