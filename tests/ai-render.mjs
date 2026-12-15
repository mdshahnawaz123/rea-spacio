import assert from 'node:assert/strict';
import { AI_STYLE_PRESETS, AI_GEOMETRY_LOCKS, fetchAiRenderStatus, requestAiRender } from '../web/js/ai-render.js';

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
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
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
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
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

console.log('ai-render tests: PASS');
