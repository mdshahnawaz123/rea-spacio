// One gate for everything that would send a project to an AI service on the internet. api() in util.js passes every /api/ai/ request
// through it, and AI Render (ai-render.js) too. In this order, and nothing leaves before the last step:
//  1. the web version uses no AI: no request at all, words instead;  2. a confidential project: refused;
//  3. AI switched off, or the chosen service not set up on this computer: refused, without asking the person anything;
//  4. the person has not agreed yet for this project, this service and these kinds of data: a question that names all three.
// The answer is kept until the page is closed or loaded again. Pictures made by a program on this computer (ComfyUI) ask nothing.
import { H, hostedInfo, modal } from './util.js';
import { cloudAiBlocked, CONFIDENTIAL_MSG, LOCAL_RENDER } from './confidential.js';
import { tr } from './i18n.js';

const NAMES = { gemini: 'Google Gemini', google: 'Google Gemini', claude: 'Anthropic Claude', openai: 'OpenAI' };
export const providerName = (p) => NAMES[String(p || '').toLowerCase()] || String(p || '');
export const webHasNoAi = () => tr('ai.desktop', 'AI is available in the desktop version. The web version sends nothing to an AI service.');

const some = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : v != null && v !== '');
/** Which kinds of data a request holds, read from the request itself, so that the question cannot differ from what is sent. */
export function aiParts(b = {}) {
  const s = b.state || {}, figures = { ...(b.metrics || {}), ...(s.metrics || {}) }, out = [];
  if (b.history !== undefined) out.push('chat');
  else if (some(b.message) || some(b.prompt) || some(b.question) || some(b.user_prompt)) out.push('words');
  if (some(b.plot) || some(b.buildable) || some(b.site_summary) || some(s.plot) || some(s.buildable)) out.push('plot');
  if (some(b.buildings) || some(s.buildings)) out.push('buildings');
  if (some(b.brief) || some(s.brief)) out.push('brief');
  if (some(figures) || some(b.candidates)) out.push('figures');
  if (Object.keys(figures).some((k) => /cost|surplus|revenue|profit|price/.test(k))) out.push('money');
  if (some(b.image_b64) || some(b.image_base64)) out.push('picture');
  return out;
}
const partWords = {
  words: () => tr('ai.part_words', 'what you typed'), chat: () => tr('ai.part_chat', 'what you type in this chat'),
  plot: () => tr('ai.part_plot', 'the shape and size of the plot'), buildings: () => tr('ai.part_buildings', 'the buildings: names, outlines, floors and use'),
  brief: () => tr('ai.part_brief', 'the targets and limits of the brief'), figures: () => tr('ai.part_figures', 'figures such as floor area, homes and parking'),
  money: () => tr('ai.part_money', 'the building cost and the profit'), picture: () => tr('ai.part_picture', 'a picture of the 3D view'),
};

const agreed = new Map();            // "service project" -> kinds of data
export const forgetConsent = () => agreed.clear();
async function askPerson(name, parts) {
  const answer = modal(tr('ai.ask', 'Send this to {name}?', { name }), `<p>${H(tr('ai.ask_what', 'To answer, {name} gets this over the internet:', { name }))}</p><ul>${parts.map((p) => `<li>${H(partWords[p]())}</li>`).join('')}</ul><p class="muted">${H(tr('ai.ask_once', 'You are asked once for this project, until you close or reload this page.'))}</p>`,
    [{ label: tr('common.cancel', 'Cancel'), value: false }, { label: tr('ai.send', 'Send'), value: true, primary: true }]);
  requestAnimationFrame(() => [...document.querySelectorAll('.modal-bg')].at(-1)?.querySelector('[data-i="0"]')?.focus());       // Enter that sent the words does not also agree
  return (await answer) === true;
}
let asker = askPerson, line = Promise.resolve();
/** For tests: who answers the question. */
export const answerConsentWith = (fn) => { asker = fn || askPerson; };

const refuse = (message, more) => Object.assign(new Error(message), { status: 403, ...more });
/** Lets a request pass, or throws: e.aiOff = no AI to ask here, e.cancelled = the person said no. Gives back the body with the project named. */
export async function aiGate(url, body, { project = globalThis.window?.S?.project, projectId = globalThis.window?.S?.id, status = null } = {}) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if ((await hostedInfo()).hosted) throw refuse(webHasNoAi(), { aiOff: true });
  if (cloudAiBlocked(url, b, project)) throw refuse(CONFIDENTIAL_MSG, { confidential: true });
  const named = { ...b, ...(b.project_id == null && projectId ? { project_id: projectId } : {}), confidential: project ? project.confidential === true : undefined };
  const path = String(url).split('?')[0], provider = path === '/api/ai/render-image' ? 'gemini' : String(b.provider || 'claude').toLowerCase();
  if (path === '/api/ai/render' && LOCAL_RENDER.has(provider)) return named;
  const st = await (status || (() => fetch('/api/ai/status').then((r) => r.json())))().catch(() => null);
  if (!st?.cloud_enabled) throw refuse(tr('ai.off', 'AI is switched off on this computer. Nothing was sent.'), { aiOff: true });
  const name = providerName(provider);
  if (st[provider] && !st[provider].configured) throw refuse(tr('ai.no_key', '{name} is not set up on this computer: its key is missing. Nothing was sent.', { name }), { aiOff: true });
  const mine = line.then(async () => {          // one question at a time
    const key = `${name} ${named.project_id}`, known = agreed.get(key) || new Set(), parts = aiParts(b);
    if (parts.every((p) => known.has(p))) return true;
    if (!(await asker(name, parts))) return false;
    agreed.set(key, new Set([...known, ...parts])); return true;
  });
  line = mine.catch(() => {});
  if (!(await mine)) throw refuse(tr('ai.not_sent', 'Nothing was sent.'), { cancelled: true });
  if (cloudAiBlocked(url, b, globalThis.window?.S?.project ?? project)) throw refuse(CONFIDENTIAL_MSG, { confidential: true });       // marked while the question was open
  return named;
}
