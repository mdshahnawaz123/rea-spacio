// Revit → REA Spacio: changes made in Revit to elements REA for Revit built (a facade wall moved, a level moved),
// offered here to accept (they become the design, and Revit adopts them on the next update) or to undo
// (Revit puts back REA's version). Nothing changes in either app until the user decides.
import * as P from './poly.js';
import { floorBase, storeyHeight } from './parametric.js';

export const MIN_STOREY_HEIGHT = 2.4;      // m: the lowest floor-to-floor height REA Spacio accepts from Revit
const MATCH_TOL = 0.02;                    // m: the edge in REA Spacio must still be where Revit's change started from
const r3 = (v) => Math.round(v * 1000) / 1000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The facade edges in the order revit-handoff.js numbers them (W1, W2, …): outer rings CCW, courtyards CW, edges ≥ 5 cm. */
export function facadeEdges(shapes) {
  const out = [];
  let idx = 0;
  (shapes || []).forEach((s, si) => {
    const rings = [[-1, s.outer], ...(s.holes || []).map((h, hi) => [hi, h])];
    for (const [hi, raw] of rings) {
      const norm = hi < 0 ? P.ccw(raw) : P.cw(raw);
      const reversed = hi < 0 ? area(raw) < 0 : area(raw) > 0;   // P.ccw / P.cw reversed the stored ring
      for (let i = 0; i < norm.length; i++) {
        const a = norm[i], b = norm[(i + 1) % norm.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue;
        out.push({ id: `W${++idx}`, shape: si, hole: hi, index: i, reversed, ring: norm, a, b });
      }
    }
  });
  return out;
}

function intersect(p1, p2, q1, q2) {
  const d1x = p2[0] - p1[0], d1y = p2[1] - p1[1], d2x = q2[0] - q1[0], d2y = q2[1] - q1[1];
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q1[0] - p1[0]) * d2y - (q1[1] - p1[1]) * d2x) / den;
  return [p1[0] + t * d1x, p1[1] + t * d1y];
}

const near = (p, q, tol = MATCH_TOL) => Array.isArray(p) && Array.isArray(q) && Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;

/**
 * Moves one facade edge of a building outline onto the line Revit reports (the wall's new outer face).
 * The two neighbouring edges keep their direction and are extended or shortened to meet it, as Revit's wall joins did.
 * Returns new shapes (the input is not changed); throws a plain-language Error when it cannot be applied.
 */
export function moveFacadeEdge(shapes, change) {
  const e = facadeEdges(shapes).find((x) => x.id === change.wall_id);
  if (!e) throw new Error(`Facade wall ${change.wall_id} is no longer in this building.`);
  const sameDir = near(e.a, change.old_outer_start) && near(e.b, change.old_outer_end);
  if (!sameDir) throw new Error('This facade has changed in ArchiTwin Concept since Revit received it. Send the design to Revit again, then make the change there.');
  const ring = e.ring.map((p) => [p[0], p[1]]);
  const n = ring.length;
  const i = e.index, j = (i + 1) % n;
  const prevA = ring[(i - 1 + n) % n], nextB = ring[(j + 1) % n];
  const ns = change.new_outer_start, ne = change.new_outer_end;
  const a2 = intersect(prevA, ring[i], ns, ne);
  const b2 = intersect(ring[j], nextB, ns, ne);
  if (!a2 || !b2) throw new Error('The moved wall now runs parallel to its neighbour, so the outline cannot close. Adjust it in ArchiTwin Concept instead.');
  ring[i] = [r3(a2[0]), r3(a2[1])];
  ring[j] = [r3(b2[0]), r3(b2[1])];
  const before = Math.abs(area(e.ring)), after = Math.abs(area(ring));
  if (Math.sign(area(ring)) !== Math.sign(area(e.ring)) || after < 1 || after > before * 4 + 1000) {
    throw new Error('Moving this wall would fold the building outline. Adjust it in ArchiTwin Concept instead.');
  }
  const back = e.reversed ? ring.slice().reverse() : ring;
  const next = structuredClone(shapes);
  if (e.hole < 0) next[e.shape].outer = back;
  else next[e.shape].holes[e.hole] = back;
  return next;
}

function area(r) {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/**
 * A level moved in Revit: the storey below it grows by the move and the storey above shrinks by it (the levels above
 * stay where they are, as in Revit). Changes every building with a floor at the old height. Returns the ids changed.
 */
export function applyLevelMove(masses, change) {
  const oldE = Number(change.old_elevation_m), newE = Number(change.new_elevation_m), d = newE - oldE;
  if (!Number.isFinite(d) || Math.abs(d) < 0.001) return [];
  const plans = [];
  for (const m of masses) {
    for (let k = 0; k <= m.floors; k++) {
      if (Math.abs(floorBase(m, k) - oldE) > 0.002) continue;
      const heights = Array.from({ length: m.floors }, (_, i) => storeyHeight(m, i));
      let base = m.base;
      if (k === 0) { base = r3(m.base + d); if (m.floors > 0) heights[0] = r3(heights[0] - d); }
      else {
        heights[k - 1] = r3(heights[k - 1] + d);
        if (k < m.floors) heights[k] = r3(heights[k] - d);
      }
      const low = heights.findIndex((h) => h < MIN_STOREY_HEIGHT);
      if (low >= 0) throw new Error(`That would make floor ${low} of ${m.name || m.id} ${heights[low].toFixed(2)} m high; ArchiTwin Concept needs at least ${MIN_STOREY_HEIGHT} m.`);
      plans.push({ m, k, base, heights });
      break;
    }
  }
  if (!plans.length) throw new Error(`No building in ArchiTwin Concept has a floor at +${oldE.toFixed(2)} m any more.`);
  for (const { m, k, base, heights } of plans) {
    const fo = structuredClone(m.floorOverrides || {});
    const touch = k === 0 ? [0] : k < m.floors ? [k - 1, k] : [k - 1];
    for (const i of touch) if (i >= 0 && i < m.floors) fo[i] = { ...(fo[i] || {}), height: heights[i] };
    m.floorOverrides = fo;
    m.base = base;
  }
  return plans.map((p) => p.m.id);
}

/** Applies one change to the design's masses (the objects stored in the project). Returns a short result line. */
export function applyRevitChange(masses, change) {
  if (change.kind === 'level_moved') {
    const ids = applyLevelMove(masses, change);
    return `${change.level_name || 'Level'} now at +${Number(change.new_elevation_m).toFixed(2)} m (${ids.length} building${ids.length === 1 ? '' : 's'}).`;
  }
  if (change.kind === 'facade_moved') {
    const m = masses.find((x) => (x.id || '') === change.building_id) || null;
    if (!m) throw new Error(`Building ${change.building_tag || change.building_id} is not an editable building in this design (it may be a linked copy).`);
    m.shapes = moveFacadeEdge(m.shapes, change);
    return `${change.building_tag || 'Building'} facade ${change.wall_id} moved${change.all_levels ? '' : ' on every floor (it was moved on some levels only in Revit)'}.`;
  }
  throw new Error('ArchiTwin Concept cannot use this kind of change yet.');
}

/** The "Changes from Revit" panel: list, accept (use in the design) or keep REA's version (Revit puts it back). */
export function openRevitChangesPanel({ liveLink, accept, toast = () => {} } = {}) {
  document.getElementById('revitChangesPanel')?.remove();
  const el = document.createElement('div');
  el.id = 'revitChangesPanel';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'revitChangesTitle');
  el.style.cssText = 'position:fixed;inset:0;z-index:4800;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
  el.innerHTML = `<div style="background:#fff;color:#0f172a;border-radius:12px;max-width:640px;width:96vw;max-height:86vh;overflow:auto;box-shadow:0 24px 60px rgba(0,0,0,.35);">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #e2e8f0;">
      <b id="revitChangesTitle">Changes made in Revit</b><button type="button" id="rcClose" aria-label="Close" style="background:none;border:0;font-size:20px;cursor:pointer;">×</button></div>
    <div style="padding:12px 16px;font-size:13px;color:#475569;">Someone changed these ArchiTwin elements in Revit. <b>Use in design</b> makes the change part of this ArchiTwin Concept design (Revit keeps it). <b>Keep ArchiTwin version</b> puts Revit back as ArchiTwin Concept has it.</div>
    <div id="rcList" style="padding:0 16px 12px;" aria-live="polite">Reading changes from Revit…</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;padding:12px 16px;border-top:1px solid #e2e8f0;">
      <button type="button" class="btn" id="rcKeepAll">Keep ArchiTwin version for all</button><button type="button" class="btn primary" id="rcUseAll">Use all in design</button></div></div>`;
  document.body.appendChild(el);
  const list = el.querySelector('#rcList');
  let changes = [];
  const close = () => el.remove();
  el.querySelector('#rcClose').onclick = close;
  el.onclick = (e) => { if (e.target === el) close(); };
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  const draw = () => {
    if (!changes.length) { list.innerHTML = '<div style="padding:8px 0;">No changes are waiting. Revit and ArchiTwin Concept agree.</div>'; return; }
    list.innerHTML = changes.map((c, i) => `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-top:8px;">
      <div style="font-weight:600;">${esc(c.summary)}</div>
      ${c.kind === 'facade_moved' && !c.all_levels ? '<div style="font-size:12px;color:#92400e;margin-top:4px;">Moved on some levels only. ArchiTwin Concept moves a facade on every floor of the building.</div>' : ''}
      <div id="rcMsg${i}" style="font-size:12px;color:#475569;margin-top:4px;"></div>
      <div style="display:flex;gap:8px;margin-top:8px;"><button type="button" class="btn sm" data-keep="${i}">Keep ArchiTwin version</button><button type="button" class="btn sm primary" data-use="${i}">Use in design</button></div></div>`).join('');
    list.querySelectorAll('[data-use]').forEach((b) => { b.onclick = () => useOne(Number(b.dataset.use)); });
    list.querySelectorAll('[data-keep]').forEach((b) => { b.onclick = () => keep([Number(b.dataset.keep)]); });
  };
  const say = (i, text, bad) => { const m = el.querySelector(`#rcMsg${i}`); if (m) { m.textContent = text; m.style.color = bad ? '#b42318' : '#1f6b3a'; } };

  const useOne = (i) => {
    const c = changes[i];
    if (!c) return;
    try { say(i, accept(c) + ' Revit adopts it with the next update.', false); setTimeout(load, 2500); }
    catch (e) { say(i, e.message || String(e), true); }
  };
  const keep = async (idx) => {
    const ids = idx.map((i) => changes[i]?.id).filter(Boolean);
    if (!ids.length) return;
    const r = await liveLink.restoreRevitChanges(ids);
    if (r.ok) { idx.forEach((i) => say(i, 'Revit is putting ArchiTwin’s version back.', false)); setTimeout(load, 2500); }
    else idx.forEach((i) => say(i, r.message, true));
  };
  el.querySelector('#rcUseAll').onclick = () => {
    const ok = [], bad = [];
    changes.forEach((c, i) => { try { say(i, accept(c), false); ok.push(i); } catch (e) { say(i, e.message || String(e), true); bad.push(i); } });
    if (ok.length) toast(`${ok.length} change${ok.length === 1 ? '' : 's'} from Revit now in the design.`);
    setTimeout(load, 2500);
  };
  el.querySelector('#rcKeepAll').onclick = () => keep(changes.map((_, i) => i));

  async function load() {
    const r = await liveLink.fetchRevitChanges();
    if (!r.ok) { list.textContent = r.message; return; }
    changes = r.changes;
    draw();
  }
  void load();
  el.querySelector('#rcUseAll').focus();
  return { close, reload: load };
}
