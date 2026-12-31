import assert from 'node:assert/strict';
import { AI_STYLE_PRESETS, AI_GEOMETRY_LOCKS, fetchAiRenderStatus, requestAiRender } from '../web/js/ai-render.js';
import { aiGate, answerConsentWith } from '../web/js/ai-consent.js';

answerConsentWith(async () => true);
const gate = (u, b, o) => aiGate(u, b, { ...o, status: async () => ({ cloud_enabled: true, gemini: { configured: true } }) });

assert.ok(AI_STYLE_PRESETS.length >= 6, 'has at least 6 architectural style presets');
assert.ok(AI_GEOMETRY_LOCKS.length === 3, 'has 3 geometry lock levels');

// 1. Status helper
const st = await fetchAiRenderStatus(async () => ({
  ok: true,
  json: async () => ({ configured: false, provider: 'google-nano-banana', model: 'gemini-2.5-flash-image' }),
}));
assert.equal(st.configured, false);
assert.equal(st.provider, 'google-nano-banana');

// 2. Credit must NOT be charged when server returns 503 (missing .env key)
let charged = 0;
const rFail = await requestAiRender({
  gate, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  style: 'dubai_golden',
  canUseCreditFn: async () => true,
  useCreditFn: async () => { charged++; },
  fetchImpl: async () => ({
    ok: false,
    status: 503,
    json: async () => ({ ok: false, needs_config: true, error: 'Missing GEMINI_API_KEY' }),
  }),
});
assert.equal(rFail.ok, false);
assert.equal(rFail.needsConfig, true);
assert.equal(charged, 0, 'credit is NOT charged when AI render fails');

// 3. Credit IS charged once on successful image response
const rOk = await requestAiRender({
  gate, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  style: 'dusk_blue_hour',
  geometryLock: 'strict',
  quality: 'hd',
  canUseCreditFn: async () => true,
  useCreditFn: async () => { charged++; },
  fetchImpl: async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, image_base64: 'AAAA', mime_type: 'image/png', model: 'gemini-2.5-flash-image', credit_cost: 5 }),
  }),
});
assert.equal(rOk.ok, true);
assert.equal(rOk.dataUrl, 'data:image/png;base64,AAAA');
assert.equal(charged, 1, 'credit charged exactly once after success');

// 4. A confidential project is refused before anything is sent; other projects are named so the server can check too
let sent = null;
const spy = async (url, o) => { sent = { url, body: JSON.parse(o.body) }; return { ok: false, status: 403, json: async () => ({ detail: 'off' }) }; };
const secret = await requestAiRender({ gate, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=', project: { confidential: true }, projectId: 'abc', fetchImpl: spy });
assert.equal(secret.ok, false); assert.equal(sent, null, 'nothing is sent for a confidential project');
await requestAiRender({ gate, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=', project: {}, projectId: 'abc', fetchImpl: spy });
assert.equal(sent.url, '/api/ai/render-image'); assert.equal(sent.body.project_id, 'abc');

// 5. The person says no: nothing is sent and no credit is taken
sent = null; charged = 0; answerConsentWith(async () => false);
const no = await requestAiRender({ gate, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=', project: {}, projectId: 'other', fetchImpl: spy, useCreditFn: async () => { charged++; } });
assert.equal(no.ok, false); assert.equal(no.cancelled, true); assert.equal(sent, null); assert.equal(charged, 0);

console.log('ai-render tests: PASS');
