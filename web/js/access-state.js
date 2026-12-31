// Two moments when editing cannot simply go on (web version):
//  - signed out: saving and polling pause, the edits stay in memory, the person signs in in another tab and work goes on here;
//  - access ended: the project was closed to this person (or is gone): nothing can be edited or read behind the message.
// Both use the browser's own <dialog>, so the page behind cannot be reached by mouse, touch or keyboard.
import { H, onSignedOut, toast } from './util.js';
import { isLocalId } from './store.js';
import { tr } from './i18n.js';

/** Which message an ended project gets. A member gets no copy by default; the person's own project can be downloaded. */
export const endedKind = ({ hosted, role }) => (role === 'editor' || role === 'viewer' || (hosted && role !== 'owner') ? 'member' : 'own');

export function mountAccess({ S, hosted, accountId, save, setSave, downloadCopy }) {
  let box = null, signUrl = '', checking = false;
  const waiting = () => S.dirty || S.saving;

  function open(kind, title, html, buttons) {
    box?.remove();
    box = document.createElement('dialog'); box.className = `access-box ${kind}`; box.setAttribute('aria-labelledby', 'access-title');
    box.setAttribute('closedby', 'none');
    box.innerHTML = `<h2 id="access-title">${H(title)}</h2>${html}<p class="access-said" role="status"></p><div class="access-do">${buttons.map((b) => (b.href ? `<a class="btn${b.primary ? ' primary' : ''}" data-do="${b.k}" href="${H(b.href)}" target="_blank" rel="noopener">${H(b.label)}</a>` : `<button type="button" class="btn${b.primary ? ' primary' : ''}" data-do="${b.k}">${H(b.label)}</button>`)).join('')}</div>`;
    const mine = box;
    for (const b of buttons) mine.querySelector(`[data-do="${b.k}"]`).onclick = b.act;
    mine.addEventListener('keydown', (e) => e.stopPropagation());        // no shortcut of the workspace works from here
    mine.addEventListener('cancel', (e) => { e.preventDefault(); if (kind === 'out') close(); });
    mine.addEventListener('close', () => { if (box === mine && kind === 'ended') mine.showModal(); });
    document.body.append(mine); mine.showModal(); (mine.querySelector('.primary') || mine).focus();
  }
  function close() { const b = box; box = null; b?.close(); b?.remove(); }
  const say = (t) => { const p = box?.querySelector('.access-said'); if (p) p.textContent = t; };

  // ---------------------------------------------------------------- signed out
  function showSignedOut() {
    if (!S.signedOut || S.ended || box) return;
    if (S.editing) { setTimeout(showSignedOut, 400); return; }           // not in the middle of a drag
    open('out', tr('access.out_title', 'You\'re signed out'), `<p>${H(tr('access.out', 'Sign in in a new tab. Your changes stay here, and saving goes on when you come back.'))}</p>`, [
      { k: 'keep', label: tr('access.keep', 'Keep working here'), act: close },
      { k: 'copy', label: tr('access.copy', 'Download copy'), act: () => { downloadCopy(); say(tr('access.copied', 'The copy was downloaded.')); } },
      { k: 'again', label: tr('access.signed_in', 'I have signed in'), act: () => check(true) },
      { k: 'sign', label: tr('access.sign', 'Sign in'), href: signUrl, primary: true },
    ]);
  }
  async function check(asked = false) {
    if (!S.signedOut || checking) return;
    checking = true;
    try {
      const r = await fetch('/api/hosted', { signal: AbortSignal.timeout(15000) }), info = r.ok ? await r.json() : {}, user = info.status?.user;
      if (!user && info.account_down) { if (asked) say(tr('load.account_down', 'Your sign-in cannot be checked at the moment. Your projects are safe. Try again in a minute.')); return; }
      if (!user) { if (asked) say(tr('access.not_yet', 'You are not signed in yet.')); return; }
      const first = await accountId;
      if (first && user.id !== first) { S.signedOut = true; if (asked || box) say(tr('access.other', 'You are signed in as somebody else. Sign in with the account that opened this project.')); return; }
      S.signedOut = false; close(); setSave(S.dirty ? 'Unsaved…' : 'Saved'); toast(tr('access.back', 'You are signed in again. Saving goes on.'), 4000);
      save();
    } catch { if (asked) say(tr('net.offline', 'No connection to the server. Check your internet connection and try again.')); } finally { checking = false; }
  }
  onSignedOut((url) => {
    if (isLocalId(S.id)) { toast(tr('access.local_out', 'You are signed out. Sign in in a new tab to use this. Your project is kept on this computer.'), 6000); return; }
    signUrl = url; const first = !S.signedOut; S.signedOut = true;
    if (first) { setSave('Signed out'); showSignedOut(); }
  });
  for (const [t, ev] of [[window, 'focus'], [document, 'visibilitychange']]) t.addEventListener(ev, () => { if (document.visibilityState === 'visible') check(); });

  // ---------------------------------------------------------------- access ended
  function showEnded() {
    if (S.ended) return;
    const lost = waiting(), name = `\u2068"${S.project?.name || ''}"\u2069`;
    S.ended = true; S.saving = false; S.editing = false; setSave(lost ? 'Not saved' : 'Saved');
    const leave = () => { S.dirty = false; location.href = '/'; };
    const again = async () => {
      try {
        const r = await fetch(`/api/projects/${S.id}/version`, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) { say(tr('access.still', 'The project is still closed.')); return; }
        S.ended = false; close(); setSave(S.dirty ? 'Unsaved…' : 'Saved'); save();
      } catch { say(tr('net.offline', 'No connection to the server. Check your internet connection and try again.')); }
    };
    const list = { k: 'list', label: tr('access.list', 'Go to my projects'), act: leave, primary: true }, retry = { k: 'retry', label: tr('access.retry', 'Check again'), act: again };
    if (endedKind({ hosted, role: S.role }) === 'member') {
      open('ended', tr('access.ended_title', 'You no longer have access'), `<p>${H(tr('access.ended', 'The owner closed the project {name} to you, made it confidential or deleted it. Editing has stopped.', { name }))}</p>${lost ? `<p><b>${H(tr('access.ended_lost', 'Your last changes were not saved.'))}</b></p>` : ''}<p>${H(tr('access.ended_how', 'The owner can invite you again. Leave this page open, open the new link in another tab, then press Check again.'))}</p>`, [retry, list]);
    } else {
      open('ended', tr('access.gone_title', 'This project is no longer here'), `<p>${H(tr('access.gone', 'The project {name} was moved to the trash or deleted in another window. Editing has stopped.', { name }))}</p>${lost ? `<p><b>${H(tr('access.ended_lost', 'Your last changes were not saved.'))}</b></p>` : ''}`,
        [retry, { k: 'copy', label: tr('access.copy', 'Download copy'), act: () => { downloadCopy(); say(tr('access.copied', 'The copy was downloaded.')); } }, list]);
    }
  }
  return { showEnded, showSignedOut };
}
