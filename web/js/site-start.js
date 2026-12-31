// The start of a new project: find the place, draw the plot, and see it between its real roads and neighbours.
// Who only knows the size of the plot goes on to the short form (quick-start.js), as before.
import { H, N, api } from './util.js';
import { tr } from './i18n.js';

/** "25.0805, 55.1403" typed as a place; null when it is not a pair of coordinates. */
export function coordinates(text) {
  const m = String(text || '').trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/); if (!m) return null;
  const lat = +m[1], lon = +m[2]; return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Searches an address and hands the chosen place to found({ lat, lon, name }). Several places are listed in `list` to choose from. */
export async function findPlace(text, list, found) {
  const q = String(text || '').trim(), say = (t) => { list.onclick = null; list.innerHTML = `<p class="small">${H(t)}</p>`; }; if (!q) return;
  const at = coordinates(q); if (at) { list.innerHTML = ''; found({ ...at, name: null }); return; }
  say(tr('start.searching', 'Searching…')); let rows;
  try { rows = await api('/api/geocode?q=' + encodeURIComponent(q), { timeout: 15000 }); } catch { if (list.isConnected) say(tr('gmap.search_off', 'The address search did not answer. Try again, or open the map and find the place by hand.')); return; }
  if (!list.isConnected) return;
  if (!rows?.length) { say(tr('gmap.none', 'No place found for "{q}".', { q })); return; }
  if (rows.length === 1) { list.innerHTML = ''; found(rows[0]); return; }
  list.innerHTML = rows.slice(0, 6).map((r, i) => `<button type="button" class="ss-place" data-i="${i}">${H(r.name)}</button>`).join('');
  list.onclick = (ev) => { const b = ev.target.closest('[data-i]'); if (!b) return; list.onclick = null; list.innerHTML = ''; found(rows[+b.dataset.i]); };
}

let card = null, bar = null, deps = null;
export const siteStartOpen = () => !!card;
export function closeSiteStart() { card?.remove(); card = null; }
export function closeNextStep() { bar?.remove(); bar = null; }

/** d: { host, address, goTo(lat, lon), draw(), place({ lat, lon, name }), size(), skip() }. address: typed before, it is searched at once. */
export function openSiteStart(d) {
  deps = d; closeSiteStart(); closeNextStep();
  card = document.createElement('section'); card.id = 'site-start'; card.tabIndex = -1; card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'ssTitle');
  card.innerHTML = `<h2 id="ssTitle">${H(tr('start.title', 'Where is your plot?'))}</h2>
    <p>${H(tr('start.lead', 'Find the place, then draw the plot. The roads and buildings around it are brought in for you.'))}</p>
    <form><input type="search" id="ssFind" autocomplete="off" value="${H(d.address || '')}" placeholder="${H(tr('start.find_hint', 'Address, area, or 25.08, 55.14'))}" aria-label="${H(tr('start.find', 'Address or place'))}"><button class="btn primary" type="submit">${H(tr('start.search', 'Search'))}</button></form>
    <div class="ss-list" role="status" aria-live="polite"></div>
    <button type="button" class="btn primary ss-draw" data-ss="draw">${H(tr('start.draw', 'Draw the plot'))}</button>
    <div class="ss-more"><button type="button" class="btn" data-ss="size">${H(tr('start.size', 'I only know the size'))}</button><button type="button" class="btn ghost" data-ss="skip">${H(tr('start.skip', 'Skip'))}</button></div>`;
  d.host.appendChild(card);
  const list = card.querySelector('.ss-list'), say = (t) => { list.innerHTML = `<p class="small">${H(t)}</p>`; };
  const ready = () => { card?.classList.add('found'); say(tr('start.now_draw', 'Move the map to your plot, then press "Draw the plot".')); };
  card.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { closeSiteStart(); deps.skip(); } });
  const search = () => findPlace(card.querySelector('#ssFind').value, list, (r) => { deps.goTo(r.lat, r.lon); deps.place(r); ready(); });
  card.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); search(); });
  card.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ss]')?.dataset.ss; if (!a) return;
    if (a === 'draw') { card.classList.add('drawing'); card.querySelector('.ss-draw').textContent = tr('start.again', 'Start the outline again'); say(tr('start.corners', 'Click each corner of the plot. Double-click the last one, or press "Finish plot".')); deps.draw(); } else { closeSiteStart(); deps[a](); }
  });
  if (d.address) search();
  (innerWidth > 760 ? card.querySelector('#ssFind') : card).focus();      // on a phone the keyboard would hide the map
}

export function showLoading(host) {
  closeNextStep(); bar = document.createElement('section'); bar.id = 'next-step'; bar.className = 'loading'; bar.setAttribute('role', 'status');
  bar.innerHTML = `<b>${H(tr('start.loading', 'Bringing in the roads and buildings around your plot…'))}</b><button type="button" class="btn" data-n="stop">${H(tr('start.stop', 'Go on without them'))}</button>`; host.appendChild(bar);
}
/** The plot of a known size stands on the address, not yet on its exact place. */
export function showPlaced(host, { address, place }) {
  closeNextStep(); bar = document.createElement('section'); bar.id = 'next-step'; bar.setAttribute('role', 'status');
  bar.innerHTML = `<div><b>${H(address ? tr('place.near', 'Your plot stands at "{address}".', { address }) : tr('place.near_point', 'Your plot stands at the place you chose on the map.'))}</b><span class="small">${H(tr('place.not_exact', 'Its exact place and direction are not known yet.'))}</span></div><button type="button" class="btn primary" data-n="place">${H(tr('place.open', 'Place it on the map'))}</button><button type="button" class="btn ghost" data-n="x" aria-label="${H(tr('common.close', 'Close'))}">×</button>`;
  bar.addEventListener('click', (e) => { const a = e.target.closest('[data-n]')?.dataset.n; if (!a) return; closeNextStep(); if (a === 'place') place(); });
  host.appendChild(bar);
}
/** After the plot is drawn: what is there, and the next step. got = null when the surroundings did not load. */
export function showNextStep(host, { area, got, flat, options, own, retry }) {
  closeNextStep();
  bar = document.createElement('section'); bar.id = 'next-step'; bar.setAttribute('role', 'status');
  const text = got ? tr('start.done', 'Plot {area} m². Around it: {b} buildings and {r} roads.', { area: N(area), b: N(got.buildings), r: N(got.roads) }) : tr('start.no_context', 'Plot {area} m². The roads and buildings around it did not load.', { area: N(area) });
  const note = [got?.assumed ? tr('start.assumed', '{n} of the buildings have no height on the map and stand at an assumed one.', { n: N(got.assumed) }) : '', flat ? tr('start.flat', 'The ground levels did not load: the ground is drawn flat.') : ''].filter(Boolean).join(' ');
  bar.innerHTML = `<div><b>${H(text)}</b>${note ? `<span class="small">${H(note)}</span>` : ''}</div>${got ? '' : `<button type="button" class="btn" data-n="retry">${H(tr('start.retry', 'Try again'))}</button>`}
    <button type="button" class="btn primary" data-n="options">${H(tr('start.options', 'Show buildings that fit'))}</button><button type="button" class="btn" data-n="own">${H(tr('start.own', 'Draw my own'))}</button><button type="button" class="btn ghost" data-n="x" aria-label="${H(tr('common.close', 'Close'))}">×</button>`;
  bar.addEventListener('click', (e) => { const a = e.target.closest('[data-n]')?.dataset.n; if (!a) return; closeNextStep(); ({ options, own, retry })[a]?.(); });
  host.appendChild(bar);
}
