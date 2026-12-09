const http = require('http');

function getPages() {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9225/json/list', r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

async function test() {
  const pages = await getPages();
  const page = pages.find(p => p.url.includes('app.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 1;
  const cb = new Map();
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && cb.has(d.id)) { cb.get(d.id)(d.result); cb.delete(d.id); }
  };
  function evalCode(code, awaitPromise = false) {
    return new Promise(r => {
      const cur = id++;
      cb.set(cur, r);
      ws.send(JSON.stringify({ id: cur, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true, awaitPromise } }));
    });
  }

  const res = await evalCode(`
    (async () => {
      const exp = await import('./js/exports.js');
      const out = {};
      try {
        const ifc = exp.toIFC(window.S.project, window.S.D, window.alt?.()?.name);
        out.ifc = { ok: true, length: ifc.length, preview: ifc.slice(0, 100) };
      } catch (e) {
        out.ifc = { ok: false, error: e.message };
      }

      try {
        const bim = exp.toDotBIM(window.S.project, window.S.D);
        out.bim = { ok: true, length: bim.length };
      } catch (e) {
        out.bim = { ok: false, error: e.message };
      }

      try {
        const dxf = exp.toDXF3D(window.S.project, window.S.D);
        out.dxf = { ok: true, length: dxf.length };
      } catch (e) {
        out.dxf = { ok: false, error: e.message };
      }

      try {
        const xlsx = exp.toXLSX(window.S.project, window.S.D, window.alt?.()?.name);
        out.xlsx = { ok: true, byteLength: xlsx?.length || xlsx?.byteLength };
      } catch (e) {
        out.xlsx = { ok: false, error: e.message };
      }

      try {
        const obj = exp.toOBJ(window.S.project, window.S.D);
        out.obj = { ok: true, length: obj.length };
      } catch (e) {
        out.obj = { ok: false, error: e.message };
      }

      return out;
    })()
  `, true);

  console.log('Export Engines Test Output:', JSON.stringify(res.result?.value, null, 2));
  ws.close();
}

test().catch(console.error);
