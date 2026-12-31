// Web version only: the account button (credits or plan), its menu, and what is said when the credits are used up.
// Every price, limit and address comes from the account service through hostedInfo().plans; nothing of that is written here.
import { H, hostedInfo, modal, priceOf, toast } from './util.js';
import { getLocale, onLocaleChange, tr } from './i18n.js';

const day = (iso) => { const d = new Date(iso || ''); return Number.isNaN(+d) ? '' : d.toLocaleDateString(getLocale() === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
const isPro = (info) => !!info?.status?.subscription?.active;
const left = (info) => { const n = info?.status?.credits; return n == null || !Number.isFinite(Number(n)) ? null : Number(n); };
const count = (n) => tr(`acct.n_${new Intl.PluralRules(getLocale()).select(n)}`, n === 1 ? '1 credit' : '{n} credits', { n });          // Arabic has six forms
/** The account pages in the language of this page (the page with the plans is in English only). */
const own = (url) => (url && getLocale() === 'ar' && !/\/(pricing|contact)\b/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}lang=ar` : url || '');
/** What is up with the subscription: null while all is well. pay: a payment is missing, so the card comes first and no second subscription is offered. */
export function planState(info) {
  const sub = info?.status?.subscription || {}, on = !!sub.active, manage = info?.plans?.links?.manage || (info?.account_url ? `${info.account_url}/billing/portal` : ''), card = manage && own(`${manage}${manage.includes('?') ? '&' : '?'}to=card`), end = day(sub.ends_at);
  const state = sub.state || (on && sub.status && sub.status !== 'active' ? 'ending' : '');
  if (state === 'past_due') return { state, pay: true, href: card, link: tr('acct.card', 'Update your card'), text: on ? tr('acct.past_due', 'The last payment did not go through. Pro goes on for now; please update your card.') : tr('acct.past_due_off', 'The last payment did not go through, so your credits count again. Please update your card.') };
  if (state === 'paused') return { state, pay: true, href: own(manage), link: tr('acct.manage', 'Manage the subscription'), text: tr('acct.paused', 'Your subscription is paused, so your credits count.') };
  if (state === 'ending') return { state, text: end || day(sub.period_end) ? tr('acct.until', 'Ends on {day}. After that your credits count again.', { day: end || day(sub.period_end) }) : tr('acct.until_soon', 'Cancelled, and ends soon. After that your credits count again.') };
  if (state === 'ended' && !on) return { state, text: tr('acct.ended', 'Your subscription has ended, so your credits count again.') };
  return null;
}
/** The words on the button: the plan, or the credits that are left. */
export const accountWords = (info) => (isPro(info) ? tr('acct.pro', 'Pro') : left(info) == null ? tr('acct.account', 'Account') : count(left(info)));
/** The plans with their prices as the account service gives them: "10 USD a month". */
export const planLines = (plans) => (plans?.plans || []).map((p) => (p.per === 'year' ? tr('acct.per_year', '{price} {currency} a year', { price: p.price, currency: p.currency }) : tr('acct.per_month', '{price} {currency} a month', { price: p.price, currency: p.currency })));
/** The name of a paid action in the language of the page. */
export function actionName(info, action) {
  const row = info?.plans?.actions?.find((a) => a.app === 'spacio' && (a.action.endsWith('*') ? String(action).startsWith(a.action.slice(0, -1)) : a.action === action));
  return row ? (getLocale() === 'ar' ? row.ar : row.en) : '';
}

/** Said when a paid action is asked for and the credits do not cover it. It can always be closed, and nothing is lost by closing it. */
export async function showUpgrade({ info, action = '', left: n = 0, plansUrl = '' }) {
  const plans = info?.plans, need = priceOf(info, action), name = actionName(info, action), lines = planLines(plans), url = plans?.links?.plans || plansUrl, buy = plans ? plans.can_subscribe : !!url;
  const up = planState(info), pay = up?.pay && up.href;                 // a subscription is there already: it is put right, never bought a second time
  const what = name ? tr('upgrade.for', '“{name}” needs {need}, and you have {left}.', { name, need: count(need), left: count(n) }) : tr('upgrade.any', 'This needs {need}, and you have {left}.', { need: count(need), left: count(n) });
  const html = `<div class="up-box"><p class="up-what">${H(what)}</p>
    <p>${H(tr('upgrade.safe', 'Nothing was charged. You can go on drawing, changing, comparing and saving, and the project file stays free.'))}</p>
    ${pay ? `<div class="up-plan"><b>${H(tr('acct.pro', 'Pro'))}</b><span>${H(up.text)}</span></div>` : buy ? `<div class="up-plan"><b>${H(tr('acct.pro', 'Pro'))}</b>${lines.length ? `<span class="up-price">${lines.map((l) => `<span>${H(l)}</span>`).join('')}</span>` : ''}
      <span>${H(tr('upgrade.pro', 'No credit limit in ArchiTwin Concept and ArchiTwin Hub. Paddle takes the payment, and you can cancel at any time.'))}</span></div>`
    : `<p>${H(tr('upgrade.closed', 'Subscriptions cannot be bought yet. Write to us and we will help you.'))}</p>`}</div>`;
  const go = await modal(tr('upgrade.title', 'Your credits are used up'), html, [{ label: tr('credit.not_now', 'Not now'), value: null },
    pay ? { label: up.link, value: 'pay', primary: true } : buy ? { label: tr('upgrade.plans', 'See the plans'), value: 'plans', primary: true } : { label: tr('upgrade.contact', 'Write to us'), value: 'contact', primary: true }]);
  const to = go === 'pay' ? up.href : go === 'plans' ? url : go === 'contact' ? plans?.links?.contact : '';
  if (to) window.open(to, '_blank', 'noopener');
}

/** The button and its menu. before: called before signing out, gives false when something is not saved yet. rename: changes the name others see.
 *  phone: on a narrow screen the button stands before this element instead (the top bar has no room for it). */
export async function mountAccountMenu(host, { before = async () => true, rename = null, where = 'append', phone = null } = {}) {
  let info = await hostedInfo(); if (!info.hosted || !host || document.getElementById('acct-btn')) return null;
  const btn = document.createElement('button'), pop = document.createElement('div');
  btn.type = 'button'; btn.id = 'acct-btn'; btn.dataset.noI18n = ''; btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'acct-pop');
  pop.id = 'acct-pop'; pop.hidden = true; pop.dataset.noI18n = ''; pop.setAttribute('role', 'dialog');
  const narrow = window.matchMedia('(max-width: 760px)'), stand = () => { if (phone && narrow.matches) phone.before(btn); else host[where](btn); };
  stand(); document.body.append(pop); if (phone) narrow.addEventListener('change', () => { show(false, false); stand(); });
  const paint = () => {
    const words = accountWords(info); if (btn.dataset.words !== words) { btn.dataset.words = words; btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.8-4 3.800-6 7.500-6s6.700 2 7.500 6"/></svg><span>${H(words)}</span>`; }
    const up = planState(info); btn.classList.toggle('needs-look', !!up?.pay);
    btn.setAttribute('aria-label', tr('acct.button', 'Your account: {words}', { words }) + (up?.pay ? `. ${up.text}` : '')); btn.title = up?.pay ? up.text : tr('acct.tip', 'Your account, credits and plan');
    if (!pop.hidden) fill();
  };
  function fill() {
    const st = info.status || {}, u = st.user || {}, pro = isPro(info), n = left(info), links = info.plans?.links || (info.account_url ? { account: `${info.account_url}/`, plans: `${info.account_url}/pricing`, manage: `${info.account_url}/billing/portal` } : {});
    const up = planState(info), lines = pro ? [] : planLines(info.plans);
    const link = (href, text) => (href ? `<a href="${H(href)}" target="_blank" rel="noopener">${H(text)}</a>` : '');
    const had = pop.contains(document.activeElement) ? [...pop.querySelectorAll('a, button')].indexOf(document.activeElement) : -1;
    pop.setAttribute('aria-label', tr('acct.title', 'Your account'));
    pop.innerHTML = `<div class="acct-who"><b><bdi>${H(u.name || tr('acct.title', 'Your account'))}</bdi></b>${u.email ? `<span><bdi>${H(u.email)}</bdi></span>` : ''}</div>
      <div class="acct-left"><b>${H(pro ? tr('acct.pro_on', 'Pro, no credit limit') : n == null ? tr('acct.unknown', 'Your credits cannot be shown at the moment.') : tr('acct.have', '{credits} left', { credits: count(n) }))}</b>
        <span>${H(pro ? (up ? up.text : tr('acct.pro_d', 'Covers ArchiTwin Concept and ArchiTwin Hub.')) : tr('acct.free_d', 'Used for studies, exports, reports and links. The button says so before you press it. Drawing, saving and comparing are free.'))}</span>${!pro && up ? `<span class="acct-up">${H(up.text)}</span>` : ''}</div>
      <nav>${up?.pay && up.state === 'past_due' ? link(up.href, up.link) : ''}${pro || up?.pay ? link(own(links.manage), tr('acct.manage', 'Manage the subscription')) : link(links.plans, lines[0] ? tr('acct.plans_from', 'Plans, {price}', { price: lines[0] }) : tr('acct.plans', 'Plans and prices'))}
        ${link(own(links.account), tr('acct.page', 'Account page'))}${rename ? `<button type="button" data-do="name">${H(tr('acct.name', 'Change the name others see'))}</button>` : ''}
        <button type="button" data-do="out">${H(tr('acct.sign_out', 'Sign out'))}</button></nav>`;
    if (had >= 0) pop.querySelectorAll('a, button')[had]?.focus();
  }
  const place = () => { const b = btn.getBoundingClientRect(), w = pop.offsetWidth, x = document.documentElement.dir === 'rtl' ? b.left : b.right - w; pop.style.top = `${Math.round(Math.max(8, Math.min(b.bottom + 6, innerHeight - pop.offsetHeight - 8)))}px`; pop.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px`; };
  function show(on, back = true) {
    if (on === !pop.hidden) return;
    pop.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (on) { fill(); place(); pop.querySelector('a, button')?.focus(); renew(); } else if (back) (btn.getClientRects().length ? btn : document.getElementById('btn-all-tools'))?.focus();
  }
  btn.onclick = (e) => { e.stopPropagation(); show(pop.hidden); };
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); show(false); return; }
    const f = e.key === 'Tab' ? [...pop.querySelectorAll('a, button')] : []; if (f.length && document.activeElement === (e.shiftKey ? f[0] : f.at(-1))) { e.preventDefault(); show(false); }      // on to the button, not out of the page
  });
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) show(false, false); }, true);
  pop.addEventListener('focusout', (e) => { if (!pop.hidden && e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== btn) show(false, false); });
  window.addEventListener('resize', () => { if (!pop.hidden) place(); });
  pop.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'name') { show(false); await rename(); return; }
    if (b.getAttribute('aria-busy') === 'true') return;
    b.setAttribute('aria-busy', 'true');
    try {
      if (!(await before())) { toast(tr('acct.unsaved', 'Your last change is not saved yet, so you were not signed out. Try again in a moment.'), 6000); return; }
      const r = await fetch('/api/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({}));
      if (!r.ok && r.status !== 401) throw new Error();
      location.href = j.next || links0();
    } catch { toast(tr('acct.out_failed', 'You are still signed in: the server did not answer. Try again.'), 6000); } finally { b.removeAttribute('aria-busy'); }
  });
  const links0 = () => info.plans?.links?.account || `${info.account_url || ''}/`;

  // the balance stays right: after every charge, and when the person comes back from the page with the plans
  let asked = Date.now();
  async function renew() {
    if (Date.now() - asked < 3000) return; asked = Date.now();
    const was = isPro(info), next = await hostedInfo(true); if (next.stale || !next.status) return;
    window.dispatchEvent(new Event('rea-credits'));
    if (!was && isPro(next)) toast(tr('acct.now_pro', 'Your subscription is active. Studies, exports, reports and links no longer use credits.'), 6000);
  }
  window.addEventListener('rea-credits', async () => { info = await hostedInfo(); paint(); });
  window.addEventListener('focus', renew);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renew(); });
  onLocaleChange(paint);
  paint();
  { const up = planState(info); let told = ''; try { told = sessionStorage.getItem('spacio.billing') || ''; } catch { /* blocked */ }
    if (up?.pay && told !== up.state) { toast(up.text, 9000); try { sessionStorage.setItem('spacio.billing', up.state); } catch { /* blocked */ } } }      // said once per visit; the button and its menu go on showing it
  return { btn, show };
}
