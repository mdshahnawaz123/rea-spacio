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
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key));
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
