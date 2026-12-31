// What an AI suggests is shown first and changes nothing: what would change, the figures before and after, and a small plan.
// Only Apply changes the design. Taking it back asks first and names what would be taken back.
import { H, N } from './util.js';
import { providerName } from './ai-consent.js';
import { tr } from './i18n.js';

const USE = { residential: 'Residential', office: 'Office', retail: 'Retail', hotel: 'Hotel', parking: 'Parking' };
export const useName = (u) => (USE[u] ? tr(`field.${u}`, USE[u]) : String(u ?? ''));
/** A name in a sentence keeps its own reading direction. */
export const iso = (s) => `\u2068${s}\u2069`;
const FIELDS = [
  ['name', () => tr('prop.name', 'Name'), (v) => String(v)], ['use', () => tr('prop.use', 'Use'), useName], ['floors', () => tr('prop.floors', 'Floors'), (v) => N(v)],
  ['ftf', () => tr('prop.ftf', 'Floor height'), (v) => `${N(v, 2)} m`], ['base', () => tr('prop.base', 'Base level'), (v) => `${N(v, 2)} m`], ['glazing', () => tr('prop.glazing', 'Glass'), (v) => `${N(v * 100)}%`],
];
/** The name of a building; one without a name is "Building 2", by its place in the list. */
export const buildingName = (m, ms = []) => String(m.name || `${tr('undo.building', 'Building')}${ms.indexOf(m) >= 0 ? ` ${ms.indexOf(m) + 1}` : ''}`);
/** "Tower 1: Floors 12 → 18" for each value that would really change. */
export function changeLines(m, patch, label = buildingName(m)) {
  const now = { ...m, glazing: m.details?.wwr };
  return FIELDS.filter(([k]) => patch[k] != null && patch[k] !== now[k]).map(([k, field, say]) => tr('prop.change', '{b}: {f} {x} → {y}', { b: iso(label), f: field(), x: now[k] == null ? '–' : say(now[k]), y: say(patch[k]) }));
}
/** A copy of a building with the checked changes in it. */
export function patched(m, patch, defaults = {}) {
  const { glazing, ...rest } = patch, out = { ...structuredClone(m), ...rest };
  if (glazing != null) out.details = { ...(out.details || { ...defaults, ground_height: out.ftf }), wwr: glazing };
  return out;
}

/** The outlines on the plot, seen from above: grey = now, blue = proposed. */
export function planPicture(plot, now, next) {
  const rings = (ms) => ms.flatMap((m) => (m.shapes || []).map((s) => s.outer)), all = [plot, ...rings(now), ...rings(next)].flat().filter((q) => Array.isArray(q) && q.every(Number.isFinite));
  if (!all.length) return '';
  const xs = all.map((q) => q[0]), ys = all.map((q) => q[1]), x0 = Math.min(...xs), y1 = Math.max(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, y1 - Math.min(...ys)), pad = Math.max(w, h) * 0.04;
  const path = (r) => `M${r.map((q) => `${(q[0] - x0 + pad).toFixed(1)} ${(y1 - q[1] + pad).toFixed(1)}`).join('L')}Z`, line = (Math.max(w, h) / 150).toFixed(2);
  return `<svg viewBox="0 0 ${(w + 2 * pad).toFixed(1)} ${(h + 2 * pad).toFixed(1)}" role="img" aria-label="${H(tr('prop.plan', 'Plan of the plot: grey is the design now, blue is the proposal'))}"><path d="${path(plot)}" fill="#f8fafc" stroke="#475569" stroke-width="${line}"/>${rings(now).map((r) => `<path d="${path(r)}" fill="#cbd5e1"/>`).join('')}${rings(next).map((r) => `<path d="${path(r)}" fill="#2563eb" fill-opacity=".45" stroke="#1d4ed8" stroke-width="${line}"/>`).join('')}</svg>`;
}

/**
 * The card. p: { by: {provider, model}, asNew, lines, plot, now, next, before, after } with figures {gfa, far, units, fails}.
 * apply() does it and gives back what the person reads then; undo() takes it back.
 */
export function proposalCard(p, { apply, undo }) {
  const el = document.createElement('section'); el.className = 'ai-prop'; el.dataset.noI18n = ''; const id = `prop-${Math.random().toString(36).slice(2, 8)}`; el.setAttribute('role', 'group'); el.setAttribute('aria-labelledby', id);
  const rows = [['gfa', tr('prop.gfa', 'Floor area'), (v) => `${N(v)} m²`], ['far', 'FAR', (v) => N(v, 2)], ['units', tr('prop.homes', 'Homes'), (v) => N(v)], ['fails', tr('prop.fails', 'Checks not met'), (v) => N(v)]];
  const by = `${providerName(p.by.provider)}${p.by.model ? ` (${p.by.model})` : ''}`;
  el.innerHTML = `<h4 id="${id}">${H(p.asNew ? tr('prop.title_new', 'Proposal: a new design') : tr('prop.title', 'Proposal: change this design'))}</h4>
    <p class="muted">${H(tr('prop.by', 'From {by}. Nothing has changed yet.', { by: `\u2068${by}\u2069` }))}</p>
    <ul>${p.lines.map((l) => `<li>${H(l)}</li>`).join('')}</ul>
    ${p.plot && JSON.stringify((p.now || []).map((m) => m.shapes)) !== JSON.stringify((p.next || []).map((m) => m.shapes)) ? planPicture(p.plot, p.now || [], p.next || []) : ''}
    <table><thead><tr><th scope="col"></th><th scope="col">${H(tr('prop.now', 'Now'))}</th><th scope="col">${H(tr('prop.then', 'Proposal'))}</th></tr></thead><tbody>${rows.map(([k, l, say]) => `<tr><th scope="row">${H(l)}</th><td>${p.before ? say(p.before[k]) : '–'}</td><td>${say(p.after[k])}</td></tr>`).join('')}</tbody></table>
    <div class="acts"><button type="button" class="btn" data-no>${H(tr('prop.no', 'Leave as it is'))}</button><button type="button" class="btn primary" data-yes>${H(p.asNew ? tr('prop.yes_new', 'Add as a design') : tr('prop.yes', 'Apply'))}</button></div><p class="ai-prop-end" role="status" tabindex="-1"></p>`;
  const end = el.querySelector('.ai-prop-end'), acts = el.querySelector('.acts');
  const say = (text) => { end.textContent = text; };
  /** The pressed button goes away: the keyboard goes to what comes instead, not to the top of the page. */
  const change = (f) => { const had = el.contains(document.activeElement) || document.activeElement === document.body; f(); if (had) (acts.isConnected && acts.querySelector('button') || end).focus({ preventScroll: true }); };
  el.querySelector('[data-no]').onclick = () => change(() => { acts.remove(); say(tr('prop.left', 'Not applied. The design is as it was.')); });
  el.querySelector('[data-yes]').onclick = async () => {
    const r = await apply(); if (!r) return;
    if (r.error) { change(() => { acts.remove(); say(r.error); }); return; }
    el.querySelector('.muted').textContent = tr('prop.by_done', 'From {by}.', { by: `\u2068${by}\u2069` });
    change(() => { acts.innerHTML = `<button type="button" class="btn sm">${H(tr('undo.undo', 'Undo'))}</button>`; say(r.done); });
    acts.firstElementChild.onclick = async () => { if (await undo(r.mark)) change(() => { acts.remove(); say(tr('prop.undone', 'Taken back.')); }); };
  };
  return el;
}
