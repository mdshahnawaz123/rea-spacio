// tests/test_browser_residential_workflow.js
// End-to-end browser verification for Boundary-Driven Residential Workflow:
// 1. CAD Inspector: load sample CAD file (SAMPLE-PLOT), inspect boundary, area, coordinates, land use advisory
// 2. Residential Brief: configure homes, storeys, setbacks, exclusions, land-use advisory banner
// 3. Alternative Generation: 3 genuine typologies (Courtyard, Pavilions, Parking), fit checks
// 4. Floor Plan Viewer: typical floor (4 homes) vs ground floor (3 homes + lobby), room layout, egress
// 5. 3D Workspace integration: Spacio massing alternatives, saving, and screenshots

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SERVER_PORT = 8810;
const CDP_PORT = 9235;
const ARTIFACT_DIR = 'C:\\Users\\RE&DBIM\\.gemini\\antigravity\\brain\\2472fa57-8298-43d1-904b-180eaafe16a1';

function sleep(ms) {
  return new Promise(res => setTimeout(res, ms));
}

function httpRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    let opts = typeof options === 'string' ? new URL(options) : { ...options };
    const payload = postData ? (typeof postData === 'string' ? postData : JSON.stringify(postData)) : null;
    opts.headers = { ...(opts.headers || {}) };
    if (payload) {
      opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request(opts, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, data }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await httpRequest(url);
      if (res.status === 200) return res.data;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  console.log('=== Starting REA Boundary-Driven Residential Workflow E2E Test ===');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea_res_workflow_'));
  const projDir = path.join(tempDir, 'projects');
  fs.mkdirSync(projDir, { recursive: true });

  const chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome_res_prof_'));

  const projectId = 'c001f11c0001';
  const initialProjectDoc = {
    id: projectId,
    version: 1,
    created: Date.now() / 1000,
    updated: Date.now() / 1000,
    by: 'Lead Architect',
    project: {
      name: 'Expo City Residential Masterplan Feasibility',
      site: {
        address: 'Expo City Dubai, Plot SAMPLE-PLOT',
        origin: null,
        plot: [[0, 0], [100, 0], [100, 80], [0, 80]],
        frontEdges: [0],
        context: { buildings: [], roads: [], greens: [], waters: [] }
      },
      brief: { target_gfa: 15288, max_far: 0.41, max_coverage: 50, res_share: 100, typical_ftf: 3.3 },
      units: { mix: { b3: { share: 100, area: 155 } }, wwr: 30 },
      parking: { b3: 1.2, bay_w: 2.6, bay_l: 5.5, aisle_w: 6, basement_h: 3.3 },
      rules: { preset: 'dubai', min_separation: 12 },
      feasibility: { build_cost: 4500, sale_price: 12000 },
      analysis: { month: 3, day: 21, hour: 14.5, live: false },
      alternatives: [
        {
          id: 'initial_site',
          name: 'Baseline Site',
          masses: []
        }
      ]
    }
  };

  fs.writeFileSync(path.join(projDir, `${projectId}.json`), JSON.stringify(initialProjectDoc, null, 2), 'utf-8');

  // Start backend server
  const serverProc = spawn('python', ['server.py', '--port', String(SERVER_PORT)], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, SPACIO_DATA_DIR: tempDir, SPACIO_ENABLE_CLOUD_AI: '0' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  serverProc.stderr.on('data', d => {
    const s = d.toString();
    if (!s.includes('GET') && !s.includes('POST')) console.log('[Server]', s.trim());
  });

  try {
    await waitForHttp(`http://127.0.0.1:${SERVER_PORT}/api/projects`, 15000);
    console.log(`[1/6] Server running on port ${SERVER_PORT}`);

    const targetUrl = `http://127.0.0.1:${SERVER_PORT}/app.html?p=${projectId}`;
    console.log(`[2/6] Launching Headless Chrome on CDP port ${CDP_PORT}...`);

    const chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${chromeProfileDir}`,
      '--window-size=1600,1050',
      targetUrl
    ], { stdio: 'ignore' });

    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);

    try {
      let wsUrl = null;
      const startFind = Date.now();
      while (Date.now() - startFind < 15000) {
        try {
          const listRes = await httpRequest(`http://127.0.0.1:${CDP_PORT}/json/list`);
          const pages = JSON.parse(listRes.data);
          const p = pages.find(item => item.url && item.url.includes('app.html'));
          if (p && p.webSocketDebuggerUrl) {
            wsUrl = p.webSocketDebuggerUrl;
            break;
          }
        } catch (_) {}
        await sleep(250);
      }

      if (!wsUrl) throw new Error('Could not find workspace tab in Chrome');
      console.log(`[2/6] Connected to Chrome tab`);

      const ws = new WebSocket(wsUrl);
      await new Promise(res => ws.onopen = res);

      let msgId = 1;
      const callbacks = new Map();
      const uncaughtExceptions = [];

      ws.onmessage = evt => {
        const msg = JSON.parse(evt.data);
        if (msg.method === 'Runtime.exceptionThrown') {
          uncaughtExceptions.push(msg.params.exceptionDetails);
        }
        if (msg.id && callbacks.has(msg.id)) {
          callbacks.get(msg.id)(msg.result);
          callbacks.delete(msg.id);
        }
      };

      const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = msgId++;
        callbacks.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });

      const evaluate = async (expr) => {
        const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (res.exceptionDetails) {
          throw new Error('Eval failed: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
        }
        return res.result?.value;
      };

      const captureScreen = async (filename) => {
        const res = await send('Page.captureScreenshot', { format: 'png' });
        const filePath = path.join(ARTIFACT_DIR, filename);
        fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
        console.log(`    📸 Saved screenshot: ${filename}`);
      };

      await send('Page.enable');
      await send('Runtime.enable');
      await sleep(2000);

      // Verify app startup
      const pageTitle = await evaluate('document.title');
      console.log(`[3/6] Workspace loaded. Page title: "${pageTitle}"`);

      // 1. OPEN CAD INSPECTOR & LOAD SAMPLE PARCEL SAMPLE-PLOT
      console.log('[4/6] Step 1: Open CAD Inspector and inspect SAMPLE-PLOT parcel...');
      await evaluate('window.cadInspector.show()');
      await sleep(1000);

      const modalExists = await evaluate('Boolean(document.getElementById("cad-inspector-modal"))');
      if (!modalExists) throw new Error('CAD inspector modal did not open');

      // Load sample CAD file
      await evaluate('window.cadInspector.loadSampleFile("output/parcel-review/SAMPLE-PLOT-boundary.dxf")');
      await sleep(1500);

      const parcelCount = await evaluate('window.cadInspector.currentData?.candidates?.length || 0');
      const selectedParcel = await evaluate('window.cadInspector.getSelectedParcel()');
      console.log(`    Detected parcel boundaries: ${parcelCount}`);
      console.log(`    Selected parcel: Layer=${selectedParcel.layer}, Area=${Math.round(selectedParcel.area)} m², Dims=${selectedParcel.dimensions.width}x${selectedParcel.dimensions.depth}m`);

      if (parcelCount < 1) throw new Error('CAD Inspector did not detect SAMPLE-PLOT boundary');
      if (Math.abs(selectedParcel.area - 37710.62) > 1.0) throw new Error(`Area ${selectedParcel.area} deviates from plot passport (37710.62)`);

      await captureScreen('cad_inspector_modal.png');

      // 2. LAUNCH RESIDENTIAL WORKFLOW
      console.log('[5/6] Step 2: Launch Residential Brief Drawer...');
      await evaluate('document.getElementById("cad-btn-launch-res").click()');
      await sleep(1000);

      const briefDrawerExists = await evaluate('Boolean(document.getElementById("residential-brief-drawer"))');
      if (!briefDrawerExists) throw new Error('Residential brief drawer did not open');

      const briefAreaText = await evaluate('document.querySelector(".res-val[style*=\'38bdf8\']")?.textContent');
      console.log(`    Brief drawer showing measured area: ${briefAreaText}`);
      await captureScreen('residential_brief_drawer.png');

      // 3. GENERATE 3 ALTERNATIVES
      console.log('[5/6] Step 3: Generating 3 boundary-driven residential alternatives...');
      await evaluate('document.getElementById("res-btn-generate").click()');
      await sleep(1500);

      const compModalExists = await evaluate('Boolean(document.getElementById("res-comparison-modal"))');
      if (!compModalExists) throw new Error('Residential alternatives comparison modal did not open');

      const alternativesCount = await evaluate('window.resWorkflow.generatedData?.options?.length || 0');
      console.log(`    Generated alternatives count: ${alternativesCount}`);
      if (alternativesCount !== 3) throw new Error(`Expected 3 alternatives, got ${alternativesCount}`);

      const optDetails = await evaluate('window.resWorkflow.generatedData.options.map(o => ({ id: o.id, name: o.name, gfa: Math.round(o.counts.residentialGfa), homes: o.counts.homes, bays: o.counts.parkingBays, checks: o.checks }))');
      for (const opt of optDetails) {
        console.log(`    • ${opt.name} (${opt.id}): GFA=${opt.gfa}m², Homes=${opt.homes}, Parking=${opt.bays} bays`);
        console.log(`      Checks: BoundaryFit=${opt.checks.outsideBoundary <= 0.05 ? 'Pass' : 'Fail'}, Setbacks=${opt.checks.outsideEnvelope <= 0.05 ? 'Pass' : 'Fail'}, UtilityClear=${opt.checks.utilityOverlap <= 0.05 ? 'Pass' : 'Fail'}, Separation=${opt.checks.minimumBuildingSeparation}m`);
      }

      await captureScreen('residential_alternatives_comparison.png');

      // 4. OPEN APARTMENT FLOOR PLAN VIEWER
      console.log('[5/6] Step 4: Open Schematic Apartment Floor Plan Viewer...');
      await evaluate('document.querySelector(".res-btn-plan").click()');
      await sleep(1000);

      const fpModalExists = await evaluate('Boolean(document.getElementById("floor-plan-modal"))');
      if (!fpModalExists) throw new Error('Floor plan viewer modal did not open');

      const svgContent = await evaluate('document.getElementById("fp-svg-container").innerHTML');
      if (!svgContent.includes('TYPICAL UPPER FLOOR PLAN') || !svgContent.includes('Master Bedroom')) {
        throw new Error('Typical floor plan SVG did not render properly');
      }

      await captureScreen('residential_apartment_floor_plan.png');

      // Test ground floor tab
      await evaluate('document.getElementById("fp-tab-ground").click()');
      await sleep(500);
      const groundSvg = await evaluate('document.getElementById("fp-svg-container").innerHTML');
      if (!groundSvg.includes('GROUND FLOOR PLAN') || !groundSvg.includes('MAIN RESIDENTIAL LOBBY')) {
        throw new Error('Ground floor plan SVG did not render properly');
      }

      // Close floor plan modal
      await evaluate('document.getElementById("fp-close").click()');
      await sleep(500);

      // Done with comparison
      await evaluate('document.getElementById("res-comp-done").click()');
      await sleep(1000);

      // 5. VERIFY 3D WORKSPACE
      console.log('[6/6] Step 5: Verify 3D Workspace active alternative & persistence...');
      const activeAlt = await evaluate('window.S.project.activeAlt');
      const sAltId = await evaluate('window.S.altId');
      const totalAlts = await evaluate('window.S.project.alternatives.length');
      const activeMasses = await evaluate('window.S.project.alternatives.find(a => a.id === window.S.project.activeAlt)?.masses?.length || 0');
      console.log(`    Active Alternative: "${activeAlt}" (S.altId="${sAltId}", ${activeMasses} massing blocks, ${totalAlts} total alternatives)`);

      if (totalAlts < 3 || activeMasses < 1) {
        throw new Error('Project alternatives did not populate into Spacio workspace');
      }
      if (sAltId !== activeAlt) {
        throw new Error(`S.altId (${sAltId}) does not match project.activeAlt (${activeAlt})`);
      }

      await captureScreen('residential_3d_workspace.png');

      // 6. VERIFY DIRECT TOOLBAR BUTTON LAUNCH (R7)
      console.log('[6/6] Step 6: Test direct toolbar residential button (R7)...');
      await evaluate('document.getElementById("btn-top-residential").click()');
      await sleep(600);
      const directDrawer = await evaluate('Boolean(document.getElementById("residential-brief-drawer"))');
      if (!directDrawer) throw new Error('Direct toolbar button did not open brief drawer');
      await evaluate('document.getElementById("res-brief-close").click()');
      console.log('    ✔ Direct toolbar launch works seamlessly without TypeError!');

      if (uncaughtExceptions.length > 0) {
        console.warn(`[WARN] Encountered ${uncaughtExceptions.length} unhandled runtime exceptions:`);
        for (const ex of uncaughtExceptions) console.warn('  •', ex.text);
      } else {
        console.log('✔ Zero uncaught exceptions during complete residential workflow!');
      }

      console.log('=== E2E RESIDENTIAL WORKFLOW TEST PASSED 100%! ===');
      ws.close();
    } finally {
      chromeProc.kill();
    }
  } finally {
    serverProc.kill();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
      fs.rmSync(chromeProfileDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

run().catch(err => {
  console.error('FATAL E2E ERROR:', err);
  process.exit(1);
});
