const fs = require('fs');
const WebSocket = globalThis.WebSocket;
const http = require('http');

http.get('http://127.0.0.1:9225/json', res => {
  let b = ''; res.on('data', d => b += d);
  res.on('end', () => {
    const tabs = JSON.parse(b);
    const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = async () => {
      // close all drawers to see default canvas UI
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.querySelectorAll(".floating-drawer").forEach(d => d.style.display="none"); true' } }));
      setTimeout(() => {
        ws.send(JSON.stringify({ id: 2, method: 'Page.captureScreenshot', params: { format: 'png' } }));
      }, 500);
    };
    ws.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.id === 2) {
        fs.writeFileSync('C:/3EH/rea_spacio/tests/current_full_ui.png', Buffer.from(msg.result.data, 'base64'));
        console.log('Saved current_full_ui.png, length:', msg.result.data.length);
        process.exit(0);
      }
    };
  });
});
