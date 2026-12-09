const http = require('http');
const fs = require('fs');

function getPages() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9225/json/list', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function capture() {
  const pages = await getPages();
  const page = pages.find(p => p.url.includes('app.html')) || pages[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  let id = 1;
  const callbacks = new Map();
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && callbacks.has(data.id)) {
      callbacks.get(data.id)(data.result);
      callbacks.delete(data.id);
    }
  };

  function send(method, params = {}) {
    return new Promise(res => {
      const curId = id++;
      callbacks.set(curId, res);
      ws.send(JSON.stringify({ id: curId, method, params }));
    });
  }

  // Open the Interop / Export drawer
  await send('Runtime.evaluate', {
    expression: `window.openSpacioDrawer('interop')`,
    returnByValue: true
  });
  await new Promise(r => setTimeout(r, 600));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\3EH\\rea_spacio\\tests\\99_export_drawer_working.png', Buffer.from(shot.data, 'base64'));
  console.log('Saved C:\\3EH\\rea_spacio\\tests\\99_export_drawer_working.png');
  ws.close();
}

capture().catch(console.error);
