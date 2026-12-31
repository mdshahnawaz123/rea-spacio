// The mix of homes in one obvious place: a percentage for each type and one Apply button. Sizes and the least and
// most share of a type stay where they were (Brief); only the shares are set here.
import { H, N, modal } from './util.js';
import { tr, tx } from './i18n.js';
import { UNIT_TYPES } from './model.js';
import { unitBounds } from './unit-program.js';

/** A new mix with other shares. Bounds that were set by hand move only as far as needed to hold the new share. */
export function mixWithShares(mix, shares) {
  const out = structuredClone(mix);
  for (const [k, row] of Object.entries(out)) {
    if (!(k in shares)) continue;
    const b = unitBounds(row), v = Number(shares[k]); row.share = v;
    if (v < b.minShare) row.minShare = v;
    if (v > b.maxShare) row.maxShare = v;
  }
  return out;
}
export const mixTotal = (shares) => Math.round(Object.values(shares).reduce((t, v) => t + (Number(v) || 0), 0) * 100) / 100;

export function openMix({ project, homes, apply }) {
  if (document.querySelector('.over-plan')) return Promise.resolve();
  const mix = project.units.mix, types = UNIT_TYPES.filter((t) => mix[t.key]), all = Object.values(homes || {}).reduce((a, b) => a + b, 0);
  const html = `<p>${H(tr('mix.what', 'How many of the homes should be of each type. The plans of all designs are drawn again to this mix.'))}</p>
    <div class="mix-head"><span></span><b>${H(tr('mix.want', 'You want'))}</b><b>${H(tr('mix.now', 'Drawn now'))}</b></div>
    ${types.map((t) => { const n = homes?.[t.key] || 0; return `<label class="mix-row"><span><i style="background:${t.css}"></i>${H(tx('unittype', t.label))}</span><span class="mix-in"><input type="number" min="0" max="100" step="1" inputmode="decimal" data-mix="${t.key}" value="${N(mix[t.key].share, 2)}"> %</span><span class="mix-now">${all ? H(tr('mix.now_n', '{n} homes, {p}%', { n: N(n), p: N(100 * n / all, 0) })) : '–'}</span></label>`; }).join('')}
    <p id="mix-sum" role="status"></p>`;
  const done = modal(tr('mix.title', 'Mix of homes'), html, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('mix.apply', 'Apply'), value: 'go', primary: true }]);
  document.querySelector('.modal-bg:last-of-type').classList.add('over-plan');
  const box = document.querySelector('.modal-bg:last-of-type .modal'), sum = box.querySelector('#mix-sum'), ok = box.querySelector('.btn.primary');
  const read = () => Object.fromEntries([...box.querySelectorAll('[data-mix]')].map((i) => [i.dataset.mix, i.value.trim() === '' ? 0 : Number(i.value)]));
  let shares = read();
  const check = () => { shares = read(); const t = mixTotal(shares), bad = Object.values(shares).some((v) => !(v >= 0 && v <= 100)); ok.disabled = bad || t !== 100; sum.className = ok.disabled ? 'bad' : ''; sum.textContent = t === 100 ? tr('mix.ok', 'Together 100%.') : t < 100 ? tr('mix.less', 'Together {t}%. Add {d}% more.', { t: N(t, 2), d: N(100 - t, 2) }) : tr('mix.more', 'Together {t}%. Take {d}% away.', { t: N(t, 2), d: N(t - 100, 2) }); };
  box.addEventListener('input', check); check();
  // Enter in a field applies only a mix that is complete
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-mix]')) { e.preventDefault(); e.stopPropagation(); if (!ok.disabled) ok.click(); } });
  return done.then((v) => { if (v === 'go') apply(mixWithShares(mix, shares)); });
}
