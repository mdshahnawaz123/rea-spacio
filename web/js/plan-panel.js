// "Office and villa plans" panel: the floor plan of one office building or house with the few choices it is planned from.
// office-plan.js and villa-plan.js work the plans out; this file shows them and changes m.officePlan and m.homePlan.
import * as P from './poly.js';
import { tr, tx, ltr, formatNumber, onLocaleChange } from './i18n.js';
import { floorKit } from './plan-geometry.js';
import { floorUse, storeyHeight } from './parametric.js';
import { OFFICE_LIMITS, ASSUMED, officeOptions, clearHeight, startOffice } from './office-plan.js';
import { BEDS, frontEdge, housePlan, houseFloor } from './villa-plan.js';
import { movable } from './villa-rooms.js';
import { roomName, roomSide, askSize, stopText, putMoves, dropMoves, dragWall, roofFigure } from './villa-room-tools.js';
import { hasRoofShape } from './roof-shapes.js';
import { placeNote } from './rule-place.js';
import { keepWalls } from './facade-rules.js';
import { HOUSE_WHY, HOUSE_MISSING, OFFICE_WHY, fill } from './plan-words.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => formatNumber(v, { maximumFractionDigits: 0 }), n1 = (v) => formatNumber(v, { maximumFractionDigits: 1 }), n2 = (v) => formatNumber(v, { maximumFractionDigits: 2 });
const short = (v) => Object.fromEntries(Object.entries(v || {}).map(([k, q]) => [k, typeof q === 'number' ? n1(q) : q]));
export const houseWhyText = (h) => tr(`plans.why.${h.why}`, HOUSE_WHY[h.why] || HOUSE_WHY.rooms, short(h.v));
export const houseMissingText = (h) => h.missing.map((k) => tr(`plans.miss.${k}`, HOUSE_MISSING[k], { n: h.all, m: h.asked }));
export const officeWhyText = (w) => tr(`plans.owhy.${w}`, OFFICE_WHY[w] || OFFICE_WHY.outline);
export const isHouse = (x) => !!(x?.m.wholeHome && x.m.use === 'residential'), isOffice = (x) => !!x?.floorData?.some((f) => f.use === 'office');
const TINT = { living: '#f6ecd2', lounge: '#f6ecd2', dining: '#f6ecd2', bedroom: '#dcebdc', kitchen: '#f3dccb', laundry: '#f0e4d8', bath: '#d5e6f0', wash: '#d5e6f0', hall: '#eceff1', passage: '#eceff1', stair: '#e3e6e8', dressing: '#e6e0ee', store: '#e4e4e0', staff: '#ece2f2', garage: '#dfe3e6', study: '#e9efe0', gym: '#e9efe0', open_plan: '#f7f3e8', meeting: '#dcebdc', pantry: '#f3dccb' };

/** How a floor is turned on the page: with the road side of a house, or its longest walls, level. */
const turnOf = (x, front) => { if (front != null) { const r = x.m.shapes[0].outer, p = r[front % r.length], q = r[(front + 1) % r.length]; return -Math.atan2(q[1] - p[1], q[0] - p[0]); } const q = P.mrr(P.regionPts(x.m.shapes)); return -q.angle; };
/** One floor drawn from the same geometry as the drawing sheets. floor: the rooms of a house that can be changed (villa-plan.js), sel: the picked one. */
export function planFigure(x, k, project, front = null, { floor = null, sel = null, near = false } = {}) {
  const kit = floorKit(x, k, project), L = kit.L, ang = turnOf(x, front);
  const map = (p) => { const q = P.rot(p, [0, 0], ang); return [q[0], -q[1]]; }, f2 = (v) => v.toFixed(2), poly = (pts, closed = true) => `M${pts.map((p) => map(p).map(f2).join(',')).join('L')}${closed ? 'Z' : ''}`, region = (R) => (R || []).flatMap((s) => [s.outer, ...(s.holes || [])]).map((r) => poly(r)).join('');
  const all = [...P.regionPts(x.m.shapes), ...(near ? [] : L.outside || []).flatMap((o) => o.shape.outer)].map(map), b = P.bbox(all), pad = 0.6; b.x1 += 1.6; b.w += 1.6;
  const wide = P.bbox(P.regionPts(x.m.shapes).map(map)).w, size = x.m.wholeHome ? 0.38 : Math.max(0.24, Math.min(0.85, wide / (wide > 24 ? 64 : 46)));
  let g = `<path d="${region(x.m.shapes)}" fill="#fff"/><path d="${region(L.corridor)}" fill="#e3e8ea" fill-rule="evenodd"/>`, text = '';
  const inside = (R, c) => { const back = P.rot([c[0], -c[1]], [0, 0], -ang); return Math.min(...R.flatMap((s) => [s.outer, ...(s.holes || [])]).flatMap((ring) => ring.map((p, i) => P.segDist(back, p, ring[(i + 1) % ring.length])))); };
  /** Name and size of a room of a house, as large as the room allows: on one line or two, then smaller. */
  const roomLabel = (r) => {
    const q = P.bbox(P.regionPts(r.shape).map(map)), full = P.regionArea(r.shape) > 0.9 * q.w * q.h, c = full ? [q.x0 + q.w / 2, q.y0 + q.h / 2] : map(widest(r.shape)), tight = full ? 0 : 2.5 * inside(r.shape, c), W = full ? q.w - 0.3 : Math.min(q.w, tight), h = full ? q.h - 0.2 : Math.max(tight, 1.2), name = roomName(r.label), words = name.split(' ');
    const wide = (s) => s.length * 0.57, two = words.length > 1 ? words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0] : null, sizes = r.kind === 'stair' ? [] : [`${n1(r.width)} × ${n1(r.depth)} m`, `${n1(r.area)} m²`];
    let best = null;
    for (const names of [[name], two]) for (const more of [sizes, sizes.slice(1), []]) if (names) { const lines = [...names, ...more], s = Math.min(0.42, W / Math.max(...lines.map(wide)), h / (lines.length * 1.16)); if (s >= (more.length ? 0.27 : 0.2) && (!best || more.length > best.more || (more.length === best.more && s > best.s))) best = { s, lines, more: more.length, names: names.length }; }
    if (!best) best = { s: Math.max(0.15, Math.min(0.2, W / wide(name))), lines: [name], names: 1 };
    const { s, lines, names } = best; text += `<text font-size="${f2(s)}" data-room-label="${esc(r.id || '')}">${lines.map((l, i) => `<tspan x="${f2(c[0])}" y="${f2(c[1] + (i - (lines.length - 1) / 2) * s * 1.16 + s * 0.35)}"${i < names ? ' font-weight="700"' : ''}>${i < names ? esc(l) : ltr(l)}</tspan>`).join('')}</text>`;
  };
  const label = (R, name, area, big = false) => { const q = P.bbox(P.regionPts(R).map(map)), full = P.regionArea(R) > 0.9 * q.w * q.h, c = full ? [q.x0 + q.w / 2, q.y0 + q.h / 2] : map(widest(R)), s = big ? size * 1.25 : size; if (!big && full && (q.w < name.length * size * 0.42 || q.h < size * 1.3)) return; text += `<text x="${f2(c[0])}" y="${f2(c[1])}" font-size="${f2(s)}"${big ? ' font-weight="700"' : ''}>${esc(name)}${area ? `<tspan x="${f2(c[0])}" dy="${f2(s * 1.15)}">${ltr(`${n1(area)} m²`)}</tspan>` : ''}</text>`; };
  for (const o of L.outside || []) { g += `<path d="${poly(o.shape.outer)}" fill="${o.kind === 'pool' ? '#d6ebf5' : 'none'}" stroke="#7b8a90" stroke-width=".04" stroke-dasharray=".25 .15"/>`; label([o.shape], tx('plans.room', o.kind === 'parking' ? 'Shaded parking' : o.label)); }
  for (const h of kit.homes) {
    for (const r of h.rooms) g += `<path d="${region(r.shape)}" fill="${floor && r.id === sel ? '#ffe08a' : TINT[r.kind] || '#eee'}" fill-rule="evenodd"${floor && r.kind !== 'stair' ? ` class="pp-room" data-room="${esc(r.id)}" role="button" tabindex="0" aria-pressed="${r.id === sel}" aria-label="${esc(`${roomName(r.label)}, ${n1(r.width)} × ${n1(r.depth)} m`)}"` : ''}/>`;
    for (const it of h.items) g += `<path d="${poly(it.ring)}${it.lines.map((l) => poly(l.pts, l.closed)).join('')}" fill="none" stroke="#9aa6ab" stroke-width=".03"/>`;
    if (h.u.type === 'office') { const open = h.rooms.find((r) => r.kind === 'open_plan'); if (open) { const c = map(widest(open.shape)); text += `<text x="${f2(c[0])}" y="${f2(c[1])}" font-size="${f2(size * 1.3)}" font-weight="700">${esc(tenantName(h.u.label))}<tspan x="${f2(c[0])}" dy="${f2(size * 1.5)}">${ltr(`${n0(h.u.area)} m²`)}</tspan></text>`; } }
    for (const r of h.rooms) if (r.kind !== 'open_plan') { if (h.u.house) roomLabel(r); else label(r.shape, roomName(r.label), r.area); }
  }
  for (const c of kit.cores) {
    if (!c.open) g += `<path d="${region([c.shape])}" fill="#fff"/>`;
    for (const s of c.stairs) g += `<path d="${poly(s.ring)}${s.treads.map((t) => poly(t, false)).join('')}" fill="none" stroke="#5b6b72" stroke-width=".04"/><path d="${poly(s.path, false)}" fill="none" stroke="#0f4c4a" stroke-width=".07"/>`;
    for (const l of c.lifts) g += `<path d="${poly(l.ring)}${poly([l.ring[0], l.ring[2]], false)}${poly([l.ring[1], l.ring[3]], false)}" fill="none" stroke="#5b6b72" stroke-width=".04"/>`;
    for (const r of c.risers) { g += `<path d="${poly(r.ring)}" fill="${r.store ? '#e7ecee' : '#cfd6da'}"/>`; if (r.store) label([{ outer: r.ring, holes: [] }], tx('plans.room', r.label)); }
  }
  g += `<path d="${region(kit.walls.partition)}${region(kit.walls.party)}" fill="#55656c" fill-rule="evenodd"/><path d="${region(kit.walls.core)}${region(kit.walls.external)}" fill="#17252b" fill-rule="evenodd"/>`;
  for (const w of kit.windows) g += `<path d="${poly([w.a, w.b], false)}" stroke="#4a9cc4" stroke-width=".16" fill="none"/>`;
  for (const d of [...kit.doors, ...kit.cores.flatMap((c) => c.doors)]) if (!d.open && d.leaf) g += `<path d="${poly(d.leaf, false)}${poly(d.arc, false)}" fill="none" stroke="#5b6b72" stroke-width=".045"/>`;
  // walls that can be dragged: a wide unseen line to take hold of, a thin one that is seen
  if (floor) for (const w of movable(floor.raw.rooms, floor.W, floor.D)) { const p = [0, 1].map((i) => map(floor.toWorld(w.axis ? [i ? w.hi - 0.15 : w.lo + 0.15, w.at] : [w.at, i ? w.hi - 0.15 : w.lo + 0.15]))), across = Math.abs(p[0][0] - p[1][0]) > Math.abs(p[0][1] - p[1][1]); g += `<g class="pp-wall ${across ? 'ns' : 'ew'}" data-wall="${esc(w.r)}|${w.s}"><path d="M${p.map((q) => q.map(f2).join(',')).join('L')}" stroke="transparent" stroke-width=".5" fill="none"/><path class="seen" d="M${p.map((q) => q.map(f2).join(',')).join('L')}" fill="none"/></g>`; }
  const up = map([0, 1]), na = [b.x1 - 0.2, b.y0 + 0.9];      // north is up in the model
  g += `<g class="pp-north" transform="translate(${f2(na[0])} ${f2(na[1])}) rotate(${f2((Math.atan2(up[0], -up[1]) * 180) / Math.PI)})"><circle r=".62" fill="#fff" stroke="#17252b" stroke-width=".05"/><path d="M0,-.55L.26,.3L0,.12L-.26,.3Z" fill="#17252b"/></g><text x="${f2(na[0] + up[0] * 0.95)}" y="${f2(na[1] + up[1] * 0.95 + 0.15)}" font-size=".42" text-anchor="middle" font-weight="700" fill="#17252b">N</text>`;
  if (L.entrance?.shape?.length) label(L.entrance.shape, tx('plans.room', L.entrance.label), L.entrance.area);
  return `<svg viewBox="${f2(b.x0 - pad)} ${f2(b.y0 - pad)} ${f2(b.w + 2 * pad)} ${f2(b.h + 2 * pad)}" role="img" aria-label="${esc(tr('plans.figure', 'Floor plan of level {k}', { k }))}">${g}<g text-anchor="middle" fill="#17252b" paint-order="stroke" stroke="#fff" stroke-width="${f2(size * 0.22)}" stroke-linejoin="round">${text}</g></svg>`;
}
const tenantName = (s) => { const m = /^Tenant ([A-D])$/.exec(s); return m ? tr('plans.tenant', 'Tenant {x}', { x: m[1] }) : tx('plans.room', s); };
/** A point in the widest part of a region that is not a rectangle. */
function widest(R) { let lo = 0, hi = 30, best = P.regionCentroid(R); for (let i = 0; i < 12; i++) { const d = (lo + hi) / 2, q = P.offset(R, -d); if (P.regionArea(q) > 0.02) { best = P.regionCentroid([q.reduce((a, s) => (P.shapeArea(s) > P.shapeArea(a) ? s : a))]); lo = d; } else hi = d; } return best; }

/** The wall of a house that looks to its road: the plot's road edges and the inner roads of a villa layout, whichever is nearest in front. */
export function roadSide(m, site) {
  const c = P.regionCentroid(m.shapes), r = site?.plot || [], sg = P.area2(r) < 0 ? -1 : 1, lines = (site?.frontEdges || [0]).filter((i) => r[i]).map((i) => [r[i], r[(i + 1) % r.length]]);
  for (const ring of site?.villaRoads || []) ring.forEach((p, i) => lines.push([p, ring[(i + 1) % ring.length]]));
  let best = null; for (const [a, b] of lines) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 5) continue; const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / l / l)), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (!best || d < best.d) best = { d, n: [(q[0] - c[0]) / (d || 1), (q[1] - c[1]) / (d || 1)] }; }
  return frontEdge(m.shapes, best ? best.n : [0, -sg]);
}

const CSS = `
#plan-panel{position:fixed;inset-block:70px 76px;inset-inline:max(76px,calc(50vw - 590px));z-index:1450;background:var(--panel,#fff);color:var(--text,#1c2026);border:1px solid var(--line,#dfe3e9);border-radius:12px;box-shadow:0 18px 50px rgba(15,35,40,.24);display:flex;flex-direction:column;font:13px/1.45 var(--font,system-ui)}
#plan-panel[hidden]{display:none}#plan-panel *{box-sizing:border-box}
#plan-panel header{display:flex;gap:8px 12px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line,#dfe3e9);flex-wrap:wrap}#plan-panel h2{font-size:16px;margin:0;color:#0f4c4a}
#plan-panel select,#plan-panel input[type=number]{font:inherit;min-height:40px;border:1px solid #cfd6da;border-radius:7px;background:#fff;color:inherit;padding:4px 8px;width:auto;max-width:100%}
#plan-panel button{font:inherit;min-height:40px;border:1px solid #cfd6da;border-radius:8px;background:#fff;color:inherit;padding:5px 12px;cursor:pointer}#plan-panel button.main{background:#0f4c4a;border-color:#0f4c4a;color:#fff;font-weight:600}
#plan-panel :focus-visible{outline:2px solid #0f4c4a;outline-offset:2px}#plan-panel .x{margin-inline-start:auto;border:0;font-size:20px;min-width:36px}
.pp-b{flex:1;min-height:0;display:flex}.pp-v{flex:1;min-width:0;background:#f4f6f7;display:flex;flex-direction:column}.pp-v svg{flex:1;min-height:0;width:100%;padding:10px}.pp-lv{display:flex;gap:6px;padding:8px 12px 0;flex-wrap:wrap}#plan-panel .pp-lv button[aria-pressed=true]{background:#e6f0ee;border-color:#0f4c4a;color:#0f4c4a;font-weight:600}
.pp-s{width:320px;border-inline-start:1px solid var(--line,#dfe3e9);padding:12px 14px;overflow:auto;display:flex;flex-direction:column;gap:11px}.pp-s h3{font-size:13px;margin:4px 0 0}.pp-s p{margin:0}
.pp-seg{display:flex;gap:5px;flex-wrap:wrap}.pp-seg button{flex:1;padding:5px 6px}#plan-panel .pp-seg button[aria-pressed=true]{background:#e6f0ee;border-color:#0f4c4a;color:#0f4c4a;font-weight:600}
.pp-f{display:flex;justify-content:space-between;align-items:center;gap:10px}.pp-f>span:last-child{white-space:nowrap}#plan-panel .pp-f input[type=number]{width:84px}.pp-c{display:flex;gap:8px;align-items:center;min-height:28px}.pp-c input{width:17px;height:17px}
.pp-t{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.pp-t th{font-weight:500;color:#55656c;text-align:end;padding:3px 0}.pp-t td{text-align:end;padding:4px 0;border-top:1px solid #eef1f4}.pp-t :is(th,td):first-child{text-align:start}
.pp-room{cursor:pointer;outline-offset:-2px}.pp-room:hover{filter:brightness(.95)}#plan-panel .pp-room:focus-visible{outline:none;stroke:#0f4c4a;stroke-width:.14}
.pp-wall{touch-action:none}.pp-wall.ew{cursor:ew-resize}.pp-wall.ns{cursor:ns-resize}.pp-wall .seen{stroke:#1a8f7d;stroke-width:.1;stroke-dasharray:.3 .22;opacity:.55;pointer-events:none}.pp-wall:is(:hover,.on) .seen{stroke-width:.2;stroke-dasharray:none;opacity:1}#plan-panel .pp-wall .seen.stop{stroke:#c2410c}.pp-tip{font-weight:700;fill:#0f4c4a;paint-order:stroke;stroke:#fff;stroke-width:.14}.pp-v text{pointer-events:none}
.pp-room-side{display:flex;flex-direction:column;gap:9px;padding-bottom:12px;border-bottom:1px solid var(--line,#dfe3e9)}#plan-panel .pp-room-side :is(input,select,button){min-height:40px}#plan-panel .pp-room-side select{width:190px}#plan-panel button:disabled{opacity:.5;cursor:not-allowed}.pp-ok{background:#e6f0ee;color:#0f4c4a;border-radius:8px;padding:8px 10px}
.pp-near{margin-inline-start:auto}.pp-n{color:#55656c;font-size:12px}.pp-w{background:#fdf3e1;color:#6b4a06;border-radius:8px;padding:8px 10px}
@media(max-width:760px){#plan-panel{inset-inline:0;inset-block:auto 58px;height:78vh;border-radius:16px 16px 0 0}.pp-b{flex-direction:column;overflow:auto}.pp-v{flex:none;height:430px}.pp-s{width:auto;border:0;overflow:visible}#plan-panel button,#plan-panel select,#plan-panel input[type=number]{min-height:40px}.pp-c{min-height:40px}}`;

/** api: { design() -> D, project(), selected() -> id | null, ready() -> null | why not, mass(id), change(fn) (one undo step), toast(text) } */
export function setupPlanPanel(api) {
  let el = null, id = null, k = null, back = null, all = true, room = null, note = null, near = window.innerWidth <= 760;
  const list = () => (api.design()?.masses || []).filter((x) => !x.m.homeOf && (isHouse(x) || isOffice(x))), here = () => list().find((x) => x.m.id === id) || null, open = () => !!el && !el.hidden;
  const seg = (name, value, items) => `<div class="pp-seg" role="group" aria-label="${esc(name)}">${items.map(([v, t, key, off]) => `<button type="button" data-set="${esc(key)}" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}"${off && String(v) !== String(value) ? ' disabled' : ''}>${esc(t)}</button>`).join('')}</div>`;
  const num = (key, label, value, [lo, hi], step, unit) => `<label class="pp-f"><span>${esc(label)}</span><span><input type="number" data-num="${key}" min="${lo}" max="${hi}" step="${step}" value="${value}"> ${esc(tx('unit', unit))}</span></label>`;
  const chk = (key, label, on) => `<label class="pp-c"><input type="checkbox" data-chk="${key}" ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;

  function officeSide(x) {
    const m = x.m, f = x.floorData[k], o = f.layout.office, w = officeOptions(m);
    if (!m.officePlan) return `<p>${esc(tr('plans.o_none', 'This building has a general plan: open floors round a core, and a net area that still counts toilets and corridors.'))}</p><button type="button" class="main" data-act="office">${esc(tr('plans.o_make', 'Plan it as offices'))}</button><p class="pp-n">${esc(tr('plans.o_make_note', 'Sets out toilets, plant, tenants and desks. Net area, efficiency and income change. Ctrl+Z goes back.'))}</p>`;
    let h = `<h3>${esc(tr('plans.o_tenants', 'Tenants on a floor'))}</h3>${seg(tr('plans.o_tenants', 'Tenants on a floor'), w.tenants, [[1, '1', 'tenants'], [2, '2', 'tenants'], [4, '4', 'tenants']])}
      <h3>${esc(tr('plans.o_core', 'Core'))}</h3>${seg(tr('plans.o_core', 'Core'), w.core, [['auto', tr('plans.core_auto', 'Best fit'), 'core'], ['central', tr('plans.core_central', 'Middle'), 'core'], ['side', tr('plans.core_side', 'One side'), 'core'], ['ends', tr('plans.core_ends', 'Two ends'), 'core']])}
      ${num('m2', tr('plans.o_m2', 'Net area per person'), w.m2, OFFICE_LIMITS.m2, 0.5, 'm²')}${num('module', tr('plans.o_module', 'Planning grid'), w.module, OFFICE_LIMITS.module, 0.05, 'm')}${num('build_up', tr('plans.o_build', 'Slab, services, ceiling, raised floor'), w.build_up, OFFICE_LIMITS.build_up, 0.05, 'm')}
      <p class="pp-n">${esc(tr('plans.o_assume', 'These three are assumptions to change. Clear height on this floor: {h} m; the Dubai Building Code asks for 2.5 m.', { h: n2(clearHeight(m, storeyHeight(m, k))) }))}</p>`;
    if (m.ftf < ASSUMED.floorHeight - 0.01 || (m.base < 0.1 && storeyHeight(m, 0) < m.ftf + 0.3)) h += `<button type="button" data-act="heights">${esc(tr('plans.o_heights', '4 m floors and a taller lobby'))}</button>`;
    if (!o || f.use !== 'office') return h;
    if (o.why) h += `<p class="pp-w">${esc(officeWhyText(o.why))}</p>`;
    else {
      h += `<table class="pp-t"><thead><tr><th>${esc(tr('plans.o_level', 'Level {k}', { k }))}</th><th>${esc(tr('plans.o_net', 'Net area'))}</th><th>${esc(tr('plans.o_people', 'People'))}</th><th>${esc(tr('plans.o_desks', 'Desks'))}</th></tr></thead><tbody>${f.layout.planUnits.map((u) => `<tr><td>${esc(tenantName(u.label))}</td><td>${ltr(`${n0(u.area)} m²`)}</td><td>${n0(u.people)}</td><td>${n0(u.desks)}</td></tr>`).join('')}</tbody></table>
        <p>${esc(tr('plans.o_eff', '{p}% of the floor is net area. Core to glass: {a} to {b} m.', { p: n0(100 * o.nia / o.gross), a: n1(Math.min(...o.toGlass)), b: n1(Math.max(...o.toGlass)) }))}</p>`;
      if (o.module.over.some((v) => v)) h += `<p class="pp-w">${esc(tr('plans.o_grid', 'The sides are {a} × {b} m, not whole steps of the {m} m grid.', { a: n2(o.module.size0[0]), b: n2(o.module.size0[1]), m: n2(o.module.size) }))} <button type="button" data-act="grid" style="margin-top:6px">${esc(tr('plans.o_fit', 'Fit the outline to the grid'))}</button></p>`;
    }
    const F = api.design().offices, T = x.floorData.filter((q) => q.use === 'office' && q.layout.office).map((q) => q.layout.office), s = (key) => T.reduce((t, q) => t + (q[key] || 0), 0);
    if (F) h += `<p><b>${esc(tr('plans.o_total', 'Building: {t} tenants, {a} m² net, {p} people, {d} desks drawn.', { t: n0(s('tenants')), a: n0(s('nia')), p: n0(s('people')), d: n0(s('desks')) }))}</b></p>`;
    return h + `<p class="pp-n">${esc(tr('plans.o_note', 'Desks, meeting rooms and pantry show how a floor can be used; they are not a fit-out.'))}</p>`;
  }
  /** Whether a house takes a garage for so many cars. */
  const fits = (m, n) => { if (!m.homePlan || !housePlan(m).ok) return true; const h = housePlan({ ...m, homePlan: { ...m.homePlan, garage: n } }); return h.ok && !h.missing.includes('garage') && !(n > 1 && h.missing.includes('garage2')); };
  function houseSide(x, at = null) {
    const m = x.m, w = m.homePlan, H = x.layout.housePlan, n = list().filter((y) => isHouse(y)).length;
    const many = n > 1 ? chk('all', tr('plans.h_all', 'Change all {n} houses of this design', { n: n0(n) }), all) : '';
    if (!w) return `<p>${esc(tr('plans.h_none', 'This house is an outline with one area. It has no rooms yet.'))}</p>${many}<button type="button" class="main" data-act="house">${esc(tr('plans.h_make', 'Plan the rooms'))}</button><p class="pp-n">${esc(tr('plans.h_make_note', 'Its areas stay as they are. It is counted with the number of bedrooms it really has.'))}</p>`;
    let h = `<h3>${esc(tr('plans.h_beds', 'Bedrooms'))}</h3>${seg(tr('plans.h_beds', 'Bedrooms'), w.beds, BEDS.map((b) => [b, String(b), 'beds']))}
      ${chk('maid', tr('plans.h_maid', "Maid's room"), w.maid !== false)}${chk('driver', tr('plans.h_driver', "Driver's room"), !!w.driver)}
      <h3>${esc(tr('plans.h_garage', 'Garage in the house'))}</h3>${seg(tr('plans.h_garage', 'Garage in the house'), w.garage || 0, [[0, tr('plans.h_shade', 'No, shaded bays'), 'garage'], [1, tr('plans.h_car1', '1 car'), 'garage', !fits(m, 1)], [2, tr('plans.h_car2', '2 cars'), 'garage', !fits(m, 2)]])}${H?.ok && !fits(m, 2) ? `<p class="pp-n">${esc(fits(m, 1) ? tr('villa.garage_one', 'A garage for 2 cars does not fit beside the rooms of this house.') : tr('villa.garage_none', 'A garage inside does not fit: it needs a house at least 14.5 m wide. The shaded bays stay.'))}</p>` : ''}
      ${chk('pool', tr('plans.h_pool', 'Pool in the garden'), !!w.pool)}${chk('mirror', tr('plans.h_mirror', 'Mirror the plan'), !!w.mirror)}${many}`;
    if (at) h = roomSide(at.y.m, at.i, room, note) + h;
    if (!H?.ok) return h + `<p class="pp-w">${esc(houseWhyText(H || { why: 'rooms', v: {} }))}</p>`;
    h += `<p><b>${esc(tr('plans.h_sum', '{b} bedrooms, {t} baths, {a} m² inside.', { b: H.all, t: H.baths + partsOf(x).reduce((t, y) => t + (y.layout.housePlan?.baths || 0), 0), a: n0(x.nia + partsOf(x).reduce((t, y) => t + y.nia, 0)) }))}</b></p>`;
    const miss = houseMissingText(H); if (miss.length) h += `<div class="pp-w">${miss.map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
    if (placeNote(api.project())) h += `<p class="pp-w">${esc(placeNote(api.project()))}</p>`;
    return h + `<p class="pp-n">${esc(tr('plans.h_note', 'Sizes other than the room minimums of the Dubai Building Code are assumptions. Porch, shade, terrace and pool are drawn beside the house and are in no area.'))}</p>`;
  }
  const partsOf = (x) => api.design().masses.filter((y) => y.m.homeOf === x.m.id);
  /** Floors to show: those of the house and of an upper part standing on it, or of the office building. */
  const floorsOf = (x) => (isHouse(x) ? [x, ...partsOf(x)].flatMap((y) => y.floorData.map((f, i) => ({ y, i }))) : x.floorData.map((f, i) => ({ y: x, i })));

  function draw() {
    if (!open()) return;
    const L = list(); if (!L.length) { close(); return; }
    if (!here()) { id = (L.find((x) => x.m.id === api.selected()) || L[0]).m.id; k = null; }
    const x = here(), floors = floorsOf(x), offices = isOffice(x), top = floors.at(-1).y.m, roof = !offices && !!x.m.homePlan && !hasRoofShape(top), onRoof = roof && k === floors.length; if (k == null || (k >= floors.length && !onRoof)) k = offices ? Math.min(floors.length - 1, 1) : 0;
    const pick = offices && floors.length > 3 ? [0, 1, floors.length - 1] : floors.map((_, i) => i), at = onRoof ? floors.at(-1) : floors[k], front = isHouse(x) ? (at.y.m.homePlan ? at.y.m.homePlan.front : roadSide(at.y.m, api.project().site)) : null, keep = el.querySelector('.pp-s')?.scrollTop || 0;
    if (offices && !pick.includes(k)) pick.splice(1, 1, k);
    const name = (i) => (i === 0 ? tr('plans.ground', 'Ground floor') : offices && i === 1 && floors.length > 3 ? tr('plans.typical', 'Typical floor') : tr('plans.level', 'Floor {k}', { k: i }));
    const showable = offices ? !!at.y.floorData[at.i].layout.planUnits || !!at.y.floorData[at.i].layout.cores.length : !!at.y.layout.housePlan?.ok;
    el.innerHTML = `<header><h2 id="pp-title">${esc(offices ? tr('plans.t_office', 'Office floors') : tr('plans.t_house', 'Rooms of the house'))}</h2>${L.length > 1 ? `<select data-pick aria-label="${esc(tr('plans.building', 'Building'))}">${L.map((y) => `<option value="${esc(y.m.id)}" ${y === x ? 'selected' : ''}>${esc(y.m.name || tr('plans.building', 'Building'))}</option>`).join('')}</select>` : `<span>${esc(x.m.name || '')}</span>`}<button type="button" class="x" data-act="close" aria-label="${esc(tr('common.close', 'Close'))}">×</button></header>
      <div class="pp-b"><div class="pp-v"><div class="pp-lv" role="group" aria-label="${esc(tr('cut.floor', 'Floor'))}">${pick.map((i) => `<button type="button" data-k="${i}" aria-pressed="${i === k}">${esc(name(i))}</button>`).join('')}${roof ? `<button type="button" data-k="${floors.length}" aria-pressed="${onRoof}">${esc(tr('villa.roof', 'Roof'))}</button>` : ''}${!offices && !onRoof && showable && at.y.floorData[at.i].layout.outside?.length ? `<button type="button" class="pp-near" data-act="near" aria-pressed="${near}">${esc(tr('villa.near', 'Larger, without the garden'))}</button>` : ''}</div>${onRoof ? `${roofFigure(top, turnOf(at.y, front))}<p class="pp-n" style="padding:0 14px 10px">${esc(tr('villa.roof_note', 'Stair room and roof terrace as the 3D view shows them. They are not counted in any area.'))}</p>` : showable ? planFigure(at.y, at.i, api.project(), front, { floor: offices ? null : houseFloor(at.y.m, at.i), sel: room, near }) : ''}</div><div class="pp-s">${offices ? officeSide(x) : houseSide(x, onRoof || !showable ? null : at)}</div></div>`;
    el.querySelector('.pp-s').scrollTop = keep;
  }
  function close() { if (!open()) return; el.hidden = true; (back?.isConnected ? back : document.getElementById('btool-planfit'))?.focus?.(); }
  const floorShown = () => { const x = here(); return x && isHouse(x) ? floorsOf(x)[k] || null : null; }, levelOf = (at) => (Number(at.y.m.homePlan?.level) || 0) + at.i;
  /** Room moves kept in the houses the change goes to; one undo step. */
  function moveRooms(moves) {
    const at = floorShown(); if (!at || !moves.length) return;
    const F = levelOf(at); let done = 0, of = 0;
    change((m, x) => { const L = [...new Set([api.mass(at.y.m.id), ...houses(x)])].filter((q) => q?.homePlan); of = all ? list().filter(isHouse).length : 1; done = putMoves(L, F, moves); note = { text: done < of ? tr('villa.done_some', 'Changed in {n} of {m} houses. In the others it does not fit.', { n: n0(done), m: n0(of) }) : tr('villa.done', 'Done. Ctrl+Z goes back.') }; });
  }
  function change(fn) { const x = here(); if (!x) return; const e = document.activeElement, key = e && ['data-set', 'data-num', 'data-chk', 'data-act', 'data-room-size'].map((a) => (e.hasAttribute?.(a) ? `[${a}="${e.getAttribute(a)}"]${a === 'data-set' ? `[data-v="${e.dataset.v}"]` : ''}` : '')).find(Boolean); api.change(() => fn(x.m, x)); draw(); if (key) (el.querySelector(key) || el.querySelector('.x')).focus(); }
  /** The houses a change goes to, each with its upper part. */
  const houses = (x) => { const L = all ? list().filter(isHouse) : [x]; return L.flatMap((y) => [y, ...partsOf(y)]).map((y) => api.mass(y.m.id)).filter(Boolean); };
  const bays = (m) => { if (m.homeOf || !m.homePlan) return; const h = housePlan({ ...m, plotBays: 3 }); if (h.ok) m.plotBays = h.cars; };
  function onClick(e) {
    const r = e.target.closest('[data-room]'); if (r) { room = room === r.dataset.room ? null : r.dataset.room; note = null; draw(); el.querySelector(`[data-room="${room}"]`)?.focus({ preventScroll: true }); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.k) { k = Number(b.dataset.k); room = note = null; draw(); el.querySelector(`[data-k="${k}"]`)?.focus(); return; }
    if (b.dataset.act === 'close') { close(); return; }
    if (b.dataset.act === 'near') { near = !near; draw(); el.querySelector('.pp-near')?.focus(); return; }
    const stop = api.ready(); if (stop) { api.toast(stop); return; }
    if (b.dataset.set) { const key = b.dataset.set, v = key === 'core' ? b.dataset.v : Number(b.dataset.v); if (key === 'core' || key === 'tenants') change((m) => { api.mass(m.id).officePlan = { ...api.mass(m.id).officePlan, [key]: v }; }); else change((m, x) => { for (const q of houses(x)) if (q.homePlan) { q.homePlan = { ...q.homePlan, [key]: v }; bays(q); } }); return; }
    if (b.dataset.act === 'room-most') { const q = note?.most; note = null; if (q) moveRooms(q.moves); return; }
    if (b.dataset.act === 'room-reset') { const at = floorShown(); note = null; if (at) change((m, x) => dropMoves([...new Set([api.mass(at.y.m.id), ...houses(x)])], levelOf(at))); return; }
    const act = b.dataset.act, limit = Number(api.project().brief?.max_height) || Infinity;
    if (act === 'office') change((m) => startOffice(api.mass(m.id), { heights: false }));
    if (act === 'heights') change((m) => { const q = api.mass(m.id); startOffice(q, { maxHeight: limit, options: q.officePlan }); if (q.ftf < ASSUMED.floorHeight - 0.01 || storeyHeight(q, 0) < q.ftf + 0.2) api.toast(tr('plans.o_height_limit', 'The height limit of the brief leaves no room for more. Take a floor off first.')); });
    if (act === 'grid') change((m, x) => { const q = api.mass(m.id), before = structuredClone(q), M = officeOptions(q).module, r = P.mrr(P.regionPts(q.shapes)), s = (v) => Math.max(M, Math.floor(v / M + 0.04) * M); q.shapes = [P.norm(P.orientedRect(r.c, s(r.w), s(r.d), r.angle))]; delete q.outline; keepWalls(before, q); });
    if (act === 'house') change((m, x) => { for (const q of houses(x)) if (!q.homePlan && q.wholeHome && !q.homeOf) q.homePlan = { v: 1, beds: q.shapes[0] && P.regionArea(q.shapes) * q.floors > 220 ? 4 : 3, maid: true, front: roadSide(q, api.project().site), party: sharedWalls(q), of: q.floors, front_m: 5, rear_m: 5 }; for (const q of houses(x)) bays(q); });
  }
  /** Which side walls of a house another house stands against. */
  function sharedWalls(m) {
    const r = m.shapes[0].outer, i = roadSide(m, api.project().site), a = r[i], b = r[(i + 1) % r.length], c = P.regionCentroid(m.shapes), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], others = api.design().masses.filter((x) => x.m.id !== m.id).flatMap((x) => x.m.shapes);
    return [-1, 1].map((s) => P.inRegion([c[0] + s * u[0] * (l / 2 + 0.6), c[1] + s * u[1] * (l / 2 + 0.6)], others));
  }
  function onChange(e) {
    const t = e.target; if (t.dataset.roomPick !== undefined) { room = t.value || null; note = null; draw(); el.querySelector('[data-room-pick]')?.focus(); return; }
    if (t.dataset.pick !== undefined) { id = t.value; k = null; room = note = null; draw(); el.querySelector('[data-pick]')?.focus(); return; }
    if (t.dataset.chk === 'all') { all = t.checked; return; }
    const stop = api.ready(); if (stop) { api.toast(stop); draw(); return; }
    if (t.dataset.roomSize) { const at = floorShown(), q = at && askSize(at.y.m, at.i, room, t.dataset.roomSize, Number(t.value)); note = q?.note || null; if (q?.moves.length) moveRooms(q.moves); else { const key = t.dataset.roomSize; draw(); el.querySelector(`[data-room-size="${key}"]`)?.focus(); } return; }
    if (t.dataset.chk) { const key = t.dataset.chk, on = t.checked; change((m, x) => { for (const q of key === 'mirror' ? [x, ...partsOf(x)].map((y) => api.mass(y.m.id)) : houses(x)) if (q.homePlan) { q.homePlan = { ...q.homePlan, [key]: on }; bays(q); } }); return; }
    if (t.dataset.num) { const key = t.dataset.num, [lo, hi] = OFFICE_LIMITS[key], v = Math.max(lo, Math.min(hi, Number(t.value))); if (!Number.isFinite(v) || t.value === '') { draw(); return; } change((m) => { api.mass(m.id).officePlan = { ...api.mass(m.id).officePlan, [key]: v }; }); }
  }
  function onDown(e) {
    if (!e.target.closest?.('[data-wall]') || api.ready()) return;
    const at = floorShown(), svg = e.target.closest('svg'); if (!at) return;
    const ang = turnOf(at.y, at.y.m.homePlan.front), rooms = houseFloor(at.y.m, at.i).raw.rooms;
    dragWall(e, svg, at.y.m, at.i, (q) => P.rot([q[0], -q[1]], [0, 0], -ang), (moves, stop, r) => { room = r; note = null; if (moves.length) moveRooms(moves); if (stop) note = { bad: true, text: stopText(stop, rooms) }; draw(); });
  }
  function show(which = null, level = null) {
    if (!list().length) return false;
    if (!el) {
      const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
      el = document.createElement('div'); el.id = 'plan-panel'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'pp-title'); el.setAttribute('data-no-i18n', ''); document.body.append(el);
      el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('pointerdown', onDown); el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.room) { e.preventDefault(); onClick(e); return; } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); });
      onLocaleChange(draw);
    }
    back = document.activeElement; el.hidden = false; room = note = null; if (which) { id = which; k = level; } draw(); el.querySelector('[data-pick],.x')?.focus(); return true;
  }
  // "Floor plans" opens this panel for an office or a house, and the apartment tools for everything else
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-open-planfit]')) return;
    if (open()) { e.stopImmediatePropagation(); e.preventDefault(); close(); return; }
    const L = list(), sel = api.selected(), mine = L.find((x) => x.m.id === sel || partsOf(x).some((y) => y.m.id === sel)), others = (api.design()?.masses || []).some((x) => x.m.use === 'residential' && !x.m.wholeHome);
    if (mine || (!sel && L.length && !others)) { e.stopImmediatePropagation(); e.preventDefault(); show(mine?.m.id || null); }
  }, true);
  return { open: show, close, refresh: draw, isOpen: open };
}
