const http = require('http');

function getPages() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9225/json/list', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function testExport() {
  const pages = await getPages();
  const page = pages.find(p => p.url.includes('app.html')) || pages[0];
  if (!page) throw new Error('No Chrome page found on port 9225');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let id = 1;
  const callbacks = new Map();
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && callbacks.has(data.id)) {
      callbacks.get(data.id)(data.result);
      callbacks.delete(data.id);
    }
    if (data.method === 'Runtime.exceptionThrown') {
      console.log('RUNTIME EXCEPTION:', JSON.stringify(data.params.exceptionDetails, null, 2));
    }
    if (data.method === 'Runtime.consoleAPICalled') {
      console.log('CONSOLE:', data.params.type, data.params.args?.map(a => a.value || a.description));
    }
  };

  function send(method, params = {}) {
    return new Promise(res => {
      const curId = id++;
      callbacks.set(curId, res);
      ws.send(JSON.stringify({ id: curId, method, params }));
    });
  }

  await send('Console.enable');
  await send('Runtime.enable');
  await send('Page.enable');

  console.log('Reloading page to load fresh app.js and app.html...');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 2500));

  const state = await send('Runtime.evaluate', {
    expression: `({
      hasIfcBtn: !!document.getElementById('btn-export-ifc'),
      hasDotbimBtn: !!document.getElementById('btn-export-dotbim'),
      hasDxfBtn: !!document.getElementById('btn-export-dxf'),
      hasXlsxBtn: !!document.getElementById('btn-export-xlsx'),
      hasObjBtn: !!document.getElementById('btn-export-obj'),
      has3dmBtn: !!document.getElementById('btn-export-3dm'),
      hasJsonBtn: !!document.getElementById('btn-export-json'),
      hasTopDownloadBtn: !!document.getElementById('btn-top-download'),
      hasS_D: !!window.S?.D,
      altName: window.alt?.()?.name,
      massesCount: window.masses?.()?.length
    })`,
    returnByValue: true
  });
  console.log('State after reload:', state.result?.value);

  console.log('\n--- Testing IFC Export execution ---');
  const resIfc = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-ifc');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resIfc:', resIfc.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing .bim Export execution ---');
  const resBim = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-dotbim');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resBim:', resBim.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing DXF Export execution ---');
  const resDxf = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-dxf');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resDxf:', resDxf.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing Excel Export execution ---');
  const resXlsx = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-xlsx');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resXlsx:', resXlsx.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing OBJ Export execution ---');
  const resObj = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-obj');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resObj:', resObj.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing JSON Export execution ---');
  const resJson = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-export-json');
        btn.click();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resJson:', resJson.result?.value);

  await new Promise(r => setTimeout(r, 800));

  console.log('\n--- Testing Top Bar Download button execution ---');
  const resTop = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        const btn = document.getElementById('btn-top-download');
        btn.click();
        return { ok: true, drawerDisplay: document.getElementById('drawer-interop')?.style.display };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });
  console.log('resTop:', resTop.result?.value);

  await new Promise(r => setTimeout(r, 1000));
  ws.close();
}

testExport().catch(console.error);
