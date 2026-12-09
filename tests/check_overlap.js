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
          expression: `JSON.stringify({
            newAlt: document.getElementById('newAlt') ? document.getElementById('newAlt').getBoundingClientRect() : null,
            save: document.getElementById('save') ? document.getElementById('save').getBoundingClientRect() : null,
            alts: document.getElementById('alts') ? document.getElementById('alts').getBoundingClientRect() : null,
            topLeft: document.querySelector('.top-left-section').getBoundingClientRect(),
            topRight: document.querySelector('.top-right-section').getBoundingClientRect(),
            topBar: document.getElementById('spacio-top-bar').getBoundingClientRect()
          })`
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
