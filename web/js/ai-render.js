// T-056: AI Render Studio (Google Nano Banana / Gemini Image API) client module.
// Calls server-side /api/ai/render-image (API key stays strictly in server .env). A confidential project is refused
// here before anything is sent, and again on the server, which reads the saved project.
// Charges hosted credits ONLY on successful image generation.

import { isConfidential, CONFIDENTIAL_MSG } from './confidential.js';
import { aiGate } from './ai-consent.js';
import { serverWords } from './server-words.js';

export const AI_STYLE_PRESETS = Object.freeze([
  { key: 'dubai_golden', label: 'Dubai Golden Hour' },
  { key: 'daylight_modern', label: 'Daylight Glass & Travertine' },
  { key: 'dusk_blue_hour', label: 'Dusk / Blue Hour' },
  { key: 'desert_resort', label: 'Desert Villa & Resort' },
  { key: 'aerial_masterplan', label: 'Aerial Masterplan Drone' },
  { key: 'night_lighting', label: 'Night Architectural Lighting' },
]);

export const AI_GEOMETRY_LOCKS = Object.freeze([
  { key: 'strict', label: 'Strict massing lock (exact storeys & facade)' },
  { key: 'balanced', label: 'Balanced architectural detail' },
  { key: 'creative', label: 'Creative facade concept' },
]);

/**
 * Check whether the server's .env has GEMINI_API_KEY configured (never returns the key).
 */
export async function fetchAiRenderStatus(fetchImpl = globalThis.fetch) {
  try {
    const r = await fetchImpl('/api/ai/render-image/status');
    if (!r.ok) return { configured: false, provider: 'google-nano-banana', error: `HTTP ${r.status}` };
    return await r.json();
  } catch (e) {
    return { configured: false, provider: 'google-nano-banana', error: e?.message || 'offline' };
  }
}

/**
 * Run a Nano Banana AI Render against the current viewport capture.
 * Optional `useCreditFn` is invoked ONLY AFTER the server returns a valid image.
 */
export async function requestAiRender({
  imageDataUrl,
  style = 'dubai_golden',
  prompt = '',
  geometryLock = 'strict',
  quality = 'hd',
  canUseCreditFn = null,
  useCreditFn = null,
  fetchImpl = globalThis.fetch,
  project = globalThis.window?.S?.project,
  projectId = globalThis.window?.S?.id,
  gate = aiGate,
}) {
  if (isConfidential(project)) return { ok: false, status: 403, error: CONFIDENTIAL_MSG };
  if (!imageDataUrl) {
    return { ok: false, error: 'No 3D viewport capture available.' };
  }
  if (typeof canUseCreditFn === 'function') {
    const allowed = await canUseCreditFn(quality === '4k' ? 'ai_render_4k' : 'ai_render');
    if (!allowed) {
      return { ok: false, error: 'Not enough credits or Pro plan required for AI Render.' };
    }
  }
  let body;
  try {
    body = await gate('/api/ai/render-image', {
      image_base64: imageDataUrl,
      project_id: projectId,
      style,
      prompt,
      geometry_lock: geometryLock,
      quality,
    }, { project, projectId });
  } catch (e) { return { ok: false, status: e.status, cancelled: !!e.cancelled, needsConfig: !!e.aiOff, error: e.message }; }
  const resp = await fetchImpl('/api/ai/render-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let data = null;
  try { data = await resp.json(); } catch (_) {}
  if (!resp.ok || !data?.ok || !data?.image_base64) {
    return {
      ok: false,
      status: resp.status,
      needsConfig: !!data?.needs_config,
      error: data?.error || data?.detail && serverWords(data.detail) || `AI Render failed (HTTP ${resp.status}).`,
    };
  }
  // Charge credit ONLY after the image succeeded
  if (typeof useCreditFn === 'function') {
    try { await useCreditFn(quality === '4k' ? 'ai_render_4k' : 'ai_render'); } catch (_) {}
  }
  const mime = data.mime_type || 'image/png';
  return {
    ok: true,
    dataUrl: `data:${mime};base64,${data.image_base64}`,
    mimeType: mime,
    model: data.model || '',
    style: data.style || style,
    note: data.note || '',
  };
}
