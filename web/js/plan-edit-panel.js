// The 2D floor plan where homes are changed by hand: tap a home, then drag its walls, join, split, retype or lock it.
// plan-edits.js works everything out; this file only draws the floor and reads the pointer and the keyboard.
import * as P from './poly.js';
import { H, N } from './util.js';
import { tr, tx, ltr } from './i18n.js';
import { UNIT_TYPES } from './model.js';
import { floorKit } from './plan-geometry.js';
import { innerRegion } from './parametric.js';
import { editPlan, homesOf, wallsOf, wallRange, snapWall, sameFloors, typesFor, whyNot, reasonText, isEdited, hasEdits, editIssues } from './plan-edits.js';

const label = (k) => tx('unittype', UNIT_TYPES.find((t) => t.key === k)?.label || k), tint = (k) => UNIT_TYPES.find((t) => t.key === k)?.css || '#d5dae1';
const ROOMS = { living: 'Living', bedroom: 'Bedroom', bath: 'Bath', kitchen: 'Kitchen', hall: 'Hall' }, roomName = (r) => (ROOMS[r.kind] ? tx('planedit.room', ROOMS[r.kind]) : '');
const say = (r) => reasonText(r.t ? { ...r, t: label(r.t) } : r);
const m2 = (v) => tr('planedit.m2', '{n} m²', { n: N(v, 1) });
const pathOf = (R) => (R || []).map((s) => [s.outer, ...(s.holes || [])].map((r) => `M${r.map((p) => `${p[0].toFixed(3)},${(-p[1]).toFixed(3)}`).join('L')}Z`).join('')).join('');
const HANDLE = 44;                                                     // px: at least a fingertip, whatever the zoom

const CSS = `
#plan-edit{position:fixed;inset:0;z-index:1700;background:var(--panel,#fff);color:var(--text,#1c2026);display:flex;flex-direction:column;font:13px/1.45 var(--font,system-ui)}
#plan-edit:focus{outline:none}#plan-edit *{box-sizing:border-box}
#plan-edit button,#plan-edit select,#plan-edit input{font:inherit;min-height:36px;border:1px solid var(--line,#dfe3e9);border-radius:8px;background:var(--panel,#fff);color:inherit;padding:5px 11px}
#plan-edit select{width:auto;max-width:60vw}#plan-edit button{cursor:pointer;font-weight:600}#plan-edit button:disabled{opacity:.45;cursor:default}
#plan-edit button.on{background:#2f6fed;border-color:#2f6fed;color:#fff}
#plan-edit :focus-visible{outline:2px solid #2f6fed;outline-offset:2px}#plan-edit svg :focus-visible{outline:none;stroke:#2f6fed;stroke-width:3px;vector-effect:non-scaling-stroke}
.pe-h{display:flex;gap:8px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line,#dfe3e9);flex-wrap:wrap}.pe-h b{font-size:15px;margin-inline-end:6px}
.pe-h .x{margin-inline-start:auto}
.pe-b{flex:1;min-height:0;display:flex}
.pe-v{flex:1;min-width:0;position:relative;background:#f4f5f7;overflow:hidden}.pe-v svg{position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block;user-select:none;-webkit-user-select:none}
.pe-z{position:absolute;inset-inline-end:10px;top:10px;display:flex;flex-direction:column;gap:6px}#plan-edit .pe-z button{width:40px;height:40px;padding:0;font-size:18px}
.pe-s{width:330px;border-inline-start:1px solid var(--line,#dfe3e9);padding:12px 14px;overflow:auto;display:flex;flex-direction:column;gap:10px}
.pe-s h3{margin:0;font-size:14px}.pe-r{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.pe-m{color:var(--muted,#6b7380)}
.pe-msg{min-height:0;border-radius:8px;padding:8px 10px;background:#fbf1dc}.pe-msg:empty{display:none}.pe-msg.good{background:#e3f5ea}
.pe-t{border-top:1px solid var(--line,#dfe3e9);padding-top:8px}
#plan-edit svg text{pointer-events:none;text-anchor:middle;fill:#1c2026}
#plan-edit .home{cursor:pointer}#plan-edit .hd{cursor:grab}#plan-edit .hd:focus{outline:none}#plan-edit .hd:focus .dot{stroke:#0b2f7a;stroke-width:5}
@media (max-width:760px){#plan-edit button,#plan-edit select{min-height:40px}.pe-h{padding:6px 10px}.pe-h b{width:calc(100% - 60px)}.pe-h .x{order:-1;margin-inline-start:0}.pe-h b{order:-2}.pe-b{flex-direction:column}.pe-s{width:100%;border-inline-start:0;border-top:1px solid var(--line,#dfe3e9);height:47%;padding:10px 12px}}
`;

/**
 * api: { design() → D, project() → project, start() → { massId, floor }, ready() → bool, apply(massId, planEdits), free(massId),
 *        undo(), redo(), can() → { undo, redo }, totals() → text }
 */
export function setupPlanEdit(api) {
  let el = null, massId = null, k = 0, sel = null, wall = null, range = null, by = 0, snap = null, all = true, view = null, drag = null, fingers = new Map(), watch = null, outline = '', msg = '', good = false, back = null;
  const $ = (q) => el.querySelector(q), X = () => api.design()?.masses.find((x) => x.m.id === massId) || null;
  const usable = () => (api.design()?.masses || []).filter((x) => x.floorData.some((f) => !whyNot(x, f.k)));
  const tell = (text, ok = false) => { msg = text; good = ok; };

  function open(at = api.start()) {
    const D = api.design(), xs = usable(), any = (D?.masses || []).filter((x) => x.floorData.some((f) => f.use === 'residential'));
    const x = any.find((q) => q.m.id === at?.massId) || xs[0] || any[0];
    if (!x) return tr('planedit.none', 'There is no floor with homes to edit yet.');
    if (!el) build();
    back = document.activeElement; massId = x.m.id;
    k = at?.floor != null && !whyNot(x, at.floor) ? at.floor : Math.max(0, x.floorData.map((f) => f.k).filter((f) => !whyNot(x, f)).sort((a, b) => sameFloors(x, b).length - sameFloors(x, a).length || a - b)[0] ?? 0);
    sel = wall = view = null; all = true; tell('');
    el.hidden = false; el.style.display = 'flex'; draw(); $('.x').focus();
    return null;
  }
  function close() { if (!el || el.hidden) return; el.hidden = true; el.style.display = 'none'; back?.focus?.(); }
  function build() {
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    el = document.createElement('div'); el.id = 'plan-edit'; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.append(el);
    // the design behind the editor is gone, for example because new options are being shown: close instead of failing
    for (const ev of ['pointerdown', 'click', 'keydown', 'change']) el.addEventListener(ev, (e) => { if (!X() && !el.hidden) { e.stopPropagation(); close(); } }, true);
    el.addEventListener('keydown', keys);
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-pe]'); if (b) act(b.dataset.pe, b.dataset); });
    el.addEventListener('change', (e) => {
      if (e.target.id === 'peMass') { massId = e.target.value; const x = X(); if (whyNot(x, k)) k = x.floorData.find((f) => !whyNot(x, f.k))?.k ?? 0; sel = wall = view = null; tell(''); draw(); }
      if (e.target.id === 'peFloor') { k = Number(e.target.value); sel = wall = null; tell(''); draw(); }
    });
    watch = new ResizeObserver(() => { if (!el.hidden) sized(); });
  }

  /** The drawing keeps its place and scale when the space for it changes; a floor shown whole is shown whole again. */
  function sized() {
    const r = $('.pe-v')?.getBoundingClientRect(); if (!r?.width || !r.height || !view || (Math.abs(r.width - view.px) < 1 && Math.abs(r.height - view.py) < 1)) return;
    if (view.whole) view = null; else { const s = view.w / view.px, x = view.x + view.w / 2, y = view.y + view.h / 2; view = { w: r.width * s, h: r.height * s, px: r.width, py: r.height }; view.x = x - view.w / 2; view.y = y - view.h / 2; }
    paint();
  }

  // ---------------------------------------------------------------- what the buttons do
  function act(what, d) {
    const x = X(), project = api.project();
    if (what === 'close') return close();
    if (readOnly() && !['in', 'out', 'fit'].includes(what)) return;
    if (what === 'mix' || what === 'change') { if (what === 'change') close(); return api[what](draw); }
    if (what === 'undo' || what === 'redo') { api[what](); wall = null; tell(''); if (!X()) return close(); if (k >= X().m.floors) k = X().m.floors - 1; return draw(); }
    if (what === 'in' || what === 'out') return zoom(what === 'in' ? 1.35 : 1 / 1.35);
    if (what === 'fit') { view = null; return paint(); }
    if (what === 'all') { all = d.v === '1'; return side(); }
    if (what === 'free') { api.free(massId); tell(''); return draw(); }
    if (what === 'step') return nudge(Number(d.v));
    if (what === 'cancel') { wall = null; tell(''); return draw(); }
    if (what === 'set') return setWall();
    const action = what === 'merge' ? { do: 'merge', a: sel, b: Number(d.v) } : what === 'type' ? { do: 'type', a: sel, type: d.v } : what === 'lock' ? { do: 'lock', a: sel, on: d.v === '1' } : { do: what, a: sel };
    if (['merge', 'split', 'type', 'lock', 'again', 'reset'].includes(what)) run(x, project, action);
  }
  const done = { wall: () => tr('planedit.did_wall', 'Wall moved.'), merge: () => tr('planedit.did_merge', 'Homes joined.'), split: () => tr('planedit.did_split', 'Home split in two.'), type: () => tr('planedit.did_type', 'Type changed.'),
    lock: (a) => (a.on ? tr('planedit.did_lock', 'Home locked. It stays when the floor is planned again.') : tr('planedit.did_unlock', 'Home unlocked.')), again: () => tr('planedit.did_again', 'The unlocked homes are planned again.'), reset: () => tr('planedit.did_reset', 'Back to the automatic plan.') };
  function run(x, project, action) {
    if (!api.ready()) return;
    const r = editPlan(x, k, project, action, { all });
    wall = null;
    if (!r.ok) { tell(say(r.reason)); return draw(); }
    api.apply(massId, r.planEdits);
    const ids = homesOf(X(), k).map((h) => h.id); if (!ids.includes(sel)) sel = r.homes[0]?.id ?? null;
    tell([done[action.do](action), r.homes.length && action.do !== 'lock' ? r.homes.map((h) => tr('planedit.home_now', 'Home {n}: {t}, {a}.', { n: h.id, t: label(h.type), a: m2(h.area) })).join(' ') : '', r.floors.length > 1 ? tr('planedit.on_floors', 'Done on {n} floors.', { n: r.floors.length }) : ''].filter(Boolean).join(' '), true);
    draw();
  }
  const setWall = () => { if (wall && Math.abs(by) > 0.004) run(X(), api.project(), { do: 'wall', wall, by }); else { wall = null; draw(); } };
  const sameWall = (a, b) => a && b && a.a === b.a && a.b === b.b && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 0.01;
  function take(w) { if (!sameWall(w, wall)) { wall = w; range = wallRange(X(), k, w, api.project()); by = 0; snap = null; tell(range.max - range.min < 0.05 ? say(range.why.max || range.why.min) : ''); } }
  function moveTo(v, free) { const s = snapWall(range, v, free); by = s.by; snap = s.snap; tell(s.stop ? say(s.stop) : ''); }
  function nudge(d) { moveTo(by + d, true); paint(); side(); }

  function keys(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (wall) { wall = null; tell(''); draw(); } else close(); return; }
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) { e.preventDefault(); e.stopPropagation(); return act(key === 'y' || e.shiftKey ? 'redo' : 'undo', {}); }
    if (e.key === 'Tab') { const f = [...el.querySelectorAll('button:not(:disabled),select,[tabindex="0"]')].filter((n) => n.getClientRects().length), first = f[0], last = f.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } return; }
    const g = e.target.closest?.('[data-wall],[data-home]');
    if (g?.dataset.wall != null) {
      const w = handles()[Number(g.dataset.wall)]; if (!w) return;
      const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (dir) { e.preventDefault(); take(w); const s = dir[0] * w.n[0] + dir[1] * w.n[1]; if (Math.abs(s) > 0.3) { nudge(Math.sign(s) * (e.shiftKey ? 0.5 : 0.1)); el.querySelector(`[data-wall="${g.dataset.wall}"]`)?.focus(); } }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (sameWall(w, wall)) setWall(); else { take(w); draw(); } }
    } else if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(Number(g.dataset.home)); el.querySelector(`[data-home="${sel}"]`)?.focus(); }
    e.stopPropagation();
  }
  function pick(id) { sel = sel === id && !wall ? null : id; wall = null; tell(''); draw(); if (sel != null) { near(sel); paint(); } }
  /** On a small screen a tapped home is brought close enough for its two walls to be told apart. */
  function near(id) {
    const h = homesOf(X(), k).find((q) => q.id === id), px = scale(); if (!h || !view) return;
    const b = P.bbox(P.regionPts(h.shape)), w = Math.max(b.w, b.h) * px, least = Math.min(b.w, b.h) * px; if (least > 100) return;
    const r = $('.pe-v').getBoundingClientRect(), f = Math.min(120 / least, 0.8 * Math.min(r.width, r.height) / w); if (f <= 1.05) return;
    view.whole = false; view.w /= f; view.h /= f; view.x = (b.x0 + b.x1) / 2 - view.w / 2; view.y = -(b.y0 + b.y1) / 2 - view.h / 2;
  }

  // ---------------------------------------------------------------- drawing
  const scale = () => { const r = $('.pe-v').getBoundingClientRect(); return Math.min(r.width / view.w, r.height / view.h); };
  const readOnly = () => document.body.classList.contains('view-only');
  const handles = () => (sel == null || readOnly() ? [] : wallsOf(X(), k).filter((w) => w.a === sel || w.b === sel));
  /** Redrawing keeps the keyboard where it was: on the same home, wall or button, else on the panel itself. */
  function hold(fn) {
    if (!X()) return close();
    const a = document.activeElement, mine = el.contains(a), d = mine ? a.dataset || {} : {}, was = d.wall != null ? `[data-wall="${d.wall}"]` : d.home != null ? `[data-home="${d.home}"]` : d.pe ? `[data-pe="${d.pe}"]${d.v != null ? `[data-v="${d.v}"]` : ''}` : a?.id && mine ? `#${a.id}` : null;
    fn();
    if ((mine || a === document.body) && !el.contains(document.activeElement)) { const n = was && el.querySelector(was); (n && !n.disabled ? n : el).focus({ preventScroll: true }); }
  }
  const draw = () => hold(redraw), paint = () => hold(repaint), side = () => hold(reside);
  function redraw() {
    const ring = JSON.stringify(X().m.shapes); if (ring !== outline) { outline = ring; view = null; }       // another building or outline is shown whole
    const D = api.design(), x = X(), xs = (D.masses || []).filter((q) => q.floorData.some((f) => f.use === 'residential')), can = api.can();
    el.setAttribute('aria-label', tr('planedit.title', 'Edit floor plan'));
    el.innerHTML = `<div class="pe-h"><b>${H(tr('plans.view', 'Floor plan'))}</b>
      ${xs.length > 1 ? `<select id="peMass" aria-label="${H(tr('planedit.building', 'Building'))}">${xs.map((q) => `<option value="${H(q.m.id)}" ${q === x ? 'selected' : ''}>${H(q.m.name || tr('planedit.building', 'Building'))}</option>`).join('')}</select>` : ''}
      <select id="peFloor" aria-label="${H(tr('planedit.floor', 'Floor'))}">${x.floorData.filter((f) => f.use === 'residential').map((f) => `<option value="${f.k}" ${f.k === k ? 'selected' : ''}>${H(tr('planedit.level', 'Level {n}', { n: f.k }))}${hasEdits(x.m, f.k) ? ' ✎' : ''}</option>`).join('')}</select>
      <button type="button" data-pe="undo" ${can.undo ? '' : 'disabled'}>${H(tr('planedit.undo', 'Undo'))}</button><button type="button" data-pe="redo" ${can.redo ? '' : 'disabled'}>${H(tr('planedit.redo', 'Redo'))}</button>
      ${api.mix ? `<button type="button" data-pe="mix">${H(tr('mix.title', 'Mix of homes'))}</button><button type="button" data-pe="change">${H(tr('plans.change', 'Change: towers and best fit'))}</button>` : ''}
      <button type="button" class="x" data-pe="close">${H(tr('common.close', 'Close'))}</button></div>
      <div class="pe-b"><div class="pe-v"><svg role="group" aria-label="${H(tr('planedit.plan', 'Floor plan'))}"></svg><div class="pe-z"><button type="button" data-pe="in" aria-label="${H(tr('planedit.zoom_in', 'Zoom in'))}">+</button><button type="button" data-pe="out" aria-label="${H(tr('planedit.zoom_out', 'Zoom out'))}">−</button><button type="button" data-pe="fit" aria-label="${H(tr('planedit.zoom_fit', 'Show the whole floor'))}">⤢</button></div></div><div class="pe-s"></div></div>`;
    const svg = $('svg');
    svg.addEventListener('pointerdown', down); svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, world(e)); }, { passive: false });
    reside(); if (view) sized(); repaint(); watch.disconnect(); watch.observe($('.pe-v'));
  }
  function fit() {
    const b = P.bbox(P.regionPts(X().m.shapes)), r = $('.pe-v').getBoundingClientRect(), pad = 1.12, w = b.w * pad, h = b.h * pad, s = Math.max(w / Math.max(1, r.width), h / Math.max(1, r.height));
    view = { w: r.width * s, h: r.height * s, px: r.width, py: r.height, whole: true }; view.x = (b.x0 + b.x1) / 2 - view.w / 2; view.y = -(b.y0 + b.y1) / 2 - view.h / 2;
  }
  function repaint() {
    const svg = $('svg'), x = X(); if (!svg || !x) return; if (!view) fit();
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    const L = x.floorData[k].layout, bar = whyNot(x, k), px = 1 / scale(), F = x.m.details ? innerRegion(x.m) : x.m.shapes; let s = '';
    const text = (p, t, size, extra = '') => `<text x="${p[0]}" y="${-p[1]}" font-size="${size * px}" ${extra}>${H(t)}</text>`;
    s += `<path d="${pathOf(F)}" fill="#fff" stroke="#39404a" stroke-width="${2 * px}"/><path d="${pathOf(L.corridor)}" fill="#e6e8ec"/><path d="${pathOf(L.cores)}" fill="#7a828f"/>`;
    if (!bar) {
      const homes = homesOf(x, k), now = wall && Math.abs(by) > 0.004 ? range.at(by) : null, kit = floorKit(x, k, api.project());
      for (const h of homes) {
        const v = now && [now.a, now.b].find((q) => q.id === h.id), shape = v ? v.shape : h.shape, type = v ? v.type : h.type;
        s += `<path class="home" data-home="${h.id}" tabindex="0" role="button" aria-pressed="${h.id === sel}" aria-label="${H(tr('planedit.home_label', 'Home {n}, {t}, {a}', { n: h.id, t: label(type), a: m2(v ? v.area : h.area) }))}" d="${pathOf(shape)}" fill="${tint(type)}" fill-opacity="${h.id === sel || v ? 0.75 : 0.4}" stroke="${h.id === sel || v ? '#2f6fed' : '#59616d'}" stroke-width="${(h.id === sel || v ? 3 : 1.2) * px}"/>`;
      }
      const quiet = now ? new Set([wall.a, wall.b]) : new Set(), covered = now ? P.union(now.a.shape, now.b.shape) : [];
      const less = (R) => (covered.length ? P.difference(R, P.offset(covered, 0.05)) : R);
      s += `<g pointer-events="none"><path d="${pathOf([...less(kit.walls.party), ...less(kit.walls.partition)])}" fill="#59616d" fill-opacity=".8"/><path d="${pathOf([...kit.walls.external, ...kit.walls.core])}" fill="#39404a"/>`;
      for (const w of kit.windows) s += `<line x1="${w.a[0]}" y1="${-w.a[1]}" x2="${w.b[0]}" y2="${-w.b[1]}" stroke="#4d9bd6" stroke-width="${2.5 * px}"/>`;
      for (const d of kit.doors) if (d.kind === 'entrance' && !covered.some((c) => P.inShape([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], c) || P.ringDist(d.a, c.outer) < 0.2)) s += `<line x1="${d.a[0]}" y1="${-d.a[1]}" x2="${d.b[0]}" y2="${-d.b[1]}" stroke="#c2542f" stroke-width="${4 * px}"/>`;
      const marks = [];                                    // where the home labels stand: room names keep clear of them
      for (const h of homes) {
        const v = now && [now.a, now.b].find((q) => q.id === h.id), shape = v ? v.shape : h.shape, b = P.bbox(P.regionPts(shape)), c = P.regionCentroid(shape), wide = b.w / px, size = wide > 84 ? 12 : wide > 46 ? 10 : 9;
        const at = P.inRegion(c, shape) ? c : shape[0].outer.reduce((t, p) => [t[0] + p[0] / shape[0].outer.length, t[1] + p[1] / shape[0].outer.length], [0, 0]), first = `${h.locked ? '🔒 ' : ''}${h.id}${wide > 70 ? ` · ${label(v ? v.type : h.type)}` : ''}`, halo = `font-weight="700" stroke="#fff" stroke-width="${3 * px}" paint-order="stroke" stroke-linejoin="round"`; marks.push([at[0], at[1] + (scale() > 13 ? 7 * px : 0)]);
        s += text([at[0], at[1] + (scale() > 13 ? 14 * px : 0)], first, size, halo); if (wide > 40) s += text([at[0], at[1] + (scale() > 13 ? 14 * px : 0) - (size + 3) * px], m2(v ? v.area : h.area), size, halo);
      }
      for (const h of kit.homes) if (!quiet.has(h.u.id)) for (const r of h.rooms) { const b = P.bbox(P.regionPts(r.shape)); if (b.w / px > 62 && b.h / px > 26 && scale() > 13 && !marks.some((q) => Math.abs(q[0] - P.regionCentroid(r.shape)[0]) < 70 * px && Math.abs(q[1] - P.regionCentroid(r.shape)[1]) < 24 * px)) s += text(P.regionCentroid(r.shape), roomName(r), 9.5, 'fill-opacity=".7"'); }
      if (snap?.kind === 'wall') { const c = [(wall.p[0] + wall.q[0]) / 2 + wall.n[0] * by, (wall.p[1] + wall.q[1]) / 2 + wall.n[1] * by], d = [-wall.n[1] * 200, wall.n[0] * 200]; s += `<line x1="${c[0] - d[0]}" y1="${-(c[1] - d[1])}" x2="${c[0] + d[0]}" y2="${-(c[1] + d[1])}" stroke="#d6338f" stroke-width="${1.5 * px}" stroke-dasharray="${6 * px} ${5 * px}"/>`; }
      s += '</g>';
      handles().forEach((w, i) => {
        const on = sameWall(w, wall), o = on ? by : 0, low = w.p[1] - w.q[1] < -0.01 || (Math.abs(w.p[1] - w.q[1]) <= 0.01 && w.p[0] > w.q[0]), f = w.len / px > 120 ? (low ? 0.2 : 0.8) : 0.5, c = [w.p[0] + (w.q[0] - w.p[0]) * f + w.n[0] * o, w.p[1] + (w.q[1] - w.p[1]) * f + w.n[1] * o],   // near one end, clear of the home's label
          a = Math.atan2(-w.n[1], w.n[0]) * 180 / Math.PI, r = HANDLE / 2 * px;
        s += `<g class="hd" data-wall="${i}" tabindex="0" role="slider" aria-valuemin="${on ? range.min.toFixed(1) : 0}" aria-valuemax="${on ? range.max.toFixed(1) : 0}" aria-valuenow="${o.toFixed(1)}" aria-label="${H(tr('planedit.wall_label', 'Wall between home {a} and home {b}', { a: w.a, b: w.b }))}" ${w.fixed ? 'opacity=".45"' : ''}><circle class="hit" cx="${c[0]}" cy="${-c[1]}" r="${r}" fill="#2f6fed" fill-opacity=".14"/><circle class="dot" cx="${c[0]}" cy="${-c[1]}" r="${12 * px}" fill="#2f6fed" stroke="#fff" stroke-width="${2 * px}"/><path transform="translate(${c[0]} ${-c[1]}) rotate(${a}) scale(${px})" d="M-3,-4L-7,0L-3,4M3,-4L7,0L3,4" fill="none" stroke="#fff" stroke-width="2"/></g>`;
      });
    }
    svg.innerHTML = s;
  }
  function reside() {
    const x = X(), box = $('.pe-s'), bar = whyNot(x, k); if (!box) return; let h = '';
    const issues = editIssues(api.design()).filter((i) => i.massId === massId && i.floors.includes(k)), L = x.floorData[k].layout;
    if (issues.length) h += `<div class="pe-msg" data-issue>${H(issueText(issues[0], false))}</div>`;
    if (bar) box.innerHTML = `${h}<div>${H(say(bar))}</div>${bar.code === 'fixed' ? `<div class="pe-m">${H(tr('planedit.free_note', 'Changing this gives the building a new floor plan, so its homes and figures change. Undo takes it back.'))}</div><div><button type="button" data-pe="free">${H(tr('planedit.free', 'Plan it freely instead'))}</button></div>` : ''}`;
    else {
      const homes = homesOf(x, k), me = homes.find((q) => q.id === sel), same = sameFloors(x, k), now = wall && range.at(by);
      h += `<div class="pe-msg ${good ? 'good' : ''}" role="status" aria-live="polite">${H(msg)}</div>`;
      if (wall && now) {
        h += `<h3>${H(tr('planedit.wall_label', 'Wall between home {a} and home {b}', { a: wall.a, b: wall.b }))}</h3><div class="pe-r"><button type="button" data-pe="step" data-v="-0.1" aria-label="${H(tr('planedit.less', '0.1 m back'))}">−</button><b id="peBy">${ltr(`${by > 0.004 ? '+' : ''}${N(by, 2)}`)} ${H(tr('planedit.m', 'm'))}</b><button type="button" data-pe="step" data-v="0.1" aria-label="${H(tr('planedit.more', '0.1 m on'))}">+</button><button type="button" class="on" data-pe="set">${H(tr('planedit.set', 'Set wall'))}</button><button type="button" data-pe="cancel">${H(tr('common.cancel', 'Cancel'))}</button></div>
          <div id="peLive">${[now.a, now.b].map((q) => `<div>${H(tr('planedit.home_now', 'Home {n}: {t}, {a}.', { n: q.id, t: label(q.type), a: m2(q.area) }))}</div>`).join('')}</div>${snap ? `<div class="pe-m">${H(snap.kind === 'wall' ? tr('planedit.snap_wall', 'In line with another wall') : tr('planedit.snap_size', 'Home {n} at the size you asked for {t}', { n: snap.id, t: label(snap.type) }))}</div>` : ''}`;
      } else if (me) {
        const opts = typesFor(x, k, sel, api.project()), next = [...new Set(wallsOf(x, k).filter((w) => w.a === sel || w.b === sel).map((w) => (w.a === sel ? w.b : w.a)))];
        h += `<h3>${H(tr('planedit.home_label', 'Home {n}, {t}, {a}', { n: me.id, t: label(me.type), a: m2(me.area) }))}</h3><div class="pe-m">${H(me.locked ? tr('planedit.is_locked', 'Locked: it stays when the floor is planned again.') : tr('planedit.drag', 'Drag a blue handle to move a wall, or use the arrow keys on it.'))}</div>
          <div><div class="pe-m">${H(tr('planedit.type', 'Type'))}</div><div class="pe-r">${opts.map((o) => `<button type="button" data-pe="type" data-v="${H(o.type)}" class="${o.type === me.type ? 'on' : ''}" aria-pressed="${o.type === me.type}" ${o.reason ? 'style="opacity:.55"' : ''}>${H(label(o.type))}</button>`).join('')}</div></div>
          <div class="pe-r">${next.map((n) => `<button type="button" data-pe="merge" data-v="${n}">${H(tr('planedit.join', 'Join with home {n}', { n }))}</button>`).join('')}<button type="button" data-pe="split">${H(tr('planedit.split', 'Split in two'))}</button><button type="button" data-pe="lock" data-v="${me.locked ? 0 : 1}" aria-pressed="${me.locked}">${H(me.locked ? tr('planedit.unlock', 'Unlock') : tr('planedit.lock', 'Lock'))}</button></div>`;
      } else h += `<div>${H(tr('plans.hint', 'Tap a home to see its rooms and to change it. Zoom in to read the room names.'))}</div>`;
      h += `<div class="pe-t"><div class="pe-m">${H(tr('planedit.where', 'Changes apply to'))}</div><div class="pe-r"><button type="button" data-pe="all" data-v="0" class="${all && same.length > 1 ? '' : 'on'}" aria-pressed="${!(all && same.length > 1)}">${H(tr('planedit.one', 'This floor'))}</button>${same.length > 1 ? `<button type="button" data-pe="all" data-v="1" class="${all ? 'on' : ''}" aria-pressed="${all}">${H(tr('planedit.same', 'All {n} floors like it', { n: same.length }))}</button>` : ''}</div></div>
        ${isEdited(L) || issues.length ? `<div class="pe-r"><button type="button" data-pe="again" ${homes.some((q) => q.edited && !q.locked) ? '' : 'disabled'}>${H(tr('planedit.again', 'Plan unlocked homes again'))}</button><button type="button" data-pe="reset">${H(tr('planedit.reset', 'Back to automatic'))}</button></div>` : ''}
        <div class="pe-t pe-m" id="peTotals">${H(tr('planedit.floor_sum', 'This floor: {n} homes, together {a} with their walls.', { n: homes.length, a: m2(L.nia) }))} ${H(api.totals())}</div>`;
      box.innerHTML = h;
    }
  }

  // ---------------------------------------------------------------- pointer
  const world = (e) => { const r = $('svg').getBoundingClientRect(), s = scale(), ox = (r.width - view.w * s) / 2, oy = (r.height - view.h * s) / 2; return [view.x + (e.clientX - r.left - ox) / s, -(view.y + (e.clientY - r.top - oy) / s)]; };
  function zoom(f, at = [view.x + view.w / 2, -(view.y + view.h / 2)]) {
    const b = P.bbox(P.regionPts(X().m.shapes)), w = Math.max(6, Math.min(3 * Math.max(b.w, b.h, view.w / 3 > b.w * 2 ? 0 : b.w), view.w / f)), g = view.w / w;
    view.x = at[0] - (at[0] - view.x) / g; view.y = -at[1] - (-at[1] - view.y) / g; view.w /= g; view.h /= g; view.whole = false; paint();
  }
  function down(e) {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const svg = $('svg'); try { svg.setPointerCapture(e.pointerId); } catch { /* a scripted pointer */ }
    if (fingers.size === 2) { const [a, b] = [...fingers.values()]; if (drag?.kind === 'wall') { wall = null; } drag = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; return; }
    const g = e.target.closest('[data-wall]'), h = e.target.closest('[data-home]');
    if (g) { const w = handles()[Number(g.dataset.wall)], was = sameWall(w, wall) ? by : 0; take(w); drag = { kind: 'wall', from: world(e), was, at: [e.clientX, e.clientY], moved: false }; paint(); side(); } else drag = { kind: 'pan', at: [e.clientX, e.clientY], x: view.x, y: view.y, home: h ? Number(h.dataset.home) : null, moved: false };
  }
  function move(e) {
    if (!drag || !fingers.has(e.pointerId)) return; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (drag.kind === 'pinch') { const [a, b] = [...fingers.values()]; if (!b) return; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(d / (drag.d || d), world({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 })); drag.d = d; return; }
    if (!drag.moved && Math.hypot(e.clientX - drag.at[0], e.clientY - drag.at[1]) < 5) return; drag.moved = true;
    if (drag.kind === 'wall' && wall) { const p = world(e); moveTo(drag.was + (p[0] - drag.from[0]) * wall.n[0] + (p[1] - drag.from[1]) * wall.n[1], e.altKey); paint(); side(); } else if (drag.kind === 'pan') { const s = scale(); view.whole = false; view.x = drag.x - (e.clientX - drag.at[0]) / s; view.y = drag.y - (e.clientY - drag.at[1]) / s; paint(); }
  }
  function up(e) {
    fingers.delete(e.pointerId); const d = drag; if (d?.kind === 'pinch') { if (!fingers.size) { drag = null; draw(); } return; } drag = null; if (!d) return;
    if (e.type === 'pointercancel') { wall = null; return draw(); }
    if (d.kind === 'wall') { if (d.moved) { const stop = msg; if (Math.abs(by) > 0.004) setWall(); else { wall = null; tell(stop); draw(); } } else side(); } else if (!d.moved) { if (d.home != null) pick(d.home); else if (sel != null) { sel = wall = null; tell(''); draw(); } }
  }
  return { open, close, isOpen: () => !!el && !el.hidden, refresh: () => { if (el && !el.hidden) { if (X()) draw(); else close(); } } };
}
/** What the user is told about floors that went back to the automatic plan. */
export function issueText(i, named = true) {
  const f = i.floors.length > 1 ? tr('planedit.levels', 'Levels {a}', { a: i.floors.join(', ') }) : tr('planedit.level', 'Level {n}', { n: i.floors[0] });
  return tr('planedit.issue', '{where}: the changes made by hand no longer fit, because {why}. The automatic plan is used.', { where: named ? `${i.name}, ${f}` : f, why: say(i.reason) });
}
/** Tells once about each floor whose edits stopped fitting. Returns the texts that are new since the last call. */
export function issueWatch() {
  let seen = new Set(), of = null;
  return (D, id) => { const list = editIssues(D).map((i) => issueText(i)), fresh = of === id ? list.filter((t) => !seen.has(t)) : list; seen = new Set(list); of = id; return fresh; };
}
