// The part of "Rooms of the house" (plan-panel.js) that changes rooms: a room is picked, its width, depth or area typed or a
// wall dragged; what stands in the way is said. The rules of a move are in villa-rooms.js. Also the drawing of the roof.
import * as P from './poly.js';
import { tr, tx, ltr, formatNumber } from './i18n.js';
import { housePlan, houseFloor, houseRoof } from './villa-plan.js';
import { resize, roomBox, roomArea, joinEdits, farthest, MOST_EDITS } from './villa-rooms.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => formatNumber(v, { maximumFractionDigits: 1 }), n2 = (v) => formatNumber(v, { maximumFractionDigits: 2 });
/** Room names in the language of the page: "Bedroom 3" keeps its number. */
export const roomName = (s) => { const m = /^(.*?)(?: (\d+))?$/.exec(s || ''); return m[2] ? `${tx('plans.room', m[1])} ${m[2]}` : tx('plans.room', s); };

/** Why a wall stops, as a sentence. */
export function stopText(q, rooms) {
  const name = (id) => roomName(rooms.find((r) => r.id === id)?.label || id);
  if (q.why === 'outside') return tr('villa.outside', 'This is an outside wall. The outline of the house stays as it is.');
  if (q.why === 'stair') return tr('villa.stair', 'The stair is in the way. It has to stay at the same place on every floor.');
  if (q.why === 'small') return q.by === 'dim' ? tr('villa.small_w', '{room} is in the way: it has to stay at least {d} m wide.', { room: roomName(q.room.label), d: n1(q.dim) }) : tr('villa.small_a', '{room} is in the way: it has to keep at least {a} m².', { room: roomName(q.room.label), a: n1(q.area) });
  const beside = /^(\w+) is not beside (\w+)$/.exec(q.text || ''), door = /^no wall for a door from (\w+) to (\w+)$/.exec(q.text || '');
  if (beside) return tr('villa.way', 'The way from {a} to {b} would become too narrow.', { a: name(beside[1]), b: name(beside[2]) });
  if (door) return door[1] === 'outside' ? tr('villa.door_out', 'There would be no wall left for the outside door of {b}.', { b: name(door[2]) }) : tr('villa.door', 'There would be no wall left for the door from {a} to {b}.', { a: name(door[1]), b: name(door[2]) });
  return tr('villa.door_any', 'A door or a way through would no longer fit.');
}

/** The fields for the picked room. at: { m, k } of the floor shown; note: { text, bad, most } */
export function roomSide(m, k, sel, note) {
  const F = houseFloor(m, k); if (!F) return '';
  const rooms = F.raw.rooms, r = rooms.find((q) => q.id === sel && q.kind !== 'stair'), edits = (m.homePlan.edits || []).filter((e) => e.f === F.floor).length, lost = housePlan(m).lost?.length || 0;
  let h = `<section class="pp-room-side" aria-label="${esc(tr('villa.title', 'Change a room'))}"><h3>${esc(tr('villa.title', 'Change a room'))}</h3>
    <label class="pp-f"><span>${esc(tr('villa.room', 'Room'))}</span><select data-room-pick><option value="">${esc(tr('villa.pick', 'Pick one, or click it in the plan'))}</option>${rooms.filter((q) => q.kind !== 'stair').map((q) => `<option value="${esc(q.id)}" ${q === r ? 'selected' : ''}>${esc(roomName(q.label))}, ${ltr(`${n1(roomArea(q))} m²`)}</option>`).join('')}</select></label>`;
  if (r) {
    const b = roomBox(r), f = (key, label, v, unit) => `<label class="pp-f"><span>${esc(label)}</span><span><input type="number" data-room-size="${key}" min="0.5" max="500" step="0.1" value="${(Math.round(v * 100) / 100)}" dir="ltr"> ${esc(tx('unit', unit))}</span></label>`;
    h += f('w', tr('villa.width', 'Width, along the road'), b[2] - b[0], 'm') + f('d', tr('villa.depth', 'Depth, from the road'), b[3] - b[1], 'm') + f('a', tr('villa.area', 'Area'), roomArea(r), 'm²');
  }
  if (note) h += `<div class="${note.bad ? 'pp-w' : 'pp-ok'}" role="status"><p>${esc(note.text)}</p>${note.most ? `<button type="button" data-act="room-most" style="margin-top:8px">${esc(note.most.label)}</button>` : ''}</div>`;
  if (lost) h += `<p class="pp-w">${esc(tr('villa.lost', '{n} of your room changes no longer fit this house and are left out.', { n: lost }))}</p>`;
  if (edits || lost) h += `<button type="button" data-act="room-reset">${esc(tr('villa.reset', 'Back to the automatic rooms on this floor'))}</button>`;
  return `${h}<p class="pp-n">${esc(tr('villa.how', 'You can also drag a wall in the plan. The rooms beside it give way down to their least size; the outside walls and the stair stay. Sizes run to the middle of the walls.'))}</p></section>`;
}

/** What a typed size leads to: { moves } to keep, or a note that says what is in the way and offers the nearest size. */
export function askSize(m, k, id, key, value) {
  const F = houseFloor(m, k); if (!F || !(value > 0)) return { note: null, moves: [] };
  const res = resize(F.raw, F.auto, F.W, F.D, id, { [key]: value }, F.test), unit = key === 'a' ? 'm²' : 'm'; if (res.ok) return { moves: res.moves, note: null };
  const label = ltr(`${n2(res.most)} ${unit}`), nearest = res.moves.length ? { label: tr('villa.use', 'Use {v}, the nearest that fits', { v: label }), moves: res.moves } : null;
  return { moves: [], note: { bad: true, text: `${tr('villa.no', '{v} does not fit.', { v: ltr(`${n2(value)} ${unit}`) })} ${stopText(res, F.raw.rooms)}`, most: nearest } };
}
/** The moves put on every house given, each only where all of them fit; how many took them. */
export function putMoves(houses, floor, moves) {
  let done = 0;
  for (const q of houses) {
    const w = q.homePlan, level = Number(w?.level) || 0; if (!w || floor < level || floor >= level + q.floors) continue;
    const next = joinEdits(w.edits, floor, moves); if (next.length > MOST_EDITS) continue;
    const had = housePlan(q).lost?.length || 0, H = housePlan({ ...q, homePlan: { ...w, edits: next } });
    if (!H.ok || (H.lost?.length || 0) > had) continue;
    q.homePlan = { ...w, edits: next }; if (!next.length) delete q.homePlan.edits; done += 1;
  }
  return done;
}
export function dropMoves(houses, floor) { for (const q of houses) if (q.homePlan?.edits) { q.homePlan = { ...q.homePlan, edits: q.homePlan.edits.filter((e) => e.f !== floor) }; if (!q.homePlan.edits.length) delete q.homePlan.edits; } }

/**
 * Dragging a wall of the plan. svg: the drawing; back(p): from its axes to the plan axes; done(moves, stop, room) when let go.
 */
export function dragWall(e, svg, m, k, toModel, done) {
  const g = e.target.closest('[data-wall]'), F = g && houseFloor(m, k); if (!F) return false;
  const [r, s] = g.dataset.wall.split('|'), axis = s[0] === 'x' ? 0 : 1, at = (ev) => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse()); return F.toPlan(toModel([q.x, q.y])); }, unit = (() => { const a = toModel([0, 0]), o = F.toPlan(a), px = F.toPlan(toModel([1, 0])), py = F.toPlan(toModel([0, 1])); return [px[axis] - o[axis], py[axis] - o[axis]]; })();
  const p0 = at(e)[axis], seen = g.querySelector('.seen'), room = F.raw.rooms.find((q) => q.id === r), size = roomBox(room)[axis + 2] - roomBox(room)[axis], sign = s[1] === '1' ? 1 : -1; let v = 0, res = { v: 0, moves: [], stop: null };
  const tip = document.createElementNS('http://www.w3.org/2000/svg', 'text'); tip.setAttribute('font-size', '.42'); tip.setAttribute('class', 'pp-tip'); svg.append(tip);
  g.classList.add('on'); g.setPointerCapture?.(e.pointerId); e.preventDefault();
  const move = (ev) => {
    v = Math.round((at(ev)[axis] - p0) * 20) / 20; res = v ? farthest(F.raw, F.auto, F.W, F.D, { r, s, v }, F.test) : { v: 0, moves: [], stop: null };
    seen.setAttribute('transform', `translate(${unit[0] * res.v} ${unit[1] * res.v})`); seen.classList.toggle('stop', !!res.stop);
    const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse()); tip.setAttribute('x', q.x + 0.3); tip.setAttribute('y', q.y - 0.4); tip.textContent = `${roomName(room.label)}: ${ltr(`${n2(size + sign * res.v)} m`)}`;
  };
  const end = (ev) => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); tip.remove(); if (ev.type === 'pointercancel') { done([], null, r); return; } done(res.moves, res.stop, r); };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end); return true;
}

/** The flat roof of a house: its edge, the stair room and the terrace round it, as the 3D view shows them. */
export function roofFigure(m, ang) {
  const map = (p) => { const q = P.rot(p, [0, 0], ang); return [q[0], -q[1]]; }, f2 = (v) => v.toFixed(2), path = (R) => R.flatMap((s) => [s.outer, ...(s.holes || [])]).map((r) => `M${r.map((p) => map(p).map(f2).join(',')).join('L')}Z`).join('');
  const ring = houseRoof(m).stair, inner = P.offset(m.shapes, -0.25), room = ring ? P.intersect([ring], inner) : [], open = room.length ? P.difference(inner, room) : inner, b = P.bbox(P.regionPts(m.shapes).map(map)), up = map([0, 1]);
  const text = (R, name) => { const q = P.bbox(P.regionPts(R).map(map)), full = R === room, c = full ? [q.x0 + q.w / 2, q.y0 + q.h / 2] : (() => { let best = null; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const p = [b.x0 + (b.w * (i + 0.5)) / 9, b.y0 + (b.h * (j + 0.5)) / 9], s = room.length ? P.bbox(P.regionPts(room).map(map)) : null, d = s ? Math.min(Math.hypot(Math.max(s.x0 - p[0], 0, p[0] - s.x1), Math.max(s.y0 - p[1], 0, p[1] - s.y1)), 1.4 * Math.min(p[0] - b.x0, b.x1 - p[0]), 1.4 * Math.min(p[1] - b.y0, b.y1 - p[1])) : 0; if (!best || d > best.d) best = { d, p }; } return best.p; })(); return `<text font-size=".42" text-anchor="middle" fill="#17252b"><tspan x="${f2(c[0])}" y="${f2(c[1] - 0.05)}" font-weight="700">${esc(name)}</tspan><tspan x="${f2(c[0])}" y="${f2(c[1] + 0.45)}">${ltr(`${n1(P.regionArea(R))} m²`)}</tspan></text>`; };
  const at = [b.x1 + 1.4, b.y0 + 0.9];
  return `<svg viewBox="${f2(b.x0 - 0.6)} ${f2(b.y0 - 0.6)} ${f2(b.w + 2.8)} ${f2(b.h + 1.2)}" role="img" aria-label="${esc(tr('villa.roof', 'Roof'))}"><path d="${path(m.shapes)}" fill="#17252b"/><path d="${path(open)}" fill="#f3eee2" fill-rule="evenodd"/>${room.length ? `<path d="${path(room)}" fill="#e3e6e8" stroke="#17252b" stroke-width=".18"/>${text(room, tr('villa.roof_stair', 'Stair room'))}` : ''}${text(open, tr('villa.roof_terrace', 'Roof terrace'))}<g transform="translate(${f2(at[0])} ${f2(at[1])}) rotate(${f2((Math.atan2(up[0], -up[1]) * 180) / Math.PI)})"><circle r=".62" fill="#fff" stroke="#17252b" stroke-width=".05"/><path d="M0,-.55L.26,.3L0,.12L-.26,.3Z" fill="#17252b"/></g><text x="${f2(at[0] + up[0] * 0.95)}" y="${f2(at[1] + up[1] * 0.95 + 0.15)}" font-size=".42" text-anchor="middle" font-weight="700" fill="#17252b">N</text></svg>`;
}
