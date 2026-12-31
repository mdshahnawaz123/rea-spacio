// "Towers and floor plans" panel: (1) how many towers the plot can take with the required distance between them,
// (2) the best-fit test of the typical floor plan of every building. All figures come from generated geometry.
import { autoTranslate } from './dom-i18n.js';
import { FIT_WEIGHTS } from './floor-plan-fit.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (v) => Math.round(v).toLocaleString('en-US');
const BTN = 'font:inherit;font-weight:600;padding:6px 12px;border:0;border-radius:8px;color:#fff;cursor:pointer';
const TH = 'font-size:12px;text-align:right;padding:3px 6px;color:#475569;font-weight:600;border-bottom:1px solid #e2e8f0;white-space:nowrap';
const TD = 'font-size:12px;text-align:right;padding:3px 6px;border-bottom:1px solid #f1f5f9;white-space:nowrap';

/**
 * api: { towerDefaults() -> {separation, plate, basis}, towers({separation, plate}) -> proposal | {error},
 *        createTowers(option) -> bool, fit() -> fit | {error}, applyFit(fit, choice) -> bool }
 */
export function setupPlanFit(api) {
  let el = null, proposal = null, fit = null;
  const choice = {};
  function build() {
    el = document.createElement('div');
    el.id = 'fit-panel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Towers and floor plans');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:92px;z-index:1600;width:min(860px,calc(100vw - 32px));max-height:calc(100vh - 140px);overflow:auto;display:none;flex-direction:column;gap:10px;padding:14px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 18px 50px rgba(15,23,42,.25);font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <b style="font-size:14px">Towers and floor plans</b>
        <button id="fit-close" type="button" aria-label="Close" style="border:0;background:none;font-size:18px;cursor:pointer;color:#64748b">×</button>
      </div>
      <section>
        <label><b>Code basis</b> <select id="fit-code" style="font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;max-width:100%"></select></label>
        <div id="fit-code-info" style="color:#475569;font-size:12px;margin-top:4px"></div>
      </section>
      <section style="border-top:1px solid #e2e8f0;padding-top:10px">
        <b>1. How many towers fit on this plot</b>
        <div style="color:#475569;margin:2px 0 6px">Towers stay inside the setback line and keep the distance below between them. Each option is sized to the target GFA of the brief.</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <label>Distance between towers <input id="fit-sep" type="number" min="1" step="0.5" style="width:70px;font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"> m</label>
          <label>Tower floor plate <input id="fit-plate" type="number" min="150" step="50" style="width:80px;font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"> m²</label>
          <button id="fit-towers" type="button" style="${BTN};background:#2563eb">Propose towers</button>
        </div>
        <div id="fit-sep-basis" style="color:#64748b;font-size:12px;margin-top:4px"></div>
        <div id="fit-towers-out" aria-live="polite" style="margin-top:6px"></div>
      </section>
      <section style="border-top:1px solid #e2e8f0;padding-top:10px">
        <b>2. Floor plans: best-fit test</b>
        <div style="color:#475569;margin:2px 0 6px">Every building's typical floor is laid out at several home depths and measured. Ranking: plans that meet the escape distance and the dead-end limit first, then efficiency − ${FIT_WEIGHTS.mix} × mix deviation − ${FIT_WEIGHTS.size} × share of homes outside their size range.</div>
        <button id="fit-run" type="button" style="${BTN};background:#2563eb">Test floor plans of this design</button>
        <div id="fit-out" aria-live="polite" style="margin-top:6px"></div>
      </section>
      <section style="border-top:1px solid #e2e8f0;padding-top:10px">
        <b>3. Homes of fixed sizes, fitted to the plot outline</b>
        <div style="color:#475569;margin:2px 0 6px">Give each home type your own size (for example 1 bedroom 8.0 × 9.0 m): <b>length</b> along the corridor and facade, <b>width</b> from the corridor to the facade. First the whole boundary is analysed, then  the plot outline inside the setbacks is laid out as a perimeter block, bars in several directions and a slab with a double-loaded corridor, and each straight stretch is filled with whole homes. Homes keep their exact size; what is left over is shown, never stretched.</div>
        <table style="border-collapse:collapse;width:100%"><thead><tr><th style="${TH};text-align:left">Home type</th><th style="${TH}">Length m</th><th style="${TH}">Width m</th><th style="${TH}">Counts as</th><th style="${TH}">Target share %</th><th style="${TH}"></th></tr></thead><tbody id="mf-rows"></tbody></table>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:6px">
          <button id="mf-add" type="button" style="${BTN};background:#64748b;padding:3px 10px">+ Add type</button>
          <button id="mf-reset" type="button" style="${BTN};background:#64748b;padding:3px 10px">Default sizes</button>
          <label>Fit for <select id="mf-objective" style="font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"></select></label>
          <label>Rank by <select id="mf-rank" style="font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"><option value="floor">one floor (use of the boundary)</option><option value="total">all floors (within height and FAR)</option></select></label>
          <label>Corridor <input id="mf-corridor" type="number" min="1" step="0.1" style="width:60px;font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"> m</label>
          <label>Between bars <input id="mf-sep" type="number" min="0" step="0.5" style="width:60px;font:inherit;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px"> m</label>
          <button id="mf-run" type="button" style="${BTN};background:#2563eb">1. Analyse boundary and fit</button>
          <button id="mf-best" type="button" style="${BTN};background:#16a34a">Create the best fit</button>
        </div>
        <div id="mf-out" aria-live="polite" style="margin-top:6px"></div>
      </section>`;
    document.body.appendChild(el);
    autoTranslate(el);
    el.querySelector('#fit-close').onclick = close;
    el.querySelector('#fit-code').onchange = (e) => { api.setRuleSet(e.target.value); fill(); };
    // generating options is a heavy action: 1 credit on the web version (free on the desktop app and with the subscription)
    // each run works its proposals out first and gives back how to show them; wrong figures or no result give back nothing, and nothing is counted
    const paid = (action, fn) => () => (api.paid ? api.paid(action, fn) : fn()?.());
    el.querySelector('#fit-towers').onclick = paid('generate towers', runTowers);
    el.querySelector('#fit-run').onclick = paid('generate floor plans', runFit);
    el.querySelector('#mf-add').onclick = () => { const rows = readModules(); rows.push({ label: `Type ${rows.length + 1}`, length: 10, width: rows[0]?.width || 9.3, countsAs: 'b2', share: 0 }); drawModules(rows); };
    el.querySelector('#mf-reset').onclick = () => drawModules(api.moduleDefaults().defaults);
    el.querySelector('#mf-run').onclick = paid('generate fixed-size homes', runModules);
    el.querySelector('#mf-best').onclick = paid('generate fixed-size homes', () => { const show = runModules(); return show && (() => { show(); if (api.createModuleOption(mfit.options[0], mfit) !== false) close(); }); });
    el.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') e.stopPropagation(); });
  }
  function runTowers() {
    const out = el.querySelector('#fit-towers-out');
    const separation = +el.querySelector('#fit-sep').value, plate = +el.querySelector('#fit-plate').value;
    if (!(separation > 0) || !(plate >= 150)) { out.innerHTML = '<div style="color:#b91c1c">Enter a distance above 0 m and a floor plate of at least 150 m².</div>'; return null; }
    const p = api.towers({ separation, plate });
    proposal = null;
    if (p.error) { out.innerHTML = `<div style="color:#b91c1c">${esc(p.error)}</div>`; return null; }
    if (!p.options.length) { out.innerHTML = `<div style="color:#b45309">${p.notes.map(esc).join(' ') || 'No tower fits.'}</div>`; return null; }
    out.innerHTML = '';
    return () => showTowers(p, out);
  }
  function showTowers(p, out) {
    proposal = p;
    const rows = p.options.map((o, i) => `<tr${i === p.recommended ? ' style="background:#f0fdf4"' : ''}>
      <td style="${TD};text-align:left"><b>${esc(o.name)}</b>${i === p.recommended ? ' <span style="color:#15803d;font-size:11px;font-weight:700">PROPOSED</span>' : ''}</td>
      <td style="${TD}">${o.storeys}</td><td style="${TD}">${n0(o.gfa)}</td><td style="${TD}">${o.far.toFixed(2)}</td><td style="${TD}">${o.coverage.toFixed(0)}%</td>
      <td style="${TD}">${o.minGap == null ? '–' : o.minGap.toFixed(1) + ' m'}</td>
      <td style="${TD};color:${o.meetsTarget ? '#15803d' : '#b45309'}">${o.meetsTarget ? 'yes' : 'no'}</td>
      <td style="${TD}"><button type="button" data-fit-create="${i}" style="${BTN};background:#16a34a;padding:3px 10px">Create</button></td></tr>`).join('');
    const why = p.recommended >= 0 ? (p.options[p.recommended].meetsTarget ? 'Proposed: the fewest towers that reach the target GFA within the height limit.' : 'No option reaches the target GFA within the height limit; proposed: the one with the most floor area.') : '';
    out.innerHTML = `<table style="border-collapse:collapse;width:100%"><tr><th style="${TH};text-align:left">Option</th><th style="${TH}">Storeys</th><th style="${TH}">GFA m²</th><th style="${TH}">FAR</th><th style="${TH}">Coverage</th><th style="${TH}">Smallest gap</th><th style="${TH}">Target GFA met</th><th style="${TH}"></th></tr>${rows}</table>
      <div style="color:#475569;margin-top:6px">${esc(why)} Up to ${p.maxCount} tower${p.maxCount === 1 ? '' : 's'} fit. ${p.notes.map(esc).join(' ')}</div>
      <div style="color:#64748b;font-size:12px">Create adds the option as a new design; your current design stays as it is.</div>`;
    out.querySelectorAll('[data-fit-create]').forEach((b) => (b.onclick = () => { if (api.createTowers(proposal.options[+b.dataset.fitCreate]) !== false) close(); }));
  }
  function runFit() {
    const out = el.querySelector('#fit-out');
    const f = api.fit();
    fit = null;
    for (const k of Object.keys(choice)) delete choice[k];
    if (f.error) { out.innerHTML = `<div style="color:#b91c1c">${esc(f.error)}</div>`; return null; }
    if (!f.buildings.length) { out.innerHTML = `<div style="color:#b45309">No building with homes or offices to plan.${f.skipped.length ? ' Skipped: ' + f.skipped.map((s) => `${esc(s.name)} (${esc(s.why)})`).join('; ') + '.' : ''}</div>`; return null; }
    out.innerHTML = '';
    return () => showFit(f, out);
  }
  function showFit(f, out) {
    fit = f;
    const block = (b) => {
      const shown = [...new Set([...b.order.slice(0, 4), b.currentRow])].filter((i) => i >= 0);
      const res = b.use === 'residential';
      const rows = shown.map((i) => {
        const r = b.rows[i], best = i === b.best, cur = i === b.currentRow;
        return `<tr${best ? ' style="background:#f0fdf4"' : ''}>
          <td style="${TD};text-align:left"><label><input type="radio" name="fit-${esc(b.id)}" data-fit-b="${esc(b.id)}" value="${r.value}" ${best ? 'checked' : ''}> ${r.value} m</label>${best ? ' <span style="color:#15803d;font-size:11px;font-weight:700">BEST FIT</span>' : ''}${cur ? ' <span style="color:#64748b;font-size:11px">now</span>' : ''}</td>
          ${res ? `<td style="${TD}">${r.homes}</td>` : ''}<td style="${TD}">${(100 * r.eff).toFixed(1)}%</td>
          ${res ? `<td style="${TD}">${r.mixDev.toFixed(0)} pts</td><td style="${TD}">${r.outside}</td>` : ''}
          <td style="${TD};color:${r.travelOK ? '#15803d' : '#b91c1c'}">${Number.isFinite(r.travel) ? r.travel.toFixed(0) + ' m' : 'no core'}</td><td style="${TD};color:${r.deadEndOK ? '#15803d' : '#b91c1c'}">${Number.isFinite(r.deadEnd) ? r.deadEnd.toFixed(0) + ' m' : '–'}</td>
          <td style="${TD}">${r.stairs} / ${r.lifts}</td><td style="${TD}"><b>${r.score.toFixed(1)}</b></td></tr>`;
      }).join('');
      const cr = b.rows[b.currentRow], br = b.rows[b.best], gains = cr && br && br.score < cr.score ? [[br.travelOK && !cr.travelOK, 'the walk to a stair is within the limit'], [br.deadEndOK && !cr.deadEndOK, 'no dead end is too long'], [br.exitSepOK && !cr.exitSepOK, 'the stairs are far enough apart']].filter((q) => q[0]).map((q) => q[1]) : [];
      return `<div style="margin-top:8px"><b>${esc(b.name)}</b> <span style="color:#64748b">${esc(b.use)} · ${b.floors} floors · typical floor</span>
        ${gains.length ? `<div style="color:#475569;font-size:12px;margin-top:2px">Best fit scores lower than the current plan but is safer: ${esc(gains.join(', '))}.</div>` : ''}
        <table style="border-collapse:collapse;width:100%;margin-top:2px"><tr><th style="${TH};text-align:left">${res ? 'Home depth' : 'Office depth'}</th>${res ? `<th style="${TH}">Homes / floor</th>` : ''}<th style="${TH}">Efficiency</th>${res ? `<th style="${TH}">Mix deviation</th><th style="${TH}">Outside size</th>` : ''}<th style="${TH}">Escape distance</th><th style="${TH}">Dead end</th><th style="${TH}">Stairs / lifts</th><th style="${TH}">Score</th></tr>${rows}</table></div>`;
    };
    out.innerHTML = `${f.buildings.map(block).join('')}
      <div style="margin-top:8px;padding:8px 10px;background:#f1f5f9;border-radius:8px">Whole design, all floors: now <b>${n0(f.now.homes)}</b> homes at ${(100 * f.now.eff).toFixed(1)}% efficiency → best fit <b>${n0(f.best.homes)}</b> homes at ${(100 * f.best.eff).toFixed(1)}%.</div>
      ${f.skipped.length ? `<div style="color:#64748b;font-size:12px;margin-top:4px">Not tested: ${f.skipped.map((s) => `${esc(s.name)} (${esc(s.why)})`).join('; ')}.</div>` : ''}
      <div style="margin-top:8px;display:flex;gap:8px;align-items:center"><button id="fit-apply" type="button" style="${BTN};background:#16a34a">Apply and show floor plans</button>
        <span style="color:#64748b;font-size:12px">Each building keeps its own depth. Ctrl+Z undoes it. Concept plans: not for approval or construction.</span></div>`;
    out.querySelectorAll('[data-fit-b]').forEach((r) => (r.onchange = () => { choice[r.dataset.fitB] = +r.value; }));
    out.querySelector('#fit-apply').onclick = () => { if (fit && api.applyFit(fit, { ...choice }) !== false) close(); };
  }
  let mfit = null;
  const COUNTS = [['studio', 'Studio'], ['b1', '1 Bed'], ['b2', '2 Bed'], ['b3', '3 Bed'], ['b4', '4 Bed']];
  const inp = (cls, v, w, step = '0.1') => `<input class="${cls}" type="number" min="0" step="${step}" value="${esc(v)}" style="width:${w}px;font:inherit;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px;text-align:right">`;
  function drawModules(rows) {
    el.querySelector('#mf-rows').innerHTML = rows.map((m, i) => `<tr data-mf="${i}">
      <td style="${TD};text-align:left"><input class="mf-label" value="${esc(m.label)}" maxlength="40" style="width:130px;font:inherit;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px"></td>
      <td style="${TD}">${inp('mf-length', m.length, 64)}</td><td style="${TD}">${inp('mf-width', m.width, 64)}</td>
      <td style="${TD}"><select class="mf-counts" style="font:inherit;padding:2px 4px;border:1px solid #cbd5e1;border-radius:6px">${COUNTS.map(([k, l]) => `<option value="${k}" ${k === m.countsAs ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td style="${TD}">${inp('mf-share', m.share || 0, 56, '1')}</td>
      <td style="${TD}"><button type="button" class="mf-del" aria-label="Remove" style="border:0;background:none;color:#b91c1c;cursor:pointer;font-size:15px">×</button></td></tr>`).join('');
    el.querySelectorAll('.mf-del').forEach((b) => (b.onclick = () => { const rows2 = readModules(); rows2.splice(+b.closest('tr').dataset.mf, 1); drawModules(rows2); }));
  }
  function readModules() {
    return [...el.querySelectorAll('#mf-rows tr')].map((tr, i) => ({ key: `m${i + 1}`, label: tr.querySelector('.mf-label').value.trim() || `Type ${i + 1}`,
      length: +tr.querySelector('.mf-length').value, width: +tr.querySelector('.mf-width').value, countsAs: tr.querySelector('.mf-counts').value, share: +tr.querySelector('.mf-share').value || 0 }));
  }
  function runModules() {
    const out = el.querySelector('#mf-out');
    const r = api.moduleFit({ modules: readModules(), objective: el.querySelector('#mf-objective').value, rank: el.querySelector('#mf-rank').value,
      corridor: +el.querySelector('#mf-corridor').value, separation: +el.querySelector('#mf-sep').value });
    mfit = null;
    if (r.error) { out.innerHTML = `<div style="color:#b91c1c">${esc(r.error)}</div>`; return null; }
    const A = r.analysis || {};
    const f1 = (v) => (v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }));
    const analysis = `<div id="mf-analysis" style="padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:8px">
      <b>Step 1 · Boundary analysis</b>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:4px 12px;margin-top:4px;font-size:12px">
        <div>Plot area <b>${f1(A.plotArea)} m²</b></div><div>Buildable inside setbacks <b>${f1(A.buildableArea)} m²</b></div>
        <div>Buildable extent <b>${f1(A.length)} × ${f1(A.width)} m</b> (${esc(A.shape || '')})</div><div>Outline <b>${A.corners || '–'} corners</b>, longest edge ${f1(Math.max(...(A.edges || [0])))} m</div>
        <div>Facade length available <b>${f1(A.perimeter)} m</b></div><div>Plate depth needed <b>${f1(A.plateDepth)} m</b> (2 × ${f1(A.homeDepth)} m homes + ${f1(A.corridor)} m corridor)</div>
        <div>Double-loaded plate fits <b>${A.doubleLoaded ? 'yes' : 'no'}</b></div><div>Courtyard of a perimeter block <b>${A.courtyard ? f1(A.courtyard) + ' m²' : 'does not fit'}</b></div>
        <div>Bars that fit side by side <b>${A.maxBars ?? '–'}</b></div><div>Most GFA (FAR) <b>${A.maxGfa ? f1(A.maxGfa) + ' m²' : 'no FAR limit'}</b> · storeys ≤ ${A.maxStoreys ?? '–'}</div>
      </div>
      <div style="font-size:12px;color:#475569;margin-top:4px">Bar directions tried: ${(A.directions || []).map(esc).join(', ')}.${(A.notes || []).length ? ' ' + A.notes.map(esc).join(' ') : ''}</div></div>`;
    if (!r.options.length) { out.innerHTML = analysis + `<div style="color:#b45309">${r.notes.map(esc).join(' ')}</div>`; return null; }
    out.innerHTML = '';
    return () => showModules(r, analysis, out);
  }
  function showModules(r, analysis, out) {
    mfit = r;
    const mods = r.modules;
    const rows = r.options.map((o, i) => `<tr${i === 0 ? ' style="background:#f0fdf4"' : ''}>
      <td style="${TD};text-align:left"><b>${esc(o.name)}</b>${i === 0 ? ' <span style="color:#15803d;font-size:11px;font-weight:700">BEST FIT</span>' : ''}${o.facing?.width ? `<div data-mf-daylight style="font-size:11px;color:${o.facing.ok ? '#15803d' : '#b45309'}">Daylight across the ${esc(o.facing.what)} (${o.facing.width.toFixed(1)} m): ${o.facing.angle.toFixed(0)}° at ${o.floors} storeys, ${o.facing.ok ? 'within' : 'over'} the 25° guide${o.facing.ok ? '' : `; ${o.facing.maxFloors} storeys or a wider gap keep it`}</div>` : ''}</td>
      ${mods.map((m) => `<td style="${TD}">${o.counts[m.key]}</td>`).join('')}
      <td style="${TD}"><b>${o.homesPerFloor}</b></td><td style="${TD}">${(100 * o.efficiency).toFixed(1)}%</td><td style="${TD}">${o.leftover.toFixed(1)} m</td>
      <td style="${TD}">${o.floors}</td><td style="${TD}"><b>${n0(o.totalHomes)}</b></td><td style="${TD}">${o.far.toFixed(2)}</td>
      <td style="${TD}"><button type="button" data-mf-create="${i}" style="${BTN};background:#16a34a;padding:3px 10px">Create</button></td></tr>`).join('');
    out.innerHTML = analysis + `<b>Step 2 · Layouts, best fit first</b><div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><tr><th style="${TH};text-align:left">Floor plate</th>${mods.map((m) => `<th style="${TH}">${esc(m.label)}</th>`).join('')}<th style="${TH}">Homes / floor</th><th style="${TH}">Efficiency</th><th style="${TH}">Left</th><th style="${TH}">Storeys</th><th style="${TH}">Homes, all floors</th><th style="${TH}">FAR</th><th style="${TH}"></th></tr>${rows}</table></div>
      <div style="color:#475569;margin-top:6px">Ranked by ${esc(r.objectiveLabel.toLowerCase())} ${r.rank === 'total' ? 'on all floors' : 'on one floor'}. Left over = corridor frontage no whole home fits into (split between the two ends of each stretch). Corners and bar ends are kept for stairs and lifts. Storeys: the brief's height and storey limits and its FAR. Daylight: BRE 209's 25° guide from the lowest windows across the courtyard or the gap between bars (a screen, not a daylight study; run Analyse → Daylight on the created design).</div>
      <div style="color:#64748b;font-size:12px">Create adds the option as a new design with these exact homes on every floor; your current design stays as it is. Checks then test the escape distances and stairs like any plan.</div>`;
    out.querySelectorAll('[data-mf-create]').forEach((b) => (b.onclick = () => { if (api.createModuleOption(mfit.options[+b.dataset.mfCreate], mfit) !== false) close(); }));
  }
  function open() {
    if (!el) build();
    fill();
    el.style.display = 'flex';
  }
  function fill() {
    const d = api.towerDefaults(), rs = api.ruleSets();
    el.querySelector('#fit-code').innerHTML = rs.sets.map(([k, l]) => `<option value="${esc(k)}" ${k === rs.current ? 'selected' : ''}>${esc(l)}</option>`).join('');
    el.querySelector('#fit-code-info').innerHTML = rs.info.map(esc).join('<br>');
    el.querySelector('#fit-sep').value = d.separation;
    el.querySelector('#fit-plate').value = d.plate;
    el.querySelector('#fit-sep-basis').textContent = d.basis || '';
    el.querySelector('#fit-towers-out').innerHTML = '';
    el.querySelector('#fit-out').innerHTML = '';
    const md = api.moduleDefaults();
    drawModules(md.modules);
    el.querySelector('#mf-objective').innerHTML = Object.entries(md.objectives).map(([k, l]) => `<option value="${k}" ${k === md.objective ? 'selected' : ''}>${esc(l)}</option>`).join('');
    el.querySelector('#mf-corridor').value = md.corridor;
    el.querySelector('#mf-sep').value = md.separation;
    el.querySelector('#mf-out').innerHTML = '';
    proposal = null; fit = null; mfit = null;
  }
  function close() { if (el) el.style.display = 'none'; }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el && el.style.display !== 'none') close(); });
  return { open, close, toggle: () => (el && el.style.display !== 'none' ? close() : open()) };
}
