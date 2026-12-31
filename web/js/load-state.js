// What a person sees while a project opens and when it cannot be opened (audit A06, A07). The first screen (#app-loading) is
// plain HTML in app.html, so it is there before any script runs; its "takes longer than usual" line appears by CSS alone.
import { H } from './util.js';
import { isLocalId } from './store.js';
import { tr } from './i18n.js';

/** One sentence a person can act on, for every way opening can fail. */
export function openProblem(e, id = '') {
  if (e?.network) return e.message;
  if (e?.code === 'account_down') return tr('load.account_down', 'Your sign-in cannot be checked at the moment. Your projects are safe. Try again in a minute.');
  if (e?.status === 404) return isLocalId(id) ? tr('load.gone_local', 'This project is not kept in this browser or folder. It may have been made on another computer, or the browser data was cleared.') : tr('load.gone', 'This project was not found. It may have been deleted, or you no longer take part in it.');
  if (e?.status === 403) return tr('load.closed', 'This project is not open to you. Ask its owner for an invite link.');
  if (e?.status) return tr('load.server', 'The server could not open this project. Your saved work is not changed. Try again in a minute.');
  return tr('load.broken', 'This project could not be read by this version of the app. Your saved work is not changed.');
}

const box = () => document.getElementById('app-loading');
export function opened() { box()?.remove(); }
export function showOpening() { const b = box(); if (!b) return; b.setAttribute('role', 'status'); b.innerHTML = `<div class="al-box"><span class="al-spin" aria-hidden="true"></span><p>${H(tr('load.opening', 'Opening your project…'))}</p><p class="al-slow">${H(tr('load.slow', 'This takes longer than usual.'))} <a href="/">${H(tr('load.back', 'Back to projects'))}</a></p></div>`; }

/** Shows the problem and answers when "Try again" is pressed. */
export function askAgain(e, id) {
  let b = box(); if (!b) { b = document.createElement('div'); b.id = 'app-loading'; document.body.append(b); }
  b.setAttribute('role', 'alert');
  b.innerHTML = `<div class="al-box"><h1>${H(tr('load.failed', 'Could not open this project'))}</h1><p>${H(openProblem(e, id))}</p><div class="al-do"><button type="button" class="btn primary">${H(tr('load.again', 'Try again'))}</button><a class="btn" href="/">${H(tr('load.back', 'Back to projects'))}</a></div></div>`;
  const go = b.querySelector('button'); go.focus();
  return new Promise((ok) => { go.onclick = () => { showOpening(); ok(); }; });
}
