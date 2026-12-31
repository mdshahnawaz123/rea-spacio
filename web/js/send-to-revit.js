// T-038 + T-039: "Send to Revit" & Live Link to the REA for Revit loopback listener.
// Plain fetch only (no new libraries, no CDN); loopback 127.0.0.1:47110-47113.
// Pairing uses one credit (useCredit); live updates keep the session key strictly in memory (never localStorage/server/logs).
import { buildRevitHandoff } from './revit-handoff.js';
import { isConfidential } from './confidential.js';

export const REVIT_PORTS = Object.freeze([47110, 47111, 47112, 47113]);

export const DEFAULT_SYNC_CATEGORIES = Object.freeze({
  walls: true,
  floors: true,
  cores: true,
  rooms: true,
  facade: true,
});

/**
 * Filter a revit-handoff/1.0 payload by selected sync categories without mutating the source object.
 * Levels and structural grids are always preserved.
 */
export function filterHandoffForSync(handoff, syncOptions = DEFAULT_SYNC_CATEGORIES) {
  if (!handoff || typeof handoff !== 'object') return handoff;
  const opts = { ...DEFAULT_SYNC_CATEGORIES, ...(syncOptions || {}) };
  if (opts.walls && opts.floors && opts.cores && opts.rooms && opts.facade) {
    return handoff;
  }
  const buildings = Array.isArray(handoff.buildings)
    ? handoff.buildings.map((b) => ({
        ...b,
        levels: Array.isArray(b.levels)
          ? b.levels.map((lv) => ({
              ...lv,
              floor_outlines: opts.floors ? lv.floor_outlines : [],
              exterior_walls: opts.walls ? lv.exterior_walls : [],
              cores: opts.cores ? lv.cores : [],
              corridors: opts.cores ? lv.corridors : [],
              units: opts.rooms ? lv.units : [],
              openings: opts.facade ? lv.openings : [],
            }))
          : b.levels,
      }))
    : handoff.buildings;
  return {
    ...handoff,
    sync_categories: opts,
    buildings,
  };
}

export const REA_REVIT_INSTALLER_URL = 'https://account.reaspacio.duckdns.org/downloads/rea-revit/REA-for-Revit-Setup.exe';
export const REA_REVIT_INFO_URL = 'https://account.reaspacio.duckdns.org/revit';
export const REA_REVIT_LATEST_URL = 'https://account.reaspacio.duckdns.org/downloads/rea-revit/latest.json';

export const REVIT_MESSAGES = Object.freeze({
  NOT_LISTENING: 'Revit is not listening. Open Revit, press REA Import › Start link, and try again.',
  SENT_OK: 'Sent. Review the options in Revit and press Build.',
  WRONG_CODE: 'Wrong code.',
  EXPIRED_CODE: 'That code was used or has expired; press New code in Revit.',
  FORBIDDEN_ORIGIN: 'This page is not allowed to send to Revit.',
  INVALID_CODE: 'Enter the 6-digit pairing code shown in Revit.',
  LINK_ENDED: 'Revit link ended — pair again',
  LIVE_LINKED: 'Live with Revit',
  UP_TO_DATE: 'Live · Revit up to date',
  UPDATING: 'Live · updating Revit…',
  PAIR_DECLINED: 'Declined in Revit.',
  PAIR_TIMEOUT: 'No answer in Revit.',
  PAIR_BUSY: 'Revit is already asking.',
  PAIR_PAUSED: 'Paused for 10 minutes after three declined requests.',
  NON_WINDOWS: 'REA for Revit needs Windows with Revit 2022–2027.',
});

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function sanitizePairingCode(raw) {
  return String(raw ?? '').replace(/\D+/g, '').slice(0, 6);
}

/**
 * T-040: Generate a cryptographically random 6-digit pairing code using crypto.getRandomValues (never Math.random).
 */
export function generatePairCode(cryptoObj = globalThis.crypto) {
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure random generator (crypto.getRandomValues) is required');
  }
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / 1000000) * 1000000;
  let val = 0;
  do {
    cryptoObj.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return String(val % 1000000).padStart(6, '0');
}

export function formatPairCode(code) {
  const c = sanitizePairingCode(code).padStart(6, '0');
  return `${c.slice(0, 3)} ${c.slice(3, 6)}`;
}

/**
 * Detect whether the user is on a Windows desktop browser (not mobile/tablet/macOS/Linux).
 */
export function isWindowsDesktop(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return true;
  const ua = String(nav.userAgent || '');
  const plat = String(nav.userAgentData?.platform || nav.platform || '');
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return false;
  if (nav.userAgentData && nav.userAgentData.mobile === true) return false;
  return /Win/i.test(plat) || /Windows NT/i.test(ua);
}

/**
 * Compare dotted semantic versions (e.g. "1.1.0" > "1.0.2").
 */
export function isNewerVersion(latest, current) {
  if (!latest || !current) return false;
  const a = String(latest).trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(current).trim().replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av !== bv) return av > bv;
  }
  return false;
}

export function mapPairResponse(status, body = null) {
  if (status === 200) return { ok: true, status: 200, message: 'Connected to Revit.' };
  if (status === 403) return { ok: false, status: 403, message: REVIT_MESSAGES.PAIR_DECLINED };
  if (status === 408) return { ok: false, status: 408, message: REVIT_MESSAGES.PAIR_TIMEOUT };
  if (status === 409) return { ok: false, status: 409, message: REVIT_MESSAGES.PAIR_BUSY };
  if (status === 429) return { ok: false, status: 429, message: REVIT_MESSAGES.PAIR_PAUSED };
  if (status === 422) {
    const errMsg = (body && typeof body === 'object' && body.error) ? String(body.error) : 'Revit rejected the scheme (422).';
    return { ok: false, status: 422, message: errMsg };
  }
  const fallback = (body && typeof body === 'object' && body.error) ? String(body.error) : `Unexpected response from Revit (HTTP ${status}).`;
  return { ok: false, status, message: fallback };
}

/**
 * Fetch the public latest.json for REA for Revit (best-effort; never throws).
 */
export async function fetchLatestRevitVersion({
  url = REA_REVIT_LATEST_URL,
  timeoutMs = 2500,
  fetchImpl = globalThis.fetch,
} = {}) {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, { method: 'GET', signal: ac ? ac.signal : undefined });
    if (timer) clearTimeout(timer);
    if (!res || !res.ok) return null;
    const data = await res.json();
    return (data && typeof data.version === 'string' && data.version.trim()) ? data.version.trim() : null;
  } catch {
    if (timer) clearTimeout(timer);
    return null;
  }
}

/**
 * POST /rea/pair with X-REA-Pair-Code and wait up to 90 s for the user to press Allow in Revit.
 */
export async function requestRevitPair({
  baseUrl,
  code,
  handoff,
  timeoutMs = 90000,
  signal = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanCode = sanitizePairingCode(code);
  if (cleanCode.length !== 6) {
    return { ok: false, status: 0, message: REVIT_MESSAGES.INVALID_CODE };
  }
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let userCancelled = false;

  const onExternalAbort = () => {
    userCancelled = true;
    ac?.abort();
  };
  if (signal) {
    if (signal.aborted) {
      return { ok: false, status: 0, aborted: true, message: 'Cancelled.' };
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = ac && timeoutMs > 0 ? setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs) : null;

  try {
    const res = await fetchImpl(`${baseUrl}/rea/pair`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-REA-Pair-Code': cleanCode,
      },
      body: JSON.stringify(handoff),
      signal: ac ? ac.signal : undefined,
    });
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
    let parsed = null;
    try {
      const txt = await res.text();
      parsed = txt ? JSON.parse(txt) : null;
    } catch { /* non-JSON body */ }
    const mapped = mapPairResponse(res.status, parsed);
    return { ...mapped, body: parsed };
  } catch {
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
    if (userCancelled) return { ok: false, status: 0, aborted: true, message: 'Cancelled.' };
    if (timedOut) return { ok: false, status: 408, message: REVIT_MESSAGES.PAIR_TIMEOUT };
    return { ok: false, status: 0, message: REVIT_MESSAGES.NOT_LISTENING };
  }
}

/**
 * T-040: Pre-check canUseCredit before pairing, pair via /rea/pair, charge credit ONLY AFTER Revit returns 200
 * with a session key, and start live sync.
 */
export async function pairAndGoLive({
  baseUrl,
  port,
  code,
  handoff,
  liveLink = null,
  canUseCredit = async () => true,
  useCredit = async () => true,
  timeoutMs = 90000,
  signal = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  // Pre-check credit availability before sending the scheme to Revit (never charges here)
  const canRun = await canUseCredit('export revit');
  if (!canRun) {
    return { ok: false, status: 402, creditDenied: true, message: 'Credit required to go live with Revit.' };
  }
  const res = await requestRevitPair({ baseUrl, code, handoff, timeoutMs, signal, fetchImpl });
  if (!res.ok) return res;
  const sess = res.body && typeof res.body.session === 'string' ? res.body.session : '';
  if (!sess) {
    return { ok: false, status: res.status, message: 'Revit did not return a live session key.' };
  }
  // Charge credit ONLY AFTER Revit approved (200), so declined/unanswered/cancelled links cost nothing
  const allowed = await useCredit('export revit');
  if (!allowed) {
    return { ok: false, status: 402, creditDenied: true, message: 'Credit required to go live with Revit.' };
  }
  if (liveLink) {
    liveLink.startSession({
      baseUrl,
      port,
      session: sess,
      initialHandoff: handoff,
      received: res.body?.received || 1,
    });
  }
  return { ok: true, status: 200, message: res.message, received: res.body?.received || 1 };
}

/**
 * Deterministic content hash of a Revit handoff payload (ignores volatile `generated_at` timestamp).
 */
export function hashHandoff(handoff) {
  if (!handoff || typeof handoff !== 'object') return '';
  const { generated_at: _ts, ...stable } = handoff;
  const str = JSON.stringify(stable);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function mapHandoffResponse(status, body = null) {
  if (status === 200 || status === 202) return { ok: true, status, message: REVIT_MESSAGES.SENT_OK };
  if (status === 401) return { ok: false, status, message: REVIT_MESSAGES.WRONG_CODE };
  if (status === 410) return { ok: false, status, message: REVIT_MESSAGES.EXPIRED_CODE };
  if (status === 403) return { ok: false, status, message: REVIT_MESSAGES.FORBIDDEN_ORIGIN };
  if (status === 422) {
    const errMsg = (body && typeof body === 'object' && body.error) ? String(body.error) : 'Revit rejected the handoff payload (422).';
    return { ok: false, status, message: errMsg };
  }
  const fallback = (body && typeof body === 'object' && body.error) ? String(body.error) : `Unexpected response from Revit (HTTP ${status}).`;
  return { ok: false, status, message: fallback };
}

/**
 * Format the top-bar status chip text and tone from the latest /rea/status payload.
 */
export function formatLiveStatus(statusObj, sentVersion = 1, inFlight = false) {
  if (statusObj && (statusObj.state === 'waiting' || statusObj.state === 'error')) {
    const msg = String(statusObj.message || '').trim()
      || (statusObj.state === 'waiting' ? 'Waiting in Revit…' : 'Revit reported an error');
    return { text: `Live · ${msg}`, tone: statusObj.state === 'error' ? 'err' : 'warn' };
  }
  if (!inFlight && statusObj && statusObj.state === 'idle' && Number(statusObj.applied ?? 0) >= sentVersion) {
    return { text: REVIT_MESSAGES.UP_TO_DATE, tone: 'ok' };
  }
  if (inFlight || (statusObj && (statusObj.state === 'updating' || Number(statusObj.applied ?? 0) < sentVersion))) {
    return { text: REVIT_MESSAGES.UPDATING, tone: 'busy' };
  }
  return { text: REVIT_MESSAGES.LIVE_LINKED, tone: 'ok' };
}

/**
 * Probe loopback ports 47110..47113 for a running REA for Revit listener (1 s timeout each, first answer wins).
 */
export async function probeRevitListener({
  ports = REVIT_PORTS,
  timeoutMs = 1000,
  fetchImpl = globalThis.fetch,
} = {}) {
  for (const port of ports) {
    const url = `http://127.0.0.1:${port}/rea/ping`;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        signal: ac ? ac.signal : undefined,
      });
      if (timer) clearTimeout(timer);
      if (res && res.ok) {
        let info = null;
        try { info = await res.json(); } catch { /* plain text ok */ }
        return { ok: true, port, baseUrl: `http://127.0.0.1:${port}`, info };
      }
    } catch {
      if (timer) clearTimeout(timer);
    }
  }
  return { ok: false, port: null, baseUrl: null, message: REVIT_MESSAGES.NOT_LISTENING };
}

/**
 * Probe Revit and POST the initial handoff payload with X-REA-Pairing-Code.
 */
export async function sendHandoffToRevit({
  code,
  handoff,
  ports = REVIT_PORTS,
  timeoutMs = 1000,
  postTimeoutMs = 10000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanCode = sanitizePairingCode(code);
  if (cleanCode.length !== 6) {
    return { ok: false, status: 0, port: null, baseUrl: null, message: REVIT_MESSAGES.INVALID_CODE };
  }

  const probe = await probeRevitListener({ ports, timeoutMs, fetchImpl });
  if (!probe.ok) {
    return { ok: false, status: 0, port: null, baseUrl: null, message: REVIT_MESSAGES.NOT_LISTENING };
  }

  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), postTimeoutMs) : null;
  try {
    const res = await fetchImpl(`${probe.baseUrl}/rea/handoff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-REA-Pairing-Code': cleanCode,
      },
      body: JSON.stringify(handoff),
      signal: ac ? ac.signal : undefined,
    });
    if (timer) clearTimeout(timer);
    let parsed = null;
    try {
      const txt = await res.text();
      parsed = txt ? JSON.parse(txt) : null;
    } catch { /* non-JSON body */ }
    const mapped = mapHandoffResponse(res.status, parsed);
    return { ...mapped, port: probe.port, baseUrl: probe.baseUrl, body: parsed, pingInfo: probe.info };
  } catch {
    if (timer) clearTimeout(timer);
    return { ok: false, status: 0, port: probe.port, baseUrl: probe.baseUrl, message: REVIT_MESSAGES.NOT_LISTENING };
  }
}

/**
 * T-039: In-memory live Revit session controller.
 * - Keeps `session` strictly in a private field (never localStorage, never server, never console logs).
 * - Debounces edits (1.5 s default), skips unchanged JSON via hash, keeps at most 1 POST in flight (newest wins).
 * - Polls GET /rea/status every 3 s while linked and pauses while tab is hidden.
 * - Ends on 401 or after 3 consecutive failed requests.
 */
export class RevitLiveLink {
  #session = null;
  #debounceTimer = null;
  #pollTimer = null;
  #visHandler = null;

  constructor({
    getHandoff = () => null,
    debounceMs = 1500,
    pollIntervalMs = 3000,
    maxFailures = 3,
    postTimeoutMs = 10000,
    statusTimeoutMs = 3000,
    fetchImpl = (...args) => globalThis.fetch(...args),
    isDocumentHidden = () => (typeof document !== 'undefined' && !!document.hidden),
    onChange = () => {},
    onEnded = () => {},
    onRevitChanges = () => {},
  } = {}) {
    this.getHandoff = getHandoff;
    this.onRevitChanges = onRevitChanges;
    this.lastRevitChangeCount = 0;
    this.debounceMs = debounceMs;
    this.pollIntervalMs = pollIntervalMs;
    this.maxFailures = maxFailures;
    this.postTimeoutMs = postTimeoutMs;
    this.statusTimeoutMs = statusTimeoutMs;
    this.fetchImpl = fetchImpl;
    this.isDocumentHidden = isDocumentHidden;
    this.onChange = onChange;
    this.onEnded = onEnded;

    this.state = 'disconnected'; // 'disconnected' | 'linked' | 'ended'
    this.baseUrl = null;
    this.port = null;
    this.sentVersion = 0;
    this.lastSentHash = null;
    this.inFlight = false;
    this.pendingPayload = null;
    this.pendingHash = null;
    this.consecutiveFailures = 0;
    this.lastStatus = null;
    this.endReason = '';
    this.paused = false;
    this.hasPendingWhilePaused = false;
    this.syncOptions = { ...DEFAULT_SYNC_CATEGORIES };
  }

  setPaused(flag) {
    const next = !!flag;
    if (this.paused === next) return;
    this.paused = next;
    if (next) {
      if (this.#debounceTimer) {
        clearTimeout(this.#debounceTimer);
        this.#debounceTimer = null;
        this.hasPendingWhilePaused = true;
      }
      this.onChange(this.getChipState());
      return;
    }
    const shouldFlush = this.hasPendingWhilePaused;
    this.hasPendingWhilePaused = false;
    this.onChange(this.getChipState());
    if (shouldFlush && this.isLinked()) {
      void this.sendNow({ force: false });
    }
  }

  setSyncOptions(partial) {
    this.syncOptions = { ...this.syncOptions, ...(partial || {}) };
    this.onChange(this.getChipState());
    if (this.isLinked()) {
      if (this.paused) {
        this.hasPendingWhilePaused = true;
        this.onChange(this.getChipState());
      } else {
        this.notifyDesignChanged();
      }
    }
  }

  isLinked() {
    return this.state === 'linked' && !!this.#session;
  }

  getChipState() {
    if (this.state === 'ended') {
      return {
        state: 'ended',
        text: this.endReason || REVIT_MESSAGES.LINK_ENDED,
        tone: 'err',
        port: this.port,
        sentVersion: this.sentVersion,
        lastStatus: this.lastStatus,
        paused: false,
        syncOptions: { ...this.syncOptions },
      };
    }
    if (!this.isLinked()) {
      return {
        state: 'disconnected',
        text: '',
        tone: 'idle',
        port: null,
        sentVersion: 0,
        lastStatus: null,
        paused: false,
        syncOptions: { ...this.syncOptions },
      };
    }
    if (this.paused) {
      return {
        state: 'linked',
        text: this.hasPendingWhilePaused ? 'Live · paused (unsent changes)' : 'Live · paused',
        tone: 'warn',
        port: this.port,
        sentVersion: this.sentVersion,
        lastStatus: this.lastStatus,
        paused: true,
        syncOptions: { ...this.syncOptions },
      };
    }
    const fmt = formatLiveStatus(this.lastStatus, this.sentVersion, this.inFlight);
    return {
      state: 'linked',
      text: fmt.text,
      tone: fmt.tone,
      port: this.port,
      sentVersion: this.sentVersion,
      lastStatus: this.lastStatus,
      paused: false,
      syncOptions: { ...this.syncOptions },
    };
  }

  startSession({ baseUrl, port, session, initialHandoff = null, received = 1 }) {
    if (!session || !baseUrl) throw new Error('session and baseUrl are required');
    this.#clearTimers();
    this.#session = String(session);
    this.baseUrl = baseUrl;
    this.port = port ?? null;
    this.state = 'linked';
    this.sentVersion = Math.max(1, Number(received) || 1);
    this.lastSentHash = initialHandoff ? hashHandoff(initialHandoff) : null;
    this.inFlight = false;
    this.pendingPayload = null;
    this.pendingHash = null;
    this.consecutiveFailures = 0;
    this.lastStatus = null;
    this.endReason = '';

    this.#startPolling();
    this.onChange(this.getChipState());
    // Trigger an initial status check shortly after pairing
    void this.pollStatus();
  }

  notifyDesignChanged() {
    if (!this.isLinked()) return;
    if (this.paused) {
      this.hasPendingWhilePaused = true;
      this.onChange(this.getChipState());
      return;
    }
    if (this.#debounceTimer) clearTimeout(this.#debounceTimer);
    this.#debounceTimer = setTimeout(() => {
      this.#debounceTimer = null;
      void this.#flushChange({ force: false });
    }, this.debounceMs);
  }

  async sendNow({ force = false } = {}) {
    if (!this.isLinked()) return { ok: false, reason: 'not_linked' };
    if (this.#debounceTimer) {
      clearTimeout(this.#debounceTimer);
      this.#debounceTimer = null;
    }
    this.hasPendingWhilePaused = false;
    return this.#flushChange({ force });
  }

  async #flushChange({ force = false } = {}) {
    if (!this.isLinked()) return { ok: false, reason: 'not_linked' };
    const rawHandoff = this.getHandoff();
    if (!rawHandoff) return { ok: false, reason: 'no_handoff' };
    const handoff = filterHandoffForSync(rawHandoff, this.syncOptions);
    const h = hashHandoff(handoff);
    if (!force && h && h === this.lastSentHash && !this.inFlight) {
      return { ok: true, skipped: true };
    }
    if (this.inFlight) {
      // Queue newest payload; overwrite any older unposted payload
      this.pendingPayload = handoff;
      this.pendingHash = h;
      return { ok: true, queued: true };
    }
    return this.#postUpdate(handoff, h);
  }

  async #postUpdate(handoff, h) {
    if (!this.isLinked()) return { ok: false, reason: 'not_linked' };
    const sessionKey = this.#session;
    const url = `${this.baseUrl}/rea/handoff`;
    this.inFlight = true;
    this.onChange(this.getChipState());

    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), this.postTimeoutMs) : null;
    let result = { ok: false, status: 0 };

    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-REA-Session': sessionKey,
        },
        body: JSON.stringify(handoff),
        signal: ac ? ac.signal : undefined,
      });
      if (timer) clearTimeout(timer);

      if (res.status === 401) {
        this.inFlight = false;
        this.endLink(REVIT_MESSAGES.LINK_ENDED);
        return { ok: false, status: 401, ended: true };
      }

      let parsed = null;
      try {
        const txt = await res.text();
        parsed = txt ? JSON.parse(txt) : null;
      } catch { /* ignore */ }

      if (res.status === 200 || res.status === 202) {
        this.consecutiveFailures = 0;
        this.lastSentHash = h;
        const rec = Number(parsed?.received);
        this.sentVersion = Number.isFinite(rec) && rec > this.sentVersion ? rec : this.sentVersion + 1;
        result = { ok: true, status: res.status, received: this.sentVersion, body: parsed };
      } else {
        this.#recordFailure();
        result = { ok: false, status: res.status, body: parsed };
      }
    } catch {
      if (timer) clearTimeout(timer);
      this.#recordFailure();
      result = { ok: false, status: 0 };
    }

    this.inFlight = false;
    this.onChange(this.getChipState());

    // If a newer change arrived while this request was in flight, send it immediately
    if (this.isLinked() && this.pendingPayload) {
      const nextPayload = this.pendingPayload;
      const nextHash = this.pendingHash;
      this.pendingPayload = null;
      this.pendingHash = null;
      if (nextHash !== this.lastSentHash) {
        return this.#postUpdate(nextPayload, nextHash);
      }
    }
    return result;
  }

  /** How many changes made in Revit are waiting (from the last /rea/status). */
  get revitChangeCount() {
    return Number(this.lastStatus?.changes) || 0;
  }

  /** Revit → REA Spacio: the changes made in Revit to REA elements (GET /rea/changes). */
  async fetchRevitChanges() {
    if (!this.isLinked()) return { ok: false, changes: [], message: 'Go live with Revit first.' };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/rea/changes`, { method: 'GET', headers: { 'X-REA-Session': this.#session } });
      if (res.status === 401) { this.endLink(REVIT_MESSAGES.LINK_ENDED); return { ok: false, changes: [], message: REVIT_MESSAGES.LINK_ENDED }; }
      if (!res.ok) return { ok: false, changes: [], message: `Revit did not answer (HTTP ${res.status}).` };
      const body = await res.json();
      return { ok: true, changes: Array.isArray(body?.changes) ? body.changes : [] };
    } catch {
      return { ok: false, changes: [], message: 'Revit could not be reached. Check that Revit is open.' };
    }
  }

  /** "Keep REA version": Revit puts these elements back as REA has them (POST /rea/changes/restore). */
  async restoreRevitChanges(ids) {
    if (!this.isLinked()) return { ok: false, message: 'Go live with Revit first.' };
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/rea/changes/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-REA-Session': this.#session },
        body: JSON.stringify({ ids }),
      });
      if (res.status === 401) { this.endLink(REVIT_MESSAGES.LINK_ENDED); return { ok: false, message: REVIT_MESSAGES.LINK_ENDED }; }
      if (res.status === 404) return { ok: false, message: 'That change is no longer waiting in Revit.' };
      return res.ok ? { ok: true } : { ok: false, message: `Revit did not accept it (HTTP ${res.status}).` };
    } catch {
      return { ok: false, message: 'Revit could not be reached. Check that Revit is open.' };
    }
  }

  async pollStatus() {
    if (!this.isLinked()) return null;
    if (this.isDocumentHidden()) return null;
    const sessionKey = this.#session;
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), this.statusTimeoutMs) : null;
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/rea/status`, {
        method: 'GET',
        headers: { 'X-REA-Session': sessionKey },
        signal: ac ? ac.signal : undefined,
      });
      if (timer) clearTimeout(timer);
      if (!this.isLinked()) return null;

      if (res.status === 401) {
        this.endLink(REVIT_MESSAGES.LINK_ENDED);
        return null;
      }
      if (res.ok) {
        let parsed = null;
        try { parsed = await res.json(); } catch { /* ignore */ }
        this.consecutiveFailures = 0;
        this.lastStatus = parsed;
        const changes = Number(parsed?.changes) || 0;
        if (changes !== this.lastRevitChangeCount) {
          this.lastRevitChangeCount = changes;
          try { this.onRevitChanges(changes); } catch { /* the panel is optional */ }
        }
        this.onChange(this.getChipState());
        return parsed;
      }
      this.#recordFailure();
      return null;
    } catch {
      if (timer) clearTimeout(timer);
      if (this.isLinked()) this.#recordFailure();
      return null;
    }
  }

  #recordFailure() {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.maxFailures) {
      this.endLink(REVIT_MESSAGES.LINK_ENDED);
    }
  }

  #startPolling() {
    if (this.pollIntervalMs > 0) {
      this.#pollTimer = setInterval(() => {
        void this.pollStatus();
      }, this.pollIntervalMs);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this.#visHandler = () => {
        if (!document.hidden && this.isLinked()) {
          void this.pollStatus();
        }
      };
      document.addEventListener('visibilitychange', this.#visHandler);
    }
  }

  #clearTimers() {
    if (this.#debounceTimer) { clearTimeout(this.#debounceTimer); this.#debounceTimer = null; }
    if (this.#pollTimer) { clearInterval(this.#pollTimer); this.#pollTimer = null; }
    if (this.#visHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.#visHandler);
      this.#visHandler = null;
    }
  }

  endLink(reason = REVIT_MESSAGES.LINK_ENDED) {
    this.#clearTimers();
    this.#session = null;
    this.inFlight = false;
    this.pendingPayload = null;
    this.pendingHash = null;
    this.state = 'ended';
    this.endReason = reason;
    const snap = this.getChipState();
    this.onChange(snap);
    this.onEnded(reason);
  }

  stop() {
    this.#clearTimers();
    this.#session = null;
    this.inFlight = false;
    this.pendingPayload = null;
    this.pendingHash = null;
    this.baseUrl = null;
    this.port = null;
    this.lastStatus = null;
    this.lastSentHash = null;
    this.sentVersion = 0;
    this.consecutiveFailures = 0;
    this.endReason = '';
    this.state = 'disconnected';
    this.onChange(this.getChipState());
  }
}

/**
 * If REA Spacio runs locally on a port other than 8777, return a note matching the REA for Revit allowlist.
 */
export function localOriginWarning(loc = typeof location !== 'undefined' ? location : null) {
  if (!loc) return '';
  const host = String(loc.hostname || '').toLowerCase();
  const port = String(loc.port || '');
  if ((host === '127.0.0.1' || host === 'localhost') && port !== '8777') {
    return `Local port note: REA for Revit only allows http://127.0.0.1:8777 or http://localhost:8777 (this page is on ${loc.origin}).`;
  }
  return '';
}

/**
 * Mount the top-bar "● Live with Revit" status chip and its popover menu (Send now / Stop live link / Pair again).
 */
export function mountRevitLiveChip(container, liveLink, { onPairAgain = () => {} } = {}) {
  if (!container || !liveLink) return null;
  document.getElementById('revit-live-wrap')?.remove();
  document.getElementById('revit-live-menu')?.remove();

  const wrap = document.createElement('div');
  wrap.id = 'revit-live-wrap';
  wrap.style.cssText = 'position:relative;display:none;align-items:center;';

  const chip = document.createElement('button');
  chip.id = 'revit-live-chip';
  chip.type = 'button';
  chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;border:1px solid #86efac;background:#f0fdf4;color:#166534;box-shadow:0 1px 3px rgba(15,23,42,.08);';

  const dot = document.createElement('span');
  dot.id = 'revit-live-dot';
  dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#16a34a;flex-shrink:0;';

  const label = document.createElement('span');
  label.id = 'revit-live-label';
  chip.appendChild(dot);
  chip.appendChild(label);

  const menu = document.createElement('div');
  menu.id = 'revit-live-menu';
  menu.style.cssText = 'display:none;position:fixed;min-width:210px;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 12px 30px rgba(15,23,42,.22);padding:6px;z-index:4800;flex-direction:column;gap:4px;font-size:12.5px;';

  wrap.appendChild(chip);
  container.appendChild(wrap);
  document.body.appendChild(menu);

  let menuOpen = false;
  const closeMenu = () => { menuOpen = false; menu.style.display = 'none'; };
  const positionMenu = () => {
    const r = chip.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
  };

  const renderMenu = (st) => {
    if (st.state === 'ended') {
      menu.innerHTML = `
        <div style="padding:5px 8px;color:#991b1b;font-size:11.5px;border-bottom:1px solid #f1f5f9;">${esc(st.text)}</div>
        <button type="button" id="revitLivePairAgain" style="text-align:left;padding:6px 9px;border:0;border-radius:6px;background:#eff6ff;color:#1d4ed8;font-weight:700;cursor:pointer;">Pair again</button>
        <button type="button" id="revitLiveDismiss" style="text-align:left;padding:6px 9px;border:0;border-radius:6px;background:transparent;color:#475569;cursor:pointer;">Dismiss</button>`;
      menu.querySelector('#revitLivePairAgain').onclick = () => { closeMenu(); onPairAgain(); };
      menu.querySelector('#revitLiveDismiss').onclick = () => { closeMenu(); liveLink.stop(); };
    } else {
      const docLine = st.lastStatus?.document ? `<div style="padding:4px 8px;color:#64748b;font-size:11px;border-bottom:1px solid #f1f5f9;">Revit: ${esc(st.lastStatus.document)}</div>` : '';
      const opts = st.syncOptions || DEFAULT_SYNC_CATEGORIES;
      const cats = [
        ['walls', 'Walls'],
        ['floors', 'Floors'],
        ['cores', 'Cores'],
        ['rooms', 'Units & Rooms'],
        ['facade', 'Facade'],
      ];
      menu.innerHTML = `${docLine}
        <button type="button" id="revitLiveSendNow" style="text-align:left;padding:6px 9px;border:0;border-radius:6px;background:transparent;color:#0f172a;font-weight:600;cursor:pointer;">Send now</button>
        <button type="button" id="revitLivePauseBtn" style="text-align:left;padding:6px 9px;border:0;border-radius:6px;background:${st.paused ? '#eff6ff' : 'transparent'};color:${st.paused ? '#1d4ed8' : '#0f172a'};font-weight:600;cursor:pointer;">${st.paused ? 'Resume auto-sync' : 'Pause auto-sync'}</button>
        <div style="padding:6px 8px;border-top:1px solid #f1f5f9;border-bottom:1px solid #f1f5f9;display:flex;flex-direction:column;gap:4px;">
          <div style="font-size:10.5px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.04em;">Sync categories</div>
          ${cats.map(([k, lbl]) => `<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#1e293b;cursor:pointer;"><input type="checkbox" data-sync-cat="${k}" ${opts[k] !== false ? 'checked' : ''}/>${lbl}</label>`).join('')}
        </div>
        <button type="button" id="revitLiveStop" style="text-align:left;padding:6px 9px;border:0;border-radius:6px;background:#fef2f2;color:#b91c1c;font-weight:600;cursor:pointer;">Stop live link</button>`;
      menu.querySelector('#revitLiveSendNow').onclick = () => { closeMenu(); void liveLink.sendNow({ force: true }); };
      menu.querySelector('#revitLivePauseBtn').onclick = () => { liveLink.setPaused(!liveLink.paused); };
      menu.querySelectorAll('input[data-sync-cat]').forEach((cb) => {
        cb.onchange = () => { liveLink.setSyncOptions({ [cb.dataset.syncCat]: cb.checked }); };
      });
      menu.querySelector('#revitLiveStop').onclick = () => { closeMenu(); liveLink.stop(); };
    }
  };

  const update = (st) => {
    if (!st || st.state === 'disconnected') {
      wrap.style.display = 'none';
      closeMenu();
      return;
    }
    wrap.style.display = 'inline-flex';
    label.textContent = st.text;
    chip.dataset.state = st.state;
    chip.dataset.tone = st.tone;
    if (st.tone === 'err') {
      chip.style.background = '#fef2f2'; chip.style.borderColor = '#fca5a5'; chip.style.color = '#991b1b';
      dot.style.background = '#dc2626';
    } else if (st.tone === 'warn') {
      chip.style.background = '#fffbeb'; chip.style.borderColor = '#fcd34d'; chip.style.color = '#92400e';
      dot.style.background = '#d97706';
    } else if (st.tone === 'busy') {
      chip.style.background = '#eff6ff'; chip.style.borderColor = '#93c5fd'; chip.style.color = '#1e40af';
      dot.style.background = '#2563eb';
    } else {
      chip.style.background = '#f0fdf4'; chip.style.borderColor = '#86efac'; chip.style.color = '#166534';
      dot.style.background = '#16a34a';
    }
    renderMenu(st);
  };

  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    const st = liveLink.getChipState();
    if (st.state === 'ended' && !menuOpen) {
      renderMenu(st);
    }
    menuOpen = !menuOpen;
    if (menuOpen) positionMenu();
    menu.style.display = menuOpen ? 'flex' : 'none';
  });

  document.addEventListener('click', (e) => {
    if (menuOpen && !wrap.contains(e.target) && !menu.contains(e.target)) closeMenu();
  });

  update(liveLink.getChipState());
  return { wrap, chip, menu, update };
}

/**
 * Open the compact "Send to Revit" dialog (extended for T-039 live session pairing).
 */
export function openSendToRevitDialog({
  project,
  D,
  altName = '',
  canUseCredit = async () => true,
  useCredit = async () => true,
  ports = REVIT_PORTS,
  fetchImpl = globalThis.fetch,
  liveLink = null,
} = {}) {
  document.getElementById('send-to-revit-dialog')?.remove();

  const conf = isConfidential(project);
  const originNote = localOriginWarning();

  const backdrop = document.createElement('div');
  backdrop.id = 'send-to-revit-dialog';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:4600;background:rgba(15,23,42,.52);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;';

  backdrop.innerHTML = `<div style="width:min(460px,calc(100vw - 24px));background:#fff;color:#0f172a;border-radius:14px;border:1px solid #cbd5e1;box-shadow:0 24px 60px rgba(15,23,42,.28);overflow:hidden;">
    <div style="background:#0f172a;color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;">
      <div>
        <div style="font-size:15px;font-weight:700;">Send to Revit</div>
        <div style="font-size:11.5px;color:#cbd5e1;margin-top:2px;">Live link to REA for Revit (on this PC only)</div>
      </div>
      <button type="button" id="revitDlgClose" aria-label="Close" style="background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:16px;">×</button>
    </div>
    <div style="padding:16px 18px;display:flex;flex-direction:column;gap:10px;font-size:13px;">
      <p style="margin:0;color:#1e293b;line-height:1.5;">
        In Revit, press <b>REA Import › Start link</b>, then type the 6-digit code shown there.
      </p>
      <div style="display:flex;gap:8px;align-items:center;">
        <input id="revitCodeInput" type="text" inputmode="numeric" maxlength="6" autocomplete="off"
          placeholder="6-digit code"
          style="flex:1;padding:9px 12px;font-size:18px;font-weight:700;letter-spacing:0.25em;text-align:center;border:1px solid #94a3b8;border-radius:8px;font-family:monospace;"/>
        <button type="button" id="revitSendBtn" class="btn primary" style="padding:9px 18px;font-weight:700;">Link</button>
      </div>
      <div id="revitSendStatus" role="status" style="min-height:20px;font-size:12.5px;padding:7px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;color:#475569;">
        Ready — waiting for 6-digit code.
      </div>
      ${conf ? `<label style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:12px;cursor:pointer;">
        <input type="checkbox" id="revitConfAck" style="margin-top:2px;"/>
        <span><b>Confidential project:</b> confirm sending locally to Revit on this PC (127.0.0.1 only, never sent to a remote server).</span>
      </label>` : ''}
      ${originNote ? `<div style="padding:7px 10px;border-radius:8px;background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:11.5px;line-height:1.45;">${esc(originNote)}</div>` : ''}
      <div style="font-size:11.5px;color:#64748b;line-height:1.45;">
        Browser note: Chrome/Edge may ask once to allow <b>local network access</b> to <code>127.0.0.1</code> so this page can reach Revit on your PC. Click Allow to continue.
      </div>
    </div>
  </div>`;

  document.body.appendChild(backdrop);

  const codeEl = backdrop.querySelector('#revitCodeInput');
  const sendBtn = backdrop.querySelector('#revitSendBtn');
  const statusEl = backdrop.querySelector('#revitSendStatus');
  const confAck = backdrop.querySelector('#revitConfAck');

  const setStatus = (msg, tone = 'info') => {
    statusEl.textContent = msg;
    if (tone === 'ok') {
      statusEl.style.background = '#f0fdf4'; statusEl.style.borderColor = '#86efac'; statusEl.style.color = '#166534';
    } else if (tone === 'err') {
      statusEl.style.background = '#fef2f2'; statusEl.style.borderColor = '#fca5a5'; statusEl.style.color = '#991b1b';
    } else {
      statusEl.style.background = '#f8fafc'; statusEl.style.borderColor = '#e2e8f0'; statusEl.style.color = '#334155';
    }
  };

  codeEl.addEventListener('input', () => {
    const clean = sanitizePairingCode(codeEl.value);
    if (codeEl.value !== clean) codeEl.value = clean;
  });

  const doSend = async () => {
    const clean = sanitizePairingCode(codeEl.value);
    if (clean.length !== 6) {
      setStatus(REVIT_MESSAGES.INVALID_CODE, 'err');
      codeEl.focus();
      return;
    }
    if (conf && confAck && !confAck.checked) {
      setStatus('Please tick the confidential confirmation box before sending.', 'err');
      return;
    }
    sendBtn.disabled = true;
    setStatus('Checking Revit listener on 127.0.0.1…', 'info');
    try {
      const probe = await probeRevitListener({ ports, fetchImpl });
      if (!probe.ok) {
        setStatus(probe.message || REVIT_MESSAGES.NOT_LISTENING, 'err');
        sendBtn.disabled = false;
        return;
      }
      if (!(await canUseCredit('export revit'))) {             // asked first, taken only when Revit has accepted
        setStatus('Credit required to link with Revit.', 'err');
        sendBtn.disabled = false;
        return;
      }
      const handoff = buildRevitHandoff(project, D, { altName });
      const res = await sendHandoffToRevit({ code: clean, handoff, ports: [probe.port], fetchImpl });
      if (res.ok) await useCredit('export revit');
      if (res.ok && res.body && typeof res.body.session === 'string' && res.body.session.length > 0 && liveLink) {
        liveLink.startSession({
          baseUrl: res.baseUrl,
          port: res.port,
          session: res.body.session,
          initialHandoff: handoff,
          received: res.body.received || 1,
        });
        backdrop.remove();
        return;
      }
      setStatus(res.message, res.ok ? 'ok' : 'err');
    } catch (e) {
      setStatus(e?.message || REVIT_MESSAGES.NOT_LISTENING, 'err');
    } finally {
      sendBtn.disabled = false;
    }
  };

  sendBtn.onclick = doSend;
  codeEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSend(); });
  backdrop.querySelector('#revitDlgClose').onclick = () => backdrop.remove();
  codeEl.focus();
  return { close: () => backdrop.remove(), backdrop };
}

/**
 * T-040: Mount the top-bar "Live link to Revit" entry button (hidden while live chip is active).
 */
export function mountLiveLinkButton(container, liveLink, { onClick = () => {} } = {}) {
  if (!container) return null;
  document.getElementById('revit-live-entry-btn')?.remove();

  const btn = document.createElement('button');
  btn.id = 'revit-live-entry-btn';
  btn.type = 'button';
  btn.className = 'btn sm';
  btn.title = 'Live link to Revit (REA for Revit add-in)';
  btn.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;';
  btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" style="flex-shrink:0;"><rect x="1" y="1" width="18" height="18" rx="4" fill="#1d4ed8"/><text x="10" y="14.2" text-anchor="middle" fill="#fff" font-size="12" font-weight="800" font-family="system-ui,sans-serif">R</text></svg><span data-i18n="top.live_link">Live link to Revit</span>`;
  btn.addEventListener('click', () => onClick());
  container.appendChild(btn);

  const sync = (st) => {
    const active = st && (st.state === 'linked' || st.state === 'ended');
    btn.style.display = active ? 'none' : 'inline-flex';
  };
  if (liveLink) sync(liveLink.getChipState());
  return { btn, sync };
}

/**
 * T-040: Main "Live link to Revit" panel (3 states: Install / Revit found / Waiting for Allow, plus non-Windows view).
 * Keeps T-038 typed-code dialog as a small "Revit gave me a code" fallback link.
 */
export function openLiveLinkPanel({
  project,
  D,
  altName = '',
  getHandoff = null,
  canUseCredit = async () => true,
  useCredit = async () => true,
  ports = REVIT_PORTS,
  pollMs = 3000,
  pairTimeoutMs = 90000,
  fetchImpl = globalThis.fetch,
  liveLink = null,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  cryptoObj = globalThis.crypto,
  latestUrl = REA_REVIT_LATEST_URL,
  onFallbackTypedCode = null,
} = {}) {
  document.getElementById('revit-live-panel')?.remove();
  document.getElementById('send-to-revit-dialog')?.remove();

  const conf = isConfidential(project);
  const windowsOk = isWindowsDesktop(nav);

  const backdrop = document.createElement('div');
  backdrop.id = 'revit-live-panel';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:4650;background:rgba(15,23,42,.52);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;';

  backdrop.innerHTML = `<div style="width:min(490px,calc(100vw - 24px));background:#fff;color:#0f172a;border-radius:14px;border:1px solid #cbd5e1;box-shadow:0 24px 60px rgba(15,23,42,.28);overflow:hidden;">
    <div style="background:#0f172a;color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;">
      <div style="display:flex;align-items:center;gap:10px;">
        <svg width="24" height="24" viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="4" fill="#2563eb"/><text x="10" y="14.2" text-anchor="middle" fill="#fff" font-size="12" font-weight="800" font-family="system-ui,sans-serif">R</text></svg>
        <div>
          <div style="font-size:15px;font-weight:700;">Live link to Revit</div>
          <div style="font-size:11.5px;color:#cbd5e1;margin-top:1px;">REA for Revit · local loopback on this PC</div>
        </div>
      </div>
      <button type="button" id="revitLiveClose" aria-label="Close" style="background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:16px;">×</button>
    </div>
    <div id="revitLiveBody" style="padding:18px;display:flex;flex-direction:column;gap:12px;font-size:13px;"></div>
    <div id="revitLiveFooter" style="padding:10px 18px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:#64748b;">
      <span>Revit 2022–2027 · Windows · free</span>
      <button type="button" id="revitTypedCodeFallback" style="background:none;border:0;padding:0;color:#2563eb;text-decoration:underline;cursor:pointer;font-size:11.5px;">Revit gave me a code</button>
    </div>
  </div>`;

  document.body.appendChild(backdrop);

  const bodyEl = backdrop.querySelector('#revitLiveBody');
  const fallbackBtn = backdrop.querySelector('#revitTypedCodeFallback');

  let state = windowsOk ? 'probing' : 'non_windows'; // 'non_windows' | 'probing' | 'not_found' | 'found' | 'waiting'
  let closed = false;
  let probeTimer = null;
  let pairAbort = null;
  let foundProbe = null;
  let latestVersion = null;
  let activeCode = '';
  let lastError = '';

  const stopProbing = () => {
    if (probeTimer) { clearInterval(probeTimer); probeTimer = null; }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    stopProbing();
    if (pairAbort) { try { pairAbort.abort(); } catch { /* ignore */ } pairAbort = null; }
    backdrop.remove();
  };

  const openTypedCodeFallback = () => {
    close();
    if (typeof onFallbackTypedCode === 'function') {
      onFallbackTypedCode();
    } else {
      openSendToRevitDialog({ project, D, altName, canUseCredit, useCredit, ports, fetchImpl, liveLink });
    }
  };

  fallbackBtn.onclick = openTypedCodeFallback;
  backdrop.querySelector('#revitLiveClose').onclick = close;

  const renderNonWindows = () => {
    backdrop.dataset.state = 'non_windows';
    bodyEl.innerHTML = `
      <div style="font-size:15px;font-weight:700;color:#0f172a;">REA for Revit requires Windows</div>
      <p style="margin:0;color:#334155;line-height:1.55;">
        ${esc(REVIT_MESSAGES.NON_WINDOWS)}
      </p>
      <div>
        <a id="revitInfoLink" href="${REA_REVIT_INFO_URL}" target="_blank" rel="noopener"
          style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;color:#1d4ed8;font-weight:600;text-decoration:none;">
          Learn more about REA for Revit ↗
        </a>
      </div>`;
  };

  const renderNotFound = () => {
    state = 'not_found';
    backdrop.dataset.state = 'not_found';
    bodyEl.innerHTML = `
      <div style="font-size:16px;font-weight:700;color:#0f172a;">Install REA for Revit</div>
      <ol style="margin:0;padding-left:20px;color:#1e293b;line-height:1.6;display:flex;flex-direction:column;gap:4px;">
        <li>Download the Windows installer below.</li>
        <li>Run <b>REA-for-Revit-Setup.exe</b> (if Windows warns, click <b>More info › Run anyway</b>).</li>
        <li>Open or restart Revit — this panel detects it automatically.</li>
      </ol>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:2px;">
        <a id="revitDownloadBtn" href="${REA_REVIT_INSTALLER_URL}" target="_blank" rel="noopener"
          class="btn primary" style="display:inline-flex;align-items:center;gap:6px;padding:9px 16px;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;text-decoration:none;">
          Download for Windows
        </a>
        <a id="revitWhatIsThisLink" href="${REA_REVIT_INFO_URL}" target="_blank" rel="noopener"
          style="color:#2563eb;font-size:12.5px;font-weight:600;text-decoration:underline;">
          What is this?
        </a>
        <button type="button" id="revitCheckAgainBtn" class="btn sm"
          style="margin-left:auto;padding:7px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-weight:600;cursor:pointer;">
          Check again
        </button>
      </div>
      <div style="font-size:11.5px;color:#475569;padding:7px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
        Revit 2022–2027 · Windows · no administrator rights · free
      </div>
      <div id="revitProbeStatus" style="font-size:11.5px;color:#64748b;">
        Checking for Revit on this PC every 3 seconds…
      </div>`;
    bodyEl.querySelector('#revitCheckAgainBtn').onclick = () => {
      const st = bodyEl.querySelector('#revitProbeStatus');
      if (st) st.textContent = 'Checking 127.0.0.1…';
      void runProbeOnce();
    };
  };

  const renderFound = () => {
    state = 'found';
    backdrop.dataset.state = 'found';
    stopProbing();
    const info = foundProbe?.info || {};
    const docName = typeof info.document === 'string' && info.document.trim() ? info.document.trim() : null;
    const ver = info.version ? `v${info.version}` : '';
    const appName = info.app || 'REA for Revit';
    const updateAvail = latestVersion && info.version && isNewerVersion(latestVersion, info.version);

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="width:10px;height:10px;border-radius:50%;background:#16a34a;flex-shrink:0;"></span>
        <div style="font-size:16px;font-weight:700;color:#0f172a;">Revit is ready</div>
      </div>
      <div style="padding:10px 12px;border-radius:10px;background:#f0fdf4;border:1px solid #86efac;color:#14532d;display:flex;flex-direction:column;gap:4px;">
        <div style="font-weight:700;">${docName ? `Open project: ${esc(docName)}` : 'Open a project in Revit first'}</div>
        <div style="font-size:12px;color:#166534;">${esc(appName)}${ver ? ` ${esc(ver)}` : ''} · port ${esc(foundProbe?.port)}</div>
      </div>
      ${updateAvail ? `<div id="revitUpdateNotice" style="padding:8px 10px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;font-size:12px;">
        An update is installed automatically next time Revit starts (v${esc(latestVersion)}).
      </div>` : ''}
      ${conf ? `<label style="display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:12px;cursor:pointer;">
        <input type="checkbox" id="revitConfAck" style="margin-top:2px;"/>
        <span><b>Confidential project:</b> confirm sending locally to Revit on this PC (127.0.0.1 only, never sent to a remote server).</span>
      </label>` : ''}
      ${lastError ? `<div id="revitPairError" role="alert" style="padding:8px 10px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:12.5px;font-weight:600;">${esc(lastError)}</div>` : ''}
      <div style="display:flex;align-items:center;gap:10px;">
        <button type="button" id="revitGoLiveBtn" class="btn primary"
          style="padding:10px 20px;border-radius:8px;background:#2563eb;color:#fff;border:0;font-weight:700;font-size:13.5px;cursor:pointer;">
          Go live
        </button>
        <span style="font-size:11.5px;color:#64748b;">Approve once in Revit — edits then sync automatically.</span>
      </div>`;

    bodyEl.querySelector('#revitGoLiveBtn').onclick = () => {
      const confAck = bodyEl.querySelector('#revitConfAck');
      if (conf && confAck && !confAck.checked) {
        lastError = 'Please tick the confidential confirmation box before going live.';
        renderFound();
        return;
      }
      lastError = '';
      void startWaitingForAllow();
    };
  };

  const renderWaiting = () => {
    state = 'waiting';
    backdrop.dataset.state = 'waiting';
    const spaced = formatPairCode(activeCode);
    bodyEl.innerHTML = `
      <div style="font-size:15px;font-weight:700;color:#0f172a;">In Revit, check the code and press Allow</div>
      <div style="padding:16px;border-radius:12px;background:#f8fafc;border:2px solid #bfdbfe;text-align:center;">
        <div id="revitPairCodeDisplay" style="font-family:monospace;font-size:34px;font-weight:800;letter-spacing:0.18em;color:#1d4ed8;">${esc(spaced)}</div>
        <div style="margin-top:6px;font-size:12.5px;color:#334155;">Check Revit shows <b>${esc(spaced)}</b>, then press <b>Allow</b> there.</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <span id="revitWaitStatus" style="font-size:12px;color:#64748b;">Waiting for Allow in Revit (up to 90 seconds)…</span>
        <button type="button" id="revitPairCancelBtn" class="btn sm"
          style="padding:7px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:600;cursor:pointer;">
          Cancel
        </button>
      </div>`;
    bodyEl.querySelector('#revitPairCancelBtn').onclick = () => {
      if (pairAbort) { try { pairAbort.abort(); } catch { /* ignore */ } pairAbort = null; }
      lastError = '';
      if (!closed) renderFound();
    };
  };

  const startWaitingForAllow = async () => {
    if (!foundProbe?.baseUrl) { renderNotFound(); return; }
    activeCode = generatePairCode(cryptoObj);
    renderWaiting();
    pairAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const handoff = typeof getHandoff === 'function' ? getHandoff() : buildRevitHandoff(project, D, { altName });
    const res = await pairAndGoLive({
      baseUrl: foundProbe.baseUrl,
      port: foundProbe.port,
      code: activeCode,
      handoff,
      liveLink,
      canUseCredit,
      useCredit,
      timeoutMs: pairTimeoutMs,
      signal: pairAbort ? pairAbort.signal : null,
      fetchImpl,
    });
    pairAbort = null;
    if (closed) return;
    if (res.ok) {
      close();
      return;
    }
    if (res.aborted) {
      lastError = '';
      renderFound();
      return;
    }
    lastError = res.message || REVIT_MESSAGES.NOT_LISTENING;
    renderFound();
  };

  const runProbeOnce = async () => {
    if (closed || state === 'waiting' || state === 'found') return;
    const probe = await probeRevitListener({ ports, timeoutMs: 1000, fetchImpl });
    if (closed || state === 'waiting') return;
    if (probe.ok) {
      foundProbe = probe;
      // Check latest.json in background without blocking transition to "Revit is ready"
      renderFound();
      fetchLatestRevitVersion({ url: latestUrl, fetchImpl }).then((ver) => {
        if (!closed && state === 'found' && ver) {
          latestVersion = ver;
          renderFound();
        }
      });
    } else if (state !== 'not_found') {
      renderNotFound();
    } else {
      const st = bodyEl.querySelector('#revitProbeStatus');
      if (st) st.textContent = 'Revit not detected yet — checking again every 3 seconds…';
    }
  };

  if (!windowsOk) {
    renderNonWindows();
  } else {
    renderNotFound();
    void runProbeOnce();
    if (pollMs > 0) {
      probeTimer = setInterval(() => {
        if (state === 'not_found') void runProbeOnce();
      }, pollMs);
    }
  }

  return {
    close,
    backdrop,
    getState: () => state,
    checkNow: () => runProbeOnce(),
  };
}
