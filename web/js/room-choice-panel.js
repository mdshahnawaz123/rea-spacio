// "Room layouts" panel: pick a home on a floor plan, compare its layouts, use one here or on the identical homes, and keep
// favourites under "My home types". All geometry and scores come from room-choice.js; this file only shows them.
import * as P from './poly.js';
import { tr, tx, dirAuto, formatNumber, onLocaleChange } from './i18n.js';
import { UNIT_TYPES } from './model.js';
import { roomsForUnit, wallPieces, planText, wallAngle } from './apartment-rooms.js';
import { furnishRoom } from './furniture.js';
import { LIMITS, layoutOptions, scoreLayout, plainFloor, sameHomes, chooseLayout, dropChoices, isHome, around, typesOf, makeType, typesFile, readTypesFile, withRoomChoices } from './room-choice.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => formatNumber(v, { maximumFractionDigits: 1 }), typeName = (k) => tx('unittype', UNIT_TYPES.find((t) => t.key === k)?.label || k);
const TINT = { living: '#f6ecd2', studio: '#f6ecd2', bedroom: '#dcebdc', kitchen: '#f3dccb', bath: '#d5e6f0', hall: '#eceff1', passage: '#eceff1', dressing: '#e6e0ee', store: '#e4e4e0' };

/** Turn that puts the front door at the bottom of a drawing, so every layout of a home is seen the same way round. */
function turnOf(plan, u) {
  const d = plan?.doors?.find((x) => x.kind === 'entry');
  if (!d) return -wallAngle(u.shape);
  const into = Math.atan2(d.leaf[1][1] - d.leaf[0][1], d.leaf[1][0] - d.leaf[0][0]);
  return Math.PI / 2 - into;
}
const path = (rings) => rings.map((r) => `M${r.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('L')}Z`).join('');
/** One layout as a small drawing: rooms, walls, doors, windows, furniture and room names. */
export function layoutSvg(plan, u, turn = 0, label = '') {
  const map = (p) => { const q = P.rot(p, [0, 0], turn); return [q[0], -q[1]]; }, b = P.bbox(P.regionPts(u.shape).map(map)), pad = 0.35;
  const shape = (R, style) => `<path d="${path(R.flatMap((s) => [s.outer, ...(s.holes || [])]).map((r) => r.map(map)))}" fill-rule="evenodd" ${style}/>`, line = (p, q, style) => { const a = map(p), c = map(q); return `<path d="M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${c[0].toFixed(2)} ${c[1].toFixed(2)}" ${style}/>`; };
  let g = shape(u.shape, 'fill="#fff"');
  for (const x of plan.rooms) g += shape(x.shape, `fill="${TINT[x.kind] || '#fff'}"`);
  for (const x of plan.rooms) for (const i of furnishRoom(x).items) if (i.inside) g += `<path d="${path([i.rect.map(map)])}" fill="#fff" fill-opacity=".7" stroke="#7c8a90" stroke-width=".04"/>`;
  for (const w of wallPieces(plan)) g += line(w.a, w.b, `stroke="#22343b" stroke-width="${w.kind === 'partition' ? 0.12 : 0.24}" stroke-linecap="square"`);
  for (const w of plan.windows) g += line(w.a, w.b, 'stroke="#2f86c5" stroke-width=".2"');
  for (const d of plan.doors) g += `<path d="M${[d.leaf[0], ...d.arc].map((p) => map(p).map((v) => v.toFixed(2)).join(' ')).join('L')}" fill="none" stroke="${d.kind === 'entry' ? '#0f4c4a' : '#8a979c'}" stroke-width="${d.kind === 'entry' ? 0.1 : 0.05}"/>`;
  const size = Math.max(0.42, Math.min(0.72, Math.max(b.w, b.h) / 17));
  for (const x of plan.rooms) {
    if (x.area < 3.2 || x.kind === 'passage' || x.kind === 'hall' || x.kind === 'dressing' || x.kind === 'store') continue;
    const q = map(P.regionCentroid(x.shape)), name = tx('roomname', x.label.replace(/^Open kitchen/, 'Kitchen').replace(/^Bath \d+$/, 'Bath'));
    g += `<text x="${q[0].toFixed(2)}" y="${q[1].toFixed(2)}" font-size="${size.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" fill="#17252b" stroke="#fff" stroke-width=".14" paint-order="stroke" font-weight="600">${esc(name)}</text>`;
  }
  return `<svg viewBox="${(b.x0 - pad).toFixed(2)} ${(b.y0 - pad).toFixed(2)} ${(b.w + 2 * pad).toFixed(2)} ${(b.h + 2 * pad).toFixed(2)}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}

const REASON = {
  sizes: (v) => (v.beds === '–' ? tr('rooms.why_size0', 'Main room {living} m²', v) : tr('rooms.why_sizes', 'Bedrooms {beds} m², living {living} m²', v)),
  light: (v) => tr('rooms.why_light', 'Windows in {n} of {m} living rooms and bedrooms', v),
  furniture: (v) => tr('rooms.why_furniture', '{n} of {m} usual pieces of furniture fit', v),
  passage: (v) => tr('rooms.why_passage', 'Hall and passage take {p}% of the floor', v),
  baths: (v) => (v.m ? tr('rooms.why_baths', 'Bathrooms: {n} for {m} bedrooms', v) : tr('rooms.why_bath0', 'Bathrooms: {n}', v)),
};
const SCOPES = { home: () => tr('rooms.here', 'This home only'), floor: (n) => tr('rooms.floor_n', 'Identical homes on this floor ({n})', { n }), building: (n) => tr('rooms.building_n', 'Identical homes in the building ({n})', { n }) };

const CSS = `
#room-panel { position: fixed; inset-inline-end: 84px; top: 84px; bottom: 92px; z-index: 1600; width: min(560px, calc(100vw - 32px)); box-sizing: border-box; overflow: auto; background: #fff; color: #17252b; border: 1px solid #d5dce5; border-radius: 12px; box-shadow: 0 16px 40px rgba(15,35,60,.2); padding: 12px 14px; font-size: 13px; line-height: 1.4; }
#room-panel[hidden] { display: none; }
#room-panel header { display: flex; align-items: center; justify-content: space-between; gap: 8px; position: sticky; top: -12px; background: #fff; z-index: 2; margin: -12px -14px 0; padding: 10px 14px 6px; }
#room-panel h2 { font-size: 15px; margin: 0; } #room-panel h3 { font-size: 13px; margin: 14px 0 6px; }
#room-panel button, #room-panel select, #room-panel input { font: inherit; }
#room-panel select, #room-panel input[type=text], #room-panel input[type=number] { border: 1px solid #b9c4cc; border-radius: 6px; padding: 5px 6px; background: #fff; color: inherit; min-height: 32px; box-sizing: border-box; }
#room-panel .rp-btn { border: 1px solid #b9c4cc; background: #fff; color: #17252b; border-radius: 8px; padding: 6px 12px; min-height: 34px; font-weight: 600; cursor: pointer; }
#room-panel .rp-btn.go { background: #0f4c4a; border-color: #0f4c4a; color: #fff; } #room-panel .rp-btn:disabled { opacity: .5; cursor: default; }
#room-panel :focus-visible { outline: 2px solid #0b6bcb; outline-offset: 1px; }
#rp-close { border: 0; background: none; font-size: 20px !important; min-width: 36px; min-height: 36px; cursor: pointer; color: #44545b; }
.rp-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
#rp-floor { margin-top: 8px; border: 1px solid #e2e8ec; border-radius: 8px; background: #f7f9fa; } #rp-floor svg { display: block; width: 100%; height: 170px; }
#rp-floor .home { cursor: pointer; } #rp-floor .home:focus { outline: none; } #rp-floor .home:focus-visible .edge, #rp-floor .home:hover .edge { stroke: #0b6bcb; stroke-width: .35; } #rp-floor .home.on .edge { stroke: #0f4c4a; stroke-width: .7; }
.rp-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.rp-card { display: flex; flex-direction: column; gap: 5px; text-align: start; border: 1px solid #d5dce5; border-radius: 10px; background: #fff; color: inherit; padding: 8px; cursor: pointer; min-width: 0; }
.rp-card:hover { border-color: #0f4c4a; } .rp-card[aria-pressed=true] { border-color: #0f4c4a; box-shadow: 0 0 0 2px #0f4c4a; }
.rp-card svg { width: 100%; height: 150px; background: #f7f9fa; border-radius: 6px; }
.rp-top { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; } .rp-top b { overflow-wrap: anywhere; } .rp-score { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rp-now { font-size: 11px; font-weight: 600; color: #0f4c4a; background: #e6f0ee; border-radius: 4px; padding: 1px 6px; align-self: flex-start; }
.rp-why { display: block; font-size: 11.5px; color: #44545b; } .rp-why > span { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; border-top: 1px solid #eef1f4; } .rp-why > span > span:last-child { white-space: nowrap; font-variant-numeric: tabular-nums; }
.rp-bad { font-size: 11.5px; color: #a8322a; } .rp-note { font-size: 11.5px; color: #55656c; margin: 6px 0; } .rp-warn { background: #fdf3e1; color: #6b4a06; border-radius: 8px; padding: 8px 10px; margin-top: 8px; }
#rp-scope { border: 0; padding: 0; margin: 10px 0 8px; display: grid; gap: 2px; } #rp-scope legend { font-weight: 600; padding: 0 0 2px; } #rp-scope label { display: flex; gap: 8px; align-items: center; min-height: 28px; }
.rp-type { border: 1px solid #e2e8ec; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; } .rp-type .rp-row { justify-content: space-between; } .rp-lim { font-size: 12px; margin-top: 6px; } .rp-lim input { width: 64px; }
#rp-save { border: 1px solid #0f4c4a; border-radius: 8px; padding: 10px; margin-top: 8px; display: grid; gap: 8px; }
body.rooms-on .toast { z-index: 1700; }
@media (max-width: 760px) {
  #room-panel { inset-inline: 0; top: auto; bottom: 58px; width: 100%; max-height: 72vh; border-radius: 16px 16px 0 0; }
  #room-panel .rp-btn, #room-panel select, #room-panel input[type=text], #room-panel input[type=number], #rp-close { min-height: 40px; } #rp-scope label { min-height: 40px; } #room-panel input[type=checkbox], #room-panel input[type=radio] { width: 20px; height: 20px; }
  .rp-cards { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: 78%; overflow-x: auto; scroll-snap-type: x proximity; padding: 3px; } .rp-card { scroll-snap-align: start; }
  body.rooms-on .vp-cut { display: none; }
}`;

/**
 * api: { design() -> D, project(), mass(id) -> the stored building, ready() -> null | why not, at() -> { massId, k, id } | null (home picked in the view),
 *        change(fn) (one undo step; an { error } changes nothing), show(massId, k, id), toast(text, ms), download(name, text, mime), fileName() }
 */
export function setupRoomPanel(api) {
  let el = null, at = { massId: null, k: 0, id: null }, pick = null, scope = 'home', saving = false, back = null, told = null, turnKey = 0;
  const $ = (q) => el.querySelector(q), isOpen = () => !!el && !el.hidden;
  const buildings = () => (api.design()?.masses || []).filter((x) => !x.m.wholeHome && x.floorData.some((f) => f.use === 'residential' && f.layout.units.length));
  const here = () => { const x = buildings().find((y) => y.m.id === at.massId), f = x?.floorData[at.k], u = f?.layout.units.find((v) => String(v.id) === String(at.id)); return { x, f, u }; };

  function build() {
    const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
    el = document.createElement('div'); el.id = 'room-panel'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('data-no-i18n', '');
    document.body.appendChild(el);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (saving) { saving = false; draw(); } else close(); } else if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); });
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
  }
  function settle() {
    const list = buildings();
    let x = list.find((y) => y.m.id === at.massId) || list[0];
    if (!x) { at = { massId: null, k: 0, id: null }; return; }
    const good = (f) => f?.use === 'residential' && f.layout.units.length;
    let k = at.massId === x.m.id && good(x.floorData[at.k]) ? at.k : (x.floorData.find((f) => f.k > 0 && good(f)) || x.floorData.find(good)).k;
    const units = x.floorData[k].layout.units, u = units.find((v) => String(v.id) === String(at.id)) || units.find(isHome) || units[0];
    at = { massId: x.m.id, k, id: u.id };
  }

  /** Layouts of the picked home, with the one in use now when it came from another home. */
  function options(f, u) {
    const L = plainFloor(f.layout), plain = L.units.find((v) => v.id === u.id) || u, list = layoutOptions(L, plain, typesOf(api.project())).map((o) => ({ ...o }));
    const text = (p) => JSON.stringify([p.rooms, p.min || 0]);
    if (u.roomPlan) {
      const now = list.find((o) => text(o.keep) === text(u.roomPlan));
      if (now) now.now = true;
      else { const plan = roomsForUnit(u, ...around(f.layout, u)); list.splice(1, 0, { id: 'now', plan, keep: u.roomPlan, ...scoreLayout(plan, plain), now: true }); }
    } else if (list[0]) list[0].now = true;
    let n = 0;
    for (const o of list) o.name = o.auto ? tr('rooms.auto', 'Automatic') : o.lib ? o.lib.name : o.mirror ? tr('rooms.mirror', 'Layout {n}, mirrored', { n: ++n }) : tr('rooms.layout_n', 'Layout {n}', { n: ++n });
    return list;
  }

  function floorSvg(x, f, u) {
    const L = f.layout, turn = -wallAngle(x.m.shapes), map = (p) => { const q = P.rot(p, [0, 0], turn); return [q[0], -q[1]]; }, b = P.bbox(P.regionPts(x.m.shapes).map(map)), pad = 1;
    const d = (R) => path(R.flatMap((s) => [s.outer, ...(s.holes || [])]).map((r) => r.map(map))), size = Math.max(1.6, Math.min(3, b.w / 26));
    let g = `<path d="${d(L.corridor || [])}" fill="#dde3e6"/><path d="${d(L.cores || [])}" fill="#5b6b72"/>`;
    for (const v of L.units) {
      const c = map(P.regionCentroid(v.shape)), css = UNIT_TYPES.find((t) => t.key === v.type)?.css || '#ddd';
      const name = tr('rooms.home_label', '{type}, {area} m², home {id}', { type: typeName(v.type), area: n1(v.area), id: v.id }) + (v.roomPlan ? `, ${tr('rooms.chosen', 'chosen layout')}` : '');
      g += `<g class="home${v === u ? ' on' : ''}" data-home="${esc(v.id)}" role="button" tabindex="0" aria-pressed="${v === u}" aria-label="${esc(name)}"><path class="edge" d="${d(v.shape)}" fill="${css}" fill-rule="evenodd" stroke="#44545b" stroke-width=".15"/>${v.roomPlan ? `<circle cx="${c[0].toFixed(2)}" cy="${(c[1] - size).toFixed(2)}" r="${(size * 0.35).toFixed(2)}" fill="#0f4c4a"/>` : ''}<text x="${c[0].toFixed(2)}" y="${(c[1] + size * 0.35).toFixed(2)}" font-size="${size.toFixed(2)}" text-anchor="middle" fill="#17252b" font-weight="600">${esc(v.id)}</text></g>`;
    }
    return `<svg viewBox="${(b.x0 - pad).toFixed(2)} ${(b.y0 - pad).toFixed(2)} ${(b.w + 2 * pad).toFixed(2)} ${(b.h + 2 * pad).toFixed(2)}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${esc(tr('rooms.pick', 'Pick a home on the floor plan'))}">${g}</svg>`;
  }

  const head = () => `<header><h2 id="rp-title">${esc(tr('rooms.title', 'Room layouts'))}</h2><button id="rp-close" type="button" data-act="close" aria-label="${esc(tr('common.close', 'Close'))}">×</button></header>`;
  function lostNote() {
    const lost = api.design()?.roomChoices?.lost || [];
    if (!lost.length) return '';
    const n = lost.reduce((t, e) => t + e.had - e.now, 0);
    return `<div class="rp-warn" id="rp-lost"><b>${esc(tr('rooms.lost', 'Back to the automatic layout: {n} homes', { n }))}</b><div>${esc(tr('rooms.lost_why', 'Their outline changed or their rooms no longer pass the checks. The choice returns if you undo the change.'))}</div>
      <button class="rp-btn" type="button" data-act="forget" style="margin-top:6px">${esc(tr('rooms.forget', 'Forget these choices'))}</button></div>`;
  }
  function typesSection() {
    const list = typesOf(api.project());
    const lim = (t, i, end) => `<input type="number" step="0.1" data-lim="${end}${i}" value="${t.plan[end][i]}" min="1" max="100" aria-label="${esc(end === 'min' ? (i ? tr('rooms.min_d', 'Smallest depth, m') : tr('rooms.min_w', 'Smallest width, m')) : (i ? tr('rooms.max_d', 'Largest depth, m') : tr('rooms.max_w', 'Largest width, m')))}">`;
    return `<h3>${esc(tr('rooms.types', 'My home types'))}</h3>
      ${list.length ? list.map((t) => `<div class="rp-type" data-type="${esc(t.id)}"><div class="rp-row"><b${dirAuto()}>${esc(t.name)}</b><span>${esc(typeName(t.type))} · ${n1(t.plan.w)} × ${n1(t.plan.d)} m</span></div>
        <div class="rp-row rp-lim"><span>${esc(tr('rooms.width', 'Width'))} ${lim(t, 0, 'min')} – ${lim(t, 0, 'max')} m</span><span>${esc(tr('rooms.depth', 'Depth'))} ${lim(t, 1, 'min')} – ${lim(t, 1, 'max')} m</span></div>
        <div class="rp-row" style="margin-top:6px"><label class="rp-row"><input type="checkbox" data-act="prefer" ${t.on ? 'checked' : ''}> ${esc(tr('rooms.prefer', 'Use wherever it fits and passes the checks'))}</label><button class="rp-btn" type="button" data-act="remove">${esc(tr('rooms.remove', 'Remove'))}</button></div></div>`).join('') : `<p class="rp-note">${esc(tr('rooms.no_types', 'Save a layout you like. It is then offered for every home it fits, turned, mirrored or stretched within your limits.'))}</p>`}
      <div class="rp-row"><button class="rp-btn" type="button" data-act="export" ${list.length ? '' : 'disabled'}>${esc(tr('rooms.export', 'Save types to a file'))}</button><button class="rp-btn" type="button" data-act="import">${esc(tr('rooms.import', 'Add types from a file'))}</button><input type="file" id="rp-file" accept=".json,application/json" hidden></div>`;
  }

  function draw() {
    if (!el) return;
    settle();
    const no = api.ready(), { x, f, u } = here(), y = el.scrollTop, focus = el.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    el.setAttribute('aria-label', tr('rooms.title', 'Room layouts'));
    if (no || !u) { el.innerHTML = `${head()}<p>${esc(no || tr('rooms.none', 'This design has no floor with homes.'))}</p>${no ? '' : typesSection()}`; return; }
    const list = buildings(), floors = x.floorData.filter((q) => q.use === 'residential' && q.layout.units.length);
    el.innerHTML = `${head()}${lostNote()}
      <div class="rp-row">${list.length > 1 ? `<label>${esc(tr('rooms.building', 'Building'))} <select id="rp-mass">${list.map((q, i) => `<option value="${esc(q.m.id)}" ${q === x ? 'selected' : ''}>${esc(q.m.name || `${i + 1}`)}</option>`).join('')}</select></label>` : ''}
        <label>${esc(tr('cut.floor', 'Floor'))} <select id="rp-level">${floors.map((q) => `<option value="${q.k}" ${q.k === at.k ? 'selected' : ''}>${q.k}</option>`).join('')}</select></label><span class="rp-note" style="margin:0">${esc(tr('rooms.pick', 'Pick a home on the floor plan'))}</span></div>
      <div id="rp-floor">${floorSvg(x, f, u)}</div>
      <h3 id="rp-home">${esc(tr('rooms.home', 'Home {id}: {type}, {area} m²', { id: u.id, type: typeName(u.type), area: n1(u.area) }))}</h3>
      <div id="rp-options" aria-live="polite"><p class="rp-note">${esc(tr('rooms.working', 'Working out the layouts…'))}</p></div><div id="rp-types">${typesSection()}</div>`;
    const turn = ++turnKey;
    setTimeout(() => { if (turn === turnKey && isOpen()) { drawOptions(); restore(y, focus); } }, 20);
    restore(y, focus);
  }
  const focusKey = (n) => (n.id ? `#${n.id}` : n.dataset?.home != null ? `[data-home="${CSS_escape(n.dataset.home)}"]` : n.dataset?.opt ? `[data-opt="${CSS_escape(n.dataset.opt)}"]` : n.name === 'rp-scope' ? `[name=rp-scope][value=${n.value}]` : null);
  const CSS_escape = (s) => String(s).replace(/["\\]/g, '\\$&');
  function restore(y, key) { el.scrollTop = y; if (key && !el.contains(document.activeElement)) el.querySelector(key)?.focus({ preventScroll: true }); }

  let shown = [];
  function drawOptions() {
    const box = $('#rp-options'), { x, f, u } = here();
    if (!box || !u) return;
    if (!isHome(u)) { box.innerHTML = `<p class="rp-note">${esc(tr('rooms.fixed', 'This building uses a fixed plan with its own rooms, so there are no layouts to choose.'))}</p>`; shown = []; return; }
    shown = options(f, u);
    if (!shown.length) { box.innerHTML = `<p class="rp-note">${esc(tr('rooms.no_layout', 'No room layout fits this home. Its shape or its outside wall is too small.'))}</p>`; return; }
    if (!shown.some((o) => o.id === pick)) pick = (shown.find((o) => o.now) || shown[0]).id;
    const sel = shown.find((o) => o.id === pick), turn = turnOf(shown[0].plan, u), n = { floor: sameHomes(x.floorData, at.k, u, 'floor').length, building: sameHomes(x.floorData, at.k, u, 'building').length };
    if (scope === 'floor' && n.floor < 2) scope = 'home';
    if (scope === 'building' && n.building < 2) scope = 'home';
    const card = (o) => `<button type="button" class="rp-card" data-opt="${esc(o.id)}" aria-pressed="${o.id === pick}">${layoutSvg(o.plan, u, turn, o.name)}
      <span class="rp-top"><b${dirAuto()}>${esc(o.name)}</b><span class="rp-score">${esc(tr('rooms.score', '{n} of 100', { n: o.score }))}</span></span>
      ${o.now ? `<span class="rp-now">${esc(tr('rooms.now', 'In use'))}</span>` : ''}${o.lib ? `<span class="rp-now">${esc(tr('rooms.mine', 'My home type'))}</span>` : ''}
      ${o.fails.length ? `<span class="rp-bad"${dirAuto()}>${esc(tr('rooms.fails', 'Fails {n} room checks:', { n: o.fails.length }))} ${esc(o.fails.slice(0, 2).map((q) => `${q.room}, ${q.why}`).join('; '))}</span>` : ''}
      <span class="rp-why">${o.rows.map((r) => `<span><span>${esc(REASON[r.key](r.v))}</span><span dir="ltr">${r.points}/${r.max}</span></span>`).join('')}</span></button>`;
    box.innerHTML = `<div class="rp-cards">${shown.map(card).join('')}</div>
      ${shown.length < 3 ? `<p class="rp-note">${esc(tr('rooms.few', 'This home takes no more clearly different layouts.'))}</p>` : ''}
      <p class="rp-note">${esc(tr('rooms.score_note', 'The score helps compare layouts of one home. It is this tool’s own measure, not a code check.'))}</p>
      <fieldset id="rp-scope"><legend>${esc(tr('rooms.where', 'Use it for'))}</legend>${['home', 'floor', 'building'].map((s) => (s !== 'home' && n[s] < 2 ? '' : `<label><input type="radio" name="rp-scope" value="${s}" ${s === scope ? 'checked' : ''}> ${esc(SCOPES[s](n[s]))}</label>`)).join('')}</fieldset>
      <div class="rp-row"><button class="rp-btn go" type="button" id="rp-use" data-act="use" ${sel.auto && !api.mass(at.massId)?.roomPlans?.length && !typesOf(api.project()).some((t) => t.on) ? 'disabled' : ''}>${esc(sel.auto ? tr('rooms.back_auto', 'Back to automatic') : tr('rooms.use', 'Use this layout'))}</button>
        ${sel.auto ? '' : `<button class="rp-btn" type="button" id="rp-auto" data-act="auto">${esc(tr('rooms.back_auto', 'Back to automatic'))}</button>`}
        ${sel.lib || sel.fails.length ? '' : `<button class="rp-btn" type="button" id="rp-keep" data-act="keep">${esc(tr('rooms.keep', 'Save as my home type'))}</button>`}</div>${saving ? saveForm(sel, u) : ''}`;
    if (saving) $('#rp-name').focus();
  }
  function saveForm(o, u) {
    const f = (id, label, v) => `<label>${esc(label)} <input type="number" id="${id}" step="0.1" min="1" max="100" value="${v}" style="width:72px"> m</label>`, r = (v) => Math.round(v * 10) / 10;
    return `<div id="rp-save"><label>${esc(tr('rooms.name', 'Name'))} <input type="text" id="rp-name" maxlength="${LIMITS.name}" value="${esc(`${typeName(u.type)} ${n1(o.keep.w)} × ${n1(o.keep.d)}`)}"></label>
      <div>${esc(tr('rooms.kind_size', '{type}, {w} × {d} m (width along the entry side)', { type: typeName(u.type), w: n1(o.keep.w), d: n1(o.keep.d) }))}</div>
      <div class="rp-row">${f('rp-w0', tr('rooms.min_w', 'Smallest width, m'), r(o.keep.w * 0.9))}${f('rp-w1', tr('rooms.max_w', 'Largest width, m'), r(o.keep.w * 1.1))}</div>
      <div class="rp-row">${f('rp-d0', tr('rooms.min_d', 'Smallest depth, m'), r(o.keep.d * 0.9))}${f('rp-d1', tr('rooms.max_d', 'Largest depth, m'), r(o.keep.d * 1.1))}</div>
      <div class="rp-row"><button class="rp-btn go" type="button" data-act="save">${esc(tr('common.save', 'Save'))}</button><button class="rp-btn" type="button" data-act="nosave">${esc(tr('common.cancel', 'Cancel'))}</button></div></div>`;
  }

  function use(option) {
    const { x, u } = here(), m = api.mass(at.massId);
    if (!m || !u) return;
    const plain = plainFloor(x.floorData[at.k].layout).units.find((v) => v.id === u.id) || u;
    const r = api.change(() => chooseLayout(m, x.floorData, at.k, plain, scope, option, typesOf(api.project())));
    if (r?.error) { api.toast(tr('rooms.full', 'This building holds as many different choices as it can. Use a wider choice, or go back to automatic first.'), 5000); return; }
    if (option) { pick = option.id === 'now' ? pick : option.id; } else pick = null;
    api.toast(!option ? tr('rooms.did_auto', 'Automatic layout: {n} homes', { n: r.homes }) : r.used < r.homes ? tr('rooms.did_some', 'Layout used in {n} of {m} homes. In the others it does not pass the room checks.', { n: r.used, m: r.homes }) : tr('rooms.did', 'Layout used in {n} homes', { n: r.used }), 4000);
  }
  /** Homes of the design a type fits, for the message after a type is saved or preferred. */
  const fitted = (t) => buildings().reduce((s, x) => s + x.floorData.filter((f) => f.use === 'residential').reduce((q, f) => q + withRoomChoices(f.layout, { roomPlans: [] }, f.k, [{ ...t, on: true }]).preferred, 0), 0);
  const setTypes = (list) => { const p = api.project(); if (list.length) p.homeTypes = list; else delete p.homeTypes; };

  function onClick(e) {
    const home = e.target.closest('[data-home]'), opt = e.target.closest('[data-opt]'), act = e.target.closest('[data-act]')?.dataset.act;
    if (home) { goTo(home.dataset.home); return; }
    if (opt) { pick = opt.dataset.opt; saving = false; const y = el.scrollTop, left = $('.rp-cards').scrollLeft; drawOptions(); restore(y, `[data-opt="${CSS_escape(pick)}"]`); $('.rp-cards').scrollLeft = left; return; }
    const id = e.target.closest('[data-type]')?.dataset.type, project = api.project(), sel = shown.find((o) => o.id === pick);
    if (act === 'close') close();
    else if (act === 'use') use(sel?.auto ? null : sel);
    else if (act === 'auto') use(null);
    else if (act === 'keep') { saving = true; drawOptions(); $('#rp-save')?.scrollIntoView({ block: 'nearest' }); }
    else if (act === 'nosave') { saving = false; drawOptions(); }
    else if (act === 'save') {
      const v = (q) => Number($(q).value), { u } = here(), name = $('#rp-name').value;
      if (typesOf(project).length >= LIMITS.types) { api.toast(tr('rooms.types_full', 'The project holds {n} home types at most.', { n: LIMITS.types }), 4000); return; }
      const t = makeType(sel, u.type, name, { min: [v('#rp-w0'), v('#rp-d0')], max: [v('#rp-w1'), v('#rp-d1')] });
      if (!t) { api.toast(tr('rooms.need_name', 'Give the home type a name.'), 4000); $('#rp-name').focus(); return; }
      saving = false;
      api.change(() => setTypes([...typesOf(project), t]));
      api.toast(tr('rooms.saved', '“{name}” saved. It fits {n} homes of this design.', { name: t.name, n: fitted(t) }), 4000);
    } else if (act === 'remove') api.change(() => setTypes(typesOf(project).filter((t) => t.id !== id)));
    else if (act === 'forget') api.change(() => { for (const x of api.design().roomChoices.lost.reduce((m, q) => m.set(q.massId, [...(m.get(q.massId) || []), q.id]), new Map())) { const m = api.mass(x[0]); if (m) dropChoices(m, x[1]); } });
    else if (act === 'export') api.download(`${api.fileName()}_home_types.json`, typesFile(typesOf(project)), 'application/json');
    else if (act === 'import') $('#rp-file').click();
  }
  function goTo(id) { at.id = id; pick = null; saving = false; draw(); el.querySelector(`[data-home="${CSS_escape(id)}"]`)?.focus({ preventScroll: true }); api.show(at.massId, at.k, id); }
  async function onChange(e) {
    const n = e.target, project = api.project(), id = n.closest('[data-type]')?.dataset.type;
    if (n.id === 'rp-mass') { at = { massId: n.value, k: 1, id: null }; pick = null; draw(); api.show(at.massId, at.k, at.id); }
    else if (n.id === 'rp-level') { at.k = Number(n.value); pick = null; draw(); api.show(at.massId, at.k, at.id); }
    else if (n.name === 'rp-scope') scope = n.value;
    else if (n.dataset.act === 'prefer') {
      const on = n.checked;
      api.change(() => setTypes(typesOf(project).map((t) => (t.id === id ? { ...t, on } : t))));
      if (on) api.toast(tr('rooms.did_prefer', 'Used in {n} homes that had no choice of their own', { n: api.design()?.roomChoices?.preferred || 0 }), 4000);
    } else if (n.dataset.lim) {
      const t = typesOf(project).find((q) => q.id === id), end = n.dataset.lim.slice(0, 3), i = Number(n.dataset.lim[3]), size = { min: [...t.plan.min], max: [...t.plan.max] };
      size[end][i] = Number(n.value);
      const next = makeType({ keep: t.plan }, t.type, t.name, size, t.id);
      if (next) api.change(() => setTypes(typesOf(project).map((q) => (q.id === id ? { ...next, on: t.on } : q)))); else draw();
    } else if (n.id === 'rp-file' && n.files[0]) {
      const file = n.files[0]; n.value = '';
      const r = file.size > LIMITS.file ? { error: 'size' } : readTypesFile(await file.text(), typesOf(project));
      if (r.error) { api.toast(r.error === 'size' ? tr('rooms.bad_size', 'This file is too large for home types.') : r.error === 'full' ? tr('rooms.types_full', 'The project holds {n} home types at most.', { n: LIMITS.types }) : tr('rooms.bad_file', 'This is not a home types file from ArchiTwin Concept.'), 5000); return; }
      if (r.added) api.change(() => setTypes(r.types));
      api.toast(tr('rooms.imported', 'Home types added: {n}. Already here: {same}. Not usable: {bad}.', { n: r.added, same: r.same, bad: r.bad }), 5000);
    }
  }
  document.addEventListener('keydown', (e) => { const h = isOpen() && e.target.closest?.('#rp-floor [data-home]'); if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); goTo(h.dataset.home); } }, true);

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen() && !e.defaultPrevented && !document.querySelector('.modal-bg')) close(); });
  onLocaleChange(() => { if (isOpen()) draw(); });

  function open(where = api.at()) {
    if (!el) build();
    if (!isOpen()) back = document.activeElement;
    if (where) at = { ...at, ...where };
    pick = null; saving = false; el.hidden = false; document.body.classList.add('rooms-on');
    draw(); $('#rp-close').focus({ preventScroll: true });
  }
  function close() { if (!isOpen()) return; el.hidden = true; document.body.classList.remove('rooms-on'); if (back?.isConnected) back.focus({ preventScroll: true }); }
  /** After the design changed: the open panel follows, and choices that no longer hold are said once. */
  function sync() {
    const lost = api.design()?.roomChoices?.lost || [], key = lost.map((e) => `${e.massId}${e.id}${e.now}`).join();
    if (key && key !== told) api.toast(tr('rooms.lost', 'Back to the automatic layout: {n} homes', { n: lost.reduce((t, e) => t + e.had - e.now, 0) }) + '. ' + tr('rooms.lost_why', 'Their outline changed or their rooms no longer pass the checks. The choice returns if you undo the change.'), 7000);
    told = key;
    if (isOpen()) { const w = api.at(); if (w && w.massId === at.massId && w.k === at.k && String(w.id) !== String(at.id)) { at = { ...w }; pick = null; } draw(); }
  }
  return { open, close, sync, isOpen, toggle: () => (isOpen() ? close() : open()) };
}
