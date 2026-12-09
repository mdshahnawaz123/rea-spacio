const fs = require('fs');
const http = require('http');

http.get('http://127.0.0.1:9225/json', res => {
  let b = ''; res.on('data', d => b += d);
  res.on('end', () => {
    const tabs = JSON.parse(b);
    const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
    const ws = new (globalThis.WebSocket)(tab.webSocketDebuggerUrl);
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

    ws.onopen = async () => {
      // Set device metrics override to standard desktop 1440x900
      await send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false
      });

      await new Promise(r => setTimeout(r, 600));

      // Capture screenshot
      const snap = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync('C:/3EH/rea_spacio/tests/spacio_clone_1440x900.png', Buffer.from(snap.result.data, 'base64'));
      console.log('Saved C:/3EH/rea_spacio/tests/spacio_clone_1440x900.png');

      ws.close();
    };
  });
});
