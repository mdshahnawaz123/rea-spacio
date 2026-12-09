const http = require('http');

http.get('http://127.0.0.1:9225/json', res => {
  let b = ''; res.on('data', d => b += d);
  res.on('end', () => {
    const tabs = JSON.parse(b);
    const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
    const ws = new (globalThis.WebSocket)(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: {
          expression: `(() => {
            const leftEl = document.querySelector('.top-left-section');
            const rightEl = document.querySelector('.top-right-section');
            const mapEl = el => ({ tag: el.tagName, id: el.id, cls: el.className, w: Math.round(el.getBoundingClientRect().width) });
            return JSON.stringify({
              left: Array.from(leftEl.children).map(mapEl),
              right: Array.from(rightEl.children).map(mapEl)
            });
          })()`
        }
      }));
    };
    ws.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.id === 1) {
        console.log(JSON.parse(msg.result.result.value));
        ws.close();
      }
    };
  });
});
