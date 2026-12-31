// T-029: Lightweight i18n & RTL layer for REA Spacio (en / ar), matching Masterplan Twin T-023 conventions.
// No external translation service; numbers & dates formatted via Intl; exports keep English machine keys.
const STORAGE_KEY = 'spacio_lang';

const state = {
  lang: 'en',
  dicts: { en: {}, ar: {} },
  loaded: false,
  listeners: new Set(),
};

export function getLocale() {
  return state.lang;
}

export function isRTL(lang = state.lang) {
  return lang === 'ar';
}

export function registerDictionaries(enDict, arDict) {
  if (enDict && typeof enDict === 'object') state.dicts.en = { ...enDict };
  if (arDict && typeof arDict === 'object') state.dicts.ar = { ...arDict };
  state.loaded = true;
}

export async function loadLocales(baseUrl = '/locales') {
  if (state.loaded && Object.keys(state.dicts.en).length && Object.keys(state.dicts.ar).length) {
    return state.dicts;
  }
  const [enRes, arRes] = await Promise.all([
    fetch(`${baseUrl}/en.json`),
    fetch(`${baseUrl}/ar.json`),
  ]);
  if (!enRes.ok || !arRes.ok) {
    throw new Error('Failed to load locale dictionaries');
  }
  state.dicts.en = await enRes.json();
  state.dicts.ar = await arRes.json();
  state.loaded = true;
  return state.dicts;
}

export function t(key, vars = null) {
  const dict = state.dicts[state.lang] || state.dicts.en || {};
  let raw = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : (Object.prototype.hasOwnProperty.call(state.dicts.en || {}, key) ? state.dicts.en[key] : key);
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      raw = raw.replaceAll(`{${k}}`, String(v ?? ''));
    }
  }
  return raw;
}

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fill = (raw, vars) => (vars ? Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => String(v ?? '')), raw) : raw);

/** Text with its English written in place: English never depends on the dictionaries, so it cannot change. */
export function tr(key, english, vars = null) {
  return fill(state.lang === 'ar' && own(state.dicts.ar, key) ? state.dicts.ar[key] : english, vars);
}

export const slug = (english) => String(english).replaceAll('%', ' pct ').replaceAll('²', '2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * Translate a label that arrives as English data (field tables, check names). The key is `ns.slug(english)`;
 * the text decides, so two names with the same slug may have different keys;
 * an en.json value with {placeholders} in the same namespace also matches ("{name} entry connection").
 * Anything unknown is returned as it came, so the data itself stays English.
 */
export function tx(ns, english) {
  if (state.lang !== 'ar' || english === null || english === undefined) return english;
  const { ar } = state.dicts, { exact, patterns } = indexOf(ns), key = exact.get(String(english));
  if (key && own(ar, key)) return ar[key];
  for (const { k, names, re } of patterns) {
    const m = own(ar, k) && re.exec(english);
    // a place for a number ("{n} storeys") does not take a whole sentence that happens to end in "storeys"
    if (m && names.some((q, i) => /^[nmskhwdpgbc]$/.test(q) && /[A-Za-z]{3}/.test(m[i + 1]))) continue;
    if (m) return fill(ar[k], Object.fromEntries(names.map((n, i) => [n, tx('part', m[i + 1])])));
  }
  return english;
}
let index = { of: null, ns: new Map() };
/** English text → key of one namespace, and its texts with {placeholders} as expressions. Made once per dictionary. */
function indexOf(ns) {
  const { en } = state.dicts;
  if (index.of !== en) index = { of: en, ns: new Map() };
  if (!index.ns.has(ns)) {
    const exact = new Map(), patterns = [];
    for (const [k, text] of Object.entries(en)) {
      if (!k.startsWith(`${ns}.`)) continue;
      if (!text.includes('{')) { exact.set(text, k); continue; }
      const names = [], re = text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? (names.push(part), '(.+?)') : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
      patterns.push({ k, names, re: new RegExp(`^${re}$`) });
    }
    patterns.sort((a, b) => b.re.source.length - a.re.source.length);      // the most particular wording first: "{n} stairs above {m} storeys" before "{n} storeys"
    index.ns.set(ns, { exact, patterns });
  }
  return index.ns.get(ns);
}

/** Name of a design as shown: the generator's own names have Arabic, a name someone typed stays as typed. Never stored. */
export const designName = (name) => tx('design', name);

/** Keeps a signed or mixed left-to-right run in order inside Arabic text; does nothing in English. */
export const ltr = (s) => (state.lang === 'ar' ? `\u2066${s}\u2069` : String(s));
/** HTML attribute for text that may stay English inside an Arabic screen; empty in English. */
export const dirAuto = () => (state.lang === 'ar' ? ' dir="auto"' : '');

export function formatNumber(value, opts = {}) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const loc = state.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-US';
  return new Intl.NumberFormat(loc, opts).format(Number(value));
}

export function formatDate(value, opts = { year: 'numeric', month: 'short', day: 'numeric' }) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const loc = state.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-US';
  return new Intl.DateTimeFormat(loc, opts).format(d);
}

export function formatCurrency(value, currency = 'AED') {
  if (value == null || !Number.isFinite(Number(value))) return t('common.notSet');
  const loc = state.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-US';
  return new Intl.NumberFormat(loc, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value));
}

export function applyDocumentDirection(lang = state.lang) {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.lang = lang;
  html.dir = isRTL(lang) ? 'rtl' : 'ltr';
  document.body?.classList.toggle('rtl-mode', isRTL(lang));
}

export function applyTranslations(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key && t(key) !== key) el.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key && t(key) !== key) el.setAttribute('title', t(key));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key && t(key) !== key) el.setAttribute('placeholder', t(key));
  });
}

export function onLocaleChange(fn) {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}

export async function setLocale(nextLang, { persist = true } = {}) {
  const lang = nextLang === 'ar' ? 'ar' : 'en';
  state.lang = lang;
  applyDocumentDirection(lang);
  applyTranslations();
  if (persist && typeof localStorage !== 'undefined') {
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  }
  for (const fn of state.listeners) {
    try { fn(lang); } catch { /* ignore */ }
  }
  return lang;
}

export async function initI18n({ defaultLang = null } = {}) {
  try { await loadLocales('/locales'); } catch { /* fallback to keys if offline */ }
  let saved = defaultLang;
  if (!saved && typeof localStorage !== 'undefined') {
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
  }
  const urlLang = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('lang') : null;
  const lang = (urlLang === 'ar' || urlLang === 'en') ? urlLang : (saved === 'ar' ? 'ar' : 'en');
  await setLocale(lang, { persist: false });
  return lang;
}

export function mountLangToggle(hostEl, { onAfterChange = null } = {}) {
  if (!hostEl || document.getElementById('spacio-lang-toggle')) return null;
  const btn = document.createElement('button');
  btn.id = 'spacio-lang-toggle';
  btn.dataset.noI18n = '';
  btn.type = 'button';
  btn.className = 'btn sm';
  btn.style.cssText = 'padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;';
  const paint = () => {
    btn.textContent = t('lang.toggle');
    btn.setAttribute('aria-label', state.lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية');
  };
  btn.onclick = async () => {
    const next = state.lang === 'ar' ? 'en' : 'ar';
    await setLocale(next, { persist: true });
    paint();
    onAfterChange?.(next);
  };
  onLocaleChange(paint);
  paint();
  hostEl.appendChild(btn);
  return btn;
}
