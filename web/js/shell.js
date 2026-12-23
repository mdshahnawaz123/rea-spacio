// Screen furniture around the model: the top-bar menu extras, "All tools", the phone layout, the options strip
// and zoom for the drawing sheets. Nothing here changes a design.
import { $, H, N } from './util.js';
import { designName, tr, tx } from './i18n.js';
import { feasibility } from './feasibility.js';
import { appraiseOptions, startingRates } from './appraisal.js';

const PHONE = '(max-width: 760px)';
const icon = (n) => `<svg class="li" aria-hidden="true"><use href="#li-${n}"/></svg>`;
export const MAX_COMPARE = 3;

/** The designs on the strip: the chosen ones, always with the design in view, never more than three. */
export function pickCompared(ids, activeId, chosen = []) {
  const out = chosen.filter((id) => ids.includes(id)).slice(0, MAX_COMPARE);
  for (const id of ids) if (out.length < MAX_COMPARE && !out.includes(id)) out.push(id);
  if (ids.includes(activeId) && !out.includes(activeId)) out[out.length - 1] = activeId;
  return ids.filter((id) => out.includes(id));
}

export function setupShell({ state, rows, pictures, scene, switchTo, closeInside }) {
  const main = document.querySelector('.spacio-viewport-root');
  const bar = $('#main-tools'), sheet = $('#all-tools'), grid = $('#all-tools-grid'), allBtn = $('#btn-all-tools');

  // Panels added by their own modules sit with the other panels on the left
  const dock = $('#spacio-dock');
  for (const [id, ic, key, label] of [['whatif-btn', 'question', 'top.whatIf', 'What if?'], ['landscape-btn', 'tree', 'top.landscape', 'Landscape']]) {
    const b = document.getElementById(id);
    if (!b || !dock) continue;
    delete b.dataset.i18n;
    b.className = 'spacio-dock-btn';
    b.innerHTML = `${icon(ic)}<span data-i18n="${key}">${H(tr(key, label))}</span>`;
    dock.append(b);
  }
  const chip = document.getElementById('conf-chip');
  if (chip) { chip.style.marginLeft = '0'; $('#project-meta')?.prepend(chip); }

  // The Revit link button is added to the bar by its own module: it belongs in the menu
  const top = $('#spacio-top-bar'), menu = $('#top-tools');
  const tidy = () => { const b = document.getElementById('revit-live-entry-btn'); if (b && b.parentElement === top) menu.append(b); };
  new MutationObserver(tidy).observe(top, { childList: true });
  tidy();

  // ---- All tools
  const showAll = (on) => { sheet.hidden = !on; allBtn.setAttribute('aria-expanded', String(on)); allBtn.classList.toggle('open', on); };
  allBtn.addEventListener('click', () => showAll(sheet.hidden));
  sheet.addEventListener('click', (e) => { if (e.target.closest('button')) showAll(false); });
  document.addEventListener('pointerdown', (e) => { if (!sheet.hidden && !e.target.closest('#all-tools, #btn-all-tools')) showAll(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { showAll(false); allBtn.focus(); } });

  // ---- phone: one bottom bar; the side rails and the rarer tools move into the sheet
  const phone = window.matchMedia(PHONE), moved = [];
  const move = (el, to, before = null) => { if (!el) return; moved.push([el, el.parentNode, el.nextSibling]); to.insertBefore(el, before); };
  const arrange = () => {
    showAll(false);
    for (const [el, parent, next] of moved.splice(0).reverse()) parent.insertBefore(el, next && next.parentNode === parent ? next : null);
    document.body.classList.toggle('phone', phone.matches);
    if (!phone.matches) return;
    for (const id of ['btool-describe', 'btool-measure', 'btool-delete']) move(document.getElementById(id), grid);
    move($('#btn-options'), bar, allBtn);
    move(dock, sheet);
    move($('#right-ribbon'), sheet);
  };
  phone.addEventListener('change', () => { arrange(); scene.resize(); scene.fit(); });
  arrange();
  if (phone.matches) setTimeout(() => { scene.resize(); scene.fit(); }, 400);

  // ---- options strip
  const btn = $('#btn-options');
  const thumbs = new Map();
  let strip = null, chosen = [], drawing = false, again = false, timer = 0;
  const thumbKey = (a) => JSON.stringify([a.masses, a.villaSite || null, state().project.site.plot]);

  async function draw() {
    if (!strip) return;
    if (drawing) { again = true; return; }
    drawing = true;
    try {
      const S = state(), p = S.project, all = rows();
      const ids = pickCompared(all.map((r) => r.alt.id), S.altId, chosen);
      const shown = all.filter((r) => ids.includes(r.alt.id));
      const want = shown.filter((r) => r.D.masses.length && thumbs.get(r.alt.id)?.key !== thumbKey(r.alt));
      if (want.length && S.cut == null) {
        const o = scene.orbit, kept = { t: o.t.clone(), r: o.r, th: o.th, ph: o.ph };
        o.th = -0.75; o.ph = 0.95;
        try {
          const made = await pictures(want, null);
          for (const r of want) thumbs.set(r.alt.id, { key: thumbKey(r.alt), url: made.pictures[r.alt.id] });
        } finally { o.t.copy(kept.t); Object.assign(o, { r: kept.r, th: kept.th, ph: kept.ph }); scene.place(); }
      }
      if (!strip) return;
      const money = appraiseOptions(p, shown.map(({ alt, D }) => ({ alt, D: { ...D, feasibility: feasibility(p, D) } }))).options;
      const land = (id) => {
        const r = money.find((m) => m.id === id)?.r;
        if (!r || r.status !== 'ready') return tr('options.no_prices', 'Enter prices');
        if (!r.reachable) return tr('money.below_zero', 'below zero');
        return r.residualLand >= 1e6 ? tr('options.aed_m', 'AED {n} M', { n: (r.residualLand / 1e6).toFixed(1) }) : tr('options.aed', 'AED {n}', { n: N(r.residualLand) });
      };
      const fact = (k, v, cls = '') => `<div class="os-fact ${cls}"><dt>${H(k)}</dt><dd>${H(v)}</dd></div>`;
      const cards = shown.map(({ alt, D }) => {
        const fails = D.checks.filter((c) => c.status === 'fail'), pk = D.parking;
        const names = fails.slice(0, 2).map((c) => tx('checks.rule', c.rule)).join(', ') + (fails.length > 2 ? ` +${fails.length - 2}` : '');
        const on = alt.id === S.altId, url = thumbs.get(alt.id)?.url;
        return `<button type="button" class="os-card${on ? ' on' : ''}" data-os="${H(alt.id)}" aria-pressed="${on}">
          ${url ? `<img src="${H(url)}" alt="">` : `<span class="os-nopic">${H(D.masses.length ? '' : tr('options.empty', 'No buildings yet'))}</span>`}
          <b class="os-name">${H(designName(alt.name))}${on ? ` <em>${H(tr('options.shown', 'shown'))}</em>` : ''}</b>
          <dl>${fact(tr('money.homes', 'Homes'), N(D.units))}${fact(tr('money.gfa', 'GFA m²'), N(D.gfa))}${fact(tr('metrics.parking', 'Parking'), Number.isFinite(pk.provided) ? `${N(pk.provided)} / ${N(pk.required)}` : `0 / ${N(pk.required)}`)}${fact(tr('money.land_worth', 'Land worth up to'), D.masses.length ? land(alt.id) : '–', 'money')}${fact(tr('options.failed', 'Failed checks'), String(fails.length), fails.length ? 'bad' : 'good')}</dl>
          <span class="os-why">${H(fails.length ? names : tr('options.all_met', 'All checks met'))}</span></button>`;
      }).join('');
      const picker = all.length > MAX_COMPARE ? `<div class="os-pick">${all.map((r) => `<label><input type="checkbox" data-os-pick="${H(r.alt.id)}" ${ids.includes(r.alt.id) ? 'checked' : ''}> ${H(designName(r.alt.name))}</label>`).join('')}</div>` : '';
      const note = startingRates(p).length ? tr('options.starting', 'Land value uses starting prices, not market data. Enter your own in Money and report.') : '';
      strip.innerHTML = `<header><h2>${H(tr('options.heading', 'Compare designs'))}</h2><button type="button" id="os-close" aria-label="${H(tr('common.close', 'Close'))}">${icon('close')}</button></header>
        ${picker}<div class="os-cards">${cards || `<p>${H(tr('options.none', 'There are no designs yet.'))}</p>`}</div>${note ? `<p class="os-note">${H(note)}</p>` : ''}`;
      $('#os-close', strip).onclick = () => open(false);
      strip.querySelectorAll('[data-os]').forEach((b) => (b.onclick = () => switchTo(b.dataset.os)));
      strip.querySelectorAll('[data-os-pick]').forEach((c) => (c.onchange = () => {
        const next = [...strip.querySelectorAll('[data-os-pick]:checked')].map((x) => x.dataset.osPick);
        if (next.length > MAX_COMPARE || !next.includes(state().altId)) {
          c.checked = !c.checked;
          window.__toast?.(tr('options.limit', 'Up to three designs, including the one shown.'));
          return;
        }
        chosen = next; draw();
      }));
    } finally {
      drawing = false;
      if (again) { again = false; draw(); }
    }
  }
  function open(on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('active', on);
    document.body.classList.toggle('options-on', on);
    if (!on) { strip?.remove(); strip = null; return; }
    closeInside();
    window.closeAllSpacioDrawers?.();
    strip = document.createElement('section');
    strip.id = 'options-strip';
    strip.setAttribute('aria-label', tr('options.heading', 'Compare designs'));
    strip.innerHTML = `<p role="status">${H(tr('options.working', 'Working out the figures…'))}</p>`;
    main.append(strip);
    setTimeout(draw, 30);
  }
  btn.addEventListener('click', () => open(!strip));
  window.__shellRefresh = () => { if (!strip) return; clearTimeout(timer); timer = setTimeout(draw, 150); };

  setupSheetZoom();
}

/** Drawing sheets: buttons, pinch and Ctrl+wheel. A sheet opens fitted; on a phone, pinch or + enlarges it. */
function setupSheetZoom() {
  const host = document.getElementById('vpExtra');
  if (!host) return;
  const enhance = () => {
    const view = document.getElementById('sheetView');
    if (!view || view.dataset.zoom) return;
    let z = 1;
    const set = (v) => {
      z = Math.min(8, Math.max(1, v));
      view.dataset.zoom = String(z);
      view.style.setProperty('--zoom', z);
      view.classList.toggle('zoomed', z > 1);
    };
    const tools = document.createElement('div');
    tools.className = 'sheet-zoom';
    tools.innerHTML = `<button type="button" data-z="out" aria-label="${H(tr('view.zoom_out', 'Zoom out'))}">&#8722;</button><button type="button" data-z="fit">${H(tr('view.fit', 'Fit'))}</button><button type="button" data-z="in" aria-label="${H(tr('view.zoom_in', 'Zoom in'))}">+</button>`;
    tools.onclick = (e) => { const k = e.target.closest('[data-z]')?.dataset.z; if (k) set(k === 'fit' ? 1 : k === 'in' ? z * 1.4 : z / 1.4); };
    view.parentElement.append(tools);
    const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    let from = null;
    view.addEventListener('touchstart', (e) => { from = e.touches.length === 2 ? { d: gap(e.touches), z } : null; }, { passive: true });
    view.addEventListener('touchmove', (e) => { if (from && e.touches.length === 2) { e.preventDefault(); set(from.z * gap(e.touches) / from.d); } }, { passive: false });
    view.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); set(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); } }, { passive: false });
    set(z);
  };
  new MutationObserver(enhance).observe(host, { childList: true, subtree: true });
}
