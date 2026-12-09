const WebSocket = globalThis.WebSocket;
const http = require('http');

http.get('http://127.0.0.1:9225/json', res => {
  let b = ''; res.on('data', d => b += d);
  res.on('end', () => {
    const tabs = JSON.parse(b);
    const tab = tabs.find(t => t.type === 'page' && t.url.includes('8777')) || tabs[0];
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: {
          expression: `
            (() => {
              const get = id => {
                const el = document.getElementById(id);
                if (!el) return null;
                const r = el.getBoundingClientRect();
                const s = getComputedStyle(el);
                return {
                  id,
                  rect: { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) },
                  display: s.display,
                  position: s.position,
                  bg: s.backgroundColor || s.background,
                  color: s.color,
                  boxShadow: s.boxShadow,
                  borderRadius: s.borderRadius
                };
              };
              return JSON.stringify({
                viewport: { w: window.innerWidth, h: window.innerHeight },
                vpCanvas: get('vp'),
                topBar: get('spacio-top-bar'),
                dock: get('spacio-dock'),
                bottomDock: get('bottom-dock'),
                rightRibbon: get('right-ribbon'),
                welcomeModal: get('welcome-modal'),
                topTransform: get('top-transform-toolbar')
              }, null, 2);
            })()
          `
        }
      }));
    };
    ws.onmessage = e => {
      console.log('UI DIAGNOSTICS:\n', JSON.parse(e.data).result?.result?.value);
      process.exit(0);
    };
  });
});
