// Arabic for screens whose text is written in English in the page: each piece of text is looked up in the `ui.` part of the
// dictionaries when it appears. English pages are never touched. What has no translation stays English, kept in reading order.
import { getLocale, onLocaleChange, tx } from './i18n.js';

const SKIP = 'script,style,textarea,svg,[data-no-i18n],[data-i18n]';
const ATTRS = ['title', 'placeholder', 'aria-label'];
const LETTER = /[A-Za-z]/, ARABIC = /[\u0600-\u06ff]/;

// words that other screens already have in Arabic
const KNOWN = ['panel', 'ui', 'design', 'checks.rule', 'unittype', 'preset', 'field', 'status'];
const UNITS = { m: 'م', 'm²': 'م²', 'm³': 'م³', pts: 'نقاط', st: 'طوابق', 'st.': 'طوابق' };
/** Latin names, file endings and codes inside an Arabic sentence, each kept as one left-to-right run. */
const isolate = (s) => (/[\u2066-\u2069]/.test(s) || !ARABIC.test(s) ? s : s.replace(/\.?[A-Za-z][\w.+/:-]*(?:\s[A-Za-z0-9][\w.+/:-]*)*(?:\s\(\.\w+\))?/g, (q) => { const end = /[.:]$/.exec(q)?.[0] || ''; return `\u2066${end ? q.slice(0, -1) : q}\u2069${end}`; }));
function lookUp(s) {
  const size = /^([\d.,≤≥±+−\-×\s]*\d)\s?(m²|m³|m|pts|st\.?)$/.exec(s);
  if (size) return `\u2066${size[1]}\u2069 ${UNITS[size[2]]}`;
  for (const ns of KNOWN) { const q = tx(ns, s); if (q !== s) return ns === 'panel' ? isolate(q) : q; }
  return s;
}

/** Arabic for one piece of text. Parts joined by " · " are looked up one by one when the whole is not known. */
export function uiText(english) {
  if (getLocale() !== 'ar' || !LETTER.test(english)) return english;
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(english), one = core.replace(/\s+/g, ' ');
  let out = lookUp(one);
  if (out === one && one.includes(' · ')) out = one.split(' · ').map((p) => { const q = lookUp(p.trim()); return q === p.trim() && LETTER.test(q) ? `\u2066${q}\u2069` : q; }).join(' · ');
  if (out === one && !ARABIC.test(one)) out = `\u2066${one}\u2069`;      // still English: one left-to-right run, so units and full stops stay in place
  return before + out + after;
}

const seen = new WeakMap(), attrs = new WeakMap();
function textNode(n) {
  const was = seen.get(n), english = was && n.data === was.out ? was.english : n.data;
  if (!LETTER.test(english) || n.parentElement?.closest(SKIP)) return;
  const out = uiText(english);
  if (out === english && !was) return;
  seen.set(n, { english, out });
  if (n.data !== out) n.data = out;
}
function attributes(el) {
  if (el.closest('[data-no-i18n]')) return;
  const kept = attrs.get(el) || {};
  for (const a of ATTRS) {
    const now = el.getAttribute(a);
    if (!now || el.hasAttribute(`data-i18n-${a}`)) continue;
    const english = kept[a] && now === kept[a].out ? kept[a].english : now, out = uiText(english);
    if (out === english && !kept[a]) continue;
    kept[a] = { english, out }; attrs.set(el, kept);
    if (now !== out) el.setAttribute(a, out);
  }
}
function walk(node) {
  if (node.nodeType === 3) { textNode(node); return; }
  if (node.nodeType !== 1 || node.matches('script,style,svg')) return;
  attributes(node);
  for (const c of [...node.childNodes]) walk(c);
}

/** Keeps everything inside `root` in the chosen language, now and whenever its text changes. */
export function autoTranslate(root) {
  if (!root) return;
  const all = () => walk(root);
  new MutationObserver((list) => {
    if (getLocale() !== 'ar') return;
    for (const m of list) { if (m.type === 'characterData') textNode(m.target); else if (m.type === 'attributes') attributes(m.target); else m.addedNodes.forEach(walk); }
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  onLocaleChange(all);
  if (getLocale() === 'ar') all();
}
