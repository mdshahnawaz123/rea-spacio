// Confidential project switch (review 2026-11-09).
// A project marked confidential is never sent to cloud AI. Two locks:
//  1. here, in the browser: api() in util.js refuses cloud AI calls for it before anything is sent;
//  2. on the server: server.py reads the saved project and refuses cloud AI calls that name it.
// Local rendering on this PC (provider "comfyui"/"local") is still allowed: nothing leaves the machine.

import { tr } from './i18n.js';
import { isMember } from './view-only.js';
export const CONFIDENTIAL_MSG = 'This project is marked confidential: it is never sent to cloud AI. Untick "Confidential" in the top bar if that changes.';

export const isConfidential = (project) => project?.confidential === true;

export const LOCAL_RENDER = new Set(['comfyui', 'local']);

/** True when this request would send a confidential project to cloud AI. */
export function cloudAiBlocked(url, body, project) {
  const u = String(url || '').split('?')[0];
  if (!u.startsWith('/api/ai/')) return false;
  if (u === '/api/ai/status' || u === '/api/ai/local_status') return false;
  if (u === '/api/ai/render' && LOCAL_RENDER.has(String(body?.provider || '').toLowerCase())) return false;
  return isConfidential(project);
}

/** Asked before a project becomes confidential, because most of it cannot be taken back. shared: a cloud project of the web version,
 *  which can have members and links. Cancel has the keyboard; Escape, the cross and a click beside the box are Cancel too. */
export async function askConfidential({ modal, shared }) {
  const li = (t) => `<li>${t}</li>`;
  const ends = shared ? [
    tr('conf.members', 'Everyone who takes part is removed from the project at once.'),
    tr('conf.invites', 'All invite links stop working.'),
    tr('conf.links', 'All client report links end, and the answers on them are deleted.'),
  ] : [];
  const ask = modal(tr('conf.title', 'Mark this project confidential?'), `${shared ? `<p style="margin-top:0">${tr('conf.lead', 'Only you will be able to open it.')}</p>` : ''}<ul class="conf-ends">${[...ends, tr('conf.ai', 'Cloud AI is refused for this project.'), tr('conf.money', 'Reports leave the money figures out, unless you choose otherwise.')].map(li).join('')}</ul>${shared ? `<p>${tr('conf.after', 'Switching Confidential off later does not bring people or links back. Copies that others already made, downloaded or sent to ArchiTwin Hub stay as they are.')}</p>` : ''}`,
    [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('conf.go', 'Mark confidential'), value: 'yes' }]);
  const box = [...document.querySelectorAll('.modal-bg')].at(-1);
  box?.querySelector('[data-i="1"]')?.classList.add('danger');
  requestAnimationFrame(() => box?.querySelector('[data-i="0"]')?.focus());       // after the pop-up has noted where the keyboard was
  return (await ask) === 'yes';
}

export function setupConfidential({ toast, modal, shared = async () => false } = {}) {
  const host = document.getElementById('project-selector');
  if (!host || document.getElementById('conf-chip')) return;
  const chip = document.createElement('button');
  chip.id = 'conf-chip';
  chip.type = 'button';
  chip.style.cssText = 'margin-left:8px;padding:3px 9px;border-radius:999px;font:600 11px/1.4 inherit;cursor:pointer;white-space:nowrap;border:1px solid';
  const paint = () => {
    const on = isConfidential(window.S?.project);
    const lock = '<svg width="10" height="11" viewBox="0 0 10 11" style="vertical-align:-1px;margin-right:4px" aria-hidden="true"><rect x="1" y="5" width="8" height="6" rx="1" fill="currentColor"/><path d="M3 5V3.5a2 2 0 0 1 4 0V5" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>';
    chip.innerHTML = on ? `${lock}${tr('common.confidential', 'Confidential')}` : tr('common.notConfidential', 'Not confidential');
    chip.title = on
      ? tr('top.conf_on_title', 'Confidential: this project is never sent to cloud AI. Click to allow cloud AI again.')
      : tr('top.conf_off_title', 'Cloud AI may be used for this project if it is switched on for the server. Click to mark the project confidential.');
    const member = isMember(window.S);       // in somebody else's project this only shows the state
    if (member) chip.title = tr('top.conf_owner', 'Only the owner of the project can change this.');
    chip.setAttribute('aria-pressed', String(on)); chip.setAttribute('aria-disabled', String(member)); chip.style.cursor = member ? 'default' : 'pointer';
    chip.style.background = on ? '#fee2e2' : '#f8fafc';
    chip.style.color = on ? '#991b1b' : '#64748b';
    chip.style.borderColor = on ? '#fca5a5' : '#e2e8f0';
  };
  let asking = false;
  chip.addEventListener('click', async () => {
    const S = window.S;
    if (!S?.project) return;
    if (isMember(S)) { toast?.(tr('top.conf_owner', 'Only the owner of the project can change this.')); return; }
    if (!isConfidential(S.project) && modal) {
      if (asking) return;
      asking = true;
      try { if (!(await askConfidential({ modal, shared: await shared() })) || S.ended || isMember(S) || isConfidential(S.project)) return; } finally { asking = false; }
    }
    S.project.confidential = !isConfidential(S.project);
    // the tick boxes that leave money out follow the new setting, whatever was opened before
    for (const k of ['reportHideFinance', 'compareHideFinance', 'boardHideFinance', 'scorecardHideFin']) delete S[k];
    if (S.project.confidential) S.scorecardHideFin = true;
    const tick = document.getElementById('apHide'); if (tick) tick.checked = S.project.confidential;
    window.commit?.(true);
    window.__saveNow?.(); // save at once, so the server knows straight away
    paint();
    toast?.(S.project.confidential ? tr('top.conf_marked', 'Marked confidential: cloud AI is off for this project. Reports and Compare leave money out; your own screens still show it.') : tr('top.conf_unmarked', 'No longer confidential.'));
  });
  host.after(chip);
  window.__confidentialRefresh = paint;
  paint();
}
