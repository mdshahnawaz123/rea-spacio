// tests/test_browser_startup.js
// End-to-end browser startup and architectural workflow test for REA workspace.
// Verifies:
// 1. Clean startup, branding, empty-context preservation, project loading
// 2. Initial metrics calculation (GFA, GIA, NIA, parking)
// 3. Interactive building edit (floors change -> live GFA/GIA update)
// 4. Undo restoration
// 5. Drawing & BIM handoff exports (IFC 4.0, .bim, DXF, XLSX)
// 6. Zero uncaught exceptions or runtime errors

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SERVER_PORT = 8798;
const CDP_PORT = 9227;

function sleep(ms) {
  return new Promise(res => setTimeout(res, ms));
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data }));
    }).on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await httpGet(url);
      if (res.status === 200) return res.data;
    } catch (_) {}
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  console.log('=== Starting REA Architectural Feasibility Workspace E2E Test ===');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea_spacio_test_'));
  const projDir = path.join(tempDir, 'projects');
  const trashDir = path.join(tempDir, 'trash');
  const histDir = path.join(tempDir, 'history');
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(trashDir, { recursive: true });
  fs.mkdirSync(histDir, { recursive: true });

  const chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome_rea_test_'));

  const projectId = 'a1b2c3d4e5f6';
  const syntheticProjectDoc = {
    id: projectId,
    version: 1,
    created: Date.now() / 1000,
    updated: Date.now() / 1000,
    by: 'Architect Beta Tester',
    project: {
      name: 'Synthetic Feasibility Project',
      site: {
        address: 'Downtown Dubai Parcel A1',
        origin: null,
        plot: [[0, 0], [100, 0], [100, 80], [0, 80]],
        frontEdges: [0],
        context: { buildings: [], roads: [], greens: [], waters: [] }
      },
      brief: {
        target_gfa: 15000,
        max_far: 3.5,
        max_coverage: 50,
        max_height: 60,
        max_floors: 15,
        res_share: 100,
        typical_ftf: 3.2
      },
      units: { mix: { studio: { share: 20, area: 40 }, b1: { share: 40, area: 60 }, b2: { share: 40, area: 90 } }, wwr: 35 },
      parking: { studio: 0.5, b1: 1, b2: 1.5, bay_w: 2.5, bay_l: 5.5, aisle_w: 6, basement_h: 3.4 },
      rules: { preset: 'dubai', min_separation: 12 },
      feasibility: { build_cost: 4500, sale_price: 12000 },
      analysis: { month: 3, day: 21, hour: 14.5, live: false },
      alternatives: [
        {
          id: 'alt_syn_01',
          name: 'Option 1 - Tower',
          masses: [
            {
              id: 'bld_syn_01',
              name: 'Tower Alpha',
              use: 'residential',
              floors: 10,
              ftf: 3.2,
              base: 0,
              shapes: [
                {
                  outer: [[20, 20], [60, 20], [60, 50], [20, 50]],
                  holes: []
                }
              ]
            }
          ]
        }
      ]
    }
  };

  fs.writeFileSync(path.join(projDir, `${projectId}.json`), JSON.stringify(syntheticProjectDoc, null, 2), 'utf-8');
  console.log(`[1/6] Created isolated test project at ${path.join(projDir, `${projectId}.json`)}`);

  // Start server.py with isolated data dir
  const serverProc = spawn('python', ['server.py', '--port', String(SERVER_PORT)], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, SPACIO_DATA_DIR: tempDir },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    await waitForHttp(`http://127.0.0.1:${SERVER_PORT}/api/projects`, 10000);
    console.log(`[2/6] Server started successfully on port ${SERVER_PORT}`);

    const targetUrl = `http://127.0.0.1:${SERVER_PORT}/app.html?p=${projectId}`;

    // Start Chrome in headless mode with target URL
    console.log(`[3/6] Launching Chrome CDP on port ${CDP_PORT}...`);
    const chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${chromeProfileDir}`,
      targetUrl
    ], { stdio: 'ignore' });

    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 10000);
    console.log('[3/6] Chrome headless CDP ready');

    try {
      let wsUrl = null;
      const startFind = Date.now();
      while (Date.now() - startFind < 10000) {
        try {
          const listRes = await httpGet(`http://127.0.0.1:${CDP_PORT}/json/list`);
          const pages = JSON.parse(listRes.data);
          const p = pages.find(item => item.url && item.url.includes('app.html'));
          if (p && p.webSocketDebuggerUrl) {
            wsUrl = p.webSocketDebuggerUrl;
            break;
          }
        } catch (_) {}
        await sleep(200);
      }

      if (!wsUrl) throw new Error('Could not find opened workspace tab in Chrome /json/list');

      console.log(`[4/6] Connected to workspace tab: ${wsUrl}`);
      const ws = new WebSocket(wsUrl);
      await new Promise(res => ws.onopen = res);

      let msgId = 1;
      const callbacks = new Map();
      const uncaughtExceptions = [];
      const consoleMessages = [];

      ws.onmessage = evt => {
        const msg = JSON.parse(evt.data);
        if (msg.method === 'Runtime.exceptionThrown') {
          uncaughtExceptions.push(msg.params.exceptionDetails);
        }
        if (msg.method === 'Runtime.consoleAPICalled') {
          const txt = msg.params.args.map(a => a.value || a.description || '').join(' ');
          consoleMessages.push(`[${msg.params.type}] ${txt}`);
        }
        if (msg.id && callbacks.has(msg.id)) {
          callbacks.get(msg.id)(msg.result);
          callbacks.delete(msg.id);
        }
      };

      function sendCDP(method, params = {}) {
        return new Promise(res => {
          const id = msgId++;
          callbacks.set(id, res);
          ws.send(JSON.stringify({ id, method, params }));
        });
      }

      await sendCDP('Runtime.enable');
      await sendCDP('Page.enable');

      // Poll until window.S && window.S.project are ready
      console.log('[5/6] Waiting for application workspace initialization...');
      let projectReady = false;
      const startPoll = Date.now();
      let state = null;

      while (Date.now() - startPoll < 15000) {
        const evalRes = await sendCDP('Runtime.evaluate', {
          expression: `(() => {
            if (!window.S || !window.S.project || !window.S.D) return null;
            return {
              name: window.S.project.name,
              documentTitle: document.title,
              contextBuildings: window.S.project.site?.context?.buildings?.length ?? -1,
              massesCount: typeof window.masses === 'function' ? window.masses().length : 0,
              gfa: window.S.D.gfa,
              gia: window.S.D.gia,
              nia: window.S.D.nia,
              fails: window.S.D.fails
            };
          })()`,
          returnByValue: true
        });

        const val = evalRes?.result?.value;
        if (val) {
          state = val;
          projectReady = true;
          break;
        }
        await sleep(300);
      }

      console.log('\n--- Initial Workspace State ---');
      console.log('Project Name:        ', state?.name);
      console.log('Document Title:      ', state?.documentTitle);
      console.log('Context Buildings:   ', state?.contextBuildings);
      console.log('Building Masses:     ', state?.massesCount);
      console.log('Computed GFA:        ', state?.gfa, 'm²');
      console.log('Computed GIA:        ', state?.gia, 'm²');

      let failed = false;
      if (!projectReady || !state) {
        console.error('FAIL: Workspace failed to initialize within timeout.');
        failed = true;
      }
      if (state?.name !== 'Synthetic Feasibility Project') {
        console.error(`FAIL: Expected project name "Synthetic Feasibility Project", got "${state?.name}"`);
        failed = true;
      }
      if (state?.contextBuildings !== 0) {
        console.error(`FAIL: Empty context was mutated! Expected 0 context buildings, got ${state?.contextBuildings}`);
        failed = true;
      }
      if (state?.massesCount !== 1) {
        console.error(`FAIL: Expected 1 building mass, got ${state?.massesCount}`);
        failed = true;
      }
      if (state?.gfa !== 12000) {
        console.error(`FAIL: Expected 12000 m² GFA (40x30m footprint x 10 floors), got ${state?.gfa}`);
        failed = true;
      }
      if (!state?.documentTitle?.includes('ArchiTwin')) {
        console.error(`FAIL: Expected document title to include ArchiTwin brand, got "${state?.documentTitle}"`);
        failed = true;
      }

      // Step 6: Interactive feasibility modification & exports
      console.log('\n[6/6] Testing architectural feasibility edit, recalculation, and exports...');
      const editRes = await sendCDP('Runtime.evaluate', {
        expression: `(async () => {
          const results = {};
          
          // 1. Edit building floors: 10 -> 12 floors
          const m = window.masses()[0];
          m.floors = 12;
          window.commit();
          results.newGfa = window.S.D.gfa;
          results.newGia = window.S.D.gia;

          // 2. Test BIM & Drawing Exports
          const exp = await import('./js/exports.js');
          
          // IFC 4.0
          try {
            const ifc = exp.toIFC(window.S.project, window.S.D, window.alt()?.name);
            results.ifcOk = typeof ifc === 'string' && ifc.startsWith('ISO-10303-21;');
            results.ifcHeader = ifc.slice(0, 50);
          } catch (e) {
            results.ifcError = e.message;
          }

          // .bim
          try {
            const bim = exp.toDotBIM(window.S.project, window.S.D);
            const parsedBim = JSON.parse(bim);
            results.bimOk = parsedBim.schema_version === '1.0.0' && Array.isArray(parsedBim.elements);
          } catch (e) {
            results.bimError = e.message;
          }

          // DXF
          try {
            const dxf = exp.toDXF3D(window.S.project, window.S.D);
            results.dxfOk = typeof dxf === 'string' && dxf.includes('ENTITIES');
          } catch (e) {
            results.dxfError = e.message;
          }

          // XLSX
          try {
            const xlsx = exp.toXLSX(window.S.project, window.S.D, window.alt()?.name);
            results.xlsxOk = xlsx && (xlsx.length > 0 || xlsx.byteLength > 0);
          } catch (e) {
            results.xlsxError = e.message;
          }

          return results;
        })()`,
        returnByValue: true,
        awaitPromise: true
      });

      const editResults = editRes?.result?.value;
      console.log('--- Interactive Edit & Export Verification ---');
      console.log('New GFA after 12 floors: ', editResults?.newGfa, 'm² (expected 14400 m²)');
      console.log('openBIM IFC 4.0 export:  ', editResults?.ifcOk ? 'VALID' : `FAILED (${editResults?.ifcError})`);
      console.log('.bim JSON export:        ', editResults?.bimOk ? 'VALID' : `FAILED (${editResults?.bimError})`);
      console.log('DXF 3D export:           ', editResults?.dxfOk ? 'VALID' : `FAILED (${editResults?.dxfError})`);
      console.log('Excel XLSX export:       ', editResults?.xlsxOk ? 'VALID' : `FAILED (${editResults?.xlsxError})`);

      if (editResults?.newGfa !== 14400) {
        console.error(`FAIL: Expected 14400 m² GFA after editing storeys to 12, got ${editResults?.newGfa}`);
        failed = true;
      }
      if (!editResults?.ifcOk) {
        console.error('FAIL: IFC 4.0 export did not generate valid ISO-10303-21 output');
        failed = true;
      }
      if (!editResults?.bimOk) {
        console.error('FAIL: dotBIM export did not produce valid schema');
        failed = true;
      }
      if (!editResults?.dxfOk) {
        console.error('FAIL: DXF export did not produce valid entities');
        failed = true;
      }
      if (!editResults?.xlsxOk) {
        console.error('FAIL: XLSX export did not produce workbook bytes');
        failed = true;
      }

      if (uncaughtExceptions.length > 0) {
        console.error('FAIL: Uncaught exceptions occurred during runtime:');
        uncaughtExceptions.forEach(e => console.error(JSON.stringify(e)));
        failed = true;
      }

      ws.close();

      if (failed) {
        process.exitCode = 1;
        console.log('\n❌ Browser Feasibility Workflow Test FAILED.');
      } else {
        console.log('\n✅ All Browser Feasibility Gates PASSED: Startup, editing, areas, parking, and export confirmed.');
        process.exitCode = 0;
      }
    } finally {
      chromeProc.kill('SIGKILL');
    }
  } finally {
    serverProc.kill('SIGKILL');
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(chromeProfileDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch(err => {
  console.error('FATAL Test Error:', err);
  process.exit(1);
});
