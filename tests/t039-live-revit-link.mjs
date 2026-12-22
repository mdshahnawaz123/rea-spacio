// T-039: Live link to Revit — unit tests (mock fetch: port probe, status mapping, debounce,
// no-op suppression, single in-flight / newest wins, 401 & 3-failure termination, hidden-tab poll pause)
// AND end-to-end real loopback HTTP fake listener (pair -> session -> 202 updates -> /rea/status -> 401 stop).
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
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
  hashHandoff,
  mapHandoffResponse,
  formatLiveStatus,
  probeRevitListener,
  sendHandoffToRevit,
  RevitLiveLink,
} = await import('../web/js/send-to-revit.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Port probe + status-code messages + chip status formatter
{
  const tried = [];
  const pr = await probeRevitListener({
    ports: REVIT_PORTS,
    timeoutMs: 200,
    fetchImpl: async (url) => {
      tried.push(url);
      if (url.includes(':47111/rea/ping')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, app: 'B-Lab REA import', needs_code: true, live: true }) };
      }
      throw new Error('ECONNREFUSED');
    },
  });
  ok(pr.ok && pr.port === 47111 && pr.info?.live === true && tried.length === 2, 'port probe finds live B-Lab add-in on 47111');
  ok(mapHandoffResponse(202).ok === true, '202 mapped as ok');
  ok(mapHandoffResponse(401).message === REVIT_MESSAGES.WRONG_CODE, '401 message');
  ok(mapHandoffResponse(403).message === REVIT_MESSAGES.FORBIDDEN_ORIGIN, '403 message');
  ok(mapHandoffResponse(410).message === REVIT_MESSAGES.EXPIRED_CODE, '410 message');
  ok(mapHandoffResponse(422, { error: 'Bad floor height' }).message === 'Bad floor height', '422 surfaces error');

  ok(formatLiveStatus({ state: 'idle', received: 3, applied: 3 }, 3, false).text === 'Live · Revit up to date', 'idle + applied>=sent -> up to date');
  ok(formatLiveStatus({ state: 'idle', received: 3, applied: 2 }, 3, false).text === 'Live · updating Revit…', 'applied<sent -> updating');
  ok(formatLiveStatus({ state: 'updating', received: 3, applied: 2 }, 3, false).text === 'Live · updating Revit…', 'state=updating -> updating');
  ok(formatLiveStatus({ state: 'waiting', message: 'Switch back to Tower.rvt in Revit' }, 3, false).text.includes('Switch back to Tower.rvt'), 'waiting surfaces message');
  ok(formatLiveStatus({ state: 'error', message: 'Wall overlap' }, 3, false).tone === 'err', 'error tone=err');
}

// 2. Hash ignores generated_at timestamp so identical designs do not re-send
{
  const a = { schema: REVIT_HANDOFF_SCHEMA, generated_at: '2026-12-11T09:00:00Z', buildings: [{ floors: 4 }] };
  const b = { schema: REVIT_HANDOFF_SCHEMA, generated_at: '2026-12-11T09:05:00Z', buildings: [{ floors: 4 }] };
  const c = { schema: REVIT_HANDOFF_SCHEMA, generated_at: '2026-12-11T09:05:00Z', buildings: [{ floors: 5 }] };
  ok(hashHandoff(a) === hashHandoff(b), 'hash ignores volatile generated_at');
  ok(hashHandoff(a) !== hashHandoff(c), 'hash detects real geometry change');
}

// 3. Debounce (5 edits in quick succession -> 1 send) + no-op suppression
{
  let version = 1;
  const sentBodies = [];
  const link = new RevitLiveLink({
    debounceMs: 80,
    pollIntervalMs: 0,
    getHandoff: () => ({ schema: REVIT_HANDOFF_SCHEMA, generated_at: new Date().toISOString(), buildings: [{ floors: version }] }),
    fetchImpl: async (url, init) => {
      if (url.endsWith('/rea/status')) {
        return { ok: true, status: 200, json: async () => ({ state: 'idle', received: sentBodies.length + 1, applied: sentBodies.length + 1 }) };
      }
      sentBodies.push(JSON.parse(init.body));
      return { ok: true, status: 202, text: async () => JSON.stringify({ ok: true, received: sentBodies.length + 1 }) };
    },
  });
  link.startSession({
    baseUrl: 'http://127.0.0.1:47110',
    port: 47110,
    session: 'a'.repeat(64),
    initialHandoff: { schema: REVIT_HANDOFF_SCHEMA, generated_at: 't0', buildings: [{ floors: 1 }] },
    received: 1,
  });

  // 5 rapid edits within debounce window -> only final version (6) sent once
  for (let i = 2; i <= 6; i++) {
    version = i;
    link.notifyDesignChanged();
    await sleep(15);
  }
  await sleep(140);
  ok(sentBodies.length === 1 && sentBodies[0].buildings[0].floors === 6, `5 rapid edits debounced to 1 send with newest value (${sentBodies.length})`);

  // Trigger notifyDesignChanged with NO real geometry change (only new timestamp) -> 0 additional sends
  link.notifyDesignChanged();
  await sleep(140);
  ok(sentBodies.length === 1, 'unchanged JSON triggers 0 additional sends');
  link.stop();
}

// 4. Single request in flight + newest version wins
{
  let curFloors = 1;
  let active = 0;
  let maxConcurrent = 0;
  const sentFloors = [];
  let releaseFirst = null;

  const link = new RevitLiveLink({
    debounceMs: 10,
    pollIntervalMs: 0,
    getHandoff: () => ({ schema: REVIT_HANDOFF_SCHEMA, buildings: [{ floors: curFloors }] }),
    fetchImpl: async (url, init) => {
      if (url.endsWith('/rea/status')) {
        return { ok: true, status: 200, json: async () => ({ state: 'idle', received: 1, applied: 1 }) };
      }
      active += 1;
      if (active > maxConcurrent) maxConcurrent = active;
      const body = JSON.parse(init.body);
      sentFloors.push(body.buildings[0].floors);
      if (sentFloors.length === 1) {
        await new Promise((r) => { releaseFirst = r; });
      }
      active -= 1;
      return { ok: true, status: 202, text: async () => JSON.stringify({ ok: true, received: sentFloors.length + 1 }) };
    },
  });
  link.startSession({
    baseUrl: 'http://127.0.0.1:47110',
    port: 47110,
    session: 'b'.repeat(64),
    initialHandoff: { schema: REVIT_HANDOFF_SCHEMA, buildings: [{ floors: 1 }] },
    received: 1,
  });

  // Kick off request #1 (floors = 2), which blocks until releaseFirst()
  curFloors = 2;
  const p1 = link.sendNow();
  await sleep(20);
  ok(link.inFlight === true && sentFloors.length === 1, 'first update is in flight');

  // While #1 is in flight, send 3 newer versions (3, 4, 5) — only 5 should be posted after #1 finishes
  curFloors = 3; await link.sendNow();
  curFloors = 4; await link.sendNow();
  curFloors = 5; await link.sendNow();
  ok(maxConcurrent === 1, 'never more than 1 request in flight');

  releaseFirst();
  await p1;
  await sleep(30);
  ok(maxConcurrent === 1, 'concurrency stayed at 1 throughout queue drain');
  ok(sentFloors.length === 2 && sentFloors[0] === 2 && sentFloors[1] === 5, `newest version won: sent ${JSON.stringify(sentFloors)}`);
  link.stop();
}

// 5. 401 ends the link; 3 consecutive failures end the link; hidden tab pauses polling
{
  let endedCount = 0;
  let hidden = true;
  let statusHits = 0;
  const link = new RevitLiveLink({
    debounceMs: 10,
    pollIntervalMs: 0,
    isDocumentHidden: () => hidden,
    getHandoff: () => ({ schema: REVIT_HANDOFF_SCHEMA, buildings: [{ floors: 9 }] }),
    onEnded: () => { endedCount += 1; },
    fetchImpl: async (url) => {
      if (url.endsWith('/rea/status')) {
        statusHits += 1;
        return { ok: false, status: 401, json: async () => ({ error: 'expired' }) };
      }
      return { ok: false, status: 401, text: async () => JSON.stringify({ error: 'stopped' }) };
    },
  });
  link.startSession({ baseUrl: 'http://127.0.0.1:47110', port: 47110, session: 'c'.repeat(64), received: 1 });
  // Because hidden === true, initial pollStatus was skipped
  await link.pollStatus();
  ok(statusHits === 0 && link.isLinked(), 'polling paused while tab is hidden');

  // Unhide -> pollStatus hits 401 -> immediately ends link and forgets key
  hidden = false;
  await link.pollStatus();
  ok(!link.isLinked() && link.state === 'ended' && endedCount === 1, '401 ends link cleanly');
  ok(link.getChipState().text === REVIT_MESSAGES.LINK_ENDED, 'chip shows Revit link ended — pair again');

  // 3 consecutive network failures end the link
  let failEnds = 0;
  const link2 = new RevitLiveLink({
    debounceMs: 10,
    pollIntervalMs: 0,
    maxFailures: 3,
    isDocumentHidden: () => false,
    onEnded: () => { failEnds += 1; },
    fetchImpl: async () => { throw new Error('ECONNREFUSED'); },
  });
  link2.startSession({ baseUrl: 'http://127.0.0.1:47110', port: 47110, session: 'd'.repeat(64), received: 1 });
  // startSession already ran 1 failing pollStatus (consecutiveFailures = 1)
  await sleep(15);
  ok(link2.isLinked() && link2.consecutiveFailures === 1, '1 failure does not end link');
  await link2.pollStatus();
  ok(link2.isLinked() && link2.consecutiveFailures === 2, '2 failures do not end link');
  await link2.pollStatus();
  ok(!link2.isLinked() && link2.state === 'ended' && failEnds === 1, '3 consecutive failures end the link');
}

// 6. Real loopback fake listener: pair -> session -> 202 update -> /rea/status -> 401 after stop
{
  const project = newProject('T039 Live Synthetic');
  project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
  const b = createBuilding([[15, 15], [50, 15], [50, 35], [15, 35]], { name: 'Tower Live', use: 'residential', floors: 3, ftf: 3.2 });
  const makeHandoff = () => {
    const D = computeDesign(project, { id: 'o1', name: 'Opt Live', masses: [b] });
    return buildRevitHandoff(project, D, { altName: 'Opt Live' });
  };

  let activeSession = null;
  let received = 0;
  let applied = 0;
  let revitState = 'idle';
  const bodies = [];

  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/rea/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'B-Lab REA import', needs_code: true, live: true }));
      return;
    }
    if (req.method === 'GET' && req.url === '/rea/status') {
      if (!activeSession || req.headers['x-rea-session'] !== activeSession) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'session ended' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ state: revitState, received, applied, message: '', document: 'TowerLive.rvt' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rea/handoff') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        const sessHdr = req.headers['x-rea-session'];
        const codeHdr = req.headers['x-rea-pairing-code'];
        if (sessHdr) {
          if (!activeSession || sessHdr !== activeSession) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'session expired' }));
            return;
          }
          received += 1;
          bodies.push(JSON.parse(raw));
          applied = received;
          res.writeHead(202, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, received }));
          return;
        }
        if (codeHdr !== '654321') {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'wrong code' }));
          return;
        }
        activeSession = crypto.randomBytes(32).toString('hex');
        received = 1;
        applied = 1;
        bodies.push(JSON.parse(raw));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, live: true, session: activeSession, received }));
      });
      return;
    }
    res.writeHead(404); res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const initial = makeHandoff();
    const pair = await sendHandoffToRevit({ code: '654321', handoff: initial, ports: [port] });
    ok(pair.ok && pair.body?.live === true && /^[0-9a-f]{64}$/.test(pair.body?.session || ''), 'fake listener returned 64-hex session key');

    const live = new RevitLiveLink({
      getHandoff: makeHandoff,
      debounceMs: 60,
      pollIntervalMs: 0,
      isDocumentHidden: () => false,
    });
    live.startSession({
      baseUrl: pair.baseUrl,
      port: pair.port,
      session: pair.body.session,
      initialHandoff: initial,
      received: pair.body.received,
    });
    await sleep(30);
    ok(live.getChipState().text === 'Live · Revit up to date', 'after pair + status, chip says Live · Revit up to date');

    // Change storey height -> automatic debounced 202 update
    b.ftf = 3.8;
    live.notifyDesignChanged();
    for (let i = 0; i < 40 && received < 2; i++) await sleep(50);      // a busy computer may need longer than the 160 ms this used to allow
    ok(received === 2 && bodies.length === 2, `fake listener received second version (${received})`);
    ok(bodies[1].buildings[0].top_m > bodies[0].buildings[0].top_m && Math.abs(bodies[1].buildings[0].top_m - bodies[0].buildings[0].top_m - 1.2) < 0.05,
      `updated storey height reflected in second handoff (top_m ${bodies[0].buildings[0].top_m} -> ${bodies[1].buildings[0].top_m})`);

    await live.pollStatus();
    ok(live.getChipState().text === 'Live · Revit up to date', 'chip returns to Live · Revit up to date after update');

    // Simulate Revit stopping the link -> 401 -> session forgotten
    activeSession = null;
    await live.pollStatus();
    ok(!live.isLinked() && live.state === 'ended' && live.getChipState().text === REVIT_MESSAGES.LINK_ENDED, 'Revit stop (401) ends live link cleanly');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

console.log(`t039-live-revit-link: ${checks} checks passed`);
