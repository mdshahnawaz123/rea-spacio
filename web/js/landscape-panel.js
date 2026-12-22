// Landscape panel: draw zones (lawn, planting, paving, road, water, play, pool deck), roof gardens and trees for the open
// design option; live figures (green %, canopy, areas, cost on your rates) and your own targets. Every edit has undo.
import { ZONE_KINDS, RATE_FIELDS, TARGET_FIELDS, makeZone, makeRoofGarden, makeTrees, settings, emptyLandscape } from './landscape.js';
import { PLANTS, MIXES, WATER_CLASSES, LAWN_LPM2D, SOURCES } from './plants-uae.js';
import { THEMES, PATTERNS, generateConcept, smoothRing, pathRing, scatterTrees, rng } from './landscape-organic.js';
import { GSF_FIELDS, GSF_DEFAULTS, GSF_PRECEDENT } from './landscape-community.js';
import { WATER_ORDER } from './landscape-planting.js';
import { PED_DEFAULTS, designPavement, applyPavement, clearPavement, shadeTrees } from './landscape-pedestrian.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const n0 = (v) => (fin(v) ? Math.round(v).toLocaleString('en-GB') : '—');
const n1 = (v) => (fin(v) ? v.toLocaleString('en-GB', { maximumFractionDigits: 1 }) : '—');

export function setupLandscape({ toast } = {}) {
  if (document.getElementById('landscape-btn')) return;
  const host = document.querySelector('.top-right-section');
  if (!host) return;
  const btn = document.createElement('button');
  btn.id = 'landscape-btn';
  btn.className = 'btn sm';
  btn.title = 'Landscape: lawns, planting, paving, water, play areas, roof gardens and trees';
  btn.textContent = 'Landscape';
  btn.dataset.i18n = 'top.landscape'; btn.dataset.i18nTitle = 'top.landscape_title';
  host.prepend(btn);

  const style = document.createElement('style');
  style.textContent = `
    #landscape { position: fixed; left: 76px; top: 64px; width: min(400px, calc(100vw - 92px)); max-height: calc(100vh - 84px);
      display: none; flex-direction: column; background: #fff; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px;
      box-shadow: 0 18px 50px rgba(15,23,42,.22); z-index: 1990; font: 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; }
    #landscape header { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid #e2e8f0; }
    #landscape .ls-body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
    #landscape h4 { margin: 0 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #475569; }
    #landscape .ls-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    #landscape select, #landscape input { font: inherit; padding: 4px 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; }
    #landscape input[type=number] { width: 80px; }
    #landscape button.ls { font: inherit; padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; cursor: pointer; }
    #landscape button.ls:hover { background: #eef2f7; }
    #landscape button.ls.on { background: #0f172a; color: #fff; border-color: #0f172a; }
    #landscape .ls-quiet { color: #64748b; font-size: 12px; } #landscape .ls-warn { color: #b45309; font-size: 12px; }
    #landscape .ls-tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    #landscape .ls-tile { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; }
    #landscape .ls-tile b { display: block; font-size: 16px; }
    #landscape table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
    #landscape td { padding: 3px 4px; border-bottom: 1px solid #f1f5f9; }
    #landscape td.num { text-align: right; }
    #landscape .sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; border: 1px solid rgba(0,0,0,.15); }
    #landscape details summary { cursor: pointer; font-weight: 600; color: #334155; }
    #landscape.drawing .ls-body { display: none; }
    #landscape .ls-drawing { display: none; color: #0f172a; font-size: 12px; padding: 0 14px 10px; }
    #landscape.drawing .ls-drawing { display: block; }
    #landscape .grid2 { display: grid; grid-template-columns: 1fr auto; gap: 4px 8px; align-items: center; margin-top: 6px; }`;
  document.head.appendChild(style);

  const plantById = Object.fromEntries(PLANTS.map((p) => [p.id, p]));
  const speciesOptions = ['tree', 'palm'].map((form) => `<optgroup label="${form === 'tree' ? 'Trees' : 'Palms'}">${PLANTS.filter((p) => p.form === form)
    .map((p) => `<option value="${esc(p.id)}">${esc(p.common)} (${esc(p.botanical)})${p.origin === 'native' ? '' : ' · adapted'}</option>`).join('')}</optgroup>`).join('');
  const themeOptions = Object.entries(THEMES).filter(([k]) => MIXES[k]).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  const srcTitle = (k) => SOURCES[k]?.title || '';
  const kindOptions = Object.entries(ZONE_KINDS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  const panel = document.createElement('div');
  panel.id = 'landscape';
  panel.innerHTML = `
    <header><b>Landscape</b><button class="ls" id="ls-close" aria-label="Close">×</button></header>
    <div class="ls-drawing" id="ls-drawing"></div>
    <div class="ls-body">
      <section id="ls-concept"><h4>Organic concept · UAE native planting</h4>
        <div class="ls-row"><select id="ls-pattern" aria-label="Layout pattern" style="max-width:100%">${Object.entries(PATTERNS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
        <div class="ls-quiet" id="ls-pattern-about" style="margin:4px 0 6px"></div>
        <div class="ls-row"><select id="ls-theme" aria-label="Landscape theme">${themeOptions}</select>
          <button class="ls on" id="ls-generate" title="Lay out planting beds, paths, a wadi or water and tree groves on the open ground of this design">Generate</button>
          <button class="ls" id="ls-shuffle" title="Another layout of the same theme">Shuffle</button></div>
        <div class="ls-quiet" id="ls-theme-about" style="margin-top:4px"></div>
      </section>
      <section id="ls-ped"><h4>Pedestrian pavement · from the 3D model</h4>
        <div class="ls-row"><label>Main <input id="ls-ped-main" type="number" min="1.2" max="12" step="0.1" value="${PED_DEFAULTS.main}" aria-label="Main path width"> m</label>
          <label>Secondary <input id="ls-ped-sec" type="number" min="1.2" max="12" step="0.1" value="${PED_DEFAULTS.secondary}" aria-label="Secondary path width"> m</label>
          <select id="ls-ped-style" aria-label="Route style"><option value="soft">Curved corners</option><option value="direct">Straight runs</option></select></div>
        <div class="ls-row" style="margin-top:6px"><button class="ls on" id="ls-ped-design" title="Sidewalk along the street, a route from every entrance to the street around the buildings, shortcuts between buildings, a route to the surface car park and an apron at each door">Design pavement</button>
          <button class="ls" id="ls-ped-shade" title="Trees beside the routes, using the species and spacing chosen under Trees">Shade trees along paths</button>
          <button class="ls" id="ls-ped-clear" title="Remove the designed pavement and its shade trees">Remove</button></div>
        <div class="ls-quiet" style="margin-top:4px">Reads your model: the buildings, their ground-floor doors on outer facades, the street side of the plot and the surface car park. Widths are yours to set.</div>
        <div id="ls-ped-result" style="margin-top:6px"></div>
      </section>
      <section><h4>Zones</h4>
        <div class="ls-row"><select id="ls-kind">${kindOptions}</select>
          <button class="ls" id="ls-draw" title="Click corners on the ground, Enter or the first corner to finish">Draw outline</button>
          <button class="ls" id="ls-rect" title="Drag a rectangle on the ground">Rectangle</button></div>
        <div class="ls-row" style="margin-top:6px"><label title="Round the corners of a drawn outline into curves"><input type="checkbox" id="ls-smooth" checked> Curved outline</label>
          <label>Path <input id="ls-path-w" type="number" min="0.6" max="40" step="0.2" value="2.4" aria-label="Path width"> m</label>
          <button class="ls" id="ls-path" title="Click along the route; the path winds gently between your points. Uses the chosen type if it is paving, road, gravel, wadi or water, otherwise paving.">Winding path</button></div>
        <div class="ls-row" style="margin-top:6px"><button class="ls" id="ls-roof">Roof garden on selected building</button></div>
      </section>
      <section><h4>Trees</h4>
        <div class="ls-row"><select id="ls-species" aria-label="Tree species" style="max-width:100%"><option value="">No species (generic tree)</option>${speciesOptions}</select></div>
        <div class="ls-quiet" id="ls-species-note"></div>
        <div class="ls-row" style="margin-top:6px"><label>Crown <input id="ls-canopy" type="number" min="1" max="30" step="0.5" value="6"> m</label>
          <button class="ls" id="ls-trees" title="Click each tree position (2 or more), Enter to finish">Place trees</button></div>
        <div class="ls-row" style="margin-top:6px"><label>Every <input id="ls-spacing" type="number" min="2" max="100" step="1" value="8"> m</label>
          <button class="ls" id="ls-row" title="Click along a line (street, edge), Enter to finish">Tree row</button>
          <button class="ls" id="ls-clear-trees">Remove all trees</button></div>
        <div class="ls-row" style="margin-top:6px"><button class="ls" id="ls-grove" title="Draw an outline; trees of the chosen theme's species mix are scattered naturally inside it">Grove (natural mix)</button></div>
      </section>
      <div id="ls-hint" class="ls-quiet"></div>
      <section><h4>Figures</h4><div id="ls-figures"></div></section>
      <section><h4>Planting</h4><div id="ls-planting"></div></section>
      <section><h4>Community experience</h4><div id="ls-community"></div></section>
      <section><h4>Zones in this design</h4><div id="ls-list"></div></section>
      <details id="ls-settings"><summary>Your rates and targets</summary>
        <div class="ls-quiet" style="margin-top:6px">Rates start at 0: enter your own. Targets are your project assumptions, not authority rules.</div>
        <div class="grid2">${RATE_FIELDS.map(([k, l, u]) => `<label for="ls-rate-${k}">${esc(l)} <span class="ls-quiet">${esc(u)}</span></label><input id="ls-rate-${k}" data-rate="${k}" type="number" min="0" step="any">`).join('')}</div>
        <div class="grid2" style="margin-top:8px">${TARGET_FIELDS.map(([k, l, u]) => `<label for="ls-target-${k}">${esc(l)} <span class="ls-quiet">${esc(u)}</span></label><input id="ls-target-${k}" data-target="${k}" type="number" min="0" step="any" placeholder="none">`).join('')}</div>
      </details>
      <details id="ls-gsf"><summary>Green Space Factor: surface factors</summary>
        <div class="ls-quiet" style="margin-top:6px">The Malmö (Bo01) method: each surface area × its factor, added up and divided by the plot area. Vegetation on the ground and open water count 1, sealed surfaces 0, green roofs 0.6. Gravel mulch and wadi beds are not in the published list: enter your own factor (0 to 1).</div>
        <div class="grid2">${GSF_FIELDS.map(([k, l]) => `<label for="ls-gsf-${k}">${esc(l)}</label><input id="ls-gsf-${k}" data-gsf="${k}" type="number" min="0" max="1" step="0.05" placeholder="${GSF_DEFAULTS[k] == null ? 'enter yours' : GSF_DEFAULTS[k]}">`).join('')}</div>
      </details>
      <details id="ls-water"><summary>Irrigation figures</summary>
        <div class="ls-quiet" style="margin-top:6px">Concept-stage figures in litres per day. Grey values are published guideline figures (hover for the source); type your own to replace them. Empty with no grey value means no published figure was found: enter yours.</div>
        <div class="grid2"><label for="ls-w-lawn">Lawn <span class="ls-quiet">L/m²/day</span></label><input id="ls-w-lawn" data-water="lawn" type="number" min="0" step="any">
          ${WATER_ORDER.map((k) => `<label for="ls-w-bed-${k}">Planting bed, ${esc((WATER_CLASSES[k]?.label || k).toLowerCase())} <span class="ls-quiet">L/m²/day</span></label><input id="ls-w-bed-${k}" data-water="bed:${k}" type="number" min="0" step="any">`).join('')}
          ${WATER_ORDER.map((k) => `<label for="ls-w-tree-${k}">Tree, ${esc((WATER_CLASSES[k]?.label || k).toLowerCase())} <span class="ls-quiet">L/tree/day</span></label><input id="ls-w-tree-${k}" data-water="tree:${k}" type="number" min="0" step="any">`).join('')}</div>
      </details>
    </div>`;
  document.body.appendChild(panel);
  const $ = (id) => document.getElementById(id);
  const S = () => window.S;
  const hook = (window.__landscape = { open: false });

  const design = () => window.alt?.();
  function edit(fn) {
    const a = design();
    if (!a) { toast?.('Open or create a design first.'); return false; }
    if (S().preview != null) { toast?.('This is a preview. Use "Add as design" first.'); return false; }
    window.pushUndo?.();
    a.landscape = a.landscape || emptyLandscape();
    fn(a.landscape, a);
    window.commit?.();
    return true;
  }
  const hint = (t) => ($('ls-hint').textContent = t || '');
  const tool = (t, onShape, onPath, msg) => {
    if (!design()) { toast?.('Open or create a design first.'); return; }
    window.setTool?.(t);
    window.sceneView?.('top');
    window.__landscapeShape = onShape || null; // set after setTool (which clears them)
    window.__landscapePath = onPath || null;
    hint(msg);
    // while drawing, shrink to the title bar so the plot is free; it opens again when the drawing ends
    $('ls-drawing').textContent = msg;
    panel.classList.add('drawing');
  };
  const done = (ok) => { if (ok) { window.setTool?.('select'); hint(''); } return ok; };

  let smoothNext = false; // only outlines drawn point by point are curved; rectangles stay rectangles
  const zoneShape = (ring) => {
    try { const z = makeZone($('ls-kind').value, smoothNext ? smoothRing(ring) : ring, smoothNext ? { organic: true } : {}); return done(edit((L) => L.zones.push(z))); }
    catch (e) { toast?.(e.message); return false; }
  };
  $('ls-draw').onclick = () => (smoothNext = $('ls-smooth').checked, tool)('draw', zoneShape, null, `Drawing ${ZONE_KINDS[$('ls-kind').value].label.toLowerCase()}: click corners, Enter or the first corner to finish, Esc to cancel.`);
  $('ls-rect').onclick = () => (smoothNext = false, tool)('rect', zoneShape, null, `Drag a rectangle for ${ZONE_KINDS[$('ls-kind').value].label.toLowerCase()}. Esc to cancel.`);
  $('ls-roof').onclick = () => {
    const a = design(), m = a?.masses?.find((x) => x.id === S().sel);
    const kind = ZONE_KINDS[$('ls-kind').value]?.soft ? $('ls-kind').value : 'planting';
    try {
      const z = makeRoofGarden(m, kind);
      if (a.landscape?.zones?.some((v) => v.level === 'roof' && v.massId === m.id)) { toast?.('This building already has a roof garden.'); return; }
      edit((L) => L.zones.push(z));
    } catch (e) { toast?.(e.message); }
  };
  const treePath = (spacing) => (def) => {
    try {
      const trees = makeTrees(def.points, { canopy: Number($('ls-canopy').value), spacing, species: $('ls-species').value || null });
      return done(edit((L) => L.trees.push(...trees)));
    } catch (e) { toast?.(e.message); return false; }
  };
  $('ls-trees').onclick = () => tool('path', null, treePath(null), 'Click each tree position (2 or more), then Enter. Esc to cancel.');
  $('ls-row').onclick = () => tool('path', null, treePath(Number($('ls-spacing').value)), 'Click along the line for the tree row, then Enter. Esc to cancel.');
  // ---- organic tools
  const theme = () => $('ls-theme').value;
  const aboutTheme = () => { const T = THEMES[theme()], m = MIXES[theme()]; $('ls-theme-about').textContent = T ? `${T.about} Trees: ${(m?.trees || []).map(([id]) => plantById[id]?.common || id).join(', ')}.` : ''; };
  $('ls-theme').onchange = aboutTheme; aboutTheme();
  const aboutPattern = () => { $('ls-pattern-about').textContent = PATTERNS[$('ls-pattern').value]?.about || ''; };
  $('ls-pattern').onchange = aboutPattern; aboutPattern();
  const streetPoint = () => { const st = S().project?.site, r = st?.plot, i = st?.frontEdges?.[0]; if (!Array.isArray(r) || !Number.isInteger(i) || !r[i]) return null; const a = r[i], b = r[(i + 1) % r.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  function generate(shuffle) {
    const a = design();
    if (!a) { toast?.('Open or create a design first.'); return; }
    const prev = a.landscape?.concept;
    const pattern = $('ls-pattern').value;
    const seed = prev?.theme === theme() && (prev.pattern || 'garden') === pattern ? (shuffle ? prev.seed + 1 : prev.seed) : 1;
    let c;
    try { c = generateConcept(S().D, { theme: theme(), pattern, seed, mixes: MIXES, plants: PLANTS, streetPoint: streetPoint() }); } catch (e) { toast?.(e.message); return; }
    const had = (a.landscape?.zones || []).some((z) => z.level !== 'roof') || (a.landscape?.trees || []).length;
    if (edit((L) => { L.zones = [...c.zones, ...(L.zones || []).filter((z) => z.level === 'roof')]; L.trees = c.trees; L.concept = { theme: c.theme, pattern: c.pattern, seed: c.seed }; delete L.pedestrian; }))
      toast?.(`${PATTERNS[c.pattern].label.split(' (')[0]}, ${THEMES[c.theme].label.split(' (')[0].toLowerCase()}: ${c.zones.length} zones and ${c.trees.length} trees.${had ? ' Undo brings back the previous landscape.' : ''}${c.notes.length ? ' ' + c.notes.join(' ') : ''}`);
  }
  $('ls-generate').onclick = () => generate(false);
  $('ls-shuffle').onclick = () => generate(true);
  $('ls-path').onclick = () => {
    const sel = $('ls-kind').value, kind = ['paving', 'road', 'gravel', 'wadi', 'water'].includes(sel) ? sel : 'paving';
    tool('path', null, (def) => {
      try {
        const ring = pathRing(def.points, Number($('ls-path-w').value), rng(Date.now() % 100000), { meander: $('ls-smooth').checked });
        const z = makeZone(kind, ring, { organic: true, path: true });
        return done(edit((L) => L.zones.push(z)));
      } catch (e) { toast?.(e.message); return false; }
    }, `Winding ${ZONE_KINDS[kind].label.toLowerCase()}: click along the route (2 or more points), then Enter. Esc to cancel.`);
  };
  $('ls-grove').onclick = () => tool('draw', (ring) => {
    try {
      const mix = MIXES[theme()];
      const region = [{ outer: smoothRing(ring), holes: [] }];
      const trees = scatterTrees(region, mix.trees, plantById, rng(Date.now() % 100000), { areaPerTree: THEMES[theme()].areaPerTree });
      if (!trees.length) { toast?.('The outline is too small for a tree.'); return false; }
      return done(edit((L) => L.trees.push(...trees)));
    } catch (e) { toast?.(e.message); return false; }
  }, null, `Grove of ${THEMES[theme()].label.toLowerCase()} trees: click the corners of the area, Enter or the first corner to finish. Esc to cancel.`);
  const speciesNote = () => {
    const p = plantById[$('ls-species').value];
    if (p) $('ls-canopy').value = p.canopy_m;
    $('ls-species-note').textContent = p ? `${p.origin === 'native' ? 'Native' : 'Adapted'} · ${(WATER_CLASSES[p.water]?.label || p.water).toLowerCase()} water · crown about ${p.canopy_m} m, height about ${p.height_m} m. ${p.note || ''}` : '';
  };
  $('ls-species').onchange = speciesNote;
  // ---- pedestrian pavement from the model
  $('ls-ped-design').onclick = () => {
    if (!design()) { toast?.('Open or create a design first.'); return; }
    let des;
    try { des = designPavement(S().project, S().D, { main: Number($('ls-ped-main').value), secondary: Number($('ls-ped-sec').value), style: $('ls-ped-style').value }); }
    catch (e) { toast?.(e.message); return; }
    if (edit((L) => applyPavement(L, des)))
      toast?.(`Pavement designed: ${des.connected} of ${des.entrances} entrance${des.entrances === 1 ? '' : 's'} connected, ${des.routes.length} route${des.routes.length === 1 ? '' : 's'}.${des.blocked.length ? ' ' + des.blocked.length + ' could not be reached: see the panel.' : ''}`);
  };
  $('ls-ped-shade').onclick = () => {
    const a = design();
    if (!a?.landscape?.pedestrian) { toast?.('Design the pedestrian pavement first.'); return; }
    const species = $('ls-species').value || (plantById.sidr ? 'sidr' : PLANTS.find((p) => p.form === 'tree')?.id);
    try {
      const trees = shadeTrees(a.landscape, S().D, { species, spacing: Number($('ls-spacing').value), plants: PLANTS });
      if (!trees.length) { toast?.('No room for trees beside the routes.'); return; }
      if (edit((L) => { L.trees = [...(L.trees || []).filter((t) => !t.ped), ...trees]; })) toast?.(`${trees.length} ${plantById[species]?.common || ''} shade trees placed beside the routes.`);
    } catch (e) { toast?.(e.message); }
  };
  $('ls-ped-clear').onclick = () => { if (design()?.landscape?.pedestrian) edit((L) => clearPavement(L)); };
  $('ls-clear-trees').onclick = () => { if (design()?.landscape?.trees?.length) edit((L) => { L.trees = []; }); };

  panel.addEventListener('change', (e) => {
    const r = e.target.dataset.rate, t = e.target.dataset.target, w = e.target.dataset.water, g = e.target.dataset.gsf;
    if (!r && !t && !w && !g) return;
    const v = e.target.value === '' ? null : Number(e.target.value);
    if (v !== null && (!fin(v) || v < 0)) { toast?.('Enter a number of 0 or more.'); render(); return; }
    if (g && v !== null && v > 1) { toast?.('A surface factor is between 0 and 1.'); render(); return; }
    window.pushUndo?.();
    const cur = settings(S().project);
    cur.gsf = { ...(S().project.landscape?.gsf || {}) }; // only the factors the user entered are saved
    if (g) { if (v === null) delete cur.gsf[g]; else cur.gsf[g] = v; }
    else if (r) cur.rates[r] = v ?? 0; else if (t) cur.targets[t] = v;
    else if (w === 'lawn') cur.water.lawn_lpm2d = v;
    else { const [what, cls] = w.split(':'); cur.water[what === 'bed' ? 'bed_lpm2d' : 'tree_lpd'][cls] = v; }
    S().project.landscape = cur;
    window.commit?.();
  });
  panel.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del-zone]');
    if (del) edit((L) => { L.zones = L.zones.filter((z) => z.id !== del.dataset.delZone); });
  });

  function render() {
    if (!hook.open) return;
    if (S().tool === 'select' && panel.classList.contains('drawing')) { panel.classList.remove('drawing'); hint(''); }
    const LF = S().D?.landscape, a = design();
    if (!LF || !a) { $('ls-figures').innerHTML = '<span class="ls-quiet">Open a design to add landscape.</span>'; $('ls-list').innerHTML = ''; return; }
    const st = settings(S().project);
    $('ls-figures').innerHTML = `
      <div class="ls-tiles">
        <div class="ls-tile"><b>${n1(LF.greenPct)}%</b>green area</div>
        <div class="ls-tile"><b>${n1(LF.canopyPct)}%</b>tree canopy</div>
        <div class="ls-tile"><b>${LF.trees}</b>trees</div>
      </div>
      <table style="margin-top:6px"><tbody>
        <tr><td>Open ground (plot − buildings)</td><td class="num">${n0(LF.openArea)} m²</td></tr>
        <tr><td>Softscape (lawn + planting)</td><td class="num">${n0(LF.groundSoft)} m²</td></tr>
        <tr><td>Hardscape (paving, roads, play, pool deck)</td><td class="num">${n0(LF.hard)} m²</td></tr>
        <tr><td>Dry landscape (gravel, wadi)</td><td class="num">${n0(LF.dry)} m²</td></tr>
        <tr><td>Water</td><td class="num">${n0(LF.water)} m²</td></tr>
        <tr><td>Roof gardens</td><td class="num">${n0(LF.roofSoft)} m²</td></tr>
        <tr><td>Not yet landscaped</td><td class="num">${n0(LF.unassigned)} m²</td></tr>
        <tr><td><b>Landscape cost</b></td><td class="num"><b>${LF.ratesEntered ? `${n0(LF.cost)} AED` : '<span class="ls-quiet">enter your rates</span>'}</b></td></tr>
      </tbody></table>
      ${LF.issues.map((i) => `<div class="ls-warn">${esc(i)}</div>`).join('')}`;
    const PF = LF.planting, ir = PF?.irrigation;
    if (PF) {
      const rows = PF.schedule.map((r) => `<tr><td>${r.plant ? `${esc(r.plant.common)} <span class="ls-quiet"><i>${esc(r.plant.botanical)}</i>${r.plant.origin === 'native' ? '' : ' · adapted'}</span>` : '<span class="ls-quiet">No species chosen</span>'}</td><td class="num">${r.count}</td></tr>`).join('');
      $('ls-planting').innerHTML = PF.trees || ir.irrigatedArea > 0 ? `
        <div class="ls-tiles">
          <div class="ls-tile"><b>${PF.nativePct == null ? '—' : n1(PF.nativePct) + '%'}</b>native trees</div>
          <div class="ls-tile"><b>${ir.lpd > 0 || ir.complete ? n1(ir.m3d) : '—'}</b>m³/day irrigation</div>
          <div class="ls-tile"><b>${ir.irrigatedArea > 0 ? n1((ir.lawnLpd + ir.bedLpd) / ir.irrigatedArea) : '—'}</b>L/m²/day on beds and lawn</div>
        </div>
        ${ir.complete ? '' : `<div class="ls-warn">Irrigation is not complete: ${esc([...(ir.missing.length ? ['no figure for ' + ir.missing.join('; ')] : []), ...(PF.unspecified ? [PF.unspecified + ' tree' + (PF.unspecified === 1 ? ' has' : 's have') + ' no species'] : [])].join('. '))}. Open “Irrigation figures” to enter yours.</div>`}
        ${ir.anyDefault ? '<div class="ls-quiet">Uses published guideline figures where you have not entered your own. Concept stage only: confirm with your landscape architect and the authority.</div>' : ''}
        ${rows ? `<details style="margin-top:6px"><summary>Tree species (${PF.trees})</summary><table><tbody>${rows}</tbody></table></details>` : ''}`
        : '<span class="ls-quiet">Choose a species when placing trees, or generate an organic concept, to see the native share and irrigation demand.</span>';
      const ph = (rate, src) => { const has = rate.value != null && !rate.own; return [has ? String(rate.value) : 'enter yours', has ? `Published figure: ${srcTitle(src)}` : 'No published figure found']; };
      const setW = (id, own, rate, src) => { const i = $(id); if (!i) return; const [p, title] = ph(rate, src); i.placeholder = p; i.title = title; if (document.activeElement !== i) i.value = own ?? ''; };
      setW('ls-w-lawn', st.water.lawn_lpm2d, PF.rates.lawn, LAWN_LPM2D?.source);
      for (const k of WATER_ORDER) { setW(`ls-w-bed-${k}`, st.water.bed_lpm2d[k], PF.rates.bed[k], WATER_CLASSES[k]?.source); setW(`ls-w-tree-${k}`, st.water.tree_lpd[k], PF.rates.tree[k], WATER_CLASSES[k]?.source); }
    }
    if (LF.concept && document.activeElement !== $('ls-theme') && THEMES[LF.concept.theme] && MIXES[LF.concept.theme] && $('ls-theme').dataset.synced !== a.id) { $('ls-theme').value = LF.concept.theme; $('ls-theme').dataset.synced = a.id; aboutTheme(); }
    const CF = LF.community;
    if (CF) {
      const named = (k) => (GSF_FIELDS.find((f) => f[0] === k)?.[1] || k).toLowerCase();
      $('ls-community').innerHTML = LF.empty ? '<span class="ls-quiet">Add landscape to see how the open space serves the homes.</span>' : `
        <div class="ls-tiles">
          <div class="ls-tile" title="Each surface area × its factor, divided by the plot area. Bo01 in Malmö asked for at least ${GSF_PRECEDENT} on each lot."><b>${CF.gsf.toFixed(2)}</b>Green Space Factor</div>
          <div class="ls-tile"><b>${CF.sharedPerHome == null ? '—' : n1(CF.sharedPerHome)}</b>m² open space per home</div>
          <div class="ls-tile"><b>${CF.hasPlay ? n0(CF.worstPlay.playDistance) + ' m' : '—'}</b>${CF.hasPlay ? 'farthest building to play' : 'no play area yet'}</div>
        </div>
        <table style="margin-top:6px"><tbody>
          <tr><td>Shared open space (all landscape except roads)</td><td class="num">${n0(CF.shared)} m² · ${n1(CF.sharedPct)}% of plot</td></tr>
          <tr><td>Play area</td><td class="num">${n0(CF.playArea)} m²${CF.playPerHome != null && CF.playArea ? ` · ${n1(CF.playPerHome)} m² per home` : ''}</td></tr>
          <tr><td>Homes in this design</td><td class="num">${n0(CF.homes)}</td></tr>
        </tbody></table>
        ${CF.gsfMissing.length ? `<div class="ls-warn">The Green Space Factor counts ${esc(CF.gsfMissing.map(named).join(' and '))} as 0: the published method has no factor for ${CF.gsfMissing.length === 1 ? 'it' : 'them'}. Set yours under “Green Space Factor: surface factors”.</div>` : ''}
        <div class="ls-quiet">For comparison: Bo01 in Malmö asked for a Green Space Factor of at least ${GSF_PRECEDENT} on each lot; about 40% of Culdesac Tempe is plazas, paseos and other shared space. These are precedents, not rules for your plot.</div>`;
      const own = S().project.landscape?.gsf || {};
      for (const [k] of GSF_FIELDS) { const i = $(`ls-gsf-${k}`); if (i && document.activeElement !== i) i.value = own[k] ?? ''; }
    }
    if (LF.concept?.pattern && PATTERNS[LF.concept.pattern] && $('ls-pattern').dataset.synced !== a.id) { $('ls-pattern').value = LF.concept.pattern; $('ls-pattern').dataset.synced = a.id; aboutPattern(); }
    const PD = LF.pedestrian;
    if (PD) {
      const street = PD.routes.filter((r) => r.kind === 'street'), other = PD.routes.filter((r) => r.kind !== 'street');
      $('ls-ped-result').innerHTML = `
        <div class="ls-tiles">
          <div class="ls-tile"><b>${PD.connected} of ${PD.entrances}</b>entrances connected</div>
          <div class="ls-tile"><b>${n0(PD.length)} m</b>of pavement</div>
          <div class="ls-tile"><b>${n1(PD.shadedPct)}%</b>in tree shade</div>
        </div>
        <table style="margin-top:6px"><tbody>
          ${street.map((r) => `<tr><td>${esc(r.building)} · ${esc(r.door)}</td><td class="num">${n0(r.length)} m to the street</td><td class="num">${n1(r.width)} m wide</td></tr>`).join('')}
          ${other.map((r) => `<tr><td>${esc(r.building)} → ${r.kind === 'parking' ? 'car park' : esc(r.toBuilding || 'next building')}</td><td class="num">${n0(r.length)} m</td><td class="num">${n1(r.width)} m wide</td></tr>`).join('')}
          ${PD.sidewalks.map((w) => `<tr><td>Sidewalk along the street</td><td class="num">${n0(w.length)} m</td><td class="num">${n1(PD.settings.main)} m wide</td></tr>`).join('')}
        </tbody></table>`;
      if ($('ls-ped').dataset.synced !== a.id) {
        $('ls-ped-main').value = PD.settings.main; $('ls-ped-sec').value = PD.settings.secondary; $('ls-ped-style').value = PD.settings.style; $('ls-ped').dataset.synced = a.id;
      }
    } else $('ls-ped-result').innerHTML = '';
    const pedZones = LF.zones.filter((z) => z.ped), pedArea = pedZones.reduce((t, z) => t + z.area, 0);
    const zs = LF.zones.filter((z) => ZONE_KINDS[z.kind] && !z.ped); // a saved zone of an unknown type is reported in issues, not listed; the pedestrian pavement is one row
    const pedRow = pedZones.length ? `<tr><td><span class="sw" style="background:${ZONE_KINDS.paving.css}"></span>Pedestrian pavement (sidewalk, routes, door aprons)</td><td class="num">${n0(pedArea)} m²</td><td class="num"></td></tr>` : '';
    $('ls-list').innerHTML = zs.length || pedRow ? `<table><tbody>${pedRow}${zs.map((z) => `<tr><td><span class="sw" style="background:${ZONE_KINDS[z.kind].css}"></span>${esc(ZONE_KINDS[z.kind].label)}${z.level === 'roof' ? ' (roof)' : ''}</td>
      <td class="num">${n0(z.area)} m²</td><td class="num"><button class="ls" data-del-zone="${esc(z.id)}" title="Delete">×</button></td></tr>`).join('')}</tbody></table>`
      : '<span class="ls-quiet">No zones yet. Pick a type and draw it on the plot.</span>';
    for (const [k] of RATE_FIELDS) { const i = $(`ls-rate-${k}`); if (document.activeElement !== i) i.value = st.rates[k] || ''; }
    for (const [k] of TARGET_FIELDS) { const i = $(`ls-target-${k}`); if (document.activeElement !== i) i.value = st.targets[k] ?? ''; }
  }
  window.__landscapePanelRefresh = render;
  const close = () => { panel.style.display = 'none'; hook.open = false; };
  $('ls-close').onclick = close;
  btn.onclick = () => { if (hook.open) { close(); return; } panel.style.display = 'flex'; hook.open = true; render(); };
}
