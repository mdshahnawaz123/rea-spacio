// Working together on a cloud project: who takes part, the invite link, and small name tags at the building a colleague has open.
import { H, api, modal, toast, hideToast, hostedInfo, colorFor } from './util.js';
import { isConfidential } from './confidential.js';
import { isLocalId } from './store.js';
import { massTop } from './model.js';
import { regionCentroid } from './poly.js';
import { tr } from './i18n.js';

const day = (s) => new Date(s * 1000).toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
const post = (url, body = {}) => api(url, { method: 'POST', body: JSON.stringify(body) });

/** A project kept on this computer is copied to the cloud account and opened there. */
export async function cloudCopy(S, me) { const d = await post('/api/projects', { project: S.project, client_name: me?.name }); location.href = `/app.html?p=${d.id}`; }

const roleName = (r) => (r === 'viewer' ? tr('team.r_viewer', 'Can view') : tr('team.r_editor', 'Can edit'));
export async function mountTeam({ S, me, saveNow }) {
  const info = await hostedInfo().catch(() => ({})), b = document.getElementById('btn-team'); if (!b) return; b.hidden = !info.hosted; if (!info.hosted) return;
  let busy = false;
  b.onclick = async () => {
    if (busy) return; busy = true; const wait = tr('team.opening', 'Asking who takes part…'), slow = setTimeout(() => toast(wait, 16000), 900);
    try { await open(() => { clearTimeout(slow); hideToast(wait); busy = false; }); } catch (e) { toast(e.message, 6000); } finally { clearTimeout(slow); busy = false; }
  };
  const url = (what) => `/api/projects/${S.id}/team/${what}`, sure = (title, text, label) => { const a = modal(title, `<p>${H(text)}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label, value: 'yes' }]), box = [...document.querySelectorAll('.modal-bg')].at(-1); box?.querySelector('[data-i="1"]')?.classList.add('danger'); requestAnimationFrame(() => box?.querySelector('[data-i="0"]')?.focus()); return a; };
  async function open(ready = () => {}) {
    const title = tr('team.title', 'Work together'), close = { label: tr('common.close', 'Close'), value: null };
    if (isLocalId(S.id)) {
      const go = await modal(title, `<p>${tr('team.local', 'This project is kept only on this computer, so nobody else can open it. A copy in your cloud account can be shared.')}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('team.to_cloud', 'Make a cloud copy'), value: 'go', primary: true }]);
      if (go) await cloudCopy(S, me); return;
    }
    const t = await api(`/api/projects/${S.id}/team`, { timeout: 15000 }); ready(); const here = S.people.filter((p) => p.client !== me.id);
    const right = (m) => (t.owner ? `<select data-role="${H(m.id)}" aria-label="${H(tr('team.role_of', 'What {name} may do', { name: m.name }))}">${['editor', 'viewer'].map((r) => `<option value="${r}"${m.role === r ? ' selected' : ''}>${H(roleName(r))}</option>`).join('')}</select><button type="button" class="btn sm" data-out="${H(m.id)}" aria-label="${H(tr('team.remove_name', 'Remove {name}', { name: m.name }))}">${tr('team.remove', 'Remove')}</button>` : `<small>${H(roleName(m.role))}</small>`);
    const people = t.members.length ? `<ul class="team-list">${t.members.map((m) => `<li><i style="background:${colorFor(m.name)}" aria-hidden="true">${H(String(m.name).slice(0, 1).toUpperCase())}</i><span><bdi>${H(m.name)}</bdi>${m.you ? ` (${tr('team.you', 'you')})` : ''}<small>${tr('team.since', 'since {d}', { d: day(m.since) })}</small></span>${right(m)}</li>`).join('')}</ul>` : `<p>${tr('team.alone', 'Only you can open this project.')}</p>`;
    const now = here.length ? `<p class="small muted">${tr('team.here', 'Open now: {names}', { names: here.map((p) => H(p.name)).join(', ') })}</p>` : '';
    if (!t.owner) {
      const mine = t.role === 'viewer' ? tr('team.member_view', 'You can look at this project and make your own copy. Its owner decides who can open it and who can change it.') : tr('team.member_edit', 'You can change this project. Its owner decides who can open it and who can change it.');
      const go = await modal(title, `<p>${mine}</p>${people}${now}`, [{ label: tr('team.leave', 'Leave this project'), value: 'leave' }, { ...close, primary: true }]);
      if (go && await sure(tr('team.leave', 'Leave this project'), tr('team.leave_ask', 'You can open it again only with a new invite link.'), tr('team.leave', 'Leave this project'))) { await saveNow(); await post(url('leave')); S.dirty = false; location.href = '/'; } return;
    }
    if (isConfidential(S.project)) { await modal(title, `<p>${tr('team.confidential', 'This project is confidential, so only you can open it. Invite links have ended.')}</p>`, [{ ...close, primary: true }]); return; }
    const n = t.link_roles || {}, open_ = [n.editor ? tr('team.links_edit', '{n} for editing', { n: n.editor }) : '', n.viewer ? tr('team.links_view', '{n} for viewing', { n: n.viewer }) : ''].filter(Boolean).join(', ');
    const pick = (r, d, on) => `<label class="team-pick"><input type="radio" name="team-role" value="${r}"${on ? ' checked' : ''}><span><b>${H(roleName(r))}</b><small>${H(d)}</small></span></label>`;
    let out = null; const ask = modal(title, `${people}${now}<fieldset class="team-new"><legend>${tr('team.new', 'Invite with a link')}</legend>
        ${pick('viewer', tr('team.r_viewer_d', 'Looks at everything, works out studies and reports, and can copy the project. Cannot change it.'))}${pick('editor', tr('team.r_editor_d', 'Also changes the project, writes comments and goes back to earlier versions.'), true)}</fieldset>
        <p class="small muted">${tr('team.link_rules', 'Everyone in the project sees all its money figures. One link lets up to 20 people in and ends after 7 days, so send it only to people you mean.')}</p>${t.links ? `<p class="small muted">${tr('team.links_open', 'Open invite links: {what}.', { what: open_ })}</p>` : ''}`,
      [close, ...(t.links ? [{ label: tr('team.stop', 'Stop invite links'), value: 'stop' }] : []), { label: tr('team.invite', 'Copy an invite link'), value: 'invite', primary: true }]);
    const box = [...document.querySelectorAll('.modal-bg')].at(-1); let role = 'editor'; requestAnimationFrame(() => box.querySelector('[name="team-role"]:checked')?.focus({ preventScroll: true }));
    box.addEventListener('click', (e) => { const x = e.target.closest?.('[data-out]'); if (!x) return; e.stopPropagation(); out = t.members.find((m) => m.id === x.dataset.out); box.querySelector('.acts [data-i="0"]').click(); }, true);
    box.addEventListener('change', async (e) => {
      if (e.target.name === 'team-role') { role = e.target.value; return; }
      const s = e.target.closest('[data-role]'); if (!s) return; const m = t.members.find((q) => q.id === s.dataset.role); s.disabled = true;
      try { const r = await post(url('role'), { id: m.id, role: s.value }); m.role = s.value; toast(r.links_stopped ? tr('team.role_links', '{name}: {role}. The open links for editing have ended too, so that none of them is a way back.', { name: m.name, role: roleName(m.role) }) : tr('team.role_set', '{name}: {role}.', { name: m.name, role: roleName(m.role) }), 6000); }
      catch (err) { s.value = m.role; toast(err.message, 6000); } finally { s.disabled = false; s.focus(); }
    });
    const go = await ask;
    if (out) {
      if (await sure(tr('team.remove_name', 'Remove {name}', { name: out.name }), tr('team.remove_ask', 'This person can no longer open the project, and unsaved changes of theirs are lost. All open invite links end too.'), tr('team.remove', 'Remove'))) { await post(url('remove'), { id: out.id }); toast(tr('team.removed_now', 'Removed. For others, make a new invite link.'), 6000); }
      return open();
    }
    if (go === 'stop') { await post(url('stop')); toast(tr('team.stopped', 'The invite links no longer work. People already in the project stay.')); return open(); }
    if (go !== 'invite') return;
    await saveNow(); const link = (await post(url('invite'), { role })).url;
    try { await navigator.clipboard.writeText(link); toast(role === 'viewer' ? tr('team.copied_view', 'Link for viewing copied.') : tr('team.copied_edit', 'Link for editing copied. Send it only to the people who should work on this project.'), 5000); }
    catch { await modal(tr('team.link', 'Invite link'), `<p><input type="text" readonly value="${H(link)}" aria-label="${tr('team.link', 'Invite link')}" onfocus="this.select()"></p>`, [close]); }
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
  let look = null, wrong = null; try { look = await post('/api/join', { token, look: true }); } catch (e) { wrong = e; }
  if (look?.mine) {        // the owner tries the link, or somebody who is in already: nothing to accept, unless the link allows more
    const more = look.mine === 'viewer' && look.role === 'editor';
    if (!more) { if (await modal(tr('team.join_title', 'Join a project'), `<p>${H(look.mine === 'owner' ? tr('team.own_link', 'This link leads to your own project “{name}”. Send it to the people you want to invite.', { name: look.name }) : tr('team.in_already', 'You take part in “{name}” already.', { name: look.name }))}</p>`, [{ label: tr('common.close', 'Close'), value: null }, { label: tr('home.open', 'Open'), value: 'go', primary: true }])) location.href = `/app.html?p=${look.id}`; return; }
  }
  const who = look?.by || tr('team.somebody', 'The owner'), may = look?.role === 'viewer' ? tr('team.join_view', 'You can look at it and make your own copy.') : tr('team.join_edit', 'You can change it. Your changes are saved for everyone.');
  const go = wrong || await modal(tr('team.join_title', 'Join a project'), `<p>${H(tr('team.join_who', 'You were invited by {who} to “{name}”.', { who, name: look.name }))} ${H(may)}</p><p class="small muted">${H(tr('team.join_seen', 'Everyone in the project sees your name and when you have it open.'))}</p>`, [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('team.join_go', 'Join and open'), value: 'go', primary: true }]);
  if (!go) return; try { if (wrong) throw wrong; const d = await post('/api/join', { token }); location.href = `/app.html?p=${d.id}`; } catch (e) {
    const ended = e.status === 404, again = await modal(ended ? tr('team.ended_title', 'This invite link has ended') : tr('team.join_failed', 'You could not join'), `<p>${H(ended ? tr('team.ended', 'It ran out after 7 days, or the owner stopped it. Ask the owner for a new link.') : e.message)}</p>`, ended ? [{ label: tr('common.close', 'Close'), value: null, primary: true }] : [{ label: tr('common.close', 'Close'), value: null }, { label: tr('load.again', 'Try again'), value: 'go', primary: true }]);
    if (again) { history.replaceState(null, '', `${location.pathname}?join=${encodeURIComponent(token)}`); return joinFromLink(); }
  }
}
