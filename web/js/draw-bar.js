// The bar shown while something is drawn: one line of instruction, the length and area so far, and boxes to type a size.
// The map (sitemap.js) and the 3D view (mountDrawView below) use the same bar.
import { H, N } from './util.js';
import { tr } from './i18n.js';
import { lengthOf, dist } from './measure.js';
import { ringArea } from './poly.js';

export const metres = (v) => `${N(v, v < 100 ? 2 : 1)} m`;

/** on: { length(v), size(w, d), finish(), cancel(), back() }. Returns { el, show(state), hide(), type(char) }. */
export function drawBar(host, on) {
  const el = document.createElement('section'); el.className = 'draw-bar'; el.hidden = true; el.setAttribute('aria-label', tr('draw.bar', 'Drawing'));
  host.append(el); let kind = '', text = '', leave = () => {};
  const box = (name) => el.querySelector(`[name="${name}"]`);
  el.addEventListener('pointerdown', (e) => e.stopPropagation()); el.addEventListener('dblclick', (e) => e.stopPropagation()); el.addEventListener('click', (e) => { e.stopPropagation(); const a = e.target.closest('[data-db]')?.dataset.db; if (a) on[a]?.(); });
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (e.target.value) { e.target.value = ''; leave(); } else on.cancel?.(); }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault(); const a = lengthOf(box('a').value), b = box('b') ? lengthOf(box('b').value) : null;
    if (box('b')) { if (a && !b) { box('b').focus(); return; } if (a && b && on.size?.(a, b)) { box('a').value = box('b').value = ''; leave(); return; } if (!a && !b) return; }
    else if (!box('a').value.trim()) { on.finish?.(); return; }
    else if (a && on.length?.(a)) { box('a').value = ''; leave(); return; }
    say(!a || (box('b') && !b) ? tr('draw.no_number', 'Type a length in metres, for example 40 or 12.5.') : tr('draw.corner_first', 'Click the first corner, then point where the side goes.'));
  });
  function say(t) { text = t; el.querySelector('p').textContent = t; }
  return {
    el, onLeave: (f) => { leave = f; },
    /** s: { rect, hint, live, finish } */
    show(s) {
      const k = `${!!s.rect}|${s.typing !== false}|${document.documentElement.lang}`;
      if (k !== kind) {
        kind = k; text = ''; const field = (n, l) => `<label class="sr-only" for="db-${n}">${H(l)}</label><input id="db-${n}" name="${n}" inputmode="decimal" autocomplete="off" placeholder="${H(l)}">`;
        el.innerHTML = `<p></p><span class="db-live" dir="ltr" aria-live="off"></span>${s.typing === false ? '' : `<form novalidate>${s.rect ? `${field('a', tr('draw.width', 'Width'))}<span aria-hidden="true">×</span>${field('b', tr('draw.depth', 'Depth'))}` : field('a', tr('draw.length', 'Length'))}<span>m</span><button type="submit">${H(tr('draw.set', 'Set'))}</button></form>`}<button type="button" class="go" data-db="finish" hidden>${H(tr('draw.finish', 'Finish'))}</button><button type="button" data-db="cancel">${H(tr('common.cancel', 'Cancel'))}</button>`;
      }
      if (s.hint !== text) say(s.hint); el.querySelector('.db-live').textContent = s.live || ''; el.querySelector('[data-db="finish"]').hidden = !s.finish; el.hidden = false;
    },
    hide() { el.hidden = true; el.querySelectorAll('input').forEach((i) => { i.value = ''; }); },
    /** A number typed while the pointer draws goes into the box. */
    type(char) { const i = el.hidden ? null : box('a'); if (!i) return false; i.value = char; i.focus(); return true; },
    open: () => !el.hidden,
  };
}
export const typedChar = (e) => (!e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9٠-٩.,٫]$/.test(e.key) ? e.key : null);

/** Lengths, area and typing for everything that is drawn or dragged in the 3D view. host: #vp. */
export function mountDrawView({ scene, host, measuring, setTool }) {
  const tags = document.createElement('div'); tags.className = 'draw-tags'; tags.setAttribute('aria-hidden', 'true'); host.append(tags);
  const bar = drawBar(document.body, { length: (v) => scene.typeLength(v), size: (w, d) => scene.typeSize(w, d), finish: () => scene.finishDraft(), cancel: () => { scene.cancelDraft(); setTool('select'); host.focus(); } });
  bar.el.style.position = 'fixed'; bar.onLeave(() => host.focus());
  let at = null, down = false, sig = '';
  const canvas = scene.canvas, spot = (e) => { const r = canvas.getBoundingClientRect(); at = [e.clientX - r.left, e.clientY - r.top]; draw(); };
  canvas.addEventListener('pointerdown', (e) => { down = true; spot(e); }); canvas.addEventListener('pointermove', spot);
  window.addEventListener('pointerup', () => { down = false; setTimeout(draw, 0); }); canvas.addEventListener('pointerleave', () => { if (!down) { at = null; draw(); } });
  host.addEventListener('keydown', (e) => { if (e.target.closest('.draw-bar')) return; const c = typedChar(e); if (c && bar.open() && bar.type(c)) { e.preventDefault(); e.stopPropagation(); } }, true);
  const HINT = {
    rect: () => (scene.rectA ? tr('draw.rect_2', 'Click the opposite corner, or type width and depth and press Enter.') : tr('draw.rect_1', 'Click one corner, then the opposite corner. You can also drag.')),
    draw: () => (scene.draft.length ? tr('draw.shape_2', 'Point and click the next corner, or type a length and press Enter. Click the first corner to finish.') : tr('draw.shape_1', 'Click each corner of the outline.')),
    path: () => (scene.draft.length ? tr('draw.line_2', 'Click each turn, or type a length and press Enter. Double-click to finish.') : tr('draw.line_1', 'Click where the line starts.')),
    villaline: () => (scene.draft.length ? tr('draw.line_2', 'Click each turn, or type a length and press Enter. Double-click to finish.') : tr('draw.line_1', 'Click where the line starts.')),
  };
  function draw() {
    const tool = scene.tool, on = !!HINT[tool], pts = scene.draft, list = [];
    const put = (x, y, t, cls = '') => list.push(`<span class="draw-tag ${cls}" style="left:${Math.round(x)}px;top:${Math.round(y)}px">${H(t)}</span>`);
    const r = canvas.getBoundingClientRect(), side = (a, b) => { const L = dist(a, b); if (L < 0.3) return; const p = scene.toScreen(a[0], a[1]), q = scene.toScreen(b[0], b[1]); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 34) put((p[0] + q[0]) / 2 - r.left, (p[1] + q[1]) / 2 - r.top, metres(L)); };
    let live = '';
    if (on) {
      if (tool === 'rect') { if (pts.length === 4) { const w = dist(pts[0], pts[1]), d = dist(pts[1], pts[2]); live = `${N(w, 1)} × ${N(d, 1)} m · ${N(w * d)} m²`; if (at) put(...at, live, 'at'); } }
      else {
        for (let i = 1; i < pts.length; i++) side(pts[i - 1], pts[i]);
        const last = pts.at(-1), c = scene.cursor, next = last && c ? dist(last, c) : 0, ring = c && next > 0.3 ? [...pts, c] : pts;
        live = [next > 0.3 ? metres(next) : '', tool === 'draw' && ring.length > 2 ? `${N(ringArea(ring))} m²` : ''].filter(Boolean).join(' · ');
        if (next > 0.3 && at) put(...at, `${metres(next)}${c[3] === 'perpendicular' ? ' · 90°' : ''}`, 'at');
      }
      bar.show({ rect: tool === 'rect', hint: measuring() ? tr('draw.measure', 'Click points to measure. Nothing is added to the design.') : HINT[tool](), live, finish: tool !== 'rect' && pts.length > (tool === 'draw' ? 2 : 1) });
    } else { if (bar.open()) bar.hide(); if (down && at && scene.hint) put(...at, scene.hint, 'at'); }
    const html = list.join(''); if (html !== sig) { sig = html; tags.innerHTML = html; }
  }
  return { draw, bar };
}
