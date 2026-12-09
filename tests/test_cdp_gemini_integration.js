const fs = require('fs');
const http = require('http');

async function getPageWsUrl() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9225/json', res => {
      let b = ''; res.on('data', d => b += d);
      res.on('end', () => {
        const tabs = JSON.parse(b);
        const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
        resolve(tab.webSocketDebuggerUrl);
      });
    }).on('error', reject);
  });
}

async function main() {
  const wsUrl = await getPageWsUrl();
  console.log('Connecting to Chrome CDP at:', wsUrl);
  const ws = new (globalThis.WebSocket)(wsUrl);
  let id = 1;
  const callbacks = new Map();

  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  };

  const send = (method, params = {}) => new Promise(r => {
    const curId = id++;
    callbacks.set(curId, r);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => { ws.onopen = r; });

  // 1. Reload page cleanly and set 1440x900 viewport
  console.log('Reloading page...');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 1500));

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await new Promise(r => setTimeout(r, 600));

  // 2. Open AI Chat drawer and check status
  console.log('Opening AI Chat drawer...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      openSpacioDrawer('chatbot');
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 800));

  const snap1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/80_spacio_gemini_configured.png', Buffer.from(snap1.result.data, 'base64'));
  console.log('Saved 80_spacio_gemini_configured.png');

  // 3. Send architectural instruction to Google Gemini: "Change Tower A to 24 storeys office"
  console.log('Sending message to Gemini Copilot: "Change Tower A to 24 storeys office"...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.getElementById('chatbot-input');
      input.value = "Change Tower A to 24 storeys office";
      sendChatMessage();
      return true;
    })()`
  });

  // Wait for Gemini API response & 3D model update (give it 6 seconds)
  console.log('Waiting for Gemini response and 3D viewport update...');
  await new Promise(r => setTimeout(r, 6500));

  const snap2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/81_spacio_gemini_building_modified.png', Buffer.from(snap2.result.data, 'base64'));
  console.log('Saved 81_spacio_gemini_building_modified.png');

  // Check building state in scene
  const evalResult = await send('Runtime.evaluate', {
    expression: `(() => {
      return JSON.stringify({
        buildings: masses().map(m => ({ name: m.name, use: m.use, floors: m.floors, ftf: m.ftf })),
        metrics: { gfa: Math.round(S.D.gfa), far: Number(S.D.far.toFixed(2)) }
      });
    })()`
  });
  console.log('Updated 3D Scene State:', JSON.parse(evalResult.result.result.value));

  // 4. Send generative design instruction: "Generate a new 3-building mixed-use scheme on the plot"
  console.log('Sending generative design instruction: "Generate a new 3-building mixed-use scheme on the plot"...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.getElementById('chatbot-input');
      input.value = "Generate a new 3-building mixed-use scheme on the plot";
      sendChatMessage();
      return true;
    })()`
  });

  console.log('Waiting for Gemini generative design & plot layout...');
  await new Promise(r => setTimeout(r, 7000));

  const snap3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/82_spacio_gemini_generative_design.png', Buffer.from(snap3.result.data, 'base64'));
  console.log('Saved 82_spacio_gemini_generative_design.png');

  const evalResult2 = await send('Runtime.evaluate', {
    expression: `(() => {
      return JSON.stringify({
        buildings: masses().map(m => ({ name: m.name, use: m.use, floors: m.floors, ftf: m.ftf })),
        metrics: { gfa: Math.round(S.D.gfa), far: Number(S.D.far.toFixed(2)) }
      });
    })()`
  });
  console.log('Generative Design 3D Scene State:', JSON.parse(evalResult2.result.result.value));

  ws.close();
  console.log('All end-to-end tests completed.');
}

main().catch(console.error);
