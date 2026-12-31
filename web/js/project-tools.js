// "Earlier versions" (go back to a saved state) and "My office settings" (carry your own prices, unit mix, parking
// rates and storey heights from one project to the next). Settings stay in this browser.
import { H, api, modal, toast, whoName } from './util.js';
import { isLocalId } from './store.js';
import { isConfidential } from './confidential.js';
import { tr, getLocale } from './i18n.js';

const KEY = 'spacio_office_settings';
const BRIEF = ['setback_front', 'setback_side', 'setback_rear', 'typical_ftf', 'podium_ftf', 'bar_depth'];
const PARKING = ['studio', 'b1', 'b2', 'b3', 'b4', 'visitor_pct', 'office_m2_per_bay', 'retail_m2_per_bay', 'hotel_keys_per_bay', 'bay_w', 'bay_l', 'aisle_w', 'basement_h'];
const only = (o, keys) => Object.fromEntries(keys.filter((k) => Number.isFinite(o?.[k])).map((k) => [k, o[k]]));
const copy = (v) => JSON.parse(JSON.stringify(v ?? null));

/** What carries over: never the plot, its limits (FAR, coverage, height), the land price or any design. */
export function officeSettings(p) {
  const { land_cost, ...feasibility } = p.feasibility || {};
  return { v: 1, brief: only(p.brief, BRIEF), parking: only(p.parking, PARKING), mix: copy(p.units?.mix), feasibility: copy(feasibility), branding: copy(p.branding) };
}
export function applyOfficeSettings(p, s) {
  if (s?.v !== 1) throw new Error('No office settings are saved in this browser.');
  Object.assign(p.brief, only(s.brief, BRIEF)); Object.assign(p.parking, only(s.parking, PARKING));
  for (const [k, v] of Object.entries(s.mix || {})) if (Number.isFinite(v?.share) && v.area > 0) p.units.mix[k] = { ...(p.units.mix[k] || {}), ...copy(v) };
  p.feasibility = { ...p.feasibility, ...copy(s.feasibility), land_cost: p.feasibility.land_cost };
  if (s.branding) p.branding = copy(s.branding);
  return p;
}
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

export async function openOfficeSettings({ state, undoPoint, changed }) {
  const have = saved(), S = state();
  const go = await modal(tr('office.title', 'My office settings'), `<div class="note">${tr('office.note', 'Keep your company name and logo, prices, finance terms, unit mix, parking rates, setbacks and storey heights, and use them in your next project. The plot, its limits, the land price and your designs are not included. They are stored in this browser only.')}</div>`,
    [{ label: tr('common.close', 'Close'), value: null }, ...(have ? [{ label: tr('office.use', 'Use them here'), value: 'use' }] : []), { label: have ? tr('office.replace', 'Replace with this project') : tr('office.save', 'Save from this project'), value: 'save', primary: true }]);
  try {
    if (go === 'save') { localStorage.setItem(KEY, JSON.stringify(officeSettings(S.project))); toast(tr('office.saved', 'Saved. Open another project and choose "Use them here".'), 3500); }
    if (go === 'use') { undoPoint(); applyOfficeSettings(S.project, have); changed(); toast(tr('office.in_use', 'Your office settings are in use. Ctrl+Z goes back.'), 3500); }
  } catch (e) { toast(e.message || tr('office.no_save', 'This browser does not allow saving settings.'), 4000); }
}

export async function openVersions({ state, saveNow, load }) {
  const S = state();
  if (isLocalId(S.id)) { toast(tr('versions.online_only', 'Earlier versions are kept for projects saved online, not for ones kept in this browser or a folder.'), 4500); return; }
  try {
    if (S.dirty) await saveNow();
    if (S.dirty) { toast(tr('versions.wait', 'Wait until the project is saved, then try again.')); return; }
    const list = (await api(`/api/projects/${S.id}/history`)).filter((v) => v.version !== S.version).sort((a, b) => b.version - a.version);
    if (!list.length) { toast(tr('versions.none', 'There are no earlier versions yet.')); return; }
    const when = (t) => new Date(t * 1000).toLocaleString(getLocale() === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const pick = modal(tr('versions.title', 'Earlier versions'), `<div class="note">${tr('versions.pick', 'Pick a version to go back to. The version you have now stays in this list.')}</div><div class="list" style="max-height:50vh;overflow:auto;margin-top:8px">${list.map((v) => `<button type="button" class="card click" data-ver="${Number(v.version)}" style="display:block;width:100%;text-align:start"><b>${H(when(v.updated))}</b>${v.by ? ` <span class="small muted">${H(whoName(v.by))}</span>` : ''}${v.confidential ? `<span class="ver-conf">${H(tr('versions.confidential', 'From a confidential period'))}</span>` : ''}${v.restored_from ? `<span class="small muted" style="display:block">${H(tr('versions.from', 'Went back to version {n}', { n: v.restored_from }))}</span>` : ''}</button>`).join('')}</div>`, [{ label: tr('common.close', 'Close'), value: null }]);
    const box = [...document.querySelectorAll('.modal-bg')].at(-1);
    let version = null;
    box.querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => { version = Number(b.dataset.ver); box.querySelector('.acts [data-i="0"]').click(); }; });
    await pick;
    if (version === null) return;
    // the owner of a shared project is told what going back would show to others; a project that is confidential now stays closed
    if (S.role === 'owner' && !isConfidential(S.project) && list.find((v) => v.version === version)?.confidential
      && !(await modal(tr('versions.conf_title', 'Bring back a confidential version?'), `<p>${H(tr('versions.conf_warn', 'This version was saved while the project was confidential. If you go back to it, everybody who takes part in this project can see its content.'))}</p>`,
        [{ label: tr('common.cancel', 'Cancel'), value: null }, { label: tr('versions.conf_go', 'Go back to it'), value: 'go', primary: true }]))) return;
    load(await api(`/api/projects/${S.id}/restore`, { method: 'POST', body: JSON.stringify({ version, base_version: S.version }) }));
    toast(tr('versions.back', 'The earlier version is back.'));
  } catch (e) { toast(tr('versions.failed', 'Versions could not be opened: {error}', { error: e.message }), 4500); }
}
