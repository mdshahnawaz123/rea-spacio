const http = require('http');
const fs = require('fs');
const path = require('path');

function getPages() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9225/json/list', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function run() {
  const pages = await getPages();
  const page = pages.find(p => p.url.includes('app.html')) || pages[0];
  if (!page) throw new Error('No Chrome page found on port 9225');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let msgId = 1;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const listener = (event) => {
        const data = JSON.parse(event.data);
        if (data.id === id) {
          ws.removeEventListener('message', listener);
          if (data.error) reject(new Error(data.error.message));
          else resolve(data.result);
        }
      };
      ws.addEventListener('message', listener);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }

  async function screenshot(filename) {
    await sleep(600);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(__dirname, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log('Saved:', outPath);
    return outPath;
  }

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  await send('Page.reload', { ignoreCache: true });
  await sleep(3000);

  // Trigger AI Plot-Understanding & Best Engineering Proposal
  const result = await evaluate(`(async () => {
    window.openSpacioDrawer('plot');
    const opts = await window.generateAiCurvedDesignOptions('crescent', true);
    window.SF.scene.orbit.ph = 0.86;
    window.SF.scene.orbit.th = -0.56;
    window.SF.scene.orbit.d = 190;
    window.SF.scene.place();
    const failedChecks = (window.SF.D?.checks || []).filter(c => c.status === 'fail').map(c => c.rule + ': ' + c.value);
    return { opts, activeFailedChecks: failedChecks };
  })()`);
  console.log('Engineered Options:', JSON.stringify(result, null, 2));

  // Screenshot 1: #1 Best Engineered Option with Plot Engineering Diagnostic Drawer
  await screenshot('90_best_engineered_opt1_plot_drawer.png');

  // Screenshot 2: #1 Best Engineered Option with AI Copilot Chief Engineer Proposal
  await evaluate(`(async () => {
    window.openSpacioDrawer('chatbot');
    window.SF.scene.orbit.ph = 0.86;
    window.SF.scene.orbit.th = -0.52;
    window.SF.scene.orbit.d = 190;
    window.SF.scene.place();
  })()`);
  await screenshot('91_best_engineered_opt1_gemini_copilot.png');

  // Screenshot 3: Option 2 (Permeable Breezeway Courtyard)
  await evaluate(`(async () => {
    window.closeAllSpacioDrawers();
    window.selectCurvedAiOption(1);
    window.SF.scene.orbit.ph = 0.85;
    window.SF.scene.orbit.th = -0.54;
    window.SF.scene.orbit.d = 185;
    window.SF.scene.place();
  })()`);
  await screenshot('92_engineered_opt2_breezeway_court.png');

  // Screenshot 4: Option 3 (Stepped Solar Terraces)
  await evaluate(`(async () => {
    window.selectCurvedAiOption(2);
    window.SF.scene.orbit.ph = 0.84;
    window.SF.scene.orbit.th = -0.58;
    window.SF.scene.orbit.d = 185;
    window.SF.scene.place();
  })()`);
  await screenshot('93_engineered_opt3_solar_terraces.png');

  // Switch back to #1 Best Engineered Option (Option 1) and open Plot Drawer
  await evaluate(`(async () => {
    window.selectCurvedAiOption(0);
    window.openSpacioDrawer('plot');
    window.SF.scene.orbit.ph = 0.86;
    window.SF.scene.orbit.th = -0.56;
    window.SF.scene.orbit.d = 190;
    window.SF.scene.place();
  })()`);

  // Test 5: Switch to "🪭 Radial Fan" preset and verify AI proposes Option 4 (Slender Radial Towers + Pavilion)
  const fanResult = await evaluate(`(async () => {
    document.querySelector('[data-curved-preset="fan"]').click();
    window.SF.scene.orbit.ph = 0.85;
    window.SF.scene.orbit.th = -0.55;
    window.SF.scene.orbit.d = 190;
    window.SF.scene.place();
    return {
      activeAltName: window.SF.project.alternatives.find(a => a.id === window.SF.altId)?.name,
      fails: (window.SF.D?.checks || []).filter(c => c.status === 'fail').length
    };
  })()`);
  console.log('Radial Fan Preset Winner:', fanResult);
  await screenshot('95_preset_fan_best_engineered.png');

  // Test 6: Switch to "📐 Corner Bullnose" preset and verify AI proposes Option 2 (Permeable Breezeway Courtyard)
  const bullnoseResult = await evaluate(`(async () => {
    document.querySelector('[data-curved-preset="bullnose"]').click();
    window.SF.scene.orbit.ph = 0.85;
    window.SF.scene.orbit.th = -0.55;
    window.SF.scene.orbit.d = 190;
    window.SF.scene.place();
    return {
      activeAltName: window.SF.project.alternatives.find(a => a.id === window.SF.altId)?.name,
      fails: (window.SF.D?.checks || []).filter(c => c.status === 'fail').length
    };
  })()`);
  console.log('Bullnose Preset Winner:', bullnoseResult);
  await screenshot('96_preset_bullnose_best_engineered.png');

  // Test 7: Select the Blue Context Parcel (West Boulevard Block, idx 0) and click #btn-ai-curved-options
  await evaluate(`(async () => {
    document.querySelector('[data-curved-preset="crescent"]').click();
    window.selectContextBuilding(0);
  })()`);
  const blueBtnLabel = await evaluate(`document.getElementById('btn-ai-curved-options')?.textContent`);
  console.log('Button label when Blue Parcel selected:', blueBtnLabel);

  const blueEngResult = await evaluate(`(async () => {
    document.getElementById('btn-ai-curved-options').click();
    return {
      totalBuildings: window.SF.project.alternatives.find(a => a.id === window.SF.altId)?.masses?.length,
      totalGfa: Math.round(window.SF.D?.gfa || 0),
      briefHtml: document.getElementById('curved-engineering-brief')?.innerText
    };
  })()`);
  console.log('Engineered Blue Parcel Result:', blueEngResult);
  await screenshot('94_selected_blue_parcel_engineered.png');

  // Test 8: the money screen shows these designs with the project's own figures (it replaced the old board deck)
  await evaluate(`(async () => {
    await window.generateAiCurvedDesignOptions('crescent', false);
    window.__spacioMoney.open();
  })()`);
  await screenshot('97_money_and_report.png');
  await evaluate(`document.getElementById('overClose').click()`);

  // Test 9: Click "🔪 View 3D Floorplate & Core Cutaway" to slice 3D buildings and show internal apartments, 1.8m corridor & stair/lift cores
  await evaluate(`(async () => {
    document.getElementById('btn-toggle-3d-cutaway').click();
    window.SF.scene.orbit.ph = 0.62;
    window.SF.scene.orbit.th = -0.48;
    window.SF.scene.orbit.r = 210;
    window.SF.scene.place();
  })()`);
  await screenshot('98_3d_floorplate_stair_lift_cutaway.png');

  ws.close();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
