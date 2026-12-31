// The Facade panel: a system from picture cards, where it applies, its settings, single windows and the glass of each facing.
// It stays at the side of the view; while it is open a click in the view chooses a wall (or a window on the Windows tab) and
// nothing is pushed or pulled. All rules for the data are in facade-rules.js; one change is one step to undo.
import { H, N, throttle } from './util.js';
import { partsOf } from './building-parts.js';
import { tr } from './i18n.js';
import { facadeFloors } from './parametric.js';
import { facadePaths } from './curves.js';
import { ORIENTATIONS } from './facade-study.js';
import { SYSTEMS, LIMITS, FINISH, facadeCells, facadeGlass, facadeIssue, hasFacadeSystem, lostCells } from './facade-system.js';
import { useOf, systemsFor, fieldsFor, inTarget, ruleOf, specOf, setSpec, clearSpec, placesOf, startFacade, earlierFacade, glassReached, cellOf, putCells, copyCell, cellOnRay, facadePicture } from './facade-rules.js';

const SLAB = 0.3, r2 = (v) => Math.round(v * 100) / 100, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sysName = (id) => tr(`fe.sys_${id}`, SYSTEMS[id].label);
const side = (o) => ({ N: () => tr('fe.north', 'North'), E: () => tr('fe.east', 'East'), S: () => tr('fe.south', 'South'), W: () => tr('fe.west', 'West') })[o]();
/** Number settings: [label, unit, step]. */
const FIELD = {
  bay: () => [tr('fe.bay', 'Bay width'), tr('fe.m', 'm'), 0.05], glass: () => [tr('fe.glass', 'Glass share'), '%', 1], sill: () => [tr('fe.sill', 'Sill height'), tr('fe.m', 'm'), 0.05],
  mullion: () => [tr('fe.mullion', 'Frame width'), tr('fe.m', 'm'), 0.01], reveal: () => [tr('fe.reveal', 'Reveal depth'), tr('fe.m', 'm'), 0.01],
  fin_d: () => [tr('fe.fin_d', 'Upright fins, depth'), tr('fe.m', 'm'), 0.05], fin_n: () => [tr('fe.fin_n', 'A fin every'), tr('fe.bays', 'bays'), 1],
  shade_d: () => [tr('fe.shade_d', 'Flat shades, depth'), tr('fe.m', 'm'), 0.05], shade_n: () => [tr('fe.shade_n', 'Shades per storey'), '', 1],
  balcony_d: () => [tr('fe.balcony_d', 'Balcony depth'), tr('fe.m', 'm'), 0.05], balcony_every: () => [tr('fe.balcony_every', 'A balcony every'), tr('fe.bays', 'bays'), 1],
  screen: () => [tr('fe.screen', 'Bays with a screen'), '%', 5],
};
const COLOUR = { wall: () => tr('fe.c_wall', 'Wall'), accent: () => tr('fe.c_accent', 'Accent'), frame: () => tr('fe.c_frame', 'Frames'), glass_color: () => tr('fe.c_glass', 'Glass') };
const BALCONY = { none: () => tr('fe.b_none', 'None'), projecting: () => tr('fe.b_projecting', 'Projecting'), recessed: () => tr('fe.b_recessed', 'Recessed'), continuous: () => tr('fe.b_continuous', 'Continuous') };
const RAIL = { glass: () => tr('fe.r_glass', 'Glass'), metal: () => tr('fe.r_metal', 'Metal bars'), solid: () => tr('fe.r_solid', 'Solid') };
const TABS = { system: () => tr('fe.t_system', 'System'), settings: () => tr('fe.t_settings', 'Settings'), windows: () => tr('fe.t_windows', 'Windows'), glass: () => tr('fe.t_glass', 'Glass') };

export function mountFacadeEdit({ S, scene, selected, requireAlt, pushUndo, commit, toast, onState = () => {} }) {
  let open = false, tab = 'system', target = { where: 'all' }, at = null, more = false, asking = null, busy = null, mass = null, drawn = '', opener = null, dir = null; const lostBefore = new Map();
  const el = document.createElement('section');
  el.id = 'facade-panel'; el.hidden = true; el.setAttribute('role', 'region'); document.body.append(el);
  const usable = () => (S.tool === 'select' && S.preview == null && !S.scope ? selected() : null);
  const rowsOf = (m) => facadeCells(m, facadeFloors(m));
  const wallName = (m, i) => { const p = facadePaths(m)[i], n = p.at(p.length / 2).n, o = Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] >= 0 ? 'N' : 'S') : n[0] >= 0 ? 'E' : 'W'; return tr('fe.wall_n', 'Wall {n} · {side} · {length} m', { n: i + 1, side: side(o), length: N(p.length, 1) }); };
  const placeName = (m, t) => (t.where === 'all' ? tr('fe.all', 'Whole building') : t.where === 'ground' ? tr('fe.ground', 'Ground floor') : t.where === 'wall' ? wallName(m, t.wall) : t.where === 'floors' ? `${wallName(m, t.wall)} · ${tr('fe.floors_n', 'floors {a}–{b}', { a: t.from + 1, b: Math.min(m.floors, t.through + 1) })}` : tr('fe.facing', 'Walls facing {side}', { side: side(t.where) }));
  const longest = (m) => facadePaths(m).reduce((b, p, i, l) => (!p.courtyard && p.length > (l[b]?.length || 0) ? i : b), 0);

  /** Keeps the chosen place and window inside the building as it is now. */
  function settle(m) {
    const n = facadePaths(m).length;
    if (mass !== m.id) { if (mass != null) { target = { where: 'all' }; at = null; asking = null; } mass = m.id; clearOfPanel(m); }
    if (dir !== document.documentElement.dir) { if (dir != null) clearOfPanel(m); dir = document.documentElement.dir; }
    if (target.wall != null && target.wall >= n) target = { where: 'all' };
    if (target.where === 'floors' && target.from >= m.floors) target = { where: 'all' };
    if (busy && JSON.stringify(busy.facade) === JSON.stringify(m.facade ?? null)) release();
  }
  const release = () => { busy = null; S.editing = false; };
  const preview = throttle(() => { scene.rebuild(); marks(); }, 60);

  /** The other parts of a building that a setback cut in two: the whole building, and walls by direction, reach them too. */
  const others = (m) => { const t = target.where; return t === 'all' || ORIENTATIONS.includes(t) ? partsOf(window.alt?.(), m).filter((q) => q !== m) : []; };
  /** White view hides every facade: it is switched off by the first change, and that is said. */
  const seen = () => (window.__showFacades?.() ? ` · ${tr('fe.white_off', 'White view is now off')}` : '');
  /** One change. held: a slider is still moving, so the view follows and undo waits for the end. */
  function change(make, held = false, parts = []) {
    const m = selected(); if (!m || !requireAlt()) return false;
    const base = busy ? busy.facade : m.facade ? structuredClone(m.facade) : null; let next;
    try { next = make(base ? structuredClone(base) : startFacade(m), m); } catch (e) { toast(/Too many/.test(e.message) ? tr('fe.too_many', 'Too many single changes. Set the wall or the building instead.') : e.message); return false; }
    if (!next) return false; const why = facadeIssue(next); if (why) { toast(tr('fe.not_possible', 'That value is not possible here.')); return false; }
    if (held) { busy ||= { facade: base }; S.editing = true; m.facade = next; preview(); return true; }
    if (busy) { if (busy.facade) m.facade = busy.facade; else delete m.facade; release(); }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), more = parts.flatMap((q) => { try { const f = make(q.facade ? structuredClone(q.facade) : startFacade(q), q); return f && !facadeIssue(f) && !same(f, q.facade) ? [[q, f]] : []; } catch { return []; } });
    if (same(next, m.facade) && !more.length) { draw(true); return true; }
    pushUndo(); m.facade = next; for (const [q, f] of more) q.facade = f; commit(); draw(true); const white = seen(); if (white) toast(white.slice(3)); return true;
  }
  /** Windows changed by hand that lost their place are said once, whatever caused it. */
  function watchLost(m, rows) {
    const n = m.facade?.cells?.length ? lostCells(m, rows).length : 0, was = lostBefore.get(m.id);
    lostBefore.set(m.id, n); if (was != null && n > was) toast(tr('fe.lost_now', 'Windows changed by hand that no longer fit: {n}. They are left out. Undo brings them back.', { n }), 7000); return n;
  }

  // ---- choosing a system
  function choose(id, sure = false) {
    const m = selected(); if (!m) return; const old = earlierFacade(m);
    if (old.length && !sure) { asking = { id, old }; draw(true); el.querySelector('[data-fe=replace]')?.focus(); return; }
    asking = null; const parts = others(m), has = (q) => !!q.facade && specOf(q.facade, target, q).system === id, had = [m, ...parts].every(has), fresh = new Set([m, ...parts].filter((q) => !q.facade)), white = seen();
    if (!had) change((f, q) => (fresh.has(q) && target.where === 'all' ? startFacade(q, id) : has(q) ? f : setSpec(f, target, { system: id })), false, parts);
    const now = selected(); if (now?.facade && (!had || white)) toast(`${sysName(id)} · ${placeName(now, target)}${white}`);
  }
  const earlierText = ([k, v]) => ({
    windows: () => tr('fe.old_windows', 'Windows of {w} × {h} m, one every {s} m', { w: N(v.w, 1), h: N(v.h, 1), s: N(v.s, 1) }), balconies: () => tr('fe.old_balconies', 'Balconies of the building generator'), cornices: () => tr('fe.old_cornices', 'Cornices'),
    study: () => tr('fe.old_study', 'Facade study values: {sides}', { sides: v.sides }), floors: () => tr('fe.old_floors', 'Facade style or colour of single floors'),
  })[k]();

  // ---- drawing the panel
  const slider = (id, label, unit, lo, hi, step, v, more = '') => `<div class="fe-row"><label for="${id}">${H(label)}</label><input type="range" id="${id}-r" data-for="${id}" min="${lo}" max="${hi}" step="${step}" value="${v}" aria-label="${H(label)}"><span class="fe-num"><input type="number" id="${id}" min="${lo}" max="${hi}" step="${step}" value="${v}"${more}><span>${H(unit)}</span></span></div>`;
  function place(m) {
    const t = target, opt = (v, l, off = false) => `<option value="${v}" ${t.where === v ? 'selected' : ''} ${off ? 'disabled' : ''}>${H(l)}</option>`, walls = facadePaths(m);
    return `<div class="fe-place"><label for="fe-where">${tr('fe.applies', 'Applies to')}</label><select id="fe-where">${opt('all', tr('fe.all', 'Whole building'))}${opt('ground', tr('fe.ground', 'Ground floor'))}${opt('wall', tr('fe.this_wall', 'This wall'))}${m.floors > 1 ? opt('floors', tr('fe.this_wall_floors', 'This wall, some floors')) : ''}${ORIENTATIONS.map((o) => opt(o, tr('fe.facing', 'Walls facing {side}', { side: side(o) }))).join('')}</select>
      ${t.wall != null ? `<select id="fe-wall" aria-label="${tr('fe.wall', 'Wall')}">${walls.map((p, i) => (p.length < 0.6 ? '' : `<option value="${i}" ${i === t.wall ? 'selected' : ''}>${H(wallName(m, i))}</option>`)).join('')}</select>` : ''}
      ${t.where === 'floors' ? `<span class="fe-floors">${tr('fe.floors', 'Floors')} <input type="number" id="fe-from" min="1" max="${m.floors}" value="${t.from + 1}" aria-label="${tr('fe.first_floor', 'First floor, 1 is the ground floor')}"> – <input type="number" id="fe-through" min="1" max="${m.floors}" value="${Math.min(m.floors, t.through + 1)}" aria-label="${tr('fe.last_floor', 'Last floor')}"></span>` : ''}
      <p class="fe-hint">${tr('fe.click_wall', 'Or click a wall in the view.')}</p></div>`;
  }
  /** Places that keep settings of their own, so a change to the whole building does not reach them. */
  function apart(m) {
    const list = placesOf(m.facade); if (!list.length) return '';
    return `<div class="fe-apart"><span>${tr('fe.apart', 'Set on their own:')}</span>${list.slice(0, 12).map((t, i) => `<span class="fe-chip"><button type="button" data-fe="goto" data-i="${i}">${H(placeName(m, t))}</button><button type="button" data-fe="drop" data-i="${i}" aria-label="${H(tr('fe.drop', 'Remove the settings of {place}', { place: placeName(m, t) }))}">✕</button></span>`).join('')}${list.length > 12 ? `<span>+${list.length - 12}</span>` : ''}</div>`;
  }
  function systemTab(m) {
    if (asking) return `<div class="fe-ask" role="alertdialog" aria-label="${tr('fe.replace_title', 'Replace the earlier facade?')}"><b>${tr('fe.replace_title', 'Replace the earlier facade?')}</b><p>${tr('fe.replace_text', 'The new facade ({system}) takes the place of:', { system: sysName(asking.id) })}</p><ul>${asking.old.map((o) => `<li>${H(earlierText(o))}</li>`).join('')}</ul><p>${tr('fe.replace_keep', 'The earlier values stay saved. Removing the facade system brings them back.')}</p><div class="fe-btns"><button type="button" class="on" data-fe="replace">${tr('fe.replace', 'Replace')}</button><button type="button" data-fe="keep">${tr('fe.keep', 'Keep the earlier facade')}</button></div></div>`;
    const { own, more: rest, first } = systemsFor(m), now = m.facade ? specOf(m.facade, target, m).system : null, showAll = more || rest.includes(now);
    const cards = (ids) => `<div class="fe-cards" role="radiogroup" aria-label="${tr('fe.systems', 'Facade systems')}">${ids.map((id) => `<button type="button" class="fe-card" role="radio" aria-checked="${id === now}" data-system="${id}" id="fe-sys-${id}">${facadePicture(id)}<span>${H(sysName(id))}</span>${!now && id === first ? `<em>${tr('fe.suggested', 'Suggested')}</em>` : ''}</button>`).join('')}</div>`;
    return `${cards(own)}<button type="button" class="fe-more" data-fe="more" id="fe-more" aria-expanded="${showAll}">${showAll ? tr('fe.fewer', 'Fewer') : tr('fe.more', 'More systems')}</button>${showAll ? cards(rest) : ''}${m.facade ? `<button type="button" class="fe-link" data-fe="remove" id="fe-remove">${earlierFacade({ ...m, facade: null }).length ? tr('fe.remove_back', 'Remove and return to the earlier facade') : tr('fe.remove', 'Remove the facade system')}</button>` : ''}`;
  }
  function settingsTab(m, rows) {
    const s = specOf(m.facade, target, m), fields = fieldsFor(s, { use: useOf(m), where: target.where }), group = (title, list) => { const h = list.filter((k) => fields.includes(k)).map((k) => one(k, s, rows)).join(''); return h ? `<fieldset><legend>${title}</legend>${h}</fieldset>` : ''; };
    const solid = SYSTEMS[s.system].kind === 'solid' ? `<p class="fe-hint">${tr('fe.solid_only', 'A solid wall has a colour and no other settings.')}</p>` : '';
    return `<p class="fe-now">${H(sysName(s.system))}</p>${solid}${group(tr('fe.g_windows', 'Windows'), ['bay', 'glass', 'sill', 'mullion', 'reveal', 'arch'])}${group(tr('fe.g_shade', 'Shade'), ['fin_d', 'fin_n', 'shade_d', 'shade_n', 'screen'])}${group(tr('fe.g_balconies', 'Balconies'), ['balcony', 'balcony_d', 'balcony_every', 'rail'])}
      <fieldset><legend>${tr('fe.g_colours', 'Colours')}</legend><div class="fe-colours">${Object.keys(COLOUR).filter((k) => fields.includes(k)).map((k) => `<label><input type="color" id="fe-${k}" data-colour="${k}" value="${H(s[k] || (k === 'glass_color' ? FINISH.glass : FINISH[k]))}"><span>${COLOUR[k]()}</span></label>`).join('')}</div></fieldset>
      ${Object.keys(ruleOf(m.facade, target) || {}).some((k) => k !== 'system') ? `<button type="button" class="fe-link" data-fe="reset" id="fe-reset">${tr('fe.reset', 'Back to the values of the system')}</button>` : ''}`;
  }
  function one(k, s, rows) {
    if (k === 'arch') return `<label class="fe-check"><input type="checkbox" id="fe-arch" ${s.arch ? 'checked' : ''}> ${tr('fe.arch', 'Arched windows')}</label>`;
    if (k === 'balcony' || k === 'rail') { const list = k === 'rail' ? RAIL : BALCONY, now = s[k] || (k === 'rail' ? 'glass' : 'none'), name = k === 'rail' ? tr('fe.rail', 'Railing') : tr('fe.balcony', 'Balcony type'); return `<div class="fe-seg" role="radiogroup" aria-label="${name}">${Object.keys(list).map((v) => `<button type="button" role="radio" aria-checked="${v === now}" id="fe-${k}-${v}" data-set="${k}" data-value="${v}">${list[v]()}</button>`).join('')}</div>`; }
    const [label, unit, step] = FIELD[k](), [lo, hi] = LIMITS[k];
    return slider(`fe-${k}`, label, unit, lo, hi, step, r2(s[k] ?? (k === 'balcony_d' ? 1.6 : k === 'fin_n' || k === 'shade_n' || k === 'balcony_every' ? 1 : 0))) + (k === 'glass' ? `<output class="fe-reach" id="fe-reach" for="fe-glass" aria-live="polite">${reach(rows, s.glass)}</output>` : '');
  }
  const reach = (rows, want) => { const got = glassReached(rows, target), own = rows.filter((r) => inTarget(r, target) && r.spec.glass === want), fits = own.length ? glassReached(own) : want; return `${tr('fe.reached', 'Reached: {n}%', { n: N(got, 0) })}${want - fits > 2 ? ` · ${tr('fe.less_fits', 'bays without a window or with a small one, such as at stairs, bathrooms and lobbies, keep it lower')}` : ''}${Math.abs(fits - got) > 1 ? ` · ${tr('fe.others_differ', 'some places have a share of their own')}` : ''}`; };

  function windowsTab(m, rows) {
    if (!at || !rows.some((r) => r.wall === at.wall)) at = { wall: target.wall ?? longest(m), floor: Math.min(1, m.floors - 1), bay: 0 };
    const row = rows.find((r) => r.wall === at.wall && r.floor === at.floor) || rows.find((r) => r.wall === at.wall); at.floor = row.floor; at.bay = clamp(at.bay, 0, row.bays.length - 1);
    const q = row.bays[at.bay], hand = cellOf(m.facade, at, q.of), kind = hand ? hand.kind : null, has = q.w > 0, walls = facadePaths(m), cells = (m.facade.cells || []).length, top = row.storey - SLAB;
    const kinds = [['', tr('fe.auto', 'Automatic')], ['window', tr('fe.window', 'Window')], ['door', tr('fe.door', 'Door')], ['solid', tr('fe.solid', 'Solid')]];
    return `<p class="fe-hint">${tr('fe.click_window', 'Click a window in the view, or choose it here.')}</p>
      <div class="fe-pick"><label>${tr('fe.wall', 'Wall')}<select id="fe-w-wall">${walls.map((p, i) => (p.length < 0.6 ? '' : `<option value="${i}" ${i === at.wall ? 'selected' : ''}>${H(wallName(m, i))}</option>`)).join('')}</select></label>
      <label>${tr('fe.floor', 'Floor')}<input type="number" id="fe-w-floor" min="1" max="${m.floors}" value="${at.floor + 1}"></label><label>${tr('fe.window_n', 'Window')}<input type="number" id="fe-w-bay" min="1" max="${q.of}" value="${at.bay + 1}"></label></div>
      ${strip(rows)}
      <div class="fe-seg" role="radiogroup" aria-label="${tr('fe.kind', 'What stands here')}">${kinds.map(([v, l]) => `<button type="button" role="radio" aria-checked="${(kind || '') === v}" id="fe-kind-${v || 'auto'}" data-kind="${v}">${l}</button>`).join('')}</div>
      ${has ? slider('fe-c-w', tr('fe.width', 'Width'), tr('fe.m', 'm'), 0.3, r2(Math.max(0.3, Math.min(8, q.b - q.a - 0.06))), 0.05, r2(q.w)) + slider('fe-c-h', tr('fe.height', 'Height'), tr('fe.m', 'm'), 0.3, r2(Math.max(0.3, Math.min(8, top - q.sill))), 0.05, r2(q.h)) + (q.kind === 'door' ? '' : slider('fe-c-sill', tr('fe.sill', 'Sill height'), tr('fe.m', 'm'), 0, r2(Math.max(0, Math.min(3, top - 0.5))), 0.05, r2(q.sill))) : `<p class="fe-hint">${tr('fe.no_window', 'No window stands here.')}</p>`}
      <div class="fe-btns" role="group" aria-labelledby="fe-copy"><b id="fe-copy">${tr('fe.copy', 'Copy this window to')}</b><button type="button" data-fe="copy-floors" id="fe-copy-floors" ${m.floors > 1 ? '' : 'disabled'}>${tr('fe.copy_floors', 'Same place, all floors')}</button><button type="button" data-fe="copy-row" id="fe-copy-row">${tr('fe.copy_row', 'Whole row')}</button></div>
      ${cells ? `<p class="fe-hint">${tr('fe.by_hand', 'Changed by hand: {n}', { n: cells })} <button type="button" class="fe-link" data-fe="auto-all" id="fe-auto-all">${tr('fe.auto_all', 'All back to automatic')}</button></p>` : ''}`;
  }
  /** The wall around the chosen window, drawn flat: click a window, or use the arrow keys. */
  function strip(rows) {
    const wall = rows.filter((r) => r.wall === at.wall), row = wall.find((r) => r.floor === at.floor), here = row.bays[at.bay], wide = Math.min(row.length, Math.max(16, (here.b - here.a) * 5)), x0 = clamp(here.t - wide / 2, 0, row.length - wide), lo = clamp(at.floor - 1, 0, Math.max(0, wall.length - 3)), seen = wall.filter((r) => r.floor >= lo && r.floor < lo + 3), H0 = seen.reduce((s, r) => s + r.storey, 0), base = seen[0].base, f = (v) => r2(v);
    let g = '';
    for (const r of seen) { const y = H0 - (r.base - base); g += `<rect class="fe-s-wall" x="${f(x0)}" y="${f(y - r.storey)}" width="${f(wide)}" height="${f(r.storey)}"/><rect class="fe-s-slab" x="${f(x0)}" y="${f(y - 0.3)}" width="${f(wide)}" height=".3"/>`;
      for (const q of r.bays) if (q.b > x0 && q.a < x0 + wide) { const on = r.floor === at.floor && q.i === at.bay, a = Math.max(q.a, x0), b = Math.min(q.b, x0 + wide); g += `<g data-cell="${r.floor}|${q.i}" class="${on ? 'on' : ''}${q.hand ? ' hand' : ''}"><rect class="fe-s-bay" x="${f(a)}" y="${f(y - r.storey)}" width="${f(b - a)}" height="${f(r.storey)}"/>${q.w > 0 ? `<rect class="fe-s-${q.kind}" x="${f(Math.max(x0, q.t - q.w / 2))}" y="${f(y - SLAB - q.sill - q.h)}" width="${f(Math.min(x0 + wide, q.t + q.w / 2) - Math.max(x0, q.t - q.w / 2))}" height="${f(q.h)}"/>` : ''}${q.balcony ? `<rect class="fe-s-rail" x="${f(a + 0.1)}" y="${f(y - 1.45)}" width="${f(b - a - 0.2)}" height="1.2"/>` : ''}${on ? `<rect class="fe-s-mark" x="${f(a + 0.06)}" y="${f(y - r.storey + 0.06)}" width="${f(b - a - 0.12)}" height="${f(r.storey - 0.12)}"/>` : ''}</g>`; } }
    return `<svg id="fe-strip" tabindex="0" role="img" aria-label="${H(tr('fe.strip', 'Part of the wall. Arrow keys move from window to window. Chosen: floor {floor}, window {bay}.', { floor: at.floor + 1, bay: at.bay + 1 }))}" viewBox="${f(x0)} 0 ${f(wide)} ${f(H0)}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
  }
  function glassTab(m, rows) {
    const g = facadeGlass(m, facadeFloors(m)), quick = [15, 30, 45, 60];
    const line = (o) => {
      const v = g.byOri[o]; if (!(v.area > 0)) return ''; const s = specOf(m.facade, { where: o }, m), none = ['solid', 'louvres'].includes(SYSTEMS[s.system].kind), apart = (m.facade.walls || []).some((r) => (r.spec.glass != null || r.spec.system) && rows.some((q) => q.wall === r.wall && q.ori === o));
      return `<tr><th scope="row">${side(o)}<small>${N(v.area)} ${tr('fe.m2', 'm²')}</small></th><td><span class="fe-bar"><i style="width:${clamp(v.share, 0, 100)}%"></i></span><b id="fe-g-${o}-now">${N(v.share, 0)}%</b></td><td>${none ? `<small>${H(sysName(s.system))}</small>` : `<input type="number" id="fe-g-${o}" data-glass="${o}" min="${LIMITS.glass[0]}" max="${LIMITS.glass[1]}" step="1" value="${r2(s.glass)}" aria-label="${H(tr('fe.glass_for', 'Glass share asked for, {side}', { side: side(o) }))}">`}</td></tr>${none ? '' : `<tr class="fe-quick"><td colspan="3"><div>${quick.map((n) => `<button type="button" id="fe-q-${o}-${n}" data-quick="${o}" data-value="${n}" aria-pressed="${Math.round(s.glass) === n}" aria-label="${H(tr('fe.glass_set', '{side}: {n}% glass', { side: side(o), n }))}">${n}%</button>`).join('')}</div>${apart ? `<small>${tr('fe.apart_side', 'Some walls here have settings of their own.')}</small>` : ''}</td></tr>`}`;
    };
    return `<table class="fe-glass"><thead><tr><th scope="col">${tr('fe.side', 'Facing')}</th><th scope="col">${tr('fe.now', 'Glass now')}</th><th scope="col">${tr('fe.wanted', 'Wanted %')}</th></tr></thead><tbody>${ORIENTATIONS.map(line).join('')}</tbody><tfoot><tr><th scope="row">${tr('fe.all_sides', 'All')}</th><td colspan="2"><b>${N(g.share, 0)}%</b> · ${N(g.glass)} ${tr('fe.m2', 'm²')}</td></tr></tfoot></table><p class="fe-hint">${tr('fe.glass_note', 'Glass area as a share of the whole wall, ground floor included.')}</p>`;
  }
  function draw(force = false) {
    const m = usable(); if (!open) return; if (!m) { close(false); return; }
    if (busy && !force) return;
    settle(m); const has = hasFacadeSystem(m), rows = has ? rowsOf(m) : [], lost = has ? watchLost(m, rows) : 0;
    const html = `<header><h2>${tr('fe.title', 'Facade')}</h2><button type="button" class="fe-x" data-fe="close" aria-label="${tr('common.close', 'Close')}">✕</button></header>
      <div class="fe-tabs" role="tablist" aria-label="${tr('fe.title', 'Facade')}">${Object.keys(TABS).map((k) => `<button type="button" role="tab" id="fe-tab-${k}" data-tab="${k}" aria-selected="${k === tab}" aria-controls="fe-body" tabindex="${k === tab ? 0 : -1}">${TABS[k]()}</button>`).join('')}</div>
      <div id="fe-body" role="tabpanel" aria-labelledby="fe-tab-${tab}">
      ${lost ? `<div class="fe-warn" role="status">${tr('fe.lost', 'Windows changed by hand that no longer fit: {n}. The bays changed, so they are left out.', { n: lost })} <button type="button" class="fe-link" data-fe="drop-lost" id="fe-drop-lost">${tr('fe.drop_lost', 'Remove them')}</button></div>` : ''}
      ${tab === 'system' || (has && tab === 'settings') ? place(m) : ''}
      ${tab === 'system' ? systemTab(m) : !has ? `<p class="fe-hint">${tr('fe.first', 'Choose a facade system first.')}</p><div class="fe-btns"><button type="button" class="on" data-tab="system" id="fe-first">${tr('fe.t_system', 'System')}</button></div>` : tab === 'settings' ? settingsTab(m, rows) : tab === 'windows' ? windowsTab(m, rows) : glassTab(m, rows)}
      ${has && ['system', 'settings'].includes(tab) && !asking ? apart(m) : ''}</div>`;
    marks(rows);
    if (html === drawn) return; drawn = html;
    const act = el.contains(document.activeElement) ? document.activeElement.id : null, top = el.querySelector('#fe-body')?.scrollTop || 0;
    el.setAttribute('aria-label', tr('fe.title', 'Facade')); el.innerHTML = html; el.querySelector('#fe-body').scrollTop = top;
    if (act) (el.querySelector('#' + CSS.escape(act)) || el.querySelector(`#fe-tab-${tab}`)).focus({ preventScroll: true });
  }
  /** Outlines of the chosen place or window in the view. */
  let hot = null;
  function marks(rows = null) {
    const m = open && usable(); if (!m) { scene.setFacadeMarks(null); return; }
    const list = [], floors = facadeFloors(m), paths = facadePaths(m), z = (k) => floors(k).base, end = (k) => floors(k).base + floors(k).height;
    const cell = (c, kind) => { const r = (rows ||= rowsOf(m)).find((v) => v.wall === c.wall && v.floor === c.floor), q = r?.bays[c.bay]; if (q) list.push({ path: r.path, from: q.w > 0 ? q.t - q.w / 2 : q.a, to: q.w > 0 ? q.t + q.w / 2 : q.b, z0: q.w > 0 ? r.base + SLAB + q.sill : r.base + SLAB, z1: q.w > 0 ? r.base + SLAB + q.sill + q.h : r.base + r.storey, kind }); };
    if (tab === 'windows' && hasFacadeSystem(m)) { if (at) cell(at, 'window'); if (hot && !(at && hot.wall === at.wall && hot.floor === at.floor && hot.bay === at.bay)) cell(hot, 'hover'); }
    else if (tab !== 'glass' && target.where !== 'all') paths.forEach((path, wall) => { const n = path.at(path.length / 2).n, ori = Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] >= 0 ? 'N' : 'S') : n[0] >= 0 ? 'E' : 'W', t = target; if (t.where === 'ground' || t.wall === wall || t.where === ori) list.push({ path, from: 0, to: path.length, z0: z(t.where === 'floors' ? t.from : 0), z1: end(t.where === 'ground' ? 0 : t.where === 'floors' ? Math.min(t.through, m.floors - 1) : m.floors - 1), kind: 'wall' }); });
    scene.setFacadeMarks(list);
  }

  // ---- open, close and the view
  /** Turns the view so the building stands beside the panel, not behind it. */
  function clearOfPanel(m) {
    const box = el.getBoundingClientRect(), view = scene.canvas.getBoundingClientRect(), phone = box.width > view.width * 0.8, top = (m.base || 0) + facadeFloors(m)(m.floors - 1).base + facadeFloors(m)(m.floors - 1).height - (m.base || 0);
    const spot = () => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of facadePaths(m)) for (const h of [m.base || 0, top]) { const [x, y] = scene.toScreen(p.a[0], p.a[1], h); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; };
    const free = phone ? { x0: view.left + 8, x1: view.right - 8, y0: 110, y1: box.top - 8 } : box.left > view.left + view.width / 2 ? { x0: view.left + 90, x1: box.left - 12, y0: 140, y1: view.bottom - 90 } : { x0: box.right + 12, x1: view.right - 90, y0: 140, y1: view.bottom - 90 };
    const b0 = spot(), over = Math.min(box.right, b0.x1) - Math.max(box.left, b0.x0) > 0 && Math.min(box.bottom, b0.y1) - Math.max(box.top, b0.y0) > 0, tiny = phone && (b0.x1 - b0.x0) < 0.6 * (free.x1 - free.x0); if (!over && !tiny) return;
    for (let i = 0; i < 6; i++) {
      const b = spot(), k = Math.max((b.x1 - b.x0) / (free.x1 - free.x0), (b.y1 - b.y0) / (free.y1 - free.y0)); if (k > 1 || (tiny && i < 3 && k < 0.8)) { scene.orbit.r = clamp(scene.orbit.r * clamp(k * 1.03, 0.4, 2.2), 6, 8000); scene.place(); scene.cam.updateMatrixWorld(); continue; }
      const c = spot(), dx = (free.x0 + free.x1) / 2 - (c.x0 + c.x1) / 2, dy = (free.y0 + free.y1) / 2 - (c.y0 + c.y1) / 2; if (Math.abs(dx) + Math.abs(dy) < 6) break;
      const e = scene.cam.matrixWorld.elements, s = 2 * scene.orbit.r * Math.tan((scene.cam.fov || 45) * Math.PI / 360) / view.height, up = [e[4], e[6]], ul = Math.hypot(...up) || 1;
      scene.orbit.t.x -= dx * s * e[0]; scene.orbit.t.z -= dx * s * e[2]; scene.orbit.t.x += dy * s * up[0] / ul; scene.orbit.t.z += dy * s * up[1] / ul; scene.place(); scene.cam.updateMatrixWorld();
    }
  }
  function show(face = null) {
    const m = usable(); if (!m) return; const was = open; open = true; mass = m.id;
    if (!was) { opener = document.activeElement; tab = m.facade ? tab : 'system'; asking = null; hot = null; drawn = ''; target = { where: 'all' }; at = null; }
    if (face) {
      const o = m.outline?.points || m.shapes[0].outer, a = o[face.edge], b = o[(face.edge + 1) % o.length], near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01, wall = facadePaths(m).findIndex((p) => (near(p.a, a) && near(p.b, b)) || (near(p.a, b) && near(p.b, a)));
      if (wall >= 0) target = face.from != null ? { where: 'floors', wall, from: face.from, through: face.through } : { where: 'wall', wall };
    }
    el.hidden = false; document.body.classList.add('facade-on'); scene.setFacadeMode(true); draw(true); if (!was) { clearOfPanel(m); el.querySelector(`#fe-tab-${tab}`)?.focus({ preventScroll: true }); }
    onState();
  }
  function close(back = true) {
    if (!open) return; open = false; asking = null; if (busy) { const m = selected(); if (m) { if (busy.facade) m.facade = busy.facade; else delete m.facade; } release(); scene.rebuild(); }
    el.hidden = true; drawn = ''; document.body.classList.remove('facade-on'); scene.setFacadeMarks(null); scene.setFacadeMode(false);
    onState();
    if (back && opener?.isConnected && opener.offsetParent) opener.focus({ preventScroll: true });
  }
  /** Walls can be clicked before a facade is chosen, so bays are not needed to find them. */
  function meet(ray) {
    const m = usable(); if (!m || !ray) return null; const floors = facadeFloors(m);
    const rows = hasFacadeSystem(m) ? rowsOf(m) : facadePaths(m).flatMap((path, wall) => Array.from({ length: m.floors }, (_, floor) => ({ wall, floor, path, base: floors(floor).base, storey: floors(floor).height, bays: [{ i: 0, b: path.length }] })));
    const hit = cellOnRay(rows, ray.o, ray.d); return hit && !(ray.other && ray.other.s < hit.s - 0.5) ? hit : null;
  }
  function click(ray) {
    const m = usable(), hit = meet(ray); if (!m) return;
    if (!hit) { if (ray.other) S.selectBuilding?.(ray.other.id); return; }
    if (tab === 'windows' && m.facade) at = { wall: hit.wall, floor: hit.floor, bay: hit.bay };
    else { target = target.where === 'floors' ? { ...target, wall: hit.wall } : { where: 'wall', wall: hit.wall }; if (tab === 'glass') tab = 'settings'; }
    draw(true);
  }
  const hover = throttle((ray) => { if (tab !== 'windows' || !open) return; const h = meet(ray), key = JSON.stringify(h && [h.wall, h.floor, h.bay]); if (key === (hot?.key || 'null')) return; hot = h && { ...h, key }; marks(); }, 40);

  // ---- changes from the panel
  const setAt = (patch) => { const m = selected(); at = { ...at, ...patch }; at.floor = clamp(at.floor, 0, m.floors - 1); at.bay = clamp(at.bay, 0, (rowsOf(m).find((r) => r.wall === at.wall && r.floor === at.floor)?.bays.length || 1) - 1); draw(true); };
  /** The chosen window with new values; it takes its size from what is there now. */
  function cell(patch, held = false) {
    const m = selected(), row = rowsOf(m).find((r) => r.wall === at.wall && r.floor === at.floor), q = row?.bays[at.bay]; if (!q) return;
    change((f) => {
      const old = cellOf(f, at, q.of), kind = patch.kind !== undefined ? patch.kind : old?.kind || (q.kind === 'door' ? 'door' : 'window'), base = { wall: at.wall, floor: at.floor, bay: at.bay, of: q.of };
      if (!kind) return putCells(f, [{ ...base, kind: null }]); if (kind === 'solid') return putCells(f, [{ ...base, kind }]);
      const size = patch.kind !== undefined && patch.kind !== old?.kind ? (kind === 'window' && q.kind === 'glass' && q.w >= 0.3 ? { w: q.w, h: Math.max(0.3, q.h), sill: q.sill } : q.w >= 0.3 ? { w: q.w } : {}) : { w: q.w, h: q.h, ...(kind === 'window' ? { sill: q.sill } : {}) }, { kind: _, ...rest } = patch;
      return putCells(f, [{ ...base, kind, ...Object.fromEntries(Object.entries({ ...size, ...old && patch.kind === undefined ? { w: old.w ?? size.w, h: old.h ?? size.h, ...(kind === 'window' ? { sill: old.sill ?? size.sill } : {}) } : {}, ...rest }).filter(([, v]) => v != null)) }]);
    }, held);
  }
  const CELL = { 'fe-c-w': 'w', 'fe-c-h': 'h', 'fe-c-sill': 'sill' };
  /** A slider or number: `id` is the number field. */
  function value(input, held) {
    const id = input.dataset.for || input.id, v = Number(input.value), lo = Number(input.min), hi = Number(input.max); if (input.value === '' || !Number.isFinite(v)) { if (!held) { drawn = ''; draw(true); } return true; }
    const whole = Number(input.step) === 1 && id !== 'fe-glass', n = clamp(whole ? Math.round(v) : v, lo, hi), other = el.querySelector(input.dataset.for ? `#${id}` : `#${id}-r`);
    if (n !== v && !held) { toast(tr('fe.range', 'Use {a} to {b}.', { a: lo, b: hi })); drawn = ''; }
    if (other) other.value = n;
    if (CELL[id]) { cell({ [CELL[id]]: n }, held); return true; }
    const key = id.replace(/^fe-/, ''); if (!FIELD[key]) return false;
    change((f) => setSpec(f, target, { [key]: n }), held, others(selected()));
    if (held) { const m = selected(), out = el.querySelector('#fe-reach'); if (out && m?.facade) out.textContent = reach(rowsOf(m), specOf(m.facade, target, m).glass); }
    return true;
  }
  el.addEventListener('input', (e) => { const t = e.target; if (t.type === 'range') value(t, true); else if (t.type === 'color') change((f) => setSpec(f, target, { [t.dataset.colour]: t.value }), true); });
  el.addEventListener('change', (e) => {
    const t = e.target, m = selected(), id = t.id; if (!m) return;
    if (id === 'fe-where') { const v = t.value; target = v === 'wall' || v === 'floors' ? { where: v, wall: target.wall ?? at?.wall ?? longest(m), ...(v === 'floors' ? { from: Math.min(1, m.floors - 1), through: m.floors - 1 } : {}) } : { where: v }; draw(true); }
    else if (id === 'fe-wall') { target = { ...target, wall: Number(t.value) }; draw(true); }
    else if (id === 'fe-from' || id === 'fe-through') { const a = clamp(Math.round(Number(el.querySelector('#fe-from').value)) || 1, 1, m.floors), b = clamp(Math.round(Number(el.querySelector('#fe-through').value)) || m.floors, 1, m.floors); target = { ...target, from: Math.min(a, b) - 1, through: Math.max(a, b) - 1 }; drawn = ''; draw(true); }
    else if (id === 'fe-w-wall') setAt({ wall: Number(t.value) }); else if (id === 'fe-w-floor') { drawn = ''; setAt({ floor: Math.round(Number(t.value) || 1) - 1 }); } else if (id === 'fe-w-bay') { drawn = ''; setAt({ bay: Math.round(Number(t.value) || 1) - 1 }); }
    else if (id === 'fe-arch') change((f) => setSpec(f, target, { arch: t.checked }), false, others(selected()));
    else if (t.dataset.colour) change((f) => setSpec(f, target, { [t.dataset.colour]: t.value }), false, others(selected()));
    else if (t.dataset.glass) glass(t.dataset.glass, t.value === '' ? NaN : Number(t.value));
    else if (t.type === 'range' || t.type === 'number') value(t, false);
  });
  function glass(o, v) { if (!Number.isFinite(v)) { drawn = ''; draw(true); return; } drawn = ''; change((f) => setSpec(f, { where: o }, { glass: clamp(v, ...LIMITS.glass) })); }
  function goTab(k, focus = true) { tab = k; asking = null; hot = null; if (k === 'windows' && target.wall != null && (!at || at.wall !== target.wall)) at = { wall: target.wall, floor: target.from ?? Math.min(1, selected().floors - 1), bay: 0 }; draw(true); el.querySelector('#fe-body').scrollTop = 0; if (focus) el.querySelector(`#fe-tab-${k}`).focus(); }
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cell]'), b = e.target.closest('button'), m = selected(); if (!m) return;
    if (c) { const [floor, bay] = c.dataset.cell.split('|').map(Number); setAt({ floor, bay }); el.querySelector('#fe-strip')?.focus({ preventScroll: true }); return; }
    if (!b) return; const d = b.dataset;
    if (d.tab) goTab(d.tab); else if (d.system) choose(d.system); else if (d.set) change((f) => setSpec(f, target, { [d.set]: d.value }), false, others(m)); else if (d.kind != null) cell({ kind: d.kind || null }); else if (d.quick) glass(d.quick, Number(d.value));
    else switch (d.fe) {
      case 'close': close(); break;
      case 'more': more = !(b.getAttribute('aria-expanded') === 'true'); draw(true); break;
      case 'replace': { const { id } = asking; choose(id, true); el.querySelector(`#fe-sys-${id}`)?.focus(); break; }
      case 'keep': { const { id } = asking; asking = null; draw(true); el.querySelector(`#fe-sys-${id}`)?.focus(); break; }
      case 'remove': pushUndo(); for (const q of partsOf(window.alt?.(), m)) delete q.facade; target = { where: 'all' }; commit(); draw(true); toast(tr('fe.removed', 'Facade system removed.')); break;
      case 'reset': change((f) => { const had = ruleOf(f, target)?.system, clean = target.where === 'all' ? { ...f, spec: { system: f.spec.system } } : clearSpec(f, target); return target.where !== 'all' && had ? setSpec(clean, target, { system: had }) : clean; }, false, others(m)); break;
      case 'goto': target = placesOf(m.facade)[d.i]; draw(true); break;
      case 'drop': { const t = placesOf(m.facade)[d.i]; if (JSON.stringify(t) === JSON.stringify(target)) target = { where: 'all' }; change((f) => clearSpec(f, t)); break; }
      case 'drop-lost': { const lost = lostCells(m, rowsOf(m)); change((f) => { f.cells = f.cells.filter((v) => !lost.some((l) => l.wall === v.wall && l.floor === v.floor && l.bay === v.bay && l.of === v.of)); if (!f.cells.length) delete f.cells; return f; }); break; }
      case 'auto-all': change((f) => { delete f.cells; return f; }); break;
      case 'copy-floors': case 'copy-row': {
        const r = copyCell(m.facade, rowsOf(m), at, d.fe === 'copy-row' ? 'row' : 'floors'); if (!r) break;
        if (change(() => r.facade)) toast(d.fe === 'copy-row' ? tr('fe.copied_row', 'The whole row is alike now.') : r.missed ? tr('fe.copied_some', 'Copied. Floors with no window in this place: {k}.', { k: r.missed }) : tr('fe.copied', 'Copied to all floors.')); break;
      }
    }
  });
  el.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) {                  // undo and redo of the page, also from a slider
      e.preventDefault(); e.stopPropagation(); document.getElementById('vp').dispatchEvent(new KeyboardEvent('keydown', { key: e.key, ctrlKey: true, shiftKey: e.shiftKey, bubbles: true })); return;
    }
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (asking) { asking = null; draw(true); } else close(); return; }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!step) return; const rtl = document.documentElement.dir === 'rtl';
    if (e.target.id === 'fe-strip') { e.preventDefault(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const m = selected(), rows = rowsOf(m), a = rows.find((r) => r.wall === at.wall && r.floor === at.floor), b = rows.find((r) => r.wall === at.wall && r.floor === at.floor + step); if (b) { const t = a.bays[at.bay].t; setAt({ floor: b.floor, bay: b.bays.findIndex((q) => t <= q.b + 1e-6) }); } } else setAt({ bay: at.bay + step }); el.querySelector('#fe-strip')?.focus({ preventScroll: true }); return; }
    if (e.target.getAttribute('role') === 'tab' && /Left|Right/.test(e.key)) { e.preventDefault(); const ks = Object.keys(TABS); goTab(ks[(ks.indexOf(tab) + (rtl ? -step : step) + ks.length) % ks.length]); return; }
    if (e.target.getAttribute('role') === 'radio') { e.preventDefault(); const l = [...e.target.parentElement.querySelectorAll('[role=radio]')], go = /Left|Right/.test(e.key) ? (rtl ? -step : step) : -step; l[(l.indexOf(e.target) + go + l.length) % l.length].focus(); }
  });
  return { open: show, close, isOpen: () => open, click, hover, refresh() { const m = usable(); if (open) { draw(); return; } if (m?.facade?.cells?.length) watchLost(m, rowsOf(m)); }, state: () => ({ open, tab, target, at }) };
}
