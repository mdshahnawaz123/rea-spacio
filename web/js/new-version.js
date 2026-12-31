// Web version only: a tab that was opened before an update says so and offers to reload. The server writes its version into every page it
// gives out (server.py, _build_id); the desktop version writes none, so nothing is asked there.
import { H } from './util.js';
import { onLocaleChange, tr } from './i18n.js';

const EVERY = 5 * 60000, REST = 30000;        // asked every 5 minutes, and when the person comes back to the tab, at most every 30 seconds
const mine = () => document.querySelector('meta[name="app-build"]')?.content || '';
let box = null, busy = false, trouble = '', last = 0;

function paint() {
  if (!box) return;
  const had = box.contains(document.activeElement);
  box.setAttribute('aria-label', tr('version.title', 'New version'));
  box.innerHTML = `<p><b>${H(tr('version.title', 'New version'))}</b> <span>${H(trouble || (busy ? tr('version.saving', 'Saving your work first…') : tr('version.text', 'ArchiTwin Concept was updated. Reload this page to go on with the new version. Your work is saved first.')))}</span></p>
    <button type="button" class="btn primary"${busy ? ' aria-disabled="true" aria-busy="true"' : ''}>${H(tr('version.reload', 'Reload'))}</button>`;
  box.querySelector('button').onclick = go; if (had) box.querySelector('button').focus();
}
const CSS = `#new-version{position:fixed;z-index:70;inset-block-start:212px;inset-inline-end:16px;box-sizing:border-box;width:min(280px,calc(100vw - 32px));padding:14px 16px;border-radius:12px;border:2px solid #0f4c4a;background:#fff;color:#17252b;font:14px/1.45 var(--font,system-ui);text-align:start;box-shadow:0 8px 28px rgba(15,32,42,.25)}
#new-version p{margin:0 0 10px}#new-version b{display:block;font-size:15px}#new-version button{min-height:44px;min-width:96px;padding:0 16px;border:0;border-radius:8px;background:#0f4c4a;color:#fff;font:600 14px var(--font,system-ui);cursor:pointer}#new-version button[aria-disabled]{opacity:.75;cursor:progress}
#new-version button:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}
@media (max-width:760px){#new-version{inset-block:auto 168px;inset-inline:16px;width:auto;display:flex;align-items:center;gap:12px;padding:10px 12px}#new-version p{margin:0;flex:1}}`;
let ready = async () => '';
async function go() {
  if (busy) return;
  busy = true; trouble = ''; paint();
  try { trouble = await ready(); } catch { trouble = tr('version.not_saved', 'The page was not reloaded, because your last changes are not saved yet. Saving goes on; try again in a moment.'); }
  busy = false;
  if (trouble) paint(); else location.reload();
}
function show(on) {
  if (on === !!box) return;
  if (!on) { box.remove(); box = null; trouble = ''; return; }           // the server went back to the version of this tab
  if (!document.getElementById('new-version-css')) { const st = document.createElement('style'); st.id = 'new-version-css'; st.textContent = CSS; document.head.append(st); }
  box = document.createElement('section'); box.id = 'new-version'; box.dataset.noI18n = ''; box.setAttribute('role', 'region'); box.setAttribute('aria-live', 'polite'); document.body.append(box);
  requestAnimationFrame(paint);                                         // filled after it stands there, so that screen readers say it
}
/** Is the server still at the version of this page? No answer changes nothing. */
export async function checkVersion() {
  last = Date.now();
  try {
    const r = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (!r.ok) return;
    const { build } = await r.json(); if (build) show(build !== mine());
  } catch { /* asked again later */ }
}
/** before: saves what is open; gives '' when everything is saved, or the words that say why the page is not reloaded. */
export function watchVersion({ before } = {}) {
  if (!mine()) return;
  if (before) ready = before;
  const back = () => { if (!document.hidden && Date.now() - last > REST) checkVersion(); };
  checkVersion(); setInterval(() => { if (!document.hidden) checkVersion(); }, EVERY);
  window.addEventListener('focus', back); document.addEventListener('visibilitychange', back);
  onLocaleChange(paint);
}
