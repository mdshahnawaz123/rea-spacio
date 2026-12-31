// The option finder's screen: what to look for, then the options as cards or as a table that can be sorted and filtered.
import { H, $, $$ } from './util.js';
import { tr, tx, designName, onLocaleChange } from './i18n.js';
import { runFinder } from './design-jobs.js';
import { FIND_KINDS, FIND_STEP, FIND_MOST, keptWithStack, measuredOn, rankOptions, signature } from './option-finder.js';
import { TYPOLOGIES } from './generate.js';
import { designFigures, againstTargets, readTargets } from './targets.js';
import { figureName, figureUnit, figureScale, figureText, stateWord } from './targets-panel.js';
import { feasibility } from './feasibility.js';
import { startingRates } from './appraisal.js';
import { failedInWords } from './check-words.js';
import { massPicture } from './mass-picture.js';
import { uid } from './model.js';

/** Columns of the table: key, true when more is better (the first click on a heading sorts the better end first). */
const COLUMNS = [['land_value', 1], ['profit', 1], ['irr', 1], ['homes', 1], ['efficiency', 1], ['parking_spare', 1], ['failed', 0], ['met', 1], ['height', 0], ['gfa', 1], ['sellable', 1]];
const FILTERS = ['land_value', 'profit', 'irr', 'homes', 'efficiency', 'height', 'parking_spare'];
const icon = (n) => `<svg class="li" aria-hidden="true"><use href="#li-${n}"/></svg>`;

/** The order shown. Options that break a limit always come after those that do not, whatever they are sorted by. */
export function sortOptions(list, sort) {
  const value = (o) => (sort.by === 'met' ? o.against.met + 0.01 * o.against.close : o.figures[sort.by]), k = sort.dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sort.by === 'best') return rankOptions(a, b);
    if (!a.figures.blocking !== !b.figures.blocking) return a.figures.blocking ? 1 : -1;
    const x = value(a), y = value(b), none = (v) => v === null || v === undefined || !Number.isFinite(v);
    if (none(x) || none(y)) return none(x) - none(y);
    return k * (x - y) || rankOptions(a, b);
  });
}
/** ranges: { key: { min, max } } in the figure's own unit (AED, not millions). A figure that is missing fails a range set on it. */
export function filterOptions(list, { ranges = {}, limits = false, kind = '' } = {}) {
  return list.filter((o) => (!limits || !o.figures.blocking) && (!kind || o.kind === kind)
    && Object.entries(ranges).every(([k, { min = null, max = null }]) => (min === null && max === null) || (Number.isFinite(o.figures[k]) && (min === null || o.figures[k] >= min) && (max === null || o.figures[k] <= max))));
}

export function setupFinder({ state, add, toast, closeOver, compare }) {
  const R = { options: [], run: null, key: null, step: null, more: 0, drawn: 0, known: 0, kept: 0, error: '', asked: false, asking: null, goal: 1 };
  const V = { view: 'cards', sort: { by: 'best', dir: 'desc' }, ranges: {}, limits: false, kind: '', count: FIND_STEP, kinds: [...FIND_KINDS], keep: [] };
  let root = null, back = null;
  const narrow = () => window.innerWidth <= 760;
  const project = () => state().project, active = () => project().alternatives.find((a) => a.id === state().altId) || null;
  const priceKey = () => JSON.stringify([project().feasibility, project().targets, project().units.mix, project().display?.confidential]);

  /** Options with their figures at today's prices and targets. */
  function current() {
    const p = project(), key = priceKey(), targets = readTargets(p);
    for (const o of R.options) if (o.priceKey !== key) {
      o.D.feasibility = feasibility(p, o.D); o.figures = designFigures(p, o.D); o.against = againstTargets(targets, o.figures); o.priceKey = key;
    }
    return R.options;
  }
  const stale = () => R.options.length > 0 && R.key !== measuredOn(project());
  const added = (o) => o.altId && project().alternatives.some((a) => a.id === o.altId);

  // ------------------------------------------------------------------ search
  /** Buildings of the design in view, stacks together: [{ ids, name }]. */
  function stacks() {
    const ms = active()?.masses || [], out = [], seen = new Set();
    for (const m of ms) {
      if (seen.has(m.id)) continue;
      const group = keptWithStack(ms, [m.id]);
      group.forEach((x) => seen.add(x.id));
      const top = Math.max(...group.map((x) => x.base + x.floors * x.ftf));
      out.push({ ids: group.map((x) => x.id), name: `${group.map((x) => tx('design', x.name || 'Building')).join(' + ')}`, top });
    }
    return out;
  }
  async function find(more) {
    if (R.run) return;
    if (stale()) more = false;
    // more of the same: beside the same buildings and of the same types, whatever is ticked or in view by now
    const p = project(), key = measuredOn(p), asked = more ? R.asking : { kinds: V.kinds, keep: JSON.parse(JSON.stringify(keptWithStack(active()?.masses || [], V.keep))) }, keep = asked.keep;
    if (!V.kinds.length) { toast(tr('finder.pick_kind', 'Tick at least one building type.')); return; }
    if (!more) { R.options = []; V.ranges = {}; V.kind = ''; }
    const have = p.alternatives.filter((a) => a.masses.length).map((a) => signature(a.masses));
    const job = { id: uid(), project: JSON.parse(JSON.stringify({ ...p, alternatives: [], thumb: undefined })), ...asked, count: more ? FIND_STEP : V.count,
      skip: [...have, ...R.options.map((o) => o.sig)] };
    Object.assign(R, { key, error: '', step: { step: 'drawn' }, asked: true, asking: asked, kept: keep.length, more: 0, goal: R.options.length + (more ? FIND_STEP : V.count) });
    const run = R.run = runFinder(job, (e) => {
      if (R.run !== run) return;
      if (e.step === 'option') { e.option.no = R.options.length + 1; R.options.push(e.option); results(); } else R.step = e;
      progress();
    });
    render();
    try {
      const out = await run.done;
      if (R.run !== run) return;
      if (out) Object.assign(R, { more: out.more, drawn: out.drawn, known: out.known });
      if (out && !root) toast(tr('finder.ready', 'The option finder has {n} options ready.', { n: R.options.length }));
    } catch (e) { console.error(e); if (R.run === run) R.error = e.message; }
    if (R.run === run) { R.run = null; render(); }
  }
  function stop() { const run = R.run; if (!run) return; R.run = null; run.stop(); render(); }

  // ------------------------------------------------------------------ drawing
  const kindName = (k) => designName(TYPOLOGIES.find(([x]) => x === k)[1]);
  const button = (o, off) => { const got = added(o); return `<button type="button" class="btn sm ${got ? '' : 'primary'}" data-add="${H(o.id)}" ${got || off ? 'disabled' : ''}>${got ? H(tr('finder.added', 'Added')) : H(tr('finder.add', 'Add as a design'))}</button>`; };
  /** What is not met, in words, limits first. */
  const breaks = (o) => failedInWords(o.D, tr, (r) => tx('checks.rule', r)).map((c) => c.text);
  const title = (o) => `<b dir="auto">${H(designName(o.name))}</b> <small class="of-no">${H(tr('finder.number', 'No. {n}', { n: o.no }))}</small>`;
  const mark = (o) => (o.figures.blocking ? `<span class="of-mark bad" title="${H(breaks(o).join('. '))}">${icon('warn')}${H(tr('finder.breaks', 'Breaks a limit'))}</span>` : o.figures.failed ? '' : `<span class="of-mark good">${H(tr('options.all_met', 'All checks met'))}</span>`);
  const picture = (o) => massPicture(project().site.plot, o.masses, o.keptIds);
  const targetWord = (r) => `<li class="${r.state}">${H(figureName(r.key))}: <b>${H(stateWord(r.state))}</b></li>`;

  function card(o, off) {
    const f = o.figures, fact = (k, v, unit = figureUnit(k)) => `<div><dt>${H(figureName(k))}</dt><dd>${H(v)}${unit && v !== '–' ? ` <small>${H(unit)}</small>` : ''}</dd></div>`;
    const why = breaks(o);
    return `<article class="of-card${f.blocking ? ' broken' : ''}" data-option="${H(o.id)}">${picture(o)}<h3>${title(o)}</h3><div class="of-sub">${H(tr('finder.floors_high', '{n} floors, {m} m', { n: f.storeys, m: figureText('height', f.height) }))} ${mark(o)}</div>
      <dl>${fact('land_value', figureText('land_value', f.land_value))}${f.blocking && f.land_value > 0 ? `<div><dt></dt><dd style="color:#a8322a">${H(tr('money.not_met_n', 'checks not met: {n}', { n: f.blocking }))}</dd></div>` : ''}${fact('profit', figureText('profit', f.profit))}${fact('irr', figureText('irr', f.irr))}${fact('homes', figureText('homes', f.homes))}${fact('efficiency', figureText('efficiency', f.efficiency))}${fact('parking_spare', figureText('parking_spare', f.parking_spare))}${fact('failed', String(f.failed))}</dl>
      ${why.length ? `<p class="of-why${f.blocking ? ' bad' : ''}">${H(why.slice(0, 2).join('. '))}${why.length > 2 ? ` +${why.length - 2}` : ''}</p>` : ''}
      ${o.against.set ? `<ul class="of-targets">${o.against.rows.map(targetWord).join('')}</ul>` : ''}
      ${button(o, off)}</article>`;
  }
  function table(list, off) {
    const set = Object.keys(readTargets(project())).length, cols = COLUMNS.filter(([k]) => k !== 'met' || set);
    const head = cols.map(([k]) => { const on = V.sort.by === k; return `<th scope="col" ${on ? `aria-sort="${V.sort.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}><button type="button" data-sort="${k}">${H(figureName(k))}${figureUnit(k) ? ` <small>${H(figureUnit(k))}</small>` : ''}<i aria-hidden="true">${on ? (V.sort.dir === 'asc' ? '▲' : '▼') : ''}</i></button></th>`; }).join('');
    const cell = (o, k) => { const t = o.against.rows.find((r) => r.key === k), v = k === 'met' ? `${o.against.met} / ${o.against.set}` : k === 'failed' ? String(o.figures.failed) : figureText(k, o.figures[k]); return `<td>${H(v)}${k === 'land_value' && o.figures.blocking && o.figures.land_value > 0 ? `<small style="display:block;color:#a8322a">${H(tr('money.not_met_n', 'checks not met: {n}', { n: o.figures.blocking }))}</small>` : ''}${t ? `<small class="tg-state ${t.state}">${H(stateWord(t.state))}</small>` : ''}</td>`; };
    return `<div class="of-scroll" tabindex="0" role="region" aria-label="${H(tr('finder.table', 'Options as a table'))}"><table><thead><tr><th scope="col">${H(tr('finder.option', 'Option'))}</th>${head}<th></th></tr></thead><tbody>${list.map((o) => `<tr class="${o.figures.blocking ? 'broken' : ''}" data-option="${H(o.id)}"><th scope="row"><span class="of-name">${picture(o)}<span><span>${title(o)}</span>${mark(o)}</span></span></th>${cols.map(([k]) => cell(o, k)).join('')}<td>${button(o, off)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function filters() {
    const all = current(), kinds = FIND_KINDS.filter((k) => all.some((o) => o.kind === k));
    const range = (k) => {
      const v = all.map((o) => o.figures[k]).filter(Number.isFinite), s = figureScale(k), r = V.ranges[k] || {}, show = (x) => (x === null || x === undefined ? '' : String(+(x / s).toFixed(4)));
      if (!v.length) return '';
      const box = (end, hint, word) => `<input type="number" step="any" data-range="${k}" data-end="${end}" value="${show(r[end])}" placeholder="${H(figureText(k, hint).replace(/,/g, ''))}" aria-label="${H(`${figureName(k)}, ${word}`)}">`;
      return `<div class="of-range"><span>${H(figureName(k))}${figureUnit(k) ? ` <small>${H(figureUnit(k))}</small>` : ''}</span>${box('min', Math.min(...v), tr('finder.from', 'from'))}<span aria-hidden="true">–</span>${box('max', Math.max(...v), tr('finder.to', 'to'))}</div>`;
    };
    return `<label class="of-check"><input type="checkbox" id="of-limits" ${V.limits ? 'checked' : ''}> ${H(tr('finder.only_limits', 'Only options inside every limit'))}</label>
      <label class="of-kind">${H(tr('finder.kind', 'Building type'))}<select id="of-kind"><option value="">${H(tr('finder.any_kind', 'All types'))}</option>${kinds.map((k) => `<option value="${k}" ${V.kind === k ? 'selected' : ''}>${H(kindName(k))}</option>`).join('')}</select></label>
      ${FILTERS.map(range).join('')}<button type="button" class="btn sm" id="of-clear">${H(tr('finder.clear', 'Clear the filters'))}</button>`;
  }

  const saying = () => {
    const s = R.step || {};
    if (s.step === 'full') return tr('finder.step_full', 'Setting out option {n} of {of}: {kind}', { n: s.n, of: s.of, kind: kindName(s.kind) });
    if (s.step === 'rough') return tr('finder.step_rough', 'Comparing shapes, {n} of {of}: {kind}', { n: s.n, of: s.of, kind: kindName(s.kind) });
    return tr('finder.step_draw', 'Drawing shapes for the plot…');
  };
  function progress() {
    const el = root && $('#of-status', root);
    if (!el) return;
    el.hidden = !R.run;
    if (!R.run) return;
    // each option set out counts as much as a few quick comparisons
    const done = R.options.length, of = R.goal, share = Math.min(1, done / Math.max(1, of));
    $('span', el).textContent = saying(); $('progress', el).value = share;
  }
  function results() {
    const el = root && $('#of-results', root);
    if (!el) return;
    const all = current(), off = stale(), list = sortOptions(filterOptions(all, V), V.sort), broken = all.filter((o) => o.figures.blocking).length, f = all[0]?.figures;
    const says = [];
    if (off) says.push(['warn', tr('finder.stale', 'The plot, brief or rules changed after these options were made. Find again before you add one.')]);
    if (R.error) says.push(['warn', tr('finder.error', 'The search stopped: {why}', { why: R.error })]);
    if (all.length && broken === all.length) says.push(['warn', tr('finder.all_break', 'Every option here breaks a limit, so none of them is recommended. They are listed from the fewest broken limits.')]);
    if (f && !f.priced) says.push(['', tr('targets.no_price', 'Land value, profit and IRR need your prices: open Money and report.')]);
    if (f?.priced && !f.land_known) says.push(['', tr('finder.no_land', 'No land price is entered, so profit and IRR assume the land is bought at the land value of each option.')]);
    if (f?.priced && startingRates(project()).length) says.push(['', tr('options.starting', 'Land value uses starting prices, not market data. Enter your own in Money and report.')]);
    const empty = R.run ? '' : R.asked && !R.error ? (R.drawn > 0 && R.known === R.drawn ? tr('finder.none_new', 'No new shape fits: every shape found is already a design here.') : R.kept ? tr('finder.none_beside', 'No building with homes fits beside what you keep: too little free ground or floor area is left inside the limits.') : tr('finder.none', 'No building with homes fits these limits.')) : tr('finder.intro', 'Choose what to look for, then press Find options. The search runs in the background and shows each option as soon as its homes, parking and checks are worked out.');
    el.innerHTML = `${says.map(([c, t]) => `<p class="of-note ${c}">${H(t)}</p>`).join('')}
      ${all.length ? `<div class="of-bar"><b id="of-count">${H(tr('finder.showing', '{n} of {of} options shown', { n: list.length, of: all.length }))}</b>
        <label class="of-sort">${H(tr('finder.sort', 'Sort by'))} <select id="of-sort"><option value="best">${H(tr('finder.best', 'Best fit first'))}</option>${COLUMNS.map(([k]) => `<option value="${k}" ${V.sort.by === k ? 'selected' : ''}>${H(figureName(k))}</option>`).join('')}</select></label>
        <span class="of-views" role="group" aria-label="${H(tr('finder.view', 'View'))}"><button type="button" class="btn sm ${V.view === 'cards' ? 'on' : ''}" data-view="cards" aria-pressed="${V.view === 'cards'}">${H(tr('finder.cards', 'Cards'))}</button><button type="button" class="btn sm ${V.view === 'table' ? 'on' : ''}" data-view="table" aria-pressed="${V.view === 'table'}">${H(tr('finder.as_table', 'Table'))}</button></span></div>` : ''}
      ${!all.length ? `<p class="of-empty">${H(empty)}</p>` : !list.length ? `<p class="of-empty">${H(tr('finder.no_match', 'No option is inside these ranges.'))}</p>` : V.view === 'table' ? table(list, off) : `<div class="of-cards">${list.map((o) => card(o, off)).join('')}</div>`}
      ${all.length && !R.run ? `<div class="of-foot">${R.more && !off && all.length < FIND_MOST ? `<button type="button" class="btn" id="of-more">${H(tr('finder.more', 'Find {n} more', { n: Math.min(FIND_STEP, R.more) }))}</button>` : ''}${project().alternatives.length > 1 ? `<button type="button" class="btn" id="of-compare">${H(tr('finder.compare', 'Compare the designs of this project'))}</button>` : ''}</div>` : ''}
      ${all.length ? `<p class="of-note">${H(tr('finder.order', 'Best fit: targets met first, then land value. Options that break a planning, parking or escape limit always come last.'))}</p>` : ''}`;
    const side = $('#of-filters', root);
    side.hidden = !all.length;
    if (all.length && !side.contains(document.activeElement)) $('.of-filter-body', side).innerHTML = filters();
  }
  function form() {
    const groups = stacks(), have = new Set(groups.flatMap((g) => g.ids)), set = Object.keys(readTargets(project())).length;
    V.keep = V.keep.filter((id) => have.has(id));
    const busy = R.run ? 'disabled' : '';
    return `<fieldset ${busy}><legend>${H(tr('finder.types', 'Building types'))}</legend>${FIND_KINDS.map((k) => `<label class="of-check"><input type="checkbox" data-kind="${k}" ${V.kinds.includes(k) ? 'checked' : ''}> ${H(kindName(k))}</label>`).join('')}</fieldset>
      ${groups.length ? `<fieldset ${busy} id="of-keep"><legend>${H(tr('finder.keep', 'Keep from the design in view'))}</legend>${groups.map((g, i) => `<label class="of-check"><input type="checkbox" data-keep="${i}" ${g.ids.every((id) => V.keep.includes(id)) ? 'checked' : ''}> <span dir="auto">${H(g.name)}</span> <small>${H(tr('finder.high', '{n} m high', { n: figureText('height', g.top) }))}</small></label>`).join('')}<p class="of-hint">${H(tr('finder.keep_hint', 'Ticked buildings stay exactly as they are. Options are found for the rest of the plot, with the floor area, coverage and distance that are left.'))}</p></fieldset>` : ''}
      <label class="of-kind">${H(tr('finder.how_many', 'How many options'))}<select id="of-many" ${busy}>${[6, 12, 18, 24].map((n) => `<option ${V.count === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="of-hint">${H(set ? tr('finder.targets_set', '{n} targets set.', { n: set }) : tr('finder.targets_none', 'No targets set: options are ranked by land value.'))} <button type="button" class="of-link" id="of-targets">${H(tr('finder.edit_targets', 'Set targets'))}</button></p>
      <button type="button" class="btn primary" id="of-go" ${busy}>${H(R.options.length ? tr('finder.again', 'Find again') : tr('finder.go', 'Find options'))}</button>
      <p class="of-hint">${H(tr('finder.time', 'Every option is set out in full, which takes several seconds each. You can keep working or stop at any time; what was found stays.'))}</p>`;
  }
  function render() {
    if (!root) return;
    const at = document.activeElement?.id;
    $('#of-form', root).innerHTML = form();
    results(); progress();
    if (['of-go', 'of-more', 'of-stop'].includes(at)) $(R.run ? '#of-stop' : '#of-go', root).focus({ preventScroll: true });
  }

  function open(keepId = null) {
    if (root) { close(); }
    closeOver(); window.__targets?.close(); window.closeAllSpacioDrawers?.();
    if (document.body.classList.contains('options-on')) compare();
    back = document.activeElement;
    if (keepId) V.keep = keptWithStack(active()?.masses || [], [keepId]).map((m) => m.id);
    root = document.createElement('section');
    root.id = 'finder'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-labelledby', 'of-h'); root.dataset.noI18n = '';
    root.innerHTML = `<header><h2 id="of-h">${H(tr('finder.heading', 'Find options'))}</h2><button type="button" class="btn ghost" id="of-close" aria-label="${H(tr('common.close', 'Close'))}">${icon('close')}</button></header>
      <div class="of-main"><aside><details id="of-setup" open><summary>${H(tr('finder.setup', 'What to look for'))}</summary><div id="of-form"></div></details>
      <details id="of-filters" hidden ${narrow() ? '' : 'open'}><summary>${H(tr('finder.filter', 'Filter'))}</summary><div class="of-filter-body"></div></details></aside>
      <div class="of-side"><div id="of-status" role="status" hidden><progress max="1" value="0" aria-label="${H(tr('finder.progress', 'Progress'))}"></progress><span></span><button type="button" class="btn sm" id="of-stop">${H(tr('finder.stop', 'Stop'))}</button></div><div id="of-results"></div></div></div>`;
    document.body.append(root);
    root.addEventListener('click', click); root.addEventListener('change', change);
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (!((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key))) e.stopPropagation(); });
    render();
    if (narrow() && R.options.length && !keepId) $('#of-setup', root).open = false;
    $(R.run ? '#of-stop' : '#of-go', root).focus({ preventScroll: true });
  }
  function close() { if (!root) return; root.remove(); root = null; if (back?.isConnected) back.focus({ preventScroll: true }); }

  function click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'of-close') close();
    else if (b.id === 'of-go') { if (narrow() && V.kinds.length) $('#of-setup', root).open = false; find(false); }
    else if (b.id === 'of-more') find(true);
    else if (b.id === 'of-stop') stop();
    else if (b.id === 'of-compare') { close(); compare(); }
    else if (b.id === 'of-targets') { close(); window.__targets?.open(); }
    else if (b.id === 'of-clear') { V.ranges = {}; V.limits = false; V.kind = ''; $('.of-filter-body', root).innerHTML = filters(); results(); }
    else if (b.dataset.view) { V.view = b.dataset.view; results(); $(`[data-view="${V.view}"]`, root)?.focus(); }
    else if (b.dataset.sort) {
      const k = b.dataset.sort, more = COLUMNS.find(([x]) => x === k)[1];
      V.sort = { by: k, dir: V.sort.by === k ? (V.sort.dir === 'asc' ? 'desc' : 'asc') : more ? 'desc' : 'asc' };
      results(); $(`[data-sort="${k}"]`, root)?.focus();
    } else if (b.dataset.add) {
      const o = R.options.find((x) => x.id === b.dataset.add);
      if (!o || stale() || added(o)) return;
      current();
      o.altId = add(o, o.D);
      toast(tr('finder.added_toast', '{name} is now a design of this project. Undo takes it out again.', { name: designName(o.name) }));
      render();
    }
  }
  function change(e) {
    const t = e.target;
    if (t.dataset.kind) V.kinds = $$('[data-kind]:checked', root).map((x) => x.dataset.kind);
    else if (t.dataset.keep) { const g = stacks()[+t.dataset.keep]; V.keep = t.checked ? [...V.keep, ...g.ids] : V.keep.filter((id) => !g.ids.includes(id)); }
    else if (t.id === 'of-many') V.count = +t.value;
    else if (t.id === 'of-limits') { V.limits = t.checked; results(); }
    else if (t.id === 'of-kind') { V.kind = t.value; results(); }
    else if (t.id === 'of-sort') { const c = COLUMNS.find(([k]) => k === t.value); V.sort = { by: t.value, dir: c && !c[1] ? 'asc' : 'desc' }; results(); $('#of-sort', root)?.focus(); }
    else if (t.dataset.range) {
      const k = t.dataset.range, v = t.value.trim() === '' || t.validity.badInput ? null : Number(t.value) * figureScale(k);
      V.ranges[k] = { min: null, max: null, ...V.ranges[k], [t.dataset.end]: v }; results();
    }
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-open-finder]');
    if (b) { open(b.dataset.openFinder || null); return; }
    if (root && e.target.closest('#btn-options, [data-open-quick], .spacio-dock-btn')) close();
  });
  onLocaleChange(() => { if (root) { const v = V.keep; close(); open(); V.keep = v; } });
  window.__optionFinder = { open, close, refresh: render, options: () => current(), running: () => !!R.run };
}
