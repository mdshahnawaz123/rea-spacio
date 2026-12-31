// tests/test_browser_startup.js
// The workspace opens a project and does its first work, in a real browser with a server and data of its own:
// 1. Clean start, name, an empty neighbourhood stays empty   2. First figures (GFA, GIA, NIA)   3. Floors changed: figures follow
// 4. Undo puts everything back   5. IFC 4, .bim, DXF and Excel are made; the Excel library is loaded when it is needed   6. No uncaught error
const fs = require('fs'), os = require('os'), path = require('path'), root = path.resolve(__dirname, '..');
const { spawn } = require('child_process');
const { chromium } = require(require.resolve('@playwright/test', { paths: [process.env.PLAYWRIGHT_PATH || root] }));
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), OUT = process.env.EVIDENCE_DIR || '';
let bad = 0; const R = {}, check = (name, ok, seen) => { R[name] = { pass: !!ok, ...(seen === undefined ? {} : { seen }) }; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || seen === undefined ? '' : JSON.stringify(seen).slice(0, 600)); };

const ID = 'a1b2c3d4e5f6', PROJECT = {
  name: 'Synthetic Feasibility Project',
  site: { address: 'Downtown Dubai Parcel A1', origin: null, plot: [[0, 0], [100, 0], [100, 80], [0, 80]], frontEdges: [0], context: { buildings: [], roads: [], greens: [], waters: [] } },
  brief: { target_gfa: 15000, max_far: 3.5, max_coverage: 50, max_height: 60, max_floors: 15, res_share: 100, typical_ftf: 3.2 },
  units: { mix: { studio: { share: 20, area: 40 }, b1: { share: 40, area: 60 }, b2: { share: 40, area: 90 } }, wwr: 35 },
  parking: { studio: 0.5, b1: 1, b2: 1.5, bay_w: 2.5, bay_l: 5.5, aisle_w: 6, basement_h: 3.4 },
  rules: { preset: 'dubai', min_separation: 12 }, feasibility: { build_cost: 4500, sale_price: 12000 }, analysis: { month: 3, day: 21, hour: 14.5, live: false },
  alternatives: [{ id: 'alt_syn_01', name: 'Option 1 - Tower', masses: [{ id: 'bld_syn_01', name: 'Tower Alpha', use: 'residential', floors: 10, ftf: 3.2, base: 0, shapes: [{ outer: [[20, 20], [60, 20], [60, 50], [20, 50]], holes: [] }] }] }],
};

(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rea_spacio_test_')); fs.mkdirSync(path.join(data, 'projects'), { recursive: true });
  const now = Date.now() / 1000; fs.writeFileSync(path.join(data, 'projects', `${ID}.json`), JSON.stringify({ id: ID, version: 1, created: now, updated: now, by: 'Architect Beta Tester', project: PROJECT }));
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const server = spawn(PY, ['server.py', '--port', String(port)], { cwd: root, stdio: 'ignore', env: { ...process.env, SPACIO_DATA_DIR: data, PYTHONDONTWRITEBYTECODE: '1' } });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [];
  try {
    for (let i = 0; i < 100; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 200)); }
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }); await ctx.route('https://**', (r) => r.abort());
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/app.html?p=${ID}`); await page.waitForFunction(() => window.S?.project && window.S.D && typeof window.commit === 'function', null, { timeout: 60000 });
    const s = await page.evaluate(() => ({ name: S.project.name, title: document.title, context: S.project.site?.context?.buildings?.length ?? -1, masses: window.masses().length, gfa: S.D.gfa, gia: S.D.gia, nia: S.D.nia }));
    check('the project opens under its name and the ArchiTwin title', s.name === 'Synthetic Feasibility Project' && s.title.includes('ArchiTwin'), s);
    check('an empty neighbourhood stays empty', s.context === 0, s.context);
    check('one building, 40 x 30 m on 10 floors: 12,000 m² GFA', s.masses === 1 && s.gfa === 12000, s);
    check('GIA and NIA are worked out and smaller each time', s.gia > 0 && s.gia <= s.gfa && s.nia > 0 && s.nia < s.gia, s);
    const e = await page.evaluate(() => { window.pushUndo?.(); window.masses()[0].floors = 12; window.commit(); return { gfa: S.D.gfa, gia: S.D.gia }; });
    check('12 floors: 14,400 m² GFA, and the GIA follows', e.gfa === 14400 && e.gia > s.gia, e);

    const x = await page.evaluate(async () => {
      const exp = await import('./js/exports.js'), { loadXLSX } = await import('./js/util.js'), out = {}, go = async (k, f) => { try { out[k] = await f(); } catch (err) { out[k] = `error: ${err.message}`; } };
      await go('ifc', () => { const t = exp.toIFC(S.project, S.D, window.alt()?.name); return typeof t === 'string' && t.startsWith('ISO-10303-21;') && /IFC4/.test(t.slice(0, 800)); });
      await go('bim', () => { const b = JSON.parse(exp.toDotBIM(S.project, S.D)); return b.schema_version === '1.0.0' && Array.isArray(b.elements) && b.elements.length > 0; });
      await go('dxf', () => { const t = exp.toDXF3D(S.project, S.D); return typeof t === 'string' && t.includes('ENTITIES'); });
      out.before = typeof window.XLSX;                               // the page does not load it at the start
      await go('xlsx', async () => { await loadXLSX(); const b = await exp.toXLSX(S.project, S.D, window.alt()?.name), u = new Uint8Array(b.buffer || b); return u.length > 2000 && u[0] === 0x50 && u[1] === 0x4b; });
      return out;
    });
    check('IFC 4, .bim and DXF are made', x.ifc === true && x.bim === true && x.dxf === true, x);
    check('Excel: the library is loaded when it is needed, then a real workbook is made', x.before === 'undefined' && x.xlsx === true, x);
    await page.evaluate(() => { document.activeElement?.blur?.(); }); await page.keyboard.press('Control+z'); await page.waitForTimeout(600); const u = await page.evaluate(() => ({ floors: window.masses()[0].floors, gfa: S.D.gfa }));
    check('undo puts the 10 floors and their figures back', u.floors === 10 && u.gfa === 12000, u);
    if (OUT) await page.screenshot({ path: path.join(OUT, 'startup.png') });
    check('no uncaught error', !errors.length, errors);
  } catch (err) { check('finished', false, err.stack.slice(0, 900)); } finally {
    await browser.close(); server.kill(); if (OUT) fs.writeFileSync(path.join(OUT, 'startup.json'), JSON.stringify(R, null, 1)); try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* still in use */ }
    console.log(bad ? `startup: ${bad} FAILED` : 'startup: ALL PASSED'); process.exit(bad ? 1 : 0);
  }
})();
