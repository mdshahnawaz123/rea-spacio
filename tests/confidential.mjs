// Browser-side lock: api() refuses cloud AI calls for a confidential project before anything is sent,
// and names the open project in project_id so the server can check it too.
import assert from 'node:assert/strict';
import { cloudAiBlocked, isConfidential } from '../web/js/confidential.js';

const conf = { confidential: true }, open = { confidential: false };
for (const r of ['/api/ai/chat', '/api/ai/optimize', '/api/ai/redraw', '/api/ai/copilot', '/api/ai/render']) {
  assert.equal(cloudAiBlocked(r, { provider: 'gemini' }, conf), true, r);
  assert.equal(cloudAiBlocked(r, { provider: 'gemini' }, open), false, r);
}
assert.equal(cloudAiBlocked('/api/ai/render', { provider: 'comfyui' }, conf), false, 'local render stays allowed');
assert.equal(cloudAiBlocked('/api/ai/status', {}, conf), false);
assert.equal(cloudAiBlocked('/api/projects/x', {}, conf), false);
assert.equal(isConfidential({ confidential: 'true' }), false, 'only a real true counts');

// api(): blocked before fetch; project_id added for an open project
const sent = [];
globalThis.fetch = async (url, opt) => { sent.push([url, opt]); return { ok: true, json: async () => ({ ok: true }) }; };
globalThis.window = { S: { id: 'abcdef123456', project: { confidential: true } } };
const { api } = await import('../web/js/util.js');
await assert.rejects(api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ provider: 'gemini' }) }), (e) => e.status === 403 && /confidential/.test(e.message));
assert.equal(sent.length, 0, 'nothing sent');
window.S.project.confidential = false;
await api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ provider: 'gemini' }) });
assert.equal(JSON.parse(sent[0][1].body).project_id, 'abcdef123456');
await api('/api/projects', { method: 'POST', body: '{}' });
assert.equal(sent[1][1].body, '{}', 'other routes untouched');
console.log('confidential: all tests passed');
