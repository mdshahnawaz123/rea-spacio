// "Move" and "Turn" of the selected building: typed distances, an angle box, steps of 5 degrees, 45 and 90 degrees.
import { H } from './util.js';
import { tr } from './i18n.js';

const num = (t) => { const v = Number(String(t).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[٫,]/g, '.').replace(/−/g, '-').trim() || 0); return Number.isFinite(v) ? v : null; };
/** The nearest map direction of an arrow key in the view: th is the direction of the camera. [east, north]. */
export function arrowStep(key, th) {
  const quarter = Math.round(th / (Math.PI / 2)), a = quarter * Math.PI / 2, right = [Math.round(Math.cos(a)), Math.round(Math.sin(a))], up = [-right[1], right[0]];
  const v = { arrowright: right, arrowleft: right.map((x) => -x), arrowup: up, arrowdown: up.map((x) => -x) }[key]; return v ? v.map((x) => x || 0) : null;
}

/** d: { usable(), move(east, north), turn(degrees), toast } */
export function mountMoveBar(d) {
  const el = document.createElement('section'); el.className = 'move-bar'; el.id = 'move-bar'; el.hidden = true; document.body.append(el); let lang = '';
  const field = (id, l, u) => `<label for="${id}">${H(l)}<input id="${id}" inputmode="text" autocomplete="off" value="${id === 'mb-angle' ? '15' : '0'}">${u}</label>`;
  function paint() {
    if (lang === document.documentElement.lang + document.documentElement.dir && el.innerHTML) return; lang = document.documentElement.lang + document.documentElement.dir; el.setAttribute('aria-label', tr('move.title', 'Move and turn'));
    el.innerHTML = `<form data-f="move">${field('mb-e', tr('move.east', 'East'), 'm')}${field('mb-n', tr('move.north', 'North'), 'm')}<button type="submit" class="go">${H(tr('move.go', 'Move'))}</button></form>
      <form data-f="turn"><button type="button" data-turn="-5" aria-label="${H(tr('place.right', 'Turn 5 degrees clockwise'))}">−5°</button><button type="button" data-turn="5" aria-label="${H(tr('place.left', 'Turn 5 degrees counter-clockwise'))}">+5°</button><button type="button" data-turn="45">45°</button><button type="button" data-turn="90">90°</button>${field('mb-angle', tr('move.by', 'Turn by'), '°')}<button type="submit" class="go">${H(tr('move.turn', 'Turn'))}</button></form>
      <button type="button" data-close aria-label="${H(tr('common.close', 'Close'))}">×</button><p>${H(tr('move.hint', 'Or drag the building by its roof. Arrow keys move it by 0.5 m, with Shift by 5 m. A minus sign goes the other way.'))}</p>`;
  }
  const show = (on, focus) => { on = on && d.usable(); if (on) paint(); el.hidden = !on; document.body.classList.toggle('move-on', on); if (on && focus) { const i = el.querySelector(focus); i.focus(); i.select(); } };
  el.addEventListener('submit', (e) => {
    e.preventDefault(); const v = (id) => num(el.querySelector(id).value);
    if (e.target.dataset.f === 'move') { const x = v('#mb-e'), y = v('#mb-n'); if (x == null || y == null || (!x && !y)) d.toast(tr('move.no_number', 'Type how far, in metres. For example 2.5 or -10.')); else d.move(x, y); }
    else { const a = v('#mb-angle'); if (!a || Math.abs(a) > 360) d.toast(tr('move.no_angle', 'Type an angle between -360 and 360 degrees.')); else d.turn(a); }
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.turn) d.turn(Number(b.dataset.turn)); else if (b && 'close' in b.dataset) show(false); });
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { show(false); document.getElementById('vp')?.focus(); } });
  return { open: (what) => show(true, what === 'turn' ? '#mb-angle' : '#mb-e'), close: () => show(false), isOpen: () => !el.hidden, sync: () => { if (!el.hidden) show(d.usable()); } };
}
