// The tools of the project screen: eight main ones in the bottom bar and everything else in one searchable list,
// "All tools". The list does not copy buttons: the real buttons, with their own ids and work, stand in it.
import { H } from './util.js';
import { webHasNoAi } from './ai-consent.js';
import { webOnly } from './desktop-only.js';
import { tr, applyTranslations, onLocaleChange } from './i18n.js';
import { VIEW_TOOLS } from './view-only.js';

const icon = (n) => `<svg class="li" aria-hidden="true"><use href="#li-${n}"/></svg>`;

/** Bottom bar, in order. On a phone only those with phone: true stay; the others are in the list. */
export const MAIN = [
  { id: 'btool-plot', icon: 'plot', name: 'Plot' }, { id: 'btool-building', icon: 'building', name: 'Building' },
  { id: 'tool-plans', icon: 'floors', name: 'Floor plans', phone: true }, { id: 'tool-studies', icon: 'sun', name: 'Studies' },
  { id: 'btn-upgrade', icon: 'money', name: 'Money', phone: true }, { id: 'btn-options', icon: 'columns', name: 'Compare', phone: true },
  { id: 'tool-export', icon: 'export', name: 'Export' }, { id: 'btn-all-tools', icon: 'more', name: 'All tools', phone: true },
];

/** The list. sel: a button of the page; id + run: a row of its own. w: other words people use for it, in English and Arabic. */
export const GROUPS = [
  ['start', 'Start', [
    { key: 'view.own_copy', id: 'at-own-copy', viewer: true, icon: 'layers', name: 'Make my own copy', d: 'A project of your own with everything in it. You can change it; the shared one stays as it is.', w: 'duplicate copy edit change mine نسخة', run: 'own-copy' },
    { sel: '#btn-quick-start', icon: 'fit', name: 'Quick start', d: 'From the plot size to building options on one short form.', w: 'new wizard generate options size width depth floors villa house apartment tower begin بداية فيلا' },
    { id: 'at-villa', icon: 'roof', name: 'Villas and houses', d: 'Quick start for a villa plot: one house or a row of houses.', w: 'villa house townhouse home residence فيلا بيت', run: 'villa' },
    { sel: '#btool-describe', icon: 'describe', name: 'Describe the building', d: 'Write what you need in words; the building is made from it. No AI.', w: 'text requirements brief write وصف' },
    { sel: '#btn-top-residential', icon: 'building', name: 'Housing step by step', d: 'Plot, homes, cores and parking for a residential site, one step at a time.', w: 'residential workflow apartments flats masterplan سكني' },
    { sel: '#at-finder', id: 'at-finder', icon: 'layers', name: 'Find more options', d: 'Tries many layouts on this plot and lists the best ones.', w: 'optimise optimizer pareto generate alternatives best', run: 'finder' },
    { id: 'at-undo', icon: 'undo', name: 'Undo', d: 'Takes back the last change. Also Ctrl+Z.', w: 'back mistake restore revert ctrl z تراجع', run: 'undo' },
    { id: 'at-redo', icon: 'rotate', name: 'Redo', d: 'Brings back what you undid. Also Ctrl+Y.', w: 'forward again ctrl y إعادة', run: 'redo' },
  ]],
  ['plot', 'Plot and place', [
    { main: 'btool-plot', d: 'Draw the plot on the ground.', w: 'land site boundary parcel draw rectangle أرض قطعة' },
    { sel: '.spacio-dock-btn[data-drawer="plot"]', icon: 'plot', name: 'Plot size and limits', d: 'Type the size, corners, road sides, setbacks, FAR and coverage.', w: 'setback zoning far coverage boundary regulations dimensions typologies courtyard slab ارتداد' },
    { sel: '.spacio-dock-btn[data-drawer="basemap"]', icon: 'map', name: 'Map', d: 'Find the place on the street map and draw the plot there.', w: 'location address street satellite osm خريطة' },
    { sel: '#btool-globe', icon: 'map', name: 'Map picture under the model', d: 'Show the street map or your own site picture on the ground.', w: 'layer aerial photo survey basemap' },
    { id: 'at-surroundings', icon: 'building', name: 'Surroundings and levels', d: 'Bring in neighbours, roads and ground levels, or set the site by hand.', w: 'site context neighbours import osm terrain topography', run: 'site' },
    { sel: '#btool-roads', icon: 'road', name: 'Streets', d: 'Draw streets with lanes, pavements, trees and parking.', w: 'road lane pavement sidewalk شارع' },
    { sel: '#btool-street-section', icon: 'ruler', name: 'Street section', d: 'Cut through a street, to scale, with kerb heights.', w: 'cross section kerb profile' },
    { sel: '#btool-terrain', icon: 'hill', name: 'Sample slope', d: 'Changes the ground to a made-up slope, or back to flat.', w: 'terrain hill ground level topography flat' },
    { sel: '.spacio-dock-btn[data-drawer="assets"]', icon: 'import', name: 'Import DXF, Rhino or a picture', d: 'Bring in a plan, a plot outline or a site picture.', w: 'assets import dwg dxf 3dm geojson kml upload file image استيراد' },
    { sel: '#btn-top-upload', icon: 'import', name: 'Import a file', d: 'Open a DXF or project file from this computer.', w: 'upload open load dxf json' },
    { sel: '#btool-ref-model', icon: 'cube', name: 'Reference model', d: 'Show an OBJ or IFC file beside your design. It is not changed.', w: 'ifc obj import neighbour existing building' },
    { sel: '#btn-mt', icon: 'block', name: 'Model from ArchiTwin Hub', d: 'Bring in a real IFC model that ArchiTwin Hub has read.', w: 'bim ifc twin bridge' },
  ]],
  ['building', 'Add a building', [
    { main: 'btool-building', d: 'Draw a building as a rectangle, any shape or a line.', w: 'block tower massing volume add new مبنى' },
    { sel: '#btool-cloud', icon: 'block', name: 'Add a block', d: 'Puts a simple 6-floor building on the plot at once. Undo takes it back.', w: 'box preset massing volume' },
    { sel: '#btool-link', icon: 'line', name: 'Line building', d: 'Click a line and the building follows it.', w: 'bar slab path curve' },
    { sel: '#btool-draw', icon: 'pencil', name: 'Draw an outline', d: 'Click the corners of a building one by one.', w: 'polygon sketch corners shape' },
  ]],
  ['change', 'Change a building', [
    { sel: '.spacio-dock-btn[data-drawer="inspector"]', icon: 'info', name: 'Building details', d: 'Name, use, number of floors and floor height of the building you select.', w: 'inspector inspect storeys height floors use properties طوابق' },
    { sel: '#btool-pushpull', icon: 'pushpull', name: 'Push / pull', d: 'Drag any wall or roof in or out.', w: 'extrude move wall face stretch' },
    { sel: '#btool-terrace', icon: 'terrace', name: 'Terrace', d: 'Set the upper floors back, or let them reach out.', w: 'step setback stepped cantilever balcony شرفة' },
    { id: 'at-facade', icon: 'facade', name: 'Facade', d: 'Windows, glass, shading and balconies of the building you select.', w: 'window glass shading balcony elevation curtain wall واجهة', run: 'facade' },
    { id: 'at-roof', icon: 'roof', name: 'Roof', d: 'Flat, gable, hip or one slope, for the building you select.', w: 'gable hip pitched سقف', run: 'roof' },
    { id: 'at-move', icon: 'move', name: 'Move, turn, mirror, enlarge', d: 'Select a building: these buttons then stand above the model.', w: 'rotate scale flip translate storey height copy duplicate', run: 'edit' },
    { sel: '#btool-delete', icon: 'trash', name: 'Delete', d: 'Removes the building you selected. Undo brings it back.', w: 'remove erase حذف' },
    { id: 'at-building', icon: 'building', name: 'All building settings', d: 'Cores, structure, details, basement and copies of the selected building.', w: 'core stairs lift grid structure basement details podium split', run: 'building' },
    { id: 'at-objects', icon: 'layers', name: 'Parts of the building', d: 'A list of buildings, floors, homes and cores to pick from.', w: 'objects tree elements list select', run: 'objects' },
  ]],
  ['homes', 'Floor plans and homes', [
    { main: 'tool-plans', d: 'The plan of this design with homes and rooms.', w: 'layout rooms apartment unit flat plan مخطط غرف' },
    { id: 'at-mix', icon: 'inside', name: 'Mix of homes', d: 'How many studios, 1, 2 and 3 bedroom homes you want, in percent.', w: 'unit mix bedroom studio percentage target types خليط غرف نوم', run: 'mix' },
    { sel: '#btool-planfit', icon: 'floors', name: 'Towers and best-fit plans', d: 'How many towers fit, and the best floor plan for every building.', w: 'tower fit generate plan code separation best' },
    { sel: '#btn-plan-edit', icon: 'pencil', name: 'Edit floor plan', d: 'Move walls between homes, join or split homes.', w: 'rooms walls merge split home' },
    { sel: '#btool-rooms', icon: 'inside', name: 'Look inside in 3D', d: 'Cuts the model open at one floor. The design does not change.', w: 'inside cutaway section floor slice interior' },
    { sel: '#btn-top-cutaway', icon: 'inside', name: 'Cutaway', d: 'The same look inside, on or off.', w: 'section cut inside' },
    { id: 'at-parking', icon: 'square', name: 'Parking', d: 'Bays, aisles, ramps and basement levels.', w: 'car bays basement ramp garage موقف', run: 'parking' },
    { id: 'at-schedule', icon: 'columns', name: 'Area schedule', d: 'Every floor and home with its area, as a table.', w: 'schedule table areas list gfa nia', run: 'schedule' },
    { sel: '#btool-roof-uses', icon: 'cube', name: 'Roof uses', d: 'Garden, terrace, pool, play, solar panels and plant on flat roofs.', w: 'roof garden solar pv pool' },
    { sel: '#landscape-btn', icon: 'tree', name: 'Landscape', d: 'Lawns, planting, paving, water, play areas and trees.', w: 'garden trees plants green paving pool حديقة' },
    { sel: '#btool-trees', icon: 'tree', name: 'Green area', d: 'Adds a simple green rectangle to the site at once.', w: 'park lawn garden' },
  ]],
  ['studies', 'Studies', [
    { main: 'tool-studies', d: 'Sun, daylight, wind, noise, energy and rain in one place.', w: 'analysis analyse environment sustainability shadow sun daylight wind noise energy rain views دراسات' },
    { sel: '#btn-sun-study', icon: 'sun', name: 'Shadows by the hour', d: 'Each click moves the sun two hours on.', w: 'shadow shade sun solar time ظل شمس' },
    { sel: '#btool-rain', icon: 'hill', name: 'Rain water', d: 'Where rain collects, how much to store, and which doors are at risk.', w: 'flood storage drainage water مطر' },
    { sel: '#btool-noise', icon: 'ruler', name: 'Noise sources', d: 'Add noise sources and walls, and compare before and after.', w: 'sound traffic acoustic barrier ضوضاء' },
    { sel: '#btool-wind-filter', icon: 'wind', name: 'Wind by season and hour', d: 'Wind comfort for the months, hours and directions you choose.', w: 'wind comfort filter lawson رياح' },
    { sel: '#btool-energy-balance', icon: 'sun', name: 'Heat balance', d: 'Heat in and out by month, and ideas that lower the cooling.', w: 'energy cooling glass shading insulation carbon طاقة' },
    { sel: '#btool-climate-shift', icon: 'sun', name: 'Hotter climate', d: 'Test the design in hotter years and hotter nights.', w: 'climate change warming heat' },
    { id: 'at-checks', icon: 'info', name: 'Checks', d: 'Every rule of the plot and the building, met or not met.', w: 'rules code compliance fail red dot validation far escape فحص', run: 'checks' },
    { sel: '#btool-measure', icon: 'ruler', name: 'Measure', d: 'Distances and areas. Nothing is added to the design.', w: 'distance length area ruler dimension قياس' },
  ]],
  ['money', 'Money and comparing', [
    { main: 'btn-upgrade', d: 'What the land is worth, whether it pays, and the client report.', w: 'price profit cost feasibility land value report pdf client irr مال سعر ربح' },
    { sel: '#dock-btn-money', icon: 'money', name: 'Money and report', d: 'The same page: prices, profit and the report for your client.', w: 'price profit cost pdf share link' },
    { main: 'btn-options', d: 'The designs side by side.', w: 'options alternatives versus مقارنة' },
    { id: 'at-compare', icon: 'columns', name: 'Compare as a table', d: 'All figures and money of the designs in one table.', w: 'table options investment', run: 'compare' },
    { sel: '#whatif-btn', icon: 'question', name: 'What if?', d: 'Try a price or a rule and see what changes before you apply it.', w: 'scenario sensitivity test' },
    { sel: '#targets-btn', icon: 'scale', name: 'Targets', d: 'Set what you want to reach and see whether the design meets it.', w: 'goal aim brief' },
    { sel: '#phases-btn', icon: 'columns', name: 'Phases', d: 'Build and sell in stages, and what that does to the money.', w: 'stages timeline phasing' },
    { sel: '.spacio-dock-btn[data-drawer="analytics"]', icon: 'columns', name: 'All figures', d: 'Areas, homes, parking and volumes of the design.', w: 'stats statistics gfa gia nia area numbers metrics' },
  ]],
  ['show', 'Show and share', [
    { sel: '#btn-cam-snap', icon: 'camera', name: 'Picture', d: 'Saves this view as a picture that you can share.', w: 'image screenshot photo jpg png snapshot صورة' },
    { sel: '#btn-render', icon: 'camera', name: 'Photo render', d: 'A photo-like picture, made on your computer. It takes some minutes.', w: 'render visualisation realistic' },
    { sel: '#btn-showcase', icon: 'eye', name: 'Showcase', d: 'Presents the designs full screen, with the building rising.', w: 'present presentation client slideshow' },
    { sel: '#btn-view-mode', icon: 'eye', name: 'Clean view', d: 'Hides all buttons. Press again or Esc to come back.', w: 'view mode presentation hide', keep: true },
    { sel: '#btn-top-share', icon: 'link', name: 'Share', d: 'Send the project or a report link to somebody.', w: 'send link whatsapp email client مشاركة' },
    { sel: '#btn-team', icon: 'team', name: 'Work together', d: 'Invite colleagues to this project.', w: 'invite colleague team', keep: true },
    { sel: '#btool-comment', icon: 'chat', name: 'Comment', d: 'Pin a note to a wall, a roof or the ground.', w: 'note markup review pin تعليق' },
    { sel: '#btn-atelier', icon: 'columns', name: 'Atelier', d: 'A board of connected blocks for briefs, views and made pictures.', w: 'canvas node board image ai' },
    { sel: '#dock-btn-chatbot', icon: 'chat', name: 'AI chat', d: 'Ask for changes in words. Needs cloud AI on the server.', w: 'assistant copilot ai' },
    { sel: '.spacio-dock-btn[data-drawer="ai-chat"]', icon: 'chat', name: 'Local AI assistant', d: 'Ask or change the design with an AI model that runs on your own PC.', w: 'assistant ai local qwen chat مساعد' },
    { sel: '#btn-top-ai', icon: 'chat', name: 'AI Chat', d: 'The same chat.', w: 'assistant copilot ai' },
  ]],
  ['view', 'View', [
    { sel: '#btn-view-3d', view: true, icon: 'cube', name: '3D', d: 'The model from the side.', w: 'perspective ثلاثي' },
    { sel: '#btn-view-2d', view: true, icon: 'square', name: 'From above', d: 'The site seen straight from above.', w: 'plan top 2d' },
    { sel: '#btn-view-fit', view: true, icon: 'fit', name: 'Fit', d: 'Brings the whole site back on the screen.', w: 'zoom centre lost home' },
    { sel: '#btn-layer-toggle', icon: 'layers', name: 'Surroundings on or off', d: 'Shows or hides the neighbours and roads.', w: 'context layer hide neighbours' },
    { sel: '#btn-lod-mode', icon: 'facade', name: 'White model', d: 'Hides windows and balconies. The design does not change.', w: 'plain massing white facade' },
  ]],
  ['files', 'Revit, files and drawings', [
    { main: 'tool-export', d: 'Every format on one screen, Revit first.', w: 'download save ifc revit dxf excel pdf rhino obj file تصدير' },
    { id: 'at-revit', icon: 'send', name: 'Into Revit', d: 'The three ways into Revit: direct link, IFC file, 2D plans.', w: 'revit rvt add-in addin plugin ifc autodesk ريفيت', run: 'revit' },
    { sel: '#revit-live-entry-btn', keep: true, d: 'Keeps Revit in step while you change the design.', w: 'revit live link add-in sync' },
    { sel: '#revitChangesBtn', keep: true, d: 'Changes that somebody made in Revit.', w: 'revit' },
    { id: 'at-drawings', icon: 'floors', name: 'Drawings', d: 'A3 sheets with plans, sections and elevations, as PDF or DXF.', w: 'sheet pdf dxf plan section elevation print مخططات', run: 'drawings' },
    { sel: '#btn-top-download', icon: 'export', name: 'Export formats', d: 'IFC, Excel, DXF, Rhino, OBJ and more.', w: 'ifc excel xlsx dxf dwg rhino 3dm obj bim csv json' },
  ]],
  ['settings', 'Settings and help', [
    { main: 'btn-help', d: 'Short pages for every tool, credits, undo and Revit.', w: 'support question credits contact مساعدة' },
    { sel: '#spacio-lang-toggle', keep: true, d: 'العربية / English', w: 'language arabic english لغة عربي' },
    { id: 'at-brief', icon: 'describe', name: 'Brief', d: 'All targets, limits, sizes and prices of the project.', w: 'brief limits rules targets settings', run: 'brief' },
    { id: 'at-design', icon: 'cube', name: 'Design options', d: 'Create layouts, set the grid and structure, and start from a template.', w: 'generate massing typology podium tower template', run: 'design' },
    { sel: '#btn-office', icon: 'pencil', name: 'My office settings', d: 'Your own prices, mix and parking rates for every project.', w: 'default company office rates' },
    { sel: '#btn-versions', icon: 'rotate', name: 'Earlier versions', d: 'Go back to a saved version of this project.', w: 'history restore backup version undo' },
    { sel: '#spacio-guide-btn', keep: true, d: 'The welcome tour again.', w: 'tour guide tutorial intro جولة' },
    { sel: '.spacio-dock-btn[data-drawer="studio"]', icon: 'more', name: 'Design tools', d: 'All settings of the project in twelve tabs.', w: 'advanced studio engineering settings tabs' },
  ]],
];

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0300-\u036f]/g, '');
/** Does a row answer what was typed? Every typed word must begin a word of the name, the line or the other words. */
export function toolMatch(text, query) {
  const q = words(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!q.length) return true;
  const all = words(text).split(/[^\p{L}\p{N}]+/u);
  return q.every((w) => all.some((x) => x.startsWith(w) || (w.length > 4 && x.length > 3 && w.startsWith(x))));
}

export function setupToolsMenu({ run }) {
  const $ = (id) => document.getElementById(id), bar = $('main-tools'), sheet = $('all-tools'), allBtn = $('btn-all-tools'), ribbon = $('right-ribbon');
  const phone = window.matchMedia('(max-width: 760px)');
  let back = null;

  // ---- the main tools
  const make = (id, cls = 'bottom-tool-btn') => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = cls; return b; };
  const exportBtn = document.querySelector('.spacio-dock-btn[data-drawer="interop"]'); if (exportBtn) exportBtn.id = 'tool-export';
  for (const id of ['tool-plans', 'tool-studies']) if (!$(id)) { const b = make(id); b.onclick = () => run(id.slice(5)); bar.append(b); }
  const label = (b, ic, key, name) => { b.removeAttribute('data-i18n'); b.innerHTML = `${icon(ic)}<span data-i18n="${key}">${H(tr(key, name))}</span>`; };
  for (const m of MAIN) { const b = $(m.id); if (!b) continue; label(b, m.icon, `menu.main_${m.id.replace(/-/g, '_')}`, m.name); b.classList.add('main-tool'); }

  // ---- the list
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-labelledby', 'at-title');
  const kept = document.createElement('div'); kept.hidden = true; kept.id = 'tools-kept'; kept.append(...$('all-tools-grid').children); document.body.append(kept);      // the buttons that were in the sheet move to their rows below
  sheet.innerHTML = `<header class="at-head"><h2 id="at-title" data-i18n="top.all_tools">All tools</h2><button type="button" id="at-close" aria-label="${H(tr('common.close', 'Close'))}">${icon('close')}</button></header>
    <input type="search" id="at-search" autocomplete="off" data-i18n-placeholder="menu.search" placeholder="${H(tr('menu.search', 'What do you want to do? For example: shadow, Revit, undo'))}" aria-label="${H(tr('menu.search_label', 'Search the tools'))}">
    <div class="at-body" id="all-tools-grid"></div><p class="at-none" role="status" hidden data-i18n="menu.none">No tool has this name. Try another word, or open Help.</p>`;
  const body = $('all-tools-grid'), rows = [];
  for (const [g, title, list] of GROUPS) {
    const sec = document.createElement('section'); sec.dataset.group = g; sec.innerHTML = `<h3 data-i18n="menu.g_${g}">${H(tr(`menu.g_${g}`, title))}</h3>`; body.append(sec);
    list.forEach((it, i) => {
      const el = document.createElement('div'); el.className = 'at-row'; const key = it.key || `menu.${g}_${i - list.slice(0, i).filter((q) => q.key).length}`, dk = `${key}_d`;
      el.innerHTML = `<small id="at-d-${g}-${i}" data-i18n="${dk}">${H(tr(dk, it.d))}</small>`; sec.append(el);
      rows.push({ ...it, key, el, home: sec, dressed: false });
    });
  }
  /** Buttons come to the page at different moments (some with their own module, some with the sign-in): each goes to its row once it is there. */
  function place() {
    { const want = MAIN.filter((m) => !phone.matches || m.phone).map((m) => $(m.id)).filter(Boolean); if (want.some((b, i) => bar.children[i] !== b)) bar.append(...want); }
    const view = document.body.classList.contains('view-only');
    for (const r of rows) {
      if (view ? !VIEW_TOOLS.has(r.main || r.id || r.sel) : r.viewer) {
        if (r.viewer && !$(r.id)) { const b = make(r.id, 'at-own'); b.onclick = () => run(r.run); r.el.prepend(b); }      // it is there, and shown to a viewer
        r.el.hidden = true; r.away = true; r.shut = true; continue; }
      r.shut = false;
      if (r.main) {
        const b = $(r.main), inBar = r.main === 'btn-help' ? !phone.matches : !phone.matches || MAIN.find((m) => m.id === r.main)?.phone;
        if (r.main === 'btn-help') { const top = $('spacio-top-bar'); if (inBar) { if (b.parentElement === r.el) top.append(b); } else if (b.parentElement !== r.el) r.el.prepend(b); }
        else if (!inBar && b.parentElement !== r.el) r.el.prepend(b);
        r.el.hidden = inBar; r.away = inBar; if (b) b.setAttribute('aria-describedby', r.el.querySelector('small').id);
        continue;
      }
      let b = r.run ? $(r.id) : document.querySelector(r.sel);
      if (!b && r.run) { b = make(r.id, 'at-own'); b.onclick = () => run(r.run); }
      if (!b) { r.el.hidden = true; r.away = true; continue; }
      if (r.view && !phone.matches) { if (b.parentElement !== ribbon) ribbon.append(b); r.el.hidden = true; r.away = true; continue; }
      if (!r.keep && !r.dressed) { r.dressed = true; delete b.dataset.i18n; label(b, r.icon, r.key, r.name); }
      if (b.parentElement !== r.el) r.el.prepend(b);
      b.setAttribute('aria-describedby', r.el.querySelector('small').id);
      r.away = b.hidden || getComputedStyle(b).display === 'none'; r.el.hidden = r.away;
    }
    document.body.classList.toggle('phone', phone.matches);
  }
  const box = $('top-search-box'); if (box) { const s = body.querySelector('[data-group="plot"]'); s.append(box); }
  $('phone-share').onclick = () => $('btn-top-share').click();
  const people = $('people'); if (people) $('spacio-top-bar').append(people);

  const input = $('at-search');
  function filter() {
    const q = input.value; let n = 0;
    for (const r of rows) {
      const text = `${r.el.textContent} ${r.name || ''} ${r.d} ${r.w || ''} ${r.main ? MAIN.find((m) => m.id === r.main)?.name || '' : ''}`, hit = toolMatch(text, q);
      if (r.shut || r.away && !(q.trim() && r.main && hit)) { r.el.hidden = true; continue; }
      if (r.away) { r.el.hidden = false; n += 1; if (!r.el.querySelector('.at-own')) { const b = make('', 'at-own'); b.removeAttribute('id'); const m = MAIN.find((x) => x.id === r.main); b.innerHTML = $(r.main).innerHTML || H(m?.name || ''); if (r.main === 'btn-help') label(b, 'question', 'help.button', 'Help'); b.onclick = () => $(r.main).click(); b.setAttribute('aria-describedby', r.el.querySelector('small').id); r.el.prepend(b); r.twin = b; } continue; }
      r.el.hidden = !hit; if (hit) n += 1;
    }
    if (!q.trim()) for (const r of rows) if (r.twin) { r.twin.remove(); r.twin = null; }
    for (const s of body.children) s.hidden = ![...s.querySelectorAll('.at-row')].some((x) => !x.hidden);
    if (box) box.hidden = !!q.trim() && !toolMatch('address place city search find عنوان', q);
    if (box && !box.hidden) box.parentElement.hidden = false;
    const none = sheet.querySelector('.at-none'), ai = webOnly() && /\bai\b|assist|copilot|chat ?bot|ذكاء|مساعد(?!ة)/i.test($('at-search').value);
    none.hidden = n > 0 && !ai; none.textContent = ai ? webHasNoAi() : tr('menu.none', 'No tool has this name. Try another word, or open Help.');
  }
  input.addEventListener('input', filter);
  const shown = () => [...body.querySelectorAll('.at-row:not([hidden]) > button')].filter((b) => b.getClientRects().length);
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === input) { e.preventDefault(); if (input.value.trim()) { const l = shown(), name = (b) => (b.querySelector(':scope > :is(span, bdi)') || b).textContent.trim().toLowerCase(), v = input.value.trim().toLowerCase(); (l.find((b) => name(b) === v) || l.find((b) => name(b).startsWith(v)) || l.find((b) => toolMatch(name(b), v)) || l.find((b) => toolMatch(b.textContent, v)) || l[0])?.click(); } }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = shown(), i = l.indexOf(document.activeElement); if (e.target.id === 'top-search-input') return; e.preventDefault(); (l[i + (e.key === 'ArrowDown' ? 1 : -1)] || (e.key === 'ArrowUp' ? input : l[0]))?.focus(); }
    if (e.target.closest('input') && e.key !== 'Escape') e.stopPropagation();       // typing is not a shortcut of the model
  });
  const show = (on, q = '') => {
    if (on === !sheet.hidden) return;
    sheet.hidden = !on; allBtn.setAttribute('aria-expanded', String(on)); allBtn.classList.toggle('open', on);
    if (on) { back = document.activeElement; input.value = q; place(); filter(); body.scrollTop = 0; if (!phone.matches) input.focus({ preventScroll: true }); }
    else if (sheet.contains(document.activeElement)) (back?.isConnected && !sheet.contains(back) ? back : allBtn).focus({ preventScroll: true });
  };
  allBtn.addEventListener('click', () => show(sheet.hidden));
  $('tools-more')?.addEventListener('click', (e) => { e.stopPropagation(); show(true); });
  $('at-close').onclick = () => show(false);
  body.addEventListener('click', (e) => { if (e.target.closest('button') && !e.target.closest('#btn-top-search')) show(false); });
  document.addEventListener('pointerdown', (e) => { if (!sheet.hidden && !e.target.closest('#all-tools, #btn-all-tools')) show(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { e.preventDefault(); show(false); allBtn.focus(); } });

  // buttons that other modules add to the top bar later belong in the list
  const top = $('spacio-top-bar'); let due = 0;
  const later = () => { if (!due) due = setTimeout(() => { due = 0; place(); }, 0); };
  new MutationObserver(later).observe(top, { childList: true }); new MutationObserver(later).observe($('top-tools'), { childList: true });
  phone.addEventListener('change', () => { show(false); place(); });
  onLocaleChange(() => { applyTranslations(sheet); applyTranslations(bar); });
  place();
  return { show, place };
}
