// "Share live link" for the client report (web version only): one private address per project that the client opens
// without an account. Updating keeps the same address, so the client always sees the latest version.
import { H, $, api, modal, toast, creditDone, creditRefused, hostedInfo, me } from './util.js';
import { isLocalId } from './store.js';
import { cloudCopy } from './team-panel.js';
import { isConfidential } from './confidential.js';
import { tr, getLocale } from './i18n.js';
import { costNow, costText } from './credits.js';

const day = (s) => new Date(s * 1000).toLocaleDateString(getLocale() === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** The report draws pictures with both href forms; the server allows each only as embedded pictures. */
export const shareBody = (project, id, report, days) => ({ project_id: id ?? null, confidential: isConfidential(project), title: `${project.name || 'Project'}: feasibility study`, days, pages: report.pages, options: [...new Set(report.shownNames.map((n) => n.slice(0, 120)))] });

export async function mountShare(host, { state, build }) {
  const info = await hostedInfo();
  if (!info.hosted || !host.isConnected) return;                    // on this computer the PDF is the way to send it
  // a link belongs to the owner of a cloud project: anybody else is told so and never asked for a credit
  if (isLocalId(state().id)) {
    host.innerHTML = `<span class="share-why">${H(tr('share.local_only', 'This project is kept only on this computer. A live link needs a copy in your cloud account.'))}</span> <button class="btn" type="button" data-cloud>${H(tr('team.to_cloud', 'Make a cloud copy'))}</button>`;
    $('[data-cloud]', host).onclick = (e) => { e.currentTarget.disabled = true; cloudCopy(state(), me()).catch((err) => { toast(err.message, 5000); e.target.disabled = false; }); };
    return;
  }
  const role = state().role || (await api(`/api/projects/${state().id}/version`).catch(() => ({}))).role;
  if (role === 'editor' || role === 'viewer') { host.innerHTML = `<span class="share-why">${H(tr('share.owner_only', 'Only the owner of the project can make a live link.'))}</span>`; return; }
  let press = null;                                                  // one press, one credit: a second try after a lost answer keeps its number
  host.innerHTML = `<button class="btn" type="button">${tr('share.button', 'Share live link')}</button>`;
  api('/api/shares').then(({ shares }) => { const n = shares.filter((x) => x.project_id === state().id).reduce((t, x) => t + x.replies.length, 0), b = $('button', host); if (n && b) b.textContent = n === 1 ? tr('share.button_one', 'Share live link ({n} answer)', { n }) : tr('share.button_many', 'Share live link ({n} answers)', { n }); }).catch(() => {});
  $('button', host).onclick = async (e) => {
    const b = e.currentTarget, S = state();
    if (isConfidential(S.project)) { toast(tr('share.confidential', 'This project is confidential, so it cannot be shared by link.')); return; }
    b.disabled = true;
    const cost = costText(costNow(await hostedInfo(), 'export report_link')), withCost = (t) => (cost ? `${t} (${cost})` : t);
    try {
      const mine = (await api('/api/shares')).shares.filter((x) => x.project_id === S.id).sort((x, y) => y.updated - x.updated)[0];
      const money = S.reportHideFinance ? tr('share.money_out', 'Money is left out.') : tr('share.money_in', '<b>The money figures are included.</b> Tick "Leave money out of the report" first if the client should not see them.');
      const go = await modal(mine ? tr('share.title_have', 'Live link for this project') : tr('share.title_new', 'Share a live link'), `<div class="note">${tr('share.anyone', 'Anyone who has the link can open the report, without an account.')} ${money}</div>${mine ? `<p><input type="text" readonly value="${H(mine.url)}" aria-label="${tr('share.link', 'Live link')}" onfocus="this.select()"></p><p class="small muted">${mine.opened === 1 ? tr('share.opened_one', 'Opened {n} time.', { n: mine.opened }) : tr('share.opened_many', 'Opened {n} times.', { n: mine.opened })} ${tr('share.until', 'Works until {date}.', { date: H(day(mine.expires)) })}</p>${mine.replies.length ? `<h4 style="margin:10px 0 4px">${tr('share.answers', 'Answers from your client')}</h4><div style="max-height:32vh;overflow:auto">${[...mine.replies].reverse().map((a) => `<div class="card" style="margin-bottom:6px"><b>${H(a.choice)}</b><div class="small muted">${H(a.name)}, ${H(day(a.at))}</div>${a.comment ? `<div style="white-space:pre-wrap;overflow-wrap:anywhere">${H(a.comment)}</div>` : ''}</div>`).join('')}</div>` : `<p class="small muted">${tr('share.no_answers', 'No answers yet.')}</p>`}` : `<p class="small muted">${tr('share.thirty', 'It works for 30 days. You can update or stop it here at any time.')}</p>`}`,
        mine ? [{ label: tr('common.close', 'Close'), value: null }, { label: tr('share.stop', 'Stop sharing'), value: 'stop' }, { label: withCost(tr('share.update', 'Update report')), value: 'send' }, { label: tr('share.send_link', 'Send or copy the link'), value: 'copy', primary: true }] : [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: withCost(tr('share.create', 'Create link')), value: 'send', primary: true }]);
      if (go === 'copy') return shareBox(mine.url, S.project.name);
      if (go === 'stop') { await api(`/api/shares/${mine.token}/stop`, { method: 'POST', body: '{}' }); toast(tr('share.stopped', 'Sharing stopped. The link no longer works.')); return; }
      if (go !== 'send') return;
      const what = shareBody(S.project, S.id, await build(), 30), text = JSON.stringify(what);
      if (press?.text !== text) press = { text, id: crypto.randomUUID() };
      const res = await api(`/api/shares${mine ? `/${mine.token}` : ''}`, { method: 'POST', body: JSON.stringify({ ...what, request_id: press.id }) });      // the server takes the credit when the link exists
      press = null; if (res.credit) await creditDone(res.credit);
      await shareBox(res.url, S.project.name);
    } catch (err) { if (err.status === 402) await creditRefused(err.body, 'export report_link'); else toast(err.message, 5000); } finally { b.disabled = false; }
  };
}
/** The link with two large buttons: Send (the share sheet of the phone, where there is one) and Copy link, which says that it worked. */
export async function shareBox(url, title = '', { note = '' } = {}) {
  const send = typeof navigator.share === 'function';
  const done = modal(tr('share.yours', 'Your live link'), `${note ? `<p>${H(note)}</p>` : ''}<p><input type="text" readonly value="${H(url)}" aria-label="${H(tr('share.link', 'Live link'))}" onfocus="this.select()" style="width:100%;min-height:44px;box-sizing:border-box"></p>
    <div class="share-do">${send ? `<button type="button" class="btn primary" data-share="send">${H(tr('share.send', 'Send'))}</button>` : ''}<button type="button" class="btn${send ? '' : ' primary'}" data-share="copy">${H(tr('share.copy', 'Copy link'))}</button></div><p class="share-said" role="status"></p>`, [{ label: tr('common.close', 'Close'), value: null }]);
  const box = [...document.querySelectorAll('.modal-bg')].at(-1), say = (t) => { box.querySelector('.share-said').textContent = t; };
  box.querySelector('[data-share="copy"]').onclick = async () => {
    try { await navigator.clipboard.writeText(url); say(tr('share.copied', 'Link copied. Paste it into a message to your client.')); }
    catch { const i = box.querySelector('input'); i.focus(); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } say(ok ? tr('share.copied', 'Link copied. Paste it into a message to your client.') : tr('share.by_hand', 'This browser does not let us copy. The link is marked: copy it with a long press or Ctrl+C.')); }
  };
  const s = box.querySelector('[data-share="send"]');
  if (s) { s.onclick = async () => { try { await navigator.share({ title: title || 'REA', url }); say(tr('share.sent', 'Sent to the app you chose.')); } catch (e) { if (e?.name !== 'AbortError') say(tr('share.send_failed', 'Sending did not work. Use Copy link.')); } }; s.focus(); } else box.querySelector('[data-share="copy"]').focus();
  return done;
}
