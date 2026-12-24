// The facade system in the browser: an office, homes and a house look and count as what they are, a ray finds its window,
// picking, pushing and pulling still work, a 40-storey tower stays quick, a project without a facade is drawn as before.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert/strict');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || '/tmp/claude-0/rq/pw'] }));
const root = path.join(__dirname, '..'), port = 8900 + Math.floor(Math.random() * 90), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facade_look_')), shots = process.env.SHOTS || dir;
const box = (id, use, x, y, w, d, floors, ftf, extra = {}) => ({ id, name: id, use, base: 0, floors, ftf, shapes: [{ outer: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], holes: [] }], ...extra });
(async () => {
  const server = spawn('python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    const up = () => new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))); for (let i = 0; i < 80 && await up() !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    const p = JSON.parse(fs.readFileSync(root + '/web/sample/project.json')); delete p.id;
    const { id } = await (await fetch(base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: p }) })).json();
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const page = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${id}`, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length && S.scene, null, { timeout: 90000 }); await page.waitForTimeout(1500); await page.evaluate(() => document.querySelector('#spacio-first-run-guide')?.remove());
    const parts = () => page.evaluate(() => { const o = {}; S.scene.gMass.traverse((q) => { if (q.userData.facade) o[q.userData.facade] = (o[q.userData.facade] || 0) + (q.count || 1); }); return o; });
    assert.deepEqual(await parts(), {}, 'a saved project without a facade keeps its old picture');

    const show = (ms) => page.evaluate(async (ms) => { const F = await import('/js/facade-system.js'); for (const m of ms) m.facade ||= F.defaultFacade(m); alt().masses = ms; S.sel = null; refresh({ site: true }); S.scene.fit(); S.scene.render(); const P = await import('/js/parametric.js'); return S.D.masses.map((x) => ({ share: F.facadeGlass(x.m, P.facadeFloors(x.m)).share, windows: P.buildingParts(x.m).windows.length, balconies: P.buildingParts(x.m).balconies.length })); }, ms);
    const res = await show([box('Office', 'office', 6, 18, 24, 24, 12, 4), box('Homes', 'residential', 36, 18, 26, 16, 7, 3.4), box('House', 'residential', 70, 18, 14, 11, 2, 3.6, { wholeHome: true })]), n = await parts();
    assert.equal(n.glass >= res.reduce((t, r) => t + r.windows, 0), true, 'a pane for every window'); assert.ok(await page.evaluate(() => S.scene.masses.every((m) => !m.details && m.facade)), 'the facade is drawn for buildings without details'); assert.ok(n.rail > 0 && n.frame > 500 && res[1].balconies > 10 && res[0].balconies === 0); assert.ok(res[0].share > 50 && res[1].share < 42 && res[2].share < 30, JSON.stringify(res));
    await page.waitForTimeout(800); await page.screenshot({ path: path.join(shots, 'facade-look.png') });

    // a click finds the window it lands on
    const hit = await page.evaluate(async () => {
      const F = await import('/js/facade-system.js'), P = await import('/js/parametric.js'), s = S.scene, m = s.masses.find((q) => q.id === 'Homes'), row = F.facadeCells(m, P.facadeFloors(m)).find((r) => r.floor === 3 && r.wall === 0), q = row.bays.find((v) => v.w > 0), at = row.path.at(q.t), z = row.base + 0.3 + q.sill + q.h / 2;
      s.orbit.th = 0; s.orbit.ph = 1.3; s.orbit.r = 45; s.orbit.t.set(at.p[0], z, -at.p[1]); s.place(); s.render(); s.cam.updateMatrixWorld(); const c = s.canvas.getBoundingClientRect(), got = s.facadeCellAt(s.rayAt({ clientX: c.left + c.width / 2, clientY: c.top + c.height / 2 })), v = s.cam.position.clone().set(at.p[0], z, -at.p[1]).project(s.cam), e = { clientX: c.left + (v.x + 1) / 2 * c.width, clientY: c.top + (1 - v.y) / 2 * c.height }, g2 = s.facadeCellAt(s.rayAt(e));
      return { want: [row.wall, 3, q.i, q.of], got: g2 && [g2.wall, g2.floor, g2.bay, g2.of], mass: g2?.massId, kind: g2?.kind, any: !!got, x: e.clientX, y: e.clientY };
    });
    assert.deepEqual(hit.got, hit.want, 'the window under the pointer'); assert.equal(hit.mass, 'Homes'); assert.equal(hit.kind, 'glass');
    await page.mouse.click(hit.x, hit.y); await page.waitForTimeout(500); assert.equal(await page.evaluate(() => S.sel), 'Homes', 'a click on the facade selects the building');
    // pull the wall by its own surface: the facade follows
    const w0 = await page.evaluate(() => S.D.masses.find((x) => x.m.id === 'Homes').area); await page.mouse.move(hit.x, hit.y); await page.mouse.down(); await page.mouse.move(hit.x, hit.y + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(700);
    const w1 = await page.evaluate(() => S.D.masses.find((x) => x.m.id === 'Homes').area); assert.ok(Math.abs(w1 - w0) > 5, `pulled: ${w0} to ${w1}`); assert.ok((await parts()).glass > 100);

    // checks page: glass share and what the glass must reach, with the edition
    const text = await page.evaluate(async () => { S.sel = null; S.panel = 'checks'; refresh(); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('#glassNeed')?.textContent || ''; }); assert.match(text, /v2\.0, 2020/); assert.match(text, /501\.01/); assert.match(text, /later edition may differ/); assert.match(text, /Office/);

    // the photo render uses the same facade, a few meshes and well inside its limit
    const photo = await page.evaluate(async () => { const { extractSpacioRenderScene } = await import('/js/render-materials.js'), t = performance.now(), r = extractSpacioRenderScene({ scene3d: S.scene, masses: S.D.masses.map((x) => x.m) }); const o = { meshes: r.meshCount, tris: r.triangleCount, ms: performance.now() - t }; r.dispose(); return o; }); assert.ok(photo.tris > 20000 && photo.tris < 3e6 && photo.meshes < 4000, JSON.stringify(photo));

    // a tower of 40 floors and 160 m of wall
    await show([box('Tower', 'office', 10, 15, 50, 30, 40, 4)]); const speed = await page.evaluate(() => { const s = S.scene, t = performance.now(); for (let i = 0; i < 5; i++) s.rebuild(); const one = (performance.now() - t) / 5; let draws = 0; s.gMass.traverse((o) => { if (o.isMesh && o.visible) draws++; }); return { one, draws }; }); console.log('tower rebuild', Math.round(speed.one), 'ms,', speed.draws, 'meshes'); assert.ok(speed.one < 400 && speed.draws < 40, JSON.stringify(speed));
    await page.screenshot({ path: path.join(shots, 'facade-tower.png') });
    // cut open, and in a phone-size window
    await page.evaluate(() => { S.scene.clipH = 40; S.scene.rebuild(); S.scene.render(); S.scene.clipH = null; S.scene.rebuild(); });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, 'facade-phone.png') });
    assert.deepEqual(errors, []); console.log('browser_facade_look: ok');
  } finally { await b?.close(); server.kill(); if (shots !== dir) fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
