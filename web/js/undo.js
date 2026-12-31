// Undo and Redo in the top bar, and a message with an Undo button: undoToast('Building deleted').
// Any module may import undoToast; it undoes exactly the step it speaks of and goes away when that step is no longer the last one.
import { H } from './util.js';
import { tr } from './i18n.js';

let app = null, el = null, step = -1, timer = 0, until = 0;
const count = () => (app ? app.count() : 0);
export function hideUndoToast() { clearTimeout(timer); el?.remove(); el = null; }

/** text: what happened. more: [{ label, run }] further buttons. ms: at least 8000. Focus is not taken; Tab from the view reaches it, and it waits while it is used. */
export function undoToast(text, { ms = 10000, more = [] } = {}) {
  hideUndoToast(); document.querySelectorAll('.toast').forEach((t) => { t.style.display = 'none'; });       // one message at a time
  step = count(); const box = el = document.createElement('div'); box.className = 'undo-toast'; box.setAttribute('role', 'status');
  box.innerHTML = `<span>${H(text)}</span><button type="button" class="u">${H(tr('undo.undo', 'Undo'))}</button>${more.map((m, i) => `<button type="button" data-m="${i}">${H(m.label)}</button>`).join('')}<button type="button" class="x" aria-label="${H(tr('common.close', 'Close'))}">×</button>`;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const same = step === count(); hideUndoToast();
    if (b.classList.contains('u')) { if (same) app?.undo(); } else if (b.dataset.m != null) more[+b.dataset.m].run();
    document.getElementById('vp')?.focus({ preventScroll: true });
  });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); hideUndoToast(); document.getElementById('vp')?.focus(); } });
  document.body.append(box);
  const wait = Math.max(8000, ms); until = Date.now() + wait;
  const check = () => { if (el !== box) return; if (box.matches(':hover') || box.contains(document.activeElement)) until = Math.max(until, Date.now() + 3000); if (Date.now() >= until) hideUndoToast(); else timer = setTimeout(check, 400); }; timer = setTimeout(check, wait);
  return box;
}

const ICON = { undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12"/>', redo: '<path d="m15 7 5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12"/>' };
/** a: { undo(), redo(), canUndo(), canRedo(), count() } where count() is another number after every step. */
export function mountUndo(a) {
  app = a; document.getElementById('vp')?.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.shiftKey && el && e.target.id === 'vp') { e.preventDefault(); el.querySelector('.u').focus(); } });
  const pair = document.createElement('div'); pair.className = 'undo-pair'; pair.setAttribute('role', 'group');
  const button = (k, label, title) => `<button type="button" class="undo-btn" id="btn-${k}" data-i18n-title="undo.${k}_title" title="${H(title)}" aria-label="${H(label)}"><svg viewBox="0 2 24 24" aria-hidden="true">${ICON[k]}</svg><span data-i18n="undo.${k}">${H(label)}</span></button>`;
  pair.innerHTML = button('undo', tr('undo.undo', 'Undo'), tr('undo.undo_title', 'Undo the last step (Ctrl+Z)')) + button('redo', tr('undo.redo', 'Redo'), tr('undo.redo_title', 'Do it again (Ctrl+Y)'));
  const bar = document.getElementById('spacio-top-bar'); bar?.insertBefore(pair, document.getElementById('btn-quick-start'));
  const [u, r] = pair.children; u.onclick = () => app.undo(); r.onclick = () => app.redo(); syncUndo();
}
export function syncUndo() {
  if (!app) return; const u = document.getElementById('btn-undo'), r = document.getElementById('btn-redo');
  if (u) { u.disabled = !app.canUndo(); u.setAttribute('aria-label', tr('undo.undo', 'Undo')); u.parentElement.setAttribute('aria-label', tr('undo.pair', 'Undo and redo')); } if (r) { r.disabled = !app.canRedo(); r.setAttribute('aria-label', tr('undo.redo', 'Redo')); }
  if (el && step !== count()) hideUndoToast();
}
