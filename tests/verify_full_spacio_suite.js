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
  console.log('1. Reloading page...');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 1200));

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await new Promise(r => setTimeout(r, 600));

  // Snapshot 1: Clean Full UI (No selection, no open drawers)
  const snap1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/70_spacio_clean_canvas.png', Buffer.from(snap1.result.data, 'base64'));
  console.log('Saved 70_spacio_clean_canvas.png');

  // Snapshot 2: Building Selection (CAD transform toolbar, bottom ribbon, angles, gizmo)
  console.log('2. Selecting building to test CAD transform dock & annotations...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const m = masses()[0];
      if (m) {
        selectBuilding(m.id);
        updateCadAnnotations();
      }
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/71_spacio_cad_selection.png', Buffer.from(snap2.result.data, 'base64'));
  console.log('Saved 71_spacio_cad_selection.png');

  // Snapshot 3: Detailed Statistics Drawer (Figure 23: Feasibility, Carbon, Daylight, Wind, Solar)
  console.log('3. Opening Statistics Drawer...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      openSpacioDrawer('analytics');
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/72_spacio_statistics_drawer.png', Buffer.from(snap3.result.data, 'base64'));
  console.log('Saved 72_spacio_statistics_drawer.png');

  // Snapshot 4: Street Sections & Catalog Drawer (Figure 24: Boulevard, Avenue, Main, Local)
  console.log('4. Opening Street Sections Assets Drawer...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      openSpacioDrawer('assets');
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap4 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/73_spacio_street_sections_drawer.png', Buffer.from(snap4.result.data, 'base64'));
  console.log('Saved 73_spacio_street_sections_drawer.png');

  // Snapshot 5: Claude AI Architect Copilot Drawer
  console.log('5. Opening Claude AI Copilot Drawer...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      openSpacioDrawer('chatbot');
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap5 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/74_spacio_claude_copilot_drawer.png', Buffer.from(snap5.result.data, 'base64'));
  console.log('Saved 74_spacio_claude_copilot_drawer.png');

  // Snapshot 6: Plot Generative Design Drawer
  console.log('6. Opening Plot Generative Typologies Drawer...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      openSpacioDrawer('plot');
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap6 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/75_spacio_plot_generative_drawer.png', Buffer.from(snap6.result.data, 'base64'));
  console.log('Saved 75_spacio_plot_generative_drawer.png');

  // Snapshot 7: Presentation / View Mode (HUD toggled off)
  console.log('7. Testing View Mode Toggle...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      closeAllSpacioDrawers();
      const btn = document.getElementById('btn-view-mode');
      if (btn) btn.click();
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 600));
  const snap7 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/3EH/rea_spacio/tests/76_spacio_presentation_view_mode.png', Buffer.from(snap7.result.data, 'base64'));
  console.log('Saved 76_spacio_presentation_view_mode.png');

  // Restore Edit Mode
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.getElementById('btn-view-mode');
      if (btn && btn.classList.contains('active')) btn.click();
      return true;
    })()`
  });
  await new Promise(r => setTimeout(r, 400));

  ws.close();
  console.log('All verification snapshots completed successfully.');
}

main().catch(console.error);
