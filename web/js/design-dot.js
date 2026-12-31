// The dot on a design tab: hovering or tabbing to a tab with a red dot, or tapping it, says what is not met.
import { H } from './util.js';
import { tr, tx, designName } from './i18n.js';
import { failedInWords } from './check-words.js';

const CSS = `
#dot-why{position:fixed;z-index:130;width:max-content;max-width:min(360px,calc(100vw - 16px));background:var(--panel,#fff);color:var(--text,#17252b);border:1px solid var(--line,#d5dde0);border-radius:8px;box-shadow:0 8px 26px rgba(15,35,40,.22);padding:10px 12px;font-size:13px;line-height:1.45}
#dot-why b{display:block;margin:0 0 4px}#dot-why ul{margin:0;padding-inline-start:18px}#dot-why li{margin:0 0 3px;color:#8c2620}#dot-why li.soft{color:#6b4a06}
#dot-why button{margin-top:6px;min-height:40px;padding:0 12px;border:1px solid #0f4c4a;border-radius:7px;background:#fff;color:#0f4c4a;font:600 13px inherit;cursor:pointer}#dot-why button:focus-visible{outline:2px solid #0f4c4a;outline-offset:2px}`;

/** The reasons of a red dot: every failed check but the target floor area, which is a wish. */
export const dotReasons = (D) => failedInWords(D, tr, (r) => tx('checks.rule', r)).filter((c) => c.rule !== 'Target GFA');

/** deps: { host, figures: (altId) => D | Promise<D>, name: (altId) => string, openChecks: (altId) => void } */
export function setupDesignDots({ host, figures, name, openChecks }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  let box = null, of = null, timer = 0;
  const hide = () => { clearTimeout(timer); box?.remove(); box = null; of = null; };
  const later = (ms = 250) => { clearTimeout(timer); timer = setTimeout(hide, ms); };
  const place = () => {
    const tab = host.querySelector(`.alt[data-id="${CSS_ESC(of)}"]`); if (!tab || !box) return hide();
    const r = tab.getBoundingClientRect(), w = box.offsetWidth;
    box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`; box.style.top = `${r.bottom + 6}px`;
  };
  async function show(id) {
    if (of === id) { clearTimeout(timer); return; }
    hide(); of = id;
    box = document.createElement('div'); box.id = 'dot-why'; box.setAttribute('role', 'status');
    box.innerHTML = `<b><bdi>${H(designName(name(id)))}</bdi></b><span>${H(tr('dot.working', 'Looking up what is not met…'))}</span>`;
    box.onpointerenter = () => clearTimeout(timer); box.onpointerleave = () => later();
    document.body.append(box); place();
    let D = null; try { D = await figures(id); } catch (e) { console.error(e); }
    if (of !== id || !box) return;
    const why = D ? dotReasons(D) : [];
    const dot = host.querySelector(`.alt[data-id="${CSS_ESC(id)}"] .dot`); if (dot && D) dot.className = `dot ${why.length ? 'bad' : ''}`;
    if (!why.length) { if (!D) return hide(); box.innerHTML = `<b><bdi>${H(designName(name(id)))}</bdi></b>${H(tr('options.all_met', 'All checks met'))}`; return; }
    box.innerHTML = `<b>${H(tr('dot.title', 'Not met in {name}: {n}', { name: designName(name(id)), n: why.length }))}</b><ul>${why.slice(0, 5).map((c) => `<li class="${c.blocking ? '' : 'soft'}">${H(c.text)}</li>`).join('')}</ul>${why.length > 5 ? `<div>${H(tr('dot.more', '{n} more in the checks.', { n: why.length - 5 }))}</div>` : ''}<button type="button">${H(tr('dot.open', 'Open the checks'))}</button>`;
    box.querySelector('button').onclick = () => { hide(); openChecks(id); };
    place();
  }
  const badTab = (e) => { const t = e.target.closest?.('.alt'); return t && host.contains(t) && t.querySelector('.dot.bad, .dot.unknown') ? t : null; };
  host.addEventListener('pointerover', (e) => { if (e.pointerType === 'touch') return; const t = badTab(e); if (t) { clearTimeout(timer); if (of !== t.dataset.id) timer = setTimeout(() => show(t.dataset.id), 200); } else if (of) later(); });
  host.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') later(); });
  host.addEventListener('focusin', (e) => { const t = badTab(e); if (t?.matches(':focus-visible')) show(t.dataset.id); });
  host.addEventListener('focusout', () => { if (of) later(); });
  // on a phone there is no hover: a tap opens the design and says why it is red
  host.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') return; const t = badTab(e); if (t) setTimeout(() => show(t.dataset.id), 60); });
  document.addEventListener('pointerdown', (e) => { if (box && !box.contains(e.target) && !host.contains(e.target)) hide(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) hide(); });
  addEventListener('resize', hide);
  return { show, hide };
}
const CSS_ESC = (s) => (window.CSS?.escape ? window.CSS.escape(s) : String(s));
