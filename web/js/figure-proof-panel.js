// "How is this calculated?": a figure of the top bar is a button; it opens the steps behind it (figure-proof.js).
import { H, modal } from './util.js';
import { tr, tx } from './i18n.js';
import { FIGURES, explainFigure, assumedInputs } from './figure-proof.js';

const CSS = `
#spacio-top-bar .metric-pill-inner[role=button]{cursor:pointer}#spacio-top-bar .metric-pill-inner[role=button]:hover .metric-title{text-decoration:underline;text-underline-offset:3px}
#spacio-top-bar .metric-pill-inner[role=button]:focus-visible{outline:2px solid #0f4c4a;outline-offset:3px;border-radius:4px}
.figure-proof{font-size:14px;line-height:1.45}.figure-proof .fp-value{font-size:22px;font-weight:700;margin:0;font-variant-numeric:tabular-nums}.figure-proof p{margin:4px 0 10px}
.figure-proof h4{font-size:14px;margin:16px 0 4px}.figure-proof table{width:100%;border-collapse:collapse}.figure-proof td,.figure-proof th{padding:7px 0;border-bottom:1px solid #e3e8ea;vertical-align:top;text-align:start;font-weight:400}
.figure-proof td.n{text-align:end;white-space:nowrap;padding-inline-start:12px;font-variant-numeric:tabular-nums}.figure-proof small{display:block;font-size:13px;color:#51606b}.figure-proof tr.sum>*{font-weight:700;border-bottom:0}
.figure-proof .fp-bad{color:#8c2620;font-weight:600}.figure-proof .fp-warn{background:#fdf6e3;border:1px solid #ecd9a8;border-radius:6px;padding:8px 10px;color:#5f4205}
.figure-proof .fp-assumed{color:#7a5200;font-weight:600}.figure-proof button.fp-change{min-height:40px;min-width:40px;padding:4px 10px;border:1px solid #0f4c4a;border-radius:6px;background:#fff;color:#0f4c4a;font:600 13px/1.2 inherit;font-family:inherit;cursor:pointer}
.figure-proof button.fp-change:focus-visible{outline:2px solid #0f4c4a;outline-offset:2px}`;
const useName = (u) => tx('ui', u);
const typeName = (l) => tx('unittype', l);

export function figureProofHTML(e) {
  const rows = (list, sum) => `<table>${list.map((s) => `<tr><th scope="row">${H(s.label)}${s.note ? `<small>${H(s.note)}</small>` : ''}</th><td class="n">${H(s.text)}</td></tr>`).join('')}${sum ? `<tr class="sum"><th scope="row">${H(sum.label)}</th><td class="n">${H(sum.text)}</td></tr>` : ''}</table>`;
  const from = { drawn: tr('figure.src_drawn', 'measured from the drawing'), set: tr('figure.src_set', 'set in this project'), assumed: tr('figure.src_assumed', 'starting value of the app') }, guess = assumedInputs(e);
  return `<div class="figure-proof">${e.value ? `<p class="fp-value" dir="auto">${H(e.value)}</p>` : ''}${e.about ? `<p>${H(e.about)}</p>` : ''}${e.problem ? `<p class="fp-bad" role="note">${H(e.problem)}</p>` : ''}
    ${e.steps.length ? `<h4>${H(tr('figure.steps', 'How it is worked out'))}</h4>${rows(e.steps, e.sum)}` : ''}
    ${e.planned ? `<h4>${H(tr('figure.where', 'Where the bays are'))}</h4>${rows(e.planned, e.plannedSum)}` : ''}
    ${e.inputs.length ? `<h4>${H(tr('figure.inputs', 'What it rests on'))}</h4>${guess.length ? `<p class="fp-warn">${H(tr('figure.guess', '{n} of {m} values are still starting values of the app. Check them before you use this figure.', { n: guess.length, m: e.inputs.length }))}</p>` : ''}
      <table>${e.inputs.map((i, k) => `<tr><th scope="row">${H(i.name)}<small class="${i.source === 'assumed' ? 'fp-assumed' : ''}">${H(i.text)}, ${H(from[i.source])}</small></th><td class="n">${e.inputs.findIndex((q) => q.open === i.open) === k ? `<button type="button" class="fp-change" data-change="${H(i.open)}" aria-label="${H(tr('figure.change_what', 'Change {what}', { what: e.inputs.filter((q) => q.open === i.open).map((q) => q.name).join(', ') }))}">${H(tr('figure.change', 'Change'))}</button>` : ''}</td></tr>`).join('')}</table>` : ''}</div>`;
}

/** deps: { state: () => S, open: (where) => void }. where: 'plot' | 'building' | 'mix' | 'parking' | 'brief' */
export function setupFigureProof({ state, open }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); let busy = false;
  const show = async (key) => {
    const S = state(); if (busy || !S.D || !S.project) return; busy = true;
    try {
      const e = explainFigure(key, S.project, S.D, tr, { useName, typeName });
      const answer = modal(e.title, figureProofHTML(e), [{ label: tr('common.close', 'Close'), value: null, primary: true }]), bg = [...document.querySelectorAll('.modal-bg')].at(-1);
      bg.addEventListener('click', (ev) => { const b = ev.target.closest('[data-change]'); if (b) { bg.querySelector('.acts [data-i]').click(); setTimeout(() => open(b.dataset.change), 0); } });
      await answer;
    } finally { busy = false; }
  };
  for (const key of FIGURES) {
    const el = document.querySelector(`#pill-${key} .metric-pill-inner`); if (!el) continue;
    el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-haspopup', 'dialog'); el.title = tr('figure.press', 'How is this calculated?');
    el.addEventListener('click', () => show(key)); el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); show(key); } });
  }
  return { show };
}
