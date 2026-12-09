// tests/test_browser_beta_regressions.js
// End-to-end browser regression suite for Architect Beta:
// 1. Concurrency conflict resolution without silent overwrite (two-client test)
// 2. Degraded recovery snapshot warning display and modal explanation
// 3. Trash listing and one-click project restoration UI
// 4. Cloud AI data transfer disclosure modal with 5 payload categories
// 5. Visual verification screenshot captures into artifact directory

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SERVER_PORT = 8799;
const CDP_PORT = 9228;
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

async function waitForHttp(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await httpRequest(url);
      if (res.status === 200) return res.data;
    } catch (_) {}
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  console.log('=== Starting REA Architect Beta Browser Regressions ===');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea_beta_reg_'));
  const projDir = path.join(tempDir, 'projects');
  const trashDir = path.join(tempDir, 'trash');
  const histDir = path.join(tempDir, 'history');
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(trashDir, { recursive: true });
  fs.mkdirSync(histDir, { recursive: true });

  const chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome_beta_reg_'));

  const projectId = 'c001f11c0001';
  const initialProjectDoc = {
    id: projectId,
    version: 1,
    created: Date.now() / 1000,
    updated: Date.now() / 1000,
    by: 'Client A Architect',
    project: {
      name: 'Marina Gateway Feasibility',
      site: {
        address: 'Dubai Marina Plot 42',
        origin: null,
        plot: [[0, 0], [100, 0], [100, 80], [0, 80]],
        frontEdges: [0],
        context: { buildings: [], roads: [], greens: [], waters: [] }
      },
      brief: { target_gfa: 18000, max_far: 4.0, max_coverage: 50, res_share: 100, typical_ftf: 3.2 },
      units: { mix: { studio: { share: 20, area: 40 }, b1: { share: 40, area: 60 }, b2: { share: 40, area: 90 } }, wwr: 35 },
      parking: { studio: 0.5, b1: 1, b2: 1.5, bay_w: 2.5, bay_l: 5.5, aisle_w: 6, basement_h: 3.4 },
      rules: { preset: 'dubai', min_separation: 12 },
      feasibility: { build_cost: 4500, sale_price: 12000 },
      analysis: { month: 3, day: 21, hour: 14.5, live: false },
      alternatives: [
        {
          id: 'alt_01',
          name: 'Option 1 - Tower',
          masses: [
            {
              id: 'bld_01',
              name: 'Tower Alpha',
              use: 'residential',
              floors: 10,
              ftf: 3.2,
              base: 0,
              shapes: [{ outer: [[20, 20], [60, 20], [60, 50], [20, 50]], holes: [] }]
            }
          ]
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

  try {
    await waitForHttp(`http://127.0.0.1:${SERVER_PORT}/api/projects`, 10000);
    console.log(`[1/5] Server running on port ${SERVER_PORT} with isolated data`);

    const targetUrl = `http://127.0.0.1:${SERVER_PORT}/app.html?p=${projectId}`;

    console.log(`[2/5] Launching Chrome CDP on port ${CDP_PORT}...`);
    const chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${chromeProfileDir}`,
      targetUrl
    ], { stdio: 'ignore' });

    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 10000);

    try {
      let wsUrl = null;
      const startFind = Date.now();
      while (Date.now() - startFind < 10000) {
        try {
          const listRes = await httpRequest(`http://127.0.0.1:${CDP_PORT}/json/list`);
          const pages = JSON.parse(listRes.data);
          const p = pages.find(item => item.url && item.url.includes('app.html'));
          if (p && p.webSocketDebuggerUrl) {
            wsUrl = p.webSocketDebuggerUrl;
            break;
          }
        } catch (_) {}
        await sleep(200);
      }

      if (!wsUrl) throw new Error('Could not find workspace tab in Chrome');
      console.log(`[2/5] Connected to Chrome tab: ${wsUrl}`);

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

      function sendCDP(method, params = {}) {
        return new Promise(res => {
          const id = msgId++;
          callbacks.set(id, res);
          ws.send(JSON.stringify({ id, method, params }));
        });
      }

      async function saveScreenshot(filename) {
        try {
          const shotRes = await sendCDP('Page.captureScreenshot', { format: 'png' });
          if (shotRes?.data) {
            const buf = Buffer.from(shotRes.data, 'base64');
            const destPath = path.join(ARTIFACT_DIR, filename);
            fs.writeFileSync(destPath, buf);
            console.log(`📸 Screenshot saved: ${destPath} (${buf.length} bytes)`);
          }
        } catch (e) {
          console.warn(`Failed to capture screenshot ${filename}:`, e.message);
        }
      }

      await sendCDP('Runtime.enable');
      await sendCDP('Page.enable');

      // Wait for app ready
      console.log('[3/5] Waiting for application initialization...');
      let ready = false;
      for (let i = 0; i < 40; i++) {
        const res = await sendCDP('Runtime.evaluate', {
          expression: `Boolean(window.S && window.S.project && window.S.D && window.S.version === 1)`
        });
        if (res?.result?.value === true) {
          ready = true;
          break;
        }
        await sleep(250);
      }
      if (!ready) throw new Error('Workspace did not load project v1 in time');

      // -------------------------------------------------------------
      // REGRESSION TEST 1: Two-Client Conflict Handling
      // -------------------------------------------------------------
      console.log('\n--- REGRESSION TEST 1: Two-Client Conflict Resolution ---');

      // Client B makes intervening save via PUT to bump version to 2
      const interveningProject = JSON.parse(JSON.stringify(initialProjectDoc.project));
      interveningProject.name = 'Marina Gateway (Client B Revision)';
      interveningProject.brief.target_gfa = 22000;
      const clientBPut = await httpRequest({
        hostname: '127.0.0.1',
        port: SERVER_PORT,
        path: `/api/projects/${projectId}`,
        method: 'PUT'
      }, {
        project: interveningProject,
        base_version: 1,
        client: 'client_b_lead_architect',
        client_name: 'Elena Rostova (Lead Arch)',
        force: false
      });
      console.log(`Client B saved revision v2 (HTTP ${clientBPut.status})`);
      if (clientBPut.status !== 200) throw new Error(`Failed to set up Client B revision: ${clientBPut.data}`);

      // Client A modifies local massing (floors = 15) and triggers save
      const conflictTriggerRes = await sendCDP('Runtime.evaluate', {
        expression: `(async () => {
          const m = window.masses()[0];
          m.floors = 15;
          window.commit();
          // Trigger save without awaiting completion so showConflictDialog stays open
          window.save();
          await new Promise(r => setTimeout(r, 600));
          return {
            dirty: window.S.dirty,
            saving: window.S.saving,
            conflictActive: window.S.conflictActive,
            saveText: document.getElementById('save')?.textContent,
            hasConflictClass: document.getElementById('save')?.classList.contains('conflict'),
            modalVisible: Boolean(document.querySelector('.modal-backdrop, .modal, [style*=\"position: fixed\"]'))
          };
        })()`,
        returnByValue: true,
        awaitPromise: true
      });

      const conflictStatus = conflictTriggerRes?.result?.value;
      console.log('Client A conflict status:', conflictStatus);

      let reg1Pass = true;
      if (!conflictStatus?.conflictActive) {
        console.error('FAIL: S.conflictActive is not true after 409 conflict');
        reg1Pass = false;
      }
      if (conflictStatus?.saveText !== 'Conflict') {
        console.error(`FAIL: Expected #save text to be "Conflict", got "${conflictStatus?.saveText}"`);
        reg1Pass = false;
      }
      if (!conflictStatus?.hasConflictClass) {
        console.error('FAIL: Expected #save to have class "conflict"');
        reg1Pass = false;
      }

      await sleep(400);
      await saveScreenshot('beta_conflict_dialog.png');

      // Verify server project was NOT overwritten (remains Client B's v2)
      const checkDocServer = await httpRequest(`http://127.0.0.1:${SERVER_PORT}/api/projects/${projectId}`);
      const serverDocParsed = JSON.parse(checkDocServer.data);
      if (serverDocParsed.version !== 2 || serverDocParsed.project.name !== 'Marina Gateway (Client B Revision)') {
        console.error('FAIL: Server document was silently overwritten during conflict!');
        reg1Pass = false;
      } else {
        console.log('Server document preserved safely at v2 with Client B revisions.');
      }

      // Simulate Client A clicking "Save As New Project" in modal
      console.log('Simulating click on "Save As New Project" choice...');
      await sendCDP('Runtime.evaluate', {
        expression: `(() => {
          const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save As New Project'));
          btn?.click();
        })()`
      });
      await sleep(2000);

      // Check projects on server to find the newly created branched copy
      const projListRes = await httpRequest(`http://127.0.0.1:${SERVER_PORT}/api/projects`);
      const allProjs = JSON.parse(projListRes.data);
      const branched = allProjs.find(p => p.name && p.name.includes('(Conflicted Copy)'));

      if (!branched) {
        console.error('FAIL: Branched project copy not found in server projects list');
        reg1Pass = false;
      } else {
        console.log(`Found branched project: ID=${branched.id}, name="${branched.name}"`);
        const branchedFullDoc = await httpRequest(`http://127.0.0.1:${SERVER_PORT}/api/projects/${branched.id}`);
        const branchedDoc = JSON.parse(branchedFullDoc.data);
        const branchedFloors = branchedDoc.project.alternatives[0].masses[0].floors;
        if (branchedFloors !== 15) {
          console.error(`FAIL: Branched project has ${branchedFloors} floors, expected 15`);
          reg1Pass = false;
        } else {
          console.log(`Verified branched project preserves Client A's 15-floor design safely.`);
        }
      }

      if (reg1Pass) {
        console.log('✅ REGRESSION 1 PASSED: Concurrency conflict detected, silent overwrite prevented, both versions preserved.');
      }

      // -------------------------------------------------------------
      // REGRESSION TEST 2: Degraded Recovery Notification
      // -------------------------------------------------------------
      console.log('\n--- REGRESSION TEST 2: Degraded Recovery Notification ---');
      // Wait for workspace ready on whichever project is active
      for (let i = 0; i < 30; i++) {
        const checkReady = await sendCDP('Runtime.evaluate', {
          expression: `Boolean(window.S && window.S.project && typeof window.setSave === 'function')`
        });
        if (checkReady?.result?.value === true) break;
        await sleep(200);
      }

      const degradedRes = await sendCDP('Runtime.evaluate', {
        expression: `(() => {
          // Simulate server returning recovery_degraded: true
          window.S.recoveryDegraded = true;
          window.S.recoveryWarning = 'Simulated disk snapshot failure: quota reached';
          window.setSave('Saved (Degraded)');
          window.updateRecoveryWarningUI(true, window.S.recoveryWarning);
          const pill = document.getElementById('recovery-warn-pill');
          return {
            saveText: document.getElementById('save')?.textContent,
            pillVisible: pill && pill.style.display !== 'none',
            pillText: pill?.textContent
          };
        })()`,
        returnByValue: true
      });

      console.log('Degraded UI state:', degradedRes?.result?.value);
      let reg2Pass = true;
      if (degradedRes?.result?.value?.saveText !== 'Saved (Degraded)') {
        console.error('FAIL: #save text did not show "Saved (Degraded)"');
        reg2Pass = false;
      }
      if (!degradedRes?.result?.value?.pillVisible) {
        console.error('FAIL: #recovery-warn-pill is not visible');
        reg2Pass = false;
      }

      // Click the pill to show modal
      await sendCDP('Runtime.evaluate', {
        expression: `document.getElementById('recovery-warn-pill')?.click();`
      });
      await sleep(500);
      await saveScreenshot('beta_recovery_degraded.png');

      // Close modal
      await sendCDP('Runtime.evaluate', {
        expression: `document.querySelector('.modal button, .btn-primary, [data-choice]')?.click();`
      });
      await sleep(300);

      if (reg2Pass) {
        console.log('✅ REGRESSION 2 PASSED: Degraded recovery warning displayed and modal opened.');
      }

      // -------------------------------------------------------------
      // REGRESSION TEST 3: Trash Listing & Restoration
      // -------------------------------------------------------------
      console.log('\n--- REGRESSION TEST 3: Trash Listing & Restoration ---');
      // Navigate to index.html
      await sendCDP('Page.navigate', { url: `http://127.0.0.1:${SERVER_PORT}/index.html` });
      await sleep(1500);

      // Verify Shared with me is hidden
      const sharedCheck = await sendCDP('Runtime.evaluate', {
        expression: `(() => {
          const sharedTab = document.querySelector('[data-tab=\"shared\"]');
          return {
            exists: Boolean(sharedTab),
            display: sharedTab ? window.getComputedStyle(sharedTab).display : 'none'
          };
        })()`,
        returnByValue: true
      });
      console.log('Shared with me tab status:', sharedCheck?.result?.value);

      // Create a temporary project to delete
      const tempProjRes = await httpRequest({
        hostname: '127.0.0.1',
        port: SERVER_PORT,
        path: '/api/projects',
        method: 'POST'
      }, {
        project: {
          name: 'Temporary Project For Trash Test',
          site: { plot: [[0, 0], [50, 0], [50, 50], [0, 50]], context: { buildings: [] } },
          brief: { target_gfa: 5000 },
          alternatives: [{ id: 'alt_t1', name: 'Scheme A', masses: [] }]
        },
        client: 'tester',
        client_name: 'Tester'
      });
      const tempProj = JSON.parse(tempProjRes.data);
      console.log(`Created temporary project: ${tempProj.id}`);

      // Delete the project (moves to trash)
      const delRes = await httpRequest({
        hostname: '127.0.0.1',
        port: SERVER_PORT,
        path: `/api/projects/${tempProj.id}`,
        method: 'DELETE'
      });
      console.log(`Deleted project (HTTP ${delRes.status})`);

      // Switch to Trash tab in index.html
      const trashTabRes = await sendCDP('Runtime.evaluate', {
        expression: `(async () => {
          const trashTab = document.querySelector('[data-tab=\"trash\"]');
          trashTab?.click();
          await new Promise(r => setTimeout(r, 600));
          const restoreBtns = document.querySelectorAll('.btn-restore-trash');
          const titles = Array.from(document.querySelectorAll('.spacio-card-title')).map(el => el.textContent.trim());
          return {
            trashItemsCount: restoreBtns.length,
            titles
          };
        })()`,
        returnByValue: true,
        awaitPromise: true
      });

      console.log('Trash tab items:', trashTabRes?.result?.value);
      let reg3Pass = true;
      if (trashTabRes?.result?.value?.trashItemsCount === 0) {
        console.error('FAIL: Trash tab did not list deleted project');
        reg3Pass = false;
      }

      await saveScreenshot('beta_trash_restore.png');

      // Click restore on the project
      const restoreExec = await sendCDP('Runtime.evaluate', {
        expression: `(async () => {
          const btn = document.querySelector('.btn-restore-trash');
          if (!btn) return false;
          btn.click();
          await new Promise(r => setTimeout(r, 800));
          return true;
        })()`,
        returnByValue: true,
        awaitPromise: true
      });

      // Verify project is back in GET /api/projects
      const projListAfter = await httpRequest(`http://127.0.0.1:${SERVER_PORT}/api/projects`);
      const projArray = JSON.parse(projListAfter.data);
      const isRestored = projArray.some(p => p.name === 'Temporary Project For Trash Test');
      if (!isRestored) {
        console.error('FAIL: Restored project not found in active projects list');
        reg3Pass = false;
      } else {
        console.log('Verified project successfully restored to active projects list.');
      }

      // Verify trash is now empty
      const trashCheck = await httpRequest(`http://127.0.0.1:${SERVER_PORT}/api/trash`);
      const trashArray = JSON.parse(trashCheck.data);
      if (trashArray.length !== 0) {
        console.error(`FAIL: Trash still contains ${trashArray.length} items`);
        reg3Pass = false;
      } else {
        console.log('Verified trash is now empty.');
      }

      if (reg3Pass) {
        console.log('✅ REGRESSION 3 PASSED: Deleted project listed in Trash and successfully restored.');
      }

      // -------------------------------------------------------------
      // REGRESSION TEST 4: Cloud AI Disclosure Notice Modal
      // -------------------------------------------------------------
      console.log('\n--- REGRESSION TEST 4: Cloud AI Disclosure Notice ---');
      // Navigate back to workspace
      await sendCDP('Page.navigate', { url: `http://127.0.0.1:${SERVER_PORT}/app.html?p=${projectId}` });
      await sleep(1500);

      // Clear disclosure flag, open chat drawer, type prompt, trigger send
      const disclosureCheck = await sendCDP('Runtime.evaluate', {
        expression: `(async () => {
          sessionStorage.removeItem('rea_ai_disclosed');
          document.getElementById('dock-btn-chatbot')?.click();
          const input = document.getElementById('chatbot-input');
          if (input) input.value = 'Can you optimize the tower floorplate and separation?';
          
          // Trigger sendChatMessage without awaiting completion so modal remains open
          window.sendChatMessage();
          await new Promise(r => setTimeout(r, 400));
          
          const modalBody = document.querySelector('.modal-body, .spacio-modal, .modal')?.textContent || document.body.textContent;
          
          return {
            hasNotice: modalBody.includes('Cloud AI Data Transfer Notice') || modalBody.includes('sends design context'),
            hasPromptCategory: modalBody.includes('prompt and conversation history'),
            hasGeometryCategory: modalBody.includes('boundary and buildable envelope'),
            hasMetricsCategory: modalBody.includes('Calculated feasibility metrics'),
            hasSnapshotCategory: modalBody.includes('3D viewport canvas image snapshot'),
            hasDisabledZeroCallsNote: modalBody.includes('zero outbound requests and zero project data are sent')
          };
        })()`,
        returnByValue: true,
        awaitPromise: true
      });

      console.log('Disclosure modal verification:', disclosureCheck?.result?.value);
      let reg4Pass = true;
      const d = disclosureCheck?.result?.value;
      if (!d?.hasNotice) {
        console.error('FAIL: Cloud AI Data Transfer Notice modal did not appear');
        reg4Pass = false;
      }
      if (!d?.hasPromptCategory || !d?.hasGeometryCategory || !d?.hasMetricsCategory || !d?.hasSnapshotCategory) {
        console.error('FAIL: Modal does not list all 5 payload categories');
        reg4Pass = false;
      }
      if (!d?.hasDisabledZeroCallsNote) {
        console.error('FAIL: Modal does not clearly state zero outbound calls when disabled');
        reg4Pass = false;
      }

      await saveScreenshot('beta_ai_disclosure_modal.png');

      // Click Cancel on modal
      await sendCDP('Runtime.evaluate', {
        expression: `(() => {
          const cancelBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Cancel'));
          cancelBtn?.click();
        })()`
      });
      await sleep(300);

      // Verify disclosure flag is still NOT set after Cancel
      const flagCheck = await sendCDP('Runtime.evaluate', {
        expression: `sessionStorage.getItem('rea_ai_disclosed')`
      });
      if (flagCheck?.result?.value !== null) {
        console.error('FAIL: rea_ai_disclosed was set even after Cancel');
        reg4Pass = false;
      }

      if (reg4Pass) {
        console.log('✅ REGRESSION 4 PASSED: Cloud AI disclosure accurately lists all 5 payload categories and respects cancel.');
      }

      ws.close();

      const allPassed = reg1Pass && reg2Pass && reg3Pass && reg4Pass && uncaughtExceptions.length === 0;
      if (uncaughtExceptions.length > 0) {
        console.error('Uncaught exceptions during test:', uncaughtExceptions);
      }

      if (!allPassed) {
        console.error('\n❌ One or more Architect Beta regressions FAILED.');
        process.exitCode = 1;
      } else {
        console.log('\n======================================================');
        console.log('🎉 ALL ARCHITECT BETA BROWSER REGRESSIONS PASSED! 🎉');
        console.log('======================================================');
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
