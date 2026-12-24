// The Terrace tool: point at a wall on the floor where a terrace should start, drag the wall in, and the floors from there up
// stand back. Dragged out, they reach over the floors below. The result is drawn while the wall moves, with the depth, the
// floors, the terrace and the change in floor area beside the pointer. Arrow keys change the floors; a number, Tab or a plain
// click opens the same box for typing. Nothing in the design changes before the wall is let go or Apply is pressed.
import * as THREE from 'three';
import * as P from './poly.js';
import { tr } from './i18n.js';
import { N } from './util.js';
import { massTop } from './model.js';
import { floorBase, floorIndex } from './parametric.js';
import { editableOutline, setOutline } from './curves.js';
import { pushWall, pushWallOnFloors } from './floor-range-footprint.js';

const V = (x, y, z) => new THREE.Vector3(x, z, -y), LEAST = 0.1;

/**
 * What a wall of `m` moved by `depth` metres (in is negative) from floor `from` to the top gives, without changing `m`:
 * { parts, edited, gfa, terrace, overhang } or { error }. `below`: other buildings, for a terrace on the one underneath.
 */
export function terracePlan(m, edge, from, depth, below = []) {
  if (!Number.isFinite(depth) || Math.abs(depth) < LEAST) return { parts: [m], edited: m, gfa: 0, terrace: 0, overhang: 0 };
  try {
    let parts, edited;
    if (from > 0) { let n = 0; const r = pushWallOnFloors(m, from, m.floors - 1, edge, depth, null, () => `${m.id}~${++n}`); parts = r.parts; edited = parts.find((q) => q.id === r.editedId); }
    else { const o = editableOutline(m); if (!o) throw new Error('Choose an edge on one outline without courtyards.'); edited = structuredClone(m); setOutline(edited, pushWall(o, edge, depth)); parts = [edited]; }
    const area = (s) => P.regionArea(s), gone = P.difference(m.shapes, edited.shapes), more = P.difference(edited.shapes, m.shapes);
    const under = from > 0 ? m.shapes : below.filter((q) => q.id !== m.id && Math.abs(massTop(q) - (m.base || 0)) < 0.3).flatMap((q) => q.shapes);
    const region = under.length ? P.intersect(gone, under) : [];
    return { parts, edited, gfa: (area(edited.shapes) - area(m.shapes)) * (m.floors - from), terrace: area(region), region, overhang: from > 0 || (m.base || 0) > 0.6 ? area(under.length ? P.difference(more, under) : more) : 0 };
  } catch (e) { return { error: e.message }; }
}

export function mountTerrace({ S, scene, ridersOf, requireAlt, push, say, toast, onState }) {
  let on = false, t = null, group = null, hidden = [], pinned = false, hoverKey = '';
  const box = document.createElement('div'); box.id = 'terrace-box'; box.hidden = true; box.setAttribute('role', 'group'); document.body.append(box);
  const mass = (id) => scene.masses.find((m) => m.id === id);
  const usable = () => on && S.tool === 'select' && S.preview == null && !S.scope;

  // ---- drawing
  const wipe = () => { if (group) { scene.scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); group = null; } if (hidden.length) { for (const o of hidden) o.visible = true; scene.shadows(); } hidden = []; scene.need = true; };
  function hatch() {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#ffe2ad'; g.fillRect(0, 0, 32, 32); g.strokeStyle = '#b45309'; g.lineWidth = 5; for (const k of [-32, 0, 32]) { g.beginPath(); g.moveTo(k, 32); g.lineTo(k + 32, 0); g.stroke(); }
    const q = new THREE.CanvasTexture(c); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.set(0.8, 0.8); q.colorSpace = THREE.SRGBColorSpace; return q;
  }
  const flat = (s) => { const q = new THREE.Shape(s.outer.map((p) => new THREE.Vector2(p[0], p[1]))); q.holes = (s.holes || []).map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1])))); return q; };
  function strip(m, from, shift, color, opacity) {
    const { a, b, n } = t, at = (p, z) => V(p[0] + n[0] * (shift + 0.12), p[1] + n[1] * (shift + 0.12), z), z0 = floorBase(m, from), z1 = floorBase(m, m.floors), q = [at(a, z0), at(b, z0), at(b, z1), at(a, z1)];
    const f = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([q[0], q[1], q[2], q[0], q[2], q[3]]), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthTest: false })); f.renderOrder = 18; group.add(f);
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(q), new THREE.LineBasicMaterial({ color, depthTest: false })); l.renderOrder = 19; group.add(l);
  }
  function draw() {
    wipe(); if (!t) return; const m = mass(t.id); if (!m) return; group = new THREE.Group();
    const r = t.plan, moved = Math.abs(t.depth) >= LEAST;
    if (moved && !r.error) {
      hidden = (scene.massParts?.get(m.id) || []).filter((o) => o.visible); for (const o of hidden) o.visible = false;
      for (const q of r.parts) for (const s of q.shapes) {
        const high = floorBase(q, q.floors) - (q.base || 0), geo = new THREE.ExtrudeGeometry(flat(s), { depth: high, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
        const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: q === r.edited ? 0xcfe5e1 : 0xf1efe9, roughness: 0.9 })); body.position.y = q.base || 0; body.castShadow = body.receiveShadow = true; group.add(body);
        const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: q === r.edited ? 0x0f4c4a : 0x40454f })); line.position.y = q.base || 0; group.add(line);
        const seg = []; for (let k = 1; k < q.floors; k++) for (const ring of [s.outer, ...(s.holes || [])]) ring.forEach((p, i) => { const e = ring[(i + 1) % ring.length], z = floorBase(q, k); seg.push(V(p[0], p[1], z), V(e[0], e[1], z)); });
        if (seg.length) group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: 0x40454f, transparent: true, opacity: 0.35 })));
      }
      for (const s of r.region || []) { const geo = new THREE.ShapeGeometry(flat(s)); geo.rotateX(-Math.PI / 2); const q = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: hatch(), side: THREE.DoubleSide })); q.position.y = floorBase(m, t.from) + 0.06; group.add(q); }
      // the depth as a dimension line from the old wall to the new one
      const c = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2], z = floorBase(m, t.from) + (t.depth < 0 ? 0.12 : 0), d = [c[0] + t.n[0] * t.depth, c[1] + t.n[1] * t.depth], u = [-t.n[1] * 0.7, t.n[0] * 0.7];
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([V(...c, z), V(...d, z), ...[c, d].flatMap((p) => [V(p[0] - u[0], p[1] - u[1], z), V(p[0] + u[0], p[1] + u[1], z)])]), new THREE.LineBasicMaterial({ color: 0x7c2d12, depthTest: false })); l.renderOrder = 21; group.add(l);
    }
    strip(m, t.from, t.depth, r.error ? 0xdc2626 : 0x0f766e, moved ? 0.22 : 0.4); scene.scene.add(group); if (hidden.length) scene.shadows(); scene.need = true;
  }

  // ---- the box beside the pointer
  const facts = () => {
    const r = t.plan, sq = (v) => `${N(Math.round(v), 0)} m²`, sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
    if (r.error) return `<p class="tb-err" role="alert">${say({ message: r.error })}</p>`;
    return `<dl>${r.terrace > 0.5 ? `<dt>${tr('terrace.area', 'Terrace')}</dt><dd>${sq(r.terrace)}</dd>` : ''}${r.overhang > 0.5 ? `<dt>${tr('terrace.overhang', 'Overhang')}</dt><dd>${sq(r.overhang)}</dd>` : ''}<dt>${tr('terrace.gfa', 'Floor area')}</dt><dd>${sign(Math.round(r.gfa))}${sq(Math.abs(r.gfa))}</dd></dl>`;
  };
  function place(x, y) {
    if (innerWidth < 700) { box.style.left = box.style.top = ''; return; }
    const w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${Math.max(96, Math.min(innerWidth - w - 90, x + 22))}px`; box.style.top = `${Math.max(76, Math.min(innerHeight - h - 96, y + 18))}px`;
  }
  function show() {
    const m = t && mass(t.id); if (!m) { box.hidden = true; return; }
    const count = m.floors - t.from, out = t.depth > 0; box.hidden = false; box.classList.toggle('pinned', pinned);
    if (!pinned) {
      box.innerHTML = `<dl><dt>${out ? tr('terrace.out', 'Reach out') : tr('terrace.in', 'Set back')}</dt><dd>${N(Math.abs(t.depth), 2)} m</dd><dt>${tr('terrace.floors', 'Top floors')}</dt><dd>${count} <small>(${t.from + 1}–${m.floors})</small></dd></dl>${facts()}<p class="tb-hint">${tr('terrace.keys', '↑ ↓ floors · Tab to type')}</p>`;
    } else if (!box.querySelector('#tb-depth')) {
      box.setAttribute('aria-label', tr('terrace.title', 'Terrace'));
      box.innerHTML = `<div class="tb-way" role="radiogroup" aria-label="${tr('terrace.way', 'Direction')}"><button type="button" role="radio" id="tb-in" data-way="-1">${tr('terrace.in', 'Set back')}</button><button type="button" role="radio" id="tb-out" data-way="1">${tr('terrace.out', 'Reach out')}</button></div>
        <label for="tb-depth">${tr('terrace.depth', 'Depth')}</label><span><input id="tb-depth" type="number" min="0.1" step="0.5" value="${Math.round(Math.abs(t.depth) * 100) / 100}"> m</span>
        <label for="tb-floors">${tr('terrace.floors', 'Top floors')}</label><span><input id="tb-floors" type="number" min="1" max="${m.floors}" step="1" value="${count}"> <small>${tr('terrace.of', 'of')} ${m.floors}</small></span>
        <div class="tb-facts" aria-live="polite"></div><div class="tb-do"><button type="button" id="tb-cancel">${tr('common.cancel', 'Cancel')}</button><button type="button" id="tb-apply">${tr('terrace.apply', 'Apply')}</button></div>`;
    }
    if (pinned) {
      box.querySelector('.tb-facts').innerHTML = facts(); box.querySelector('#tb-apply').disabled = !!t.plan.error || Math.abs(t.depth) < LEAST;
      for (const b of box.querySelectorAll('[data-way]')) { const mine = Number(b.dataset.way) === t.way; b.setAttribute('aria-checked', String(mine)); b.tabIndex = mine ? 0 : -1; }
    }
    place(t.x, t.y);
  }
  function update(change = {}) {
    Object.assign(t, change); const m = mass(t.id); if (!m) { end(); return; }
    t.from = Math.max(0, Math.min(m.floors - 1, t.from)); if (t.depth) t.way = Math.sign(t.depth);
    t.plan = ridersOf(m).length ? { error: 'Another building stands on this roof.' } : terracePlan(m, t.edge, t.from, t.depth, scene.masses); draw(); show();
  }
  function end() { t = null; pinned = false; box.hidden = true; box.innerHTML = ''; wipe(); hoverKey = ''; }
  function pin(first = null) {
    if (!t) return; pinned = true; box.innerHTML = ''; if (Math.abs(t.depth) < LEAST) t.depth = -2; if (first != null) t.depth = (t.way || -1) * Number(first);
    update(); const i = box.querySelector('#tb-depth'); if (first != null) i.value = first; i.focus({ preventScroll: true }); if (first == null) i.select();
  }
  function apply() {
    if (!t) return; if (t.plan.error || Math.abs(t.depth) < LEAST) { if (!pinned) { const why = t.plan.error; end(); if (why) toast(say({ message: why })); } return; }
    const m = mass(t.id), q = { edge: t.edge, from: t.from, depth: t.depth, top: m.floors - 1 }; end(); push(q.edge, q.from, q.top, q.depth); onState(); scene.host.focus();
  }

  // ---- pointer, called by the 3D view
  function hit(ev) {
    const h = scene.rayAt(ev).intersectObjects(scene.gMass.children, true).find((q) => q.object.userData.mass), m = h && mass(h.object.userData.mass), face = m && scene.wallFaceAt(h, m);
    return face ? { id: m.id, edge: face.edge, a: face.a, b: face.b, n: face.n, from: Math.max(0, Math.min(m.floors - 1, floorIndex(m, h.point.y))), p0: h.point.clone() } : null;
  }
  const control = {
    active: usable,
    hover(ev) {
      if (pinned) { scene.canvas.style.cursor = 'default'; return; }
      const h = hit(ev), key = h ? `${h.id}|${h.edge}|${h.from}` : ''; scene.canvas.style.cursor = h ? 'move' : 'default'; if (key === hoverKey) return;
      hoverKey = key; t = h && { ...h, depth: 0, way: -1, plan: { gfa: 0, terrace: 0, overhang: 0, parts: [] } }; draw();
      const m = h && mass(h.id), hint = h ? tr('terrace.hint', 'Floors {a}–{b}: drag in for a terrace, out for an overhang').replace('{a}', h.from + 1).replace('{b}', m.floors) : ''; scene.hint = hint; scene.cb.hint?.();
    },
    down(ev) {
      const h = hit(ev); if (!h) { if (pinned) end(); return false; }
      if (!requireAlt()) return false; end(); if (scene.sel !== h.id) scene.cb.select?.(h.id);
      t = { ...h, depth: 0, way: -1, x: ev.clientX, y: ev.clientY, dragging: true }; update(); box.hidden = true; return true;
    },
    drag(ev) {
      if (!t || pinned) return; const p = scene.planeHit(ev, t.p0.y); if (!p) return;
      const depth = Math.max(-60, Math.min(60, scene.sn((p.x - t.p0.x) * t.n[0] + (-p.z + t.p0.z) * t.n[1]))); t.x = ev.clientX; t.y = ev.clientY; if (depth !== t.depth) update({ depth }); else { show(); }
    },
    up(moved) { if (!t || pinned) { if (t) t.dragging = false; return; } t.dragging = false; if (!moved) pin(); else apply(); },
    /** The buildings were drawn again: put the preview back on top, or drop it when its building is gone. */
    redrawn() { hidden = []; if (t) { if (mass(t.id)) draw(); else end(); } },
  };

  addEventListener('keydown', (e) => {
    if (!t || pinned || !t.dragging) return; const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown') update({ from: t.from + (k === 'ArrowUp' ? 1 : -1) });
    else if (k === 'Tab') pin(); else if (/^[1-9]$/.test(k)) pin(k); else if (k === 'Escape') end(); else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { end(); scene.host.focus(); } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); apply(); }
    else if (e.target.dataset.way && /^Arrow/.test(e.key)) { e.preventDefault(); const o = box.querySelector(`[data-way="${-t.way}"]`); o.click(); o.focus(); }
  });
  box.addEventListener('input', () => { const d = Number(box.querySelector('#tb-depth').value), f = Math.round(Number(box.querySelector('#tb-floors').value)), m = mass(t?.id); if (!m) return; update({ depth: (t.way || -1) * Math.min(60, Math.abs(d) || 0), ...(f >= 1 && f <= m.floors ? { from: m.floors - f } : {}) }); });
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !t) return; if (b.id === 'tb-apply') apply(); else if (b.id === 'tb-cancel') { end(); scene.host.focus(); } else if (b.dataset.way) { t.way = Number(b.dataset.way); update({ depth: t.way * Math.abs(t.depth) }); } });

  return {
    isOn: () => on, state: () => t && { id: t.id, edge: t.edge, from: t.from, depth: t.depth, pinned, plan: t.plan },
    set(v) { on = !!v; end(); scene.setTerrace(on ? control : null); }, escape() { if (t && pinned) { end(); return true; } return false; },
  };
}
