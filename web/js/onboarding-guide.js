// T-029: 7-step First-Run Guide for REA Spacio (mirrors Masterplan Twin T-022 style).
// Hosted mode stores "Don't show again" per user on the server (/api/onboarding/guide);
// Local mode stores it in localStorage only.
import { t, onLocaleChange } from './i18n.js';

const LOCAL_DISMISS_KEY = 'spacio_guide_dismissed';

export const GUIDE_STEPS = [
  { id: 'plot', at: 'btool-plot', titleKey: 'guide.step1.title', bodyKey: 'guide.step1.body', icon: '🗺️' },
  { id: 'massing', at: 'btool-building', titleKey: 'guide.step2.title', bodyKey: 'guide.step2.body', icon: '🏗️' },
  { id: 'kpis', at: 'pill-gfa', titleKey: 'guide.step3.title', bodyKey: 'guide.step3.body', icon: '📊' },
  { id: 'plans', at: 'tool-plans', titleKey: 'guide.step4.title', bodyKey: 'guide.step4.body', icon: '📐' },
  { id: 'daylight', at: 'tool-studies', titleKey: 'guide.step5.title', bodyKey: 'guide.step5.body', icon: '☀️' },
  { id: 'export', at: 'tool-export', titleKey: 'guide.step6.title', bodyKey: 'guide.step6.body', icon: '📦' },
  { id: 'render', at: 'btn-all-tools', titleKey: 'guide.step7.title', bodyKey: 'guide.step7.body', icon: '🎨' },
];

export async function readGuideDismissed({ hosted = false } = {}) {
  if (hosted) {
    try {
      const r = await fetch('/api/onboarding', { credentials: 'same-origin' });
      if (r.ok) {
        const d = await r.json();
        return !!d.guide_dismissed;
      }
    } catch { /* fall through */ }
    return false;
  }
  try {
    return localStorage.getItem(LOCAL_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export async function saveGuideDismissed(dismissed, { hosted = false } = {}) {
  if (hosted) {
    const r = await fetch('/api/onboarding/guide', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissed: !!dismissed }),
    });
    return r.ok;
  }
  try {
    if (dismissed) localStorage.setItem(LOCAL_DISMISS_KEY, '1');
    else localStorage.removeItem(LOCAL_DISMISS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function openFirstRunGuide({ hosted = false, startStep = 0, onClose = null } = {}) {
  document.getElementById('spacio-first-run-guide')?.remove();
  let stepIdx = Math.max(0, Math.min(GUIDE_STEPS.length - 1, startStep));
  let dontShow = false;

  const backdrop = document.createElement('div');
  backdrop.id = 'spacio-first-run-guide';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true'); backdrop.setAttribute('aria-label', t('guide.title'));
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:4500;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;';

  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = async () => {
    unsub();
    document.removeEventListener('keydown', onKey, true); document.querySelectorAll('.tour-at').forEach((e) => e.classList.remove('tour-at'));
    backdrop.remove();
    if (dontShow) {
      await saveGuideDismissed(true, { hosted });
    }
    onClose?.({ dismissed: dontShow });
  };

  const paint = () => {
    const st = GUIDE_STEPS[stepIdx];
    const pct = Math.round(((stepIdx + 1) / GUIDE_STEPS.length) * 100);
    backdrop.innerHTML = `<div class="spacio-guide-card" style="width:min(520px,calc(100vw - 24px));max-width:100%;background:#ffffff;color:#0f172a;border-radius:14px;box-shadow:0 24px 60px rgba(15,23,42,.28);border:1px solid #e2e8f0;overflow:hidden;box-sizing:border-box;">
      <div style="background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <div>
          <div style="font-size:16px;font-weight:700;">${t('guide.title')}</div>
          <div style="font-size:13px;color:#e2e8f0;margin-top:2px;">${t('guide.subtitle')}</div>
        </div>
        <button type="button" id="sgClose" aria-label="${t('guide.skip')}" style="background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:8px;width:40px;height:40px;cursor:pointer;font-size:18px;">×</button>
      </div>
      <div style="height:4px;background:#e2e8f0;"><div style="height:100%;width:${pct}%;background:#2563eb;transition:width .2s;"></div></div>
      <div style="padding:20px;">
        <div style="font-size:13px;font-weight:700;color:#1d4ed8;text-transform:uppercase;letter-spacing:.05em;">${t('guide.stepOf', { step: stepIdx + 1, total: GUIDE_STEPS.length })}</div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:8px;">
          <span style="font-size:26px;line-height:1;">${st.icon}</span>
          <h3 style="margin:0;font-size:17px;color:#0f172a;">${t(st.titleKey)}</h3>
        </div>
        <p style="margin:10px 0 0;font-size:13.5px;line-height:1.6;color:#334155;">${t(st.bodyKey)}</p>
        <div style="display:flex;gap:5px;margin-top:16px;">
          ${GUIDE_STEPS.map((_, i) => `<button type="button" data-sg-dot="${i}" aria-label="${t('guide.stepOf', { step: i + 1, total: GUIDE_STEPS.length })}"${i === stepIdx ? ' aria-current="step"' : ''} style="width:24px;height:6px;border-radius:999px;border:0;cursor:pointer;background:${i === stepIdx ? '#2563eb' : '#cbd5e1'};"></button>`).join('')}
        </div>
      </div>
      <div style="padding:12px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:#37474f;cursor:pointer;">
          <input type="checkbox" id="sgDontShow" ${dontShow ? 'checked' : ''}/> ${t('guide.dontShowAgain')}
        </label>
        <div style="display:flex;gap:8px;">
          ${stepIdx > 0 ? `<button type="button" class="btn sm" id="sgPrev">${t('guide.prev')}</button>` : ''}
          ${stepIdx < GUIDE_STEPS.length - 1
            ? `<button type="button" class="btn sm primary" id="sgNext">${t('guide.next')}</button>`
            : `<button type="button" class="btn sm primary" id="sgDone">${t('guide.done')}</button>`}
        </div>
      </div>
    </div>`;

    // the real button the step speaks about is lifted out of the shade; where it is not on the screen (phone), "All tools" is
    document.querySelectorAll('.tour-at').forEach((e) => e.classList.remove('tour-at'));
    const seen = (e) => e && e.getClientRects().length > 0, at = [st.at, 'btn-all-tools'].map((i) => document.getElementById(i)).find(seen);
    if (at) {
      at.classList.add('tour-at');
      const r = at.getBoundingClientRect(), ring = document.createElement('div'); ring.className = 'tour-ring'; ring.setAttribute('aria-hidden', 'true');
      ring.style.cssText = `left:${r.left - 6}px;top:${r.top - 6}px;width:${r.width + 12}px;height:${r.height + 12}px`; backdrop.append(ring);
    }

    backdrop.querySelector('#sgClose').onclick = close;
    const cb = backdrop.querySelector('#sgDontShow');
    if (cb) cb.onchange = (e) => { dontShow = !!e.target.checked; };
    const prev = backdrop.querySelector('#sgPrev');
    if (prev) prev.onclick = () => { stepIdx = Math.max(0, stepIdx - 1); paint(); };
    const next = backdrop.querySelector('#sgNext');
    if (next) next.onclick = () => { stepIdx = Math.min(GUIDE_STEPS.length - 1, stepIdx + 1); paint(); };
    const done = backdrop.querySelector('#sgDone');
    if (done) done.onclick = close;
    backdrop.querySelectorAll('[data-sg-dot]').forEach((d) => {
      d.onclick = () => { stepIdx = +d.dataset.sgDot; paint(); };
    });
  };

  const unsub = onLocaleChange(paint);
  paint();
  document.body.appendChild(backdrop);
  document.addEventListener('keydown', onKey, true);
  backdrop.querySelector('#sgNext')?.focus();
  return { close };
}
