// T-067 Part C: Searchable in-app Help panel (#help-panel) in the top menu.
// Plain-English pages for each main tool (what it does, steps, what it does not do).
// "Contact support" opens the account page when hosted and is hidden on desktop. No email/phone/videos.
import { H, hostedInfo } from './util.js';
import { tr } from './i18n.js';

export const HELP_PAGES = Object.freeze([
  {
    id: 'plot',
    toolSelector: '#btool-plot',
    titleKey: 'help.p_plot_t',
    title: 'Plot & setbacks',
    what: 'Draws or edits the site boundary and shows buildable area after front, side and rear setbacks.',
    steps: ['Click Plot in the bottom bar.', 'Click corners on the ground to draw or adjust the site boundary.', 'Review GFA, FAR and site coverage in the top bar.'],
    notDo: 'Does not replace a licensed land survey or authority affection plan.',
  },
  {
    id: 'building',
    toolSelector: '#btool-building',
    titleKey: 'help.p_building_t',
    title: 'Buildings & massing',
    what: 'Creates residential, office, retail, hotel or parking volumes and updates homes, GFA and parking live.',
    steps: ['Click Building in the bottom bar.', 'Draw the building footprint on the plot.', 'Adjust floors, height or use from the selection bar or Inspector.'],
    notDo: 'Does not perform structural member sizing or MEP routing.',
  },
  {
    id: 'streets',
    toolSelector: '#btool-street-section',
    titleKey: 'help.p_streets_t',
    title: 'Streets & cross-section',
    what: 'Draws site streets with editable lanes, walks, bike strips, planting and trees, plus scaled cross-sections.',
    steps: ['Open All tools and pick Streets to draw a centreline.', 'Open Street section to slide the cut along the street and set kerb heights.', 'Generate drawings to include the Street plan sheet (L-100).'],
    notDo: 'Does not verify road authority sightlines or swept-path standards.',
  },
  {
    id: 'rain',
    toolSelector: '#btool-rain',
    titleKey: 'help.p_rain_t',
    title: 'Rain water & storage',
    what: 'Estimates where rain water collects on sloped ground, compares before/after storage and checks door flood risk.',
    steps: ['Open All tools and click Rain water.', 'Type a rainfall amount (mm) and optional allowed outflow.', 'Click Run to view pooling zones, storage volume and door statuses.'],
    notDo: 'Does not replace a full hydrodynamic drainage or pipe network study.',
  },
  {
    id: 'noise',
    toolSelector: '#btool-noise',
    titleKey: 'help.p_noise_t',
    title: 'Noise sources & barriers',
    what: 'Calculates road traffic noise (CRTN), lets you ask any wall which road matters most, and tests point/line sources or noise walls.',
    steps: ['Open All tools and click Noise sources.', 'Click Run noise, then Ask a wall to inspect source shares in 3D.', 'Save a run as Before, add a noise wall or source, and re-run to compare.'],
    notDo: 'Does not model indoor reverberation or 3D acoustic ray reflections beyond first barrier screening.',
  },
  {
    id: 'energy',
    toolSelector: '#btool-energy-balance',
    titleKey: 'help.p_energy_t',
    title: 'Heat balance & energy ideas',
    what: 'Shows monthly heat gains vs. cooling, tests seven editable design ideas and reports free-running comfort by facade side.',
    steps: ['Set the site location on the map, then open All tools → Heat balance.', 'Review the 12-month chart and table.', 'Edit any idea value and click Use this to apply it (Ctrl+Z undoes in one step).'],
    notDo: 'Does not issue an official energy rating (no A–G label) or dynamic HVAC plant simulation.',
  },
  {
    id: 'climate',
    toolSelector: '#btool-climate-shift',
    titleKey: 'help.p_climate_t',
    title: 'Hotter climate & city heat',
    what: 'Tests the design under user-typed warming (+0 to 8 °C), night-only city heat and hottest/coolest of the last 10 years.',
    steps: ['Open All tools → Hotter climate.', 'Type degrees for Warmer climate or City heat and an optional source label.', 'Click Apply to studies and re-run energy or heat stress.'],
    notDo: 'Does not invent a climate forecast or future year unless you type it.',
  },
  {
    id: 'wind',
    toolSelector: '#btool-wind-filter',
    titleKey: 'help.p_wind_t',
    title: 'Wind comfort filters',
    what: 'Filters the site wind rose by season, hours, wind speed and temperature across 8, 12 or 16 directions.',
    steps: ['Open All tools → Wind filters.', 'Pick 8, 12 or 16 directions and a preset or custom months/hours.', 'Click Run wind comfort, then Ask a point to inspect exceedance by direction.'],
    notDo: 'Flat 2D walking-height calculation; does not model wind coming down tall facades.',
  },
  {
    id: 'roof',
    toolSelector: '#btool-roof-uses',
    titleKey: 'help.p_roof_t',
    title: 'Roof uses',
    what: 'Divides flat roofs into garden, terrace, pool deck, play, solar panels and plant areas clipped inside the roof edge and off cores.',
    steps: ['Open All tools → Roof uses.', 'Choose a building, set share percentages and optional rates per m².', 'Click Split roof into areas to show zones in 3D and the area list.'],
    notDo: 'Does not check roof structural live loads or waterproofing details.',
  },
  {
    id: 'refmodel',
    toolSelector: '#btool-ref-model',
    titleKey: 'help.p_refmodel_t',
    title: 'Reference models (OBJ & IFC)',
    what: 'Imports local OBJ or IFC files as visual references positioned on the plot, optionally used as shade neighbours.',
    steps: ['Open All tools → Reference model.', 'Pick an OBJ or IFC file and set its unit, up-axis and position.', 'Toggle Use as neighbour if you want it to cast shadows.'],
    notDo: 'Does not convert imported meshes into editable parametric buildings.',
  },
  {
    id: 'money',
    toolSelector: '#btn-upgrade',
    titleKey: 'help.p_money_t',
    title: 'Money & client report',
    what: 'Compares revenue, cost and land value across design options and builds a printable client report.',
    steps: ['Click Money and report in the top bar.', 'Review or adjust cost and sale rates.', 'Export the summary or option board for your review.'],
    notDo: 'Does not provide certified financial, tax or legal valuation advice.',
  },
]);

function injectStyles() {
  if (document.getElementById('hp-styles')) return;
  const st = document.createElement('style');
  st.id = 'hp-styles';
  st.textContent = `
    #help-panel {
      position: fixed; top: 78px; right: 84px; width: min(440px, calc(100vw - 180px));
      max-height: calc(100vh - 96px); display: none; flex-direction: column;
      background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
      box-shadow: 0 18px 42px rgba(15, 23, 42, .22); z-index: 120;
      font: 13px/1.4 system-ui, -apple-system, sans-serif;
    }
    html[dir="rtl"] #help-panel { right: auto; left: 92px; }
    @media (max-width: 700px) {
      html:root #help-panel { top: auto; bottom: 72px; right: 8px; left: 8px; width: auto; inset-inline: 8px; max-height: 55vh; }
    }
    .hp-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 700; }
    .hp-body { padding: 10px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .hp-input { padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; font-size: 12px; width: 100%; background: #fff; color: #0f172a; }
    .hp-btn { padding: 5px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }
    .hp-btn.primary { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .hp-list { display: flex; flex-wrap: wrap; gap: 4px; }
    .hp-tab { padding: 4px 8px; border-radius: 6px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 11px; font-weight: 600; cursor: pointer; }
    .hp-tab.active { background: #0f4c4a; border-color: #0f4c4a; color: #fff; }
    .hp-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #f8fafc; display: grid; gap: 6px; font-size: 12px; }
    #btn-help { padding: 6px 12px; border-radius: 999px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font: 600 12px/1 system-ui, sans-serif; cursor: pointer; }
    #btn-help:hover { border-color: #0f4c4a; color: #0f4c4a; }
  `;
  document.head.appendChild(st);
}

export function mountHelpPanel() {
  injectStyles();

  let panel = document.getElementById('help-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'help-panel';
    panel.setAttribute('role', 'dialog');
    document.body.appendChild(panel);
  }

  let open = false;
  let query = '';
  let activeId = HELP_PAGES[0].id;
  let hosted = { hosted: false, account_url: '' };

  async function loadHosted() {
    try {
      hosted = (await hostedInfo()) || { hosted: false, account_url: '' };
    } catch (_) {
      hosted = { hosted: false, account_url: '' };
    }
    if (open) renderPanel();
  }

  function filteredPages() {
    const q = query.trim().toLowerCase();
    if (!q) return HELP_PAGES;
    return HELP_PAGES.filter((p) =>
      p.title.toLowerCase().includes(q)
      || p.what.toLowerCase().includes(q)
      || p.steps.some((s) => s.toLowerCase().includes(q))
      || p.notDo.toLowerCase().includes(q)
    );
  }

  function renderPanel() {
    if (!panel) return;
    const pages = filteredPages();
    if (pages.length && !pages.some((p) => p.id === activeId)) activeId = pages[0].id;
    const cur = pages.find((p) => p.id === activeId) || null;
    const supportUrl = hosted?.hosted && hosted?.account_url ? String(hosted.account_url) : '';

    panel.innerHTML = `
      <div class="hp-head">
        <span style="flex:1">${H(tr('help.title', 'Help'))}</span>
        <button class="hp-btn" id="hp-close" aria-label="${H(tr('help.close', 'Close'))}">×</button>
      </div>
      <div class="hp-body">
        <input class="hp-input" id="hp-search" type="search" placeholder="${H(tr('help.search_ph', 'Search tools and steps…'))}" value="${H(query)}">
        <div class="hp-list" id="hp-list">
          ${pages.map((p) => `<button class="hp-tab ${p.id === activeId ? 'active' : ''}" data-hp-id="${H(p.id)}">${H(tr(p.titleKey, p.title))}</button>`).join('')}
        </div>
        ${cur ? `
          <div class="hp-card" id="hp-page" data-hp-active="${H(cur.id)}" data-hp-tool="${H(cur.toolSelector)}">
            <b>${H(tr(cur.titleKey, cur.title))}</b>
            <div><b>${H(tr('help.what', 'What it does'))}:</b> ${H(cur.what)}</div>
            <div>
              <b>${H(tr('help.steps', 'Steps'))}:</b>
              <ol style="margin:4px 0 0;padding-inline-start:18px">${cur.steps.map((s) => `<li>${H(s)}</li>`).join('')}</ol>
            </div>
            <div style="color:#475569"><b>${H(tr('help.not_do', 'What it does not do'))}:</b> ${H(cur.notDo)}</div>
          </div>
        ` : `<div class="hp-card">${H(tr('help.no_match', 'No help page matches your search.'))}</div>`}

        ${supportUrl ? `
          <a class="hp-btn primary" id="hp-contact" href="${H(supportUrl)}" target="_blank" rel="noopener noreferrer">${H(tr('help.contact_support', 'Contact support'))}</a>
        ` : ''}
      </div>
    `;

    panel.querySelector('#hp-close').onclick = () => {
      open = false;
      panel.style.display = 'none';
    };
    const search = panel.querySelector('#hp-search');
    search.oninput = (e) => {
      query = e.target.value;
      const pos = e.target.selectionStart;
      renderPanel();
      const s2 = panel.querySelector('#hp-search');
      if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (_) {} }
    };
    panel.querySelectorAll('[data-hp-id]').forEach((b) => {
      b.onclick = () => { activeId = b.dataset.hpId; renderPanel(); };
    });
  }

  return {
    toggle() {
      open = !open;
      panel.style.display = open ? 'flex' : 'none';
      if (open) { renderPanel(); loadHosted(); }
    },
    openPanel() {
      open = true;
      panel.style.display = 'flex';
      renderPanel();
      loadHosted();
    },
    selectPage(id) {
      activeId = id;
      renderPanel();
    },
    pages: () => HELP_PAGES,
    refresh() {
      if (open && !panel.contains(document.activeElement)) renderPanel();
    },
    isOpen: () => open,
  };
}
