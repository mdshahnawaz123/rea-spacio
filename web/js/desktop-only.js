// What only the desktop version can do says so on the web version: on the button, and in words when it is pressed.
// On the desktop version nothing here does anything.
import { H, hostedInfo, modal } from './util.js';
import { webHasNoAi } from './ai-consent.js';
import { onLocaleChange, tr } from './i18n.js';

/** Button, and what to do instead on the web. The server refuses these addresses on the web version (HOSTED_OFF in server.py). */
export const DESKTOP_ONLY = [
  { sel: '#btn-mt', key: 'model', why: 'Reading a model straight from ArchiTwin Hub works in the desktop version, where both programs run on the same computer. On the web, open the IFC file yourself under All tools, Reference model.' },
  { sel: '#cad-sample-select', key: 'samples', hide: true },
  // AI needs a key or a program on the person's own computer: the web version does not offer it at all
  { sel: '#dock-btn-chatbot, #btn-top-ai, .spacio-dock-btn[data-drawer="ai-chat"]', key: 'ai', hide: true },
];
export const dwgWords = () => tr('desk.dwg', 'DWG files can be opened in the desktop version only. Save the drawing as DXF in your CAD program and open the DXF here.');
export const enginePlace = () => tr('desk.images', 'Images: desktop version only');

let web = false;
export const webOnly = () => web;
/** A link or an old habit opens an AI drawer on the web version: words instead of a drawer that cannot answer. */
export function blockedOnWeb(drawer) {
  if (!web || !['chatbot', 'ai-chat'].includes(drawer)) return false;
  modal(tr('desk.title', 'This is in the desktop version'), `<p>${H(webHasNoAi())}</p>`, [{ label: tr('common.close', 'Close'), value: null, primary: true }]);
  return true;
}
export async function mountDesktopOnly() {
  if (!(await hostedInfo()).hosted) return;
  web = true;
  const mark = () => {
    for (const d of DESKTOP_ONLY) for (const b of document.querySelectorAll(d.sel)) {
      if (d.hide) { b.hidden = true; b.style.display = 'none'; continue; }
      let tag = b.querySelector('.desk-tag'); const words = tr('desk.tag', 'Desktop version');
      if (!tag) { tag = document.createElement('span'); tag.className = 'desk-tag'; tag.dataset.noI18n = ''; b.append(tag); }
      if (tag.textContent !== words) tag.textContent = words;
    }
  };
  mark(); let due = 0;
  new MutationObserver(() => { if (!due) due = setTimeout(() => { due = 0; mark(); }, 100); }).observe(document.body, { childList: true, subtree: true });
  onLocaleChange(mark);
  document.addEventListener('click', (e) => {
    const d = DESKTOP_ONLY.find((x) => !x.hide && e.target.closest?.(x.sel)); if (!d) return;
    e.preventDefault(); e.stopImmediatePropagation();
    modal(tr('desk.title', 'This is in the desktop version'), `<p>${H(tr(`desk.${d.key}`, d.why))}</p>`, [{ label: tr('common.close', 'Close'), value: null, primary: true }]);
  }, true);
}
