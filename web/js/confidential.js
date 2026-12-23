// Confidential project switch (review 2026-11-09).
// A project marked confidential is never sent to cloud AI. Two locks:
//  1. here, in the browser: api() in util.js refuses cloud AI calls for it before anything is sent;
//  2. on the server: server.py reads the saved project and refuses cloud AI calls that name it.
// Local rendering on this PC (provider "comfyui"/"local") is still allowed: nothing leaves the machine.

import { tr } from './i18n.js';
export const CONFIDENTIAL_MSG = 'This project is marked confidential: it is never sent to cloud AI. Untick "Confidential" in the top bar if that changes.';

export const isConfidential = (project) => project?.confidential === true;

const LOCAL_RENDER = new Set(['comfyui', 'local']);

/** True when this request would send a confidential project to cloud AI. */
export function cloudAiBlocked(url, body, project) {
  const u = String(url || '').split('?')[0];
  if (!u.startsWith('/api/ai/')) return false;
  if (u === '/api/ai/status' || u === '/api/ai/local_status') return false;
  if (u === '/api/ai/render' && LOCAL_RENDER.has(String(body?.provider || '').toLowerCase())) return false;
  return isConfidential(project);
}

export function setupConfidential({ toast } = {}) {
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
    chip.setAttribute('aria-pressed', String(on));
    chip.style.background = on ? '#fee2e2' : '#f8fafc';
    chip.style.color = on ? '#991b1b' : '#64748b';
    chip.style.borderColor = on ? '#fca5a5' : '#e2e8f0';
  };
  chip.addEventListener('click', () => {
    const S = window.S;
    if (!S?.project) return;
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
