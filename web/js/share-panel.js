// "Share live link" for the client report (web version only): one private address per project that the client opens
// without an account. Updating keeps the same address, so the client always sees the latest version.
import { H, $, api, modal, toast, useCredit, hostedInfo } from './util.js';
import { isConfidential } from './confidential.js';
import { tr, getLocale } from './i18n.js';

const day = (s) => new Date(s * 1000).toLocaleDateString(getLocale() === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** The report draws pictures with both href forms; the server allows each only as embedded pictures. */
export const shareBody = (project, id, report, days) => ({ project_id: id ?? null, confidential: isConfidential(project), title: `${project.name || 'Project'}: feasibility study`, days, pages: report.pages, options: [...new Set(report.shownNames.map((n) => n.slice(0, 120)))] });

export async function mountShare(host, { state, build }) {
  const info = await hostedInfo();
  if (!info.hosted || !host.isConnected) return;                    // on this computer the PDF is the way to send it
  host.innerHTML = `<button class="btn" type="button">${tr('share.button', 'Share live link')}</button>`;
  api('/api/shares').then(({ shares }) => { const n = shares.filter((x) => x.project_id === state().id).reduce((t, x) => t + x.replies.length, 0), b = $('button', host); if (n && b) b.textContent = n === 1 ? tr('share.button_one', 'Share live link ({n} answer)', { n }) : tr('share.button_many', 'Share live link ({n} answers)', { n }); }).catch(() => {});
  $('button', host).onclick = async (e) => {
    const b = e.currentTarget, S = state();
    if (isConfidential(S.project)) { toast(tr('share.confidential', 'This project is confidential, so it cannot be shared by link.')); return; }
    b.disabled = true;
    try {
      const mine = (await api('/api/shares')).shares.filter((x) => x.project_id === S.id).sort((x, y) => y.updated - x.updated)[0];
      const money = S.reportHideFinance ? tr('share.money_out', 'Money is left out.') : tr('share.money_in', '<b>The money figures are included.</b> Tick "Leave money out of the report" first if the client should not see them.');
      const go = await modal(mine ? tr('share.title_have', 'Live link for this project') : tr('share.title_new', 'Share a live link'), `<div class="note">${tr('share.anyone', 'Anyone who has the link can open the report, without an account.')} ${money}</div>${mine ? `<p><input type="text" readonly value="${H(mine.url)}" aria-label="${tr('share.link', 'Live link')}" onfocus="this.select()"></p><p class="small muted">${mine.opened === 1 ? tr('share.opened_one', 'Opened {n} time.', { n: mine.opened }) : tr('share.opened_many', 'Opened {n} times.', { n: mine.opened })} ${tr('share.until', 'Works until {date}.', { date: H(day(mine.expires)) })}</p>${mine.replies.length ? `<h4 style="margin:10px 0 4px">${tr('share.answers', 'Answers from your client')}</h4><div style="max-height:32vh;overflow:auto">${[...mine.replies].reverse().map((a) => `<div class="card" style="margin-bottom:6px"><b>${H(a.choice)}</b><div class="small muted">${H(a.name)}, ${H(day(a.at))}</div>${a.comment ? `<div style="white-space:pre-wrap;overflow-wrap:anywhere">${H(a.comment)}</div>` : ''}</div>`).join('')}</div>` : `<p class="small muted">${tr('share.no_answers', 'No answers yet.')}</p>`}` : `<p class="small muted">${tr('share.thirty', 'It works for 30 days. You can update or stop it here at any time.')}</p>`}`,
        mine ? [{ label: tr('common.close', 'Close'), value: null }, { label: tr('share.stop', 'Stop sharing'), value: 'stop' }, { label: tr('share.copy', 'Copy link'), value: 'copy' }, { label: tr('share.update', 'Update report'), value: 'send', primary: true }] : [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('share.create', 'Create link'), value: 'send', primary: true }]);
      if (go === 'copy') return copy(mine.url);
      if (go === 'stop') { await api(`/api/shares/${mine.token}/stop`, { method: 'POST', body: '{}' }); toast(tr('share.stopped', 'Sharing stopped. The link no longer works.')); return; }
      if (go !== 'send' || !(await useCredit('export report_link'))) return;
      const res = await api(`/api/shares${mine ? `/${mine.token}` : ''}`, { method: 'POST', body: JSON.stringify(shareBody(S.project, S.id, await build(), 30)) });
      await copy(res.url);
    } catch (err) { toast(err.message, 5000); } finally { b.disabled = false; }
  };
}
async function copy(url) {
  try { await navigator.clipboard.writeText(url); toast(tr('share.copied', 'Link copied. Paste it into a message to your client.'), 4000); }
  catch { await modal(tr('share.yours', 'Your live link'), `<p><input type="text" readonly value="${H(url)}" aria-label="${tr('share.link', 'Live link')}" onfocus="this.select()"></p>`, [{ label: tr('common.close', 'Close'), value: null }]); }
}
