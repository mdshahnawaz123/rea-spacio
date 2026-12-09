const fs = require('fs');
const WebSocket = globalThis.WebSocket;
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

async function run() {
  const wsUrl = await getPageWsUrl();
  const ws = new WebSocket(wsUrl);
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

  const drawers = [
    { key: 'analytics', name: '60_spacio_clone_analytics_drawer.png' },
    { key: 'plot', name: '61_spacio_clone_plot_generative_drawer.png' },
    { key: 'inspector', name: '62_spacio_clone_inspector_drawer.png' },
    { key: 'assets', name: '63_spacio_clone_street_sections_drawer.png' },
    { key: 'chatbot', name: '64_spacio_clone_claude_chatbot_drawer.png' },
    { key: 'basemap', name: '65_spacio_clone_basemap_drawer.png' }
  ];

  for (const d of drawers) {
    console.log(`Testing drawer: ${d.key}...`);
    await send('Runtime.evaluate', {
      expression: `openSpacioDrawer("${d.key}"); true`
    });
    await new Promise(r => setTimeout(r, 600));

    const snap = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`C:/3EH/rea_spacio/tests/${d.name}`, Buffer.from(snap.result.data, 'base64'));
    console.log(`Saved ${d.name}`);
  }

  // Also close drawers and test selecting a building to see CAD annotations & bottom ribbon
  console.log('Testing building selection CAD gizmo...');
  await send('Runtime.evaluate', {
    expression: `
      document.querySelectorAll(".floating-drawer").forEach(el => el.style.display = "none");
      const m = masses()[0];
      if (m) selectBuilding(m.id);
      true;
    `
  });
  await new Promise(r => setTimeout(r, 600));

  const snapGizmo = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/66_spacio_clone_cad_selection.png', Buffer.from(snapGizmo.result.data, 'base64'));
  console.log('Saved 66_spacio_clone_cad_selection.png');

  ws.close();
}

run().catch(console.error);
