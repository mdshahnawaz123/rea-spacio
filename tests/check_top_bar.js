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
            const getR = id => {
              const el = document.getElementById(id);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display, vis: getComputedStyle(el).visibility };
            };
            return JSON.stringify({
              viewport: { w: window.innerWidth, h: window.innerHeight },
              topBar: getR('spacio-top-bar'),
              searchBox: getR('top-search-box'),
              viewModeBtn: getR('btn-view-mode'),
              avatar: getR('people'),
              alts: getR('alts'),
              quota: getR('quota-val'),
              welcome: getR('welcome-modal'),
              studio: getR('drawer-studio'),
              bottomDock: document.querySelector('.bottom-dock-container') ? (() => {
                const r = document.querySelector('.bottom-dock-container').getBoundingClientRect();
                return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
              })() : null
            });
          })()`
        }
      }));
    };
    ws.onmessage = e => {
      const msg = JSON.parse(e.data);
      if (msg.id === 1) {
        console.log('Result:\n', JSON.parse(msg.result.result.value));
        ws.close();
      }
    };
  });
});
