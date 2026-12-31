// What a button costs, written on the button before it is pressed: "1 credit, 14 left". Nothing is written on the
// desktop version or with a subscription, where nothing is charged. The number comes from the price table of the account service.
import { hostedInfo, priceOf } from './util.js';
import { tr } from './i18n.js';

/** Every button that takes credits when its work is done, and the action it is counted as. */
export const PAID = [
  ['[data-x][data-cost]', (b) => `export ${b.dataset.x === 'send-revit' ? 'revit' : b.dataset.x.replace(/^client-board-html$/, 'client_board_html')}`],
  ['[data-run][data-cost]', (b) => `analysis ${b.dataset.run}`], ['[data-rerun]', (b) => `analysis ${b.dataset.rerun}`],
  ['#drSvg', 'export drawings svg'], ['#drDxf', 'export drawings dxf'], ['#drVecPdf', 'export drawings pdf'],
  ['#obExportPng', 'export option_board_png'], ['#obExportPdf', 'export option_board_pdf'], ['[data-ob-fly]', 'export flythrough'],
  ['#apReport', 'export feasibility_report'], ['#scExportXlsx', 'export scorecard'], ['#invExportXlsx', 'export investment_compare'],
  ['#cmpClimateRun', 'analysis compare'], ['#ns-run', 'analysis noise'], ['#wf-run', 'analysis wind'],
  ['#fit-towers', 'generate towers'], ['#fit-run', 'generate floor plans'], ['#mf-run, #mf-best', 'generate fixed-size homes'],
];

/** null when nothing is charged, else { left, price }: the credits that are left (null when the server did not say) and what one action takes. */
export function costNow(info, action = '') {
  if (!info?.hosted || info.status?.subscription?.active) return null;
  const n = info.status?.credits; return { left: n == null || !Number.isFinite(Number(n)) ? null : Number(n), price: priceOf(info, action) };
}
export function costText(c, pair = false) {
  if (!c || c.price === 0) return '';
  if (c.price > 1) return c.left == null ? tr('acct.n_other', '{n} credits', { n: c.price }) : tr('credit.left_n', '{k} credits, {n} left', { k: c.price, n: c.left });
  return c.left == null ? tr('credit.one', '1 credit') : pair ? tr('credit.pair', '1 credit when it connects, {n} left', { n: c.left }) : tr('credit.left', '1 credit, {n} left', { n: c.left });
}

export async function paintCosts(root = document) {
  const info = await hostedInfo();
  document.body.classList.toggle('credits-on', !!costNow(info));
  for (const [sel, action] of PAID) root.querySelectorAll(sel).forEach((b) => {
    if (b.dataset.cost === '0') { b.querySelector('.cost-tag')?.remove(); return; }
    let tag = b.querySelector('.cost-tag'); const text = costText(costNow(info, typeof action === 'function' ? action(b) : action), b.dataset.cost === 'pair');
    if (!text) { tag?.remove(); return; }
    if (!tag) { tag = document.createElement('span'); tag.className = 'cost-tag'; tag.dataset.noI18n = ''; b.append(tag); }
    if (tag.textContent !== text) tag.textContent = text;
  });
}
/** Keeps the words right on every screen that opens later. */
export function watchCosts() {
  let due = 0; const again = () => { if (!due) due = setTimeout(() => { due = 0; paintCosts(); }, 60); };
  hostedInfo().then((h) => { if (!h?.hosted) return; paintCosts(); new MutationObserver((l) => { if (l.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !n.classList.contains('cost-tag')))) again(); }).observe(document.body, { childList: true, subtree: true }); window.addEventListener('rea-credits', again); });
}
