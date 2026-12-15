// T-040: "Live link to Revit" unit tests (mock fetch: probe order/timeouts, pair response mapping,
// crypto.getRandomValues 6-digit code, non-Windows detection, version check, credit charged ONLY after 200)
// AND real loopback HTTP fake REA for Revit add-in (ping / pair approve+decline+timeout+cancel / handoff / status).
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
  REA_REVIT_INSTALLER_URL,
  REA_REVIT_INFO_URL,
  REA_REVIT_LATEST_URL,
  generatePairCode,
  formatPairCode,
  isWindowsDesktop,
  isNewerVersion,
  mapPairResponse,
  probeRevitListener,
  requestRevitPair,
  pairAndGoLive,
  fetchLatestRevitVersion,
  RevitLiveLink,
} = await import('../web/js/send-to-revit.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

// 1. Constants & URLs match T-040 spec
ok(REA_REVIT_INSTALLER_URL === 'https://account.reaspacio.duckdns.org/downloads/rea-revit/REA-for-Revit-Setup.exe', 'exact installer URL');
ok(REA_REVIT_INFO_URL === 'https://account.reaspacio.duckdns.org/revit', 'exact info URL');
ok(REA_REVIT_LATEST_URL === 'https://account.reaspacio.duckdns.org/downloads/rea-revit/latest.json', 'exact latest.json URL');

// 2. generatePairCode uses crypto.getRandomValues (never Math.random) and formats as "482 913"
{
  let grvCalls = 0;
  let mathRandomCalled = false;
  const origRandom = Math.random;
  Math.random = () => { mathRandomCalled = true; return 0.5; };
  try {
    const code = generatePairCode({
      getRandomValues(arr) {
        grvCalls += 1;
        arr[0] = 482913;
        return arr;
      },
    });
    ok(grvCalls === 1 && !mathRandomCalled, 'generatePairCode uses crypto.getRandomValues and never Math.random');
    ok(code === '482913' && /^\d{6}$/.test(code), `generated 6-digit code (${code})`);
    ok(formatPairCode(code) === '482 913', 'formatPairCode formats with space');
  } finally {
    Math.random = origRandom;
  }
  const realCode = generatePairCode();
  ok(/^\d{6}$/.test(realCode), `real crypto.getRandomValues produces 6 digits (${realCode})`);
}

// 3. Platform detection (Windows desktop vs macOS / mobile / tablet) & semver check
ok(isWindowsDesktop({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }) === true, 'Windows desktop -> true');
ok(isWindowsDesktop({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)' }) === false, 'macOS -> false');
ok(isWindowsDesktop({ platform: 'iPhone', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' }) === false, 'iPhone -> false');
ok(isWindowsDesktop({ platform: 'Linux armv8l', userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile)' }) === false, 'Android -> false');
ok(isNewerVersion('1.1.0', '1.0.0') === true, '1.1.0 > 1.0.0');
ok(isNewerVersion('1.0.1', '1.0.0') === true, '1.0.1 > 1.0.0');
ok(isNewerVersion('1.0.0', '1.0.0') === false, '1.0.0 == 1.0.0');
ok(isNewerVersion('1.0.0', '1.2.0') === false, '1.0.0 < 1.2.0');

// 4. Probe order (47110..47113), timeout, and pair status-code messages
{
  const tried = [];
  const pr = await probeRevitListener({
    ports: REVIT_PORTS,
    timeoutMs: 80,
    fetchImpl: async (url, init) => {
      tried.push(url);
      if (url.includes(':47110/')) {
        // Simulate hang that respects abort timeout
        return await new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
        });
      }
      if (url.includes(':47111/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, app: 'REA for Revit', version: '1.0.0', live: true, paired: false, needs_code: false, document: 'Tower A' }),
        };
      }
      throw new Error('ECONNREFUSED');
    },
  });
  ok(pr.ok && pr.port === 47111 && tried.length === 2, 'probe aborts hung 47110 on timeout and picks 47111');
  ok(pr.info?.document === 'Tower A' && pr.info?.version === '1.0.0', 'probe parses document and version');

  ok(mapPairResponse(200).ok === true, '200 ok');
  ok(mapPairResponse(403).message.toLowerCase().includes('declined in revit'), '403 -> declined in Revit');
  ok(mapPairResponse(408).message.toLowerCase().includes('no answer in revit'), '408 -> no answer in Revit');
  ok(mapPairResponse(409).message.toLowerCase().includes('already asking'), '409 -> Revit is already asking');
  ok(mapPairResponse(429).message.toLowerCase().includes('10 minutes'), '429 -> paused for 10 minutes');
  ok(mapPairResponse(422, { error: 'Empty buildings list' }).message === 'Empty buildings list', '422 -> scheme error');

  const latest = await fetchLatestRevitVersion({
    fetchImpl: async () => ({ ok: true, json: async () => ({ version: '1.2.0' }) }),
  });
  ok(latest === '1.2.0', 'fetchLatestRevitVersion reads version');
}

// 5. Credit charged ONLY AFTER 200 from Revit (declined / timeout / busy / paused / cancel charge 0)
{
  for (const status of [403, 408, 409, 429, 422]) {
    let credits = 0;
    const res = await pairAndGoLive({
      baseUrl: 'http://127.0.0.1:47110',
      port: 47110,
      code: '123456',
      handoff: { schema: REVIT_HANDOFF_SCHEMA },
      useCredit: async () => { credits += 1; return true; },
      fetchImpl: async () => ({ ok: false, status, text: async () => JSON.stringify({ error: 'err' }) }),
    });
    ok(!res.ok && res.status === status && credits === 0, `HTTP ${status} charges 0 credits`);
  }

  // Cancel before answer charges 0 credits
  let cancelCredits = 0;
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const cancelRes = await pairAndGoLive({
    baseUrl: 'http://127.0.0.1:47110',
    port: 47110,
    code: '123456',
    handoff: { schema: REVIT_HANDOFF_SCHEMA },
    signal: ac.signal,
    useCredit: async () => { cancelCredits += 1; return true; },
    fetchImpl: async (_url, init) => new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
    }),
  });
  ok(!cancelRes.ok && cancelRes.aborted === true && cancelCredits === 0, 'cancelled pair charges 0 credits');

  // Zero-credit account blocked BEFORE calling /rea/pair (0 fetches, 0 charges)
  let blockedFetches = 0;
  let blockedCharges = 0;
  const blockedRes = await pairAndGoLive({
    baseUrl: 'http://127.0.0.1:47110',
    port: 47110,
    code: '482913',
    handoff: { schema: REVIT_HANDOFF_SCHEMA, buildings: [] },
    canUseCredit: async () => false,
    useCredit: async () => { blockedCharges += 1; return true; },
    fetchImpl: async () => { blockedFetches += 1; return { ok: true, status: 200, text: async () => '{}' }; },
  });
  ok(!blockedRes.ok && blockedRes.status === 402 && blockedRes.creditDenied === true && blockedFetches === 0 && blockedCharges === 0,
    'canUseCredit=false blocks before POST /rea/pair (0 fetches, 0 charges)');

  // Approved 200 charges exactly 1 credit and starts liveLink
  let okCredits = 0;
  const live = new RevitLiveLink({ pollIntervalMs: 0, isDocumentHidden: () => true });
  const okRes = await pairAndGoLive({
    baseUrl: 'http://127.0.0.1:47110',
    port: 47110,
    code: '482913',
    handoff: { schema: REVIT_HANDOFF_SCHEMA, buildings: [] },
    liveLink: live,
    useCredit: async () => { okCredits += 1; return true; },
    fetchImpl: async (_url, init) => {
      assert.equal(init.headers['X-REA-Pair-Code'], '482913');
      return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, session: 'e'.repeat(64), received: 1 }) };
    },
  });
  ok(okRes.ok && okCredits === 1 && live.isLinked(), 'approved 200 charges 1 credit and starts live session');
  live.stop();
}

// 6. Real loopback HTTP fake REA for Revit add-in (approve, decline, timeout, live update)
{
  const project = newProject('T040 Synthetic');
  project.site.plot = [[0, 0], [80, 0], [80, 60], [0, 60]];
  const b = createBuilding([[15, 15], [50, 15], [50, 35], [15, 35]], { name: 'Tower 040', use: 'residential', floors: 3, ftf: 3.2 });
  const makeHandoff = () => buildRevitHandoff(project, computeDesign(project, { id: 'o1', name: 'Opt 1', masses: [b] }), { altName: 'Opt 1' });

  let mode = 'decline'; // 'decline' | 'timeout' | 'approve'
  let activeSession = null;
  let received = 0;
  let applied = 0;
  let lastPairCode = null;

  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/rea/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'REA for Revit', version: '1.0.0', live: true, paired: !!activeSession, needs_code: false, document: 'Tower040.rvt' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rea/pair') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        lastPairCode = req.headers['x-rea-pair-code'];
        if (mode === 'decline') {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'declined in Revit' }));
          return;
        }
        if (mode === 'timeout') {
          res.writeHead(408, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'no answer in Revit' }));
          return;
        }
        activeSession = crypto.randomBytes(32).toString('hex');
        received = 1;
        applied = 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, session: activeSession, received }));
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/rea/handoff') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        if (!activeSession || req.headers['x-rea-session'] !== activeSession) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'ended' }));
          return;
        }
        received += 1;
        applied = received;
        res.writeHead(202, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, received }));
      });
      return;
    }
    if (req.method === 'GET' && req.url === '/rea/status') {
      if (!activeSession || req.headers['x-rea-session'] !== activeSession) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'ended' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ state: 'idle', received, applied, message: '', document: 'Tower040.rvt' }));
      return;
    }
    res.writeHead(404); res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    let credits = 0;
    const useCredit = async () => { credits += 1; return true; };

    // Decline -> 403, 0 credits
    mode = 'decline';
    const dRes = await pairAndGoLive({ baseUrl, port, code: '111222', handoff: makeHandoff(), useCredit });
    ok(!dRes.ok && dRes.status === 403 && credits === 0 && lastPairCode === '111222', 'fake add-in decline -> 403, 0 credits');

    // Timeout -> 408, 0 credits
    mode = 'timeout';
    const tRes = await pairAndGoLive({ baseUrl, port, code: '333444', handoff: makeHandoff(), useCredit });
    ok(!tRes.ok && tRes.status === 408 && credits === 0, 'fake add-in timeout -> 408, 0 credits');

    // Approve -> 200, 1 credit, live updates do not charge more credits
    mode = 'approve';
    const live = new RevitLiveLink({ getHandoff: makeHandoff, debounceMs: 50, pollIntervalMs: 0, isDocumentHidden: () => false });
    const aRes = await pairAndGoLive({ baseUrl, port, code: '555666', handoff: makeHandoff(), liveLink: live, useCredit });
    ok(aRes.ok && credits === 1 && live.isLinked() && lastPairCode === '555666', 'fake add-in approve -> 200, 1 credit, linked');

    b.ftf = 3.9;
    live.notifyDesignChanged();
    await sleep(160);
    await live.pollStatus();
    ok(received === 2 && credits === 1 && live.getChipState().text === 'Live · Revit up to date', 'live update reached fake add-in with 0 extra credits');
    live.stop();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

console.log(`t040-live-link-install-approve: ${checks} checks passed`);
