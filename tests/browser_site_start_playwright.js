// A new project from the first screen: find the place, draw the plot, and see it between its real roads, neighbours and the
// street map, with plain blocks first. Map pictures, addresses, surroundings and levels are answered here, not online.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const root = path.join(__dirname, '..'), { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const port = 9560 + Math.floor(Math.random() * 40), base = `http://127.0.0.1:${port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'start_')), shots = process.env.SPACIO_SHOTS || dir;
const ok = (n) => console.log('  ok', n);
/** A map picture of 256 x 256: pale ground, paler blocks and a grid of streets. */
const PNG = (() => {
  const zlib = require('zlib'), n = 256, raw = Buffer.alloc((n * 3 + 1) * n), crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const street = x % 64 < 7 || y % 64 < 7, house = x % 32 > 12 && y % 32 > 14; raw.set(street ? [255, 255, 255] : house ? [205, 192, 180] : [240, 236, 226], y * (n * 3 + 1) + 1 + x * 3); }
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); }, h = Buffer.alloc(13); h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4); h.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', h), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
})();
const LAT = 25.0805, LON = 55.1403, ll = (x, y) => ({ lat: LAT + y / 110770, lon: LON + x / 100870 });
let id = 1; const way = (tags, pts) => ({ type: 'way', id: id++, tags, geometry: pts.map(([x, y]) => ll(x, y)) }), block = (x, y, w, d, tags = {}) => way({ building: 'yes', ...tags }, [[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]);
const AROUND = { elements: [
  way({ highway: 'primary', name: 'Garden Boulevard' }, [[-900, -70], [-200, -62], [200, -62], [900, -90]]), way({ highway: 'residential', name: 'Street 12' }, [[-75, -400], [-75, 400]]), way({ highway: 'residential', name: 'شارع النخيل' }, [[85, -62], [85, 120], [140, 260]]),
  way({ highway: 'residential' }, [[-75, 75], [85, 75]]), way({ highway: 'service' }, [[85, 20], [150, 20]]), way({ highway: 'footway' }, [[-75, 40], [-160, 40]]),
  ...[-190, -140].flatMap((x) => [-30, 20, 95, 150].map((y, i) => block(x, y, 34, 30, i % 2 ? { height: String(14 + i * 9) } : { 'building:levels': String(4 + i) }))), block(-50, 95, 44, 30, { 'building:levels': '9' }), block(10, 95, 50, 28), block(105, 40, 40, 40, { height: '62' }), block(110, -40, 34, 44), block(-40, -150, 60, 40, { height: '28' }), block(40, -150, 50, 44),
  way({ leisure: 'park' }, [[-60, 140], [70, 140], [70, 230], [-60, 230], [-60, 140]]),
] };
(async () => {
  const sv = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', String(port)], { cwd: root, env: { ...process.env, SPACIO_DATA_DIR: dir }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 80 && await new Promise((r) => http.get(base + '/api/projects', (x) => { x.resume(); r(x.statusCode); }).on('error', () => r(0))) !== 200; i++) await new Promise((r) => setTimeout(r, 250));
    b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const wide = size.width > 600, tag = wide ? 'desktop' : 'phone', page = await b.newPage({ viewport: size }), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
      let slope = false, around = true;
      await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ body: PNG, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' } }));
      await page.route('**/api/geocode**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ name: 'First place, Dubai', lat: 25.2, lon: 55.3 }, { name: 'Second place, Dubai', lat: LAT, lon: LON }]) }));
      await page.route('**/api/osm', (r) => (around ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(AROUND) }) : r.fulfill({ status: 502, contentType: 'application/json', body: '{"detail":"OpenStreetMap data is not reachable"}' })));
      await page.route('**/api/elevation', (r) => { const n = JSON.parse(r.request().postData()).lats; return slope ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ elevation: n.map((q) => 5 + (q - LAT) * 110770 * 0.03) }) }) : r.fulfill({ status: 502, contentType: 'application/json', body: '{"detail":"off"}' }); });
      const shot = (n) => page.screenshot({ path: path.join(shots, `start_${tag}_${n}.png`) });
      const fresh = async (name) => { await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('#btnOpenNewModal'); await page.click('#btnOpenNewModal'); await page.fill('#inputProjectName', name); await page.click('#btnSubmitNewProject'); await page.waitForSelector('#site-start', { timeout: 60000 }); };
      const draw = async () => {
        await page.click('#site-start [data-ss="draw"]'); await page.waitForTimeout(400);
        for (const [x, y] of [[-45, -40], [55, -40], [55, 45], [-45, 45]]) { const p = await page.evaluate(([la, lo]) => { const q = S.map.map.latLngToContainerPoint([la, lo]), r = S.map.map.getContainer().getBoundingClientRect(); return [q.x + r.x, q.y + r.y]; }, [ll(x, y).lat, ll(x, y).lon]); await page.mouse.click(...p); await page.waitForTimeout(320); }
        await page.click('.maptools [data-a="finish"]'); await page.waitForSelector('#next-step:not(.loading)', { timeout: 60000 }); await page.waitForTimeout(1500);
      };
      const scene = () => page.evaluate(() => { const g = S.scene.gContext, names = [], all = []; g.traverse((o) => { if (o.userData.roadName) names.push(o.userData.roadName); if (o.userData.street) all.push(o); }); return { names: [...new Set(names)], madeUp: all.length, street: !!S.scene.street, map: !!S.scene.groundMap, mapPoints: S.scene.groundMap?.geometry.attributes.position.count, groundUp: S.scene.terrainMesh ? [...S.scene.terrainMesh.geometry.attributes.normal.array].filter((v, i) => i % 3 === 1).every((v) => v > 0) : null, neighbours: S.scene.contextMeshes.length, plain: document.getElementById('btn-lod-mode').classList.contains('active') }; });

      await fresh('Real place'); assert.ok(await page.isVisible('.mapwrap .map') && !(await page.$('#quick-start'))); await page.waitForTimeout(600); await shot('1_find'); ok(`${tag}: a new project opens on the map and asks where the plot is`);
      await page.fill('#ssFind', 'marina'); await page.press('#ssFind', 'Enter'); await page.waitForSelector('.ss-place'); assert.equal(await page.locator('.ss-place').count(), 2); await page.locator('.ss-place').nth(1).click(); await page.waitForTimeout(700);
      const at = await page.evaluate(() => { const c = S.map.map.getCenter(); return [c.lat, c.lng, S.project.site.address]; }); assert.ok(Math.abs(at[0] - LAT) < 1e-3 && /Second/.test(at[2])); ok(`${tag}: the chosen place is shown`);
      if (!wide) await page.evaluate(([a, o]) => S.map.map.setView([a, o], 17, { animate: false }), [LAT + 0.0002, LON]);
      await draw(); await shot('2_place');
      let s = await scene(); assert.ok(await page.isHidden('.mapwrap')); assert.equal(s.neighbours, 14); assert.deepEqual(s.names.sort(), ['Garden Boulevard', 'Street 12', 'شارع النخيل'].sort()); assert.ok(s.map); assert.ok(s.plain); assert.ok(!s.street && !s.madeUp, 'no made-up road beside the real ones');
      const text = await page.textContent('#next-step'); assert.match(text, /14 buildings and 6 roads/); assert.match(text, /3 of the buildings have no height/); ok(`${tag}: one drawing brings the roads, names, neighbours and street map; no made-up road; it says which heights are assumed`);
      const area = await page.evaluate(() => S.D.plotArea); assert.ok(Math.abs(area - 8500) < 260, `plot ${area}`);
      await page.click('#next-step [data-n="options"]'); await page.waitForSelector('#quick-start'); await page.click('.qs-seg label:has([name="qs-visitors"][value="no"])'); await page.click('#quick-start button[type="submit"], #quick-start .btn.primary'); await page.waitForFunction(() => S.project.alternatives.length > 0 && !document.querySelector('#quick-start'), null, { timeout: 120000 });
      await page.waitForTimeout(1200); await page.evaluate(() => { document.querySelector('.over-h [data-close], #over .x, #over [aria-label="Close"]')?.click(); }); await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => S.project.site.plot.length), 4); assert.ok(Math.abs(await page.evaluate(() => S.D.plotArea) - area) < 0.5, 'the drawn plot is used'); await page.evaluate(() => { document.getElementById('over')?.remove(); S.scene.fit(); }); await page.waitForTimeout(1200); await shot('3_massing');
      const gfa = await page.evaluate(() => S.D.gfa); await page.evaluate(() => document.getElementById('btn-lod-mode').click()); await page.waitForTimeout(900); assert.ok(!(await scene()).plain); assert.equal(await page.evaluate(() => S.D.gfa), gfa); await shot('4_facades'); await page.evaluate(() => document.getElementById('btn-lod-mode').click()); ok(`${tag}: buildings that fit the drawn plot, as plain blocks; facades with one click; the figures stay`);
      // the project opens again as it was left
      await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length && S.scene.groundMap, null, { timeout: 60000 }); s = await scene(); assert.ok(s.plain && s.map && s.names.length === 3 && !(await page.$('#site-start'))); ok(`${tag}: opened again: the same map, names and plain blocks`);
      if (wide) {
        await page.evaluate(() => document.getElementById('gmap-under').click()); await page.waitForTimeout(400); await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1500); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D?.masses?.length, null, { timeout: 60000 }); await page.waitForTimeout(2500); assert.ok(!(await scene()).map); ok('switched off, the street map stays off');
        slope = true; await fresh('Slope'); await page.fill('#ssFind', `${LAT}, ${LON}`); await page.press('#ssFind', 'Enter'); await page.waitForTimeout(700); await draw(); s = await scene(); assert.ok(s.map && s.mapPoints > 500 && !s.street); assert.ok(s.groundUp, 'the sloping ground faces up, so that it can be seen from above'); const over = await page.evaluate(async () => { let m; S.scene.gContext.traverse((o) => { if (o.userData.roads) m = o; }); const THREE = await import('three'), a = m.geometry.attributes.position, ray = new THREE.Raycaster(); let n = 0, low = 0; for (let i = 0; i < a.count; i += 17) { ray.set(new THREE.Vector3(a.getX(i), 500, a.getZ(i)), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObject(S.scene.terrainMesh)[0]; if (!h) continue; n++; if (a.getY(i) < h.point.y - 0.001) low++; } return { n, low }; });
        assert.ok(over.n > 100 && !over.low, `roads under the ground at ${over.low} of ${over.n} places`); await shot('5_slope'); ok('coordinates work as a place; on sloping ground the map follows the ground');
        slope = false; around = false; await fresh('Offline'); await page.fill('#ssFind', `${LAT} ${LON}`); await page.press('#ssFind', 'Enter'); await page.waitForTimeout(700); await draw(); assert.match(await page.textContent('#next-step'), /did not load/); assert.ok((await scene()).street); around = true; await page.click('#next-step [data-n="retry"]'); await page.waitForFunction(() => /14 buildings/.test(document.querySelector('#next-step')?.textContent || ''), null, { timeout: 30000 }); assert.ok(!(await scene()).street); ok('surroundings that do not load are named, and "Try again" brings them');
      }
      await fresh('Size only'); await page.click('#site-start [data-ss="size"]'); await page.waitForSelector('#quick-start'); assert.ok(await page.isHidden('.mapwrap')); ok(`${tag}: the form with width and depth is one click away`);
      await fresh('Skip'); await page.press('#site-start', 'Escape'); assert.ok(!(await page.$('#site-start')) && await page.isHidden('.mapwrap')); await page.evaluate(() => window.__saveNow()); await page.waitForTimeout(1200); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.S?.D); await page.waitForTimeout(2500); assert.ok(!(await page.$('#site-start'))); ok(`${tag}: skipped once, it does not come back`);
      assert.deepEqual(errors, []); await page.close();
    }
    console.log('Site start browser test: all checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await b?.close(); sv.kill(); }
})();
