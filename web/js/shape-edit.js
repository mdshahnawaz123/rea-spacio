// The edit bar over the 3D view: click a wall to push or pull it by an exact distance, click the roof to change its shape,
// slope and storeys. The same edits can be dragged in the view; the "Push / pull" tool makes every wall and roof live.
import * as P from './poly.js';
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { massTop } from './model.js';
import { editableOutline, setOutline, edgePath } from './curves.js';
import { pushWall, pushWallOnFloors, stepBackTop } from './floor-range-footprint.js';
import { mountFacadeEdit } from './facade-edit.js';
import { mountTerrace } from './terrace-tool.js';
import { keepWalls } from './facade-rules.js';
import { ROOF_KINDS, ROOF_LIMITS, ROOF_DEFAULTS, hasRoofShape, roofShape, roofIssue } from './roof-shapes.js';

const NAMES = { flat: ['shape.roof_flat', 'Flat'], gable: ['shape.roof_gable', 'Gable'], hip: ['shape.roof_hip', 'Hip'], mansard: ['shape.roof_mansard', 'Cut hip'], shed: ['shape.roof_shed', 'One slope'] };
const ICONS = { flat: 'M3 9h26v13H3z', gable: 'M3 13 16 4l13 9v9H3zM3 13h26', hip: 'M3 13 10 5h12l7 8v9H3zM3 13h26', mansard: 'M3 13 8 7h16l5 6v9H3zM3 13h26M8 7h16', shed: 'M3 13 29 5v17H3zM3 13h26' };
const say = (e) => tr(`shape.err.${String(e.message).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`, e.message);

export function mountShapeEdit({ S, scene, selected, ridersOf, requireAlt, pushUndo, commit, live, applyParts, setFloors, toast, uid, buildingGroup }) {
  let range = null, stretch = null, part = null, last = 2, sig = '', busy = null, back = { floors: 1, depth: 2 };
  const el = document.createElement('div');
  el.id = 'face-range'; el.className = 'shape-bar'; el.style.display = 'none'; el.setAttribute('role', 'group');
  document.body.append(el);
  const facade = mountFacadeEdit({ S, scene, selected, requireAlt, pushUndo, commit, toast, onState: () => mark() });
  const terraceOn = (on = !terrace.isOn()) => { if (on) { facade.close(); if (scene.facesMode) toggle(false); clear(); } terrace.set(on); draw(true); };
  const openFacade = () => { if (terrace.isOn()) terrace.set(false); const w = part?.kind === 'wall' ? part.edge : null, r = range; if (scene.facesMode) toggle(false); clear(); facade.open(w == null ? null : { edge: w, from: r ? r.from - 1 : null, through: r ? r.through - 1 : null }); draw(true); };
  const terrace = mountTerrace({ S, scene, ridersOf, requireAlt, say, toast, push: (...a) => { clear(); return push(...a); }, onState: () => draw(true) });
  const usable = () => { const m = S.tool === 'select' && S.preview == null && !S.scope ? selected() : null; return m && !m.pathDefinition ? m : null; };
  const wall = (m) => { const r = m.outline?.points || (m.shapes.length === 1 ? m.shapes[0].outer : null); if (part?.kind !== 'wall' || !r?.[part.edge]) return null; const bow = m.outline?.bows?.[part.edge] || 0, p = edgePath(r[part.edge], r[(part.edge + 1) % r.length], bow); return { length: p.length, bow }; };
  const sync = () => { scene.setFaceRange?.(range ? { from: range.from - 1, through: range.through - 1 } : null); scene.setFacePart?.(stretch && part?.kind === 'wall' ? { edge: part.edge, ...stretch } : null); scene.setPart?.(part); scene.buildHandles(); };
  const setPart = (p) => { part = p; stretch = null; sync(); draw(true); };
  const clear = () => { part = null; range = null; stretch = null; sync(); };

  function move(depth) {
    const m = selected(); if (!m || part?.kind !== 'wall' || !requireAlt()) return false;
    if (!Number.isFinite(depth) || Math.abs(depth) < 0.1) { toast(tr('shape.too_little', 'Type a distance of at least 0.1 m.')); return false; }
    return push(part.edge, range ? range.from - 1 : 0, range ? range.through - 1 : m.floors - 1, depth);
  }
  /** From the bar and from dragging a stretch or a floor range in the view. */
  function push(edge, from, through, depth) {
    const m = selected(); if (!m || !requireAlt()) return false;
    const cut = stretch && part?.kind === 'wall' && part.edge === edge ? stretch : null, all = from === 0 && through === m.floors - 1;
    try {
      if (!all) {
        if (through === m.floors - 1 && ridersOf(m).length) throw new Error('Split or detach supported volumes above this building before editing its top footprint.');
        applyParts(m, pushWallOnFloors(m, from, through, edge, depth, cut, uid));
        clear();
      } else {
        const o = editableOutline(m), next = structuredClone(m), holes = m.shapes[0].holes || [];
        if (o && !m.outline) next.shapes = [{ outer: P.ccw(pushWall(o, edge, depth, cut).points), holes: [] }];
        else if (o) setOutline(next, pushWall(o, edge, depth, cut));
        else {
          if (m.shapes.length !== 1 || cut) throw new Error('A building with a courtyard moves whole outer walls only.');
          const outer = pushWall({ points: m.shapes[0].outer, bows: m.shapes[0].outer.map(() => 0) }, edge, depth).points;
          if (holes.some((h) => h.some((q) => !P.inRing(q, outer)))) throw new Error('The wall cannot be pushed that far.');
          next.shapes = [{ outer, holes }];
        }
        pushUndo(); const before = structuredClone(m); m.shapes = next.shapes; if (next.outline) m.outline = next.outline; keepWalls(before, m, { edge }); delete m.footprintPreset;
        if (cut) part = null;
        stretch = null; commit(); sync();
      }
      toast(`${depth >= 0 ? tr('shape.pulled', 'Wall pulled out') : tr('shape.pushed', 'Wall pushed in')} ${N(Math.abs(depth), 1)} m${all ? '' : ` · ${tr('shape.floors_word', 'floors')} ${from + 1}–${through + 1}`}`);
      draw(true); return true;
    } catch (e) { toast(say(e)); return false; }
  }

  /** Changes the roof; `held` = a slider is still moving, so undo is kept for the end. */
  function roof(patch, held = false) {
    const m = selected(); if (!m || !requireAlt()) return;
    const before = m.roof ? structuredClone(m.roof) : null, now = { ...ROOF_DEFAULTS, ...m.roof, kind: m.roof?.kind || 'flat', ...patch };
    if (now.kind !== 'flat' && ridersOf(m).length) { toast(tr('shape.carries', 'Another building stands on this roof, so it stays flat.')); return; }
    if (roofIssue(now)) { toast(roofIssue(now)); return; }
    const next = now.kind === 'flat' ? null : { kind: now.kind, angle: now.angle, color: now.color, ...(now.kind === 'mansard' ? { cap: now.cap } : {}), ...(now.kind === 'gable' && now.turn ? { turn: true } : {}), ...(now.kind === 'shed' ? { low: now.low || 0 } : {}), ...(now.eaves > 0 ? { eaves: now.eaves } : {}), ...(now.sky?.n > 0 ? { sky: now.sky } : {}) };
    if (next && !roofShape({ ...m, roof: next })) { toast(tr('shape.no_roof', 'This outline cannot have that roof. Try another shape.')); return; }
    if (!held && !busy && JSON.stringify(next) === JSON.stringify(m.roof ?? null) && (!m.details || m.details.roof === 'flat')) return;     // nothing changes: no undo step
    if (held) { if (!busy) busy = { roof: before }; }
    else if (busy) { m.roof = busy.roof || undefined; if (!busy.roof) delete m.roof; busy = null; pushUndo(); }
    else pushUndo();
    if (next) m.roof = next; else delete m.roof;
    if (m.details && m.details.roof !== 'flat') { m.details = { ...m.details, roof: 'flat', roof_lights: false, roof_spaces: false, roof_rooms: false }; }
    if (held) { live(); sync(); } else { commit(); sync(); draw(true); }
    const fit = patch.sky && next?.sky ? roofShape(m).lights.length : null;
    if (fit != null && fit < next.sky.n) toast(tr('shape.sky_fit', 'Only {n} roof windows of this size fit, clear of ridges and edges.').replace('{n}', fit));
  }
  function step() {
    const m = selected(); if (!m || !requireAlt()) return;
    try { if (ridersOf(m).length) throw new Error('Another building stands on this roof.'); applyParts(m, stepBackTop(m, back.floors, back.depth, uid)); toast(tr('shape.stepped', 'The top floors now stand back. The space in front is a terrace.')); clear(); draw(true); } catch (e) { toast(say(e)); }
  }

  const num = (id, v, a) => `<input id="${id}" type="number" value="${v}" ${a}>`;
  function scope(m) {
    const from = range?.from ?? Math.min(m.floors, Math.ceil(m.floors / 2) + 1), through = range?.through ?? m.floors;
    if (m.floors < 2 || !editableOutline(m)) return '';
    return `<span class="sb-set"><label><input type="radio" name="face-scope" id="face-whole" ${range ? '' : 'checked'}> ${tr('shape.all_floors', 'All floors')}</label>
      <label><input type="radio" name="face-scope" id="face-some" ${range ? 'checked' : ''}> ${tr('shape.floors', 'Floors')}</label>
      ${num('face-from', from, `min="1" max="${m.floors}" step="1" aria-label="${tr('shape.first_floor', 'First floor, 1 is the ground floor')}" ${range ? '' : 'disabled'}`)}<span>–</span>
      ${num('face-through', through, `min="1" max="${m.floors}" step="1" aria-label="${tr('shape.last_floor', 'Last floor')}" ${range ? '' : 'disabled'}`)}</span>`;
  }
  function draw(force = false) {
    if (terrace.isOn()) {
      sig = ''; mark(); if (S.tool !== 'select' || S.preview != null || S.scope) { el.style.display = 'none'; return; }
      el.style.display = 'flex'; el.setAttribute('aria-label', tr('terrace.title', 'Terrace')); el.innerHTML = `<span><b>${tr('terrace.how', 'Point at the floor where the terrace starts')}</b> ${tr('terrace.how_more', 'and drag the wall in. Drag it out for an overhang, or click to type.')}</span><button type="button" class="sb-x" data-sb="terrace-off" aria-label="${tr('common.close', 'Close')}">✕</button>`; return;
    }
    const m = usable();
    if (!m) { if (el.style.display !== 'none') { el.style.display = 'none'; sig = ''; if (range || part) clear(); } mark(); return; }
    if (el.dataset.mass !== m.id) { if (el.dataset.mass && (range || part) && part?.mass !== m.id) clear(); el.dataset.mass = m.id; }
    if (range && range.through > m.floors) range = null;
    const w = part?.kind === 'wall' ? wall(m) : null; if (part?.kind === 'wall' && !w) { part = null; sync(); }
    const now = JSON.stringify([m.id, m.floors, part, range, stretch, m.roof, w?.length, massTop(m)]);
    el.style.display = 'flex'; mark();
    if (!force && now === sig) return; sig = now;
    const act = document.activeElement?.id;
    const x = `<button type="button" class="sb-x" data-sb="close" aria-label="${tr('common.close', 'Close')}">✕</button>`;
    if (w) {
      const straight = Math.abs(w.bow) < 0.001;
      el.setAttribute('aria-label', tr('shape.wall_label', 'Change this wall'));
      el.innerHTML = `<b>${tr('shape.wall', 'Wall')} ${N(w.length, 1)} m</b>${straight || editableOutline(m) ? `<span class="sb-set"><button type="button" class="sb-go" data-sb="in">${tr('shape.push_in', 'Push in')}</button>${num('sb-depth', last, `min="0.1" step="0.5" aria-label="${tr('shape.distance', 'Distance in metres')}"`)}<span>m</span><button type="button" class="sb-go sb-out" data-sb="out">${tr('shape.pull_out', 'Pull out')}</button></span>
        ${editableOutline(m) && straight ? `<span class="sb-set"><label><input type="checkbox" id="sb-part" ${stretch ? 'checked' : ''}> ${tr('shape.part', 'Only a part, from')}</label>${num('sb-p0', N(stretch?.from ?? w.length / 3, 1).replace(/,/g, ''), `min="0" step="0.5" aria-label="${tr('shape.part_from', 'Part starts at, metres')}" ${stretch ? '' : 'disabled'}`)}<span>–</span>${num('sb-p1', N(stretch?.to ?? 2 * w.length / 3, 1).replace(/,/g, ''), `min="0" step="0.5" aria-label="${tr('shape.part_to', 'Part ends at, metres')}" ${stretch ? '' : 'disabled'}`)}<span>m</span></span>` : ''}${scope(m)}${straight ? '' : `<span>${tr('shape.curved_move', 'Curved wall: both ends and the bow move together. Change the bow with the pink dot.')}</span>`}` : `<span>${tr('shape.curved', 'A curved wall is changed with its pink dot.')}</span>`}<button type="button" class="sb-go" data-sb="facade">${tr('fe.title', 'Facade')}</button>${x}`;
    } else if (part?.kind === 'roof') {
      const r = { ...ROOF_DEFAULTS, kind: 'flat', ...m.roof }, on = hasRoofShape(m), rect = m.shapes.length === 1 && !m.shapes[0].holes?.length && m.shapes[0].outer.length === 4;
      el.setAttribute('aria-label', tr('shape.roof_label', 'Change this roof'));
      el.innerHTML = `<b>${tr('shape.roof', 'Roof')}</b><span class="sb-roofs" role="radiogroup" aria-label="${tr('shape.roof_shape', 'Roof shape')}">${ROOF_KINDS.map((k) => `<button type="button" role="radio" aria-checked="${r.kind === k}" data-roof="${k}"><svg viewBox="0 0 32 26" aria-hidden="true"><path d="${ICONS[k]}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${tr(...NAMES[k])}</button>`).join('')}</span>
        ${on ? `<span class="sb-set"><label for="sb-angle">${tr('shape.slope', 'Slope')}</label><input id="sb-angle" type="range" min="${ROOF_LIMITS.angle[0]}" max="${ROOF_LIMITS.angle[1]}" step="1" value="${r.angle}"><output id="sb-angle-v">${r.angle}°</output></span>` : ''}
        ${on && r.kind === 'mansard' ? `<span class="sb-set"><label for="sb-cap">${tr('shape.cap', 'Sloped edge')}</label>${num('sb-cap', r.cap, `min="${ROOF_LIMITS.cap[0]}" max="${ROOF_LIMITS.cap[1]}" step="0.5"`)}<span>m</span></span>` : ''}
        ${on && (r.kind === 'shed' || (r.kind === 'gable' && rect)) ? `<button type="button" class="sb-go" data-sb="turn">${r.kind === 'shed' ? tr('shape.low_side', 'Next low side') : tr('shape.turn', 'Turn ridge')}</button>` : ''}
        ${on ? `<span class="sb-set"><label for="sb-eaves">${tr('shape.eaves', 'Eaves')}</label>${num('sb-eaves', r.eaves || 0, `min="${ROOF_LIMITS.eaves[0]}" max="${ROOF_LIMITS.eaves[1]}" step="0.1"`)}<span>m</span></span>
        <span class="sb-set"><label for="sb-sky">${tr('shape.roof_windows', 'Roof windows')}</label>${num('sb-sky', r.sky?.n || 0, `min="0" max="${ROOF_LIMITS.skyN[1]}" step="1"`)}${r.sky?.n ? `${num('sb-skyw', r.sky.w, `min="${ROOF_LIMITS.skyW[0]}" max="${ROOF_LIMITS.skyW[1]}" step="0.1" aria-label="${tr('shape.sky_w', 'Roof window width, metres')}"`)}<span>×</span>${num('sb-skyl', r.sky.l, `min="${ROOF_LIMITS.skyL[0]}" max="${ROOF_LIMITS.skyL[1]}" step="0.1" aria-label="${tr('shape.sky_l', 'Roof window length up the slope, metres')}"`)}<span>m</span>` : ''}</span>` : ''}
        ${on ? `<input id="sb-color" type="color" value="${H(r.color)}" aria-label="${tr('shape.colour', 'Roof colour')}">` : ''}
        <span class="sb-set"><button type="button" class="sb-go" data-sb="less" aria-label="${tr('shape.less', 'One storey less')}">−</button><span>${m.floors} ${tr('shape.storeys', 'storeys')}</span><button type="button" class="sb-go" data-sb="more" aria-label="${tr('shape.more', 'One storey more')}">+</button></span>
        ${m.floors > 1 && editableOutline(m) && !on ? `<span class="sb-set"><span>${tr('shape.step_top', 'Step back top')}</span>${num('sb-bf', Math.min(back.floors, m.floors - 1), `min="1" max="${m.floors - 1}" step="1" aria-label="${tr('shape.step_floors', 'Floors to step back')}"`)}<span>${tr('shape.by', 'by')}</span>${num('sb-bd', back.depth, `min="0.5" max="20" step="0.5" aria-label="${tr('shape.step_depth', 'Step in metres')}"`)}<span>m</span><button type="button" class="sb-go" data-sb="step">${tr('shape.apply', 'Apply')}</button></span>` : ''}
        <span class="sb-top">${tr('shape.top', 'Top')} ${N(massTop(m), 1)} m</span>${x}`;
    } else {
      el.setAttribute('aria-label', tr('shape.label', 'Change the shape of this building'));
      el.innerHTML = `<span><b>${tr('shape.click', 'Click a wall or the roof')}</b> ${tr('shape.click_more', 'to change it, or drag a wall.')}</span>${scope(m)}`;
    }
    if (act && el.querySelector('#' + CSS.escape(act))) el.querySelector('#' + CSS.escape(act)).focus({ preventScroll: true });
  }
  const val = (id) => Number(el.querySelector('#' + id)?.value);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sb],[data-roof]'), m = selected(); if (b?.dataset.sb === 'terrace-off') { terraceOn(false); return; } if (!b || !m) return;
    if (b.dataset.roof) { roof({ kind: b.dataset.roof }); return; }
    const d = Math.abs(val('sb-depth'));
    switch (b.dataset.sb) {
      case 'facade': openFacade(); break;
      case 'close': clear(); draw(true); break;
      case 'in': last = d || last; move(-d); break;
      case 'out': last = d || last; move(d); break;
      case 'turn': if (m.roof.kind === 'shed') { const ring = P.ccw(m.shapes[0].outer); roof({ low: ((m.roof.low || 0) + 1) % ring.length }); } else roof({ turn: !m.roof.turn }); break;
      case 'less': case 'more': setFloors(b.dataset.sb === 'more' ? 1 : -1); sync(); draw(true); break;
      case 'step': back = { floors: Math.round(val('sb-bf')), depth: val('sb-bd') }; step(); break;
    }
  });
  el.addEventListener('input', (e) => { if (e.target.id === 'sb-angle') { el.querySelector('#sb-angle-v').textContent = `${e.target.value}°`; roof({ angle: Number(e.target.value) }, true); el.querySelector('.sb-top').textContent = `${tr('shape.top', 'Top')} ${N(massTop(selected()), 1)} m`; } });
  let pressed = ''; el.addEventListener('pointerdown', (e) => { pressed = e.target.matches?.('input[type=number]') ? e.target.id : ''; }, true); el.addEventListener('keydown', () => { pressed = ''; }, true);
  el.addEventListener('change', (e) => {
    const m = selected(), id = e.target.id; if (!m) return;
    if (id === 'sb-angle') roof({ angle: Number(e.target.value) });
    else if (id === 'sb-cap') roof({ cap: val('sb-cap') });
    else if (id === 'sb-eaves') roof({ eaves: val('sb-eaves') });
    else if (['sb-sky', 'sb-skyw', 'sb-skyl'].includes(id)) roof({ sky: { n: Math.round(val('sb-sky')), w: val('sb-skyw') || 0.8, l: val('sb-skyl') || 1.2 } });
    else if (id === 'sb-color') roof({ color: e.target.value });
    else if (id === 'sb-depth') last = Math.abs(val('sb-depth')) || last;
    else if (['sb-part', 'sb-p0', 'sb-p1'].includes(id)) { const L = wall(m)?.length || 0, a = Math.max(0, Math.min(L, val('sb-p0'))), b = Math.max(0, Math.min(L, val('sb-p1'))); stretch = el.querySelector('#sb-part').checked ? { from: Math.min(a, b), to: Math.max(a, b) } : null; if (stretch && stretch.to - stretch.from < 0.5) { stretch = { from: L / 3, to: 2 * L / 3 }; toast(tr('shape.part_small', 'Choose at least 0.5 m of the wall.')); } sync(); draw(true); }
    else if (id.startsWith('face-')) {
      const some = el.querySelector('#face-some').checked; let a = Math.round(val('face-from')), b = Math.round(val('face-through'));
      if (some && !(a >= 1 && b >= a && b <= m.floors)) { toast(tr('shape.floors_wrong', 'Choose floors within this building, the first no higher than the last.')); a = Math.min(Math.max(1, a || 1), m.floors); b = Math.min(Math.max(a, b || m.floors), m.floors); }
      range = some ? { from: a, through: b } : null; sync(); draw(true);
      const next = pressed; if (next) setTimeout(() => { const box = document.getElementById(next); if (box && el.contains(box) && !box.disabled) { box.focus(); box.select?.(); } });      // the box that was clicked was drawn again
    }
  });
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { if (terrace.isOn()) terrace.set(false); clear(); draw(true); } else if (e.key === 'Enter' && e.target.id === 'sb-depth') { e.preventDefault(); last = Math.abs(val('sb-depth')) || last; move(last); } });

  // ---- the tool
  const buttons = () => document.querySelectorAll('[data-shape-tool="push"]');
  function mark() { document.querySelectorAll('[data-shape-tool="terrace"]').forEach((b) => { b.classList.toggle('active', terrace.isOn()); b.setAttribute('aria-pressed', String(terrace.isOn())); }); const on = !!scene.facesMode; buttons().forEach((b) => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }); document.querySelectorAll('[data-shape-tool="roof"]').forEach((b) => b.classList.toggle('active', part?.kind === 'roof')); document.querySelectorAll('[data-shape-tool="facade"]').forEach((b) => { b.classList.toggle('active', facade.isOpen()); b.setAttribute('aria-pressed', String(facade.isOpen())); }); }
  function toggle(on = !scene.facesMode) { if (on) { facade.close(); terrace.set(false); } scene.setFacesMode(on); if (on) toast(tr('shape.tool_on', 'Push / pull: drag any wall in or out, or a roof up and down. Click one to type a distance.')); mark(); draw(true); }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-shape-tool]'); if (!b) return;
    if (S.tool !== 'select') window.setTool('select');
    if (b.dataset.shapeTool !== 'terrace' && terrace.isOn()) terrace.set(false);
    if (b.dataset.shapeTool === 'terrace') terraceOn(); else if (b.dataset.shapeTool === 'push') toggle(); else if (b.dataset.shapeTool === 'facade') { if (facade.isOpen()) facade.close(); else if (!selected()) toast(tr('shape.pick_first', 'Click a building first.')); else openFacade(); } else { facade.close(); if (!selected()) { toast(tr('shape.pick_first', 'Click a building first.')); return; } setPart(part?.kind === 'roof' ? null : { kind: 'roof', mass: selected().id }); }
  });
  return {
    terrace, terraceOn, facade, openFacade, refresh: () => { draw(); facade.refresh(); }, push, toggle, roof, pick: (p) => setPart({ ...p, mass: selected()?.id }), part: () => part,
    escape() { if (terrace.isOn()) { if (!terrace.escape()) terraceOn(false); return true; } if (facade.isOpen()) { facade.close(); return true; } if (part || range) { clear(); draw(true); return true; } if (scene.facesMode) { toggle(false); return true; } return false; },
  };
}
