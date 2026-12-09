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
              openSpacioDrawer('analytics');
              const el = document.getElementById('drawer-analytics');
              const r = el?.getBoundingClientRect();
              const s = el ? getComputedStyle(el) : null;
              return JSON.stringify({
                styleDisplay: el?.style.display,
                computedDisplay: s?.display,
                computedVisibility: s?.visibility,
                computedOpacity: s?.opacity,
                zIndex: s?.zIndex,
                rect: r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null
              }, null, 2);
            })()
          `
        }
      }));
    };
    ws.onmessage = e => {
      console.log('DRAWER EVAL:\n', JSON.parse(e.data).result?.result?.value);
      process.exit(0);
    };
  });
});
