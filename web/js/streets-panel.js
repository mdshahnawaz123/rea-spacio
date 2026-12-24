// The Streets panel: choose a street type, click its line on the ground, then change it: type, strips and widths, trees, sides,
// curve, points dragged in the view, split into two. Streets belong to the open design; all edits undo.
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { BANDS, LIMITS, STREET_TYPES, makeStreet, streetIssue, streetWidth, usable, nearestOn, splitStreet, flipStreet } from './streets.js';

const TYPE = { sikka: ['street.t_sikka', 'Sikka, walking lane'], shared: ['street.t_shared', 'Shared lane'], villa: ['street.t_villa', 'Villa street'], homes: ['street.t_homes', 'Apartment street'], shops: ['street.t_shops', 'Shop street'], collector: ['street.t_collector', 'Two-way road with palms'], promenade: ['street.t_promenade', 'Promenade'] };
const BAND = { walk: ['street.b_walk', 'Walkway'], plant: ['street.b_plant', 'Planting'], parking: ['street.b_parking', 'Parking'], bike: ['street.b_bike', 'Cycle track'], shared: ['street.b_shared', 'Shared surface'], lane: ['street.b_lane', 'Traffic lane'] };
const TREE = { '': ['street.no_trees', 'No trees'], ghaf: ['street.ghaf', 'Ghaf'], sidr: ['street.sidr', 'Sidr'], neem: ['street.neem', 'Neem'], date_palm: ['street.date_palm', 'Date palm'] };

/** A street seen from above, drawn from its strips. */
export function streetPicture(bands, w = 120, h = 44) {
  const all = bands.reduce((t, b) => t + b.w, 0); let x = 0;
  const parts = bands.map((b, i) => {
    const a = x, k = b.w / all * w; x += k; let s = `<rect x="${a.toFixed(1)}" y="0" width="${(k + 0.3).toFixed(1)}" height="${h}" fill="${BANDS[b.kind].css}"/>`;
    if (b.kind === 'plant' && b.every) for (const y of [h * 0.25, h * 0.75]) s += `<circle cx="${(a + k / 2).toFixed(1)}" cy="${y}" r="${Math.min(7, Math.max(3.5, k * 0.7)).toFixed(1)}" fill="${b.species === 'date_palm' ? '#6f9a55' : '#55804a'}"/>`;
    if (b.kind === 'lane' && bands[i + 1]?.kind === 'lane') s += `<path d="M${x.toFixed(1)} 2V${h}" stroke="#fff" stroke-width="1" stroke-dasharray="6 5"/>`;
    if (b.kind === 'parking') s += `<rect x="${(a + k * 0.2).toFixed(1)}" y="${h * 0.3}" width="${(k * 0.6).toFixed(1)}" height="${h * 0.42}" rx="2" fill="#5d666c"/>`;
    return s;
  });
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${parts.join('')}</svg>`;
}

export function mountStreets({ S, scene, alt, requireAlt, pushUndo, commit, setTool, toast }) {
  let open = false, sel = null, split = false, drawing = null, more = false, live = null;
  const el = document.createElement('aside'); el.id = 'streets-panel'; el.hidden = true; document.body.append(el);
  const list = () => alt()?.streets || [], current = () => list().find((s) => s.id === sel) || null, typeName = (k) => tr(...(TYPE[k] || ['street.t_own', 'Own street']));
  const nameOf = (s) => s.name || `${tr('street.street', 'Street')} ${list().indexOf(s) + 1}`;
  const typeKey = (s) => Object.keys(STREET_TYPES).find((k) => [s.bands, s.bands.slice().reverse()].some((b) => JSON.stringify(STREET_TYPES[k]) === JSON.stringify(b))) || null;

  /** Changes the streets of the design; one undo step, unless a slider or number is still being typed. */
  function edit(fn) {
    if (!requireAlt()) return false; const a = alt(), next = structuredClone(a.streets || []); let r; try { r = fn(next); } catch (e) { toast(say(e)); return false; }
    if (r === false) return false; const bad = next.map(streetIssue).find(Boolean); if (bad) { toast(say({ message: bad })); render(); return false; } if (next.length > LIMITS.streets) { toast(say({ message: 'A design can have up to 40 streets.' })); return false; }
    pushUndo(); if (next.length) a.streets = next; else delete a.streets; commit(); refresh(true); return true;
  }
  const change = (fn) => edit((l) => { const i = l.findIndex((s) => s.id === sel); if (i < 0) return false; const r = fn(l[i]); if (r === false) return false; if (r) l[i] = r; });
  const say = (e) => tr(`street.err.${e.message.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`, e.message);

  function draw(type) {
    if (!requireAlt()) return; drawing = type; split = false; sel = null; setTool('path'); window.sceneView?.('top');
    window.__landscapePath = (def) => { let made; const ok = edit((l) => { made = makeStreet(def.points, type); l.push(made); }); if (ok) { drawing = null; sel = made.id; setTool('select'); refresh(true); } return ok; };
    render();
  }
  function stop() { split = false; if (drawing) { drawing = null; if (S.tool === 'path') setTool('select'); } }
  function toggle(on = !open) { open = on; if (!on) { stop(); sel = null; } el.hidden = !on; document.querySelectorAll('#btool-roads').forEach((b) => b.setAttribute('aria-pressed', String(on))); refresh(true); if (on) { window.__shapeEdit?.facade.close(); el.querySelector('button')?.focus({ preventScroll: true }); } }
  const pick = (id) => { stop(); if (S.sel != null) { S.sel = null; window.refresh?.(); } sel = id; more = false; if (!open) toggle(true); else refresh(true); };

  function render() {
    if (!open) return; const s = current(), F = S.D?.landscape?.streets || [], act = document.activeElement?.id;
    const cards = `<div class="st-types">${Object.entries(STREET_TYPES).map(([k, b]) => `<button type="button" id="st-t-${k}" data-type="${k}" aria-pressed="${s ? typeKey(s) === k : drawing === k}">${streetPicture(b)}<b>${typeName(k)}</b><small>${N(b.reduce((t, q) => t + q.w, 0), 1)} m</small></button>`).join('')}</div>`;
    const head = `<header><h2>${tr('street.title', 'Streets')}</h2><button type="button" class="st-x" id="st-close" aria-label="${tr('common.close', 'Close')}">✕</button></header>`;
    if (drawing) el.innerHTML = `${head}<div class="st-body"><p class="st-do"><b>${typeName(drawing)}</b><br>${tr('street.draw_how', 'Click along the line of the street, 2 points or more. Press Enter to finish.')}</p><div class="st-row"><button type="button" class="st-main" id="st-finish">${tr('street.finish', 'Finish')}</button><button type="button" id="st-stop">${tr('common.cancel', 'Cancel')}</button></div></div>`;
    else if (!s) el.innerHTML = `${head}<div class="st-body"><p>${tr('street.choose', 'Choose a street, then click its line on the ground.')}</p>${cards}
      ${list().length ? `<h3>${tr('street.in_design', 'In this design')}</h3><ul class="st-list">${list().map((q) => { const f = F.find((x) => x.id === q.id); return `<li><button type="button" data-pick="${H(q.id)}">${streetPicture(q.bands, 60, 22)}<span>${H(nameOf(q))}</span><small>${f ? `${N(f.length, 0)} m × ` : ''}${N(streetWidth(q), 1)} m</small></button></li>`; }).join('')}</ul>` : ''}
      <p class="st-note">${tr('street.note', 'Widths are starting points to change, not a road authority standard. Check them with RTA or the master developer.')}</p></div>`;
    else {
      const f = F.find((x) => x.id === s.id), first = s.bands.findIndex((q) => q.kind === 'plant' && q.every);
      el.innerHTML = `${head}<div class="st-body"><div class="st-row"><button type="button" id="st-back">← ${tr('street.all', 'All streets')}</button><input id="st-name" value="${H(s.name || '')}" maxlength="60" placeholder="${H(nameOf(s))}" aria-label="${tr('street.name', 'Name of the street')}"></div>
        <div class="st-section">${streetPicture(s.bands, 260, 58)}</div>
        <dl class="st-facts"><div><dt>${tr('street.width', 'Width')}</dt><dd>${N(streetWidth(s), 1)} m</dd></div><div><dt>${tr('street.length', 'Length')}</dt><dd>${f ? N(f.length, 0) : '–'} m</dd></div><div><dt>${tr('street.trees', 'Trees')}</dt><dd>${f?.trees ?? '–'}</dd></div><div><dt>${tr('street.bays', 'Parking')}</dt><dd>${f?.bays ?? '–'}</dd></div></dl>
        ${f?.building > 1 ? `<p class="st-warn" role="status">${tr('street.building', 'It runs through a building ({a} m²). Move a point or the building.', { a: N(f.building, 0) })}</p>` : f && f.whole - f.area > 0.03 * f.whole ? `<p class="st-warn" role="status">${tr('street.outside', '{a} m² lie outside the plot or under another street. They are not drawn or counted.', { a: N(f.whole - f.area, 0) })}</p>` : ''}
        ${split ? `<p class="st-do">${tr('street.split_how', 'Click the street where it should be cut in two.')} <button type="button" id="st-split-stop">${tr('common.cancel', 'Cancel')}</button></p>` : `<p class="st-note">${tr('street.points', 'Drag the white dots to move the street, a green dot to add a point. Alt and click removes one.')}</p>`}
        <div class="st-row"><button type="button" id="st-split" aria-pressed="${split}">${tr('street.split', 'Split')}</button><button type="button" id="st-flip">${tr('street.flip', 'Swap sides')}</button><label class="st-check"><input type="checkbox" id="st-curved" ${s.curved ? 'checked' : ''}> ${tr('street.curved', 'Curved')}</label><button type="button" id="st-delete" class="st-bad">${tr('street.delete', 'Delete')}</button></div>
        <h3>${tr('street.strips', 'From left to right')}</h3><ol class="st-bands">${s.bands.map((q, i) => `<li><i style="background:${BANDS[q.kind].css}"></i><select id="st-k-${i}" data-kind="${i}" aria-label="${tr('street.strip', 'Strip')} ${i + 1}">${Object.keys(BAND).map((k) => `<option value="${k}" ${k === q.kind ? 'selected' : ''}>${tr(...BAND[k])}</option>`).join('')}</select><input type="number" id="st-w-${i}" data-w="${i}" min="${LIMITS.w[0]}" max="${LIMITS.w[1]}" step="0.1" value="${q.w}" aria-label="${tr('street.strip_width', 'Width in metres')}"><span>m</span><button type="button" id="st-up-${i}" data-up="${i}" ${i ? '' : 'disabled'} aria-label="${tr('street.left', 'Move to the left')}">↑</button><button type="button" id="st-rm-${i}" data-rm="${i}" ${s.bands.length > 1 ? '' : 'disabled'} aria-label="${tr('street.remove', 'Remove this strip')}">✕</button></li>`).join('')}</ol>
        <div class="st-row"><button type="button" id="st-add">+ ${tr('street.add', 'Add a strip')}</button>${s.bands.some((q) => q.kind === 'plant') ? `<label>${tr('street.trees', 'Trees')} <select id="st-tree">${Object.keys(TREE).map((k) => `<option value="${k}" ${(first < 0 ? '' : s.bands[first].species || 'ghaf') === k ? 'selected' : ''}>${tr(...TREE[k])}</option>`).join('')}</select></label>${first >= 0 ? `<label>${tr('street.every', 'every')} <input type="number" id="st-every" min="${LIMITS.every[0]}" max="${LIMITS.every[1]}" step="1" value="${s.bands[first].every}"> m</label>` : ''}` : ''}</div>
        <details id="st-more" ${more ? 'open' : ''}><summary>${tr('street.change', 'Change to another type')}</summary>${cards}</details>
        <p class="st-note">${tr('street.bays_note', 'Street parking is an indication. It is not counted in the parking of the design.')}</p></div>`;
    }
    if (act && el.querySelector('#' + CSS.escape(act))) el.querySelector('#' + CSS.escape(act)).focus({ preventScroll: true });
  }
  function handles() { const s = open && !drawing && !split && S.tool === 'select' && S.preview == null ? current() : null, k = s ? JSON.stringify([s.id, s.points, s.curved]) : null; if (k !== live || (!s && scene.streetEdit)) { live = k; scene.setStreet(s ? { points: s.points, curved: s.curved } : null); } }
  let shown = '';
  function refresh(force = false) {
    if (open && window.__shapeEdit?.facade.isOpen()) { open = false; stop(); sel = null; el.hidden = true; document.getElementById('btool-roads')?.setAttribute('aria-pressed', 'false'); }
    if (sel && !current()) sel = null; if (drawing && S.tool !== 'path') drawing = null; if (S.sel != null && sel) { sel = null; split = false; }
    handles(); if (!open) return; const k = JSON.stringify([S.altId, sel, split, drawing, alt()?.streets, S.D?.landscape?.streets, document.documentElement.lang]); if (!force && k === shown) return; shown = k; render();
  }

  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key !== 'Escape') return; if (split || drawing) { stop(); refresh(true); } else if (sel) { sel = null; refresh(true); } else toggle(false); });
  el.addEventListener('toggle', (e) => { if (e.target.id === 'st-more') more = e.target.open; }, true);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.type) { if (sel) change((s) => { s.type = d.type; s.bands = structuredClone(STREET_TYPES[d.type]); }); else draw(d.type); }
    else if (d.pick) pick(d.pick);
    else if (d.up) change((s) => { const i = Number(d.up); [s.bands[i - 1], s.bands[i]] = [s.bands[i], s.bands[i - 1]]; });
    else if (d.rm) change((s) => { s.bands.splice(Number(d.rm), 1); });
    else switch (b.id) {
      case 'st-close': toggle(false); break; case 'st-back': sel = null; split = false; refresh(true); break; case 'st-stop': stop(); refresh(true); break; case 'st-finish': scene.finishDraft(); break;
      case 'st-split': split = !split; refresh(true); break; case 'st-split-stop': split = false; refresh(true); break;
      case 'st-flip': change(flipStreet); break; case 'st-add': change((s) => { s.bands.push({ kind: 'walk', w: BANDS.walk.w }); }); break;
      case 'st-delete': edit((l) => { l.splice(l.findIndex((s) => s.id === sel), 1); }); toast(tr('street.deleted', 'Street deleted. Undo brings it back.')); break;
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset, v = Number(t.value);
    if (d.kind != null) change((s) => { const q = s.bands[d.kind]; s.bands[d.kind] = { kind: t.value, w: q.w, ...(t.value === 'plant' ? { every: 8, species: 'ghaf' } : {}) }; });
    else if (d.w != null) change((s) => { s.bands[d.w].w = Math.round(v * 100) / 100; });
    else if (t.id === 'st-every') change((s) => { for (const q of s.bands) if (q.kind === 'plant' && q.every) q.every = v; });
    else if (t.id === 'st-tree') change((s) => { for (const q of s.bands) if (q.kind === 'plant') { if (t.value) { q.species = t.value; q.every ||= 8; } else { delete q.species; delete q.every; } } });
    else if (t.id === 'st-curved') change((s) => { s.curved = t.checked; }); else if (t.id === 'st-name') change((s) => { s.name = t.value.trim().slice(0, 60); });
  });

  return {
    toggle, refresh, pick, draw: (t) => { toggle(true); draw(t); }, isOpen: () => open, selected: () => sel,
    edited: (points) => change((s) => { s.points = points.map((p) => p.map((v) => Math.round(v * 100) / 100)); }) || (live = null, refresh(true)),
    /** A click on the ground: cuts the chosen street, or opens the street under the pointer. free: nothing else was hit. */
    ground(p, free) {
      if (split && current()) { const at = nearestOn(current(), p); if (at.off > streetWidth(current()) / 2 + 3) { toast(tr('street.miss', 'Click on the street itself.')); return true; } let two; if (edit((l) => { const i = l.findIndex((s) => s.id === sel); two = splitStreet(l[i], at.d); l.splice(i, 1, ...two); })) { split = false; sel = two[1].id; refresh(true); toast(tr('street.split_done', 'Two streets now. Each can have its own type.')); } return true; }
      const s = free && usable(alt()).map((q) => [q, nearestOn(q, p).off]).filter(([q, off]) => off <= streetWidth(q) / 2).sort((a, b) => a[1] - b[1])[0]?.[0];
      if (!s) { if (free && sel) { sel = null; refresh(true); return true; } return false; } pick(s.id); return true;
    },
  };
}
