// The one gate for AI on the internet: what it refuses, what it asks, and that the question names exactly what a request holds.
import assert from 'node:assert/strict';
import { aiGate, aiParts, answerConsentWith, forgetConsent } from '../web/js/ai-consent.js';

let web = false; globalThis.fetch = async (u) => { assert.equal(u, '/api/hosted'); return { ok: true, json: async () => ({ hosted: web }) }; };
const on = async () => ({ cloud_enabled: true, gemini: { configured: true }, claude: { configured: false }, openai: { configured: true } });
const asked = []; let answer = true; answerConsentWith(async (name, parts) => { asked.push([name, parts]); return answer; });
const go = (url, body, o = {}) => aiGate(url, body, { project: {}, projectId: 'p1', status: on, ...o });
const refused = async (p, flag, re) => { const e = await p.then(() => null, (x) => x); assert.ok(e, 'must be refused'); assert.equal(e[flag], true, flag); if (re) assert.match(e.message, re); };

// what a request holds
assert.deepEqual(aiParts({ message: 'x', history: [], state: { plot: [1], buildings: [1], brief: { a: 1 }, metrics: { gfa_m2: 1 } }, image_b64: 'AA' }), ['chat', 'plot', 'buildings', 'brief', 'figures', 'picture']);
assert.deepEqual(aiParts({ metrics: { gfa_m2: 1, total_cost_aed: 5 }, question: 'q', image_b64: 'AA' }), ['words', 'figures', 'money', 'picture'], 'money is named');
assert.deepEqual(aiParts({ image_base64: 'AA', prompt: '' }), ['picture']);
assert.deepEqual(aiParts({}), []);

// asked once for each project, service and kind of data
let b = await go('/api/ai/chat', { provider: 'gemini', message: 'a', history: [] });
assert.equal(b.project_id, 'p1'); assert.equal(b.confidential, false); assert.deepEqual(asked, [['Google Gemini', ['chat']]]);
await go('/api/ai/chat', { provider: 'gemini', message: 'b', history: [{ role: 'user', content: 'a' }] }); assert.equal(asked.length, 1, 'not asked again in the same chat');
await go('/api/ai/chat', { provider: 'gemini', message: 'b', history: [], image_b64: 'AA' }); assert.equal(asked.length, 2, 'a picture is new'); 
await go('/api/ai/chat', { provider: 'openai', message: 'b', history: [] }); assert.equal(asked.length, 3, 'another service');
await go('/api/ai/chat', { provider: 'gemini', message: 'b', history: [] }, { projectId: 'p2' }); assert.equal(asked.length, 4, 'another project');
await go('/api/ai/render-image', { image_base64: 'AA' }, { projectId: 'p3' }); assert.equal(asked[4][0], 'Google Gemini', 'AI Render names its service');
await Promise.all([go('/api/ai/copilot', { provider: 'openai', question: 'x' }, { projectId: 'p4' }), go('/api/ai/copilot', { provider: 'openai', question: 'y' }, { projectId: 'p4' })]); assert.equal(asked.length, 6, 'two at the same time: one question');
// No sends nothing and is not remembered as a yes
answer = false; forgetConsent(); await refused(go('/api/ai/chat', { provider: 'gemini', message: 'a' }), 'cancelled', /Nothing was sent/); answer = true; const n = asked.length; await go('/api/ai/chat', { provider: 'gemini', message: 'a' }); assert.equal(asked.length, n + 1);
// marked confidential while the question is open
const secret = {}; globalThis.window = { S: { project: secret, id: 'p9' } }; answerConsentWith(async () => { secret.confidential = true; return true; });
await refused(aiGate('/api/ai/chat', { provider: 'gemini', message: 'a' }, { status: on }), 'confidential'); delete globalThis.window;
// refused without any question
answerConsentWith(async () => { throw new Error('must not ask'); });
await refused(go('/api/ai/chat', { provider: 'gemini', message: 'x' }, { project: { confidential: true } }), 'confidential', /confidential/);
await refused(go('/api/ai/chat', { provider: 'claude', message: 'x' }), 'aiOff', /Anthropic Claude/);
await refused(go('/api/ai/chat', { provider: 'gemini', message: 'x' }, { status: async () => ({ cloud_enabled: false }) }), 'aiOff', /switched off/);
await refused(go('/api/ai/chat', { provider: 'gemini', message: 'x' }, { status: async () => { throw new Error('down'); } }), 'aiOff');
assert.equal((await go('/api/ai/render', { provider: 'local', prompt: 'x', image_b64: 'AA' }, { status: async () => { throw new Error('not needed'); } })).project_id, 'p1', 'a picture made on this computer asks nothing');
// the web version: no request about AI leaves, not even for the status
web = true; const { api, hostedInfo } = await import('../web/js/util.js'); await hostedInfo(true);
assert.equal((await api('/api/ai/status')).cloud_enabled, false);
await refused(api('/api/ai/chat', { method: 'POST', body: '{"provider":"gemini","message":"x"}' }), 'aiOff', /desktop version/);
await refused(api('/api/ai/render', { method: 'POST', body: '{"provider":"local"}' }), 'aiOff', /desktop version/);
console.log('ai consent: all tests passed');
