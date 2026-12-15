// T-038: "Send to Revit" unit tests (mock fetch port probe + response mapping)
// AND end-to-end local loopback fake Revit listener test (200 / 401 / 410 / 422 / 403).
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../web/vendor/clipper.js', import.meta.url), 'utf8'));

const { newProject } = await import('../web/js/model.js');
const { createBuilding } = await import('../web/js/building.js');
const { computeDesign } = await import('../web/js/metrics.js');
const { buildRevitHandoff, REVIT_HANDOFF_SCHEMA } = await import('../web/js/revit-handoff.js');
const {
  REVIT_PORTS,
  REVIT_MESSAGES,
  sanitizePairingCode,
  mapHandoffResponse,
  probeRevitListener,
  sendHandoffToRevit,
  localOriginWarning,
} = await import('../web/js/send-to-revit.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Pairing code sanitization & exact status-code message mapping
ok(sanitizePairingCode(' 12a-34b 5678 ') === '123456', 'sanitizePairingCode keeps digits only, max 6');
ok(mapHandoffResponse(200).message === REVIT_MESSAGES.SENT_OK, '200 -> Sent message');
ok(mapHandoffResponse(401).message === REVIT_MESSAGES.WRONG_CODE, '401 -> Wrong code');
ok(mapHandoffResponse(410).message === REVIT_MESSAGES.EXPIRED_CODE, '410 -> expired/used code');
ok(mapHandoffResponse(403).message === REVIT_MESSAGES.FORBIDDEN_ORIGIN, '403 -> origin not allowed');
ok(mapHandoffResponse(422, { error: 'Missing levels array' }).message === 'Missing levels array', '422 -> server error text');
ok(localOriginWarning({ hostname: '127.0.0.1', port: '8777', origin: 'http://127.0.0.1:8777' }) === '', 'port 8777 shows no warning');
ok(localOriginWarning({ hostname: '127.0.0.1', port: '9999', origin: 'http://127.0.0.1:9999' }).includes('8777'), 'non-8777 local port shows 8777 allowlist note');

// 2. Mock fetch port probe: skips dead ports and picks first answering port
{
  const seen = [];
  const mockFetch = async (url) => {
    seen.push(url);
    if (url.includes(':47112/rea/ping')) {
      return { ok: true, status: 200, json: async () => ({ app: 'B-Lab REA Import' }) };
    }
    throw new Error('ECONNREFUSED');
  };
  const pr = await probeRevitListener({ ports: REVIT_PORTS, timeoutMs: 200, fetchImpl: mockFetch });
  ok(pr.ok && pr.port === 47112 && seen.length === 3, `port probe stopped at first answering port 47112 (${seen.length} probes)`);

  const dead = await probeRevitListener({ ports: REVIT_PORTS, timeoutMs: 200, fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  ok(!dead.ok && dead.message === REVIT_MESSAGES.NOT_LISTENING, 'dead ports return NOT_LISTENING message');
}

// 3. End-to-end real loopback HTTP fake Revit listener answering 200 / 401 / 410 / 422
{
  const project = newProject('T038 Synthetic');
  project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
  const b = createBuilding([[15, 15], [50, 15], [50, 35], [15, 35]], { name: 'Tower A', use: 'residential', floors: 3, ftf: 3.2 });
  const D = computeDesign(project, { id: 'o1', name: 'Opt 1', masses: [b] });
  const handoff = buildRevitHandoff(project, D, { altName: 'Opt 1' });

  let usedCode = false;
  let lastBody = null;
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/rea/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, listener: 'fake-revit' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rea/handoff') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        const code = req.headers['x-rea-pairing-code'];
        if (code === '999999') {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Units must be metres' }));
          return;
        }
        if (code !== '123456') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'bad code' }));
          return;
        }
        if (usedCode) {
          res.writeHead(410, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'expired' }));
          return;
        }
        usedCode = true;
        lastBody = JSON.parse(raw);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404); res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    // Wrong code -> 401
    const r401 = await sendHandoffToRevit({ code: '000000', handoff, ports: [port] });
    ok(!r401.ok && r401.status === 401 && r401.message === REVIT_MESSAGES.WRONG_CODE, 'fake listener: 401 wrong code handled');

    // Validation error -> 422 server error text
    const r422 = await sendHandoffToRevit({ code: '999999', handoff, ports: [port] });
    ok(!r422.ok && r422.status === 422 && r422.message === 'Units must be metres', 'fake listener: 422 surfaces server error text');

    // Correct code -> 200 and posts exact schema
    const r200 = await sendHandoffToRevit({ code: '123456', handoff, ports: [port] });
    ok(r200.ok && r200.status === 200 && r200.message === REVIT_MESSAGES.SENT_OK, 'fake listener: 200 sends handoff cleanly');
    ok(lastBody && lastBody.schema === REVIT_HANDOFF_SCHEMA && lastBody.buildings.length === 1, 'fake listener received exact revit-handoff/1.0 payload');

    // Reusing code -> 410 expired
    const r410 = await sendHandoffToRevit({ code: '123456', handoff, ports: [port] });
    ok(!r410.ok && r410.status === 410 && r410.message === REVIT_MESSAGES.EXPIRED_CODE, 'fake listener: 410 expired/reused code handled');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

console.log(`t038-send-to-revit: ${checks} checks passed`);
