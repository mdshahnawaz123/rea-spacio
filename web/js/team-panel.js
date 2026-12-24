// Working together on a cloud project: who takes part, the invite link, and small name tags at the building a colleague has open.
import { H, api, modal, toast, hostedInfo, colorFor } from './util.js';
import { isConfidential } from './confidential.js';
import { isLocalId } from './store.js';
import { massTop } from './model.js';
import { regionCentroid } from './poly.js';
import { tr } from './i18n.js';

const day = (s) => new Date(s * 1000).toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
const post = (url, body = {}) => api(url, { method: 'POST', body: JSON.stringify(body) });

export async function mountTeam({ S, me, saveNow }) {
  const info = await hostedInfo().catch(() => ({})), b = document.getElementById('btn-team'); if (!b) return; b.hidden = !info.hosted; if (!info.hosted) return;
  b.onclick = () => open().catch((e) => toast(e.message, 5000));
  async function open() {
    if (isLocalId(S.id)) {
      const go = await modal(tr('team.title', 'Work together'), `<p>${tr('team.local', 'This project is kept only on this computer, so nobody else can open it. A copy in your cloud account can be shared.')}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('team.to_cloud', 'Make a cloud copy'), value: 'go', primary: true }]);
      if (go) { const d = await post('/api/projects', { project: S.project, client_name: me.name }); location.href = `/app.html?p=${d.id}`; } return;
    }
    const t = await api(`/api/projects/${S.id}/team`), here = S.people.filter((p) => p.client !== me.id);
    const people = t.members.length ? `<ul class="team-list">${t.members.map((m) => `<li><i style="background:${colorFor(m.name)}">${H(String(m.name).slice(0, 1).toUpperCase())}</i><span>${H(m.name)}${m.you ? ` (${tr('team.you', 'you')})` : ''}</span><small>${tr('team.since', 'since {d}', { d: day(m.since) })}</small>${t.owner ? `<button type="button" class="btn sm" data-out="${H(m.id)}">${tr('team.remove', 'Remove')}</button>` : ''}</li>`).join('')}</ul>` : `<p>${tr('team.alone', 'Only you can open this project.')}</p>`;
    const now = here.length ? `<p class="small muted">${tr('team.here', 'Open now: {names}', { names: here.map((p) => H(p.name)).join(', ') })}</p>` : '';
    if (!t.owner) { const go = await modal(tr('team.title', 'Work together'), `<p>${tr('team.member', 'You take part in this project. Its owner decides who else can open it.')}</p>${people}${now}`, [{ label: tr('team.leave', 'Leave this project'), value: 'leave' }, { label: tr('common.close', 'Close'), value: null, primary: true }]); if (go) { await saveNow(); await post(`/api/projects/${S.id}/team/leave`); location.href = '/'; } return; }
    if (isConfidential(S.project)) { await modal(tr('team.title', 'Work together'), `<p>${tr('team.confidential', 'This project is confidential, so only you can open it. Invite links have ended.')}</p>`, [{ label: tr('common.close', 'Close'), value: null, primary: true }]); return; }
    let out = null; const click = (e) => { const x = e.target.closest?.('[data-out]'); if (!x) return; out = x.dataset.out; document.querySelector('.modal-bg [data-i="0"]')?.click(); }; document.addEventListener('click', click, true);
    const go = await modal(tr('team.title', 'Work together'), `<p>${tr('team.how', 'Send an invite link. A colleague who opens it and signs in can see, change and copy this project, with all its money figures. They cannot open your other projects.')}</p>${people}${now}${t.links ? `<p class="small muted">${tr('team.links', 'Open invite links: {n}. A link ends by itself after 7 days.', { n: t.links })}</p>` : ''}`,
      [{ label: tr('common.close', 'Close'), value: null }, ...(t.links ? [{ label: tr('team.stop', 'Stop invite links'), value: 'stop' }] : []), { label: tr('team.invite', 'Copy an invite link'), value: 'invite', primary: true }]);
    document.removeEventListener('click', click, true);
    if (out) { await post(`/api/projects/${S.id}/team/remove`, { id: out }); toast(tr('team.removed', 'Removed. This person can no longer open the project.')); return open(); }
    if (go === 'stop') { await post(`/api/projects/${S.id}/team/stop`); toast(tr('team.stopped', 'The invite links no longer work. People already in the project stay.')); return open(); }
    if (go !== 'invite') return;
    await saveNow(); const { url } = await post(`/api/projects/${S.id}/team/invite`);
    try { await navigator.clipboard.writeText(url); toast(tr('team.copied', 'Invite link copied. Send it only to the people who should work on this project.'), 5000); }
    catch { await modal(tr('team.link', 'Invite link'), `<p><input type="text" readonly value="${H(url)}" aria-label="${tr('team.link', 'Invite link')}" onfocus="this.select()"></p>`, [{ label: tr('common.close', 'Close'), value: null }]); }
  }
}

/** Name tags in the view at the buildings colleagues have selected in the design that is open. */
export function mountTags({ S, scene, me }) {
  const box = document.createElement('div'); box.id = 'team-tags'; box.setAttribute('aria-hidden', 'true'); document.getElementById('vp').append(box); let shown = '';
  return () => {
    const list = S.preview == null && S.cut == null ? (S.people || []).filter((p) => p.client !== me.id && p.sel && p.alt === S.altId).map((p) => ({ p, m: scene.masses.find((m) => m.id === p.sel) })).filter((q) => q.m) : [];
    const key = list.map((q) => q.p.client + q.p.name).join(); if (key !== shown) { shown = key; box.innerHTML = list.map((q) => `<span style="background:${colorFor(q.p.name)}">${H(q.p.name)}</span>`).join(''); }
    const n = new Map(), o = list.length ? box.getBoundingClientRect() : null; list.forEach((q, i) => { const k = n.get(q.m.id) || 0, c = regionCentroid(q.m.shapes), at = scene.toScreen(c[0], c[1], massTop(q.m) + 2); n.set(q.m.id, k + 1); box.children[i].style.transform = `translate(${Math.round(at[0] - o.left)}px, ${Math.round(at[1] - o.top - 26 * k)}px) translate(-50%, -100%)`; });
  };
}

/** The project list page: opened from an invite link (?join=…). */
export async function joinFromLink() {
  const q = new URLSearchParams(location.search), token = q.get('join'); if (!token) return; history.replaceState(null, '', location.pathname);
  const go = await modal(tr('team.join_title', 'Join a project'), `<p>${tr('team.join', 'You were invited to work on a project. Everyone in it sees your name and your changes.')}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('team.join_go', 'Join and open'), value: 'go', primary: true }]);
  if (!go) return; try { const d = await post('/api/join', { token }); location.href = `/app.html?p=${d.id}`; } catch (e) { toast(e.message, 6000); }
}
