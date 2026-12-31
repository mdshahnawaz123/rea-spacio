// Panels do not pile up: opening one closes the other, and Escape closes the one on top. Pop-ups take the keyboard,
// keep it and give it back. The panels themselves live in their own modules; this file only watches which are shown.
import { tr } from './i18n.js';

/** Panel and the button in it that closes it. A panel that is only hidden or removed by its own close button stays in step with its module. */
const PANELS = [
  ['.floating-drawer', '[data-close-drawer]'], ['#facade-panel', '.fe-x'], ['#scheduleDock', '#closeSchedule'],
  ['#whatif, #targets, #landscape, #phases, #streets-panel, #help-panel, #fit-panel, #req-panel, #options-strip, #finder, #mt-panel, #room-panel, #comments-panel, #rain-panel, #refmodel-panel, #noise-panel, #energy-balance-panel, #climate-shift-panel, #wind-filter-panel, #street-section-panel, #roof-uses-panel', '[id$="-close"]'],
];
/** Windows of older modules that cover the screen with a layer of their own. They are treated like pop-ups: they take the keyboard, keep it and give it back. */
const LAYERS = '#send-to-revit-dialog, #revit-live-panel, #cad-inspector-modal, #residential-brief-drawer', LAYER_X = '#revitDlgClose, #revitLiveClose, #cad-close, #res-brief-close';
const seen = (el) => el && !el.hidden && el.getClientRects().length > 0;
const shown = () => PANELS.flatMap(([q, x]) => [...document.querySelectorAll(q)].filter(seen).map((el) => ({ el, x })));
const shut = ({ el, x }) => { const b = el.querySelector(x); if (b) b.click(); else { el.style.display = 'none'; } };
const FIELD = 'button:not(:disabled), a[href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
export const reach = (root) => [...root.querySelectorAll(FIELD)].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden')
  .filter((n, _i, all) => n.type !== 'radio' || !n.name || n.checked || !all.some((m) => m.type === 'radio' && m.name === n.name && m.checked));      // Tab stops once in a group of round buttons
const DIALOG = '.modal-bg, #over, #modalNewProject, #modalDescribeProject';

/** A pop-up takes the keyboard when it opens, Tab stays inside, and the button that opened it gets it back. */
export function holdFocus(host, { close = null, label = '' } = {}) {
  const box = host.querySelector('.modal') || host, back = document.activeElement;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  const head = box.querySelector('h2, h3'); if (head && !box.hasAttribute('aria-labelledby')) { head.id ||= `dlg-${Math.random().toString(36).slice(2, 8)}`; box.setAttribute('aria-labelledby', head.id); } else if (label) box.setAttribute('aria-label', label);
  if (close && !box.querySelector('[data-dlg-x]')) { const x = document.createElement('button'); x.type = 'button'; x.className = 'dlg-x'; x.dataset.dlgX = ''; x.setAttribute('aria-label', tr('common.close', 'Close')); x.innerHTML = '<svg class="li" aria-hidden="true"><use href="#li-close"/></svg>'; x.onclick = (e) => { e.stopPropagation(); close(); }; box.append(x); }
  if (!box.contains(document.activeElement)) { const f = reach(box), first = f.find((n) => n.matches('input, select, textarea')) || box.querySelector('.btn.primary:not(:disabled)') || f[0]; if (first) first.focus({ preventScroll: true }); else { box.tabIndex = -1; box.focus(); } }
  const tab = (e) => {
    if (e.key !== 'Tab' || !host.isConnected) return;
    const top = [...document.querySelectorAll('.modal-bg')].at(-1); if (top && top !== host) return;
    const f = reach(box); if (!f.length) return; const a = document.activeElement, i = f.indexOf(a);
    if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === f.length - 1)) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); }
  };
  document.addEventListener('keydown', tab, true);
  return () => {
    document.removeEventListener('keydown', tab, true); const lost = () => !document.activeElement || document.activeElement === document.body;
    if (!lost()) return;
    if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    // the button that opened it is gone, as in a menu that has closed: the button of that menu, or the first one of the page
    if (lost()) ['#btn-all-tools', '#acct-btn', '#btnImport', 'main button', 'button'].map((q) => [...document.querySelectorAll(q)].find((n) => n.getClientRects().length && !n.closest('.modal-bg'))).find(Boolean)?.focus({ preventScroll: true });
  };
}
const free = new Map(), clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** Boxes and lists without a name of their own get the words that stand before them on the screen; signs like "×" get a word. */
export function nameControls(root) {
  for (const e of root.querySelectorAll('input:not([type=hidden]), select, textarea, button')) {
    if (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.labels?.length || e.title && !e.matches('button')) continue;
    if (e.matches('button')) { const w = clean(e.textContent); if (/^[×✕✖]$/.test(w) || !w && /close/i.test(e.id)) e.setAttribute('aria-label', tr(/close/i.test(e.id) || e.matches('[data-close-drawer]') ? 'common.close' : 'common.remove', /close/i.test(e.id) || e.matches('[data-close-drawer]') ? 'Close' : 'Remove')); continue; }
    let name = '';
    for (let n = e, up = 0; !name && n && n !== root && up < 4; n = n.parentElement, up++) for (let b = n.previousSibling; b && !name; b = b.previousSibling) if (!(b.nodeType === 1 && b.querySelector?.('input, select, textarea'))) name = clean(b.nodeType === 1 && b.matches('input, select, textarea, script, style') ? '' : b.textContent);
    name = name.length > 90 ? '' : name; const more = clean(e.placeholder); if (name || more) e.setAttribute('aria-label', name && more && more.length < 40 ? `${name} (${more})` : name || more);
  }
}
/** A side panel that opens: a part of the page with a name. The keyboard goes to its heading when it was opened with a button, not from the drawing. */
function enter({ el }) {
  const head = el.querySelector('h1, h2, h3, h4, b, strong, .drawer-title');
  if (!el.getAttribute('role')) el.setAttribute('role', 'region');
  if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && head) { head.id ||= `pn-${Math.random().toString(36).slice(2, 8)}`; el.setAttribute('aria-labelledby', head.id); }
  if (!el.getAttribute('aria-label') && !clean(document.getElementById(el.getAttribute('aria-labelledby'))?.textContent)) { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (clean(w.currentNode.textContent).length > 2 && !w.currentNode.parentElement.closest('button, script, style')) { el.removeAttribute('aria-labelledby'); el.setAttribute('aria-label', clean(w.currentNode.textContent).slice(0, 80)); break; } }
  nameControls(el); const at = document.activeElement;
  if (el.contains(at) || !at || at !== document.body && !at.matches('button, a, [role="button"], summary') || at.closest('.trans-btn, #top-transform-toolbar')) return;
  if (at === document.body && !el.matches(':focus-within') && !entered) return;
  const to = head && head.getClientRects().length ? head : el; if (!to.matches('button, a, input')) to.tabIndex = -1; to.focus({ preventScroll: true });
}
let entered = false;          // the last press was on a button of the tools list, which has closed since
/** Watches for pop-ups that any module adds to the page. */
export function watchDialogs() {
  const add = (n) => {
    if (n.nodeType !== 1 || free.has(n)) return;
    if (n.matches(LAYERS)) { if (!n.querySelector('h2, h3')) n.setAttribute('aria-label', [...n.querySelectorAll('div')].find((d) => !d.children.length && d.textContent.trim())?.textContent.trim() || ''); nameControls(n); free.set(n, holdFocus(n)); return; }
    if (!n.matches('.modal-bg')) return;
    free.set(n, holdFocus(n, { close: () => { const c = [...n.querySelectorAll('.acts button, [id$="Close"], [id$="Cancel"], [id$="-close"]')].find((b) => /close|cancel|not now|إغلاق|إلغاء|ليس الآن/i.test(b.textContent + b.id)); if (c) c.click(); else n.dispatchEvent(new MouseEvent('click', { bubbles: false })); } }));
  };
  const gone = (n) => { const f = free.get(n); if (f) { free.delete(n); f(); } };
  document.querySelectorAll(`.modal-bg, ${LAYERS}`).forEach(add);
  new MutationObserver((l) => l.forEach((m) => { m.removedNodes.forEach(gone); m.addedNodes.forEach(add); })).observe(document.body, { childList: true });
}

export function setupPanels({ toolOn }) {
  watchDialogs();
  let before = new Set(), due = 0, opener = null, held = null, letGo = null;
  const look = () => {
    due = 0; const over = document.getElementById('over');
    if (over !== held) { letGo?.(); held = over; letGo = over ? holdFocus(over) : null; }                 // money, drawings and compare cover the screen
    const now = shown(), fresh = now.filter((p) => !before.has(p.el));
    if (fresh.length) { const keep = fresh.at(-1); if (!keep.el.contains(document.activeElement)) opener = document.activeElement; for (const p of now) if (p.el !== keep.el && !p.el.contains(keep.el)) shut(p); enter(keep); } else now.forEach((p) => nameControls(p.el));
    before = new Set(shown().map((p) => p.el));
  };
  const soon = () => { if (!due) due = setTimeout(look, 0); };
  document.addEventListener('click', (e) => { entered = !!e.target.closest?.('#all-tools button, .spacio-dock-btn'); soon(); }); document.addEventListener('keyup', soon);
  look();
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const layer = document.querySelector(LAYERS), modal = [...document.querySelectorAll('.modal-bg')].at(-1) || layer, over = document.getElementById('over'), list = shown(), busy = toolOn(), sheet = document.getElementById('all-tools'), own = document.querySelector('#plan-edit:not([hidden]), #quick-start, #site-start, #spacio-first-run-guide'), menu = sheet && !sheet.hidden;
    setTimeout(() => {
      if (modal) { if (modal.isConnected) (modal.querySelector(`[data-dlg-x], ${LAYER_X}`) || modal).click(); return; }
      if (menu || busy || own && seen(own) || own && !own.isConnected) return;
      const top = list.at(-1);
      if (top) { if (seen(top.el)) shut(top); before = new Set(shown().map((p) => p.el)); if ((document.activeElement === document.body || !seen(document.activeElement)) && opener?.isConnected && seen(opener)) opener.focus({ preventScroll: true }); return; }
      if (over?.isConnected) over.querySelector('#overClose, .over-h [data-close], .over-h .x, .over-h button[aria-label]')?.click();
    }, 0);
  }, true);
}
